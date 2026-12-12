#!/usr/bin/env node
// BTL Patterns vetting tool: the same checks the website runs, for CI and for reviewing submissions.
//   node tools/btlfx-vet.mjs                 check every pattern in site/library/index.json
//   node tools/btlfx-vet.mjs file.btlfx ...  check these files
//   --json                                   print the reports as JSON
// Each pattern runs in its own worker thread inside a fresh vm context (no require, no process,
// no network) and is killed if the whole check takes longer than 30 seconds.
import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads";
import { readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import path from "node:path";
import vm from "node:vm";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..");
const require = createRequire(import.meta.url);
const BT = require(path.join(root, "site/engine/btlfx-core.js"));

if (!isMainThread) {
  // ---- inside the worker: run one check ----
  const ctx = vm.createContext(Object.create(null));
  const compile = (src) => vm.runInContext("(function(){" + src + "\n})()", ctx, { timeout: 2000 });
  const report = BT.check(workerData.text, compile, { N: workerData.N, seconds: workerData.seconds, fps: 30, now: () => performance.now() });
  parentPort.postMessage(report);
} else {
  const args = process.argv.slice(2);
  const json = args.includes("--json");
  const limitArg = args.find(a => a.startsWith("--timeout="));
  const limitMs = limitArg ? +limitArg.split("=")[1] : 30000;
  let files = args.filter(a => !a.startsWith("--"));
  const problems = [];
  const lib = path.join(root, "site/library");
  if (!files.length) {
    const idx = JSON.parse(readFileSync(path.join(lib, "index.json"), "utf8"));
    const seen = new Set();
    for (const e of idx.patterns) {
      const f = path.join(lib, e.file);
      if (!existsSync(f)) { problems.push(e.file + ": listed in index.json but missing"); continue; }
      if (seen.has(e.file)) problems.push(e.file + ": listed twice");
      seen.add(e.file);
      files.push(f);
    }
  }
  const runOne = (file) => new Promise((resolve) => {
    const text = readFileSync(file, "utf8");
    const w = new Worker(fileURLToPath(import.meta.url), { workerData: { text, N: 300, seconds: 20 } });
    const timer = setTimeout(() => { w.terminate(); resolve({ ok: false, errors: ["Check took over " + limitMs / 1000 + " seconds (froze or far too slow)"], warnings: [], stats: null }); }, limitMs);
    w.once("message", (r) => { clearTimeout(timer); w.terminate(); resolve(r); });
    w.once("error", (e) => { clearTimeout(timer); resolve({ ok: false, errors: [String(e.message || e)], warnings: [], stats: null }); });
  });
  const ids = new Map();
  const out = [];
  for (const f of files) {
    const r = await runOne(f);
    const base = path.basename(f);
    if (r.meta) {
      if (ids.has(r.meta.id)) r.errors.push("id \"" + r.meta.id + "\" is also used by " + ids.get(r.meta.id));
      ids.set(r.meta.id, base);
      if (base !== r.meta.id + ".btlfx") r.warnings.push("File name should be " + r.meta.id + ".btlfx");
      r.ok = r.errors.length === 0;
    }
    out.push({ file: base, ...r });
  }
  if (json) console.log(JSON.stringify({ engine: BT.VERSION, problems, reports: out }, null, 2));
  else {
    console.log("BTL Patterns vetting, engine " + BT.VERSION);
    for (const r of out) {
      const s = r.stats;
      console.log((r.ok ? "PASS " : "FAIL ") + r.file + (s ? `  flashes/s ${s.flashPerSec.toFixed(1)}  avg ${s.ampsAvg.toFixed(1)} A  peak ${s.ampsPeak.toFixed(1)} A @${s.N} LEDs  ${s.msAvg.toFixed(2)} ms/frame` : ""));
      for (const e of r.errors) console.log("    error: " + e);
      for (const w of r.warnings) console.log("    warning: " + w);
    }
    for (const p of problems) console.log("PROBLEM " + p);
  }
  process.exit(problems.length || out.some(r => !r.ok) ? 1 : 0);
}
