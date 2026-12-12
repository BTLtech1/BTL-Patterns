/* BTL Patterns: the library page.
 * Routes (in the URL after #):  /          library
 *                               /p/<id>    one pattern, big preview
 *                               /make      paste, load or write a pattern and check it
 *                               /s/<code>  a pattern shared by link (not reviewed)
 *                               /about     how it works and how to share
 * Everything a pattern file says is treated as text: it's never put into the page as HTML. */
(function () {
  "use strict";
  const APP_VERSION = "0.7.0";
  const BT = window.BTLFX, Host = window.BTLHost, log = (l, m, d) => window.BTLLog.add(l, m, d);
  const app = document.getElementById("app");
  log("info", "BTL Patterns " + APP_VERSION + ", engine " + BT.VERSION + ", format " + BT.FORMAT);
  document.getElementById("ver").textContent = "BTL Patterns " + APP_VERSION + " · engine " + BT.VERSION;
  // The hosting website's own home link, from site.json (optional; see HOSTING.md). Only plain https or
  // same-site links are used, so a bad site.json can't turn the link into a script.
  let SITE = {};
  fetch("site.json", { cache: "no-cache" }).then(r => r.ok ? r.json() : null).then(s => {
    SITE = s || {};
    const a = document.getElementById("homeLink"), u = s && s.home && String(s.home.url || ""), n = s && s.home && String(s.home.name || "");
    if (!a || !u || !n || !(/^https:\/\//.test(u) || /^\.{0,2}\//.test(u))) return;
    a.href = u; a.textContent = n.slice(0, 40); a.hidden = false; log("info", "Home link: " + n);
  }).catch(() => {});

  // ------------------------------------------------------------------ small helpers
  function h(tag, attrs, ...kids) {
    const el = document.createElement(tag);
    if (attrs) for (const k in attrs) {
      const v = attrs[k];
      if (v == null || v === false) continue;
      if (k === "class") el.className = v;
      else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
      else if (k === "text") el.textContent = v;
      else el.setAttribute(k, v === true ? "" : v);
    }
    for (const kid of kids.flat()) if (kid != null && kid !== false) el.append(kid.nodeType ? kid : String(kid));
    return el;
  }
  // replaceChildren that skips null/false (optional parts of a view)
  const put = (el, ...kids) => el.replaceChildren(...kids.flat().filter(k => k != null && k !== false));
  const store = {
    get(k, d) { try { const v = localStorage.getItem("btlfx." + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem("btlfx." + k, JSON.stringify(v)); } catch (e) { /* private mode */ } },
  };
  const fmtA = a => a < 10 ? a.toFixed(1) + " A" : Math.round(a) + " A";
  const prefs = Object.assign({ shape: "strip", diffuser: "bare", leds: 150 }, store.get("prefs", {}));
  const savePrefs = () => store.set("prefs", prefs);
  const CARD_LEDS = { strip: 60, ring: 48, shelves: 90, matrix: 64 };

  // ------------------------------------------------------------------ audio for music patterns
  // "demo" plays a made-up 120 BPM beat so music patterns move without any sound; "mic" listens.
  const audioSrc = { mode: "demo", ctx: null, an: null, bins: null, avg: 0.05, last: 0, beatT: 0, stream: null };
  function demoAudio(t) {
    const ph = (t % 0.5) / 0.5;
    return { beat: ph < 0.06 ? 1 : 0, bass: Math.exp(-ph * 6), mid: 0.5 + 0.3 * Math.sin(t * 3), high: 0.3 + 0.2 * Math.sin(t * 11), level: 0.35 + 0.45 * Math.exp(-ph * 6) };
  }
  function micAudio(t) {
    const a = audioSrc;
    if (!a.an) return { beat: 0, bass: 0, mid: 0, high: 0, level: 0 };
    a.an.getByteFrequencyData(a.bins);
    const hz = a.ctx.sampleRate / 2 / a.bins.length;
    const band = (lo, hi) => { let s = 0, n = 0; for (let i = Math.floor(lo / hz); i <= Math.min(a.bins.length - 1, Math.ceil(hi / hz)); i++) { s += a.bins[i]; n++; } return n ? s / n / 255 : 0; };
    const bass = band(30, 200), mid = band(200, 2000), high = band(2000, 8000);
    a.avg = a.avg * 0.97 + bass * 0.03;
    let beat = 0;
    if (bass > a.avg * 1.35 && bass > 0.25 && t - a.beatT > 0.25) { beat = 1; a.beatT = t; }
    return { beat, bass, mid, high, level: Math.min(1, (bass + mid + high) / 2) };
  }
  async function setAudioMode(mode) {
    if (mode === "mic" && !audioSrc.an) {
      try {
        audioSrc.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false } });
        audioSrc.ctx = new (window.AudioContext || window.webkitAudioContext)();
        const s = audioSrc.ctx.createMediaStreamSource(audioSrc.stream);
        audioSrc.an = audioSrc.ctx.createAnalyser(); audioSrc.an.fftSize = 1024; audioSrc.an.smoothingTimeConstant = 0.6;
        audioSrc.bins = new Uint8Array(audioSrc.an.frequencyBinCount);
        s.connect(audioSrc.an);
        log("info", "Microphone on", { rate: audioSrc.ctx.sampleRate });
      } catch (e) { log("warn", "Microphone not available: " + e.message); toast("Couldn't use the microphone: " + e.message); mode = "demo"; }
    }
    audioSrc.mode = mode;
    return mode;
  }
  const getAudio = t => audioSrc.mode === "mic" ? micAudio(t) : audioSrc.mode === "off" ? { beat: 0, bass: 0, mid: 0, high: 0, level: 0 } : demoAudio(t);

  // ------------------------------------------------------------------ players and the frame loop
  const players = new Set();
  let loopOn = false;
  class Player {
    constructor(canvas, name, fps) {
      this.view = new LedView(canvas, { diffuser: prefs.diffuser });
      this.runner = new Host.Runner(name);
      this.fps = fps || 30; this.t = 0; this.last = 0; this.playing = true; this.ready = false;
      this.meter = null; this.onFrame = null; this.onError = null; this.floats = null;
      this.runner.onError = (m) => { this.ready = false; if (this.onError) this.onError(m); };
    }
    async load(text, opts) {
      this.ready = false;
      const layout = BT.makeLayout(opts.shape, opts.N);
      this.view.setLayout(layout);
      this.meter = BT.Meter(layout.N);
      this.floats = new Float32Array(layout.N * 3);
      this.t = opts.warmup || 0;
      try {
        await this.runner.load(text, { N: layout.N, layoutKind: opts.shape, params: opts.params, seed: opts.seed, warmup: opts.warmup });
        this.ready = true;
        players.add(this); startLoop();
      } catch (e) { if (this.onError) this.onError(e); throw e; }
    }
    async tick(now) {
      if (!this.ready || !this.playing) return;
      const dt = Math.min(0.1, this.last ? (now - this.last) / 1000 : 1 / this.fps);
      if (this.last && now - this.last < 1000 / this.fps - 2) return;
      this.last = now;
      const p = this.runner.frame(dt, this.t, getAudio(this.t));
      if (!p) return;
      this.t += dt;
      try {
        const bytes = await p;
        this.view.draw(bytes);
        for (let i = 0; i < bytes.length; i++) this.floats[i] = bytes[i] / 255;
        const m = this.meter.feed(this.floats, dt);
        if (this.onFrame) this.onFrame(m, this.runner.lastMs);
      } catch (e) { /* reported through onError */ }
    }
    setParams(p) { this.runner.setParams(p); }
    stop() { this.ready = false; players.delete(this); this.runner.stop(); }
  }
  function startLoop() {
    if (loopOn) return;
    loopOn = true;
    const step = (now) => {
      if (!players.size) { loopOn = false; return; }
      if (!document.hidden) players.forEach(p => p.tick(now));
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }
  function stopAll() { [...players].forEach(p => p.stop()); }

  // ------------------------------------------------------------------ play on my lights
  /* Two ways to reach real lights, because a website can't talk to devices on your home network:
   * 1. Inside the BTL Macropad's own settings page: the pad opens this page in a frame ("?pad=1").
   *    The pattern runs here, sealed off as always, and each frame goes to the pad page by postMessage;
   *    the pad page passes it to the pad, which sends it to the WLED light(s) like its light toy does.
   *    (This page can't reach the pad itself: it's https and the pad is http on your home network.)
   * 2. Anywhere else: "Play on my lights" opens the pad's page at this pattern. */
  const PAD = { on: false, len: 0, name: "" };
  const inPad = new URLSearchParams(location.search).get("pad") === "1" && window.parent !== window;
  const toParent = (m, transfer) => { try { window.parent.postMessage(Object.assign({ btlfx: 1 }, m), "*", transfer || []); } catch (e) {} };
  const Lights = {
    runner: null, timer: null, text: null, name: "", params: {}, t: 0, last: 0, busy: false, onChange: null,
    list: null, idx: 0, secs: 60, listTimer: null,
    // A playlist: each pattern for `secs` seconds, then the next, round and round, until Stop.
    async playList(items, secs) {
      this.stop(false);
      if (!items.length) return;
      this.list = items; this.secs = secs; this.idx = -1;
      log("info", "Playlist on the lights", { patterns: items.length, secs });
      await this.next();
    },
    async next() {
      if (!this.list) return;
      clearTimeout(this.listTimer);
      this.idx = (this.idx + 1) % this.list.length;
      const it = this.list[this.idx];
      try { await this.play(it.text, it.meta.name, BT.defaultParams(it.meta), true); }
      catch (e) { log("warn", "Playlist skipped " + it.meta.id + ": " + e.message); }
      if (this.list) this.listTimer = setTimeout(() => this.next(), this.secs * 1000);
    },
    async play(text, name, params, inList) {
      if (!inList) { this.list = null; clearTimeout(this.listTimer); }
      this.stop(false, true);
      this.text = text; this.name = name; this.params = Object.assign({}, params); this.t = 0; this.last = 0;
      const r = new Host.Runner("lights");
      this.runner = r;
      r.onError = (m) => { if (this.runner !== r) return; if (this.list && this.list.length > 1) { this.next(); return; } this.stop(true); toast("Stopped on your lights: " + (m.message || "error")); };
      await r.load(text, { N: PAD.len || 60, layoutKind: "strip", params: this.params, seed: 7 });
      if (this.runner !== r) return;
      toParent({ type: "start" });
      this.timer = setInterval(() => this.tick(), 33);   // not requestAnimationFrame: that pauses in frames you can't see
      log("info", "Playing on the lights", { name, N: PAD.len });
      this.changed();
    },
    async tick() {
      const r = this.runner;
      if (!r || this.busy) return;
      const now = performance.now(), dt = Math.min(0.1, this.last ? (now - this.last) / 1000 : 1 / 30);
      this.last = now;
      const p = r.frame(dt, this.t, getAudio(this.t));
      if (!p) return;
      this.t += dt; this.busy = true;
      try { const bytes = await p; if (this.runner === r) toParent({ type: "frame", rgb: bytes }, [bytes.buffer]); }
      catch (e) { /* reported through onError */ }
      this.busy = false;
    },
    setParams(text, p) { if (this.runner && text === this.text) { Object.assign(this.params, p); this.runner.setParams(p); } },
    stop(tellPad, keepList) {
      if (!keepList) { this.list = null; clearTimeout(this.listTimer); }
      if (this.timer) clearInterval(this.timer);
      this.timer = null; this.busy = false;
      if (this.runner) { this.runner.stop(); this.runner = null; if (tellPad) toParent({ type: "stop" }); }
      this.text = null;
      this.changed();
    },
    changed() {
      const pill = document.getElementById("padPill");
      if (pill) {
        pill.hidden = !PAD.on;
        put(pill, this.runner ? h("span", {}, "On your lights: " + this.name + (this.list ? " (" + (this.idx + 1) + " of " + this.list.length + ")" : "") + " ") : h("span", {}, "Connected to your pad (" + PAD.len + " LEDs)"),
          this.runner && this.list ? h("button", { type: "button", class: "link", onclick: () => this.next() }, "Next") : null,
          this.runner ? h("button", { type: "button", class: "link", onclick: () => this.stop(true) }, "Stop") : null);
      }
      if (this.onChange) this.onChange();
    },
  };
  if (inPad) {
    window.addEventListener("message", (ev) => {
      if (ev.source !== window.parent) return;
      const m = ev.data || {};
      if (!m.btlfx) return;
      if (m.type === "pad") {
        const first = !PAD.on;
        PAD.on = true; PAD.name = String(m.name || "BTL Macropad").slice(0, 40);
        const len = Math.max(1, Math.min(2048, m.len | 0 || 60));
        if (len !== PAD.len) { PAD.len = len; if (Lights.runner && Lights.text) Lights.play(Lights.text, Lights.name, Lights.params).catch(() => {}); }
        if (first) log("info", "Connected to the pad", { len: PAD.len });
        Lights.changed();
      } else if (m.type === "stopped") {
        if (Lights.runner) { Lights.stop(false); toast(String(m.why || "Stopped on the pad").slice(0, 120)); }
      }
    });
    toParent({ type: "hello" });
  }

  // ------------------------------------------------------------------ the library
  let library = null;   // [{file, reviewed, text, meta}]
  const checks = new Map();   // id -> quick check report (cards)
  async function loadLibrary() {
    if (library) return library;
    const t0 = performance.now();
    const idx = await fetch("library/index.json", { cache: "no-cache" }).then(r => { if (!r.ok) throw new Error("index.json " + r.status); return r.json(); });
    const items = await Promise.all(idx.patterns.map(async e => {
      try {
        const text = await fetch("library/" + encodeURIComponent(e.file), { cache: "no-cache" }).then(r => { if (!r.ok) throw new Error(r.status); return r.text(); });
        const p = BT.parse(text);
        if (p.errors.length) { log("warn", "Library file has errors: " + e.file, p.errors); return null; }
        return { file: e.file, reviewed: !!e.reviewed, added: e.added, updated: e.updated, flashing: !!e.flashing, text, meta: p.meta };
      } catch (err) { log("error", "Couldn't load " + e.file + ": " + err.message); return null; }
    }));
    library = items.filter(Boolean);
    // BTL's picks: a hand-picked list in its own file (library/picks.json), shown in that order
    try {
      const pk = await fetch("library/picks.json", { cache: "no-cache" }).then(r => r.ok ? r.json() : null);
      ((pk && Array.isArray(pk.picks)) ? pk.picks : []).forEach((id, k) => { const it = library.find(i => i.meta.id === id); if (it) it.pick = k + 1; });
    } catch (e) { log("warn", "Couldn't read picks.json: " + e.message); }
    log("info", "Library loaded", { patterns: library.length, ms: Math.round(performance.now() - t0) });
    return library;
  }

  // quick checks for card badges, one at a time in the background
  const checkQueue = [];
  let checking = false;
  function queueCheck(item, onDone) {
    if (checks.has(item.meta.id)) { onDone(checks.get(item.meta.id)); return; }
    checkQueue.push({ item, onDone });
    runChecks();
  }
  async function runChecks() {
    if (checking) return;
    checking = true;
    while (checkQueue.length) {
      const { item, onDone } = checkQueue.shift();
      if (checks.has(item.meta.id)) { onDone(checks.get(item.meta.id)); continue; }
      try {
        const r = await Host.checkText(item.text, { N: 150, seconds: 10 });
        checks.set(item.meta.id, r);
        onDone(r);
      } catch (e) { log("warn", "Quick check failed for " + item.meta.id + ": " + e.message); }
    }
    checking = false;
  }
  function badgesFor(r, N) {
    if (!r) return [h("span", { class: "badge" }, "Checking…")];
    const out = [];
    if (!r.ok) out.push(h("span", { class: "badge bad", title: r.errors.join("\n") }, "Failed checks"));
    if (r.stats) {
      if (r.flashing) out.push(h("span", { class: "badge warn", title: (r.cautions || []).join("\n") }, "⚠ Flashing"));
      else out.push(h("span", { class: "badge ok", title: "3 or fewer flashes a second (most " + r.stats.flashPerSec.toFixed(1) + ")" }, "Strobe-free"));
      out.push(h("span", { class: "badge", title: "Estimated average at full brightness for " + r.stats.N + " LEDs, WS2812-type 5 V strip. Peak " + fmtA(r.stats.ampsPeak) }, "≈ " + fmtA(r.stats.ampsAvg) + " @ " + r.stats.N + " LEDs"));
    }
    return out;
  }

  // ------------------------------------------------------------------ what's new, favourites, votes, zip
  /* "Seen" remembers, on this device, which version of each pattern you've already been shown.
   * The first visit just records everything; after that, patterns added since are "New" and
   * patterns whose version changed are "Updated". Opening one, or "Mark all as seen", clears it. */
  function seenMap(items) {
    let m = store.get("seen", null);
    if (!m) { m = {}; items.forEach(i => { m[i.meta.id] = i.meta.version; }); store.set("seen", m); log("info", "First visit: remembering " + items.length + " patterns as seen"); }
    return m;
  }
  function markSeen(item) { const m = store.get("seen", {}) || {}; m[item.meta.id] = item.meta.version; store.set("seen", m); }
  const statusOf = (m, i) => !(i.meta.id in m) ? "new" : m[i.meta.id] !== i.meta.version ? "updated" : null;
  const favs = () => new Set(store.get("favs", []));
  function toggleFav(id) { const f = favs(); if (f.has(id)) f.delete(id); else f.add(id); store.set("favs", [...f]); return f.has(id); }

  /* Public votes are 👍 reactions on one GitHub issue per pattern, titled "Vote: <pattern id>" and
   * labelled "pattern-vote". One read-only request (cached 10 minutes) gets all the counts; voting
   * opens the issue on GitHub. No issues yet = no vote counts shown. */
  let votesCache = null;
  async function loadVotes() {
    if (votesCache) return votesCache;
    const cached = (() => { try { const c = JSON.parse(sessionStorage.getItem("btlfx.votes") || "null"); return c && Date.now() - c.at < 600000 ? c.v : null; } catch (e) { return null; } })();
    if (cached) return (votesCache = new Map(cached));
    try {
      const r = await fetch("https://api.github.com/repos/BTLtech1/BTL-Patterns/issues?labels=pattern-vote&state=all&per_page=100", { headers: { Accept: "application/vnd.github+json" } });
      if (!r.ok) throw new Error("GitHub " + r.status);
      const list = await r.json();
      const v = [];
      for (const is of Array.isArray(list) ? list : []) {
        const m = /^Vote:\s*([a-z0-9-]+)\s*$/.exec(String(is.title || ""));
        if (m && is.html_url && String(is.html_url).startsWith("https://github.com/")) v.push([m[1], { count: (is.reactions && +is.reactions["+1"]) || 0, url: String(is.html_url) }]);
      }
      try { sessionStorage.setItem("btlfx.votes", JSON.stringify({ at: Date.now(), v })); } catch (e) { /* ignore */ }
      log("info", "Votes loaded", { patterns: v.length });
      return (votesCache = new Map(v));
    } catch (e) { log("warn", "Votes unavailable: " + e.message); return (votesCache = new Map()); }
  }

  // Minimal .zip writer ("stored", no compression): pattern files are small text.
  const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  function crc32(b) { let c = 0xFFFFFFFF; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
  function makeZip(files) {
    const enc = new TextEncoder(), parts = [], central = [];
    let offset = 0;
    const d = new Date(), dosTime = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1), dosDate = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
    for (const f of files) {
      const name = enc.encode(f.name), data = enc.encode(f.text), crc = crc32(data);
      const lh = new DataView(new ArrayBuffer(30));
      lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true); lh.setUint16(8, 0, true);
      lh.setUint16(10, dosTime, true); lh.setUint16(12, dosDate, true); lh.setUint32(14, crc, true);
      lh.setUint32(18, data.length, true); lh.setUint32(22, data.length, true); lh.setUint16(26, name.length, true); lh.setUint16(28, 0, true);
      parts.push(lh.buffer, name, data);
      const ch = new DataView(new ArrayBuffer(46));
      ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0x0800, true); ch.setUint16(10, 0, true);
      ch.setUint16(12, dosTime, true); ch.setUint16(14, dosDate, true); ch.setUint32(16, crc, true); ch.setUint32(20, data.length, true); ch.setUint32(24, data.length, true);
      ch.setUint16(28, name.length, true); ch.setUint32(42, offset, true);
      central.push(ch.buffer, name);
      offset += 30 + name.length + data.length;
    }
    const csize = central.reduce((n, b) => n + (b.byteLength || b.length), 0);
    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true);
    end.setUint32(12, csize, true); end.setUint32(16, offset, true);
    return new Blob([...parts, ...central, end.buffer], { type: "application/zip" });
  }
  function downloadZip(name, items) {
    const today = localDay();
    const files = items.map(i => ({ name: i.file, text: i.text }));
    files.push({ name: "README.txt", text: "BTL Patterns, downloaded " + today + " (" + items.length + " patterns).\n\nOpen any .btlfx file on " + location.href.split("#")[0] + "#/make\nto preview it, or keep them as a backup.\n" });
    const a = h("a", { href: URL.createObjectURL(makeZip(files)), download: name });
    document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
    log("info", "Downloaded " + name, { patterns: items.length });
  }
  // today's date on this device, YYYY-MM-DD (toISOString would give the UTC date)
  function localDay() { const d = new Date(); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); }
  function fmtDate(s) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || "");
    if (!m) return "";
    return new Date(+m[1], +m[2] - 1, +m[3]).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
  }

  let cardObserver = null;
  async function showLibrary() {
    setNav("library");
    put(app, h("p", { class: "muted" }, "Loading the library…"));
    let items;
    try { items = await loadLibrary(); }
    catch (e) { put(app, h("div", { class: "banner bad" }, "Couldn't load the library: " + e.message + ". Try reloading.")); log("error", "Library failed", e.message); return; }
    const seen = seenMap(items);
    const fresh = () => items.filter(i => statusOf(seen, i));
    let votes = new Map();
    const tags = [...new Set(items.flatMap(i => i.meta.tags || []))].sort();
    // Moods are made from tags, so a pattern only needs good tags to land in the right ones.
    const MOODS = { soothing: ["calm", "relax", "night", "warm", "water", "slow"], party: ["fast", "music", "audio", "rainbow", "party", "rave", "beat"] };
    const inMood = (i, m) => (i.meta.tags || []).some(t => MOODS[m].includes(t));
    let filter = fresh().length ? "new" : "all", q = "", sort = prefs.sort || "newest";
    const grid = h("div", { class: "grid" });
    const shapeSel = h("select", { "aria-label": "Preview shape", onchange: e => { prefs.shape = e.target.value; savePrefs(); render(); } },
      ["strip", "ring", "shelves", "matrix"].map(s => h("option", { value: s, selected: prefs.shape === s }, { strip: "Straight strip", ring: "Ring", shelves: "3 shelves", matrix: "Matrix" }[s])));
    const diffSel = h("select", { "aria-label": "Diffuser", onchange: e => { prefs.diffuser = e.target.value; savePrefs(); players.forEach(p => p.view.setDiffuser(prefs.diffuser)); } },
      [["bare", "Bare LEDs"], ["frosted", "Frosted cover"], ["channel", "Diffuser channel"]].map(([v, l]) => h("option", { value: v, selected: prefs.diffuser === v }, l)));
    const sortSel = h("select", { "aria-label": "Sort", onchange: e => { sort = prefs.sort = e.target.value; savePrefs(); render(); } },
      [["newest", "Newest first"], ["votes", "Most votes"], ["name", "Name A–Z"]].map(([v, l]) => h("option", { value: v, selected: sort === v }, l)));
    const chips = h("div", { class: "chips" });
    const newBox = h("div", {});
    function paintChips() {
      const n = fresh().length, f = favs().size;
      const chip = (key, label) => h("button", { class: "chip" + (key === "new" ? " hot" : ""), type: "button", "aria-pressed": filter === key ? "true" : "false", onclick: () => { filter = key; paintChips(); render(); } }, label);
      const crowd = [...votes.values()].some(v => v.count > 0);
      put(chips, chip("all", "All " + items.length), n ? chip("new", "What's new " + n) : null, f ? chip("favs", "★ Favourites " + f) : null,
        items.some(i => i.pick) ? chip("picks", "BTL's picks") : null, crowd ? chip("crowd", "▲ Crowd favourites") : null, chip("mood:soothing", "Soothing"), chip("mood:party", "Party / rave"), tags.map(t => chip("tag:" + t, t)));
      const fr = fresh();
      put(newBox, fr.length ? h("div", { class: "banner", style: "display:flex;flex-wrap:wrap;gap:10px;align-items:center" },
        h("span", { style: "flex:1;min-width:14em" }, h("b", {}, fr.length + (fr.length === 1 ? " pattern is" : " patterns are") + " new or updated since your last visit. "), "They're marked below."),
        h("button", { class: "btn", type: "button", onclick: () => downloadZip("btl-patterns-new-" + localDay() + ".zip", fr) }, "Download the new ones"),
        h("button", { class: "btn", type: "button", onclick: () => { fr.forEach(markSeen); Object.assign(seen, store.get("seen", {})); if (filter === "new") filter = "all"; paintChips(); render(); } }, "Mark all as seen")) : null);
    }
    const search = h("input", { type: "search", placeholder: "Search", "aria-label": "Search patterns", oninput: e => { q = e.target.value.toLowerCase(); render(); } });
    // The patterns showing right now (a mood, favourites, crowd favourites, a tag, a search) as a set:
    // download them, or play them on real lights as a playlist. They look far better in person.
    const theseBox = h("div", { class: "these" });
    const secsSel = h("select", { "aria-label": "Time on each pattern" }, [[30, "30 seconds each"], [60, "1 minute each"], [120, "2 minutes each"], [300, "5 minutes each"]].map(([v, l]) => h("option", { value: v, selected: v === (prefs.listSecs || 60) }, l)));
    secsSel.onchange = () => { prefs.listSecs = +secsSel.value; savePrefs(); };
    const withFlash = h("input", { type: "checkbox" });
    function setName() {
      return filter === "favs" ? "favourites" : filter === "crowd" ? "crowd-favourites" : filter === "picks" ? "btl-picks" : filter.startsWith("mood:") ? filter.slice(5) : filter.startsWith("tag:") ? filter.slice(4) : filter === "new" ? "new" : q ? "search" : "all";
    }
    let lastShown = [];
    Lights.onChange = () => { if (theseBox.isConnected) paintThese(lastShown); };
    function paintThese(shown) {
      lastShown = shown;
      const n = shown.length, flashing = shown.filter(i => i.flashing).length;
      if (!n) { put(theseBox); return; }
      const listFor = () => shown.filter(i => withFlash.checked || !i.flashing);
      const playBtn = h("button", { class: "btn main", type: "button", onclick: async () => {
        const list = listFor();
        if (!list.length) { toast("Every one of these flashes. Tick \"Include flashing ones\" to play them."); return; }
        const secs = +secsSel.value;
        if (inPad) { if (PAD.on) await Lights.playList(list, secs); return; }
        const a = store.get("padAddr") || prompt("Your BTL Macropad's address (on its page, or try btl-macropad.local):", "btl-macropad.local");
        if (!a) return;
        const addr = String(a).trim().replace(/^https?:\/\//, "").replace(/\/.*$/, "");
        if (!/^[a-z0-9.-]+(:\d+)?$/i.test(addr)) { toast("That doesn't look like an address."); return; }
        store.set("padAddr", addr);
        window.open("http://" + addr + "/#patterns/l/" + secs + "/" + list.map(i => i.meta.id).join(","), "_blank", "noopener");
      } }, "Play these on my lights");
      put(theseBox,
        h("p", { class: "muted", style: "margin:0;flex:1 1 18em" }, h("b", {}, "They look much better on real lights than on a screen. "),
          "Play the ", n, n === 1 ? " pattern" : " patterns", " shown here on your lights as a playlist, or download them to try in your own setup."),
        h("div", { class: "actions" }, (inPad && !PAD.on) ? null : playBtn, secsSel,
          h("button", { class: "btn", type: "button", onclick: () => downloadZip("btl-patterns-" + setName() + "-" + localDay() + ".zip", shown) }, "Download these (" + n + ")")),
        flashing ? h("label", { class: "chk" }, withFlash, h("span", {}, "Include the " + flashing + " flashing " + (flashing === 1 ? "one" : "ones"))) : null);
    }
    put(app,
      h("div", { class: "intro" },
        h("div", {}, h("h1", {}, "Light pattern simulator"),
          h("p", { class: "muted" }, "Every pattern here plays live on a virtual strip and is checked for strobing before it's added. Tap one to try its settings. Power use is shown as a rough guide; patterns run on any power supply.")),
        h("div", { class: "actions cta", style: "justify-content:flex-end" },
          h("button", { class: "btn", type: "button", onclick: () => downloadZip("btl-patterns-" + localDay() + ".zip", items) }, "Download all (" + items.length + ")"),
          h("a", { class: "btn main", href: "#/make" }, "Make or check a pattern"))),
      newBox,
      h("div", { class: "bar" }, h("label", {}, h("span", {}, "Shape"), shapeSel), h("label", {}, h("span", {}, "Cover"), diffSel), h("label", {}, h("span", {}, "Sort"), sortSel), search, chips),
      theseBox,
      grid,
      h("p", { class: "muted mobile-dl", style: "margin-top:18px" }, h("button", { class: "link", type: "button", onclick: () => downloadZip("btl-patterns-" + localDay() + ".zip", items) }, "Download all " + items.length + " patterns"), " as one .zip file."));
    paintChips();
    loadVotes().then(v => { votes = v; if (v.size) { paintChips(); render(); } });
    function render() {
      stopAll();
      if (cardObserver) cardObserver.disconnect();
      put(grid);
      const fv = favs();
      const dateOf = i => i.updated || i.added || "";
      let shown = items.filter(i => (filter === "all" || (filter === "new" && statusOf(seen, i)) || (filter === "favs" && fv.has(i.meta.id)) || (filter.startsWith("tag:") && (i.meta.tags || []).includes(filter.slice(4))) ||
          (filter.startsWith("mood:") && inMood(i, filter.slice(5))) || (filter === "crowd" && ((votes.get(i.meta.id) || {}).count || 0) > 0) || (filter === "picks" && i.pick)) &&
        (!q || (i.meta.name + " " + (i.meta.description || "") + " " + (i.meta.tags || []).join(" ")).toLowerCase().includes(q)));
      shown = shown.slice().sort(sort === "name" ? (a, b) => a.meta.name.localeCompare(b.meta.name)
        : sort === "votes" ? (a, b) => ((votes.get(b.meta.id) || {}).count || 0) - ((votes.get(a.meta.id) || {}).count || 0) || dateOf(b).localeCompare(dateOf(a))
        : (a, b) => dateOf(b).localeCompare(dateOf(a)));
      if (filter === "picks") shown = shown.sort((a, b) => a.pick - b.pick);
      if (filter === "crowd") shown = shown.sort((a, b) => ((votes.get(b.meta.id) || {}).count || 0) - ((votes.get(a.meta.id) || {}).count || 0)).slice(0, 20);
      paintThese(shown);
      if (!shown.length) grid.append(h("p", { class: "muted" }, filter === "favs" ? "No favourites yet: tap ☆ on a pattern." : "Nothing matches."));
      cardObserver = new IntersectionObserver(entries => entries.forEach(en => {
        const c = en.target._card;
        if (en.isIntersecting) c.start(); else c.stop();
      }), { rootMargin: "100px" });
      for (const item of shown) {
        const st = statusOf(seen, item), vote = votes.get(item.meta.id);
        const canvas = h("canvas", { "aria-label": "Preview of " + item.meta.name, role: "img" });
        const pickBadge = () => item.pick ? h("span", { class: "badge pick", title: "Hand-picked by BTL" }, "BTL's pick") : null;
        const badges = h("div", { class: "badges" }, pickBadge(), item.reviewed ? h("span", { class: "badge ok" }, "Reviewed") : null, badgesFor(null));
        const favBtn = h("button", { class: "fav", type: "button", "aria-pressed": fv.has(item.meta.id) ? "true" : "false", title: "Favourite (saved on this device)", "aria-label": "Favourite " + item.meta.name,
          onclick: () => { const on = toggleFav(item.meta.id); favBtn.setAttribute("aria-pressed", on ? "true" : "false"); favBtn.textContent = on ? "★" : "☆"; paintChips(); } }, fv.has(item.meta.id) ? "★" : "☆");
        const card = h("div", { class: "card" + (prefs.shape === "strip" ? "" : " tall") },
          h("a", { class: "cardlink", href: "#/p/" + item.meta.id }, canvas,
            h("div", { class: "body" },
              h("div", { class: "name" }, h("span", {}, item.meta.name),
                st ? h("span", { class: "badge new" }, st === "new" ? "New" : "Updated") : item.meta.audio ? h("span", { class: "badge", title: "Reacts to music" }, "♫") : null),
              h("div", { class: "desc" }, item.meta.description || ""),
              h("div", { class: "muted", style: "font-size:13px" }, (item.meta.author ? "by " + item.meta.author + " · " : "") + "v" + item.meta.version + (dateOf(item) ? " · " + (item.updated ? "updated " : "added ") + fmtDate(dateOf(item)) : "")),
              badges)),
          h("div", { class: "cardbar" }, favBtn,
            vote ? h("a", { class: "vote", href: vote.url, target: "_blank", rel: "noopener", title: "Vote on GitHub with a 👍 (free account)" }, "▲ " + vote.count) : null));
        let pl = null;
        // Flashing patterns never animate by themselves: the card shows a note, and the pattern's own
        // page asks before playing it.
        const flashNote = () => { if (!card.querySelector(".flashnote")) { canvas.hidden = true; canvas.after(h("div", { class: "flashnote" }, "⚠ Contains flashing. Open it to play.")); } };
        if (item.flashing) flashNote();
        card._card = {
          start() {
            if (pl || item.flashing) { if (item.flashing) queueCheck(item, r => put(badges, pickBadge(), item.reviewed ? h("span", { class: "badge ok" }, "Reviewed") : null, ...badgesFor(r))); return; }
            pl = new Player(canvas, item.meta.id, 30);
            pl.load(item.text, { shape: prefs.shape, N: CARD_LEDS[prefs.shape], params: {}, seed: 7, warmup: 20 }).catch(e => { put(badges, h("span", { class: "badge bad" }, "Error: " + e.message)); });
            queueCheck(item, r => {
              put(badges, pickBadge(), item.reviewed ? h("span", { class: "badge ok" }, "Reviewed") : null, ...badgesFor(r));
              if (r.flashing) { item.flashing = true; if (pl) { pl.stop(); pl = null; } flashNote(); }
            });
          },
          stop() { if (pl) { pl.stop(); pl = null; } },
        };
        grid.append(card);
        cardObserver.observe(card);
      }
    }
    render();
  }

  // ------------------------------------------------------------------ one pattern, big
  /* Shared by the library detail page, shared links and the editor.
   * opts: {text, meta, reviewed, origin: "library"|"link"|"editor", allowFlashing} */
  function patternView(opts) {
    const meta = opts.meta;
    let params = BT.defaultParams(meta);
    const setP = (p) => { player.setParams(p); Lights.setParams(opts.text, p); };
    const canvas = h("canvas", { role: "img", "aria-label": "Live preview of " + meta.name });
    const stage = h("div", { class: "stage" + (prefs.shape === "strip" ? " strip" : "") }, canvas);
    const sAmps = h("b", {}, "–"), sPeak = h("b", {}, "–"), sFlash = h("b", {}, "–"), sMs = h("b", {}, "–");
    const errBox = h("div", {});
    const player = new Player(canvas, meta.id, 60);
    let peak = 0;
    player.onFrame = (m, ms) => {
      peak = Math.max(peak * 0.995, m.amps);
      sAmps.textContent = fmtA(m.amps); sPeak.textContent = fmtA(peak);
      sFlash.textContent = m.flash.toFixed(1) + " /s"; sFlash.style.color = m.flash > 3 ? "var(--bad)" : m.flash > 2 ? "var(--warn)" : "";
      sMs.textContent = ms.toFixed(ms < 1 ? 2 : 1) + " ms";
    };
    player.onError = (m) => put(errBox, h("div", { class: "banner bad" }, "The pattern stopped: " + (m.message || m) + (m.line ? " (line " + m.line + ")" : "")));
    const reload = () => { peak = 0; put(errBox); player.stop(); return player.load(opts.text, { shape: prefs.shape, N: prefs.leds, params, seed: 7, warmup: 10 }).catch(() => {}); };
    const sel = (label, key, choices, onchange) => h("label", { class: "muted", style: "display:flex;gap:6px;align-items:center;font-size:14px" }, label,
      h("select", { onchange: e => { const v = e.target.value; prefs[key] = key === "leds" ? +v : v; savePrefs(); onchange(); } },
        choices.map(([v, l]) => h("option", { value: v, selected: String(prefs[key]) === String(v) }, l))));
    const playBtn = h("button", { class: "btn", type: "button", onclick: () => { player.playing = !player.playing; player.last = 0; playBtn.textContent = player.playing ? "Pause" : "Play"; } }, "Pause");
    const bar = h("div", { class: "stagebar" }, playBtn,
      sel("Shape", "shape", [["strip", "Strip"], ["ring", "Ring"], ["shelves", "3 shelves"], ["matrix", "Matrix"]], () => { stage.className = "stage" + (prefs.shape === "strip" ? " strip" : ""); reload(); }),
      sel("LEDs", "leds", [[30, "30"], [60, "60"], [100, "100"], [150, "150"], [300, "300"], [600, "600"]], reload),
      sel("Cover", "diffuser", [["bare", "Bare"], ["frosted", "Frosted"], ["channel", "Channel"]], () => player.view.setDiffuser(prefs.diffuser)),
      meta.audio ? h("label", { class: "muted", style: "display:flex;gap:6px;align-items:center;font-size:14px" }, "Sound",
        h("select", { onchange: async e => { e.target.value = await setAudioMode(e.target.value); } },
          [["demo", "Demo beat"], ["mic", "Microphone"], ["off", "Off"]].map(([v, l]) => h("option", { value: v, selected: audioSrc.mode === v }, l)))) : null);
    const stats = h("div", { class: "stats" },
      h("div", { class: "stat" }, sAmps, h("span", {}, "power now")),
      h("div", { class: "stat" }, sPeak, h("span", {}, "recent peak")),
      h("div", { class: "stat" }, sFlash, h("span", {}, "flashes")),
      h("div", { class: "stat" }, sMs, h("span", {}, "per frame")));
    // Plain-words note on what the page can and can't hear, next to the Sound picker
    const soundNote = meta.audio ? h("p", { class: "soundnote" },
      "About the sound: \"Demo beat\" is a pretend beat so you can see it move. \"Microphone\" hears whatever's playing in your room. ",
      "This page only listens after you say yes, and only while it's open. ",
      "If you want your lights to follow everything your computer plays, even in the background, use the BTL Music app.") : null;
    stage.append(...[bar, soundNote, stats].filter(Boolean));

    // sliders
    const paramBox = h("div", {});
    for (const p of meta.params || []) {
      const id = "p_" + p.id;
      if (p.type === "choice") {
        paramBox.append(h("div", { class: "param" }, h("label", { for: id }, p.label || p.id),
          h("select", { id, style: "grid-column:1/-1;width:100%", onchange: e => { params[p.id] = +e.target.value; setP({ [p.id]: params[p.id] }); } },
            p.options.map((o, k) => h("option", { value: k, selected: params[p.id] === k }, o)))));
      } else if ((p.type || "range") === "toggle") {
        paramBox.append(h("div", { class: "param toggle" },
          h("input", { type: "checkbox", id, checked: !!params[p.id], onchange: e => { params[p.id] = e.target.checked; setP({ [p.id]: params[p.id] }); } }),
          h("label", { for: id }, p.label || p.id)));
      } else {
        const min = p.min ?? 0, max = p.max ?? 1, step = p.step || (max - min) / 100;
        const out = h("output", { for: id }, fmtNum(params[p.id], step) + (p.unit ? " " + p.unit : ""));
        paramBox.append(h("div", { class: "param" }, h("label", { for: id }, p.label || p.id), out,
          h("input", { type: "range", id, min, max, step, value: params[p.id], oninput: e => {
            params[p.id] = +e.target.value; out.textContent = fmtNum(params[p.id], step) + (p.unit ? " " + p.unit : "");
            setP({ [p.id]: params[p.id] });
          } })));
      }
    }
    const resetBtn = (meta.params || []).length ? h("button", { class: "link", type: "button", onclick: () => { params = BT.defaultParams(meta); reload(); Lights.setParams(opts.text, params); paramBox.querySelectorAll("input,select").forEach(inp => { const k = inp.id.slice(2); if (inp.type === "checkbox") inp.checked = !!params[k]; else if (inp.tagName === "SELECT") inp.value = params[k]; else { inp.value = params[k]; inp.dispatchEvent(new Event("input")); } }); } }, "Reset to defaults") : null;

    // safety report (full check: 300 LEDs, 20 seconds)
    const report = h("div", { class: "report" }, h("div", { class: "head" }, h("span", { class: "dot wait" }), "Checking safety…"));
    const fullCheck = Host.checkText(opts.text, { N: 300, seconds: 20 }).then(r => {
      log(r.ok ? "info" : "warn", "Full check " + meta.id + ": " + (r.ok ? "passed" : "failed"), { errors: r.errors, warnings: r.warnings, stats: r.stats });
      const st = r.stats;
      put(report, 
        h("div", { class: "head" }, h("span", { class: "dot " + (r.ok ? (r.flashing ? "bad" : r.warnings.length || (r.cautions || []).length ? "warn" : "ok") : "bad") }),
          !r.ok ? "Didn't pass the checks" : r.flashing ? "Contains flashing" : (r.cautions || []).length ? "Passed, with a safety note" : "Passed the safety checks"),
        st ? h("ul", {},
          h("li", {}, r.flashing ? "Flashing: " : "No strobing: ", "at most " + st.flashPerSec.toFixed(1) + " flashes a second (guideline: 3 or fewer)"),
          h("li", {}, "Power at full brightness on 300 LEDs: about " + fmtA(st.ampsAvg) + " average, " + fmtA(st.ampsPeak) + " peak (" + Math.round(st.ampsAvg * 5) + " W average at 5 V)"),
          h("li", {}, "Speed: " + st.msAvg.toFixed(2) + " ms a frame (" + (st.msAvg < 2 ? "light" : st.msAvg < 8 ? "fine" : "heavy") + ")")) : null,
        r.errors.length ? h("ul", { class: "errors" }, r.errors.map(e => h("li", {}, e))) : null,
        (r.cautions || []).length ? h("ul", { class: "cautions" }, r.cautions.map(w => h("li", {}, w))) : null,
        r.warnings.length ? h("ul", {}, r.warnings.map(w => h("li", { style: "color:var(--warn)" }, w))) : null,
        h("p", { class: "muted", style: "font-size:13px;margin:8px 0 0" }, "Estimates assume a 5 V WS2812-type strip at 60 mA per LED full white. WLED's brightness limiter keeps the real draw under what you set."));
      return r;
    }).catch(e => { put(report, h("div", { class: "head" }, h("span", { class: "dot bad" }), "Check failed: " + e.message)); return { ok: false, errors: [e.message] }; });

    // actions
    const shareBtn = h("button", { class: "btn", type: "button", onclick: async () => {
      try {
        const code = await BT.encodeShare(opts.text);
        const url = location.href.split("#")[0] + "#/s/" + code;
        await copyText(url);
        toast("Link copied. Anyone who opens it sees the pattern and its safety check.");
        log("info", "Share link made", { chars: url.length });
      } catch (e) { toast("Couldn't make a link: " + e.message); }
    } }, "Copy share link");
    const dlBtn = h("button", { class: "btn", type: "button", onclick: () => download(meta.id + ".btlfx", opts.text) }, "Download file");
    // Send to BTL: a small form (name, optional author, permission), then either a pre-filled GitHub
    // issue (needs a free account) or, when the hosting site has a Submit service (site.json
    // "submit": {"url": "/..."}), straight to it. Only offered for patterns not in the library.
    const sendBox = h("div", { class: "sendbox", hidden: true });
    const submit = opts.origin !== "library" ? h("button", { class: "btn", type: "button", onclick: () => { sendBox.hidden = !sendBox.hidden; if (!sendBox.hidden) fillSend(); } }, "Send to BTL for the library") : null;
    function fillSend() {
      const nameIn = h("input", { type: "text", maxlength: 48, value: meta.name || "", required: true });
      const authorIn = h("input", { type: "text", maxlength: 40, value: meta.author || "", placeholder: "Leave blank to stay anonymous" });
      const okIn = h("input", { type: "checkbox" });
      const msgBox = h("div", { class: "muted", style: "font-size:14px" });
      const prepared = async () => {
        const name = nameIn.value.trim(), author = authorIn.value.trim();
        if (!name) throw new Error("Give it a name (BTL may tweak it).");
        if (BT.badWords(name) || BT.badWords(author)) throw new Error("The name or author uses a word that isn't allowed. Please pick a different one.");
        if (!okIn.checked) throw new Error("Tick the box to confirm you can share it.");
        const r = await fullCheck;
        if (!r.ok) throw new Error("Fix what the check found first (see Safety).");
        const text = BT.setMeta(opts.text, { name, author: author || null, id: BT.slugify(name) });
        const p = BT.parse(text);
        if (p.errors.length) throw new Error(p.errors.join(" "));
        return { text, meta: p.meta, r };
      };
      const viaGitHub = h("button", { class: "btn", type: "button", title: "Opens GitHub with everything filled in (free account needed)", onclick: async () => {
        try {
          const { text, meta: m, r } = await prepared();
          const code = await BT.encodeShare(text);
          const link = location.href.split("#")[0] + "#/s/" + code;
          const st = r.stats || {};
          const body = "Pattern: " + m.name + " (" + m.id + " v" + m.version + ")\nAuthor: " + (m.author || "(none)") + "\n\n" +
            (m.description || "") + "\n\nCheck on this page (engine " + BT.VERSION + "): passed" + (r.flashing ? ", contains flashing" : "") + ". Flashes " + (st.flashPerSec || 0).toFixed(1) +
            "/s, about " + fmtA(st.ampsAvg || 0) + " average on 300 LEDs.\n\nOpen and preview it: " + link + "\n\nI made this pattern or have permission to share it, under the MIT licence.";
          if (body.length > 7000) throw new Error("This pattern is too long to send this way. Download the file and attach it to a GitHub issue, or open a pull request.");
          const url = "https://github.com/BTLtech1/BTL-Patterns/issues/new?labels=pattern&title=" + encodeURIComponent("Pattern submission: " + m.name) + "&body=" + encodeURIComponent(body);
          log("info", "Submission link opened", { id: m.id, chars: url.length });
          window.open(url, "_blank", "noopener");
          put(msgBox, "GitHub opened in a new tab. Press Submit new issue there to send it.");
        } catch (e) { put(msgBox, h("span", { style: "color:var(--bad)" }, e.message)); }
      } }, "Send through GitHub");
      const url = SITE.submit && typeof SITE.submit.url === "string" && /^\/[^/]/.test(SITE.submit.url) ? SITE.submit.url : null;   // same site only (the page's CSP allows nothing else)
      const viaSite = url ? h("button", { class: "btn main", type: "button", onclick: async (ev) => {
        const btn = ev.target;
        try {
          const { text, meta: m } = await prepared();
          btn.disabled = true; put(msgBox, "Sending…");
          const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ pattern: text }) });
          const j = await res.json().catch(() => ({}));
          if (!res.ok || !j.ok) throw new Error(j.error || "The server said no (" + res.status + ").");
          log("info", "Submitted through the site", { id: m.id });
          put(msgBox, h("b", {}, "Sent, thank you! "), "BTL will review it. ", j.editLink ? h("span", {}, "Keep this private link to send a new version later: ", h("a", { href: j.editLink }, j.editLink)) : null);
        } catch (e) { btn.disabled = false; put(msgBox, h("span", { style: "color:var(--bad)" }, e.message)); }
      } }, "Send") : null;
      put(sendBox,
        h("label", {}, "Name ", h("span", { class: "muted" }, "(BTL may tweak it)")), nameIn,
        h("label", {}, "Your name or nickname ", h("span", { class: "muted" }, "(optional)")), authorIn,
        h("label", { class: "chk" }, okIn, h("span", {}, "I made this, or have permission to share it, under the ", h("a", { href: "https://github.com/BTLtech1/BTL-Patterns/blob/main/LICENSE", target: "_blank", rel: "noopener" }, "MIT licence"), ".")),
        h("div", { class: "actions" }, viaSite, viaGitHub),
        h("p", { class: "muted", style: "font-size:13px;margin:4px 0 0" }, url ? "Send needs no account. " : "", "Or add the file to the library yourself with a pull request on ",
          h("a", { href: "https://github.com/BTLtech1/BTL-Patterns/blob/main/CONTRIBUTING.md", target: "_blank", rel: "noopener" }, "GitHub"), "."),
        msgBox);
    }
    // Play on my lights: inside the pad's page, straight to the lights; elsewhere, open the pad's page here.
    const lightsBox = h("div", { class: "sendbox", hidden: true });
    let lightsArmed = false;
    const lightsBtn = h("button", { class: "btn main", type: "button", onclick: async () => {
      if (inPad) {
        if (Lights.text === opts.text) { Lights.stop(true); return; }
        const r = await fullCheck;
        if (!r.ok) { toast("This pattern didn't pass its checks, so it can't go on your lights."); return; }
        if (r.flashing && !lightsArmed) { lightsArmed = true; lightsBtn.textContent = "Contains flashing: tap again to play on your lights"; return; }
        lightsArmed = false;
        try { await Lights.play(opts.text, meta.name, params); } catch (e) { toast("Couldn't start it: " + e.message); }
        return;
      }
      lightsBox.hidden = !lightsBox.hidden;
      if (lightsBox.hidden) return;
      const addr = h("input", { type: "text", value: store.get("padAddr") || "btl-macropad.local", "aria-label": "Your pad's address" });
      const go = h("button", { class: "btn", type: "button", onclick: async () => {
        const a = addr.value.trim().replace(/^https?:\/\//, "").replace(/\/.*$/, "");
        if (!/^[a-z0-9.-]+(:\d+)?$/i.test(a)) { toast("That doesn't look like an address. Try btl-macropad.local or the pad's number, like 192.168.1.50."); return; }
        store.set("padAddr", a);
        const route = opts.origin === "library" ? "/p/" + meta.id : "/s/" + await BT.encodeShare(opts.text);
        window.open("http://" + a + "/#patterns" + route, "_blank", "noopener");
      } }, "Open my pad");
      put(lightsBox, h("label", {}, "Your BTL Macropad's address"), addr,
        h("p", { class: "muted", style: "font-size:13px;margin:0" }, "Your pad's page opens at this pattern, ready to play it on your lights. It has to be on the same Wi-Fi as this device. The address is on the pad's page, or try btl-macropad.local."),
        h("div", { class: "actions" }, go));
    } }, "Play on my lights");
    const paintLightsBtn = () => { lightsArmed = false; lightsBtn.textContent = inPad && Lights.text === opts.text ? "Stop on my lights" : "Play on my lights"; lightsBtn.hidden = inPad && !PAD.on; };
    paintLightsBtn();
    Lights.onChange = paintLightsBtn;
    const remix = opts.origin !== "editor" ? h("button", { class: "btn", type: "button", onclick: () => { stopAll(); store.set("draft", opts.text); location.hash = "#/make"; } }, "Open in editor") : null;

    const side = h("div", { class: "side" },
      h("div", { class: "panel" },
        h("h1", { style: "font-size:clamp(26px,3vw,34px)" }, meta.name),
        h("div", { class: "muted", style: "font-size:14px" }, (meta.author ? "by " + meta.author + " · " : "") + "version " + meta.version + (meta.audio ? " · reacts to music" : "")),
        meta.description ? h("p", {}, meta.description) : null,
        h("div", { class: "actions" }, lightsBtn, shareBtn, dlBtn, remix, submit), lightsBox, sendBox),
      (meta.params || []).length ? h("div", { class: "panel" }, h("h2", {}, "Settings"), paramBox, resetBtn) : null,
      h("div", { class: "panel" }, h("h2", {}, "Safety"), report),
      h("div", { class: "panel" }, h("details", {}, h("summary", {}, "Show the code"), h("pre", { class: "code" }, opts.text))));

    const root = h("div", {}, errBox, h("div", { class: "detail" }, stage, side));
    const startPlaying = () => reload();
    // For patterns that flash: a notice with a Play button, instead of starting by itself.
    const askFirst = (why) => {
      const box = h("div", { class: "banner bad flashask" }, h("b", {}, "⚠ This pattern contains flashing. "), why || "It flashes faster than 3 times a second, which can trigger seizures in people with photosensitive epilepsy. ",
        h("button", { class: "btn", type: "button", onclick: () => { box.remove(); startPlaying(); } }, "Play it"));
      root.prepend(box);
    };
    return { root, player, fullCheck, startPlaying, askFirst };
  }
  function fmtNum(v, step) { const d = step >= 1 ? 0 : step >= 0.1 ? 1 : 2; return (+v).toFixed(d); }

  async function showPattern(id) {
    setNav("library");
    stopAll();
    let items;
    try { items = await loadLibrary(); } catch (e) { put(app, h("div", { class: "banner bad" }, "Couldn't load the library: " + e.message)); return; }
    const item = items.find(i => i.meta.id === id);
    if (!item) { put(app, h("div", { class: "banner" }, "No pattern called \"" + id + "\". ", h("a", { href: "#/" }, "Back to the library"))); return; }
    markSeen(item);   // opening a pattern clears its New / Updated mark
    const v = patternView({ text: item.text, meta: item.meta, reviewed: item.reviewed, origin: "library" });
    put(app, h("p", {}, h("a", { href: "#/" }, "← Library")), v.root);
    if (item.flashing) v.askFirst(); else v.startPlaying();
    document.title = item.meta.name + " · BTL Patterns";
  }

  // A playlist from a link (/l/<seconds>/<id>,<id>,...): what it holds, and a button to start it.
  async function showList(rest) {
    setNav(null); stopAll();
    const m = /^(\d+)\/([a-z0-9,-]+)$/.exec(rest);
    let items;
    try { items = await loadLibrary(); } catch (e) { put(app, h("div", { class: "banner bad" }, "Couldn't load the library: " + e.message)); return; }
    const ids = m ? m[2].split(",").slice(0, 100) : [];
    const list = ids.map(id => items.find(i => i.meta.id === id)).filter(Boolean);
    const secs = m ? Math.max(10, Math.min(3600, +m[1])) : 60;
    if (!list.length) { put(app, h("div", { class: "banner" }, "This playlist is empty. ", h("a", { href: "#/" }, "Back to the library"))); return; }
    const flashing = list.filter(i => i.flashing).length, withFlash = h("input", { type: "checkbox" });
    const go = h("button", { class: "btn main", type: "button", onclick: () => {
      const l = list.filter(i => withFlash.checked || !i.flashing);
      if (!l.length) { toast("Every one of these flashes. Tick the box to play them."); return; }
      Lights.playList(l, secs);
    } }, "Start the playlist on my lights");
    put(app, h("p", {}, h("a", { href: "#/" }, "← Library")),
      h("h1", {}, "Playlist"),
      h("p", { class: "muted" }, list.length + " patterns, " + (secs < 60 ? secs + " seconds" : secs / 60 + (secs === 60 ? " minute" : " minutes")) + " each, round and round until you press Stop at the top."),
      inPad ? (PAD.on ? h("div", { class: "actions" }, go) : h("p", { class: "muted" }, "Waiting for the pad…")) : h("p", {}, "Open this on your BTL Macropad's page to play it on your lights."),
      inPad && PAD.on && flashing ? h("label", { class: "chk", style: "display:flex;gap:6px;margin-top:8px" }, withFlash, h("span", {}, "Include the " + flashing + " flashing " + (flashing === 1 ? "one" : "ones") + " (skipped otherwise)")) : null,
      h("ol", {}, list.map(i => h("li", {}, h("a", { href: "#/p/" + i.meta.id }, i.meta.name), i.flashing ? " ⚠ flashing" : ""))));
    if (inPad && !PAD.on) Lights.onChange = () => { if (PAD.on && location.hash.startsWith("#/l/")) showList(rest); };
    else Lights.onChange = null;
  }

  // A pattern from a link: check it first; only play right away if it passes.
  async function showShared(code) {
    setNav(null);
    stopAll();
    put(app, h("p", { class: "muted" }, "Opening the shared pattern…"));
    let text;
    try { text = await BT.decodeShare(code); }
    catch (e) { put(app, h("div", { class: "banner bad" }, "This link is broken: " + e.message)); log("warn", "Bad share link", e.message); return; }
    const p = BT.parse(text);
    if (!p.meta || p.errors.length) {
      put(app, h("div", { class: "banner bad" }, h("b", {}, "This isn't a valid pattern. "), h("ul", { class: "errors" }, p.errors.map(e => h("li", {}, e)))));
      return;
    }
    const v = patternView({ text, meta: p.meta, reviewed: false, origin: "link" });
    const banner = h("div", { class: "banner" }, h("b", {}, "Shared by link, not reviewed by BTL. "), "It runs in a sealed-off sandbox that can't reach the internet or your devices, and it's being checked for flashing now.");
    put(app, banner, v.root);
    const r = await v.fullCheck;
    if (r.ok) {
      put(banner, h("b", {}, "Shared by link, not reviewed by BTL. "), "It runs in a sealed-off sandbox that can't reach the internet or your devices.");
      if (r.flashing) v.askFirst(); else v.startPlaying();
    } else {
      banner.className = "banner bad";
      put(banner, h("b", {}, "This pattern didn't pass the checks, so it isn't playing. "), "See Safety below for why.");
    }
    document.title = p.meta.name + " (shared) · BTL Patterns";
  }

  // ------------------------------------------------------------------ make / check
  const TEMPLATE = '/* btlfx {"btlfx": 1, "id": "my-pattern", "name": "My pattern", "version": "1.0.0", "author": "me",\n' +
    '  "description": "A colour wave. Change anything and press Check and preview.",\n' +
    '  "tags": ["mine"], "leds": 150,\n' +
    '  "params": [\n' +
    '    {"id": "speed", "label": "Speed", "min": 0, "max": 1, "default": 0.3, "step": 0.01},\n' +
    '    {"id": "size", "label": "Wave size", "min": 0.2, "max": 5, "default": 1, "step": 0.1}\n' +
    '  ]} */\n\n' +
    '// pixel() runs for every LED, every frame. x and y go from 0 to 1 along the layout.\n' +
    '// hsv(hue, saturation, brightness) or rgb(r, g, b) sets its colour (all 0 to 1).\n' +
    'function pixel(i, x, y) {\n' +
    '  hsv(x * params.size - now() * params.speed, 1, wave(x * 3 + now()) * 0.8 + 0.2);\n' +
    '}\n';
  function showMake() {
    setNav("make");
    stopAll();
    const ta = h("textarea", { class: "code", spellcheck: "false", "aria-label": "Pattern code", autocapitalize: "off", autocomplete: "off" });
    ta.value = store.get("draft", TEMPLATE);
    ta.addEventListener("input", () => store.set("draft", ta.value));
    const out = h("div", {});
    const fileIn = h("input", { type: "file", accept: ".btlfx,.js,.txt,text/plain", hidden: true, onchange: e => { if (e.target.files[0]) readFile(e.target.files[0]); } });
    const drop = h("div", { class: "drop" }, "Drop a .btlfx file here, or ", h("button", { class: "link", type: "button", onclick: () => fileIn.click() }, "choose one"), fileIn);
    drop.addEventListener("dragover", e => { e.preventDefault(); drop.classList.add("over"); });
    drop.addEventListener("dragleave", () => drop.classList.remove("over"));
    drop.addEventListener("drop", e => { e.preventDefault(); drop.classList.remove("over"); if (e.dataTransfer.files[0]) readFile(e.dataTransfer.files[0]); });
    function readFile(f) {
      if (f.size > BT.MAX_BYTES) { toast("That file is too big for a pattern (" + f.size + " bytes)."); return; }
      f.text().then(t => { ta.value = t; store.set("draft", t); log("info", "Loaded file " + f.name, { bytes: f.size }); run(); });
    }
    let current = null;
    async function run() {
      if (current) { current.player.stop(); current = null; }
      const text = ta.value;
      const p = BT.parse(text);
      const sc = BT.staticCheck(text);
      if (!p.meta || !sc.ok) {
        put(out, h("div", { class: "banner bad" }, h("b", {}, "Fix these first:"), h("ul", { class: "errors" }, sc.errors.map(e => h("li", {}, e)))));
        log("warn", "Editor: static check failed", sc.errors);
        return;
      }
      put(out, h("p", { class: "muted" }, "Checking (a 20 second test run on 300 LEDs)…"));
      const v = patternView({ text, meta: p.meta, reviewed: false, origin: "editor" });
      current = v;
      const r = await v.fullCheck;
      put(out, v.root);
      if (r.ok && r.flashing) v.askFirst();
      else if (r.ok) v.startPlaying();
      else {
        v.root.prepend(h("div", { class: "banner bad" }, h("b", {}, "Didn't pass. "), "See the safety box for why. ",
          h("button", { class: "btn", type: "button", onclick: (e) => { e.target.closest(".banner").remove(); v.startPlaying(); } }, "Preview anyway")));
      }
    }
    put(app, 
      h("h1", {}, "Make or check a pattern"),
      h("p", { class: "muted prose" }, "Paste a pattern someone sent you, drop in a file, or write your own. It runs in a sandbox with no internet access, gets a 20 second test for flashing, speed and power, and then plays. ",
        h("a", { href: "#/about" }, "How patterns work")),
      h("div", { class: "cols", style: "margin:14px 0" }, drop,
        h("div", { class: "actions", style: "align-items:center" },
          h("button", { class: "btn main", type: "button", onclick: run }, "Check and preview"),
          h("button", { class: "btn", type: "button", onclick: () => { if (confirmReset()) { ta.value = TEMPLATE; store.set("draft", TEMPLATE); } } }, "Start over"))),
      ta, h("div", { style: "margin-top:18px" }, out));
    function confirmReset() { return ta.value === TEMPLATE || ta.dataset.armed === "1" || (ta.dataset.armed = "1", toast("Press Start over again to replace your code with the example."), false); }
  }

  // ------------------------------------------------------------------ about
  function showAbout() {
    setNav("about");
    stopAll();
    const li = (...k) => h("li", {}, ...k);
    put(app, h("div", { class: "prose" },
      h("h1", {}, "How BTL Patterns works"),
      h("p", {}, "A pattern is one small text file (", h("code", {}, ".btlfx"), "): a few lines of settings at the top, then the code that colours each LED. You can share the file, or a link that carries the whole pattern inside it. Nothing is uploaded when you make a link."),
      h("h2", { style: "margin-top:24px" }, "Why it's safe to try patterns from strangers"),
      h("ul", {},
        li(h("b", {}, "Sealed off. "), "A pattern runs in its own background worker with the internet, storage and the page removed, and this page only allows connections back to itself. A pattern gets numbers in and hands colours back. That's all it can do."),
        li(h("b", {}, "Can't freeze anything. "), "If a pattern takes more than half a second on a frame, it's stopped."),
        li(h("b", {}, "Checked for flashing. "), "Each pattern gets a 20 second test run. The guideline is 3 flashes a second or fewer, over the whole strip or any quarter of it, with a stricter eye on deep red, because fast flashing can trigger seizures. Patterns that flash more are allowed, but they're marked ⚠ Flashing and never start until you press Play. Sudden snaps between bright and dark get a note too, since fades are easier on the eyes."),
        li(h("b", {}, "Power estimate. "), "The test also estimates amps at full brightness, so you can size your power supply. Set WLED's Maximum PSU Current to match your supply."),
        li(h("b", {}, "Reviewed library. "), "Patterns in the library were read by BTL and passed the same checks in the build.")),
      h("h2", { style: "margin-top:24px" }, "Music patterns"),
      h("p", {}, "Patterns marked ♫ move to music. On this page they can use a pretend beat, or your microphone to hear the room. The page only listens after you allow it, and only while the page is open. Nothing you play is recorded or sent anywhere."),
      h("p", {}, "This page can't quietly listen to everything your computer plays (like the Spotify app or a game) or keep going in the background. That's what the BTL Music app is for."),
      h("h2", { style: "margin-top:24px" }, "Sharing a pattern"),
      h("ol", {},
        li("Open it (from the library or ", h("a", { href: "#/make" }, "Make or check"), ") and press ", h("b", {}, "Copy share link"), " or ", h("b", {}, "Download file"), "."),
        li("Whoever opens the link sees the preview and its safety check, marked as not reviewed."),
        li("To get it into the library, press ", h("b", {}, "Send to BTL for the library"), ". Give it a name and, if you like, your name. It goes to BTL for review, without an account where this site has that set up, or as a GitHub issue."),
      ),
      h("h2", { style: "margin-top:24px" }, "Playing a pattern on your lights"),
      h("p", {}, "A website can't reach the lights on your home network, so patterns reach your lights through a ", h("a", { href: "https://github.com/BTLtech1/btl-macropad", target: "_blank", rel: "noopener" }, "BTL Macropad"), ". Press ", h("b", {}, "Play on my lights"), " and enter your pad's address: its own page opens at the pattern. Or open your pad's page and choose ", h("b", {}, "Patterns"), ". The pattern still runs sealed off in your browser; the pad only receives the colours and passes them to your WLED lights. Keep that page open while it plays."),
      h("h2", { style: "margin-top:24px" }, "Coming next"),
      h("ul", {},
        li("Play patterns on your lights from the BTL Music app on a computer, in the background."),
        li("Preview on a photo of your room.")),
      h("p", { class: "muted" }, "Format and helper list: ", h("a", { href: "https://github.com/BTLtech1/BTL-Patterns/blob/main/docs/FORMAT.md" }, "README on GitHub"), ".")));
  }

  // ------------------------------------------------------------------ misc UI
  let toastTimer = null;
  function toast(msg) {
    let t = document.getElementById("toast");
    if (!t) { t = h("div", { id: "toast", role: "status", style: "position:fixed;left:50%;bottom:calc(20px + env(safe-area-inset-bottom,0px));transform:translateX(-50%);background:#22262b;border:1px solid var(--line);padding:10px 16px;border-radius:8px;z-index:30;max-width:min(92vw,520px)" }); document.body.append(t); }
    t.textContent = msg; t.hidden = false;
    clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.hidden = true; }, 4000);
  }
  async function copyText(s) {
    try { await navigator.clipboard.writeText(s); }
    catch (e) {
      const ta = h("textarea", { style: "position:fixed;opacity:0" }); ta.value = s; document.body.append(ta); ta.select();
      try { document.execCommand("copy"); } finally { ta.remove(); }
    }
  }
  function download(name, text) {
    const a = h("a", { href: URL.createObjectURL(new Blob([text], { type: "text/plain" })), download: name });
    document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
    log("info", "Downloaded " + name, { bytes: text.length });
  }
  function setNav(which) { document.querySelectorAll("nav a").forEach(a => { if (a.dataset.nav === which) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current"); }); }

  // log panel
  const logBox = document.getElementById("logBox"), logText = document.getElementById("logText");
  const paint = () => { logText.textContent = window.BTLLog.text(); logText.scrollTop = logText.scrollHeight; };
  document.getElementById("logBtn").onclick = () => { logBox.hidden = !logBox.hidden; if (!logBox.hidden) paint(); };
  document.getElementById("logClose").onclick = () => { logBox.hidden = true; };
  document.getElementById("logCopy").onclick = () => copyText(window.BTLLog.text()).then(() => toast("Log copied"));
  window.BTLLog.on(() => { if (!logBox.hidden) paint(); });

  // ------------------------------------------------------------------ router
  function route() {
    const hash = location.hash.replace(/^#/, "") || "/";
    log("info", "Open " + (hash.startsWith("/s/") ? "/s/…" : hash));
    document.title = "BTL Patterns";
    window.scrollTo(0, 0);
    if (hash.startsWith("/p/")) showPattern(decodeURIComponent(hash.slice(3)));
    else if (hash.startsWith("/s/")) showShared(hash.slice(3));
    else if (hash.startsWith("/l/")) showList(hash.slice(3));
    else if (hash === "/make") showMake();
    else if (hash === "/about") showAbout();
    else showLibrary();
  }
  window.addEventListener("hashchange", route);
  route();
})();
