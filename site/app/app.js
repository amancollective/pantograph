/* Pantograph's app: drop in a screenshot, get the code in your framework, see it live and ask
   for changes. On GitHub Pages (or with #demo) it runs a demo with three example screens: the same
   code as the server, on a pretend disk in this browser tab. Nothing is sent to an AI. */
(function () {
  'use strict';
  var E = window.PantographEngine;
  if (location.hash.indexOf('#demo') === 0) { try { sessionStorage.setItem('pantograph-demo', '1'); } catch (e) { /* private mode */ } history.replaceState(null, '', location.pathname + '#/'); }
  var DEMO = location.hostname.endsWith('github.io') || location.protocol === 'file:' || (function () { try { return sessionStorage.getItem('pantograph-demo') === '1'; } catch (e) { return false; } })();
  var S = null;
  var route = { view: 'new', arg: null };
  var ui = { tab: 'preview', width: 'full', editing: false, pending: null, busy: false };
  var $ = function (id) { return document.getElementById(id); };

  /* ------------------------------------------------------------ small helpers */
  function el(tag, attrs, kids) {
    var n = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      var v = attrs[k];
      if (v === undefined || v === null || v === false) return;
      if (k === 'text') n.textContent = v;
      else if (k === 'class') n.className = v;
      else if (k.slice(0, 2) === 'on') n.addEventListener(k.slice(2), v);
      else if (k === 'value') n.value = v;
      else if (k === 'checked' || k === 'disabled' || k === 'selected') n[k] = Boolean(v);
      else n.setAttribute(k, v === true ? '' : v);
    });
    (kids || []).forEach(function (c) { if (c !== null && c !== undefined && c !== false) n.appendChild(typeof c === 'string' || typeof c === 'number' ? document.createTextNode(String(c)) : c); });
    return n;
  }
  function toast(text) {
    var t = $('toast');
    t.textContent = text;
    t.hidden = false;
    clearTimeout(toast.timer);
    toast.timer = setTimeout(function () { t.hidden = true; }, 4200);
  }
  var conv = function (id) { return S.conversions.filter(function (c) { return c.id === id; })[0] || null; };
  function head(title, acts) { return el('div', { class: 'head' }, [el('h1', { text: title }), el('div', { class: 'acts' }, acts || [])]); }
  function field(label, input, hint) { return el('label', {}, [label, hint ? el('span', { class: 'hint', text: hint }) : null, input]); }
  function copy(text, done) {
    var ok = function () { toast(done || 'Copied.'); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(ok, function () { prompt('Copy this:', text); });
    else prompt('Copy this:', text);
  }
  function saveFile(name, text) {
    var url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
    var a = el('a', { href: url, download: name });
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
  }
  function imageUrl(c) { return DEMO ? '../examples/' + c.image.name : '/api/conversions/' + c.id + '/image'; }
  function fwSelect(value, onchange) { return el('select', { 'aria-label': 'Framework', onchange: onchange }, Object.keys(E.FRAMEWORKS).map(function (k) { return el('option', { value: k, text: E.FRAMEWORKS[k].label, selected: k === value }); })); }
  function when(iso) { try { return new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }).format(new Date(iso)); } catch (e) { return iso.slice(0, 16); } }

  /* ------------------------------------------------------------ talking to the server, or the demo */
  async function api(method, path, body, headers) {
    if (DEMO) return demo(method, path, body);
    var raw = body instanceof Blob;
    var res = await fetch(path, { method: method, credentials: 'same-origin', headers: Object.assign({ 'X-Pantograph': '1' }, body !== undefined && !raw ? { 'Content-Type': 'application/json' } : {}, headers || {}), body: body === undefined ? undefined : raw ? body : JSON.stringify(body) });
    var data = {};
    try { data = await res.json(); } catch (e) { /* not JSON */ }
    if (res.status === 401) { showLogin(data.passwordSet); throw new Error(data.error || 'Please sign in.'); }
    if (!res.ok) throw new Error(data.error || 'Something went wrong. Try again.');
    if (data.conversions) S = data;
    return data;
  }
  async function act(method, path, body, done) {
    try { var r = await api(method, path, body); if (done) toast(typeof done === 'function' ? done(r) : done); render(); return r; } catch (e) { toast(e.message); return null; }
  }

  /* ------------------------------------------------------------ the demo */
  var D = null;
  function demoState() { return JSON.parse(JSON.stringify(E.appState(D, { passwordSet: true, demo: true, aiKey: 'demo' }))); }
  async function demo(method, path, body) {
    var route = path.split('?')[0];
    var data = {};
    if (route === '/api/convert' || /\/refine$/.test(route)) throw new Error('In the demo, nothing is sent to an AI. Try changing the HTML yourself with Edit, or install Pantograph and add your own key.');
    if (route !== '/api/state') {
      try { var r = E.handle(D, method, route, body); if (!r) throw new Error('Not found.'); data = r.data; } catch (e) { throw new Error(e.message); }
    }
    S = Object.assign(demoState(), data);
    return S;
  }
  var EXAMPLES = [
    { name: 'Stats row', file: 'stats-row.png', fw: 'react', notes: 'The numbers sit in white cards with a thin border. I used green and red badges for the changes.', versions: [
      ['', '<section class="bg-stone-50 p-10">\n<h2 class="font-semibold text-xl text-stone-900">This week</h2>\n<div class="mt-6 grid gap-5 md:grid-cols-3">\n<div class="rounded-2xl border border-stone-200 bg-white p-6"><p class="text-sm text-stone-500">Revenue</p><p class="mt-3 text-3xl font-semibold text-stone-900">$48,210</p><p class="mt-4 flex items-center gap-2 text-xs"><span class="rounded-full bg-green-100 px-2.5 py-1 font-semibold text-green-700">+12.4%</span><span class="text-stone-400">vs last week</span></p></div>\n<div class="rounded-2xl border border-stone-200 bg-white p-6"><p class="text-sm text-stone-500">New customers</p><p class="mt-3 text-3xl font-semibold text-stone-900">312</p><p class="mt-4 flex items-center gap-2 text-xs"><span class="rounded-full bg-green-100 px-2.5 py-1 font-semibold text-green-700">+8.1%</span><span class="text-stone-400">vs last week</span></p></div>\n<div class="rounded-2xl border border-stone-200 bg-white p-6"><p class="text-sm text-stone-500">Refunds</p><p class="mt-3 text-3xl font-semibold text-stone-900">$1,104</p><p class="mt-4 flex items-center gap-2 text-xs"><span class="rounded-full bg-red-100 px-2.5 py-1 font-semibold text-red-700">-2.3%</span><span class="text-stone-400">vs last week</span></p></div>\n</div>\n</section>'] ] },
    { name: 'Sign in form', file: 'sign-in.png', fw: 'vue', notes: '', versions: [
      ['Use a cyan accent', '<div class="flex min-h-screen items-center justify-center bg-slate-900 p-6">\n<form class="w-full max-w-md rounded-2xl bg-slate-800 p-9">\n<div class="mx-auto h-10 w-10 rounded-full bg-cyan-400"></div>\n<h1 class="mt-6 text-center text-2xl font-semibold text-slate-50">Sign in to Larkspur</h1>\n<p class="mt-2 text-center text-sm text-slate-400">Welcome back. Enter your details.</p>\n<label for="email" class="mt-8 block text-sm font-semibold text-slate-200">Email</label>\n<input id="email" type="email" placeholder="you@company.com" class="mt-2 w-full rounded-lg border border-slate-700 bg-slate-900 px-3.5 py-2.5 text-slate-100 placeholder:text-slate-500">\n<div class="mt-6 flex items-center justify-between"><label for="password" class="text-sm font-semibold text-slate-200">Password</label><a href="#" class="text-sm text-cyan-400">Forgot it?</a></div>\n<input id="password" type="password" class="mt-2 w-full rounded-lg border border-slate-700 bg-slate-900 px-3.5 py-2.5 text-slate-100">\n<button type="submit" class="mt-6 w-full rounded-lg bg-cyan-400 py-3 font-semibold text-slate-900">Sign in</button>\n<p class="mt-8 text-center text-sm text-slate-400">New here? <a href="#" class="text-slate-200 underline">Create an account</a></p>\n</form>\n</div>'] ] },
    { name: 'Pricing card', file: 'pricing-card.png', fw: 'html', notes: 'The check marks are small inline icons, so there are no images to download.', versions: [
      ['', '<div class="flex justify-center bg-slate-100 p-10">\n<div class="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-9">\n<p class="text-sm font-semibold text-slate-500">Pro</p>\n<p class="mt-3 text-5xl font-semibold text-slate-900">$24<span class="text-base font-normal text-slate-500">/month</span></p>\n<p class="mt-4 text-slate-600">For small teams shipping every week.</p>\n<ul class="mt-8 space-y-4 text-slate-700">\n<li class="flex items-center gap-3"><svg viewBox="0 0 20 20" class="h-5 w-5 rounded-full bg-indigo-100 p-1 text-indigo-600" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true"><path d="M5 10l3 3 7-7"/></svg>Unlimited projects</li>\n<li class="flex items-center gap-3"><svg viewBox="0 0 20 20" class="h-5 w-5 rounded-full bg-indigo-100 p-1 text-indigo-600" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true"><path d="M5 10l3 3 7-7"/></svg>Team sharing</li>\n<li class="flex items-center gap-3"><svg viewBox="0 0 20 20" class="h-5 w-5 rounded-full bg-indigo-100 p-1 text-indigo-600" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true"><path d="M5 10l3 3 7-7"/></svg>Priority support</li>\n<li class="flex items-center gap-3"><svg viewBox="0 0 20 20" class="h-5 w-5 rounded-full bg-indigo-100 p-1 text-indigo-600" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true"><path d="M5 10l3 3 7-7"/></svg>Custom domains</li>\n</ul>\n<button class="mt-10 w-full rounded-lg bg-indigo-600 py-3.5 font-semibold text-white">Get started</button>\n</div>\n</div>'],
      ['Make the button stretch less on wide screens and add a note under it', '<div class="flex justify-center bg-slate-100 p-10">\n<div class="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-9">\n<p class="text-sm font-semibold text-slate-500">Pro</p>\n<p class="mt-3 text-5xl font-semibold text-slate-900">$24<span class="text-base font-normal text-slate-500">/month</span></p>\n<p class="mt-4 text-slate-600">For small teams shipping every week.</p>\n<ul class="mt-8 space-y-4 text-slate-700">\n<li class="flex items-center gap-3"><svg viewBox="0 0 20 20" class="h-5 w-5 rounded-full bg-indigo-100 p-1 text-indigo-600" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true"><path d="M5 10l3 3 7-7"/></svg>Unlimited projects</li>\n<li class="flex items-center gap-3"><svg viewBox="0 0 20 20" class="h-5 w-5 rounded-full bg-indigo-100 p-1 text-indigo-600" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true"><path d="M5 10l3 3 7-7"/></svg>Team sharing</li>\n<li class="flex items-center gap-3"><svg viewBox="0 0 20 20" class="h-5 w-5 rounded-full bg-indigo-100 p-1 text-indigo-600" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true"><path d="M5 10l3 3 7-7"/></svg>Priority support</li>\n<li class="flex items-center gap-3"><svg viewBox="0 0 20 20" class="h-5 w-5 rounded-full bg-indigo-100 p-1 text-indigo-600" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true"><path d="M5 10l3 3 7-7"/></svg>Custom domains</li>\n</ul>\n<button class="mx-auto mt-10 block w-full rounded-lg bg-indigo-600 px-8 py-3.5 font-semibold text-white sm:w-auto">Get started</button>\n<p class="mt-3 text-center text-sm text-slate-500">14 days free. No card needed.</p>\n</div>\n</div>'] ] },
  ];
  function demoSeed() {
    D = new E.Store('demo');
    D.setSettings({ framework: 'react' });
    EXAMPLES.forEach(function (x) {
      var c = D.add({ name: x.name, image: { data: new Uint8Array([0]), type: 'image/png', name: x.file }, framework: x.fw, ask: x.versions[0][0], answer: { html: x.versions[0][1], notes: x.notes } });
      x.versions.slice(1).forEach(function (v) { D.addVersion(c.id, { ask: v[0], answer: { html: v[1], notes: '' }, by: 'ai' }); });
    });
  }

  /* ------------------------------------------------------------ sign-in */
  function showLogin(passwordSet) {
    $('shell').hidden = true;
    $('login').hidden = false;
    $('login-error').textContent = passwordSet === false ? 'Pantograph only opens from the computer it runs on until you set PANTOGRAPH_PASSWORD.' : '';
    $('login-password').focus();
  }
  $('login-form').addEventListener('submit', async function (ev) {
    ev.preventDefault();
    try {
      var res = await fetch('/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Pantograph': '1' }, body: JSON.stringify({ password: $('login-password').value }) });
      var d = await res.json();
      if (!res.ok) { $('login-error').textContent = d.error; return; }
      $('login-password').value = '';
      await boot();
    } catch (e) { $('login-error').textContent = 'Pantograph can\'t be reached. Is it running?'; }
  });

  /* ------------------------------------------------------------ views */
  function viewNew() {
    var out = [head('New screen')];
    if (!S.settings.ai.hasKey && !DEMO) out.push(el('p', { class: 'notice warn' }, ['Add your Claude or OpenAI API key in ', el('a', { href: '#/settings', text: 'Settings' }), ' first. Pantograph uses your own key.']));
    var p = ui.pending;
    var input = el('input', { type: 'file', accept: '.png,.jpg,.jpeg,.webp,.gif', 'aria-label': 'Screenshot' });
    var take = function (file) {
      if (!file) return;
      if (!/^image\/(png|jpeg|webp|gif)$/.test(file.type)) { toast('Screenshots can be PNG, JPG, WebP or GIF.'); return; }
      if (file.size > 8 * 1048576) { toast('Screenshots can be up to 8 MB.'); return; }
      if (ui.pending && ui.pending.url) URL.revokeObjectURL(ui.pending.url);
      ui.pending = { file: file, name: file.name || 'screenshot.png', url: URL.createObjectURL(file) };
      render();
    };
    input.addEventListener('change', function () { take(input.files[0]); });
    var drop = el('div', { class: 'drop' }, [el('p', {}, [el('b', { text: 'Drop a screenshot or mockup here' }), ', paste it, or choose a file. PNG, JPG, WebP or GIF, up to 8 MB.']), input, p ? el('img', { src: p.url, alt: 'The screenshot you chose' }) : null]);
    ['dragover', 'dragenter'].forEach(function (e) { drop.addEventListener(e, function (ev) { ev.preventDefault(); drop.classList.add('over'); }); });
    ['dragleave', 'drop'].forEach(function (e) { drop.addEventListener(e, function () { drop.classList.remove('over'); }); });
    drop.addEventListener('drop', function (ev) { ev.preventDefault(); take(ev.dataTransfer.files[0]); });
    var fw = fwSelect(S.settings.framework);
    var notes = el('input', { type: 'text', placeholder: 'e.g. It\'s a dashboard card. Use our indigo for buttons.', maxlength: 500 });
    var go = el('button', { class: 'btn primary', type: 'button', disabled: !p || ui.busy, text: ui.busy ? 'Working on it…' : 'Make the code', onclick: async function () {
      ui.busy = true; render();
      try {
        var r = await api('POST', '/api/convert', p.file, { 'X-Filename': encodeURIComponent(p.name), 'X-Framework': fw.value, 'X-Notes': encodeURIComponent(notes.value) });
        ui.pending = null; ui.tab = 'preview';
        location.hash = '#/s/' + r.id;
      } catch (e) { toast(e.message); }
      ui.busy = false; render();
    } });
    out.push(drop, el('div', { class: 'gap' }), el('div', { class: 'card form' }, [el('div', { class: 'row' }, [field('Framework', fw), field('Notes for the AI (optional)', notes)]),
      el('div', { class: 'acts' }, [go, ui.busy ? el('span', { class: 'mute' }, [el('span', { class: 'spinner', 'aria-hidden': 'true' }), ' Your AI model is reading the screenshot. This usually takes under a minute.']) : null])]));
    if (S.conversions.length) out.push(el('p', { class: 'mute', text: 'Or open one of your screens on the left.' }));
    return out;
  }

  function viewScreen(c) {
    if (!c) return [head('Not found'), el('p', { text: 'That screen isn\'t here any more.' })];
    var v = c.versions[c.current];
    var code = E.codeFor(c.framework, v.html, c.name);
    var out = [head(c.name, [
      fwSelect(c.framework, function () { act('PUT', '/api/conversions/' + c.id, { framework: this.value }); }),
      c.versions.length > 1 ? el('select', { 'aria-label': 'Version', onchange: function () { act('PUT', '/api/conversions/' + c.id, { current: Number(this.value) }); } }, c.versions.map(function (x) { return el('option', { value: String(x.n), text: 'Version ' + x.n + (x.by === 'you' ? ' (yours)' : ''), selected: x === v }); })) : null,
      el('button', { class: 'btn small', type: 'button', text: 'Rename', onclick: function () { var n = prompt('Name', c.name); if (n) act('PUT', '/api/conversions/' + c.id, { name: n }, 'Renamed.'); } }),
      el('button', { class: 'btn small danger', type: 'button', text: 'Delete', onclick: function () { if (confirm('Delete ' + c.name + ' and its screenshot?')) act('DELETE', '/api/conversions/' + c.id, undefined, 'Deleted.').then(function (r) { if (r) location.hash = '#/new'; }); } }),
    ])];
    out.push(el('p', { class: 'versions', text: 'Version ' + v.n + ' of ' + c.versions.length + ', ' + (v.by === 'you' ? 'edited by you' : v.ask && v.n > 1 ? 'after "' + v.ask + '"' : 'from the screenshot') + ', ' + when(v.at) + '.' }));
    if (v.notes) out.push(el('p', { class: 'note', text: 'From the AI: ' + v.notes }));
    if (v.removed && v.removed.length) out.push(el('p', { class: 'note', text: 'Pantograph took out parts that could run code: ' + v.removed.join(', ') + '.' }));
    var tabs = el('div', { class: 'tabs', role: 'group', 'aria-label': 'Show' }, [['preview', 'Preview'], ['code', 'Code'], ['edit', 'Edit HTML']].map(function (t) { return el('button', { class: 'tab', type: 'button', 'aria-pressed': String(ui.tab === t[0]), text: t[1], onclick: function () { ui.tab = t[0]; render(); } }); }));
    var widths = ui.tab === 'preview' ? el('div', { class: 'tabs', role: 'group', 'aria-label': 'Preview width' }, [['phone', 'Phone'], ['tablet', 'Tablet'], ['full', 'Full width']].map(function (t) { return el('button', { class: 'tab', type: 'button', 'aria-pressed': String(ui.width === t[0]), text: t[1], onclick: function () { ui.width = t[0]; render(); } }); })) : null;
    var right;
    if (ui.tab === 'preview') {
      var frame = el('iframe', { title: 'Live preview of ' + c.name, sandbox: 'allow-scripts', src: '../preview.html', referrerpolicy: 'no-referrer' });
      var wrap = el('div', { class: 'frame' }, [frame]);
      wrap.style.width = ui.width === 'phone' ? '390px' : ui.width === 'tablet' ? '768px' : '100%';
      var sendHtml = function () { try { frame.contentWindow.postMessage({ html: v.html, tailwind: S.settings.previewCdn }, '*'); } catch (e) { /* not loaded */ } };
      frame.addEventListener('load', sendHtml);
      window.__pantographPreview = { frame: frame, send: sendHtml };
      right = el('div', {}, [wrap, S.settings.previewCdn ? null : el('p', { class: 'hint', text: 'The preview isn\'t styled, because loading Tailwind from its CDN is off in Settings.' })]);
    } else if (ui.tab === 'code') {
      right = el('div', {}, [el('div', { class: 'acts' }, [
        el('button', { class: 'btn small primary', type: 'button', text: 'Copy', onclick: function () { copy(code.code, 'Copied the ' + E.FRAMEWORKS[c.framework].label + ' code.'); } }),
        el('button', { class: 'btn small', type: 'button', text: 'Download ' + code.file, onclick: function () { saveFile(code.file, code.code); } }),
        el('button', { class: 'btn small', type: 'button', text: 'Download as a page', onclick: function () { saveFile(code.file.replace(/\.\w+$/, '') + '-page.html', E.toPage(v.html, c.name)); } }),
      ]), el('div', { class: 'gap' }), el('pre', { class: 'code', tabindex: '0', 'aria-label': 'The code', text: code.code })]);
    } else {
      var ta = el('textarea', { class: 'code', spellcheck: 'false', 'aria-label': 'The HTML' }); ta.value = v.html;
      right = el('div', { class: 'form' }, [el('p', { class: 'hint', text: 'Change the HTML yourself. Saving makes a new version, and the React, Vue and Svelte code follow it.' }), ta,
        el('div', { class: 'acts' }, [el('button', { class: 'btn primary', type: 'button', text: 'Save as a new version', onclick: function () { act('POST', '/api/conversions/' + c.id + '/html', { html: ta.value }, 'Saved as a new version.').then(function (r) { if (r) { ui.tab = 'preview'; render(); } }); } })])]);
    }
    var askIn = el('input', { type: 'text', placeholder: 'Ask for a change, e.g. "stack the cards on phones" or "make the button indigo"', 'aria-label': 'Ask for a change', maxlength: 1000 });
    var askBtn = el('button', { class: 'btn primary', type: 'button', text: ui.busy ? 'Working on it…' : 'Ask', disabled: ui.busy, onclick: async function () {
      if (!askIn.value.trim()) { askIn.focus(); return; }
      ui.busy = true; render();
      try { await api('POST', '/api/conversions/' + c.id + '/refine', { ask: askIn.value }); ui.tab = 'preview'; toast('Done. This is a new version; the old one is in the list.'); } catch (e) { toast(e.message); }
      ui.busy = false; render();
    } });
    askIn.addEventListener('keydown', function (ev) { if (ev.key === 'Enter') askBtn.click(); });
    out.push(el('div', { class: 'stage' }, [
      el('div', { class: 'shot' }, [el('p', { class: 'hint', text: 'The screenshot' }), el('img', { src: imageUrl(c), alt: 'The screenshot this code was made from' })]),
      el('div', {}, [el('div', { class: 'bar-row' }, [tabs, widths]), right, el('div', { class: 'ask' }, [askIn, askBtn])]),
    ]));
    return out;
  }

  function viewSettings() {
    var s = S.settings;
    var provider = el('select', { disabled: s.ai.keyFromServer }, [['anthropic', 'Claude (Anthropic)'], ['openai', 'OpenAI']].map(function (o) { return el('option', { value: o[0], text: o[1], selected: o[0] === s.ai.provider }); }));
    var key = el('input', { type: 'password', autocomplete: 'off', placeholder: s.ai.hasKey ? 'A key is saved. Type a new one to replace it.' : 'Paste your API key', disabled: s.ai.keyFromServer });
    var model = el('input', { type: 'text', value: s.ai.model, placeholder: s.ai.provider === 'openai' ? 'gpt-4.1' : 'claude-opus-5-5' });
    var fw = fwSelect(s.framework);
    var cdn = el('input', { type: 'checkbox', checked: s.previewCdn });
    return [head('Settings'),
      el('div', { class: 'card form' }, [el('h2', { text: 'Your AI key' }),
        el('p', { class: 'mute', text: 'Pantograph sends each screenshot, with your notes or the change you ask for, to the AI service you pick, using your key. You pay the service for what you use. Nothing else leaves your server, and the key never goes to the browser.' }),
        s.ai.keyFromServer ? el('p', { class: 'mute', text: 'The key is set on the server (PANTOGRAPH_AI_KEY), so it isn\'t changed here.' }) : null,
        el('div', { class: 'row' }, [field('Service', provider), field('API key', key), field('Model', model, 'Leave empty for the default')]),
        el('div', { class: 'acts' }, [el('button', { class: 'btn primary', type: 'button', text: 'Save', onclick: function () {
          var body = { ai: { model: model.value } };
          if (!s.ai.keyFromServer) { body.ai.provider = provider.value; if (key.value) body.ai.key = key.value; }
          act('PUT', '/api/settings', body, 'Saved.');
        } }), s.ai.hasKey && !s.ai.keyFromServer && !DEMO ? el('button', { class: 'btn danger', type: 'button', text: 'Remove key', onclick: function () { act('PUT', '/api/settings', { ai: { key: '' } }, 'Key removed.'); } }) : null])]),
      el('div', { class: 'card form' }, [el('h2', { text: 'Code and preview' }), field('Framework for new screens', fw),
        el('label', { class: 'check' }, [cdn, 'Style the preview with Tailwind\'s browser build, from cdn.jsdelivr.net']),
        el('p', { class: 'hint', text: 'The preview runs in a sandbox that can\'t reach the app or send anything. With this off, the preview shows the structure without styles.' }),
        el('div', { class: 'acts' }, [el('button', { class: 'btn primary', type: 'button', text: 'Save', onclick: function () { act('PUT', '/api/settings', { framework: fw.value, previewCdn: cdn.checked }, 'Saved.'); } })])]),
      DEMO ? null : el('div', { class: 'card' }, [el('h2', { text: 'Sign out' }), el('button', { class: 'btn', type: 'button', text: 'Sign out', onclick: async function () { await fetch('/api/logout', { method: 'POST', headers: { 'X-Pantograph': '1' } }); location.reload(); } })]),
    ];
  }

  /* ------------------------------------------------------------ routing */
  function readRoute() {
    var parts = location.hash.replace(/^#\/?/, '').split('/');
    if (parts[0] === 's' && parts[1]) route = { view: 's', arg: parts[1] };
    else if (parts[0] === 'settings') route = { view: 'settings' };
    else if (parts[0] === 'new') route = { view: 'new' };
    else route = { view: S && S.conversions.length ? 's' : 'new', arg: S && S.conversions.length ? S.conversions[0].id : null };
  }
  function render() {
    if (!S) return;
    var main = $('main');
    var y = window.scrollY;
    var views = route.view === 's' ? viewScreen(conv(route.arg)) : route.view === 'settings' ? viewSettings() : viewNew();
    main.className = route.view === 's' ? 'wide' : '';
    main.replaceChildren.apply(main, views.filter(Boolean));
    document.querySelectorAll('[data-nav]').forEach(function (a) { if (a.dataset.nav === route.view) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
    $('screens').replaceChildren.apply($('screens'), S.conversions.map(function (c) {
      var a = el('a', { href: '#/s/' + c.id }, [el('img', { src: imageUrl(c), alt: '', loading: 'lazy' }), el('span', { text: c.name })]);
      if (route.view === 's' && route.arg === c.id) a.setAttribute('aria-current', 'page');
      return a;
    }));
    window.scrollTo(0, y);
  }
  window.addEventListener('hashchange', function () { readRoute(); render(); window.scrollTo(0, 0); $('main').focus({ preventScroll: true }); });
  window.addEventListener('message', function (ev) { var p = window.__pantographPreview; if (p && ev.source === p.frame.contentWindow && ev.data && ev.data.previewReady) p.send(); });
  document.addEventListener('paste', function (ev) {
    var item = [].slice.call((ev.clipboardData || {}).items || []).filter(function (i) { return /^image\//.test(i.type); })[0];
    if (!item) return;
    var f = item.getAsFile();
    if (!f) return;
    if (route.view !== 'new') location.hash = '#/new';
    setTimeout(function () { ui.pending = { file: f, name: 'pasted.png', url: URL.createObjectURL(f) }; render(); }, 0);
  });

  async function boot() {
    if (DEMO) { $('demo-bar').hidden = false; demoSeed(); S = demoState(); }
    else await api('GET', '/api/state');
    $('login').hidden = true;
    $('shell').hidden = false;
    readRoute();
    render();
  }
  boot().catch(function (e) { if (!$('login').hidden) return; document.body.appendChild(el('p', { class: 'error pad', text: e.message })); });
})();
