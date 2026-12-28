---
name: static-site-clean-urls
description: >-
  Design, migrate, audit, or cross-check static multi-page HTML sites so http://
  and https:// URLs stay clean without index.html (stripping direct /index.html
  via history.replaceState) while local file:// previews (including 404.html)
  still load styles, assets, and links properly. Includes a zero-dependency
  auditor script and unit tests. Not for SPAs using History API client-side
  routers without per-route index.html, SSR dev/runtime frameworks without
  static file:// output, or server-only rewrite rules.
---

# Static Site Clean URLs

Support both access modes on one static HTML output tree:

- **`http://` / `https://`** (production hosting or local HTTP servers): all internal URLs use trailing-slash directory paths without `index.html`. Direct visits to `/index.html` or `/<dir>/index.html` strip `index.html` in the address bar without reloading.
- **`file://`** (double-clicking any HTML file locally, including `404.html`): stylesheets, scripts, assets, and internal navigation all work natively (`index.html` appearing in the address bar under `file://` is expected).

## Choose the workflow

- **Audit only.** Run [scripts/check_static_urls.py](scripts/check_static_urls.py) against the site root and report findings without editing files.
- **Implement or migrate.** Apply the contract below using one of the adapter patterns in [references/runtime-adapters.md](references/runtime-adapters.md), add matching checks to the site's existing build script if it has one, rebuild outputs, and verify both static and runtime behavior.
- **Cross-check multiple sites.** Run the auditor on each site, compare runtime adapter behavior (including `404.html` and `history.state` preservation), and align gaps before finishing.

## Hard contract

1. **Static HTML — normal pages (non-`404.html`)**
   - Every local link and asset reference must be **relative** (no leading `/`) and must **not** contain `index.html`.
   - Directory links use trailing slashes (`./`, `../`, `sub/`, `../sub/`); asset paths use relative depth (`assets/...`, `../assets/...`).
2. **Static HTML — `404.html`**
   - Local links and asset references must be **root-relative** (leading `/`, no `index.html`) so unmatched nested URLs like `/a/b/c` resolve correctly on `http(s)`.
   - Declare `<meta name="robots" content="noindex">`.
3. **SEO and site metadata**
   - `<link rel="canonical">`, `og:url`, structured-data URLs, and `sitemap.xml` `<loc>` entries must use trailing-slash directory URLs without `index.html`.
4. **Runtime protocol adapter** (copy from [references/runtime-adapters.md](references/runtime-adapters.md))
   - Use a plain `<script>` (inline or `defer` external). **Never** use `<script type="module">` because browsers block ES modules over `file://` due to CORS.
   - **Normal pages on `file:`**: rewrite relative directory `<a href>` values (ending in `/` or `.` / `..`, excluding `/`, `#`, and RFC 3986 schemes matching `/^[a-z][a-z0-9+.-]*:/i`) to append `index.html` in the DOM so normal clicks and new-tab clicks open the local HTML file. When the site uses `file://` CORS-sensitive assets (external SVG `<use>`, CSS `mask-image`, etc.), inject local fallbacks inside the `file:` branch.
   - **Normal pages on `http:` / `https:`**: leave static links untouched. When `location.pathname` matches `/\/index\.html$/i` and the page is not `noindex`, call `history.replaceState(history.state, '', location.pathname.replace(/index\.html$/i, '') + location.search + location.hash)` inside `try/catch` (guarding `history.replaceState`).
   - **`404.html`**: leave links, stylesheets, and the address bar untouched on `http(s)`. Only when `location.protocol === 'file:'`, strip the leading `/` (excluding `//`) from root-relative local stylesheets/scripts and rewrite root-relative `<a href>` values (`/` → `./index.html`, `/dir/` → `dir/index.html`).
5. **Build-time regression guard**
   - Wire equivalent checks into the site's existing build/verify script when present (stripping HTML comments and `<script>` bodies so inline `file:` fallbacks and `speculationrules` exclusions do not cause false positives). Always validate with [scripts/check_static_urls.py](scripts/check_static_urls.py).

## Audit and verify

Run the zero-dependency auditor (`<skill-dir>` is this skill's root):

```sh
python3 "<skill-dir>/scripts/check_static_urls.py" /absolute/path/to/site
```

Useful flags:

- `--static-only`: skip runtime adapter presence checks (`file:` / `replaceState`) when auditing generated HTML fragments or pre-adapter sites.
- `--exclude NAME`: repeatable directory or file name to ignore (dot-directories, `node_modules`, and `__pycache__` are skipped by default).
- `--json`: emit a machine-readable JSON report (`ok`, `site_root`, `pages_checked`, `refs_checked`, `errors`).

When modifying a site's adapter scripts, also verify minified syntax (`node --check` on minified JS if applicable) and run the 5-scenario runtime matrix (using the Node `vm` harness in [references/runtime-adapters.md](references/runtime-adapters.md) or a browser):

| Scenario | Expected result |
| --- | --- |
| `https://example.com/index.html?a=1#b` (normal page) | `history.replaceState` called with existing `history.state` and `/?a=1#b`; links untouched |
| `https://example.com/sub/index.html#sec` (nested page) | `history.replaceState` called with existing `history.state` and `/sub/#sec`; links untouched |
| `https://example.com/sub/` (clean normal page) | `history.replaceState` not called; links untouched |
| `https://example.com/missing/index.html` (`404.html`) | Styles and root-relative links untouched; `history.replaceState` not called |
| `file:///.../index.html`, `sub/index.html`, and `404.html` | Directory links rewritten to `.../index.html` (every rewritten target exists on disk), `404.html` stylesheet loads relatively, external URLs and `#` anchors untouched |

## Pitfalls

1. **`<script type="module">` breaks `file://`.** Browsers enforce CORS on module scripts from `file://` origins. Use a classic inline or `defer` script.
2. **Omitting trailing slashes breaks static hosting and relative paths.** `/sub` without `/` triggers 301 redirects on GitHub Pages and similar hosts, and alters how relative `./`/`../` paths resolve.
3. **`history.replaceState(null, ...)` wipes existing `history.state`.** Always pass `history.state` as the first argument.
4. **Running `replaceState` on `404.html` hides broken URLs.** Gate on `!document.querySelector('meta[name="robots"][content="noindex"]')` or ship a dedicated `404.html` adapter that only handles `file:`.
5. **Naive `grep index.html` produces false positives.** It flags `404.html`'s inline `file:` fallback and `speculationrules` self-prefetch exclusions. Parse HTML or strip comments and `<script>` bodies first.
6. **Case-insensitive local filesystems hide Linux 404s.** macOS APFS allows `assets/Style.css` to open `assets/style.css`; [scripts/check_static_urls.py](scripts/check_static_urls.py) checks exact on-disk casing component-by-component.
7. **Custom JS minifiers can break regex literals.** Check that `/\/index\.html$/i` and `/index\.html$/i` survive minification using `node --check` and a VM execution test.

## Regression checks

Run the offline unit tests after changing `scripts/check_static_urls.py`:

```sh
python3 -m unittest discover -s "<skill-dir>/tests" -v
```
