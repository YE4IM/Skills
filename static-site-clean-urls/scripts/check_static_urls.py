#!/usr/bin/env python3
"""Audit a static HTML site for clean http(s) URLs and local file:// compatibility."""

from __future__ import annotations

import argparse
from html.parser import HTMLParser
import json
import os
from pathlib import Path
import re
import sys
from typing import Iterable
import xml.etree.ElementTree as ET

DEFAULT_EXCLUDES = frozenset({"node_modules", "__pycache__"})
URL_ATTRS = frozenset({"href", "src", "xlink:href", "poster", "action", "formaction"})
NON_JS_SCRIPT_TYPES = frozenset(
    {"application/ld+json", "application/json", "speculationrules", "importmap"}
)
URI_SCHEME_RE = re.compile(r"^[a-z][a-z0-9+.-]*:", re.IGNORECASE)
INDEX_HTML_TAIL_RE = re.compile(r"(?:^|/)index\.html$", re.IGNORECASE)
INDEX_HTML_URL_RE = re.compile(r"/index\.html(?:[?#]|$)", re.IGNORECASE)
DIR_REF_RE = re.compile(r"(?:^|/)$|^\.\.?$")
NOINDEX_TOKEN_RE = re.compile(r"\bnoindex\b", re.IGNORECASE)
FILE_PROTO_RE = re.compile(r"""['"]file:['"]""")
REPLACE_STATE_RE = re.compile(r"\breplaceState\b")


def is_external_or_fragment(ref: str) -> bool:
    return (
        not ref
        or ref.startswith("#")
        or ref.startswith("//")
        or bool(URI_SCHEME_RE.match(ref))
    )


def has_exact_case(root: Path, target: Path) -> tuple[bool, str]:
    """Verify every path component beneath root matches exact on-disk casing."""
    try:
        rel = target.relative_to(root)
    except ValueError:
        return False, str(target)
    current = root
    actual_parts: list[str] = []
    for part in rel.parts:
        try:
            entries = os.listdir(current)
        except OSError:
            return False, str(rel)
        if part not in entries:
            lower_map = {e.lower(): e for e in entries}
            actual = lower_map.get(part.lower(), part)
            actual_parts.append(actual)
            remaining = rel.parts[len(actual_parts) :]
            return False, os.path.join(*actual_parts, *remaining)
        actual_parts.append(part)
        current = current / part
    return True, os.path.join(*actual_parts)


class PageAuditParser(HTMLParser):
    """Parse HTML tags and inline executable script bodies without scanning comments."""

    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.url_refs: list[tuple[int, str, str, str]] = []
        self.canonical_urls: list[tuple[int, str, str]] = []
        self.has_noindex = False
        self.inline_scripts: list[str] = []
        self.external_js_refs: list[str] = []
        self._in_script = False
        self._script_is_js = False
        self._script_has_src = False
        self._script_buf: list[str] = []

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        self._process_tag(tag, attrs, self_closing=False)

    def handle_startendtag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        self._process_tag(tag, attrs, self_closing=True)

    def _process_tag(
        self, tag: str, attrs: list[tuple[str, str | None]], *, self_closing: bool
    ) -> None:
        tag_l = tag.lower()
        line = self.getpos()[0]
        attr_map: dict[str, str] = {}
        for raw_name, raw_val in attrs:
            name = raw_name.lower()
            val = (raw_val or "").strip()
            if name in URL_ATTRS and raw_val is not None:
                self.url_refs.append((line, tag_l, name, val))
            if name not in attr_map:
                attr_map[name] = val

        if tag_l == "link":
            rels = attr_map.get("rel", "").lower().split()
            if "canonical" in rels and attr_map.get("href"):
                self.canonical_urls.append((line, "canonical", attr_map["href"]))
        elif tag_l == "meta":
            if attr_map.get("property", "").lower() == "og:url" and attr_map.get("content"):
                self.canonical_urls.append((line, "og:url", attr_map["content"]))
            if attr_map.get("name", "").lower() == "robots":
                if NOINDEX_TOKEN_RE.search(attr_map.get("content", "")):
                    self.has_noindex = True
        elif tag_l == "script":
            script_type = attr_map.get("type", "").lower().split(";", 1)[0].strip()
            is_js = script_type not in NON_JS_SCRIPT_TYPES
            src = attr_map.get("src", "")
            if src and is_js and not is_external_or_fragment(src):
                self.external_js_refs.append(src)
            if not self_closing:
                self._in_script = True
                self._script_is_js = is_js
                self._script_has_src = bool(src)
                self._script_buf = []

    def handle_data(self, data: str) -> None:
        if self._in_script and self._script_is_js and not self._script_has_src:
            self._script_buf.append(data)

    def handle_endtag(self, tag: str) -> None:
        if tag.lower() == "script" and self._in_script:
            if self._script_is_js and not self._script_has_src:
                self.inline_scripts.append("".join(self._script_buf))
            self._in_script = False
            self._script_is_js = False
            self._script_has_src = False
            self._script_buf = []


