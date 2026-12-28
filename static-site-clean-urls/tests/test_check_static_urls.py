"""Offline unit tests for scripts/check_static_urls.py."""

from __future__ import annotations

import contextlib
import io
import json
from pathlib import Path
import sys
import tempfile
import unittest

SCRIPT_DIR = Path(__file__).resolve().parent.parent / "scripts"
sys.path.insert(0, str(SCRIPT_DIR))

import check_static_urls as mod  # noqa: E402

INLINE_ADAPTER = (
    '<script>if(location.protocol==="file:"){for(const a of document.querySelectorAll(\'a[href$="/"]\'))'
    '{const h=a.getAttribute("href");if(h)a.setAttribute("href",h+"index.html")}}'
    'else if(/\\/index\\.html$/i.test(location.pathname)){history.replaceState(history.state,"","/")}</script>'
)
INLINE_404_ADAPTER = (
    '<script>if(location.protocol==="file:"){document.querySelectorAll(\'a[href^="/"]\')'
    '.forEach(a=>a.setAttribute("href","./index.html"))}</script>'
)


def write_file(path: Path, content: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(content, encoding="utf-8")


class CheckStaticUrlsTests(unittest.TestCase):
    def test_valid_inline_adapter_site_passes(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            write_file(root / "assets/style.css", "body{}")
            write_file(
                root / "index.html",
                '<!doctype html><html><head>'
                '<link rel="canonical" href="https://example.com/">'
                '<meta property="og:url" content="https://example.com/">'
                '<link rel="stylesheet" href="assets/style.css">'
                '</head><body><a href="./">Home</a><a href="sub/">Sub</a>'
                f"{INLINE_ADAPTER}</body></html>",
            )
            write_file(
                root / "sub/index.html",
                '<!doctype html><html><head>'
                '<link rel="canonical" href="https://example.com/sub/">'
                '<link rel="stylesheet" href="../assets/style.css">'
                '</head><body><a href="../">Home</a><a href="./">Self</a>'
                f"{INLINE_ADAPTER}</body></html>",
            )
            write_file(
                root / "404.html",
                '<!doctype html><html><head>'
                '<meta name="robots" content="noindex">'
                '<link rel="stylesheet" href="/assets/style.css">'
                '</head><body><a href="/">Home</a><a href="/sub/">Sub</a>'
                f"{INLINE_404_ADAPTER}</body></html>",
            )
            write_file(
                root / "sitemap.xml",
                '<?xml version="1.0" encoding="UTF-8"?>'
                '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'
                "<url><loc>https://example.com/</loc></url>"
                "<url><loc>https://example.com/sub/</loc></url>"
                "</urlset>",
            )
            res = mod.audit_site(root)
            self.assertTrue(res["ok"], res["errors"])
            self.assertEqual(res["pages_checked"], 3)

    def test_valid_external_defer_js_site_passes(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            write_file(
                root / "assets/theme.min.js",
                "if(location.protocol==='file:'){}"
                "else{history.replaceState(history.state,'','/');}",
            )
            write_file(
                root / "index.html",
                '<a href="docs/">Docs</a><script src="assets/theme.min.js" defer></script>',
            )
            write_file(
                root / "docs/index.html",
                '<a href="../">Home</a><script src="../assets/theme.min.js" defer></script>',
            )
            write_file(
                root / "404.html",
                '<meta name="robots" content="noindex"><a href="/">Home</a>'
                '<script src="/assets/theme.min.js" defer></script>',
            )
            res = mod.audit_site(root)
            self.assertTrue(res["ok"], res["errors"])

    def test_static_index_html_in_href_and_src_fails(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            write_file(root / "sub/index.html", f'<a href="../">H</a>{INLINE_ADAPTER}')
            write_file(
                root / "index.html",
                '<a href="sub/index.html">Sub</a><img src="index.html" alt="">'
                f"{INLINE_ADAPTER}",
            )
            res = mod.audit_site(root)
            self.assertFalse(res["ok"])
            joined = "\n".join(res["errors"])
            self.assertIn("sub/index.html", joined)
            self.assertIn("must not include index.html", joined)
            self.assertEqual(joined.count("must not include index.html"), 2)

    def test_comments_speculationrules_and_404_script_do_not_false_positive(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            write_file(
                root / "index.html",
                '<!-- <a href="old/index.html">comment</a> -->'
                '<script type="speculationrules">{"prefetch":[{"where":{"not":{"href_matches":"/index.html"}}}]}</script>'
                f'<a href="./">Home</a>{INLINE_ADAPTER}',
            )
            write_file(
                root / "404.html",
                '<meta name="robots" content="noindex"><a href="/">Home</a>'
                f"{INLINE_404_ADAPTER}",
            )
            res = mod.audit_site(root)
            self.assertTrue(res["ok"], res["errors"])

    def test_root_relative_ref_on_normal_page_fails(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            write_file(root / "assets/app.css", "")
            write_file(root / "sub/index.html", f'<a href="../">H</a>{INLINE_ADAPTER}')
            write_file(
                root / "index.html",
                '<link rel="stylesheet" href="/assets/app.css"><a href="/sub/">Sub</a>'
                f"{INLINE_ADAPTER}",
            )
            res = mod.audit_site(root)
            self.assertFalse(res["ok"])
            joined = "\n".join(res["errors"])
            self.assertIn("/assets/app.css", joined)
            self.assertIn("/sub/", joined)
            self.assertIn("must be relative for file:// compatibility", joined)

    def test_non_root_relative_ref_on_404_fails(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            write_file(root / "assets/app.css", "")
            write_file(root / "sub/index.html", f'<a href="../">H</a>{INLINE_ADAPTER}')
            write_file(root / "index.html", f'<a href="./">H</a>{INLINE_ADAPTER}')
            write_file(
                root / "404.html",
                '<meta name="robots" content="noindex">'
                '<link rel="stylesheet" href="assets/app.css">'
                '<a href="sub/">Sub</a>'
                f"{INLINE_404_ADAPTER}",
            )
            res = mod.audit_site(root)
            self.assertFalse(res["ok"])
            joined = "\n".join(res["errors"])
            self.assertEqual(joined.count("404 local"), 2)

    def test_missing_targets_and_root_escape_fail(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            write_file(
                root / "index.html",
                '<a href="missing/">M</a>'
                '<img src="assets/missing.png" alt="">'
                '<a href="../../../etc/passwd">E</a>'
                f"{INLINE_ADAPTER}",
            )
            res = mod.audit_site(root)
            self.assertFalse(res["ok"])
            joined = "\n".join(res["errors"])
            self.assertIn("missing/", joined)
            self.assertIn("assets/missing.png", joined)
            self.assertIn("escapes site root", joined)

    def test_case_mismatch_fails(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            write_file(root / "assets/style.css", "body{}")
            write_file(
                root / "index.html",
                '<link rel="stylesheet" href="assets/Style.css">'
                f"{INLINE_ADAPTER}",
            )
            res = mod.audit_site(root)
            self.assertFalse(res["ok"])
            joined = "\n".join(res["errors"])
            self.assertTrue(
                "case mismatch" in joined or "missing target" in joined,
                joined,
            )

    def test_canonical_og_url_and_sitemap_index_html_fail(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            write_file(
                root / "index.html",
                '<link rel="canonical" href="https://example.com/index.html">'
                '<meta property="og:url" content="https://example.com/sub/index.html?a=1">'
                f"{INLINE_ADAPTER}",
            )
            write_file(
                root / "sitemap.xml",
                '<?xml version="1.0" encoding="UTF-8"?>'
                '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'
                "<url><loc>https://example.com/index.html</loc></url>"
                "</urlset>",
            )
            res = mod.audit_site(root)
            self.assertFalse(res["ok"])
            joined = "\n".join(res["errors"])
            self.assertIn("canonical must not include index.html", joined)
            self.assertIn("og:url must not include index.html", joined)
            self.assertIn("sitemap.xml: URL must not include index.html", joined)

    def test_missing_noindex_and_runtime_adapters_and_static_only(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            write_file(root / "index.html", '<a href="./">Home</a>')
            write_file(root / "404.html", '<a href="/">Home</a>')

            res = mod.audit_site(root)
            self.assertFalse(res["ok"])
            joined = "\n".join(res["errors"])
            self.assertIn('missing <meta name="robots" content="noindex">', joined)
            self.assertIn("missing runtime 'file:' protocol adapter", joined)
            self.assertIn("missing runtime history.replaceState handler", joined)

            static_res = mod.audit_site(root, static_only=True)
            self.assertFalse(static_res["ok"])
            static_joined = "\n".join(static_res["errors"])
            self.assertIn("noindex", static_joined)
            self.assertNotIn("missing runtime", static_joined)

    def test_external_schemes_and_fragments_ignored(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            write_file(
                root / "index.html",
                '<a href="https://example.com/index.html">ext</a>'
                '<a href="http://example.com/">ext2</a>'
                '<a href="mailto:hi@example.com">mail</a>'
                '<a href="custom+1.0://host/path/">rfc3986</a>'
                '<a href="//cdn.example.com/index.html">proto-rel</a>'
                '<a href="data:text/plain,hello">data</a>'
                '<a href="#section">hash</a>'
                f"{INLINE_ADAPTER}",
            )
            res = mod.audit_site(root)
            self.assertTrue(res["ok"], res["errors"])
            self.assertEqual(res["refs_checked"], 0)

    def test_cli_json_output_and_exit_codes(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            write_file(root / "index.html", f'<a href="./">H</a>{INLINE_ADAPTER}')
            out = io.StringIO()
            with contextlib.redirect_stdout(out):
                rc = mod.main([str(root), "--json"])
            self.assertEqual(rc, 0)
            payload = json.loads(out.getvalue())
            self.assertTrue(payload["ok"])
            self.assertEqual(payload["pages_checked"], 1)

            write_file(root / "index.html", '<a href="index.html">bad</a>')
            out2 = io.StringIO()
            with contextlib.redirect_stdout(out2):
                rc2 = mod.main([str(root), "--json"])
            self.assertEqual(rc2, 1)
            payload2 = json.loads(out2.getvalue())
            self.assertFalse(payload2["ok"])
            self.assertGreaterEqual(len(payload2["errors"]), 1)


if __name__ == "__main__":
    unittest.main()
