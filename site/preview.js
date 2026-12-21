/* Pantograph's live preview. The app sends the HTML here; this page runs in a sandbox with no
   access to the app or your data, and styles the HTML with Tailwind's browser build. */
(function () {
  'use strict';
  var loaded = false;
  function useTailwind() {
    if (loaded) return;
    loaded = true;
    var s = document.createElement('script');
    s.src = 'https://cdn.jsdelivr.net/npm/@tailwindcss/browser@4';
    document.head.appendChild(s);
  }
  // A second safety net: the server already removed these, and the sandbox blocks the rest.
  function strip(root) {
    root.querySelectorAll('script, iframe, object, embed, link, meta, base, style').forEach(function (n) { n.remove(); });
    root.querySelectorAll('*').forEach(function (n) {
      [].slice.call(n.attributes).forEach(function (a) {
        if (/^on/i.test(a.name) || (/^(href|src|action|xlink:href|formaction)$/i.test(a.name) && /^\s*(javascript|vbscript|data:(?!image\/))/i.test(a.value))) n.removeAttribute(a.name);
      });
    });
  }
  window.addEventListener('message', function (ev) {
    var d = ev.data || {};
    if (typeof d.html !== 'string') return;
    if (d.tailwind) useTailwind();
    var doc = new DOMParser().parseFromString('<!doctype html><body>' + d.html, 'text/html');
    strip(doc.body);
    document.body.replaceChildren.apply(document.body, [].slice.call(doc.body.childNodes).map(function (n) { return document.importNode(n, true); }));
    document.body.addEventListener('click', function (e) { var a = e.target.closest && e.target.closest('a, button[type=submit], form'); if (a) e.preventDefault(); }, true);
    document.body.addEventListener('submit', function (e) { e.preventDefault(); }, true);
  });
  parent.postMessage({ previewReady: true }, '*');
})();
