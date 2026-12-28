# Runtime Protocol Adapters

Use one of the two classic-script patterns below. Never use `<script type="module">` because browsers block ES module loading on `file://` origins via CORS.

## Pattern A — Inline scripts (zero external JS / build-generated sites)

Emit `PATH_ADAPTER_SCRIPT` at the end of `<body>` on every normal page, and `FILE_404_ADAPTER_SCRIPT` on `404.html`.

Compact strings (ready to inline or embed in a build generator):

```js
const PATH_ADAPTER_SCRIPT =
  'if(location.protocol==="file:"){for(const a of document.querySelectorAll(\'a[href$="/"]\')){const h=a.getAttribute("href");if(h&&!h.startsWith("/")&&!h.startsWith("#")&&!/^[a-z][a-z0-9+.-]*:/i.test(h))a.setAttribute("href",h+"index.html")}}else if((location.protocol==="http:"||location.protocol==="https:")&&/\\/index\\.html$/i.test(location.pathname)&&typeof history!=="undefined"&&history.replaceState){try{history.replaceState(history.state,"",location.pathname.replace(/index\\.html$/i,"")+location.search+location.hash)}catch{}}';

const FILE_404_ADAPTER_SCRIPT =
  'if(location.protocol==="file:"){for(const l of document.querySelectorAll(\'link[rel="stylesheet"][href^="/"]\')){const h=l.getAttribute("href");if(h&&!h.startsWith("//"))l.setAttribute("href",h.slice(1))}for(const a of document.querySelectorAll(\'a[href^="/"]\')){const h=a.getAttribute("href");if(h&&!h.startsWith("//"))a.setAttribute("href",h==="/"?"./index.html":(h.endsWith("/")?h.slice(1)+"index.html":h.slice(1)))}}';
```

Readable equivalent:

```js
// Normal pages
if (location.protocol === "file:") {
  for (const a of document.querySelectorAll('a[href$="/"]')) {
    const h = a.getAttribute("href");
    if (h && !h.startsWith("/") && !h.startsWith("#") && !/^[a-z][a-z0-9+.-]*:/i.test(h)) {
      a.setAttribute("href", h + "index.html");
    }
  }
} else if (
  (location.protocol === "http:" || location.protocol === "https:") &&
  /\/index\.html$/i.test(location.pathname) &&
  typeof history !== "undefined" &&
  history.replaceState
) {
  try {
    history.replaceState(
      history.state,
      "",
      location.pathname.replace(/index\.html$/i, "") + location.search + location.hash
    );
  } catch {}
}
```

If a normal page contains root-relative links generated dynamically by JS, skip rewriting them under `file:` or rewrite them with explicit depth prefix.

If `404.html` also loads a shared `<script src="/assets/...">` or inline SVG/font assets, see Pattern B below.

## Pattern B — Shared `defer` JS + `404.html` `<head>` fallback

Use ES5 syntax when targeting older browsers or lightweight custom minifiers.

In your shared `assets/theme.js` (loaded via `<script src="assets/theme.min.js" defer>` on normal pages and `<script src="/assets/theme.min.js" defer>` on `404.html`):

```js
/* Local file:// preview: rewrite relative directory links to index.html;
   on http(s), strip direct /index.html from the address bar (skipping noindex/404 pages). */
if (location.protocol === 'file:') {
  document.querySelectorAll('a[href]').forEach(function (a) {
    var h = a.getAttribute('href');
    if (h && !/^[a-z][a-z0-9+.-]*:|^\/|^#/i.test(h) && /(^|\/)$|^\.\.?$/.test(h)) {
      a.setAttribute('href', h.replace(/\/?$/, '/') + 'index.html');
    }
  });
  // Optional: inject local fallbacks for file:// CORS-blocked assets (e.g. external SVG <use>).
} else if (
  (location.protocol === 'http:' || location.protocol === 'https:') &&
  /\/index\.html$/i.test(location.pathname) &&
  history.replaceState &&
  !document.querySelector('meta[name="robots"][content="noindex"]')
) {
  try {
    history.replaceState(
      history.state,
      '',
      location.pathname.replace(/index\.html$/i, '') + location.search + location.hash
    );
  } catch (e) {}
}
```

