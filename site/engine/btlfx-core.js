/* BTL Patterns engine core (btlfx).
 *
 * Shared by the browser (inside a locked-down Web Worker) and Node (the vetting tool and tests).
 * Nothing in here touches the DOM, the network or storage: it parses a pattern file, builds the
 * pattern's sandbox, runs frames into a float buffer and measures them (flashing, power draw).
 *
 * A .btlfx file is plain JavaScript whose first block comment is JSON metadata:
 *
 *   / * btlfx {"btlfx":1,"id":"my-pattern","name":"My pattern","version":"1.0.0", ...} * /
 *   function pixel(i, x, y) { hsv(x + time * params.speed, 1, 1) }
 *
 * See docs/FORMAT.md for the full format and the list of helpers.
 */
(function (root) {
  "use strict";

  const VERSION = "0.6.0";   // engine version (shown in the page footer and logs)
  const FORMAT = 1;          // .btlfx format version this engine reads
  const MAX_BYTES = 32768;   // pattern files bigger than this are refused
  const MAX_LEDS = 2048;

  // Words a pattern never needs. Scanned with comments and strings removed. This is only the first
  // fence: the real protection is where the code runs (a worker with no network, no storage and no
  // page access, plus the page's Content-Security-Policy).
  const BANNED = ["fetch", "XMLHttpRequest", "WebSocket", "EventSource", "importScripts", "import",
    "require", "eval", "Function", "constructor", "__proto__", "prototype", "globalThis", "self",
    "window", "document", "postMessage", "setTimeout", "setInterval", "queueMicrotask", "navigator",
    "location", "indexedDB", "caches", "localStorage", "sessionStorage", "Worker", "SharedWorker",
    "Proxy", "Reflect", "Atomics", "SharedArrayBuffer", "WebAssembly", "process", "module", "exports",
    "Buffer", "async", "await", "Promise"];
  const BANNED_RE = new RegExp("(^|[^A-Za-z0-9_$])(" + BANNED.join("|") + ")(?![A-Za-z0-9_$])");

  // Tags a library pattern can have. A fixed list, because every tag becomes a filter on the library page.
  // (Patterns shared by link may carry any tags; the checker holds library patterns to this list, at most 5.)
  const TAGS = ["calm", "relax", "slow", "fast", "party", "music", "night", "cozy", "warm", "cool", "fire", "water",
    "nature", "space", "sand", "rainbow", "holiday", "game", "retro", "particles", "random",
    "red", "orange", "amber", "yellow", "green", "blue", "purple", "pink", "white"];
  const MAX_TAGS = 5;

  // ---------------------------------------------------------------- parsing
  // Change header fields and keep the code as is, e.g. the name and author typed when submitting.
  // An empty or null value removes the field (a blank author means none shown).
  function setMeta(text, patch) {
    const m = /^\s*\/\*\s*btlfx\s*(\{[\s\S]*?\})\s*\*\//.exec(text);
    if (!m) throw new Error("Missing the /* btlfx {...} */ header at the top");
    const meta = JSON.parse(m[1]);
    for (const k in patch) { if (patch[k] === null || patch[k] === undefined || patch[k] === "") delete meta[k]; else meta[k] = patch[k]; }
    const json = JSON.stringify(meta, null, 2).replace(/\*\//g, "*\\/");   // "*/" inside a string would end the comment
    return "/* btlfx " + json + " */" + text.slice(m.index + m[0].length);
  }

  function parse(text) {
    const errors = [];
    if (typeof text !== "string") return { meta: null, code: "", errors: ["Not a text file"] };
    if (text.length > MAX_BYTES) errors.push("File is too big (" + text.length + " bytes, limit " + MAX_BYTES + ")");
    const m = /^\s*\/\*\s*btlfx\s*(\{[\s\S]*?\})\s*\*\//.exec(text);
    if (!m) return { meta: null, code: text, errors: errors.concat(["Missing the /* btlfx {...} */ header at the top"]) };
    let meta = null;
    try { meta = JSON.parse(m[1]); } catch (e) { return { meta: null, code: text, errors: errors.concat(["Header isn't valid JSON: " + e.message]) }; }
    errors.push(...validateMeta(meta));
    return { meta, code: text, body: text.slice(m.index + m[0].length), headerLines: m[0].split("\n").length - 1 + text.slice(0, m.index).split("\n").length - 1, errors };
  }

  // Shown text (name, author, description, setting labels) must stay friendly: slurs, hate symbols and
  // swearing are refused here, in the page, the checker and the Submit button alike. A person still
  // reviews every library pattern; this only catches the obvious. Word lists are ROT13 so this file
  // doesn't spell them out. WHOLE: matched as whole words. ANY: matched anywhere, spaces and symbols removed.
  const rot13 = (t) => t.replace(/[a-z]/g, c => String.fromCharCode((c.charCodeAt(0) - 84) % 26 + 97));
  const WHOLE = new Set("avttn,avttnf,avttre,avttref,puvax,puvaxf,tbbx,tbbxf,fcvp,fcvpf,xvxr,xvxrf,jrgonpx,jrgonpxf,pbba,pbbaf,enturnq,enturnqf,gbjryurnq,ornare,ornaref,cnxv,cnxvf,wnc,wncf,tlc,tlccrq,genaal,genaavrf,snt,sntf,snttbg,snttbgf,qlxr,qlxrf,ergneq,ergneqf,ergneqrq,anmv,anmvf,uvgyre,xxx,urvy,shpx,shpxf,shpxre,shpxvat,fuvg,fuvgf,phag,phagf,pbpx,pbpxf,qvpx,qvpxf,chffl,juber,juberf,fyhg,fyhgf,ovgpu,ovgpurf,cbea,encr,encvfg,fvrt,wvunq,vfvf,arteb,artebrf,pbbyvr,unysoerrq,furznyr,gjng,jnax,jnaxre".split(",").map(rot13));
  const ANY = "avttre,avttn,snttbg,xvxr,jrgonpx,gbjryurnq,enturnq,shpx,juvgrcbjre,urvyuvgyre,fvrturvy,xvyynyy".split(",").map(rot13);
  function plainText(t) {
    return String(t).toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
      .replace(/[0@4]/g, c => ({ "0": "o", "@": "a", "4": "a" })[c]).replace(/[1!|]/g, "i").replace(/3/g, "e").replace(/[5$]/g, "s").replace(/7/g, "t")
      .replace(/(.)\1{2,}/g, "$1$1");
  }
  function badWords(t) {
    if (typeof t !== "string" || !t) return false;
    const p = plainText(t);
    const words = p.split(/[^a-z]+/).filter(Boolean);
    if (words.some(w => WHOLE.has(w) || WHOLE.has(w.replace(/(.)\1+/g, "$1")))) return true;
    const squashed = p.replace(/[^a-z]/g, "");
    return ANY.some(w => squashed.includes(w));
  }

  // A pattern name turned into its id and file name: "Slow Breath!" -> "slow-breath".
  function slugify(name) {
    return String(name || "").toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 48) || "pattern";
  }

  function validateMeta(meta) {
    const e = [];
    if (!meta || typeof meta !== "object") return ["Header must be a JSON object"];
    if (meta.btlfx !== FORMAT) e.push("Header needs \"btlfx\": " + FORMAT);
    if (typeof meta.id !== "string" || !/^[a-z0-9][a-z0-9-]{1,47}$/.test(meta.id)) e.push("\"id\" must be 2-48 lowercase letters, digits or dashes");
    if (typeof meta.name !== "string" || !meta.name.trim() || meta.name.length > 48) e.push("\"name\" is required (48 characters max)");
    if (typeof meta.version !== "string" || !/^\d+\.\d+\.\d+$/.test(meta.version)) e.push("\"version\" must look like 1.0.0");
    if (meta.author !== undefined && (typeof meta.author !== "string" || meta.author.length > 40)) e.push("\"author\" is optional, and 40 characters max");
    if (meta.description !== undefined && (typeof meta.description !== "string" || meta.description.length > 400)) e.push("\"description\" is optional, and 400 characters max");
    if (meta.looks !== undefined && (typeof meta.looks !== "string" || meta.looks.length > 300)) e.push("\"looks\" is optional: what you see, in a sentence or two (300 characters max)");
    if (meta.tags !== undefined && (!Array.isArray(meta.tags) || meta.tags.length > 12 || !meta.tags.every(t => typeof t === "string" && t.length > 0 && t.length <= 20))) e.push("\"tags\" is optional: a list of short words");
    const shown = [["name", meta.name], ["author", meta.author], ["description", meta.description], ["looks", meta.looks]];
    if (Array.isArray(meta.tags)) meta.tags.forEach(t => shown.push(["tags", t]));
    if (Array.isArray(meta.params)) meta.params.forEach((p, k) => { if (p) { shown.push(["setting " + (k + 1), p.label]); if (Array.isArray(p.options)) p.options.forEach(o => shown.push(["setting " + (k + 1), o])); } });
    for (const [where, t] of shown) if (badWords(t)) e.push("The " + where + " uses a word that isn't allowed. Please pick a different one.");
    if (meta.params !== undefined) {
      if (!Array.isArray(meta.params)) e.push("\"params\" must be a list");
      else {
        if (meta.params.length > 12) e.push("At most 12 params");
        const seen = new Set();
        meta.params.forEach((p, k) => {
          const w = "param " + (k + 1) + ": ";
          if (!p || typeof p.id !== "string" || !/^[a-zA-Z][a-zA-Z0-9_]{0,23}$/.test(p.id)) { e.push(w + "\"id\" must be a short name like speed"); return; }
          if (seen.has(p.id)) e.push(w + "duplicate id " + p.id);
          seen.add(p.id);
          const type = p.type || "range";
          if (type === "range") {
            const min = p.min ?? 0, max = p.max ?? 1;
            if (typeof min !== "number" || typeof max !== "number" || !(max > min)) e.push(w + "needs min < max");
            if (p.default !== undefined && (typeof p.default !== "number" || p.default < min || p.default > max)) e.push(w + "default must be between min and max");
          } else if (type === "toggle") {
            if (p.default !== undefined && typeof p.default !== "boolean") e.push(w + "toggle default must be true or false");
          } else if (type === "choice") {
            if (!Array.isArray(p.options) || p.options.length < 2 || p.options.length > 16 || !p.options.every(o => typeof o === "string" && o.length && o.length <= 40))
              e.push(w + "choice needs 2 to 16 \"options\" (short words)");
            else if (p.default !== undefined && !(Number.isInteger(p.default) && p.default >= 0 && p.default < p.options.length)) e.push(w + "choice default is the number of an option, starting at 0");
          } else e.push(w + "type must be range, toggle or choice");
        });
      }
    }
    return e;
  }

  function defaultParams(meta) {
    const out = {};
    for (const p of (meta && meta.params) || []) {
      const type = p.type || "range";
      out[p.id] = type === "toggle" ? !!p.default : type === "choice" ? (p.default | 0) : (p.default ?? ((p.min ?? 0) + (p.max ?? 1)) / 2);
    }
    return out;
  }

  // Remove comments, strings and template literals so the word scan doesn't trip on prose.
  function stripCode(src) {
    let out = "", i = 0;
    const n = src.length;
    while (i < n) {
      const c = src[i], d = src[i + 1];
      if (c === "/" && d === "*") { const j = src.indexOf("*/", i + 2); i = j < 0 ? n : j + 2; out += " "; continue; }
      if (c === "/" && d === "/") { const j = src.indexOf("\n", i); i = j < 0 ? n : j; continue; }
      if (c === "\"" || c === "'" || c === "`") {
        let j = i + 1;
        while (j < n && src[j] !== c) { if (src[j] === "\\") j++; j++; }
        if (c === "`" && src.slice(i, j).includes("${")) out += " ${ ";   // template expressions are refused below
        i = j + 1; out += " \"\" "; continue;
      }
      out += c; i++;
    }
    return out;
  }

  function staticCheck(text) {
    const errors = [], warnings = [];
    const p = parse(text);
    errors.push(...p.errors);
    const code = stripCode(p.body !== undefined ? p.body : text);
    const lines = code.split("\n");
    lines.forEach((ln, k) => {
      const m = BANNED_RE.exec(ln);
      if (m) errors.push("Line " + (k + 1 + (p.headerLines || 0)) + ": \"" + m[2] + "\" isn't allowed in a pattern");
    });
    if (code.includes("${")) errors.push("Template strings with ${...} aren't allowed");
    if (!/\bfunction\s+(render|pixel)\s*\(/.test(code)) errors.push("A pattern needs a function render(dt, t) or function pixel(i, x, y)");
    if (/\bwhile\s*\(\s*(true|1)\s*\)/.test(code)) warnings.push("while(true) loops will be stopped if they freeze a frame");
    return { ok: errors.length === 0, errors, warnings, meta: p.meta };
  }

  // ---------------------------------------------------------------- layouts
  // x and y are 0..1 (y = 0 at the top). aspect = width / height of the drawing.
  function makeLayout(kind, N) {
    N = Math.max(1, Math.min(MAX_LEDS, N | 0));
    const x = new Float32Array(N), y = new Float32Array(N);
    let aspect = 8, rows = 1, cols = N;
    if (kind === "ring") {
      aspect = 1;
      for (let i = 0; i < N; i++) { const a = (i / N) * Math.PI * 2 - Math.PI / 2; x[i] = 0.5 + 0.5 * Math.cos(a); y[i] = 0.5 + 0.5 * Math.sin(a); }
    } else if (kind === "shelves") {
      rows = 3; cols = Math.ceil(N / rows); aspect = 2.4;
      for (let i = 0; i < N; i++) {
        const r = Math.floor(i / cols), c = i % cols, cc = r % 2 ? cols - 1 - c : c;   // zigzag up the shelves
        x[i] = cols > 1 ? cc / (cols - 1) : 0.5; y[i] = rows > 1 ? 1 - r / (rows - 1) : 0.5;
      }
    } else if (kind === "matrix") {
      cols = Math.ceil(Math.sqrt(N)); rows = Math.ceil(N / cols); aspect = cols / rows;
      for (let i = 0; i < N; i++) {
        const r = Math.floor(i / cols), c = i % cols, cc = r % 2 ? cols - 1 - c : c;   // serpentine
        x[i] = cols > 1 ? cc / (cols - 1) : 0.5; y[i] = rows > 1 ? r / (rows - 1) : 0.5;
      }
    } else {
      kind = "strip";
      for (let i = 0; i < N; i++) { x[i] = N > 1 ? i / (N - 1) : 0.5; y[i] = 0.5; }
    }
    return { kind, N, x, y, aspect, rows, cols };
  }

  // ---------------------------------------------------------------- palettes
  // Gradient palettes as [position 0-255, r, g, b] stops. The first ones are copied from WLED so a
  // pattern can match a WLED effect's look (WLED palette numbers in brackets).
  const PALETTES = [
    ["Tertiary (WLED 34)", [0, 0, 25, 255, 63, 38, 140, 117, 127, 86, 255, 0, 191, 167, 140, 19, 255, 255, 25, 41]],
    ["Fire (WLED 35)", [0, 0, 0, 0, 46, 77, 0, 0, 96, 177, 0, 0, 108, 196, 38, 9, 119, 215, 76, 19, 146, 235, 115, 29, 174, 255, 153, 41, 188, 255, 178, 41, 202, 255, 204, 41, 218, 255, 230, 41, 234, 255, 255, 41, 244, 255, 255, 143, 255, 255, 255, 255]],
    ["Sunset (WLED 13)", [0, 181, 0, 0, 22, 218, 85, 0, 51, 255, 170, 0, 85, 211, 85, 77, 135, 167, 0, 169, 198, 73, 0, 188, 255, 0, 0, 207]],
    ["Icefire (WLED 36)", [0, 0, 0, 0, 59, 0, 51, 117, 119, 0, 102, 255, 149, 38, 153, 255, 180, 86, 204, 255, 217, 167, 230, 255, 255, 255, 255, 255]],
    ["Orange & Teal (WLED 44)", [0, 0, 150, 92, 55, 0, 150, 92, 200, 255, 72, 0, 255, 255, 72, 0]],
    ["Orangery (WLED 47)", [0, 255, 95, 23, 30, 255, 82, 0, 60, 223, 13, 8, 90, 144, 44, 2, 120, 255, 110, 17, 150, 255, 69, 0, 180, 158, 13, 11, 210, 241, 82, 17, 255, 213, 37, 4]],
    ["Aurora (WLED 50)", [0, 1, 5, 45, 64, 0, 200, 23, 128, 0, 255, 0, 170, 0, 243, 45, 200, 0, 135, 7, 255, 1, 5, 45]],
    ["Rainbow", [0, 255, 0, 0, 42, 255, 255, 0, 85, 0, 255, 0, 128, 0, 255, 255, 170, 0, 0, 255, 213, 255, 0, 255, 255, 255, 0, 0]],
    ["Amber sand", [0, 120, 30, 0, 90, 255, 85, 0, 170, 255, 120, 10, 230, 255, 150, 40, 255, 200, 70, 0]],
    ["Ocean", [0, 0, 10, 60, 80, 0, 60, 160, 150, 0, 140, 200, 210, 60, 200, 220, 255, 0, 20, 90]],
  ];
  const PAL_INDEX = new Map(PALETTES.map((p, k) => [p[0].toLowerCase(), k]));
  // Colour from palette `pal` (index or name) at position t (0..1, wraps), into out[o..o+2] as 0..1.
  function paletteRgb(pal, t, out, o) {
    let k = typeof pal === "number" ? pal | 0 : PAL_INDEX.get(String(pal).toLowerCase());
    if (k === undefined || k < 0 || k >= PALETTES.length) k = 0;
    const st = PALETTES[k][1];
    let x = (t - Math.floor(t)) * 255;
    let j = 0;
    while (j + 4 < st.length && st[j + 4] < x) j += 4;
    const a = j, b = Math.min(j + 4, st.length - 4);
    const span = st[b] - st[a], f = span > 0 ? Math.max(0, Math.min(1, (x - st[a]) / span)) : 0;
    out[o] = (st[a + 1] + (st[b + 1] - st[a + 1]) * f) / 255;
    out[o + 1] = (st[a + 2] + (st[b + 2] - st[a + 2]) * f) / 255;
    out[o + 2] = (st[a + 3] + (st[b + 3] - st[a + 3]) * f) / 255;
  }

  // ---------------------------------------------------------------- helpers given to patterns
  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function hsvToRgb(h, s, v, out, o) {
    h = h - Math.floor(h);
    s = s < 0 ? 0 : s > 1 ? 1 : s; v = v < 0 ? 0 : v > 1 ? 1 : v;
    const i = Math.floor(h * 6), f = h * 6 - i, p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
    let r, g, b;
    switch (i % 6) { case 0: r = v; g = t; b = p; break; case 1: r = q; g = v; b = p; break; case 2: r = p; g = v; b = t; break;
      case 3: r = p; g = q; b = v; break; case 4: r = t; g = p; b = v; break; default: r = v; g = p; b = q; }
    out[o] = r; out[o + 1] = g; out[o + 2] = b;
  }

  function buildApi(state) {
    const leds = state.leds, N = state.N, rand = state.rand;
    const perm = new Uint8Array(512);
    for (let i = 0; i < 256; i++) perm[i] = i;
    for (let i = 255; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); const t = perm[i]; perm[i] = perm[j]; perm[j] = t; }
    for (let i = 0; i < 256; i++) perm[i + 256] = perm[i];
    const grad = i => (perm[i & 511] / 255) * 2 - 1;
    const fadeCurve = t => t * t * t * (t * (t * 6 - 15) + 10);
    const api = {
      N, leds, layout: state.layout, params: state.params, audio: state.audio, dial: state.dial, dial2: state.dial2, PI2: Math.PI * 2,
      time: 0,
      rgb(r, g, b) { const o = state.cur * 3; leds[o] = r; leds[o + 1] = g; leds[o + 2] = b; },
      hsv(h, s, v) { hsvToRgb(h, s, v, leds, state.cur * 3); },
      set(i, r, g, b) { i |= 0; if (i < 0 || i >= N) return; const o = i * 3; leds[o] = r; leds[o + 1] = g; leds[o + 2] = b; },
      setHSV(i, h, s, v) { i |= 0; if (i < 0 || i >= N) return; hsvToRgb(h, s, v, leds, i * 3); },
      add(i, r, g, b) { i |= 0; if (i < 0 || i >= N) return; const o = i * 3; leds[o] += r; leds[o + 1] += g; leds[o + 2] += b; },
      addHSV(i, h, s, v) { i |= 0; if (i < 0 || i >= N) return; const t = state.tmp; hsvToRgb(h, s, v, t, 0); const o = i * 3; leds[o] += t[0]; leds[o + 1] += t[1]; leds[o + 2] += t[2]; },
      palette(p, t, v) { const o = state.cur * 3; paletteRgb(p, t, leds, o); if (v !== undefined) { leds[o] *= v; leds[o + 1] *= v; leds[o + 2] *= v; } },
      setPalette(i, p, t, v) { i |= 0; if (i < 0 || i >= N) return; const o = i * 3; paletteRgb(p, t, leds, o); if (v !== undefined) { leds[o] *= v; leds[o + 1] *= v; leds[o + 2] *= v; } },
      addPalette(i, p, t, v) { i |= 0; if (i < 0 || i >= N) return; const tm = state.tmp; paletteRgb(p, t, tm, 0); const o = i * 3, k = v === undefined ? 1 : v; leds[o] += tm[0] * k; leds[o + 1] += tm[1] * k; leds[o + 2] += tm[2] * k; },
      PALETTES: PALETTES.map(p => p[0]),
      get(i, c) { i |= 0; if (i < 0 || i >= N) return 0; return leds[i * 3 + (c | 0)]; },
      fade(k) { for (let j = 0; j < leds.length; j++) leds[j] *= k; },
      clear() { leds.fill(0); },
      clamp: (v, lo, hi) => v < lo ? lo : v > hi ? hi : v,
      mix: (a, b, t) => a + (b - a) * t,
      smoothstep: (e0, e1, v) => { const t = Math.max(0, Math.min(1, (v - e0) / (e1 - e0))); return t * t * (3 - 2 * t); },
      wave: v => (Math.sin((v - Math.floor(v)) * Math.PI * 2) + 1) / 2,
      tri: v => { v -= Math.floor(v); return v < 0.5 ? v * 2 : 2 - v * 2; },
      noise(v) { const i = Math.floor(v), f = v - i, u = fadeCurve(f); return ((grad(i) * f + (grad(i + 1) * (f - 1) - grad(i) * f) * u) + 1) / 2; },
      random: () => rand(),
      randomInt: (a, b) => a + Math.floor(rand() * (b - a + 1)),
    };
    return api;
  }

  // The pattern's code runs inside this wrapper. The helpers arrive as plain local names; the
  // pattern's own functions (render, pixel, setup) are read back after its code has run.
  // Patterns that are played (toys) read two dials:
  //   dial.turn   clicks turned since the last frame (+ one way, - the other)      dial.pos   every click so far, added up
  //   dial2.turn, dial2.pos   the same for the second dial                        dial2.tap  true for the one frame it was pressed
  // The names are older than this feature, so a pattern that has its own variable called dial or dial2
  // keeps it: the engine's one is only handed over when the pattern doesn't declare the name itself.
  const INPUT_NAMES = ["dial", "dial2"];
  function stripComments(src) { return String(src).replace(/\/\*[\s\S]*?\*\//g, " ").replace(/(^|[^:'"`\\])\/\/[^\n]*/g, "$1 "); }
  function declares(body, name) { return new RegExp("\\b(?:let|const|var|function|class)\\s+" + name + "\\b|\\b(?:let|const|var)\\s+[^;=]*?,\\s*" + name + "\\b").test(body); }
  // Which dials a pattern reads: {dial, dial2, any}. (From its text; a pattern can't hide it.)
  function dialUse(text) {
    let body = String(text);
    const h = /^\s*\/\*\s*btlfx[\s\S]*?\*\//.exec(body);
    if (h) body = body.slice(h[0].length);
    body = stripComments(body);
    const use = n => !declares(body, n) && new RegExp("(^|[^.\\w$])" + n + "\\s*[.\\[]").test(body);
    const r = { dial: use("dial"), dial2: use("dial2") };
    r.any = r.dial || r.dial2;
    return r;
  }
  const NAMES = ["N", "leds", "layout", "params", "audio", "PI2", "rgb", "hsv", "set", "setHSV", "add", "addHSV", "get",
    "fade", "clear", "clamp", "mix", "smoothstep", "wave", "tri", "noise", "random", "randomInt",
    "palette", "setPalette", "addPalette", "PALETTES"];
  const PREAMBLE_LINES = 3;
  function wrapSource(body) {
    const plain = stripComments(body);
    const names = NAMES.concat(INPUT_NAMES.filter(n => !declares(plain, n)));
    return "\"use strict\";\nreturn function (api) { const {" + names.join(",") + "} = api; const now = () => api.time;\n" +
      "let __r = null;\n" + body +
      "\n;__r = { setup: typeof setup === \"function\" ? setup : null, render: typeof render === \"function\" ? render : null," +
      " pixel: typeof pixel === \"function\" ? pixel : null, frame: typeof frame === \"function\" ? frame : null }; return __r; };";
  }

  /* Make a running pattern.
   *   compileFn(src) must turn wrapSource() text into the factory function, in a safe place
   *   (the worker uses new Function inside a locked-down scope; Node uses vm with a timeout).
   * Returns { meta, frame(dt, t) -> Float32Array, setParams(obj), setAudio(obj) }. Throws on errors. */
  function instantiate(text, compileFn, opts) {
    opts = opts || {};
    const sc = staticCheck(text);
    if (!sc.ok) { const e = new Error(sc.errors[0]); e.errors = sc.errors; throw e; }
    const p = parse(text);
    const layout = opts.layout || makeLayout(opts.layoutKind || "strip", opts.N || 60);
    const N = layout.N;
    const state = {
      N, layout, leds: new Float32Array(N * 3), tmp: new Float32Array(3), cur: 0,
      rand: mulberry32(opts.seed == null ? 12345 : opts.seed),
      params: Object.assign(defaultParams(p.meta), opts.params || {}),
      audio: { level: 0, bass: 0, mid: 0, high: 0, beat: 0 },
      dial: { turn: 0, pos: 0 }, dial2: { turn: 0, pos: 0, tap: false },
    };
    const pend = { turn: 0, turn2: 0, tap2: false };      // what the dials did since the last frame
    const api = buildApi(state);
    const factory = compileFn(wrapSource(p.body));
    const fns = factory(api);
    if (!fns || (!fns.render && !fns.pixel)) throw new Error("A pattern needs a function render(dt, t) or function pixel(i, x, y)");
    if (fns.setup) fns.setup();
    const xs = layout.x, ys = layout.y;
    return {
      meta: p.meta, N, layout, leds: state.leds, mode: fns.render ? "render" : "pixel",
      dials: dialUse(text),
      frame(dt, t) {
        api.time = t;
        const d = state.dial, d2 = state.dial2;
        d.turn = pend.turn; d.pos += pend.turn; d2.turn = pend.turn2; d2.pos += pend.turn2; d2.tap = pend.tap2;
        pend.turn = 0; pend.turn2 = 0; pend.tap2 = false;
        if (fns.render) fns.render(dt, t);
        else if (fns.frame) fns.frame(dt, t);
        if (!fns.render) for (let i = 0; i < N; i++) { state.cur = i; fns.pixel(i, xs[i], ys[i]); }
        return state.leds;
      },
      setParams(obj) { for (const k in obj) if (Object.prototype.hasOwnProperty.call(state.params, k)) state.params[k] = obj[k]; },
      setAudio(obj) { Object.assign(state.audio, obj); },
      // {turn, turn2, tap2}: clicks are added up until the next frame; anything odd counts as nothing
      setInput(obj) {
        if (!obj) return;
        const n = v => (typeof v === "number" && v === v && v > -1000 && v < 1000) ? Math.round(v) : 0;
        pend.turn += n(obj.turn); pend.turn2 += n(obj.turn2); if (obj.tap2) pend.tap2 = true;
      },
    };
  }

  // Floats 0..1 -> bytes for the screen or the lights.
  function toBytes(leds, out) {
    out = out || new Uint8ClampedArray(leds.length);
    for (let i = 0; i < leds.length; i++) { const v = leds[i]; out[i] = v !== v ? 0 : v * 255 + 0.5; }
    return out;
  }

  // ---------------------------------------------------------------- measuring
  /* Meter watches frames for:
   *  - flashing: brightness swings of 10% or more, counted per second over the whole strip and over
   *    each quarter of it (WCAG's "three flashes" idea, adapted to a strip of lights)
   *  - power: estimated amps at full WLED brightness for WS2812-style LEDs (20 mA per colour channel
   *    at full, about 1 mA idle per LED). RGBW strips and brightness limits change the real number. */
  function Meter(N) {
    const ZONES = N >= 8 ? 4 : 1;
    const series = [];
    const reds = [];
    for (let z = 0; z <= ZONES; z++) { series.push({ ext: null, dir: 0, times: [] }); reds.push({ ext: null, dir: 0, times: [] }); }
    const lastL = new Float64Array(ZONES + 1).fill(-1);
    let t = 0, frames = 0, ampsSum = 0, ampsPeak = 0, flashPeak = 0, flashNow = 0, redPeak = 0, cuts = 0, lumSum = 0;
    // A "transition" is a swing of `step` or more against the last peak or dip.
    // Two transitions (up then down, or down then up) make one flash.
    function track(s, L, step) {
      if (s.ext === null) { s.ext = L; return; }
      if (s.dir > 0) {
        if (L > s.ext) s.ext = L;
        else if (s.ext - L >= step) { s.times.push(t); s.dir = -1; s.ext = L; }
      } else if (s.dir < 0) {
        if (L < s.ext) s.ext = L;
        else if (L - s.ext >= step) { s.times.push(t); s.dir = 1; s.ext = L; }
      } else if (Math.abs(L - s.ext) >= step) { s.times.push(t); s.dir = L > s.ext ? 1 : -1; s.ext = L; }
      while (s.times.length && s.times[0] <= t - 1) s.times.shift();
    }
    return {
      feed(leds, dt) {
        t += dt; frames++;
        let sum = 0, all = 0, allRed = 0;
        const zl = new Float64Array(ZONES), zn = new Float64Array(ZONES), zr = new Float64Array(ZONES);
        for (let i = 0; i < N; i++) {
          const r = Math.max(0, Math.min(1, leds[i * 3] || 0)), g = Math.max(0, Math.min(1, leds[i * 3 + 1] || 0)), b = Math.max(0, Math.min(1, leds[i * 3 + 2] || 0));
          sum += r + g + b;
          const L = 0.2126 * r + 0.7152 * g + 0.0722 * b;
          // Saturated red (red is at least 80% of the colour) flashes are riskier than other colours
          // (WCAG's red flash rule), even when the brightness barely changes, so red is tracked on its own.
          const red = r > 0 && r >= 0.8 * (r + g + b) ? r : 0;
          all += L; allRed += red;
          const z = Math.min(ZONES - 1, Math.floor(i * ZONES / N));
          zl[z] += L; zn[z]++; zr[z] += red;
        }
        const amps = sum * 0.02 + N * 0.001;
        ampsSum += amps; if (amps > ampsPeak) ampsPeak = amps;
        lumSum += all / N;
        // Hard cuts: a big area snapping between bright and dark in one frame. Not a strobe if it's
        // slow, but harsh on the eyes; a fade is gentler. Counted once per frame.
        let cut = false;
        for (let z = 0; z <= ZONES; z++) {
          const L = z === 0 ? all / N : (zn[z - 1] ? zl[z - 1] / zn[z - 1] : 0);
          if (lastL[z] >= 0 && Math.abs(L - lastL[z]) >= 0.35 && Math.min(L, lastL[z]) <= 0.05) cut = true;
          lastL[z] = L;
          track(series[z], L, 0.1);
          track(reds[z], z === 0 ? allRed / N : (zn[z - 1] ? zr[z - 1] / zn[z - 1] : 0), 0.2);
        }
        if (cut && frames > 1) cuts++;
        flashNow = 0;
        let redNow = 0;
        for (const s of series) flashNow = Math.max(flashNow, s.times.length / 2);
        for (const s of reds) redNow = Math.max(redNow, s.times.length / 2);
        if (t > 0.5 && redNow > redPeak) redPeak = redNow;
        flashNow = Math.max(flashNow, redNow);
        if (t > 0.5 && flashNow > flashPeak) flashPeak = flashNow;
        return { amps, flash: flashNow };
      },
      report() {
        return { seconds: +t.toFixed(2), frames, ampsAvg: frames ? ampsSum / frames : 0, ampsPeak, flashPerSec: flashPeak, redFlashPerSec: redPeak, hardCuts: cuts, brightnessAvg: frames ? lumSum / frames : 0 };
      },
    };
  }

  /* Full check used by the vetting tool, CI and the "Check this pattern" button.
   * Runs the pattern headless for `seconds` at `fps` on N LEDs and reports problems. */
  // A pair of pretend hands for checking a played pattern: slow turns, a fast spin each way, flicks, a
  // rest, and the second dial turned and pressed. The same every time, so results repeat.
  function testHands(f, fps) {
    const t = f / fps, ph = t % 10, o = { turn: 0, turn2: 0, tap2: false };
    const every = (hz) => Math.floor(t * hz) !== Math.floor((t - 1 / fps) * hz);
    if (ph < 2) { if (every(4)) o.turn = 1; }
    else if (ph < 3) { if (every(25)) o.turn = 1; }
    else if (ph < 4) { if (every(25)) o.turn = -1; }
    else if (ph < 5.5) { if (every(2)) o.turn = (Math.floor(t * 2) % 2) ? 6 : -6; }
    else if (ph < 7) { /* hands off */ }
    else if (ph < 8.5) { if (every(6)) o.turn2 = (ph < 7.75) ? 1 : -1; }
    else { if (every(1)) o.tap2 = true; if (every(5)) o.turn = -1; }
    return o;
  }
  // ---------------------------------------------------------------- what it looks like
  // Watches a pattern play and says, in a fixed set of plain words, what the lights do: how much of the
  // strip is lit, whether things move and which way, sparkles, trails, pulsing, and the colours. The
  // library's search and its catalogue use these, so every pattern is described the same way whatever
  // its author wrote. Fed the same frames as the Meter (floats 0 to 1, in LED order along the strip).
  const LOOK_WORDS = ["fills the strip", "a few lights", "still", "slow", "fast", "travels", "back and forth", "sparkles", "leaves a trail", "pulses", "changes colour", "rainbow"];
  const COLOUR_NAMES = ["red", "orange", "yellow", "green", "green", "green", "cyan", "blue", "blue", "purple", "pink", "pink"];   // twelve slices of the colour wheel
  function Looker(N) {
    const prev = new Float32Array(N), v = new Float32Array(N), peak = new Uint8Array(N), wasPeak = new Uint8Array(N);
    const hueAll = new Float64Array(12), hueWin = new Float64Array(12), winTop = [];
    let frames = 0, t = 0, winT = 0, white = 0, colour = 0;
    let cov = 0, motion = 0, right = 0, left = 0, sparks = 0, trails = 0, sparse = 0, bSum = 0, bSq = 0, spread = 0;
    return {
      feed(leds, dt) {
        let lit = 0, B = 0, head = 0, change = 0, spikes = 0;
        const hueNow = new Float64Array(12);
        for (let i = 0; i < N; i++) {
          const r = Math.max(0, Math.min(1, leds[i * 3] || 0)), g = Math.max(0, Math.min(1, leds[i * 3 + 1] || 0)), b = Math.max(0, Math.min(1, leds[i * 3 + 2] || 0));
          const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
          v[i] = mx; B += mx;
          if (mx > 0.06) lit++;
          if (mx > v[head]) head = i;
          if (mx > 0.06) {
            if (mx - mn < mx * 0.25) white += mx;
            else {
              const d = mx - mn, h = mx === r ? ((g - b) / d + 6) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;   // 0 to 6 round the wheel
              const bin = Math.floor(((h * 2 + 0.5) % 12 + 12) % 12);
              hueAll[bin] += mx; hueWin[bin] += mx; hueNow[bin] += mx; colour += mx;
            }
          }
        }
        B /= N; cov += lit / N; bSum += B; bSq += B * B;
        // how many slices of the colour wheel are on the strip at this moment (a rainbow has many at once)
        let nowTotal = 0, nowBins = 0; for (let k = 0; k < 12; k++) nowTotal += hueNow[k];
        if (nowTotal > 0) { for (let k = 0; k < 12; k++) if (hueNow[k] > nowTotal * 0.06) nowBins++; spread += nowBins; }
        if (frames > 0) {
          // movement: how much changed, and whether the picture is the last one slid along (and which way)
          const err = new Float64Array(9);
          for (let i = 4; i < N - 4; i++) {
            const d0 = Math.abs(v[i] - prev[i]); change += d0;
            // a sparkle: one small point of light, dark either side, appearing where there wasn't one a
            // moment ago (a dot that just moved along one LED doesn't count)
            peak[i] = v[i] > 0.15 && v[i] >= v[i - 1] && v[i] >= v[i + 1] && v[i - 2] < v[i] * 0.5 && v[i + 2] < v[i] * 0.5 ? 1 : 0;
            if (peak[i]) { let near = 0; for (let k = Math.max(0, i - 8); k <= i + 8 && k < N; k++) near |= wasPeak[k]; if (!near) spikes++; }
            for (let k = -4; k <= 4; k++) err[k + 4] += Math.abs(v[i] - prev[i - k]);
          }
          motion += change / N / (B + 0.02);
          let best = 4; for (let k = 0; k < 9; k++) if (err[k] < err[best]) best = k;
          if (best !== 4 && err[best] < err[4] * 0.75 && change / N > 0.0015) { if (best > 4) right++; else left++; }
          sparks += spikes / N;
          // a trail: from the brightest LED, light that fades away a long way on one side and stops short on the other
          if (lit / N < 0.5 && v[head] > 0.2) {
            sparse++;
            let a = 0, b2 = 0;
            for (let j = head - 1; j >= 0 && v[j] > 0.03 && v[j] <= v[j + 1] + 0.03; j--) a++;
            for (let j = head + 1; j < N && v[j] > 0.03 && v[j] <= v[j - 1] + 0.03; j++) b2++;
            if (Math.max(a, b2) >= 6 && Math.max(a, b2) >= 2.5 * (Math.min(a, b2) + 1)) trails++;
          }
        }
        prev.set(v); wasPeak.set(peak); frames++; t += dt; winT += dt;
        if (winT >= 1) {                       // once a second: the main colour of that second
          let top = -1, sum = 0; for (let k = 0; k < 12; k++) { sum += hueWin[k]; if (top < 0 || hueWin[k] > hueWin[top]) top = k; }
          if (sum > 0) winTop.push(top);
          hueWin.fill(0); winT = 0;
        }
      },
      report() {
        const n = Math.max(1, frames - 1), tags = [], colours = [];
        const coverage = cov / Math.max(1, frames), move = motion / n, moving = (right + left) / n;
        const mean = bSum / Math.max(1, frames), sd = Math.sqrt(Math.max(0, bSq / Math.max(1, frames) - mean * mean));
        if (mean < 0.002) return { tags: [], colours: [], coverage: 0, motion: 0 };
        if (coverage > 0.85) tags.push("fills the strip"); else if (coverage < 0.12) tags.push("a few lights");
        if (move < 0.004) tags.push("still"); else if (move < 0.03) tags.push("slow"); else if (move > 0.15) tags.push("fast");
        if (moving > 0.3) {
          const lead = Math.max(right, left) / (right + left);
          tags.push(lead > 0.8 ? "travels" : "back and forth");
        }
        const sparkRate = t > 0 ? sparks / t : 0;          // new points of light, per LED, per second
        if (sparkRate > 0.006) tags.push("sparkles");
        if (moving > 0.3 && sparse > n * 0.3 && trails > sparse * 0.3) tags.push("leaves a trail");
        if (mean > 0 && sd / mean > 0.25 && moving <= 0.3) tags.push("pulses");
        // colours: slices holding a fair share of the light, by name, strongest first
        const total = colour + white, share = new Map();
        for (let k = 0; k < 12; k++) if (hueAll[k] > 0) share.set(COLOUR_NAMES[k], (share.get(COLOUR_NAMES[k]) || 0) + hueAll[k]);
        if (white > 0) share.set("white", white);
        [...share.entries()].sort((a, b) => b[1] - a[1]).forEach(([name, w]) => { if (total > 0 && w / total > 0.1) colours.push(name); });
        const atOnce = spread / Math.max(1, frames);
        if (atOnce >= 4.5) tags.push("rainbow");
        else if (new Set(winTop).size >= 3) tags.push("changes colour");   // one or two colours at a time, but the main one moves round the wheel
        return { tags, colours, coverage: +coverage.toFixed(3), motion: +move.toFixed(4), sparkle: +sparkRate.toFixed(4) };
      },
    };
  }

  function check(text, compileFn, opts) {
    opts = Object.assign({ N: 300, seconds: 20, fps: 30, maxFrameMs: 25, now: () => Date.now() }, opts || {});
    const sc = staticCheck(text);
    // errors: rules (broken, unsafe code, frozen, too slow): the pattern can't be used.
    // cautions: safety guidelines (flashing, red flashing, hard cuts): allowed, but labelled, and the
    // page never starts a flashing pattern without the viewer choosing to.
    const report = { ok: false, errors: sc.errors.slice(), warnings: sc.warnings.slice(), cautions: [], flashing: false, meta: sc.meta, stats: null, engine: VERSION };
    if (!sc.ok) return report;
    let inst;
    try { inst = instantiate(text, compileFn, { N: opts.N, layoutKind: opts.layoutKind, seed: opts.seed }); }
    catch (e) { report.errors.push("Couldn't start: " + e.message); return report; }
    const meter = Meter(inst.N), looker = Looker(inst.N), dt = 1 / opts.fps, frames = Math.round(opts.seconds * opts.fps);
    let slowest = 0, total = 0, nan = false;
    const beat = 60 / 120;
    const played = inst.dials.any;
    report.dials = inst.dials;
    for (let f = 0; f < frames; f++) {
      const t = f * dt, ph = (t % beat) / beat;
      if (played) inst.setInput(testHands(f, opts.fps));
      inst.setAudio({ beat: ph < dt / beat ? 1 : 0, bass: Math.exp(-ph * 6), mid: 0.5 + 0.3 * Math.sin(t * 3), high: 0.3, level: 0.4 + 0.4 * Math.exp(-ph * 6) });
      const t0 = opts.now();
      let leds;
      try { leds = inst.frame(dt, t); } catch (e) { report.errors.push("Error at " + t.toFixed(2) + " s: " + e.message); return report; }
      const ms = opts.now() - t0;
      total += ms; if (ms > slowest) slowest = ms;
      if (!nan) for (let i = 0; i < leds.length; i++) if (leds[i] !== leds[i]) { nan = true; break; }
      meter.feed(leds, dt); looker.feed(leds, dt);
    }
    const st = meter.report();
    report.looks = looker.report();           // what it looks like, in the library's fixed words
    st.msAvg = frames ? total / frames : 0; st.msPeak = slowest; st.N = inst.N; st.watts = st.ampsAvg * 5;
    report.stats = st;
    if (nan) report.warnings.push("Some colours came out as NaN (shown as off)");
    report.flashing = st.flashPerSec > 3 || st.redFlashPerSec > 3;
    if (st.redFlashPerSec > 3) report.cautions.push("Red flashes " + st.redFlashPerSec.toFixed(1) + " times a second. Deep red flashing is the riskiest kind for people with photosensitive epilepsy (guideline: 3 or fewer)");
    else if (st.flashPerSec > 3) report.cautions.push("Flashes " + st.flashPerSec.toFixed(1) + " times a second. Flashing this fast can trigger seizures in people with photosensitive epilepsy (guideline: 3 or fewer)");
    else if (st.flashPerSec > 2) report.cautions.push("Flashes " + st.flashPerSec.toFixed(1) + " times a second, close to the guideline of 3");
    if (st.msAvg > opts.maxFrameMs) report.errors.push("Too slow: " + st.msAvg.toFixed(1) + " ms a frame on " + inst.N + " LEDs");
    else if (st.msPeak > opts.maxFrameMs * 4) report.warnings.push("Some frames were slow (" + st.msPeak.toFixed(0) + " ms)");
    if (st.brightnessAvg < 0.002) report.warnings.push("Almost completely dark");
    if (st.hardCuts > 0) report.cautions.push("Snaps between bright and dark " + st.hardCuts + (st.hardCuts === 1 ? " time" : " times") + " in " + opts.seconds + " seconds. A quick fade is easier on the eyes, especially for people who get migraines");
    report.ok = report.errors.length === 0;
    return report;
  }

  // ---------------------------------------------------------------- share links
  // Pattern text <-> URL-safe text. Uses deflate when the platform has CompressionStream.
  function b64url(bytes) {
    let s = "";
    for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
    const b = typeof btoa === "function" ? btoa(s) : Buffer.from(s, "binary").toString("base64");
    return b.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }
  function unb64url(str) {
    str = str.replace(/-/g, "+").replace(/_/g, "/");
    while (str.length % 4) str += "=";
    const s = typeof atob === "function" ? atob(str) : Buffer.from(str, "base64").toString("binary");
    const out = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
    return out;
  }
  async function pipe(bytes, stream) {
    const r = new Response(new Blob([bytes]).stream().pipeThrough(stream));
    return new Uint8Array(await r.arrayBuffer());
  }
  async function encodeShare(text) {
    const raw = new TextEncoder().encode(text);
    if (typeof CompressionStream === "function") return "z" + b64url(await pipe(raw, new CompressionStream("deflate-raw")));
    return "t" + b64url(raw);
  }
  async function decodeShare(code) {
    if (!code || code.length > 60000) throw new Error("Link is empty or too long");
    const kind = code[0], bytes = unb64url(code.slice(1));
    if (kind === "z") return new TextDecoder().decode(await pipe(bytes, new DecompressionStream("deflate-raw")));
    if (kind === "t") return new TextDecoder().decode(bytes);
    throw new Error("Not a BTL pattern link");
  }

  const API = { VERSION, FORMAT, PALETTES, paletteRgb, MAX_BYTES, MAX_LEDS, BANNED, PREAMBLE_LINES, parse, setMeta, validateMeta, badWords, slugify, TAGS, MAX_TAGS, defaultParams, staticCheck, stripCode,
    makeLayout, instantiate, wrapSource, dialUse, testHands, toBytes, Meter, Looker, LOOK_WORDS, check, encodeShare, decodeShare, hsvToRgb, mulberry32 };
  root.BTLFX = API;
  if (typeof module !== "undefined" && module.exports) module.exports = API;
})(typeof self !== "undefined" ? self : globalThis);
