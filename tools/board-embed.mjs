#!/usr/bin/env node
// Packs patterns into a C++ header for a board's firmware (board code + the last frame this
// computer's player made, so the board can check it gets the same picture).
//   node tools/board-embed.mjs out.h site/library/breathe.btlfx ... [--leds=300] [--frames=150]
import { readFileSync, writeFileSync, mkdtempSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import os from "node:os";
import path from "node:path";
import { compileBoard } from "../board/btlc.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const BT = createRequire(import.meta.url)(path.join(root, "site/engine/btlfx-core.js"));
const args = process.argv.slice(2);
const opt = (n, d) => { const a = args.find(x => x.startsWith("--" + n + "=")); return a ? +a.split("=")[1] : d; };
const [out, ...files] = args.filter(a => !a.startsWith("--"));
const N = opt("leds", 300), frames = opt("frames", 150), seed = 7, dt = 1 / 30;
if (!out || !files.length) { console.error("board-embed out.h pattern.btlfx ..."); process.exit(2); }

const tmp = mkdtempSync(path.join(os.tmpdir(), "btlembed-"));
const exe = path.join(tmp, "run");
execFileSync("g++", ["-O2", "-std=c++17", "-o", exe, path.join(root, "board/host/run.cpp")]);
const u32 = v => { const b = Buffer.alloc(4); b.writeUInt32LE(v >>> 0); return b; };
const f32a = a => { const b = Buffer.alloc(4 * a.length); a.forEach((v, i) => b.writeFloatLE(v, 4 * i)); return b; };
const hex = (b) => Array.from(b, x => "0x" + x.toString(16).padStart(2, "0")).join(",").replace(/((?:0x..,){24})/g, "$1\n  ");

let h = "// Made by btl-patterns/tools/board-embed.mjs: patterns as board code, for the board player test.\n" +
  "// " + N + " LEDs in a straight strip, " + frames + " frames at 30 a second, seed " + seed + ", default settings.\n#pragma once\n#include <stdint.h>\n\n";
const entries = [];
files.forEach((f, k) => {
  const text = readFileSync(f, "utf8"), p = BT.parse(text);
  const c = compileBoard(p.body, { lineOffset: p.headerLines });
  if (!c.ok) { console.error(f + ": " + c.errors.map(e => "line " + e.line + ": " + e.msg).join("; ")); process.exit(1); }
  const params = BT.defaultParams(p.meta), names = Object.keys(params);
  const layout = BT.makeLayout("strip", N);
  const parts = [u32(N), u32(0), u32(layout.rows), u32(layout.cols), f32a(layout.x), f32a(layout.y), u32(frames), f32a([dt]), u32(seed), u32(names.length)];
  for (const n of names) { const b = Buffer.from(n); parts.push(Buffer.from([b.length]), b, f32a([+params[n]])); }
  writeFileSync(path.join(tmp, "job.bin"), Buffer.concat(parts));
  writeFileSync(path.join(tmp, "c.btlb"), c.bytes);
  execFileSync(exe, [path.join(tmp, "c.btlb"), path.join(tmp, "job.bin"), path.join(tmp, "out.bin")], { stdio: "ignore" });
  const ob = readFileSync(path.join(tmp, "out.bin"));
  const last = new Float32Array(ob.buffer, ob.byteOffset + (frames - 1) * N * 12, N * 3);
  const expect = Buffer.from(Array.from(last, v => Math.round(Math.max(0, Math.min(1, v || 0)) * 255)));
  h += "static const uint8_t BENCH_CODE_" + k + "[] = {\n  " + hex(c.bytes) + "};\n";
  h += "static const uint8_t BENCH_LAST_" + k + "[] = {\n  " + hex(expect) + "};\n";
  h += "static const char* const BENCH_PARAMS_" + k + "[] = {" + names.map(n => JSON.stringify(n)).join(", ") + (names.length ? ", " : "") + "nullptr};\n";
  h += "static const float BENCH_VALUES_" + k + "[] = {" + names.map(n => { const v = +params[n]; return (Number.isInteger(v) ? v + ".0" : String(v)) + "f"; }).join(", ") + (names.length ? "" : "0") + "};\n\n";
  entries.push("  {" + JSON.stringify(p.meta.name) + ", BENCH_CODE_" + k + ", sizeof(BENCH_CODE_" + k + "), BENCH_LAST_" + k + ", BENCH_PARAMS_" + k + ", BENCH_VALUES_" + k + "}");
  console.log(f + ": " + c.bytes.length + " bytes");
});
h += "struct BenchPattern { const char* name; const uint8_t* code; uint32_t len; const uint8_t* last; const char* const* params; const float* values; };\n";
h += "static const uint16_t BENCH_LEDS = " + N + ", BENCH_FRAMES = " + frames + ";\nstatic const uint32_t BENCH_SEED = " + seed + ";\n";
h += "static const BenchPattern BENCH_PATTERNS[] = {\n" + entries.join(",\n") + "\n};\nstatic const int BENCH_COUNT = " + entries.length + ";\n";
writeFileSync(out, h);
console.log("wrote " + out);
