/* BTL Patterns: page side of the sandbox.
 * Starts one worker per running pattern, feeds it frames, and kills it if it stops answering.
 * The worker is built from a Blob so it inherits this page's Content-Security-Policy. */
(function (root) {
  "use strict";
  const log = (lvl, msg, data) => root.BTLLog ? root.BTLLog.add(lvl, msg, data) : console.log("[BTL-FX]", lvl, msg, data || "");
  let urlPromise = null;

  function workerURL() {
    if (!urlPromise) {
      urlPromise = Promise.all(["engine/btlfx-core.js", "engine/btlfx-worker.js"].map(u => fetch(u, { cache: "no-cache" }).then(r => {
        if (!r.ok) throw new Error(u + " " + r.status);
        return r.text();
      }))).then(([core, worker]) => {
        log("info", "Sandbox worker built", { coreBytes: core.length, workerBytes: worker.length });
        return URL.createObjectURL(new Blob([core, "\n;\n", worker], { type: "text/javascript" }));
      }).catch(e => {
        log("warn", "Couldn't build the sandbox from files, loading it directly", e.message);
        return "engine/btlfx-worker.js";
      });
    }
    return urlPromise;
  }

  let nextId = 1;
  class Runner {
    constructor(name) {
      this.name = name || "pattern";
      this.worker = null; this.busy = false; this.dead = false; this.pending = null; this.meta = null;
      this.onError = null; this.lastMs = 0; this.frameId = 0; this.N = 0;
    }
    async load(text, opts) {
      opts = opts || {};
      this.stop();
      this.dead = false;
      const url = await workerURL();
      const w = new Worker(url);
      this.worker = w;
      const started = performance.now();
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => { this.kill("didn't start within 3 seconds"); reject(new Error("Pattern didn't start within 3 seconds")); }, 3000);
        w.onmessage = (ev) => {
          const m = ev.data || {};
          if (m.type === "ready") {
            clearTimeout(timer);
            this.meta = m.meta; this.N = m.N; this.mode = m.mode; this.dials = m.dials || { any: false };
            log("info", "Started " + this.name, { N: m.N, mode: m.mode, ms: Math.round(performance.now() - started) });
            w.onmessage = (e2) => this._msg(e2.data || {});
            resolve(m);
          } else if (m.type === "error") {
            clearTimeout(timer);
            log("error", this.name + ": " + m.message, { stage: m.stage, line: m.line });
            this.kill(null);
            const err = new Error(m.message); err.line = m.line; err.errors = m.errors;
            reject(err);
          }
        };
        w.onerror = (e) => { clearTimeout(timer); log("error", this.name + " worker error", e.message); this.kill(null); reject(new Error(e.message || "Worker error")); };
        w.postMessage({ type: "load", text, N: opts.N || 60, layoutKind: opts.layoutKind || "strip", params: opts.params || {}, seed: opts.seed, warmup: opts.warmup || 0 });
      });
    }
    _msg(m) {
      if (m.type === "frame" && this.pending && m.id === this.pending.id) {
        clearTimeout(this.pending.timer);
        const p = this.pending; this.pending = null; this.busy = false; this.lastMs = m.ms;
        p.resolve(m.bytes);
      } else if (m.type === "error") {
        log("error", this.name + ": " + m.message, { stage: m.stage, line: m.line });
        if (this.pending) { clearTimeout(this.pending.timer); const p = this.pending; this.pending = null; this.busy = false; p.reject(Object.assign(new Error(m.message), { line: m.line })); }
        if (this.onError) this.onError(m);
      }
    }
    // Ask for one frame. Resolves with RGB bytes. A pattern that takes over 500 ms is stopped.
    frame(dt, t, audio) {
      if (!this.worker || this.dead) return Promise.reject(new Error("not running"));
      if (this.busy) return null;
      this.busy = true;
      const id = ++this.frameId;
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          this.kill("froze (no frame for 500 ms)");
          reject(new Error("Pattern froze and was stopped"));
        }, 500);
        this.pending = { id, resolve, reject, timer };
        const inp = this.inp; this.inp = null;       // what the dials did since the last frame goes with this one
        this.worker.postMessage({ type: "frame", id, dt, t, audio, input: inp });
      });
    }
    setParams(params) { if (this.worker) this.worker.postMessage({ type: "params", params }); }
    // The dials, for patterns that are played. Clicks add up until the next frame is asked for.
    turn(n) { const i = this.inp || (this.inp = { turn: 0, turn2: 0, tap2: false }); i.turn += n; }
    turn2(n) { const i = this.inp || (this.inp = { turn: 0, turn2: 0, tap2: false }); i.turn2 += n; }
    tap2() { const i = this.inp || (this.inp = { turn: 0, turn2: 0, tap2: false }); i.tap2 = true; }
    kill(reason) {
      if (reason) { log("warn", this.name + " stopped: " + reason); if (this.onError) this.onError({ message: "Stopped: " + reason }); }
      this.dead = true;
      this.stop();
    }
    stop() {
      if (this.pending) { clearTimeout(this.pending.timer); this.pending = null; }
      this.busy = false;
      if (this.worker) { this.worker.terminate(); this.worker = null; }
    }
  }

  // Full safety check in a throwaway worker (static scan + a headless run measuring flashes, power, speed).
  async function checkText(text, opts) {
    opts = opts || {};
    const url = await workerURL();
    const w = new Worker(url);
    const t0 = performance.now();
    try {
      return await new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error("Check took over 20 seconds: the pattern is far too slow or froze")), 20000);
        w.onmessage = (ev) => {
          const m = ev.data || {};
          if (m.type === "report") { clearTimeout(timer); resolve(m.report); }
          else if (m.type === "error") { clearTimeout(timer); resolve({ ok: false, errors: [m.message], warnings: [], stats: null }); }
        };
        w.onerror = (e) => { clearTimeout(timer); reject(new Error(e.message || "Worker error")); };
        w.postMessage({ type: "check", text, N: opts.N || 300, seconds: opts.seconds || 20, fps: opts.fps || 30 });
      });
    } finally {
      w.terminate();
      log("info", "Check finished", { ms: Math.round(performance.now() - t0) });
    }
  }

  root.BTLHost = { Runner, checkText, workerURL };
})(window);
