#!/usr/bin/env node
// Builds site/library/index.json from the pattern files, so adding a pattern only takes its .btlfx file.
//   node tools/build-index.mjs            update index.json (prints what changed)
//   node tools/build-index.mjs --check    only report; exit 1 if index.json is out of date
//   --today=YYYY-MM-DD                    date to use for new or updated patterns (tests)
// Runs on GitHub after a change is merged to main, so being in main means a person reviewed it.
// Kept per pattern: the date it was added, and "updated" when its version number changes.
import { readFileSync, writeFileSync, readdirSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import path from "node:path";

const here = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const opt = (k) => { const a = args.find(x => x.startsWith("--" + k + "=")); return a ? a.slice(k.length + 3) : null; };
const root = opt("root") || path.resolve(here, "..");
const BT = createRequire(import.meta.url)(path.join(path.resolve(here, ".."), "site/engine/btlfx-core.js"));
const lib = path.join(root, "site/library");
const today = opt("today") || new Date().toISOString().slice(0, 10);
if (!/^\d{4}-\d{2}-\d{2}$/.test(today)) { console.error("--today must look like 2026-12-31"); process.exit(2); }

const idxPath = path.join(lib, "index.json");
const old = JSON.parse(readFileSync(idxPath, "utf8"));
const before = new Map(old.patterns.map(e => [e.file, e]));
const changes = [];
const patterns = [];

// Which patterns flash (the page labels them and never auto-plays them). Measured by the checker,
// which runs each pattern sandboxed with a time limit.
const vet = spawnSync(process.execPath, [path.join(here, "btlfx-vet.mjs"), "--json", ...readdirSync(lib).filter(f => f.endsWith(".btlfx")).map(f => path.join(lib, f))], { encoding: "utf8", maxBuffer: 1 << 26 });
let flashing;
try { flashing = new Set(JSON.parse(vet.stdout).reports.filter(r => r.flashing).map(r => r.file)); }
catch (e) { console.error("The checker didn't run: " + (vet.stderr || e.message)); process.exit(1); }

// Keep the existing order, then add new files (alphabetically). The page sorts by date itself.
const files = readdirSync(lib).filter(f => f.endsWith(".btlfx"));
const order = [...old.patterns.map(e => e.file).filter(f => files.includes(f)), ...files.filter(f => !before.has(f)).sort()];
for (const file of order) {
  const p = BT.parse(readFileSync(path.join(lib, file), "utf8"));
  if (!p.meta) { console.error(file + ": can't read its header: " + p.errors.join("; ")); process.exit(1); }
  const prev = before.get(file);
  const version = String(p.meta.version);
  let updated = prev && prev.updated;
  if (!prev) changes.push("added " + file + " (" + p.meta.name + ")");
  else if (prev.version && prev.version !== version) { updated = today; changes.push("updated " + file + " to " + version); }
  // fixed key order, so running it twice gives the same file
  const e = { file, reviewed: true, added: prev && prev.added || today };
  if (updated) e.updated = updated;
  e.version = version;
  if (flashing.has(file)) e.flashing = true;
  patterns.push(e);
}
for (const f of before.keys()) if (!files.includes(f)) changes.push("removed " + f);

const next = { library: old.library || 1, about: "Built from the .btlfx files by tools/build-index.mjs when a change is merged. Being listed means BTL reviewed it.", patterns };
const text = JSON.stringify(next, null, 2) + "\n";
const same = text === readFileSync(idxPath, "utf8");
if (args.includes("--check")) {
  console.log(same ? "index.json is up to date" : "index.json is out of date: " + (changes.join(", ") || "format only"));
  process.exit(same ? 0 : 1);
}
if (!same) writeFileSync(idxPath, text);
console.log(same ? "index.json is up to date" : "index.json: " + (changes.join(", ") || "tidied"));
