#!/usr/bin/env node
// Makes board files (.btlp) from patterns, the same files the website's "Download for a board" gives.
//
//   node tools/btlp.mjs site/library/btl-aurora.btlfx            -> btl-aurora.btlp here
//   node tools/btlp.mjs --out=some/folder a.btlfx b.btlfx        -> into that folder
//   node tools/btlp.mjs --out=some/folder                        -> every library pattern that can run on a board
import { readFileSync, writeFileSync, readdirSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { boardFile } from "../site/board/btlc.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const BT = createRequire(import.meta.url)(path.join(root, "site/engine/btlfx-core.js"));
const args = process.argv.slice(2);
const out = (args.find(a => a.startsWith("--out=")) || "--out=.").slice(6);
let files = args.filter(a => !a.startsWith("--"));
const all = !files.length;
if (all) files = readdirSync(path.join(root, "site/library")).filter(f => f.endsWith(".btlfx")).sort().map(f => path.join(root, "site/library", f));
mkdirSync(out, { recursive: true });
let bad = 0;
for (const f of files) {
  const p = BT.parse(readFileSync(f, "utf8"));
  const r = p.meta ? boardFile(p.body, p.headerLines, p.meta, BT.defaultParams(p.meta), false) : { ok: false, errors: [{ line: 1, msg: "no btlfx header" }] };
  const name = path.basename(f).replace(/\.btlfx$/, "") + ".btlp";
  if (!r.ok) { if (!all) bad++; console.log(`${all ? "skipped" : "FAILED "} ${name}: line ${r.errors[0].line}: ${r.errors[0].msg}`); continue; }
  writeFileSync(path.join(out, name), r.file);
  console.log(`made    ${name} (${r.file.length} bytes)`);
}
process.exit(bad ? 1 : 0);
