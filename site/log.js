/* BTL Patterns: troubleshooting log.
 * Keeps the last 400 events (engine starts, errors, checks, timings) in memory and mirrors them to
 * the browser console with a [BTL] prefix. The "Log" button in the footer shows them and can copy
 * them, so a problem report can include exactly what happened. Nothing is sent anywhere. */
(function (root) {
  "use strict";
  const MAX = 400;
  const entries = [];
  const listeners = new Set();
  const t0 = performance.now();
  function add(level, msg, data) {
    const e = { t: +((performance.now() - t0) / 1000).toFixed(3), level, msg: String(msg) };
    if (data !== undefined) {
      try { e.data = JSON.parse(JSON.stringify(data)); } catch (err) { e.data = String(data); }
    }
    entries.push(e);
    if (entries.length > MAX) entries.shift();
    const fn = level === "error" ? console.error : level === "warn" ? console.warn : console.log;
    fn.call(console, "[BTL]", e.t.toFixed(2) + "s", msg, data === undefined ? "" : data);
    listeners.forEach(l => { try { l(e); } catch (err) { /* ignore */ } });
  }
  function text() {
    const head = "BTL Patterns log · " + new Date().toISOString() + " · " + navigator.userAgent + "\n";
    return head + entries.map(e => e.t.toFixed(3).padStart(9) + "  " + e.level.padEnd(5) + "  " + e.msg + (e.data !== undefined ? "  " + JSON.stringify(e.data) : "")).join("\n");
  }
  root.addEventListener("error", ev => add("error", "Page error: " + ev.message, { file: ev.filename, line: ev.lineno }));
  root.addEventListener("unhandledrejection", ev => add("error", "Unhandled: " + (ev.reason && ev.reason.message || ev.reason)));
  root.BTLLog = { add, entries, text, on: l => listeners.add(l), off: l => listeners.delete(l) };
})(window);