def iter_html_files(site_root: Path, excludes: frozenset[str]) -> list[Path]:
    found: list[Path] = []
    for dirpath, dirnames, filenames in os.walk(site_root):
        dirnames[:] = sorted(
            d for d in dirnames if not d.startswith(".") and d not in excludes
        )
        for fname in sorted(filenames):
            if fname.startswith(".") or fname in excludes:
                continue
            if fname.lower().endswith(".html"):
                found.append(Path(dirpath) / fname)
    return found


def resolve_local_ref(
    site_root: Path, page_dir: Path, clean_ref: str
) -> Path | None:
    if clean_ref.startswith("/"):
        sub = clean_ref.lstrip("/")
        candidate = (site_root / sub) if sub else site_root
    else:
        candidate = page_dir / clean_ref
    if DIR_REF_RE.search(clean_ref):
        candidate = candidate / "index.html"
    resolved = candidate.resolve()
    try:
        resolved.relative_to(site_root)
    except ValueError:
        return None
    return resolved


def audit_sitemap(site_root: Path, errors: list[str]) -> None:
    sitemap_path = site_root / "sitemap.xml"
    if not sitemap_path.is_file():
        return
    try:
        tree = ET.fromstring(sitemap_path.read_text(encoding="utf-8"))
    except (OSError, ET.ParseError) as exc:
        errors.append(f"sitemap.xml: failed to parse XML: {exc}")
        return
    for elem in tree.iter():
        tag = elem.tag.split("}", 1)[-1].lower()
        if tag == "loc" and elem.text:
            loc = elem.text.strip()
            if INDEX_HTML_URL_RE.search(loc):
                errors.append(f"sitemap.xml: URL must not include index.html: '{loc}'")


