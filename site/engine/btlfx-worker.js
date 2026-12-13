/* BTL Patterns: the sandbox a pattern runs in.
 *
 * Each running pattern gets its own Web Worker. Before any pattern code is touched, everything a
 * pattern could use to reach the outside world is removed from this worker (network, storage,
 * loading more scripts, starting other workers). The page also sets a Content-Security-Policy that
 * only allows connections back to this site. The pattern only ever gets numbers in and hands colour
 * numbers back. If it hangs, the page notices and kills the worker.
 *
 * Messages in:  {type:"load", text, N, layoutKind, params, seed}
 *               {type:"frame", id, dt, t, audio, input}   {type:"params", params}      (input: {turn, turn2, tap2}, the dials since the last frame)
 *               {type:"check", text, N, seconds, fps}
 * Messages out: {type:"ready", meta, mode, N} {type:"frame", id, bytes, ms} {type:"report", report}
 *               {type:"error", stage, message, line}
 */
"use strict";
if (!self.BTLFX) importScripts("btlfx-core.js");   // the page usually builds this worker with the core already inside

const BT = self.BTLFX;
const send = self.postMessage.bind(self);
const perf = self.performance;
const now = () => perf.now();
let inst = null;

// ---- lock the worker down before any pattern code exists ----
const SEED_RAND = BT.mulberry32(1);
Math.random = () => SEED_RAND();   // patterns stay repeatable (use random() for a seeded stream)
for (const k of ["fetch", "XMLHttpRequest", "WebSocket", "EventSource", "importScripts", "indexedDB", "caches",
  "BroadcastChannel", "Worker", "SharedWorker", "WebTransport", "RTCPeerConnection", "Notification",
  "requestAnimationFrame", "setTimeout", "setInterval", "queueMicrotask", "close", "postMessage", "navigator", "location",
  "crypto", "performance", "fonts", "storage", "cookieStore", "FileReader", "Request", "Response"]) {
  try { Object.defineProperty(self, k, { value: undefined, writable: false, configurable: false }); } catch (e) { /* not on this browser */ }
}

// The pattern's wrapper is built with Function inside this already-locked worker. Common global names
// are passed in as undefined so even a careless pattern can't name them.
const SHADOW = ["globalThis", "self", "window", "document", "fetch", "XMLHttpRequest", "WebSocket", "importScripts",
  "postMessage", "navigator", "location", "indexedDB", "caches", "close", "onmessage", "addEventListener"];
const MakeFn = Function;
function compile(src) { return MakeFn.apply(null, SHADOW.concat([src]))(); }

// Best-effort line number of an error inside the pattern (for the editor).
function lineOf(err, headerLines) {
  const m = /<anonymous>:(\d+):\d+/.exec(String(err && err.stack || ""));
  if (!m) return null;
  // Function() adds 2 lines of its own before the body; the wrapper adds PREAMBLE_LINES more.
  const n = +m[1] - 2 - BT.PREAMBLE_LINES + (headerLines || 0);
  return n > 0 ? n : null;
}

let headerLines = 0;
self.addEventListener("message", (ev) => {
  const m = ev.data || {};
  try {
    if (m.type === "load") {
      const p = BT.parse(m.text);
      headerLines = p.headerLines || 0;
      const layout = BT.makeLayout(m.layoutKind || "strip", m.N || 60);
      inst = BT.instantiate(m.text, compile, { layout, params: m.params, seed: m.seed });
      // run ahead silently so a preview opens mid-action (sand already piled, etc.)
      const warm = Math.min(60, Math.max(0, m.warmup || 0)), dt = 1 / 30;
      for (let k = 0; k < warm * 30; k++) inst.frame(dt, k * dt);
      send({ type: "ready", meta: inst.meta, mode: inst.mode, N: inst.N, dials: inst.dials });
    } else if (m.type === "params") {
      if (inst) inst.setParams(m.params || {});
    } else if (m.type === "frame") {
      if (!inst) return;
      if (m.audio) inst.setAudio(m.audio);
      if (m.input) inst.setInput(m.input);
      const t0 = now();
      const leds = inst.frame(m.dt, m.t);
      const ms = now() - t0;
      const bytes = BT.toBytes(leds);
      send({ type: "frame", id: m.id, bytes, ms }, [bytes.buffer]);
    } else if (m.type === "check") {
      const report = BT.check(m.text, compile, { N: m.N || 300, seconds: m.seconds || 20, fps: m.fps || 30, now });
      send({ type: "report", report });
    }
  } catch (e) {
    send({ type: "error", stage: m.type, message: String(e && e.message || e), errors: e && e.errors, line: lineOf(e, headerLines) });
  }
});
send({ type: "hello", engine: BT.VERSION });
