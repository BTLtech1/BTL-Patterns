/* BTL Patterns: the library page.
 * Routes (in the URL after #):  /          library
 *                               /p/<id>    one pattern, big preview
 *                               /make      paste, load or write a pattern and check it
 *                               /s/<code>  a pattern shared by link (not reviewed)
 *                               /about     how it works and how to share
 * Everything a pattern file says is treated as text: it's never put into the page as HTML. */
(function () {
  "use strict";
  const APP_VERSION = "0.28.0";
  const BT = window.BTLFX, Host = window.BTLHost, log = (l, m, d) => window.BTLLog.add(l, m, d);
  const app = document.getElementById("app");
  log("info", "BTL Patterns " + APP_VERSION + ", engine " + BT.VERSION + ", format " + BT.FORMAT);
  document.getElementById("ver").textContent = "BTL Patterns " + APP_VERSION + " · engine " + BT.VERSION;
  // The hosting website's own home link, from site.json (optional; see HOSTING.md). Only plain https or
  // same-site links are used, so a bad site.json can't turn the link into a script.
  let SITE = {};
  const siteReady = fetch("site.json", { cache: "no-cache" }).then(r => r.ok ? r.json() : null).then(s => {
    SITE = s || {};
    const a = document.getElementById("homeLink"), u = s && s.home && String(s.home.url || ""), n = s && s.home && String(s.home.name || "");
    if (!a || !u || !n || !(/^https:\/\//.test(u) || /^\.{0,2}\//.test(u))) return;
    a.href = u; a.textContent = n.slice(0, 40); a.hidden = false; log("info", "Home link: " + n);
  }).catch(() => {});

  // A service on the hosting site (site.json): same-site paths only, since the page's CSP allows nothing else.
  const sitePath = (u) => typeof u === "string" && /^\/[^/\\]/.test(u) ? u : null;

  /* A private "send a new version" link (#/update/<id>/<token>, from the first Send) opens the editor
   * in update mode. The token lives only in memory for this tab and is taken out of the address bar. */
  let editing = null;   // {id, token, version (the library's, if it's there)}
  const verNums = v => String(v || "0.0.0").split(".").map(n => +n || 0);
  function newerVersion(a, b) { const x = verNums(a), y = verNums(b); for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i]; return false; }
  function raiseVersion(v) { const x = verNums(v); return x[0] + "." + x[1] + "." + (x[2] + 1); }

  /* "Try them in person": on the main list, after the first few patterns, the rest are blurred behind
   * a short note from BTL. It's for casual browsing only, so it's skipped for anyone who came in through
   * a link to a pattern, a share link, a playlist or a toy (for this visit), and for searches and
   * filters. "Keep browsing" hides it on this browser for good. */
  const GATE_SHOW = 4;
  const cameByLink = (() => {
    try {
      if (/^#\/(p|s|l|t|update)\//.test(location.hash)) sessionStorage.setItem("btlfx.byLink", "1");
      return sessionStorage.getItem("btlfx.byLink") === "1";
    } catch (e) { return /^#\/(p|s|l|t|update)\//.test(location.hash); }
  })();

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
  LedView.glow = prefs.glow == null ? 1 : Math.max(0, Math.min(1, +prefs.glow || 0));   // how much glow the previews draw
  // The "Preview reflections/haze" slider: how much glow, bloom and light on the wall the previews draw
  // (0 = just the LEDs). It only changes the picture on screen, never the pattern. after() redraws stills.
  function hazeSlider(after) {
    return h("input", { type: "range", class: "haze", min: 0, max: 1, step: 0.05, value: LedView.glow, "aria-label": "Preview reflections and haze",
      title: "How much glow and reflected light the preview shows. It doesn't change the pattern.",
      oninput: e => { prefs.glow = +e.target.value; LedView.glow = prefs.glow; savePrefs(); if (after) after(); } });
  }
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
    // (its own clock: several previews ask, each with a different idea of the time)
    const now = performance.now() / 1000;
    if (bass > a.avg * 1.35 && bass > 0.25 && now - a.beatT > 0.25) { beat = 1; a.beatT = now; }
    return { beat, bass, mid, high, level: Math.min(1, (bass + mid + high) / 2) };
  }
  // For the pad's two music toys: what the page hears right now, with six bands for the level bars, or
  // nothing when the sound is the pretend beat (the toys then use their own made-up beat) or off. Worked out
  // once per frame and shared, so a beat isn't used up by the first toy that asks.
  let toyHeard = null, toyHeardAt = -1;
  function toySound() {
    if ((audioSrc.mode !== "mic" && audioSrc.mode !== "pc") || !audioSrc.an) return null;
    const now = performance.now();
    if (toyHeard && now - toyHeardAt < 8) return toyHeard;
    const a = micAudio(now / 1000), an = audioSrc, hz = an.ctx.sampleRate / 2 / an.bins.length;
    const band = (lo, hi) => { let s = 0, n = 0; for (let i = Math.floor(lo / hz); i <= Math.min(an.bins.length - 1, Math.ceil(hi / hz)); i++) { s += an.bins[i]; n++; } return n ? s / n / 255 : 0; };
    a.bands = [band(30, 90), band(90, 250), band(250, 700), band(700, 2000), band(2000, 5000), band(5000, 12000)];
    toyHeard = a; toyHeardAt = now;
    return a;
  }
  // Where the BTL Music app lives (a Windows app that makes the lights follow whatever the computer plays)
  const MUSIC_APP = "https://btltech1.github.io/btl-macropad/#music";
  const SETUP_PAGE = "https://btltech1.github.io/BTL-Patterns/"; // installs BTL's build of WLED on a new board
  const musicApp = () => h("a", { href: MUSIC_APP, target: "_blank", rel: "noopener" }, "BTL Music app");
  // "pc" = whatever the computer is playing, through the browser's "share" box (a tab's sound, or the whole
  // computer's on Windows). Desktop Chrome and Edge can do it; phones, Safari and Firefox can't share sound.
  const PC_AUDIO = !!(navigator.mediaDevices && navigator.mediaDevices.getDisplayMedia) && !/Android|iPhone|iPad|Firefox/i.test(navigator.userAgent);
  function stopListening() {
    if (audioSrc.stream) audioSrc.stream.getTracks().forEach(t => t.stop());
    if (audioSrc.ctx) audioSrc.ctx.close().catch(() => {});
    audioSrc.stream = audioSrc.ctx = audioSrc.an = null; audioSrc.live = "";
  }
  async function setAudioMode(mode) {
    const live = mode === "mic" || mode === "pc";
    if (!live) stopListening();                       // back to the pretend beat or off: stop hearing anything
    else if (audioSrc.live !== mode) {
      stopListening();
      try {
        let stream;
        if (mode === "mic") stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false } });
        else {
          // the browser only shares sound together with a picture; the picture is dropped straight away
          stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
          if (!stream.getAudioTracks().length) { stream.getTracks().forEach(t => t.stop()); throw new Error("no sound came with it. Pick a tab or the whole screen and switch on \"Also share audio\""); }
          stream.getVideoTracks().forEach(t => t.stop());
          stream.getAudioTracks()[0].addEventListener("ended", () => {       // "Stop sharing" in the browser
            if (audioSrc.live !== "pc") return;
            stopListening(); audioSrc.mode = "demo"; toast("Computer audio stopped. Back to the pretend beat.");
            document.querySelectorAll("select[data-sound]").forEach(x => { x.value = "demo"; });
          });
        }
        audioSrc.stream = stream;
        audioSrc.ctx = new (window.AudioContext || window.webkitAudioContext)();
        const s = audioSrc.ctx.createMediaStreamSource(stream);
        audioSrc.an = audioSrc.ctx.createAnalyser(); audioSrc.an.fftSize = 1024; audioSrc.an.smoothingTimeConstant = 0.6;
        audioSrc.bins = new Uint8Array(audioSrc.an.frequencyBinCount);
        s.connect(audioSrc.an);
        audioSrc.live = mode;
        log("info", mode === "mic" ? "Microphone on" : "Computer audio on", { rate: audioSrc.ctx.sampleRate });
      } catch (e) {
        stopListening();
        log("warn", (mode === "mic" ? "Microphone" : "Computer audio") + " not available: " + e.message);
        toast((mode === "mic" ? "Couldn't use the microphone: " : "Couldn't use the computer's audio: ") + e.message); mode = "demo";
      }
    }
    audioSrc.mode = mode;
    return mode;
  }
  const getAudio = t => audioSrc.mode === "mic" || audioSrc.mode === "pc" ? micAudio(t) : audioSrc.mode === "off" ? { beat: 0, bass: 0, mid: 0, high: 0, level: 0 } : demoAudio(t);

  // ------------------------------------------------------------------ players and the frame loop
  const players = new Set();
  let loopOn = false;
  class Player {
    constructor(canvas, name, fps) {
      this.view = new LedView(canvas, { diffuser: prefs.diffuser });
      this.runner = new Host.Runner(name);
      this.fps = fps || 30; this.t = 0; this.last = 0; this.playing = true; this.ready = false;
      this.meter = null; this.onFrame = null; this.onError = null; this.floats = null;
      this.hands = true;      // a played pattern is shown being played by pretend hands until someone turns a dial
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
      if (this.hands && this.runner.dials && this.runner.dials.any && !this.runner.busy) {
        const o = BT.testHands(Math.round(this.t * this.fps), this.fps);
        if (o.turn) this.runner.turn(o.turn); if (o.turn2) this.runner.turn2(o.turn2); if (o.tap2) this.runner.tap2();
      }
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
    turn(n) { this.hands = false; this.runner.turn(n); }
    turn2(n) { this.hands = false; this.runner.turn2(n); }
    tap2() { this.hands = false; this.runner.tap2(); }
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
  function stopAll(keepHero) { [...players].forEach(p => { if (!(keepHero && p.hero)) p.stop(); }); }

  // ------------------------------------------------------------------ play on my lights
  /* A website can't reach devices on your home network, so "Play on my lights" opens the BTL Macropad's
   * own page at the pattern (http://<pad>/#patterns/...). That page plays it through a hidden copy of
   * player.html (sealed off like here) and passes each frame to the pad, which sends it to the WLED lights.
   * "&ok" means the viewer already agreed here to play flashing patterns. Toys open at #toy/<number>:
   * those run on the pad itself. */
  function padAddress() {
    const a = store.get("padAddr") || prompt("Your BTL Macropad's address (it's on the pad's page, or try btl-macropad.local):", "btl-macropad.local");
    if (!a) return null;
    const addr = String(a).trim().replace(/^https?:\/\//, "").replace(/\/.*$/, "");
    if (!/^[a-z0-9.-]+(:\d+)?$/i.test(addr)) { toast("That doesn't look like an address. Try btl-macropad.local or the pad's number, like 192.168.1.50."); return null; }
    store.set("padAddr", addr);
    return addr;
  }
  function openOnPad(hash) {
    const a = padAddress();
    if (!a) return;
    log("info", "Opening the pad", { hash: hash.slice(0, 60) });
    openTab("http://" + a + "/#" + hash, "Your pad's page is opening in a new tab. Keep it open while it plays.", "Open your pad's page");
  }
  // Opens the pad's or the light's page in a new tab. When the click was a while ago (the pattern was being
  // made ready first), browsers block the tab as a pop-up; then the message offers a link, which is a fresh
  // click and always opens.
  function openTab(url, msg, linkText) {
    const w = window.open(url, "_blank");
    if (w) { try { w.opener = null; } catch (e) {} toast(msg); return; }
    log("info", "New tab blocked; offering a link");
    toast(h("span", {}, "Your browser stopped the new tab. ", h("a", { href: url, target: "_blank", rel: "noopener", onclick: () => { const t = document.getElementById("toast"); if (t) t.hidden = true; } }, linkText)), 15000);
  }

  // A WLED light with the BTL add-on has its own page (http://<light>/btl) that fetches the pattern from here.
  // People often have several lights, so this asks every time, with the last one filled in.
  function openOnWled(hash) {
    const a = prompt("Your WLED light's address (its number, like 192.168.1.50, or its name ending in .local). The light needs the BTL build of WLED.", store.get("wledAddr") || "");
    if (!a) return;
    const addr = String(a).trim().replace(/^https?:\/\//, "").replace(/\/.*$/, "");
    if (!/^[a-z0-9.-]+(:\d+)?$/i.test(addr)) { toast("That doesn't look like an address. Try the light's number, like 192.168.1.50."); return; }
    store.set("wledAddr", addr);
    log("info", "Opening the WLED light", { hash: hash.slice(0, 60) });
    openTab("http://" + addr + "/btl#" + hash, "Your light's page is opening in a new tab. Press Add it there.", "Open your light's page");
  }

  // ------------------------------------------------------------------ the library
  let library = null;   // [{file, reviewed, text, meta}]
  const checks = new Map();   // id -> quick check report (cards)
  async function loadLibrary() {
    if (library) return library;
    const t0 = performance.now();
    // The catalogue has everything about every pattern except its code, in one file, so the list and the
    // search work without fetching thousands of pattern files. A pattern's code is fetched when it first
    // plays (textOf). A host with an older copy has no catalogue: then every file is fetched, as before.
    let items = null;
    try {
      const cat = await fetch("library/catalog.json", { cache: "no-cache" }).then(r => r.ok ? r.json() : null);
      if (cat && Array.isArray(cat.patterns)) items = cat.patterns.map(c => ({ file: c.file, reviewed: true, added: c.added, updated: c.updated, flashing: !!c.flashing, played: !!c.played,
        seen: c.seen || [], colours: c.colours || [], text: null,
        meta: { id: c.id, name: c.name, version: c.version, author: c.author, description: c.description, looks: c.looks, tags: c.tags || [], audio: !!c.audio } }));
    } catch (e) { log("warn", "No catalogue, loading every pattern file: " + e.message); }
    if (!items) {
      const idx = await fetch("library/index.json", { cache: "no-cache" }).then(r => { if (!r.ok) throw new Error("index.json " + r.status); return r.json(); });
      items = await Promise.all(idx.patterns.map(async e => {
        try {
          const text = await fetch("library/" + encodeURIComponent(e.file), { cache: "no-cache" }).then(r => { if (!r.ok) throw new Error(r.status); return r.text(); });
          const p = BT.parse(text);
          if (p.errors.length) { log("warn", "Library file has errors: " + e.file, p.errors); return null; }
          return { file: e.file, reviewed: !!e.reviewed, added: e.added, updated: e.updated, flashing: !!e.flashing, played: BT.dialUse(text).any, seen: [], colours: [], text, meta: p.meta };
        } catch (err) { log("error", "Couldn't load " + e.file + ": " + err.message); return null; }
      }));
    }
    library = items.filter(Boolean);
    // BTL's picks: a hand-picked list in its own file (library/picks.json), shown in that order
    try {
      const pk = await fetch("library/picks.json", { cache: "no-cache" }).then(r => r.ok ? r.json() : null);
      ((pk && Array.isArray(pk.picks)) ? pk.picks : []).forEach((id, k) => { const it = library.find(i => i.meta.id === id); if (it) it.pick = k + 1; });
    } catch (e) { log("warn", "Couldn't read picks.json: " + e.message); }
    log("info", "Library loaded", { patterns: library.length, ms: Math.round(performance.now() - t0) });
    return library;
  }

  // A library pattern's code, fetched the first time it's needed (and its full header with it).
  async function textOf(item) {
    if (item.text) return item.text;
    if (!item.loading) item.loading = fetch("library/" + encodeURIComponent(item.file), { cache: "no-cache" }).then(r => { if (!r.ok) throw new Error(item.file + " " + r.status); return r.text(); })
      .then(text => { const p = BT.parse(text); if (p.errors.length) throw new Error(item.file + ": " + p.errors[0]); item.text = text; item.meta = p.meta; return text; })
      .finally(() => { item.loading = null; });
    return item.loading;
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
        const r = await Host.checkText(await textOf(item), { N: 150, seconds: 10 });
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
  const gateDue = () => !cameByLink && !store.get("inPerson", 0);
  // The few shown before the pause: BTL's picks first, then ones that don't share a tag, so it's a mix.
  function variedFew(list, n) {
    const out = [], used = new Set(), calm = list.filter(i => !i.flashing);
    const take = i => { out.push(i); (i.meta.tags || []).forEach(t => used.add(t)); };
    calm.filter(i => i.pick).sort((a, b) => a.pick - b.pick).forEach(i => { if (out.length < n) take(i); });
    for (const i of calm) if (out.length < n && !out.includes(i) && !(i.meta.tags || []).some(t => used.has(t))) take(i);
    for (const i of calm) if (out.length < n && !out.includes(i) && !used.has((i.meta.tags || [])[0])) take(i);
    for (const i of list) if (out.length < n && !out.includes(i)) take(i);
    return out;
  }
  function toggleFav(id) { const f = favs(); if (f.has(id)) f.delete(id); else f.add(id); store.set("favs", [...f]); return f.has(id); }

  /* Votes come from the hosting site's vote service (site.json "votes": {"list": "/...", "vote": "/..."}).
   * One vote per browser per pattern: the browser gets a random id, kept on this device, and the page
   * remembers which patterns it voted for. Starring a pattern votes for it; un-starring takes it back.
   * Without the service (other copies of the page) the star is just a favourite on this device. */
  let votesCache = null;
  const voteUrls = () => { const v = SITE.votes || {}; return { list: sitePath(v.list), vote: sitePath(v.vote) }; };
  async function loadVotes() {
    if (votesCache) return votesCache;
    await siteReady;
    const u = voteUrls().list;
    if (!u) return (votesCache = new Map());
    try {
      const r = await fetch(u, { cache: "no-cache" });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || !j.ok || !j.votes || typeof j.votes !== "object") throw new Error(j.error || "status " + r.status);
      const v = Object.entries(j.votes).filter(([id, n]) => /^[a-z0-9-]{1,48}$/.test(id) && Number.isFinite(+n)).map(([id, n]) => [id, { count: Math.max(0, Math.round(+n)) }]);
      log("info", "Votes loaded", { patterns: v.length });
      return (votesCache = new Map(v));
    } catch (e) { log("warn", "Votes unavailable: " + e.message); return (votesCache = new Map()); }
  }
  function deviceId() {
    let d = store.get("device", null);
    if (typeof d !== "string" || !/^[A-Za-z0-9_-]{16,100}$/.test(d)) {
      const b = new Uint8Array(18); crypto.getRandomValues(b);
      d = btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
      store.set("device", d);
    }
    return d;
  }
  const voted = () => new Set(store.get("voted", []));
  // Sends this device's vote; returns the new count, or null if there's no vote service here.
  async function sendVote(id, on) {
    const u = voteUrls().vote;
    if (!u) return null;
    const r = await fetch(u, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, device: deviceId(), on: !!on }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || !j.ok) throw new Error(j.error || (r.status === 429 ? "Too many votes at once. Try again in a minute." : "The vote didn't go through (" + r.status + ")."));
    const v = voted(); if (j.on) v.add(id); else v.delete(id); store.set("voted", [...v]);
    if (votesCache) votesCache.set(id, { count: +j.votes || 0 });
    return +j.votes || 0;
  }
  // The private link from the first Send, shown so it's hard to miss.
  function editLinkBox(link) {
    const copy = h("button", { class: "btn", type: "button", onclick: async () => {
      try { await navigator.clipboard.writeText(link); toast("Private link copied. Keep it somewhere safe."); } catch (e) { toast("Couldn't copy: select the link and copy it yourself."); }
    } }, "Copy link");
    return h("div", { class: "editlink" },
      h("b", {}, "Keep this private link"),
      h("p", { style: "margin:4px 0 8px" }, "It's the only way to send a new version of this pattern later. Anyone who has it can do that, so don't share it, and save it somewhere (it isn't shown again)."),
      h("div", { class: "editrow" }, h("input", { type: "text", readonly: true, value: link, "aria-label": "Your private link", onfocus: e => e.target.select() }), copy));
  }

  /* The star on a card or a pattern's page: a favourite on this device, and a vote where the site
   * takes votes. Shows the vote count next to it when there is one. */
  // A toy's star uses the id "toy-<id>", so it can't clash with a pattern's.
  const toyStar = (t, onChange) => starButton({ meta: { id: "toy-" + t.id, name: t.name } }, onChange, true);
  function starButton(item, onChange, quiet) {
    const id = item.meta.id, b = h("button", { class: "fav", type: "button" });
    const paint = () => {
      const on = favs().has(id), c = votesCache && votesCache.get(id), canVote = !!voteUrls().vote;
      b.setAttribute("aria-pressed", on ? "true" : "false");
      b.title = canVote ? (on ? "Starred: your vote counts. Tap to take it back." : "Star it: saves it to your favourites and votes for it") : "Favourite (saved on this device)";
      b.setAttribute("aria-label", (on ? "Unstar " : "Star ") + item.meta.name);
      put(b, on ? "★" : "☆", c && c.count ? h("span", { class: "favn" }, String(c.count)) : null);
    };
    b.onclick = async () => {
      const on = toggleFav(id); paint(); if (onChange) onChange();
      const wasVoted = voted().has(id);
      if (on === wasVoted || !voteUrls().vote) return;
      try { await sendVote(id, on); paint(); }
      catch (e) { if (!quiet) toast(e.message); log("warn", "Vote failed: " + e.message); }   // quiet: the favourite is kept even if this site's vote service doesn't know the id
    };
    paint(); b._paint = paint;
    return b;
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
  async function downloadZip(name, items) {
    const today = localDay();
    if (items.some(i => !i.text)) toast("Getting " + items.length + (items.length === 1 ? " pattern…" : " patterns…"));
    let files;
    try { files = []; for (let k = 0; k < items.length; k += 8) files.push(...await Promise.all(items.slice(k, k + 8).map(async i => ({ name: i.file, text: await textOf(i) })))); }   // eight at a time
    catch (e) { toast("Couldn't get every pattern: " + e.message); return; }
    files.push({ name: "README.txt", text: "BTL Patterns, downloaded " + today + " (" + items.length + " patterns).\n\nOpen any .btlfx file on " + location.href.split("#")[0] + "#/make\nto preview it, or keep them as a backup.\n" });
    const a = h("a", { href: URL.createObjectURL(makeZip(files)), download: name });
    document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
    log("info", "Downloaded " + name, { patterns: items.length });
  }
  /* One file for the pad: up to 12 patterns as board files in one, to load on the pad's own page later with
   * no internet. Patterns a pad can't run by itself (the ones you play) are left out, and named. */
  async function downloadPadSet(name, items) {
    try {
      const { boardFile, packSet, SET_MAX } = await import("./board/btlc.mjs");
      const files = [], names = [], out = []; let over = 0;
      if (items.some(i => !i.text)) toast("Getting the patterns…");
      for (const i of items) {
        if (files.length >= SET_MAX) { over++; continue; }
        const p = BT.parse(await textOf(i)), f = i.played ? { ok: false } : boardFile(p.body, p.headerLines, p.meta, BT.defaultParams(p.meta), !!i.flashing);
        if (f.ok) { files.push(f.file); names.push(p.meta.name); } else out.push(p.meta.name);
      }
      if (!files.length) { toast("A pad can't play these by itself."); return; }
      const bytes = packSet(files);
      const a = h("a", { href: URL.createObjectURL(new Blob([bytes], { type: "application/octet-stream" })), download: name });
      document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
      toast("Saved a file with " + files.length + (files.length === 1 ? " pattern" : " patterns") + ". On your pad's page, under On this pad, press Load a board file and pick it."
        + (over ? " A pad holds " + SET_MAX + ", so the last " + over + " didn't go in." : "") + (out.length ? " Left out, a pad can't play these by itself: " + out.join(", ") + "." : ""), 12000);
      log("info", "Pad set " + name, { patterns: names, bytes: bytes.length });
    } catch (e) { toast("Couldn't make the file: " + e.message); log("warn", "Pad set: " + e.message); }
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
    setNav("library"); stopAll();
    put(app, h("p", { class: "muted" }, "Loading the library…"));
    let items;
    try { items = await loadLibrary(); }
    catch (e) { put(app, h("div", { class: "banner bad" }, "Couldn't load the library: " + e.message + ". Try reloading.")); log("error", "Library failed", e.message); return; }
    const seen = seenMap(items);
    const fresh = () => items.filter(i => statusOf(seen, i));
    let votes = new Map();
    const tags = [...new Set(items.flatMap(i => i.meta.tags || []))].filter(t => BT.TAGS.includes(t)).sort();
    // Moods are made from tags, so a pattern only needs good tags to land in the right ones.
    const MOODS = { soothing: ["calm", "relax", "night", "warm", "water", "slow"], party: ["fast", "music", "audio", "rainbow", "party", "rave", "beat"] };
    const inMood = (i, m) => (i.meta.tags || []).some(t => MOODS[m].includes(t));
    let filter = "all", q = "", sort = prefs.sort || "newest";
    // Toys aren't in the site's header: they're here in the library, as a tab in the showcase, a chip in the
    // list and this Show drop-down (which is the same choice as the Toys chip).
    const showSel = h("select", { "aria-label": "Show patterns or toys", onchange: e => { filter = e.target.value === "toys" ? "toys" : "all"; pageSize = PAGE; paintChips(); render(); } },
      h("option", { value: "patterns" }, "Patterns"), h("option", { value: "toys" }, "Toys"));
    const showLab = h("label", { hidden: true }, h("span", {}, "Show"), showSel);
    // The pad's light toys play here too: a tab in the showcase and a chip in the list. They load after the
    // patterns, and if they can't load the page simply has no Toys tab or chip.
    let toyList = [];
    const grid = h("div", { class: "grid" });
    const shapeSel = h("select", { "aria-label": "Preview shape", onchange: e => { prefs.shape = e.target.value; savePrefs(); render(); } },
      ["strip", "ring", "shelves", "matrix"].map(s => h("option", { value: s, selected: prefs.shape === s }, { strip: "Straight strip", ring: "Ring", shelves: "3 shelves", matrix: "Matrix" }[s])));
    const diffSel = h("select", { "aria-label": "Diffuser", onchange: e => { prefs.diffuser = e.target.value; savePrefs(); players.forEach(p => p.view.setDiffuser(prefs.diffuser)); } },
      [["bare", "Bare LEDs"], ["frosted", "Frosted cover"], ["channel", "Diffuser channel"]].map(([v, l]) => h("option", { value: v, selected: prefs.diffuser === v }, l)));
    const glowSel = hazeSlider(() => players.forEach(p => { if (p.view.bytes) p.view.draw(p.view.bytes); }));
    const sortSel = h("select", { "aria-label": "Sort", onchange: e => { sort = prefs.sort = e.target.value; savePrefs(); render(); } },
      [["newest", "Newest first"], ["votes", "Most votes"], ["name", "Name A–Z"]].map(([v, l]) => h("option", { value: v, selected: sort === v }, l)));
    const chips = h("div", { class: "chips" });
    const newBox = h("div", {});
    function paintChips() {
      showLab.hidden = !toyList.length; showSel.value = filter === "toys" ? "toys" : "patterns";
      const n = fresh().length, f = favs().size;
      const chip = (key, label) => h("button", { class: "chip" + (key === "new" ? " hot" : ""), type: "button", "aria-pressed": filter === key ? "true" : "false", onclick: () => { filter = key; pageSize = PAGE; paintChips(); render(); } }, label);
      const crowd = [...votes.values()].some(v => v.count > 0);
      put(chips, chip("all", "All " + items.length), n ? chip("new", "What's new " + n) : null, f ? chip("favs", "★ Favourites " + f) : null,
        items.some(i => i.pick) ? chip("picks", "BTL's picks") : null, crowd ? chip("crowd", "▲ Crowd favourites") : null, toyList.length ? chip("toys", "Toys " + toyList.length) : null, chip("mood:soothing", "Soothing"), chip("mood:party", "Party / rave"), tags.map(t => chip("tag:" + t, t)));
      const fr = fresh();
      put(newBox, fr.length ? h("div", { class: "banner", style: "display:flex;flex-wrap:wrap;gap:10px;align-items:center" },
        h("span", { style: "flex:1;min-width:14em" }, h("b", {}, fr.length + (fr.length === 1 ? " pattern is" : " patterns are") + " new or updated since your last visit. "), "They're marked below, and count as seen once you've scrolled past them."),
        h("button", { class: "btn", type: "button", onclick: () => downloadZip("btl-patterns-new-" + localDay() + ".zip", fr) }, "Download the new ones")) : null);
    }
    // Search: describe what you want to see in everyday words. search.js drops filler words, treats words
    // that mean the same as one idea, and puts the closest matches first. Typed text never leaves the page.
    let typing = null;
    const search = h("input", { type: "search", placeholder: "Describe what you want to see", "aria-label": "Search patterns and toys: describe what you want to see",
      oninput: e => { q = e.target.value.toLowerCase(); pageSize = PAGE; clearTimeout(typing); typing = setTimeout(render, 120); } });
    const PAGE = 24;                               // cards built at a time; "Show more" adds another lot
    let pageSize = PAGE, findIndex = null, findToys = -1;
    const found = () => {                          // the search index: patterns, and the toys once they've loaded
      if (!window.BTLSearch) return null;
      if (!findIndex || findToys !== toyList.length) {
        findToys = toyList.length;
        findIndex = BTLSearch.build([...items.map(i => ({ item: i, name: i.meta.name, looks: i.meta.looks, description: i.meta.description, tags: (i.meta.tags || []).concat(i.meta.audio ? ["music"] : [], i.played ? ["game", "play"] : []), seen: i.seen, colours: i.colours, author: i.meta.author })),
          ...toyList.map(t => ({ toy: t, name: t.name, looks: t.looks, description: t.how, tags: ["toy", "game", TOY_KIND[t.kind] || ""] }))]);
      }
      return findIndex;
    };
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
    function paintThese(shown) {
      lastShown = shown;
      const n = shown.length, flashing = shown.filter(i => i.flashing).length;
      if (!n) { put(theseBox); return; }
      const listFor = () => shown.filter(i => withFlash.checked || !i.flashing);
      const playBtn = h("button", { class: "btn main", type: "button", onclick: async () => {
        const list = listFor();
        if (!list.length) { toast("Every one of these flashes. Tick \"Include flashing ones\" to play them."); return; }
        const secs = +secsSel.value;
        openOnPad("patterns/l/" + secs + "/" + list.map(i => i.meta.id).join(",") + (withFlash.checked ? "&ok" : ""));
      } }, "Play these on my lights");
      put(theseBox,
        h("p", { class: "muted", style: "margin:0;flex:1 1 18em" }, h("b", {}, "Even better in your room. "),
          "Play the ", n, n === 1 ? " pattern" : " patterns", " shown here on your lights as a playlist, or download them to try in your own setup."),
        h("div", { class: "actions" }, playBtn, secsSel,
          h("button", { class: "btn", type: "button", onclick: () => downloadZip("btl-patterns-" + setName() + "-" + localDay() + ".zip", shown) }, "Download these (" + n + ")"),
          h("button", { class: "btn", type: "button", title: "For a BTL Macropad: one file to load on your pad's page, even with no internet", onclick: () => {
            const list = listFor();
            if (!list.length) { toast("Every one of these flashes. Tick \"Include flashing ones\" to put them in."); return; }
            downloadPadSet("btl-pad-" + setName() + "-" + localDay() + ".btlp", list);
          } }, "One file for my pad")),
        flashing ? h("label", { class: "chk" }, withFlash, h("span", {}, "Include the " + flashing + " flashing " + (flashing === 1 ? "one" : "ones"))) : null);
    }
    // The showcase at the top: one wide strip that cycles through a few patterns by itself, with a
    // second tab for the ones that move to music. It's the first thing a visitor sees moving.
    const hero = (() => {
      const calm = items.filter(i => !i.flashing);
      const when = i => i.updated || i.added || "";
      const byNew = (a, b) => when(b).localeCompare(when(a));
      const picks = calm.filter(i => i.pick).sort((a, b) => a.pick - b.pick);
      const lists = {
        featured: (picks.length >= 3 ? picks : picks.concat(calm.filter(i => !i.pick && !i.meta.audio).sort(byNew))).slice(0, 10),
        music: calm.filter(i => i.meta.audio).sort(byNew),
        toys: [],                                    // filled in when the toys have loaded (see below)
      };
      if (!lists.featured.length) return null;
      let tab = "featured", k = 0, pl = null, timer = null, visible = true, turnNo = 0;
      const canvas = h("canvas", { role: "img", "aria-label": "Live pattern preview" });
      const nameLink = h("a", { class: "heroname" });
      const desc = h("p", { class: "muted herodesc" });
      const count = h("span", { class: "muted herocount" });
      const sound = h("select", { "aria-label": "Sound", "data-sound": "1", onchange: async e => { e.target.value = await setAudioMode(e.target.value); } },
        h("option", { value: "demo" }, "Pretend beat"), h("option", { value: "mic" }, "Microphone"), PC_AUDIO ? h("option", { value: "pc" }, "Computer audio") : null);
      const soundRow = h("label", { class: "herosound" }, h("span", {}, "Sound"), sound);
      const tabBtn = (key, label) => h("button", { class: "herotab", type: "button", role: "tab", "aria-selected": key === tab ? "true" : "false", onclick: () => { tab = key; k = 0; paint(); } }, label);
      const tabs = h("div", { class: "herotabs", role: "tablist" });
      const show = () => {
        const list = lists[tab], item = list[k % list.length];
        clearTimeout(timer);
        if (pl) { pl.stop(); pl = null; }
        const turn = ++turnNo;
        if (tab === "toys") {                        // a toy: the pad's own code, playing itself with pretend hands
          soundRow.hidden = item.kind !== "music";
          nameLink.textContent = item.name; nameLink.href = "#/t/" + item.id;
          desc.textContent = item.how || "";
          count.textContent = (k % list.length + 1) + " of " + list.length;
          if (prevBtn) prevBtn.disabled = nextBtn.disabled = list.length < 2;
          if (!visible) return;
          BTLToys.create(item.mode, 120).then(toy => { if (turn !== turnNo || !visible || !box.isConnected) return; pl = new ToyPlayer(canvas, toy, true); pl.hero = true; })
            .catch(e => log("warn", "Showcase couldn't play the toy " + item.id + ": " + e.message));
          if (list.length > 1) timer = setTimeout(() => { if (!box.isConnected) { if (pl) { pl.stop(); pl = null; } return; } k++; show(); }, 12000);
          return;
        }
        nameLink.textContent = item.meta.name; nameLink.href = "#/p/" + item.meta.id;
        desc.textContent = item.meta.description || "";
        count.textContent = (k % list.length + 1) + " of " + list.length;
        if (prevBtn) prevBtn.disabled = nextBtn.disabled = list.length < 2;
        if (!visible) return;
        textOf(item).then(text => {
          if (turn !== turnNo || !visible || !box.isConnected) return;
          pl = new Player(canvas, item.meta.id, 60); pl.hero = true;
          return pl.load(text, { shape: "strip", N: 120, params: {}, seed: 7, warmup: 20 });
        }).catch(e => log("warn", "Showcase couldn't play " + item.meta.id + ": " + e.message));
        if (list.length > 1) timer = setTimeout(() => { if (!box.isConnected) { if (pl) { pl.stop(); pl = null; } return; } k++; show(); }, 10000);
      };
      const paint = () => {
        put(tabs, tabBtn("featured", picks.length ? "BTL's picks" : "Featured"), lists.music.length ? tabBtn("music", "♫ Moves to music") : null, lists.toys.length ? tabBtn("toys", "Toys") : null);
        soundRow.hidden = tab !== "music";            // (on the Toys tab, show() brings it back for the music toys)
        if (tab !== "featured") sound.value = audioSrc.mode === "mic" || audioSrc.mode === "pc" ? audioSrc.mode : "demo";
        show();
      };
      const step = d => { const n = lists[tab].length; k = (k + d + n) % n; show(); };
      const prevBtn = h("button", { class: "btn", type: "button", "aria-label": "Previous pattern", onclick: () => step(-1) }, "‹");
      const nextBtn = h("button", { class: "btn", type: "button", "aria-label": "Next pattern", onclick: () => step(1) }, "›");
      const box = h("section", { class: "hero", "aria-label": "Pattern showcase" },
        h("div", { class: "herotop" }, tabs, soundRow),
        canvas,
        h("div", { class: "herobar" },
          prevBtn, h("div", { class: "heroinfo" }, h("div", {}, nameLink, " ", count), desc), nextBtn));
      // Only runs while it's on screen, and stops for good once you leave the library.
      new IntersectionObserver(es => es.forEach(en => {
        if (!box.isConnected) { clearTimeout(timer); return; }
        visible = en.isIntersecting;
        if (!visible) { clearTimeout(timer); if (pl) { pl.stop(); pl = null; } }
        else if (!pl) show();
      })).observe(box);
      paint();
      box.setToys = list => { lists.toys = list; put(tabs, tabBtn("featured", picks.length ? "BTL's picks" : "Featured"), lists.music.length ? tabBtn("music", "♫ Moves to music") : null, list.length ? tabBtn("toys", "Toys") : null); };
      return box;
    })();
    put(app,
      h("div", { class: "intro" },
        h("div", {}, h("h1", {}, "Light pattern simulator"),
          h("p", { class: "muted" }, "Every pattern here plays live on a virtual strip and is checked for strobing before it's added. Tap one to try its settings. Power use is shown as a rough guide; patterns run on any power supply."),
          h("p", { class: "muted mobile-setup" }, "New lights? ", h("a", { href: SETUP_PAGE, target: "_blank", rel: "noopener" }, "Set up a new light"), " with BTL's build of WLED.")),
        h("div", { class: "actions cta", style: "justify-content:flex-end" },
          h("a", { class: "btn", href: SETUP_PAGE, target: "_blank", rel: "noopener", title: "Put BTL's build of WLED on a new ESP32 board over USB, then join it to your Wi-Fi" }, "Set up a new light"),
          h("button", { class: "btn", type: "button", onclick: () => downloadZip("btl-patterns-" + localDay() + ".zip", items) }, "Download all (" + items.length + ")"),
          h("a", { class: "btn main", href: "#/make" }, "Make or check a pattern"))),
      hero,
      newBox,
      h("div", { class: "bar" }, showLab, h("label", {}, h("span", {}, "Shape"), shapeSel), h("label", {}, h("span", {}, "Cover"), diffSel), h("label", { class: "hazelab" }, h("span", {}, "Preview reflections/haze"), glowSel), h("label", {}, h("span", {}, "Sort"), sortSel), search, chips),
      theseBox,
      grid,
      h("p", { class: "muted mobile-dl", style: "margin-top:18px" }, h("button", { class: "link", type: "button", onclick: () => downloadZip("btl-patterns-" + localDay() + ".zip", items) }, "Download all " + items.length + " patterns"), " as one .zip file."));
    paintChips();
    loadVotes().then(v => { votes = v; if (v.size) { paintChips(); render(); } });
    if (window.BTLToys) BTLToys.list().then(all => {
      if (!grid.isConnected) return;
      // every toy, the LED finder included. The two music toys dance to a made-up beat, or to the microphone
      // or computer audio when Sound is set to one of those.
      toyList = all.slice();
      if (hero && hero.setToys) hero.setToys(toyList.filter(t => !t.extra));
      paintChips();
    }).catch(e => log("warn", "The toys couldn't load for the library: " + e.message));
    function render() {
      stopAll(true);
      if (cardObserver) cardObserver.disconnect();
      put(grid);
      if (filter === "toys") {                       // the pad's toys, with the same search box
        put(theseBox);
        cardObserver = new IntersectionObserver(entries => entries.forEach(en => { const c = en.target._card; if (en.isIntersecting) c.start(); else c.stop(); }), { rootMargin: "100px" });
        const hits = q.trim() && found() ? BTLSearch.search(found(), q).filter(r => r.entry.toy).map(r => r.entry.toy) : null;
        let shownToys = hits || toyList;
        if (!hits && sort === "votes") shownToys = shownToys.slice().sort((a, b) => ((votes.get("toy-" + b.id) || {}).count || 0) - ((votes.get("toy-" + a.id) || {}).count || 0));
        else if (!hits && sort === "name") shownToys = shownToys.slice().sort((a, b) => a.name.localeCompare(b.name));
        grid.append(h("p", { class: "muted", style: "grid-column:1/-1;margin:0" }, "Games and moving lights from the BTL Macropad. Here they play themselves; open one to play it with the dials, or send it to your lights. ", h("a", { href: "#/toys" }, "About the toys"), "."));
        if (!shownToys.length) grid.append(h("p", { class: "muted" }, "Nothing matches."));
        for (const t of shownToys) { const card = toyCard(t, true, paintChips); grid.append(card); cardObserver.observe(card); }
        return;
      }
      const fv = favs();
      const dateOf = i => i.updated || i.added || "";
      let shown = items.filter(i => (filter === "all" || (filter === "new" && statusOf(seen, i)) || (filter === "favs" && fv.has(i.meta.id)) || (filter.startsWith("tag:") && (i.meta.tags || []).includes(filter.slice(4))) ||
          (filter.startsWith("mood:") && inMood(i, filter.slice(5))) || (filter === "crowd" && ((votes.get(i.meta.id) || {}).count || 0) > 0) || (filter === "picks" && i.pick)));
      // words typed: keep what fits, closest first (and the toys that fit, after the patterns)
      let rank = null, toyHits = [], toysFirst = false;
      if (q.trim() && found()) {
        const res = BTLSearch.search(found(), q);
        rank = new Map(); res.forEach((r, k) => { if (r.entry.item) rank.set(r.entry.item, k); });
        if (filter === "all") toyHits = res.filter(r => r.entry.toy).map(r => r.entry.toy);
        toysFirst = !!(res[0] && res[0].entry.toy);                              // the closest match of all is a toy
        shown = shown.filter(i => rank.has(i));
      } else if (filter === "favs" && !q.trim()) toyHits = toyList.filter(t => fv.has("toy-" + t.id));   // starred toys sit with starred patterns
      else if (q.trim()) shown = shown.filter(i => q.split(/\s+/).filter(Boolean).every(word => (i.meta.name + " " + (i.meta.description || "") + " " + (i.meta.tags || []).join(" ") + " " + (i.meta.author || "")).toLowerCase().includes(word)));
      shown = shown.slice().sort(sort === "name" ? (a, b) => a.meta.name.localeCompare(b.meta.name)
        : sort === "votes" ? (a, b) => ((votes.get(b.meta.id) || {}).count || 0) - ((votes.get(a.meta.id) || {}).count || 0) || dateOf(b).localeCompare(dateOf(a))
        : (a, b) => dateOf(b).localeCompare(dateOf(a)));
      if (filter === "picks") shown = shown.sort((a, b) => a.pick - b.pick);
      if (rank) shown = shown.sort((a, b) => rank.get(a) - rank.get(b));          // a search puts the closest first, whatever Sort says
      if (filter === "crowd") shown = shown.sort((a, b) => ((votes.get(b.meta.id) || {}).count || 0) - ((votes.get(a.meta.id) || {}).count || 0)).slice(0, 20);
      const gate = filter === "all" && !q && shown.length > GATE_SHOW && gateDue();
      let gated = null;
      if (gate) {
        const few = variedFew(shown, GATE_SHOW);
        shown = few.concat(shown.filter(i => !few.includes(i)));
        gated = makeGate(few);
        put(theseBox);
      } else if (filter === "all" && !q) { lastShown = shown; put(theseBox); }   // the main list: the pause above replaces the playlist row
      else paintThese(shown);
      if (!shown.length && !toyHits.length) grid.append(h("p", { class: "muted" }, filter === "favs" && !q ? "No favourites yet: tap ☆ on a pattern or a toy." :
        q.trim() ? "Nothing here fits that yet. Try fewer or plainer words (\"blue\", \"slow\", \"sparkles\"), or make it yourself: " : "Nothing matches.", q.trim() ? h("a", { href: "#/make" }, "Make or check a pattern") : null));
      // a page at a time: thousands of patterns can't all be built as cards at once
      const all = shown.length;
      if (!gate) shown = shown.slice(0, pageSize); else shown = shown.slice(0, GATE_SHOW + 12);
      cardObserver = new IntersectionObserver(entries => entries.forEach(en => {
        const c = en.target._card;
        if (en.isIntersecting) { c.start(); c.seenTimer = c.seenTimer || setTimeout(() => c.seen(), 1200); }
        else { c.stop(); clearTimeout(c.seenTimer); c.seenTimer = null; }
      }), { rootMargin: "100px" });
      for (const item of shown) {
        const st = statusOf(seen, item);
        const canvas = h("canvas", { "aria-label": "Preview of " + item.meta.name, role: "img" });
        const pickBadge = () => item.pick ? h("span", { class: "badge pick", title: "Hand-picked by BTL" }, "BTL's pick") : null;
        const played = !!item.played;
        const playBadge = () => played ? h("span", { class: "badge ok", title: "It reads the dials: you play it" }, "You play it") : null;
        const badges = h("div", { class: "badges" }, pickBadge(), playBadge(), item.reviewed ? h("span", { class: "badge ok" }, "Reviewed") : null, badgesFor(null));
        const favBtn = starButton(item, () => { paintChips(); if (gated) gated.refresh(); });
        const card = h("div", { class: "card" + (prefs.shape === "strip" ? "" : " tall") },
          h("a", { class: "cardlink", href: "#/p/" + item.meta.id }, canvas,
            h("div", { class: "body" },
              h("div", { class: "name" }, h("span", {}, item.meta.name),
                st ? h("span", { class: "badge new" }, st === "new" ? "New" : "Updated") : item.meta.audio ? h("span", { class: "badge", title: "Reacts to music" }, "♫") : null),
              h("div", { class: "desc" }, item.meta.description || ""),
              h("div", { class: "muted", style: "font-size:13px" }, (item.meta.author ? "by " + item.meta.author + " · " : "") + "v" + item.meta.version + (dateOf(item) ? " · " + (item.updated ? "updated " : "added ") + fmtDate(dateOf(item)) : "")),
              badges)),
          h("div", { class: "cardbar" }, favBtn));
        let pl = null;
        // Flashing patterns never animate by themselves: the card shows a note, and the pattern's own
        // page asks before playing it.
        const flashNote = () => { if (!card.querySelector(".flashnote")) { canvas.hidden = true; canvas.after(h("div", { class: "flashnote" }, "⚠ Contains flashing. Open it to play.")); } };
        if (item.flashing) flashNote();
        card._card = {
          start() {
            if (pl || item.flashing) { if (item.flashing) queueCheck(item, r => put(badges, pickBadge(), playBadge(), item.reviewed ? h("span", { class: "badge ok" }, "Reviewed") : null, ...badgesFor(r))); return; }
            const mine = pl = new Player(canvas, item.meta.id, 30);
            textOf(item).then(text => { if (pl === mine) return mine.load(text, { shape: prefs.shape, N: CARD_LEDS[prefs.shape], params: {}, seed: 7, warmup: 20 }); })
              .catch(e => { put(badges, h("span", { class: "badge bad" }, "Error: " + e.message)); });
            queueCheck(item, r => {
              put(badges, pickBadge(), playBadge(), item.reviewed ? h("span", { class: "badge ok" }, "Reviewed") : null, ...badgesFor(r));
              if (r.flashing) { item.flashing = true; if (pl) { pl.stop(); pl = null; } flashNote(); }
            });
          },
          stop() { if (pl) { pl.stop(); pl = null; } },
          seen() { if (st) markSeen(item); },   // seen once it's been on screen a moment (its badge stays until the next visit)
        };
        if (gated && shown.indexOf(item) >= GATE_SHOW) gated.add(card);
        else { grid.append(card); cardObserver.observe(card); }
      }
      if (gated) grid.append(gated.box);
      const firstCard = grid.querySelector(".card");
      for (const t of toyHits.slice(0, filter === "favs" ? 40 : 12)) { const card = toyCard(t, true, () => { paintChips(); if (filter === "favs") render(); }); if (toysFirst && firstCard) firstCard.before(card); else grid.append(card); cardObserver.observe(card); }
      if (!gate && all > shown.length) grid.append(h("div", { style: "grid-column:1/-1;text-align:center;padding:8px 0" },
        h("button", { class: "btn", type: "button", onclick: () => { pageSize += PAGE; render(); } }, "Show more (" + (all - shown.length) + " more)")));
    }
    // The pause after the first few: the rest sit blurred (not playing, hidden from screen readers)
    // under a note from BTL, until Keep browsing.
    function makeGate(few) {
      const cards = [];
      const inner = h("div", { class: "grid gated", "aria-hidden": "true", inert: "" });
      const title = h("h2", { id: "gateTitle" }, "Try them in person");
      // What to play on real lights: your own ★ favourites if you have some, otherwise the crowd's
      // favourites (most votes), otherwise everything. Flashing ones are left out.
      const favSet = () => {
        const calm = items.filter(i => !i.flashing), fv = favs();
        const mine = calm.filter(i => fv.has(i.meta.id));
        if (mine.length) return { list: mine, what: "my favourites" };
        const crowd = calm.filter(i => ((votes.get(i.meta.id) || {}).count || 0) > 0).sort((a, b) => votes.get(b.meta.id).count - votes.get(a.meta.id).count).slice(0, 20);
        if (crowd.length) return { list: crowd, what: "crowd favourites" };
        return { list: calm, what: "all of them" };
      };
      const playBtn = h("button", { class: "btn main", type: "button", onclick: () => { const f = favSet(); openOnPad("patterns/l/" + (+secsSel.value) + "/" + f.list.map(i => i.meta.id).join(",")); } });
      const dlBtn = h("button", { class: "btn", type: "button", onclick: () => { const f = favSet(); downloadZip("btl-patterns-" + f.what.replace(/ /g, "-") + "-" + localDay() + ".zip", f.list); } });
      const paintBtns = () => {
        const f = favSet();
        playBtn.textContent = "Play " + f.what + " on my lights (" + f.list.length + ")";
        dlBtn.textContent = "Download " + f.what + " (" + f.list.length + ")";
      };
      paintBtns();
      const panel = h("div", { class: "gatepanel", role: "region", "aria-labelledby": "gateTitle" },
        title,
        h("p", {}, "Please consider discovering lights in person instead of on a screen. It's far more enjoyable, in my opinion. — BTL"),
        h("div", { class: "actions" }, playBtn, secsSel, dlBtn),
        h("p", { class: "muted", style: "font-size:13px;margin:0 0 10px" }, "Star the ones you like (☆) and they're what plays."),
        h("button", { class: "link", type: "button", onclick: release }, "Keep browsing"));
      const box = h("div", { class: "gatewrap" }, inner, panel);
      function release() {
        store.set("inPerson", Date.now());
        log("info", "Keep browsing: pause hidden on this browser");
        inner.removeAttribute("inert"); inner.removeAttribute("aria-hidden"); inner.classList.add("open");
        panel.remove();
        cards.forEach(c => cardObserver.observe(c));
        const first = cards[0] && cards[0].querySelector("a");
        if (first) first.focus({ preventScroll: true });
      }
      return { box, refresh: paintBtns, add(card) { cards.push(card); inner.append(card); } };
    }
    render();
  }

  // ------------------------------------------------------------------ one pattern, big
  /* Shared by the library detail page, shared links and the editor.
   * opts: {text, meta, reviewed, origin: "library"|"link"|"editor", allowFlashing} */
  function patternView(opts) {
    const meta = opts.meta;
    let params = BT.defaultParams(meta);
    const setP = (p) => { player.setParams(p); };
    const canvas = h("canvas", { role: "img", "aria-label": "Live preview of " + meta.name });
    const stage = h("div", { class: "stage" + (prefs.shape === "strip" ? " strip" : "") }, canvas);
    const sAmps = h("b", {}, "–"), sPeak = h("b", {}, "–"), sFlash = h("b", {}, "–"), sMs = h("b", {}, "–");
    const errBox = h("div", {});
    const player = new Player(canvas, meta.id, 60);
    let peak = 0, msAvg = -1, shownAt = 0;
    player.onFrame = (m, ms) => {
      peak = Math.max(peak * 0.995, m.amps);
      // the numbers are smoothed and refreshed four times a second, so they can be read (browsers time in
      // steps of 0.1 ms, so a single frame's time jumps between 0.0 and 0.1)
      msAvg = msAvg < 0 ? ms : msAvg * 0.95 + ms * 0.05; ms = msAvg;
      const nowT = performance.now(); if (nowT - shownAt < 250) return; shownAt = nowT;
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
      h("label", { class: "muted", style: "display:flex;gap:6px;align-items:center;font-size:14px" }, "Preview reflections/haze", hazeSlider()),
      meta.audio ? h("label", { class: "muted", style: "display:flex;gap:6px;align-items:center;font-size:14px" }, "Sound",
        h("select", { "data-sound": "1", onchange: async e => { e.target.value = await setAudioMode(e.target.value); } },
          [["demo", "Demo beat"], ["mic", "Microphone"], PC_AUDIO ? ["pc", "Computer audio"] : null, ["off", "Off"]].filter(Boolean).map(([v, l]) => h("option", { value: v, selected: audioSrc.mode === v }, l)))) : null);
    const stats = h("div", { class: "stats" },
      h("div", { class: "stat" }, sAmps, h("span", {}, "power now")),
      h("div", { class: "stat" }, sPeak, h("span", {}, "recent peak")),
      h("div", { class: "stat" }, sFlash, h("span", {}, "flashes")),
      h("div", { class: "stat" }, sMs, h("span", {}, "per frame")));
    // Plain-words note on what the page can and can't hear, next to the Sound picker
    const soundNote = meta.audio ? h("p", { class: "soundnote" },
      "About the sound: \"Demo beat\" is a pretend beat so you can see it move. \"Microphone\" hears whatever's playing in your room. ",
      PC_AUDIO ? "\"Computer audio\" follows what this computer is playing: the browser asks what to share, so pick a tab or the whole screen and switch on \"Also share audio\". " : "",
      "This page only listens after you say yes, and only while it's open. ",
      "If you want your lights to follow everything your computer plays, even in the background, use the ", musicApp(), ".") : null;
    // A played pattern (it reads the dials) gets dials to turn under the preview.
    const dials = BT.dialUse(opts.text);
    const usesTap = dials.dial2 && /\bdial2\s*\.\s*tap\b/.test(opts.text);
    const dialBar = dials.any ? h("div", { class: "playbar" },
      h("div", { class: "toybar" }, dials.dial ? knob("Dial", n => player.turn(n)) : null, dials.dial2 ? knob("Second dial", n => player.turn2(n)) : null,
        usesTap ? h("button", { class: "btn", type: "button", onclick: () => player.tap2() }, "Press the second dial") : null),
      h("p", { class: "soundnote" }, "This one is played. Drag a dial round, scroll on it, or use the arrow keys. Until you touch one, pretend hands play it so you can see it move.")) : null;
    stage.append(...[bar, dialBar, soundNote, stats].filter(Boolean));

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
    const resetBtn = (meta.params || []).length ? h("button", { class: "link", type: "button", onclick: () => { params = BT.defaultParams(meta); reload(); paramBox.querySelectorAll("input,select").forEach(inp => { const k = inp.id.slice(2); if (inp.type === "checkbox") inp.checked = !!params[k]; else if (inp.tagName === "SELECT") inp.value = params[k]; else { inp.value = params[k]; inp.dispatchEvent(new Event("input")); } }); } }, "Reset to defaults") : null;

    // safety report (full check: 300 LEDs, 20 seconds)
    const report = h("div", { class: "report" }, h("div", { class: "head" }, h("span", { class: "dot wait" }), "Checking…"));
    const fullCheck = Host.checkText(opts.text, { N: 300, seconds: 20 }).then(r => {
      log(r.ok ? "info" : "warn", "Full check " + meta.id + ": " + (r.ok ? "passed" : "failed"), { errors: r.errors, warnings: r.warnings, stats: r.stats });
      const st = r.stats;
      put(report, 
        h("div", { class: "head" }, h("span", { class: "dot " + (r.ok ? (r.flashing ? "bad" : r.warnings.length || (r.cautions || []).length ? "warn" : "ok") : "bad") }),
          !r.ok ? "Didn't pass the checks" : r.flashing ? "Contains flashing" : (r.cautions || []).length ? "Passed, with a note" : "Passed the checks"),
        st ? h("ul", {},
          h("li", {}, r.flashing ? "Flashing: " : "No strobing: ", "at most " + st.flashPerSec.toFixed(1) + " flashes a second (guideline: 3 or fewer)"),
        ) : null,
        r.errors.length ? h("ul", { class: "errors" }, r.errors.map(e => h("li", {}, e))) : null,
        (r.cautions || []).length ? h("ul", { class: "cautions" }, r.cautions.map(w => h("li", {}, w))) : null,
        r.warnings.length ? h("ul", {}, r.warnings.map(w => h("li", { style: "color:var(--warn)" }, w))) : null,
        // what the pattern needs: for planning, nothing to do with whether it's safe to watch
        st ? h("div", { class: "needs" }, h("b", {}, "What it needs"), h("ul", {},
          h("li", {}, "Power at full brightness on 300 LEDs: about " + fmtA(st.ampsAvg) + " average, " + fmtA(st.ampsPeak) + " peak (" + Math.round(st.ampsAvg * 5) + " W average at 5 V)"),
          h("li", {}, "Speed: " + st.msAvg.toFixed(2) + " ms a frame (" + (st.msAvg < 2 ? "light" : st.msAvg < 8 ? "fine" : "heavy") + ")")),
          h("p", { class: "muted", style: "font-size:13px;margin:4px 0 0" }, "The power figure is an estimate for sizing a supply. It assumes a 5 V WS2812-type strip at 60 mA per LED full white. WLED's brightness limiter keeps the real draw under what you set.")) : null);
      return r;
    }).catch(e => { put(report, h("div", { class: "head" }, h("span", { class: "dot bad" }), "Check failed: " + e.message)); return { ok: false, errors: [e.message] }; });

    // actions
    const shareBtn = h("button", { class: "btn", type: "button", onclick: async () => {
      try {
        const code = await BT.encodeShare(opts.text);
        const url = location.href.split("#")[0] + "#/s/" + code;
        await copyText(url);
        toast("Link copied. Anyone who opens it sees the pattern and its checks.");
        log("info", "Share link made", { chars: url.length });
      } catch (e) { toast("Couldn't make a link: " + e.message); }
    } }, "Copy share link");
    const dlBtn = h("button", { class: "btn", type: "button", onclick: () => download(meta.id + ".btlfx", opts.text) }, "Download file");
    // Send to BTL: a small form (name, optional author, permission), then either a pre-filled GitHub
    // issue (needs a free account) or, when the hosting site has a Submit service (site.json
    // "submit": {"url": "/..."}), straight to it. Only offered for patterns not in the library.
    const sendBox = h("div", { class: "sendbox", hidden: true });
    const submit = opts.origin !== "library" ? h("button", { class: "btn", type: "button", onclick: () => { sendBox.hidden = !sendBox.hidden; if (!sendBox.hidden) fillSend(); } }, editing && opts.origin === "editor" ? "Send the new version to BTL" : "Send to BTL for the library") : null;
    function fillSend() {
      const nameIn = h("input", { type: "text", maxlength: 48, value: meta.name || "", required: true });
      const authorIn = h("input", { type: "text", maxlength: 40, value: meta.author === "me" ? "" : meta.author || "", placeholder: "Leave blank to stay anonymous" });
      const descIn = h("textarea", { rows: 3, maxlength: 300, placeholder: "One or two sentences: its colours, mood, speed, and the shape it looks best on." }, [TEMPLATE, TOY_TEMPLATE].some(t => meta.description && t.includes(meta.description)) ? "" : meta.description || "");   // (not the example's own "me" and description)
      const picked = new Set((meta.tags || []).filter(t => BT.TAGS.includes(t)).slice(0, BT.MAX_TAGS));
      const tagBox = h("div", { class: "tagpick" });
      const paintTags = () => put(tagBox, BT.TAGS.map(t => h("button", { type: "button", class: "chip", "aria-pressed": picked.has(t) ? "true" : "false", onclick: () => {
        if (picked.has(t)) picked.delete(t); else if (picked.size < BT.MAX_TAGS) picked.add(t); else { toast("Up to " + BT.MAX_TAGS + " tags."); return; }
        paintTags(); } }, t)));
      paintTags();
      const okIn = h("input", { type: "checkbox" });
      const msgBox = h("div", { class: "muted", style: "font-size:14px" });
      const prepared = async () => {
        const name = nameIn.value.trim(), author = authorIn.value.trim(), description = descIn.value.trim().replace(/\s+/g, " ");
        if (!name) throw new Error("Give it a name (BTL may tweak it).");
        if (description.length < 15) throw new Error("Add a short description: a sentence or two about its colours, mood, speed and best shape.");
        if (!picked.size) throw new Error("Pick at least one tag, so people can find it.");
        if (BT.badWords(name) || BT.badWords(author) || BT.badWords(description)) throw new Error("The name, author or description uses a word that isn't allowed. Please pick a different one.");
        if (!okIn.checked) throw new Error("Tick the box to confirm you can share it.");
        const r = await fullCheck;
        if (!r.ok) throw new Error("Fix what the check found first (see Checks).");
        const ed = editing && opts.origin === "editor" ? editing : null;
        const text = BT.setMeta(opts.text, { name, author: author || null, id: ed ? ed.id : BT.slugify(name), description, tags: [...picked] });
        const p = BT.parse(text);
        if (p.errors.length) throw new Error(p.errors.join(" "));
        if (ed && ed.version && !newerVersion(p.meta.version, ed.version)) throw new Error("Please raise the version number above " + ed.version + " (in the header at the top of the code), then press Check and preview again.");
        return { text, meta: p.meta, r };
      };
      const viaGitHub = h("button", { class: "btn", type: "button", title: "Opens GitHub with everything filled in (free account needed)", onclick: async () => {
        try {
          const { text, meta: m, r } = await prepared();
          const code = await BT.encodeShare(text);
          const link = location.href.split("#")[0] + "#/s/" + code;
          const st = r.stats || {};
          const body = "Pattern: " + m.name + " (" + m.id + " v" + m.version + ")\nAuthor: " + (m.author || "(none)") + "\n\n" +
            (m.description || "") + "\n\nCheck on this page (engine " + BT.VERSION + "): passed" + (r.flashing ? ", contains flashing" : "") + (dials.any ? ". Played with the dials (a toy)" : "") + ". Flashes " + (st.flashPerSec || 0).toFixed(1) +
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
          const ed = editing && opts.origin === "editor" ? editing : null;
          const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(ed ? { pattern: text, edit: ed.token } : { pattern: text }) });
          const j = await res.json().catch(() => ({}));
          if (!res.ok || !j.ok) throw new Error(j.error || (res.status === 403 ? "That private link doesn't match this pattern. Use the link you got when you first sent it." : "The server said no (" + res.status + ")."));
          log("info", "Submitted through the site", { id: m.id });
          const link = typeof j.editLink === "string" && /^https:\/\/[^\s"<>]+$/.test(j.editLink) ? j.editLink : null;
          put(msgBox, h("p", { style: "margin:0" }, h("b", {}, ed ? "New version sent, thank you! " : "Sent, thank you! "), "BTL will review it."), link ? editLinkBox(link) : null);
        } catch (e) { btn.disabled = false; put(msgBox, h("span", { style: "color:var(--bad)" }, e.message)); }
      } }, "Send") : null;
      put(sendBox,
        h("label", {}, "Name ", h("span", { class: "muted" }, "(BTL may tweak it)")), nameIn,
        h("label", {}, "Your name or nickname ", h("span", { class: "muted" }, "(optional)")), authorIn,
        h("label", {}, "Description"), descIn,
        h("label", {}, "Tags ", h("span", { class: "muted" }, "(up to " + BT.MAX_TAGS + ")")), tagBox,
        h("label", { class: "chk" }, okIn, h("span", {}, "I made this, or have permission to share it, under the ", h("a", { href: "https://github.com/BTLtech1/BTL-Patterns/blob/main/LICENSE", target: "_blank", rel: "noopener" }, "MIT licence"), ".")),
        h("div", { class: "actions" }, viaSite, editing && opts.origin === "editor" ? null : viaGitHub),
        editing && opts.origin === "editor" && !url ? h("p", { style: "color:var(--bad);margin:4px 0 0" }, "Sending a new version needs this website's Send service, which isn't available here.") : null,
        h("p", { class: "muted", style: "font-size:13px;margin:4px 0 0" }, url ? "Send needs no account. " : "", "Or add the file to the library yourself with a pull request on ",
          h("a", { href: "https://github.com/BTLtech1/BTL-Patterns/blob/main/CONTRIBUTING.md", target: "_blank", rel: "noopener" }, "GitHub"), "."),
        msgBox);
    }
    // Play on my lights: opens the pad's page at this pattern (flashing ones ask here first)
    let lightsArmed = false;
    const lightsBtn = h("button", { class: "btn main", type: "button", title: "Opens your BTL Macropad's page, which plays it on your WLED lights", onclick: async () => {
      const r = await fullCheck;
      if (!r.ok) { toast("This pattern didn't pass its checks, so it can't go on your lights."); return; }
      if (r.flashing && !lightsArmed) { lightsArmed = true; lightsBtn.textContent = "Contains flashing: tap again to play it on your lights"; return; }
      lightsArmed = false; lightsBtn.textContent = "Play on my lights";
      const route = await routeNow();
      openOnPad("patterns" + route + (r.flashing ? "&ok" : ""));
    } }, "Play on my lights");
    // Keep it on the pad: the pattern is turned into board code (site/board/btlc.mjs) and stored on the
    // BTL Macropad, which then plays it by itself (no page open). Patterns that break the board rules
    // (docs/BOARDS.md) say which line, and can still play through the page.
    // Where the pad or light fetches this pattern from. With the settings as they came, the library copy
    // ("/p/<id>"). Changed on this page: the pattern itself, with these settings written in as its defaults (the
    // same kind of link as Copy share link), because the pad and the light build what they fetch, not this page.
    const withSettings = () => {
      const m = /^\/\*\s*btlfx\s*([\s\S]*?)\*\//.exec(opts.text);
      const head = JSON.parse(m[1]);
      for (const q of head.params || []) if (q.id in params) q.default = params[q.id];
      return "/* btlfx " + JSON.stringify(head) + " */" + opts.text.slice(m[0].length);
    };
    const routeNow = async () => {
      const def = BT.defaultParams(meta);
      const changed = (meta.params || []).some(q => q.id in params && params[q.id] !== def[q.id]);
      if (opts.origin === "library" && !changed) return "/p/" + meta.id;
      return "/s/" + await BT.encodeShare(changed ? withSettings() : opts.text);
    };
    const boardBuild = async () => {
      const r = await fullCheck;
      if (!r.ok) throw new Error("This pattern didn't pass its checks, so it can't go on a board.");
      const { boardFile } = await import("./board/btlc.mjs");
      const p = BT.parse(opts.text);
      const f = boardFile(p.body, p.headerLines, meta, { ...BT.defaultParams(meta), ...params }, r.flashing);   // the settings as set on this page
      if (!f.ok) throw new Error("This pattern can't run on a board yet. Line " + f.errors[0].line + ": " + f.errors[0].msg + (f.errors.length > 1 ? " (and " + (f.errors.length - 1) + " more)" : ""));
      return { f, r };
    };
    let saveArmed = false;
    const saveBtn = h("button", { class: "btn", type: "button", title: "Stores it on your BTL Macropad, which can then play it by itself", onclick: async () => {
      try {
        const { r } = await boardBuild();
        if (r.flashing && !saveArmed) { saveArmed = true; saveBtn.textContent = "Contains flashing: tap again to save it to your pad"; return; }
        saveArmed = false; saveBtn.textContent = "Save to my pad";
        const route = await routeNow();
        openOnPad("save" + route + (r.flashing ? "&ok" : ""));
      } catch (e) { toast(e.message); log("warn", "Save to pad: " + e.message); }
    } }, "Save to my pad");
    // Copy for my pad: the board file (already checked and built here, with this page's settings) as text
    // for the pad page's Paste box. Much quicker than Save to my pad, which loads the website's player on the
    // pad's page and checks the pattern all over again.
    let copyArmed = false;
    const copyBtn = h("button", { class: "btn", type: "button", title: "Copies it for your BTL Macropad: paste it into the Paste box on your pad's page", onclick: async () => {
      try {
        const { r, f } = await boardBuild();
        if (r.flashing && !copyArmed) { copyArmed = true; copyBtn.textContent = "Contains flashing: tap again to copy it"; return; }
        copyArmed = false; copyBtn.textContent = "Copy for my pad";
        let b = ""; const u = f.file; for (let i = 0; i < u.length; i += 0x8000) b += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000));
        await copyText("BTLP:" + btoa(b));
        toast("Copied. On your pad's page, under On this pad, click the Paste box and press Ctrl+V.");
        log("info", "Copied for the pad", { id: meta.id, bytes: u.length });
      } catch (e) { toast(e.message); log("warn", "Copy for pad: " + e.message); }
    } }, "Copy for my pad");
    let wledArmed = false;
    const wledBtn = h("button", { class: "btn", type: "button", title: "Adds it to a WLED light that has the BTL add-on: it shows up in the light's effect list", onclick: async () => {
      try {
        const { r } = await boardBuild();
        if (r.flashing && !wledArmed) { wledArmed = true; wledBtn.textContent = "Contains flashing: tap again to send it to your light"; return; }
        wledArmed = false; wledBtn.textContent = "Send to my WLED light";
        const route = await routeNow();
        openOnWled("add" + route + (r.flashing ? "&ok" : ""));
      } catch (e) { toast(e.message); log("warn", "Send to WLED: " + e.message); }
    } }, "Send to my WLED light");
    const boardDl = h("button", { class: "link", type: "button", title: "A small file for boards: load it on your pad's page when you have no internet", onclick: async () => {
      try {
        const { f } = await boardBuild();
        const a = h("a", { href: URL.createObjectURL(new Blob([f.file], { type: "application/octet-stream" })), download: meta.id + ".btlp" });
        document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
        log("info", "Board file downloaded", { id: meta.id, bytes: f.file.length });
      } catch (e) { toast(e.message); }
    } }, "Board file (.btlp)");
    const remix = opts.origin !== "editor" ? h("button", { class: "btn", type: "button", onclick: () => { stopAll(); store.set("draft", opts.text); location.hash = "#/make"; } }, "Open in editor") : null;

    const side = h("div", { class: "side" },
      h("div", { class: "panel" },
        h("h1", { style: "font-size:clamp(26px,3vw,34px)" }, meta.name),
        h("div", { class: "muted", style: "font-size:14px" }, (meta.author ? "by " + meta.author + " · " : "") + "version " + meta.version + (meta.audio ? " · reacts to music" : "")),
        meta.description ? h("p", {}, meta.description) : null,
        h("div", { class: "actions" }, opts.origin === "library" ? starButton({ meta }) : null, lightsBtn, dials.any ? null : saveBtn, dials.any ? null : copyBtn, dials.any ? null : wledBtn, shareBtn, dlBtn, remix, submit),
        dials.any ? h("p", { class: "muted", style: "font-size:13px;margin:8px 0 0" }, "This is a played pattern: it reads the pad's dials. Play on my lights runs it on your lights while the pad's page stays open, and you play it with the pad's own dials or the dials on that page. It can't be saved on a pad or a WLED light yet. When it's ready, send it to BTL: the good ones get built into the pad as toys.") :
          h("p", { class: "muted", style: "font-size:13px;margin:8px 0 0" }, "Save to my pad keeps it on your BTL Macropad, so the pad plays it by itself with no page open. Quicker: Copy for my pad, then paste it into the Paste box on your pad's page. No internet where the pad is? Take the ", boardDl, " and load it on the pad's page. Send to my WLED light adds it to a WLED light that runs the ", h("a", { href: SETUP_PAGE, target: "_blank", rel: "noopener" }, "BTL build of WLED"), ", where it joins the light's own effects."),
        sendBox),
      (meta.params || []).length ? h("div", { class: "panel" }, h("h2", {}, "Settings"), paramBox, resetBtn) : null,
      h("div", { class: "panel" }, h("h2", {}, "Checks"), report),
      h("div", { class: "panel" }, h("details", {}, h("summary", {}, "Show the code"), h("pre", { class: "code" }, opts.text))));

    const root = h("div", {}, errBox, h("div", { class: "detail" }, stage, side));
    const startPlaying = () => reload();
    // For patterns that flash: a notice with a Play button, instead of starting by itself.
    const askFirst = (why) => {
      const box = h("div", { class: "banner bad flashask" }, h("b", {}, "⚠ This pattern contains flashing. "), why || "It flashes faster than 3 times a second, which can trigger seizures in people with photosensitive epilepsy. ",
        h("button", { class: "btn", type: "button", onclick: () => { box.remove(); startPlaying(); } }, "Play it"));
      root.prepend(box);
    };
    // The send form, opened from elsewhere on the page (kept as it is if someone has started filling it in)
    const openSend = () => {
      if (sendBox.hidden) { sendBox.hidden = false; fillSend(); }
      sendBox.scrollIntoView({ behavior: "smooth", block: "center" });
      sendBox.querySelector("input").focus({ preventScroll: true });
    };
    return { root, player, fullCheck, startPlaying, askFirst, openSend };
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
    try { await textOf(item); } catch (e) { put(app, h("div", { class: "banner bad" }, "Couldn't load this pattern: " + e.message)); return; }
    const v = patternView({ text: item.text, meta: item.meta, reviewed: item.reviewed, origin: "library" });
    put(app, h("p", {}, h("a", { href: "#/" }, "← Library")), v.root);
    if (item.flashing) v.askFirst(); else v.startPlaying();
    document.title = item.meta.name + " · BTL Patterns";
  }

  // ------------------------------------------------------------------ light toys
  /* The BTL Macropad's toys: games and moving lights you play with the pad's dials. These run the pad's
   * own toy code (toys/toys.wasm), so they move exactly like on a real strip. On your lights they run on
   * the pad itself, natively, with your real dials: "Play on my lights" just starts that toy there. */
  const TOY_KIND = { play: "You play it", auto: "Plays by itself", music: "Moves to music", setup: "For setting up" };
  const toyKind = t => t.self ? "You play it, or it plays itself" : TOY_KIND[t.kind] || t.kind;
  class ToyPlayer {
    constructor(canvas, toy, demo) {
      this.view = new LedView(canvas, { diffuser: prefs.diffuser });
      this.view.setLayout(BT.makeLayout("strip", toy.N));
      this.toy = toy; this.demo = demo; this.last = 0; this.next = 0.6; this.t = 0; this.ready = true;
      if (toy.selfPlay(true)) this.demo = false;     // it really plays itself (and a turned dial takes over): no pretend flicks
      toy.sound = toySound;                          // the music toys follow the page's Sound choice
      players.add(this); startLoop();
    }
    tick(now) {
      if (!this.ready) return;
      const dt = Math.min(0.1, this.last ? (now - this.last) / 1000 : 1 / 30);
      if (this.last && now - this.last < 1000 / 40) return;
      this.last = now; this.t += dt;
      if (this.demo && this.t > this.next) {                     // previews play themselves: a flick now and then
        const k = this.toy.mode, s = Math.random() < 0.5 ? -1 : 1;
        if (k === 7) {
          // Bounce: throw the ball well up the strip, and often slam it back down while it's in the air,
          // so it's nearly always bouncing (small random flicks left it sitting on the floor)
          if (this.slam) { this.toy.turn(-(10 + Math.floor(Math.random() * 9))); this.slam = false; this.next = this.t + 2.2 + Math.random() * 1.2; }
          else { this.toy.turn(12 + Math.floor(Math.random() * 10)); this.slam = Math.random() < 0.6; this.next = this.t + (this.slam ? 1.1 + Math.random() * 0.8 : 3 + Math.random() * 1.2); }
          this.view.draw(this.toy.step(dt));
          return;
        }
        this.toy.turn(s * (2 + Math.floor(Math.random() * 9)));
        if ([17, 18].includes(k) && Math.random() < 0.6) this.toy.turn2(-s * (3 + Math.floor(Math.random() * 6)));
        this.next = this.t + 0.8 + Math.random() * 1.6;
      }
      this.view.draw(this.toy.step(dt));
    }
    stop() { this.ready = false; players.delete(this); }
  }
  async function showToys() {
    setNav("library"); stopAll();   // toys live under the library now (no header link of their own)
    put(app, h("p", { class: "muted" }, "Loading the toys…"));
    let toys;
    try { toys = await BTLToys.list(); } catch (e) { put(app, h("div", { class: "banner bad" }, "Couldn't load the toys: " + e.message)); return; }
    const grid = h("div", { class: "grid" });
    put(app,
      h("div", { class: "intro" }, h("div", {},
        h("h1", {}, "Light toys"),
        h("p", { class: "muted" }, "Games and moving lights you play with the ", h("a", { href: "https://github.com/BTLtech1/btl-macropad", target: "_blank", rel: "noopener" }, "BTL Macropad"), "'s dials. These run the pad's own toy code, so they move just like on a real strip. Tap one to play it here with your mouse or finger, or press Play on my lights to start it on your pad."))),
      grid);
    if (cardObserver) cardObserver.disconnect();
    cardObserver = new IntersectionObserver(entries => entries.forEach(en => { const c = en.target._card; if (en.isIntersecting) c.start(); else c.stop(); }), { rootMargin: "100px" });
    // Extras: toys that play much like another one, or are a bit plain. They get their own section at the
    // bottom and are left off the pad's dial, but still play here and on the lights.
    const extras = toys.filter(t => t.extra);
    let moreGrid = null;
    if (extras.length) {
      moreGrid = h("div", { class: "grid" });
      app.append(h("div", { class: "moretoys" }, h("h2", {}, "More toys"),
        h("p", { class: "muted" }, "These play a lot like another toy, or are a bit plain, so they're left off the pad's dial. They still work: play them here, press Play on my lights, or put one on a key.")), moreGrid);
    }
    loadVotes().catch(() => {});                   // so the stars can show their counts
    for (const t of toys) { const card = toyCard(t); (t.extra ? moreGrid : grid).append(card); cardObserver.observe(card); }
  }
  // A toy's card: plays by itself with pretend hands while it's on screen. On the Toys page and under the
  // library's Toys chip.
  function toyCard(t, tagged, onStar) {
    const canvas = h("canvas", { "aria-label": "Preview of " + t.name, role: "img" });
    const card = h("div", { class: "card" }, h("a", { class: "cardlink", href: "#/t/" + t.id }, canvas,
      h("div", { class: "body" }, h("div", { class: "name" }, h("span", {}, t.name), tagged ? h("span", { class: "badge", title: "A light toy from the BTL Macropad" }, "Toy") : null), h("div", { class: "desc" }, t.how),
        h("div", { class: "badges" }, h("span", { class: "badge" + (t.kind === "play" ? " ok" : "") }, toyKind(t)), t.extra && t.why ? h("span", { class: "badge" }, t.why) : null))),
      h("div", { class: "cardbar" }, toyStar(t, onStar)));
    let pl = null, busy = false, want = false;
    card._card = {
      async start() { want = true; if (pl || busy) return; busy = true;
        try { const toy = await BTLToys.create(t.mode, 120); if (want) pl = new ToyPlayer(canvas, toy, true); } catch (e) { log("warn", "Toy preview failed: " + e.message); } busy = false; },
      stop() { want = false; if (pl) { pl.stop(); pl = null; } },
      seen() {},
    };
    return card;
  }
  function knob(label, onClicks, hint) {
    const k = h("div", { class: "knob", tabindex: 0, role: "slider", "aria-label": label + ": drag round, scroll, or use the arrow keys" }, h("i"));
    let g = null, rot = 0;
    const ang = (e) => { const r = k.getBoundingClientRect(); return Math.atan2(e.clientY - r.top - r.height / 2, e.clientX - r.left - r.width / 2) * 57.3; };
    const turn = (n) => { if (!n) return; rot += n * 15; k.style.setProperty("--rot", rot + "deg"); onClicks(n); };
    k.addEventListener("pointerdown", e => { g = { a: ang(e), acc: 0 }; k.setPointerCapture(e.pointerId); e.preventDefault(); });
    k.addEventListener("pointermove", e => { if (!g) return; const a = ang(e); let d = a - g.a; g.a = a; if (d > 180) d -= 360; if (d < -180) d += 360; g.acc += d; const n = Math.trunc(g.acc / 15); if (n) { g.acc -= n * 15; turn(n); } });
    const up = () => { g = null; };
    k.addEventListener("pointerup", up); k.addEventListener("pointercancel", up);
    k.addEventListener("wheel", e => { e.preventDefault(); turn(e.deltaY < 0 ? 2 : -2); }, { passive: false });
    k.addEventListener("keydown", e => { const n = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1 }[e.key]; if (n) { e.preventDefault(); turn(n * (e.shiftKey ? 5 : 1)); } });
    return h("div", { class: "knobbox" }, k, h("div", { class: "muted", style: "font-size:13px" }, label), hint ? h("div", { class: "muted knobhint" }, hint) : null);
  }
  async function showToy(id) {
    setNav("library"); stopAll();   // toys live under the library now (no header link of their own)
    let toys;
    try { toys = await BTLToys.list(); } catch (e) { put(app, h("div", { class: "banner bad" }, "Couldn't load the toys: " + e.message)); return; }
    const t = toys.find(x => x.id === id);
    if (!t) { put(app, h("div", { class: "banner" }, "No toy called \"" + id + "\". ", h("a", { href: "#/toys" }, "All the toys"))); return; }
    const canvas = h("canvas", { class: "toycanvas", "aria-label": t.name + " on a virtual strip", role: "img" });
    const ledsSel = h("select", { "aria-label": "LEDs" }, [60, 120, 150, 300].map(n => h("option", { value: n, selected: n === (prefs.toyLeds || 150) }, n + " LEDs")));
    let pl = null;
    const start = async () => { if (pl) pl.stop(); pl = new ToyPlayer(canvas, await BTLToys.create(t.mode, +ledsSel.value), false); paintAlt(); paintKeys(); };
    // Games played on the pad's keys: a button for each key they use, and the number keys 1 to 9 (Space is Key 1).
    // A key counts the moment it goes down, like on the pad.
    const nKeys = Math.max(0, Math.min(9, t.keys | 0));
    const keyRow = h("div", { class: "keyrow", hidden: true }, Array.from({ length: nKeys }, (_, k) =>
      h("button", { class: "btn", type: "button", onpointerdown: e => { e.preventDefault(); if (pl) pl.toy.key(k); } }, "Key " + (k + 1))));
    const paintKeys = () => { keyRow.hidden = !(nKeys && pl && pl.toy.wantsKeys()); };
    const onKey = e => {
      if (!canvas.isConnected) { removeEventListener("keydown", onKey); return; }
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName)) return;
      const k = e.key === " " ? 0 : /^[1-9]$/.test(e.key) ? +e.key - 1 : -1;
      if (k < 0 || !nKeys || !pl || !pl.toy.wantsKeys()) return;
      e.preventDefault(); pl.toy.key(k);
    };
    addEventListener("keydown", onKey);
    ledsSel.onchange = () => { prefs.toyLeds = +ledsSel.value; savePrefs(); start(); };
    const altBtn = h("button", { class: "btn", type: "button", onclick: () => { if (pl) { const r = pl.toy.click2(); toast(r === 2 ? "Second dial: switched" : "Second dial: back"); } } }, "Click the second dial");
    const paintAlt = () => { altBtn.hidden = !(pl && pl.toy.hasAlt()); };
    const lightsBtn = h("button", { class: "btn main", type: "button", onclick: () => openOnPad("toy/" + t.mode) }, "Play on my lights");
    put(app, h("p", {}, h("a", { href: "#/toys" }, "← All the toys")),
      h("div", { class: "detail" },
        h("div", { class: "stage" }, canvas,
          h("div", { class: "toybar" }, knob("Toy dial", n => pl && pl.toy.turn(n), "(use mouse scroll wheel)"), knob("Second dial", n => pl && pl.toy.turn2(n)), keyRow,
            h("div", { class: "actions" }, altBtn, h("button", { class: "btn", type: "button", onclick: start }, "Start again"), ledsSel, toyStar(t),
              t.kind === "music" ? h("label", { class: "muted", style: "display:flex;gap:6px;align-items:center;font-size:14px" }, "Sound",
                h("select", { "data-sound": "1", "aria-label": "Sound", onchange: async e => { e.target.value = await setAudioMode(e.target.value); } },
                  [["demo", "Pretend beat"], ["mic", "Microphone"], PC_AUDIO ? ["pc", "Computer audio"] : null].filter(Boolean).map(([v, l]) => h("option", { value: v, selected: audioSrc.mode === v }, l)))) : null))),
        h("div", { class: "side" }, h("div", { class: "panel" },
          h("h1", { style: "font-size:clamp(26px,3vw,34px)" }, t.name),
          h("div", { class: "muted", style: "font-size:14px" }, toyKind(t)),
          h("p", {}, t.how),
          t.self ? h("p", {}, "It plays itself until you join in: turn a dial (or press a key, in the games played on keys) and you're playing. Leave it alone for 15 seconds and it carries on by itself. On your pad, it's a setting: \"Games play themselves until you join in\".") : null,
          t.extra ? h("p", { class: "muted" }, (t.why ? t.why + ", so it" : "It") + " is left off the pad's dial. Start it with Play on my lights, or put it on a key.") : null,
          t.kind === "music" ? h("p", { class: "muted" }, "Here it dances to a made-up beat, or to real sound: pick Microphone", PC_AUDIO ? " or Computer audio" : "", " under Sound. On your lights it follows what your computer plays, through the ", musicApp(), ".") : null,
          h("div", { class: "actions" }, lightsBtn),
          h("p", { class: "muted", style: "font-size:13px;margin:8px 0 0" }, "Play on my lights opens your pad's page and starts this toy there. On the pad it runs by itself, with your real dials, no browser needed.")))));
    document.title = t.name + " · BTL toys";
    try { await start(); } catch (e) { put(app, h("div", { class: "banner bad" }, "Couldn't start the toy: " + e.message)); }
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
    const go = h("button", { class: "btn main", type: "button", onclick: () => openOnPad("patterns/l/" + secs + "/" + list.map(i => i.meta.id).join(",") + (withFlash.checked ? "&ok" : "")) }, "Play on my lights");
    put(app, h("p", {}, h("a", { href: "#/" }, "← Library")),
      h("h1", {}, "Playlist"),
      h("p", { class: "muted" }, list.length + " patterns, " + (secs < 60 ? secs + " seconds" : secs / 60 + (secs === 60 ? " minute" : " minutes")) + " each, round and round until you press Stop."),
      h("div", { class: "actions" }, go),
      flashing ? h("label", { class: "chk", style: "display:flex;gap:6px;margin-top:8px" }, withFlash, h("span", {}, "Include the " + flashing + " flashing " + (flashing === 1 ? "one" : "ones") + " (skipped otherwise)")) : null,
      h("ol", {}, list.map(i => h("li", {}, h("a", { href: "#/p/" + i.meta.id }, i.meta.name), i.flashing ? " ⚠ flashing" : ""))));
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
      put(banner, h("b", {}, "This pattern didn't pass the checks, so it isn't playing. "), "See Checks below for why.");
    }
    document.title = p.meta.name + " (shared) · BTL Patterns";
  }

  // ------------------------------------------------------------------ make / check
  // The starting point for a played pattern (a toy): it reads the dials.
  const TOY_TEMPLATE = '/* btlfx {"btlfx": 1, "id": "my-toy", "name": "My toy", "version": "1.0.0", "author": "me",\n' +
    '  "description": "Turn the dial to move the dot. The second dial changes its colour.",\n' +
    '  "looks": "One bright dot on a dark strip that moves when you turn the dial.",\n' +
    '  "tags": ["game"], "leds": 150,\n' +
    '  "params": [{"id": "step", "label": "LEDs per click", "min": 1, "max": 10, "default": 2, "step": 1}]} */\n\n' +
    '// dial.turn   clicks turned since the last frame (+ one way, - the other)\n' +
    '// dial.pos    all the clicks so far, added up\n' +
    '// dial2.turn, dial2.pos   the second dial;  dial2.tap is true on the frame it is pressed\n' +
    'let at = 0, hue = 0.33;\n\n' +
    'function setup() { at = N / 2; }\n\n' +
    'function render(dt) {\n' +
    '  at = clamp(at + dial.turn * params.step, 0, N - 1);\n' +
    '  hue += dial2.turn * 0.03;\n' +
    '  if (dial2.tap) hue += 0.5;\n' +
    '  fade(Math.pow(0.85, dt * 30));          // leave a short trail\n' +
    '  setHSV(Math.round(at), hue, 1, 1);\n' +
    '}\n';
  const TEMPLATE = '/* btlfx {"btlfx": 1, "id": "my-pattern", "name": "My pattern", "version": "1.0.0", "author": "me",\n' +
    '  "description": "A colour wave. Change anything and press Check and preview.",\n' +
    '  "looks": "Say what you see here in everyday words: what moves, which way, the colours.",\n' +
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
  async function startUpdate(rest) {
    const m = /^([a-z0-9-]{1,48})\/([A-Za-z0-9_-]{8,200})$/.exec(rest);
    history.replaceState(null, "", location.pathname + location.search + "#/make");   // the token stays out of the address bar and history
    if (!m) { editing = null; toast("That private link isn't complete. Copy the whole link and try again."); showMake(); return; }
    editing = { id: m[1], token: m[2], version: null };
    let item = null;
    try { item = (await loadLibrary()).find(i => i.meta.id === editing.id) || null; } catch (e) { log("warn", "Library unavailable for update: " + e.message); }
    if (item) { editing.version = item.meta.version; try { store.set("draft", await textOf(item)); } catch (e) { log("warn", "Couldn't load " + item.file + " to update: " + e.message); } }
    log("info", "Update mode", { id: editing.id, inLibrary: !!item });
    showMake();
  }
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
    let current = null, checked = null;                    // checked: the code that last passed, showing below
    // send: open the send form once it has passed
    async function run(send) {
      const text = ta.value;
      if (send && (text.trim() === TEMPLATE.trim() || text.trim() === TOY_TEMPLATE.trim())) { toast("This is still the example. Change it or drop in your own pattern first, then send it."); return; }
      if (send && current && checked === text) { current.openSend(); return; }
      if (current) { current.player.stop(); current = null; }
      checked = null;
      const p = BT.parse(text);
      const sc = BT.staticCheck(text);
      if (!p.meta || !sc.ok) {
        put(out, h("div", { class: "banner bad" }, h("b", {}, "Fix these first:"), h("ul", { class: "errors" }, sc.errors.map(e => h("li", {}, e)))));
        if (send) out.scrollIntoView({ behavior: "smooth", block: "center" });
        log("warn", "Editor: static check failed", sc.errors);
        return;
      }
      put(out, h("p", { class: "muted" }, "Checking (a 20 second test run on 300 LEDs)…"));
      const v = patternView({ text, meta: p.meta, reviewed: false, origin: "editor" });
      current = v;
      if (send) out.scrollIntoView({ behavior: "smooth", block: "center" });
      const r = await v.fullCheck;
      if (current !== v) return;                           // pressed again meanwhile: that one shows
      put(out, v.root);
      if (r.ok) checked = text;
      if (r.ok && r.flashing) v.askFirst();
      else if (r.ok) v.startPlaying();
      else {
        v.root.prepend(h("div", { class: "banner bad" }, h("b", {}, "Didn't pass. "), "See the Checks box for why. ",
          h("button", { class: "btn", type: "button", onclick: (e) => { e.target.closest(".banner").remove(); v.startPlaying(); } }, "Preview anyway")));
      }
      if (send) { if (r.ok) v.openSend(); else out.scrollIntoView({ behavior: "smooth", block: "start" }); }
    }
    const ed = editing;
    const updBanner = ed ? h("div", { class: "banner" },
      h("b", {}, "Sending a new version of " + ed.id + ". "),
      ed.version ? "The library has version " + ed.version + ": raise the version number in the header before you send. " : "Raise the version number in the header before you send. ",
      h("button", { class: "btn", type: "button", onclick: () => {
        const p = BT.parse(ta.value);
        if (!p.meta) { toast("The header at the top is broken, so the version can't be changed."); return; }
        const from = ed.version && !newerVersion(p.meta.version, ed.version) ? ed.version : p.meta.version;
        ta.value = BT.setMeta(ta.value, { version: raiseVersion(from) }); store.set("draft", ta.value); toast("Version " + raiseVersion(from)); run();
      } }, "Raise the version"),
      " ", h("button", { class: "link", type: "button", onclick: () => { editing = null; showMake(); } }, "Stop (make a new pattern instead)")) : null;
    put(app, 
      updBanner,
      h("h1", {}, ed ? "Send a new version" : "Make or check a pattern"),
      h("p", { class: "muted prose" }, "Paste a pattern someone sent you, drop in a file, or write your own. It runs in a sandbox with no internet access, gets a 20 second test for flashing, speed and power, and then plays. Send to BTL puts it forward for the library. Start a toy gives you one that's played with the dials: try it here, play it on your lights, then send it to BTL. ",
        h("a", { href: "#/about" }, "How patterns work")),
      h("div", { class: "cols", style: "margin:14px 0" }, drop,
        h("div", { class: "actions", style: "align-items:center" },
          h("button", { class: "btn main", type: "button", onclick: () => run() }, "Check and preview"),
          h("button", { class: "btn", type: "button", title: "Checks it, then asks for a name and description. BTL looks at every pattern before it goes in the library", onclick: () => run(true) }, ed ? "Send the new version" : "Send to BTL"),
          h("button", { class: "btn", type: "button", onclick: () => { if (confirmReset()) { ta.value = TEMPLATE; store.set("draft", TEMPLATE); } } }, "Start over"),
          h("button", { class: "btn", type: "button", title: "A pattern you play with the dials", onclick: () => { if (confirmReset()) { ta.value = TOY_TEMPLATE; store.set("draft", TOY_TEMPLATE); run(); } } }, "Start a toy"))),
      ta, h("div", { style: "margin-top:18px" }, out));
    function confirmReset() { return ta.value === TEMPLATE || ta.value === TOY_TEMPLATE || ta.dataset.armed === "1" || (ta.dataset.armed = "1", toast("Press Start over again to replace your code with the example."), false); }
  }

  // ------------------------------------------------------------------ about
  function showAbout() {
    setNav("about");
    stopAll();
    const li = (...k) => h("li", {}, ...k);
    put(app, h("div", { class: "prose" },
      h("h1", {}, "How BTL Patterns works"),
      h("p", {}, "A pattern is one small text file (", h("code", {}, ".btlfx"), "): a few lines of settings at the top, then the code that colours each LED. This site plays it live so you can see it before it goes anywhere near your lights. You can share the file, or a link that carries the whole pattern inside it. Nothing is uploaded when you make a link."),
      h("h2", { style: "margin-top:24px" }, "Finding one"),
      h("p", {}, "Type what you want to see in the search box, in everyday words: \"a slow blue wave\", \"sparkles on a dark strip\". The closest patterns and toys come first. Each card plays the real pattern, and its settings can be changed on its page."),
      h("h2", { style: "margin-top:24px" }, "Playing a pattern on your lights"),
      h("p", {}, "A website can't reach the lights on your home network by itself, so there are three ways to get a pattern onto them:"),
      h("ul", {},
        li(h("b", {}, "Send to my WLED light. "), "For a light running the ", h("a", { href: SETUP_PAGE, target: "_blank", rel: "noopener" }, "BTL build of WLED"), ". The pattern is added to the light and shows up among its own effects. It keeps playing with no page open."),
        li(h("b", {}, "Save to my pad. "), "For a ", h("a", { href: "https://github.com/BTLtech1/btl-macropad", target: "_blank", rel: "noopener" }, "BTL Macropad"), ". The pad keeps the pattern and plays it on your lights by itself."),
        li(h("b", {}, "Play on my lights. "), "The pad's own page opens and plays the pattern, sending the colours to your lights. Keep that page open while it plays. This is the way for patterns you play with the dials.")),
      h("p", {}, "Light toys are different: they're built into the pad, so Play on my lights just starts them there."),
      h("h2", { style: "margin-top:24px" }, "Music patterns"),
      h("p", {}, "Patterns marked ♫ move to music. On this page they can use a pretend beat, your microphone to hear the room, or (in Chrome or Edge on a computer) the sound the computer is playing. The page only listens after you allow it, and only while the page is open. Nothing you play is recorded or sent anywhere."),
      h("p", {}, "This page can't quietly listen to everything your computer plays (like the Spotify app or a game) or keep going in the background. The ", musicApp(), " does that today: a Windows app that makes your lights follow whatever the computer is playing, with no page open."),
      h("h2", { style: "margin-top:24px" }, "Sharing a pattern"),
      h("ol", {},
        li("Open it (from ", h("a", { href: "#/" }, "the library"), " or ", h("a", { href: "#/make" }, "Make or check"), ") and press ", h("b", {}, "Copy share link"), " or ", h("b", {}, "Download file"), "."),
        li("Whoever opens the link sees the preview and its checks, marked as not reviewed."),
        li("To get it into the library, press ", h("b", {}, "Send to BTL for the library"), " on the pattern's page. Give it a name and, if you like, your name. It goes to BTL for review, without an account where this site has that set up, or as a ", h("a", { href: "https://github.com/BTLtech1/BTL-Patterns/issues", target: "_blank", rel: "noopener" }, "GitHub issue"), ". ",
          h("a", { href: "https://github.com/BTLtech1/BTL-Patterns/blob/main/CONTRIBUTING.md", target: "_blank", rel: "noopener" }, "What makes a good submission"), "."),
      ),
      h("h2", { style: "margin-top:24px" }, "How much power a pattern needs"),
      h("p", {}, "Each pattern's page shows roughly how many amps it draws at full brightness, so you can size your power supply. It's an estimate for planning, not a safety check. Set WLED's Maximum PSU Current to match your supply and WLED keeps the real draw under it."),
      h("h2", { style: "margin-top:24px" }, "Why it's safe to try patterns from strangers"),
      h("ul", {},
        li(h("b", {}, "Sealed off. "), "A pattern runs in its own background worker with the internet, storage and the page removed, and this page only allows connections back to itself. A pattern gets numbers in and hands colours back. That's all it can do."),
        li(h("b", {}, "Can't freeze anything. "), "If a pattern takes more than half a second on a frame, it's stopped."),
        li(h("b", {}, "Checked for flashing. "), "Each pattern gets a 20 second test run. The guideline is 3 flashes a second or fewer, over the whole strip or any quarter of it, with a stricter eye on deep red, because fast flashing can trigger seizures in people with photosensitive epilepsy. Patterns that flash more are allowed, but they're marked ⚠ Flashing and never start until you press Play. Sudden snaps between bright and dark get a note too, since fades are easier on the eyes."),
        li(h("b", {}, "Reviewed library. "), "Patterns in the library were read by BTL and passed the same checks in the build.")),
      h("p", { class: "muted" }, "Format and helper list: ", h("a", { href: "https://github.com/BTLtech1/BTL-Patterns/blob/main/docs/FORMAT.md" }, "README on GitHub"), ".")));
  }

  // ------------------------------------------------------------------ misc UI
  let toastTimer = null;
  function toast(msg, ms) {   // msg: text, or an element (a message with a link)
    let t = document.getElementById("toast");
    if (!t) { t = h("div", { id: "toast", role: "status", style: "position:fixed;left:50%;bottom:calc(20px + env(safe-area-inset-bottom,0px));transform:translateX(-50%);background:#22262b;border:1px solid var(--line);padding:10px 16px;border-radius:8px;z-index:30;max-width:min(92vw,520px)" }); document.body.append(t); }
    t.replaceChildren(msg); t.hidden = false;
    clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.hidden = true; }, ms || 4000);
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
    log("info", "Open " + (hash.startsWith("/s/") ? "/s/…" : hash.startsWith("/update/") ? "/update/…" : hash));
    document.title = "BTL Patterns";
    window.scrollTo(0, 0);
    if (hash.startsWith("/p/")) showPattern(decodeURIComponent(hash.slice(3)));
    else if (hash.startsWith("/s/")) showShared(hash.slice(3));
    else if (hash.startsWith("/l/")) showList(hash.slice(3));
    else if (hash === "/toys") showToys();
    else if (hash.startsWith("/t/")) showToy(decodeURIComponent(hash.slice(3)));
    else if (hash === "/make") showMake();
    else if (hash.startsWith("/update/")) startUpdate(hash.slice(8));
    else if (hash === "/about") showAbout();
    else showLibrary();
  }
  window.addEventListener("hashchange", route);
  route();
})();
