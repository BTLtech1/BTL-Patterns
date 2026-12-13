/* BTL Patterns player: no page of its own. The BTL Macropad's settings page loads player.html in a
 * hidden frame when the website sends it a pattern ("Play on my lights"). The pattern runs here, sealed
 * off in a worker as everywhere else, and each frame goes to the pad's page by postMessage; that page
 * passes it to the pad, and the pad on to the WLED lights. This page is https and the pad is http on a
 * home network, so it can't reach the pad (or anything else) itself.
 *
 * Messages (all with btlfx: 1)
 *   pad page -> player: play {route, ok}  route = "/p/<id>", "/s/<code>" or "/l/<seconds>/<id>,<id>,...";
 *                       ok = the viewer already agreed to flashing patterns
 *                       pad {len}  next  stop  stopped {why}
 *                       compile {route, ok}  one pattern ("/p/..." or "/s/..."), to store on the pad
 *   player -> pad page: hello  start  frame {rgb}  stop  now {name, idx, of}  ask {name}  error {why}
 *                       compiled {id, name, file}  file = the board file (.btlp bytes) for the pad to keep
 *                       asksave {name}  it flashes: the pad page asks, then sends compile again with ok
 */
(function () {
  "use strict";
  const BT = window.BTLFX, Host = window.BTLHost;
  const say = (m, transfer) => { try { window.parent.postMessage(Object.assign({ btlfx: 1 }, m), "*", transfer || []); } catch (e) {} };
  const log = (lvl, msg, data) => window.BTLLog ? window.BTLLog.add(lvl, msg, data) : console.log("[BTL player]", msg, data || "");
  if (window.parent === window) { document.body.textContent = "This page is used by the BTL Macropad's settings page."; return; }

  let len = 60, list = [], idx = -1, secs = 60, runner = null, timer = null, listTimer = null, t = 0, last = 0, busy = false;
  const P = { beat: 0, bass: 0, mid: 0.5, high: 0.3, level: 0.4 };
  function audio(tt) {   // music patterns get a steady demo beat (the pad has no microphone)
    const beat = 0.5, ph = (tt % beat) / beat;
    P.beat = ph < 0.06 ? 1 : 0; P.bass = Math.exp(-ph * 6); P.mid = 0.5 + 0.3 * Math.sin(tt * 3); P.level = 0.4 + 0.4 * Math.exp(-ph * 6);
    return P;
  }

  async function library() {
    const idx = await fetch("library/index.json", { cache: "no-cache" }).then(r => { if (!r.ok) throw new Error("index.json " + r.status); return r.json(); });
    return idx.patterns;
  }
  async function loadItem(entry) {
    const text = await fetch("library/" + encodeURIComponent(entry.file), { cache: "no-cache" }).then(r => { if (!r.ok) throw new Error(entry.file + " " + r.status); return r.text(); });
    const p = BT.parse(text);
    if (!p.meta) throw new Error(entry.file + ": " + p.errors.join("; "));
    return { text, meta: p.meta, flashing: !!entry.flashing, checked: true };
  }

  async function resolve(route) {
    let m;
    if ((m = /^\/p\/([a-z0-9-]+)$/.exec(route))) {
      const e = (await library()).find(x => x.file === m[1] + ".btlfx");
      if (!e) throw new Error("No pattern called " + m[1]);
      return { items: [await loadItem(e)], secs: 60 };
    }
    if ((m = /^\/l\/(\d+)\/([a-z0-9,-]+)$/.exec(route))) {
      const lib = await library(), out = [];
      for (const id of m[2].split(",").slice(0, 100)) { const e = lib.find(x => x.file === id + ".btlfx"); if (e) out.push(await loadItem(e)); }
      if (!out.length) throw new Error("This playlist is empty");
      return { items: out, secs: Math.max(10, Math.min(3600, +m[1])) };
    }
    if ((m = /^\/s\/([A-Za-z0-9_-]+)$/.exec(route))) {
      const text = await BT.decodeShare(m[1]);
      const r = await Host.checkText(text, { N: 300, seconds: 20 });   // shared, so not reviewed: check it first
      if (!r.ok) throw new Error("This pattern didn't pass its checks: " + r.errors.join("; "));
      return { items: [{ text, meta: r.meta || BT.parse(text).meta, flashing: !!r.flashing }], secs: 60 };
    }
    throw new Error("Unknown link");
  }

  function stop(tell) {
    clearInterval(timer); clearTimeout(listTimer); timer = null; busy = false;
    if (runner) { runner.stop(); runner = null; if (tell) say({ type: "stop" }); }
  }
  async function playItem(k) {
    stop(false);
    idx = k;
    const it = list[idx];
    const r = new Host.Runner("lights");
    runner = r; t = 0; last = 0;
    r.onError = (m) => { if (runner !== r) return; if (list.length > 1) next(); else { stop(true); say({ type: "error", why: "Stopped: " + (m.message || "error") }); } };
    try { await r.load(it.text, { N: len, layoutKind: "strip", params: BT.defaultParams(it.meta), seed: 7 }); }
    catch (e) { if (list.length > 1) { setTimeout(next, 500); return; } say({ type: "error", why: "Couldn't start it: " + e.message }); return; }
    if (runner !== r) return;
    say({ type: "start" });
    say({ type: "now", name: it.meta.name, idx: idx + 1, of: list.length, dials: r.dials ? (r.dials.dial ? 1 : 0) | (r.dials.dial2 ? 2 : 0) : 0 });   // dials: it's played (1 = reads the dial, 2 = the second dial), so send them here as "input"
    timer = setInterval(tick, 33);   // setInterval, not requestAnimationFrame: this frame is never visible
    if (list.length > 1) listTimer = setTimeout(next, secs * 1000);
  }
  function next() { if (list.length) playItem((idx + 1) % list.length); }
  async function tick() {
    const r = runner;
    if (!r || busy) return;
    const now = performance.now(), dt = Math.min(0.1, last ? (now - last) / 1000 : 1 / 30);
    last = now;
    const p = r.frame(dt, t, audio(t));
    if (!p) return;
    t += dt; busy = true;
    try { const bytes = await p; if (runner === r) say({ type: "frame", rgb: bytes }, [bytes.buffer]); } catch (e) { /* onError */ }
    busy = false;
  }

  window.addEventListener("message", async (ev) => {
    if (ev.source !== window.parent) return;
    const m = ev.data || {};
    if (!m.btlfx) return;
    if (m.type === "pad") {
      const n = Math.max(1, Math.min(2048, m.len | 0 || 60));
      if (n !== len) { len = n; if (runner) playItem(idx); }
    } else if (m.type === "play") {
      stop(false);
      try {
        const got = await resolve(String(m.route || ""));
        const flashing = got.items.filter(i => i.flashing);
        let items = got.items;
        if (flashing.length && !m.ok) {
          if (flashing.length === items.length) { say({ type: "ask", name: items.length === 1 ? items[0].meta.name : items.length + " patterns" }); return; }
          items = items.filter(i => !i.flashing);   // a playlist: skip the flashing ones unless agreed
        }
        list = items; secs = got.secs;
        log("info", "Playing on the lights", { patterns: list.length, secs, len });
        playItem(0);
      } catch (e) { say({ type: "error", why: e.message }); }
    } else if (m.type === "compile") {
      try {
        const got = await resolve(String(m.route || ""));
        if (got.items.length !== 1) throw new Error("Save one pattern at a time");
        const it = got.items[0];
        if (it.flashing && !m.ok) { say({ type: "asksave", name: it.meta.name }); return; }
        const { boardFile } = await import("./board/btlc.mjs");
        const p = BT.parse(it.text);
        const f = boardFile(p.body, p.headerLines, it.meta, BT.defaultParams(it.meta), it.flashing);
        if (!f.ok) throw new Error(it.meta.name + " can't run on a board yet (line " + f.errors[0].line + ": " + f.errors[0].msg + ")");
        log("info", "Board file made for the pad", { id: it.meta.id, bytes: f.file.length });
        say({ type: "compiled", id: it.meta.id, name: it.meta.name, file: f.file }, [f.file.buffer]);
      } catch (e) { say({ type: "error", why: e.message }); }
    } else if (m.type === "input") {
      // the pad's dials (or the dials on the pad's page) for a played pattern: {turn, turn2, tap2}
      const n = v => (typeof v === "number" && v === v) ? Math.max(-200, Math.min(200, Math.round(v))) : 0;
      if (runner) { const a = n(m.turn), b = n(m.turn2); if (a) runner.turn(a); if (b) runner.turn2(b); if (m.tap2) runner.tap2(); }
    } else if (m.type === "next") next();
    else if (m.type === "stop") { stop(false); list = []; }
    else if (m.type === "stopped") { stop(false); list = []; }
  });
  say({ type: "hello" });
})();
