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
let flashing, reports;
try { reports = new Map(JSON.parse(vet.stdout).reports.map(r => [r.file, r])); flashing = new Set([...reports.values()].filter(r => r.flashing).map(r => r.file)); }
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

// ---- the catalogue: everything about every pattern and toy except the code, in one small file ----
// The library page loads this to list and search (a pattern's code is only fetched when it plays), and
// it's what an AI agent or a script reads to find a pattern. Three files, built together:
//   library/catalog.json   for programs        library/catalog.txt   the same as plain text
//   llms.txt               tells AI agents what this site is and where those files are
const SITE = (opt("site") || "https://btlstudios.org/patterns/").replace(/\/*$/, "/");
const picksPath = path.join(lib, "picks.json");
let picks = [];
try { picks = JSON.parse(readFileSync(picksPath, "utf8")).picks || []; } catch (e) { /* no picks file */ }
const cat = { catalog: 1, site: SITE,
  about: "Every pattern and toy in the BTL pattern library, without the code. Built by tools/build-index.mjs. " +
    "looks = what you see, written by the author; seen and colours = what the checker measured while it played (the same fixed words for every pattern).",
  links: { pattern: SITE + "#/p/{id}", toy: SITE + "#/t/{id}", file: SITE + "library/{file}", make: SITE + "#/make" },
  words: BT.LOOK_WORDS, patterns: [], toys: [] };
for (const e of patterns) {
  const r = reports.get(e.file), m = (r && r.meta) || BT.parse(readFileSync(path.join(lib, e.file), "utf8")).meta;
  const looks = (r && r.looks) || { tags: [], colours: [] };
  const c = { id: m.id, name: m.name, version: String(m.version) };
  if (m.author) c.author = m.author;
  if (m.description) c.description = m.description;
  if (m.looks) c.looks = m.looks;
  c.tags = m.tags || [];
  c.seen = looks.tags || []; c.colours = looks.colours || [];
  if (m.audio) c.audio = true;
  if (r && r.dials && r.dials.any) c.played = true;
  if (e.flashing) c.flashing = true;
  if (picks.includes(m.id)) c.pick = picks.indexOf(m.id) + 1;
  if (r && r.stats) c.amps = +r.stats.ampsAvg.toFixed(1);       // rough average at 300 LEDs
  c.settings = (m.params || []).map(p => p.label).filter(Boolean);
  c.added = e.added; if (e.updated) c.updated = e.updated;
  c.file = e.file;
  cat.patterns.push(c);
}
try {
  for (const t of JSON.parse(readFileSync(path.join(root, "site/toys/toys.json"), "utf8")).toys) {
    const c = { id: t.id, name: t.name, kind: t.kind, how: t.how };
    if (t.looks) c.looks = t.looks;
    if (t.extra) c.extra = true;
    cat.toys.push(c);
  }
} catch (e) { /* a library without the toys */ }
const catText = JSON.stringify(cat, null, 1) + "\n";
const line = (s) => String(s || "").replace(/\s+/g, " ").trim();
const txt = ["BTL pattern library: " + cat.patterns.length + " light patterns and " + cat.toys.length + " toys for LED strips", SITE, "",
  "Each entry: name, link, what it looks like, what the checker saw, tags, settings.", "",
  "PATTERNS", ""];
for (const c of cat.patterns) {
  txt.push(c.name + " (" + c.id + ")", "  " + SITE + "#/p/" + c.id);
  if (c.looks) txt.push("  Looks like: " + line(c.looks));
  if (c.description) txt.push("  About: " + line(c.description));
  const seen = [...c.seen, ...c.colours, c.audio ? "reacts to music" : "", c.played ? "you play it with dials" : "", c.flashing ? "contains flashing" : ""].filter(Boolean);
  if (seen.length) txt.push("  Measured: " + seen.join(", "));
  if (c.tags.length) txt.push("  Tags: " + c.tags.join(", "));
  if (c.settings.length) txt.push("  Settings: " + c.settings.map(line).join("; "));
  txt.push("  File: " + SITE + "library/" + c.file, "");
}
if (cat.toys.length) {
  txt.push("TOYS (games and moving lights played with the BTL Macropad's dials)", "");
  for (const c of cat.toys) {
    txt.push(c.name + " (" + c.id + ")", "  " + SITE + "#/t/" + c.id);
    if (c.looks) txt.push("  Looks like: " + line(c.looks));
    txt.push("  How it plays: " + line(c.how), "");
  }
}
const txtText = txt.join("\n");
const llms = ["# BTL Patterns", "",
  "> A free library of light patterns and toys for addressable LED strips (WLED lights and the BTL Macropad). Every pattern plays live in the browser and is checked for strobing before it is listed.", "",
  "The website builds its pages with scripts, so fetching a page gives you very little. Read these files instead:", "",
  "## Catalogue", "",
  "- [Every pattern and toy, as plain text](" + SITE + "library/catalog.txt): name, link, what it looks like, measured features, tags and settings. Start here to find a pattern from a description.",
  "- [The same as JSON](" + SITE + "library/catalog.json): `patterns` and `toys`. `looks` is the author's description of what you see; `seen` and `colours` are measured by the checker, from a fixed list of words (in `words`).", "",
  "## Links", "",
  "- A pattern's page: `" + SITE + "#/p/{id}`",
  "- A toy's page: `" + SITE + "#/t/{id}`",
  "- A pattern's code: `" + SITE + "library/{id}.btlfx`", "",
  "## Nothing fits? Write one", "",
  "- [The pattern format](https://github.com/BTLtech1/BTL-Patterns/blob/main/docs/FORMAT.md): a pattern is one small text file. Patterns are sandboxed and checked for flashing.",
  "- [Make or check a pattern](" + SITE + "#/make): paste a pattern there to preview it, check it and get a share link.",
  "- [How to add one to the library](https://github.com/BTLtech1/BTL-Patterns/blob/main/CONTRIBUTING.md)", "",
  "## Notes", "",
  "- " + cat.patterns.length + " patterns and " + cat.toys.length + " toys at the time this file was built.",
  "- Patterns marked `flashing` contain fast flashing and are never played automatically.",
  "- The code is open source: https://github.com/BTLtech1/BTL-Patterns", ""].join("\n");
const outs = [[idxPath, text, "index.json"], [path.join(lib, "catalog.json"), catText, "catalog.json"], [path.join(lib, "catalog.txt"), txtText, "catalog.txt"], [path.join(root, "site/llms.txt"), llms, "llms.txt"]];
const stale = outs.filter(([f, t]) => { try { return readFileSync(f, "utf8") !== t; } catch (e) { return true; } });
const same = stale.length === 0;
if (stale.length && !stale.some(o => o[2] === "index.json")) changes.push("the catalogue (" + stale.map(o => o[2]).join(", ") + ")");
if (args.includes("--check")) {
  console.log(same ? "index.json and the catalogue are up to date" : "Out of date (" + stale.map(o => o[2]).join(", ") + "): " + (changes.join(", ") || "format only") + ". Run node tools/build-index.mjs");
  process.exit(same ? 0 : 1);
}
for (const [f, t] of stale) writeFileSync(f, t);
console.log(same ? "index.json and the catalogue are up to date" : stale.map(o => o[2]).join(", ") + ": " + (changes.join(", ") || "tidied"));