In `404.html` `<head>` (inline classic `<script>`, so stylesheets and shared JS still load when `404.html` is double-clicked directly from disk):

```js
if (location.protocol === 'file:') {
  var l = document.createElement('link');
  l.rel = 'stylesheet';
  l.href = 'assets/style.min.css';
  document.head.appendChild(l);
  document.addEventListener('DOMContentLoaded', function () {
    document.querySelectorAll('a[href^="/"]').forEach(function (el) {
      var h = el.getAttribute('href');
      if (h && h.indexOf('//') !== 0) {
        el.setAttribute('href', h === '/' ? './index.html' : h.slice(1).replace(/\/$/, '') + '/index.html');
      }
    });
    var sc = document.createElement('script');
    sc.src = 'assets/theme.min.js';
    sc.async = false;
    (document.body || document.head).appendChild(sc);
  });
}
```

Note: on `file:`, the original `<link rel="stylesheet" href="/assets/style.min.css">` and `<script src="/assets/theme.min.js">` simply fail harmlessly at the filesystem root while the relative copies load.

## Optional edge case — directory links with `?query` or `#hash`

If a site links to `sub/#section` or `sub/?tab=2`, match the path portion before `?` / `#` and splice `index.html` right before the suffix:

```js
var m = h.match(/^([^?#]*\/)(\?[^#]*)?(#.*)?$/);
if (m) {
  a.setAttribute('href', m[1] + 'index.html' + (m[2] || '') + (m[3] || ''));
}
```

## Offline VM verification harness

Run with Node.js to confirm all 5 scenarios without launching a browser:

```js
const assert = require("assert");
const fs = require("fs");
const vm = require("vm");

function runScript(code, { protocol, pathname, search = "", hash = "", noindex = false, anchors = [], links = [], state = { keep: 1 } }) {
  const replaceCalls = [];
  const mkEl = (attrs) => ({
    attrs: { ...attrs },
    getAttribute: (k) => attrs[k] ?? null,
    setAttribute: (k, v) => { attrs[k] = v; },
  });
  const aEls = anchors.map((href) => mkEl({ href }));
  const lEls = links.map((href) => mkEl({ rel: "stylesheet", href }));
  const document = {
    querySelector: (sel) => (sel.includes("noindex") && noindex ? {} : null),
    querySelectorAll: (sel) => {
      if (sel === "a[href]") return aEls;
      if (sel === 'a[href$="/"]') return aEls.filter((e) => (e.attrs.href || "").endsWith("/"));
      if (sel === 'a[href^="/"]') return aEls.filter((e) => (e.attrs.href || "").startsWith("/"));
      if (sel === 'link[rel="stylesheet"][href^="/"]') return lEls.filter((e) => (e.attrs.href || "").startsWith("/"));
      return [];
    },
  };
  const location = { protocol, pathname, search, hash };
  const history = { state, replaceState: (...args) => replaceCalls.push(args) };
  vm.runInNewContext(code, { location, document, history });
  return {
    anchors: aEls.map((e) => e.attrs.href),
    links: lEls.map((e) => e.attrs.href),
    replaceCalls,
    state,
  };
}

// Replace `code` / `code404` with your site's actual script strings.
// 1. https://example.com/index.html?a=1#b -> /?a=1#b (state preserved)
// 2. https://example.com/sub/index.html#sec -> /sub/#sec (state preserved)
// 3. https://example.com/sub/ -> no replaceState
// 4. https://example.com/missing/index.html (noindex/404) -> no replaceState, root-rel untouched
// 5. file:///repo/index.html, sub/index.html, and 404.html -> relative targets rewritten, externals untouched
```
