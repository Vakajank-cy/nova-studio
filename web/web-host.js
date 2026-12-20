// Nova Studio for the browser, Android and iPhone/iPad.
// Gives the page the same window.nova API the desktop app has, but everything lives in the browser:
// projects are kept in IndexedDB, the preview is built from those files, the Tutor talks to Gemini
// directly. Things that need a real computer (terminal, git, local builds, emulator) say so politely.
(function () {
  'use strict';
  const VERSION = '__VERSION__';
  const ROOT = '/Projects';
  const IGNORE = new Set(['node_modules', '.git', '.dart_tool', 'build', '.idea', '.gradle', '.DS_Store']);
  const DESKTOP = 'https://github.com/Vakajank-cy/nova-studio/releases/latest';
  const lang = () => { try { const s = JSON.parse(localStorage.getItem('nova.settings') || '{}'); const l = (s.tutor && s.tutor.lang) || (navigator.language || 'en').slice(0, 2); return l === 'lt' ? 'lt' : l === 'ru' ? 'ru' : 'en'; } catch { return 'en'; } };
  const say = (en, lt, ru) => ({ en, lt, ru }[lang()] || en);
  const onlyDesktop = () => say('This needs the Nova Studio app on a computer (Windows, Mac or Linux).', 'Tam reikia Nova Studio programos kompiuteryje (Windows, Mac ar Linux).', 'Для этого нужна программа Nova Studio на компьютере (Windows, Mac или Linux).');

  // ---------------- files (in memory, saved to IndexedDB) ----------------
  const files = new Map();   // path -> { dir: true } | { text } | { blob }
  let db = null;
  function idb() {
    return new Promise((res) => {
      let r;
      try { r = indexedDB.open('nova-studio', 1); } catch { return res(null); }
      r.onupgradeneeded = () => r.result.createObjectStore('files');
      r.onsuccess = () => res(r.result);
      r.onerror = () => res(null);
    });
  }
  function tx(mode, fn) {
    if (!db) return Promise.resolve();
    return new Promise((res) => { const t = db.transaction('files', mode); fn(t.objectStore('files')); t.oncomplete = res; t.onerror = res; t.onabort = res; });
  }
  const persist = (p) => tx('readwrite', (s) => { const v = files.get(p); v ? s.put(v, p) : s.delete(p); });
  const norm = (p) => ('/' + String(p || '').replace(/\\/g, '/').split('/').filter((x) => x && x !== '.').join('/'));
  const parent = (p) => p.slice(0, p.lastIndexOf('/')) || '/';
  const base = (p) => p.slice(p.lastIndexOf('/') + 1);
  function mkdirs(p) { const parts = norm(p).split('/').filter(Boolean); let cur = ''; for (const x of parts) { cur += '/' + x; if (!files.has(cur)) { files.set(cur, { dir: true }); persist(cur); } } }
  function put(p, v) { p = norm(p); mkdirs(parent(p)); files.set(p, v); return persist(p); }
  function children(dir) { dir = norm(dir); const pre = dir === '/' ? '/' : dir + '/'; const out = []; for (const k of files.keys()) if (k.startsWith(pre) && !k.slice(pre.length).includes('/') && k !== dir) out.push(k); return out; }
  function subtree(dir) { dir = norm(dir); const pre = dir + '/'; return [...files.keys()].filter((k) => k === dir || k.startsWith(pre)); }

  const ready = (async () => {
    db = await idb();
    if (db) await tx('readonly', (s) => { const c = s.openCursor(); c.onsuccess = () => { const cur = c.result; if (cur) { files.set(cur.key, cur.value); cur.continue(); } }; });
    mkdirs(ROOT);
  })();

  // ---------------- small helpers ----------------
  function pick(accept, multiple, folder) {
    return new Promise((res) => {
      const i = document.createElement('input');
      i.type = 'file'; if (accept) i.accept = accept; i.multiple = !!multiple; if (folder) i.webkitdirectory = true;
      i.onchange = () => res([...i.files]);
      i.addEventListener('cancel', () => res([]));
      i.click();
    });
  }
  const isText = (f) => /^text\/|json|javascript|xml|svg/.test(f.type) || /\.(html?|css|js|mjs|ts|json|md|txt|dart|py|java|kt|swift|xml|yaml|yml|toml|gradle|svg|csv)$/i.test(f.name);
  async function storeFile(path, f) { return put(path, isText(f) ? { text: await f.text() } : { blob: f }); }
  function uniq(path) { let p = path, k = 1; while (files.has(p)) p = path.replace(/(\.\w+)?$/, (m) => '-' + k++ + m); return p; }
  const download = (blob, name) => { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); };
  const task = [];
  const emitTask = (m) => task.forEach((cb) => { try { cb(m); } catch {} });

  // a small chooser for projects, drawn over the page
  function chooser(title, items, extra) {
    return new Promise((res) => {
      const back = document.createElement('div');
      back.style.cssText = 'position:fixed;inset:0;z-index:99999;background:rgba(0,0,0,.45);display:grid;place-items:center;font:14px system-ui,sans-serif';
      const box = document.createElement('div');
      box.style.cssText = 'background:#1a1d33;color:#e8eaf6;border:1px solid #ffffff22;border-radius:14px;padding:16px;min-width:280px;max-width:90vw;max-height:80vh;overflow:auto;box-shadow:0 20px 60px #0008';
      const h = document.createElement('div'); h.textContent = title; h.style.cssText = 'font-weight:700;font-size:16px;margin-bottom:10px'; box.appendChild(h);
      const btn = (label, val, style) => { const b = document.createElement('button'); b.textContent = label; b.style.cssText = 'display:block;width:100%;text-align:left;padding:10px 12px;margin:4px 0;border-radius:10px;border:1px solid #ffffff1a;background:' + (style || '#ffffff0d') + ';color:inherit;font:inherit;cursor:pointer'; b.onclick = () => { back.remove(); res(val); }; box.appendChild(b); };
      if (!items.length) { const e = document.createElement('div'); e.textContent = say('No projects yet.', 'Projektų dar nėra.', 'Проектов пока нет.'); e.style.opacity = '.7'; e.style.margin = '6px 2px 10px'; box.appendChild(e); }
      items.forEach((it) => btn('📁 ' + it.label, it.value));
      (extra || []).forEach((it) => btn(it.label, it.value, '#5b5bff33'));
      btn(say('Cancel', 'Atšaukti', 'Отмена'), null, 'transparent');
      back.onclick = (e) => { if (e.target === back) { back.remove(); res(null); } };
      back.appendChild(box); document.body.appendChild(back);
    });
  }
  async function importFolder() {
    const list = await pick('', true, true);
    if (!list.length) return null;
    const top = (list[0].webkitRelativePath || list[0].name).split('/')[0] || 'Project';
    const dir = uniq(ROOT + '/' + top.replace(/[\\/:*?"<>|]+/g, '-'));
    for (const f of list) {
      const rel = (f.webkitRelativePath || f.name).split('/').slice(1).join('/');
      if (!rel || rel.split('/').some((x) => IGNORE.has(x))) continue;
      if (f.size > 20 * 1024 * 1024) continue;
      await storeFile(dir + '/' + rel, f);
    }
    mkdirs(dir);
    return dir;
  }

  // ---------------- preview: the page is rebuilt from the stored files ----------------
  let previewDir = ROOT;
  const urls = new Map();   // path -> blob url (pictures, scripts, styles)
  const MIME = { html: 'text/html', htm: 'text/html', css: 'text/css', js: 'text/javascript', mjs: 'text/javascript', json: 'application/json', svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', ico: 'image/x-icon', mp3: 'audio/mpeg', wav: 'audio/wav', ogg: 'audio/ogg', mp4: 'video/mp4', woff2: 'font/woff2', woff: 'font/woff', ttf: 'font/ttf', txt: 'text/plain' };
  const mime = (p) => MIME[(p.split('.').pop() || '').toLowerCase()] || 'application/octet-stream';
  function resolve(fromFile, ref) {
    if (!ref || /^(?:[a-z][\w+.-]*:|\/\/|#|data:|blob:)/i.test(ref)) return null;
    const clean = ref.split(/[?#]/)[0];
    const start = clean.startsWith('/') ? previewDir : parent(fromFile);
    const parts = (start + '/' + clean.replace(/^\/+/, '')).split('/');
    const out = [];
    for (const x of parts) { if (!x || x === '.') continue; if (x === '..') out.pop(); else out.push(x); }
    return '/' + out.join('/');
  }
  function fileUrl(p, depth) {
    const f = files.get(p);
    if (!f || f.dir) return null;
    if (urls.has(p)) URL.revokeObjectURL(urls.get(p));
    let body;
    if (f.blob) body = f.blob;
    else if (/\.css$/i.test(p)) body = new Blob([rewriteCss(p, f.text, depth)], { type: 'text/css' });
    else if (/\.html?$/i.test(p)) body = new Blob([rewriteHtml(p, f.text, depth)], { type: 'text/html' });
    else body = new Blob([f.text], { type: mime(p) });
    const u = URL.createObjectURL(body);
    urls.set(p, u);
    return u;
  }
  function swap(fromFile, ref, depth) { const t = resolve(fromFile, ref); if (!t || !files.has(t) || depth > 4) return null; return fileUrl(t, depth + 1); }
  function rewriteCss(p, css, depth = 0) {
    return css.replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/g, (m, q, ref) => { const u = swap(p, ref, depth); return u ? 'url("' + u + '")' : m; })
      .replace(/@import\s+(['"])([^'"]+)\1/g, (m, q, ref) => { const u = swap(p, ref, depth); return u ? '@import "' + u + '"' : m; });
  }
  function rewriteHtml(p, html, depth = 0) {
    let out = html.replace(/(\s(?:src|href|poster|data-src)\s*=\s*)(["'])([^"']*)\2/gi, (m, a, q, ref) => {
      if (/^\s*<a\b/i.test(m)) return m;
      const t = resolve(p, ref);
      if (t && /\.html?$/i.test(t)) return m; // links to other pages stay as they are
      const u = swap(p, ref, depth); return u ? a + q + u + q : m;
    });
    out = out.replace(/(<style[^>]*>)([\s\S]*?)(<\/style>)/gi, (m, a, css, b) => a + rewriteCss(p, css, depth) + b);
    out = out.replace(/(\sstyle\s*=\s*")([^"]*)(")/gi, (m, a, css, b) => a + rewriteCss(p, css, depth) + b);
    // links between pages: open the other stored page inside the preview
    const nav = `<script>document.addEventListener('click',function(e){var a=e.target.closest&&e.target.closest('a[href]');if(!a)return;var h=a.getAttribute('href');if(!h||/^(?:[a-z][\\w+.-]*:|#|\\/\\/)/i.test(h))return;e.preventDefault();parent.postMessage({novaNav:h,from:${JSON.stringify(p)}},'*');});<\/script>`;
    return /<\/body>/i.test(out) ? out.replace(/<\/body>/i, nav + '</body>') : out + nav;
  }
  window.addEventListener('message', (e) => {
    const d = e.data;
    if (!d || !d.novaNav) return;
    const t = resolve(d.from, d.novaNav);
    const f = document.getElementById('prevFrame');
    if (t && files.has(t) && f) f.src = fileUrl(t, 0);
  });

  // ---------------- zip (stored, no compression) for downloads ----------------
  const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  const crc32 = (b) => { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  async function zip(entries) {
    const enc = new TextEncoder(), parts = [], central = [];
    let off = 0;
    for (const [name, v] of entries) {
      const data = v.blob ? new Uint8Array(await v.blob.arrayBuffer()) : enc.encode(v.text || '');
      const nb = enc.encode(name), crc = crc32(data);
      const h = new DataView(new ArrayBuffer(30));
      h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint32(14, crc, true);
      h.setUint32(18, data.length, true); h.setUint32(22, data.length, true); h.setUint16(26, nb.length, true);
      parts.push(h, nb, data);
      const c = new DataView(new ArrayBuffer(46));
      c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true); c.setUint32(16, crc, true);
      c.setUint32(20, data.length, true); c.setUint32(24, data.length, true); c.setUint16(28, nb.length, true); c.setUint32(42, off, true);
      central.push(c, nb);
      off += 30 + nb.length + data.length;
    }
    const size = central.reduce((s, x) => s + (x.byteLength || x.length), 0);
    const e = new DataView(new ArrayBuffer(22));
    e.setUint32(0, 0x06054b50, true); e.setUint16(8, entries.length, true); e.setUint16(10, entries.length, true); e.setUint32(12, size, true); e.setUint32(16, off, true);
    return new Blob([...parts, ...central, e], { type: 'application/zip' });
  }
  async function zipProject(dir, name) {
    dir = norm(dir);
    const entries = subtree(dir).filter((k) => !files.get(k).dir && !k.slice(dir.length + 1).split('/').some((x) => IGNORE.has(x))).map((k) => [k.slice(dir.length + 1), files.get(k)]);
    download(await zip(entries), name + '.zip');
    return entries.length;
  }

  // ---------------- Gemini for the Tutor ----------------
  const PREFER = [/^gemini-3\.5-flash$/, /^gemini-3[\d.]*-flash$/, /^gemini-flash-latest$/, /^gemini-[\d.]+-flash$/, /flash/];
  const FALLBACK = ['gemini-3.5-flash', 'gemini-flash-latest', 'gemini-2.5-flash'];
  const bad = new Set();
  async function models(key) {
    let names = [];
    try { const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=200', { headers: { 'x-goog-api-key': key } }); if (r.ok) names = ((await r.json()).models || []).filter((m) => (m.supportedGenerationMethods || []).includes('generateContent')).map((m) => m.name.replace(/^models\//, '')); } catch {}
    const ranked = [];
    for (const re of PREFER) for (const n of names.filter((x) => re.test(x) && !/preview|exp|tts|image|audio|live|embed/.test(x)).sort().reverse()) if (!ranked.includes(n)) ranked.push(n);
    return [localStorage.getItem('nova.gemini.model'), ...ranked, ...FALLBACK].filter((n, i, a) => n && a.indexOf(n) === i && !bad.has(n));
  }
  async function gemini(key, system, history) {
    let last;
    for (const model of (await models(key)).slice(0, 6)) {
      const body = { contents: history.map((m) => ({ role: m.role === 'model' ? 'model' : 'user', parts: [{ text: String(m.text || '') }] })), generationConfig: { temperature: 0.5 } };
      if (system) body.systemInstruction = { parts: [{ text: system }] };
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key }, body: JSON.stringify(body) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) {
        const msg = (j.error && j.error.message) || 'HTTP ' + r.status;
        if (r.status === 404 || /no longer available|not found|not supported/i.test(msg)) { bad.add(model); last = new Error(msg); continue; }
        if (r.status === 429) throw new Error('Too many questions for the free Gemini plan right now. Wait a minute and try again.');
        throw new Error(/API key|permission|unauthenticated/i.test(msg) ? 'Google did not accept this API key.' : msg);
      }
      const c = (j.candidates || [])[0] || {};
      const text = ((c.content || {}).parts || []).map((p) => p.text || '').join('').trim();
      if (!text) throw new Error('Gemini gave an empty answer. Try again.');
      localStorage.setItem('nova.gemini.model', model);
      return text;
    }
    throw last || new Error('No Gemini model is available for this key.');
  }

  // ---------------- the API ----------------
  const settingsGet = () => { try { return JSON.parse(localStorage.getItem('nova.settings') || '{}'); } catch { return {}; } };
  const W = async (fn) => { await ready; return fn(); };
  const noop = () => {};
  window.nova = {
    isWeb: true,
    win: { min: noop, max: noop, close: noop, onState: noop },
    settings: {
      get: () => W(() => ({ theme: 'Glass', glassMaterial: 'nova', v: 3, accent: '#8EA8FF', glass: 0.07, fontSize: 14, zoom: 1, windowButtons: 'right', showPreview: true, showTerminal: false, autoSave: true, minimap: innerWidth > 900, wordWrap: innerWidth < 900, device: 'iphone', recent: [], session: null, updateCheck: false, publishMemory: {}, ...settingsGet(), glassSupported: false, platform: 'web', version: VERSION })),
      set: (s) => W(() => { const c = { ...settingsGet(), ...s }; delete c.glassSupported; delete c.platform; delete c.version; localStorage.setItem('nova.settings', JSON.stringify(c)); if (c.zoom) document.body.style.zoom = c.zoom; return c; })
    },
    fs: {
      openFolder: () => W(async () => {
        const items = children(ROOT).filter((k) => files.get(k).dir).sort().map((k) => ({ label: base(k), value: k }));
        const v = await chooser(say('Open a project', 'Atidaryti projektą', 'Открыть проект'), items, [
          { label: '⬆ ' + say('Import a folder from this device…', 'Įkelti aplanką iš šio įrenginio…', 'Загрузить папку с этого устройства…'), value: '@import' }]);
        return v === '@import' ? importFolder() : v;
      }),
      pickParent: () => W(() => ROOT),
      list: (d) => W(() => children(d).filter((k) => !IGNORE.has(base(k))).map((k) => ({ name: base(k), path: k, dir: !!files.get(k).dir }))
        .sort((a, b) => (a.dir === b.dir ? a.name.localeCompare(b.name) : a.dir ? -1 : 1))),
      read: (p) => W(() => { const f = files.get(norm(p)); if (!f || f.dir) throw new Error('File not found: ' + p); return f.blob ? { binary: true } : { text: f.text }; }),
      write: (p, t) => W(async () => { await put(p, { text: String(t) }); return true; }),
      exists: (p) => W(() => files.has(norm(p))),
      newFile: (p) => W(async () => { if (!files.has(norm(p))) await put(p, { text: '' }); return true; }),
      newFolder: (p) => W(() => { mkdirs(p); return true; }),
      rename: (a, b) => W(() => {
        a = norm(a); b = norm(b);
        if (files.has(b)) return { error: 'Something with that name already exists.' };
        for (const k of subtree(a)) { const v = files.get(k); files.delete(k); persist(k); const nk = b + k.slice(a.length); files.set(nk, v); persist(nk); }
        mkdirs(parent(b));
        return { ok: true };
      }),
      trash: (p) => W(() => { for (const k of subtree(p)) { files.delete(k); persist(k); } return true; }),
      pickIcon: (dir) => W(async () => { const [f] = await pick('image/png'); if (!f) return null; await put(norm(dir) + '/icon.png', { blob: f }); return 'icon.png'; }),
      pickImage: (dir) => W(async () => {
        const [f] = await pick('image/*'); if (!f) return null;
        const t = uniq(norm(dir) + '/images/' + f.name.replace(/[^\w.-]+/g, '-'));
        await put(t, { blob: f }); return t.slice(norm(dir).length + 1);
      }),
      pickFiles: () => W(async () => []),
      reveal: (p) => { const f = files.get(norm(p)); if (f && !f.dir) download(f.blob || new Blob([f.text]), base(norm(p))); },
      search: (root, q, o = {}) => W(() => {
        if (!q) return [];
        let re; try { re = new RegExp(o.regex ? q : q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), o.caseSensitive ? 'g' : 'gi'); } catch { return { error: 'Bad search pattern' }; }
        const out = [];
        for (const k of subtree(root)) {
          const f = files.get(k); if (f.dir || f.blob || k.split('/').some((x) => IGNORE.has(x))) continue;
          const lines = f.text.split('\n');
          lines.forEach((line, i) => { re.lastIndex = 0; const m = re.exec(line); if (m && out.length < 2000) out.push({ file: k, line: i + 1, col: m.index + 1, text: line.slice(0, 300), len: m[0].length }); });
        }
        return out;
      }),
      allFiles: (root) => W(() => { root = norm(root); return subtree(root).filter((k) => !files.get(k).dir && !k.split('/').some((x) => IGNORE.has(x))).map((k) => k.slice(root.length + 1)); })
    },
    copyText: (t) => { try { navigator.clipboard.writeText(String(t)); } catch {} },
    restart: () => location.reload(),
    checkUpdate: async () => ({ newer: false, current: VERSION, latest: VERSION }),
    updateNow: async () => location.reload(),
    git: async () => ({ code: 1, stdout: '', stderr: onlyDesktop() }),
    tutor: {
      hasKey: async () => !!localStorage.getItem('nova.gemini.key'),
      setKey: async (k) => { k = String(k || '').trim(); if (!k) return { error: 'Paste your key first.' }; try { await gemini(k, '', [{ role: 'user', text: 'Reply with the single word OK.' }]); } catch (e) { return { error: e.message }; } localStorage.setItem('nova.gemini.key', k); return { ok: true }; },
      clearKey: async () => { localStorage.removeItem('nova.gemini.key'); return { ok: true }; },
      ask: async (o) => { const k = localStorage.getItem('nova.gemini.key'); if (!k) return { error: 'nokey' }; try { return { text: await gemini(k, o.system, o.history || []) }; } catch (e) { return { error: e.message }; } }
    },
    gh: {
      status: async () => ({ connected: false }),
      setToken: async () => ({ error: onlyDesktop() }),
      logout: async () => ({ ok: true }),
      build: async () => ({ error: onlyDesktop() }),
      cancel: async () => ({ ok: true }),
      publish: async () => ({ error: onlyDesktop() })
    },
    onTask: (cb) => task.push(cb),
    project: {
      create: (kind, par, name) => W(async () => {
        const dir = norm(par) + '/' + name;
        if (files.has(dir)) return { error: 'A folder with this name already exists.' };
        mkdirs(dir);
        const T = window.NOVA_TEMPLATES || {};
        for (const [f, t] of Object.entries(T[kind] || T.empty || {})) await put(dir + '/' + f, { text: t });
        return { dir };
      })
    },
    proc: {
      run: async () => { setTimeout(() => procCbs.forEach((cb) => { cb({ id: -1, kind: 'err', data: onlyDesktop() + '\n' }); cb({ id: -1, kind: 'exit', data: '1' }); }), 0); return -1; },
      input: noop, kill: noop,
      onData: (cb) => procCbs.push(cb)
    },
    preview: {
      root: async (d) => { await ready; previewDir = norm(d); return 0; },
      bump: noop,
      // a URL the page can show right away (pictures, pages with their styles and scripts)
      src: (rel) => fileUrl(norm(previewDir + '/' + String(rel || '').split('?')[0]), 0) || 'about:blank'
    },
    lan: { start: async () => ({ error: onlyDesktop() }), stop: async () => ({ ok: true }) },
    web: {
      run: async (file) => { await ready; const u = fileUrl(norm(previewDir + '/' + file), 0); if (u) window.open(u, '_blank'); return { ok: true }; },
      exportApp: async () => ({ error: onlyDesktop() }),
      exportWeb: (dir) => W(async () => { const n = await zipProject(dir, base(norm(dir)) + '-web'); return { ok: true, dir: say(`Downloaded (${n} files)`, `Atsisiųsta (${n} failai)`, `Скачано (${n} файлов)`) }; }),
      exportArchive: async () => ({ error: onlyDesktop() })
    },
    aosp: new Proxy({}, { get: () => async () => ({ error: onlyDesktop() }) }),
    android: { status: async () => ({ installed: false }), install: async () => ({ error: onlyDesktop() }), start: async () => ({ error: onlyDesktop() }), stop: async () => ({}), devices: async () => [], installApk: async () => ({ error: onlyDesktop() }), openUrl: async () => ({ error: onlyDesktop() }), screenshot: async () => ({ error: onlyDesktop() }), findApk: async () => null, onProgress: noop },
    flutter: { install: async () => ({ error: onlyDesktop() }), onProgress: noop },
    tool: { check: async () => null },
    openExternal: (u) => { if (/^https:\/\//.test(u)) window.open(u, '_blank', 'noopener'); },
    openPath: noop,
    // Nova Studio for a computer, for things the web version cannot do
    desktopUrl: DESKTOP
  };
  const procCbs = [];

  // phones: one panel at a time (files, code, preview, tutor)
  function mobileBar() {
    const bar = document.createElement('nav');
    bar.id = 'mobileBar';
    const panes = [['files', '📁', say('Files', 'Failai', 'Файлы')], ['code', '✏️', say('Code', 'Kodas', 'Код')], ['preview', '▶', say('Preview', 'Peržiūra', 'Просмотр')]];
    const set = (p) => { document.body.dataset.pane = p; [...bar.children].forEach((b) => b.classList.toggle('on', b.dataset.p === p)); if (p === 'code') window.dispatchEvent(new Event('resize')); };
    for (const [p, i, l] of panes) { const b = document.createElement('button'); b.dataset.p = p; b.textContent = i + ' ' + l; b.onclick = () => set(p); bar.appendChild(b); }
    document.body.appendChild(bar);
    set('code');
    // the buttons on the left (files, search, new project, tutor) show their panel
    document.addEventListener('click', (e) => { if (innerWidth <= 760 && e.target.closest('#activity .act')) set('files'); });
    // opening a file from the list jumps to the code
    document.addEventListener('click', (e) => {
      const n = innerWidth <= 760 && document.body.dataset.pane === 'files' && e.target.closest('#tree .node');
      if (n && !(n.querySelector('.caret') || {}).innerHTML) setTimeout(() => set('code'), 120);
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mobileBar); else mobileBar();
})();