def audit_site(
    site_root: Path,
    *,
    excludes: Iterable[str] = (),
    static_only: bool = False,
) -> dict[str, object]:
    root = site_root.resolve()
    if not root.is_dir():
        return {
            "ok": False,
            "site_root": str(root),
            "pages_checked": 0,
            "refs_checked": 0,
            "errors": [f"Site root is not a directory: {root}"],
        }

    exclude_set = DEFAULT_EXCLUDES | frozenset(excludes)
    html_files = iter_html_files(root, exclude_set)
    errors: list[str] = []
    refs_checked = 0
    script_cache: dict[Path, str] = {}

    if not html_files:
        errors.append(f"No .html files found under {root}")

    for page_path in html_files:
        rel_page = page_path.relative_to(root).as_posix()
        is_404 = rel_page == "404.html"
        html = page_path.read_text(encoding="utf-8")

        parser = PageAuditParser()
        parser.feed(html)
        parser.close()

        if is_404 and not parser.has_noindex:
            errors.append(f"{rel_page}: missing <meta name=\"robots\" content=\"noindex\">")

        for line, meta_kind, url_val in parser.canonical_urls:
            if INDEX_HTML_URL_RE.search(url_val):
                errors.append(
                    f"{rel_page}:{line}: {meta_kind} must not include index.html: '{url_val}'"
                )

        for line, tag, attr, ref in parser.url_refs:
            if is_external_or_fragment(ref):
                continue
            refs_checked += 1
            clean_ref = ref.split("#", 1)[0].split("?", 1)[0]
            if not clean_ref:
                continue

            if INDEX_HTML_TAIL_RE.search(clean_ref):
                errors.append(
                    f"{rel_page}:{line}: <{tag} {attr}> must not include index.html: '{ref}'"
                )

            if is_404 and not clean_ref.startswith("/"):
                errors.append(
                    f"{rel_page}:{line}: 404 local <{tag} {attr}> must be root-relative: '{ref}'"
                )
            elif not is_404 and clean_ref.startswith("/"):
                errors.append(
                    f"{rel_page}:{line}: non-404 local <{tag} {attr}> must be relative for file:// compatibility: '{ref}'"
                )

            target = resolve_local_ref(root, page_path.parent, clean_ref)
            if target is None:
                errors.append(
                    f"{rel_page}:{line}: local <{tag} {attr}> escapes site root: '{ref}'"
                )
                continue
            if not target.is_file():
                errors.append(
                    f"{rel_page}:{line}: missing target for <{tag} {attr}=\"{ref}\"> (resolved to {target})"
                )
                continue
            exact_ok, actual_rel = has_exact_case(root, target)
            if not exact_ok:
                expected_rel = target.relative_to(root).as_posix()
                errors.append(
                    f"{rel_page}:{line}: case mismatch for <{tag} {attr}=\"{ref}\"> "
                    f"(expected '{expected_rel}', found '{actual_rel}')"
                )

        if not static_only:
            combined_parts = list(parser.inline_scripts)
            for js_ref in parser.external_js_refs:
                clean_js = js_ref.split("#", 1)[0].split("?", 1)[0]
                js_target = resolve_local_ref(root, page_path.parent, clean_js)
                if js_target is None or not js_target.is_file():
                    continue
                if js_target not in script_cache:
                    try:
                        script_cache[js_target] = js_target.read_text(encoding="utf-8")
                    except OSError:
                        script_cache[js_target] = ""
                combined_parts.append(script_cache[js_target])
            combined_js = "\n".join(combined_parts)

            if not FILE_PROTO_RE.search(combined_js):
                errors.append(
                    f"{rel_page}: missing runtime 'file:' protocol adapter script"
                )
            if not is_404 and not REPLACE_STATE_RE.search(combined_js):
                errors.append(
                    f"{rel_page}: missing runtime history.replaceState handler to strip /index.html on http(s)"
                )

    audit_sitemap(root, errors)

    return {
        "ok": not errors,
        "site_root": str(root),
        "pages_checked": len(html_files),
        "refs_checked": refs_checked,
        "errors": errors,
    }


def main(argv: list[str] | None = None) -> int:
    argp = argparse.ArgumentParser(
        description="Audit a static site for clean http(s) URLs and local file:// compatibility."
    )
    argp.add_argument("site_root", help="Path to the static site root directory")
    argp.add_argument(
        "--exclude",
        action="append",
        default=[],
        metavar="NAME",
        help="Directory or file name to skip (repeatable)",
    )
    argp.add_argument(
        "--static-only",
        action="store_true",
        help="Skip runtime adapter checks ('file:' and replaceState)",
    )
    argp.add_argument(
        "--json",
        action="store_true",
        help="Emit a JSON report instead of plain text",
    )
    args = argp.parse_args(argv)

    result = audit_site(
        Path(args.site_root),
        excludes=args.exclude,
        static_only=args.static_only,
    )

    if args.json:
        print(json.dumps(result, ensure_ascii=False, indent=2))
    elif result["ok"]:
        print(
            f"OK: checked {result['pages_checked']} page(s) and "
            f"{result['refs_checked']} local ref(s) in {result['site_root']}"
        )
    else:
        errs = result["errors"]
        assert isinstance(errs, list)
        print(
            f"FAILED ({len(errs)} error(s)) in {result['site_root']}:",
            file=sys.stderr,
        )
        for err in errs:
            print(f"- {err}", file=sys.stderr)

    return 0 if result["ok"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
