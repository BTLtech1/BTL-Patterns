#!/usr/bin/env node
// BTL Patterns vetting tool: the same checks the website runs, for CI and for reviewing submissions.
//   node tools/btlfx-vet.mjs                 check every pattern in site/library/ (and index.json)
//   node tools/btlfx-vet.mjs file.btlfx ...  check these files
//   --json                                   print the reports as JSON
//   --summary=file.md                        also write a plain-English report (for pull requests)
// Each pattern runs in its own worker thread inside a fresh vm context (no require, no process,
// no network) and is killed if the whole check takes longer than 30 seconds.
import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads";
import { readFileSync, existsSync, readdirSync, writeFileSync } from "node:fs";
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
  const sumArg = args.find(a => a.startsWith("--summary="));
  const notes = [];
  const wholeLibrary = !files.length;
  if (wholeLibrary) {
    // Every .btlfx file in the folder is checked. index.json is built from them when a change is merged
    // (tools/build-index.mjs), so a new pattern only needs its file; an unlisted file is fine.
    const idx = JSON.parse(readFileSync(path.join(lib, "index.json"), "utf8"));
    const seen = new Set();
    for (const e of idx.patterns) {
      if (!existsSync(path.join(lib, e.file))) problems.push(e.file + ": listed in index.json but missing");
      if (seen.has(e.file)) problems.push(e.file + ": listed twice");
      seen.add(e.file);
    }
    // picks.json (BTL's picks): a list of pattern ids that must exist
    if (existsSync(path.join(lib, "picks.json"))) {
      try {
        const pk = JSON.parse(readFileSync(path.join(lib, "picks.json"), "utf8"));
        if (!Array.isArray(pk.picks)) problems.push("picks.json: needs a \"picks\" list");
        else for (const id of pk.picks) if (!existsSync(path.join(lib, id + ".btlfx"))) problems.push("picks.json: no pattern called \"" + id + "\"");
      } catch (e) { problems.push("picks.json isn't valid JSON: " + e.message); }
    }
    for (const f of readdirSync(lib).filter(f => f.endsWith(".btlfx")).sort()) {
      if (!seen.has(f)) notes.push(f + ": new, will be added to the library list when merged");
      files.push(path.join(lib, f));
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
      if (base !== r.meta.id + ".btlfx") (wholeLibrary ? r.errors : r.warnings).push("File name should be " + r.meta.id + ".btlfx");
      // library patterns: a short description and tags from the fixed list (each tag is a filter on the page)
      const libErr = wholeLibrary ? r.errors : r.warnings;
      if (!r.meta.description || r.meta.description.trim().length < 15) libErr.push("Needs a short description (a sentence or two: colours, mood, speed, best shape)");
      // and what you see, in everyday words: it's what people (and AI agents) search by
      if (!r.meta.looks || r.meta.looks.trim().length < 25) libErr.push("Needs a \"looks\" line: what you see, in a sentence or two of everyday words (what moves, which way, the colours)");
      const tags = r.meta.tags || [];
      if (tags.length > BT.MAX_TAGS) libErr.push("At most " + BT.MAX_TAGS + " tags");
      for (const t of tags) if (!BT.TAGS.includes(t)) libErr.push("Tag \"" + t + "\" isn't on the list: " + BT.TAGS.join(", "));
      r.ok = r.errors.length === 0;
    }
    out.push({ file: base, ...r });
  }
  if (json) console.log(JSON.stringify({ engine: BT.VERSION, problems, reports: out }, null, 2));
  else {
    console.log("BTL Patterns vetting, engine " + BT.VERSION);
    for (const r of out) {
      const s = r.stats;
      console.log((r.ok ? "PASS " : "FAIL ") + r.file + (r.flashing ? "  (contains flashing)" : "") + (s ? `  flashes/s ${s.flashPerSec.toFixed(1)}  avg ${s.ampsAvg.toFixed(1)} A  peak ${s.ampsPeak.toFixed(1)} A @${s.N} LEDs  ${s.msAvg.toFixed(2)} ms/frame` : ""));
      for (const e of r.errors) console.log("    error: " + e);
      for (const c of r.cautions || []) console.log("    safety note: " + c);
      for (const w of r.warnings) console.log("    warning: " + w);
    }
    for (const p of problems) console.log("PROBLEM " + p);
    for (const n of notes) console.log("NOTE " + n);
  }
  if (sumArg) writeFileSync(sumArg.slice(10), summary(out, problems, notes), { flag: "a" });
  process.exit(problems.length || out.some(r => !r.ok) ? 1 : 0);
}

// A short report for reviewers, in plain words: one row per pattern.
function summary(out, problems, notes) {
  const bad = out.filter(r => !r.ok);
  const lines = ["## BTL Patterns check", "",
    bad.length || problems.length ? "**" + (bad.length + problems.length) + " problem(s) to fix before this can be merged.**" : "**Every pattern passed.** Still worth a look on the page before merging.", "",
    "| Pattern | Result | Flashes a second (guideline 3) | Power at 300 LEDs (average / peak) | Speed |", "| --- | --- | --- | --- | --- |"];
  for (const r of out) {
    const s = r.stats, name = (r.meta && r.meta.name ? r.meta.name + " (" + r.file + ")" : r.file).replace(/[|<>]/g, "");
    lines.push("| " + name + " | " + (r.ok ? (r.flashing ? "Passed, **contains flashing** (labelled, never auto-plays)" : "Passed") : "**Failed**") + " | " + (s ? s.flashPerSec.toFixed(1) : "-") + " | " +
      (s ? s.ampsAvg.toFixed(1) + " A / " + s.ampsPeak.toFixed(1) + " A" : "-") + " | " + (s ? s.msAvg.toFixed(2) + " ms a frame" : "-") + " |");
  }
  for (const r of out) for (const e of r.errors) lines.push("", "- **" + r.file + ":** " + String(e).replace(/[<>]/g, ""));
  for (const r of out) for (const c of r.cautions || []) lines.push("", "- " + r.file + " (safety note): " + String(c).replace(/[<>]/g, ""));
  for (const r of out) for (const w of r.warnings) lines.push("", "- " + r.file + " (warning): " + String(w).replace(/[<>]/g, ""));
  for (const p of problems) lines.push("", "- **" + p + "**");
  for (const n of notes) lines.push("", "- " + n);
  return lines.join("\n") + "\n";
}
