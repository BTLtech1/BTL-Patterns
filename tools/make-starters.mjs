#!/usr/bin/env node
// Writes the patterns a brand new board starts with into a C++ header, as the same board files (.btlp) that
// are sent over Wi-Fi later.
//
//   node tools/make-starters.mjs                     -> wled/btl_patterns/starters.h (the light)
//   node tools/make-starters.mjs --check             -> says if that file is out of date (the tests run it)
//   node tools/make-starters.mjs --pad=../btl-macropad/BTL_Macropad/starters.h   -> the Macropad's set
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { boardFile } from "../site/board/btlc.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const BT = createRequire(import.meta.url)(path.join(root, "site/engine/btlfx-core.js"));
// Never one that flashes: these play on a board nobody has set up yet. The light holds 8, so it gets 4 and
// keeps 4 places free; the pad holds 12.
export const LIGHT = ["candle", "aurora", "fireflies", "ocean-waves"];
export const PAD = ["candle", "aurora", "amber-ember", "fireflies", "ocean-waves", "rainbow-comet", "rolling-wipe", "btl-hourglass"];

export function header(ids) {
  let out = `// The patterns a brand new board starts with. Made by tools/make-starters.mjs in BTL-Patterns: don't edit by hand.
#pragma once
#include <stdint.h>
#include <stddef.h>
#ifndef PROGMEM
#define PROGMEM
#endif

namespace starters {
struct Starter { const char* id; const uint8_t* data; size_t len; };
`;
  const rows = [];
  ids.forEach((id, i) => {
    const p = BT.parse(readFileSync(path.join(root, "site/library", id + ".btlfx"), "utf8"));
    const r = boardFile(p.body, p.headerLines, p.meta, BT.defaultParams(p.meta), false);
    if (!r.ok) throw new Error(id + ": " + r.errors[0].msg);
    const lines = [];
    for (let k = 0; k < r.file.length; k += 32) lines.push("  " + Array.from(r.file.slice(k, k + 32)).join(","));
    out += `// ${p.meta.name}\nstatic const uint8_t P${i}[] PROGMEM = {\n${lines.join(",\n")}};\n`;
    rows.push(`  {"${id}", P${i}, sizeof(P${i})},`);
  });
  return out + `static const Starter ALL[] = {\n${rows.join("\n")}\n};\nstatic const int COUNT = ${ids.length};\n}  // namespace starters\n`;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2), pad = args.find(a => a.startsWith("--pad="));
  const file = pad ? path.resolve(pad.slice(6)) : path.join(root, "wled/btl_patterns/starters.h");
  const text = header(pad ? PAD : LIGHT);
  if (args.includes("--check")) {
    let was = ""; try { was = readFileSync(file, "utf8").replace(/\r\n/g, "\n"); } catch {}
    if (was !== text) { console.error(path.basename(file) + " is out of date: run node tools/make-starters.mjs"); process.exit(1); }
    console.log("starter patterns are up to date");
  } else { writeFileSync(file, text); console.log("wrote " + file); }
}
