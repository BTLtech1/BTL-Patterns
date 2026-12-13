#!/usr/bin/env node
// Board check: translates patterns for boards (board/btlc.mjs), runs the board player (board/btlvm.h,
// built for this computer) next to the website's engine, and reports how closely they match.
//
//   node tools/board-check.mjs                       all library patterns
//   node tools/board-check.mjs site/library/x.btlfx  one or more files
//   options: --seconds=10  --json
//
// Needs a C++ compiler (g++ or clang++) to build the host player once.
import { readFileSync, writeFileSync, readdirSync, mkdtempSync, existsSync, statSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import os from "node:os";
import path from "node:path";
import vm from "node:vm";
import { compileBoard } from "../site/board/btlc.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const BT = createRequire(import.meta.url)(path.join(root, "site/engine/btlfx-core.js"));
const args = process.argv.slice(2);
const opt = (n, d) => { const a = args.find(x => x.startsWith("--" + n + "=")); return a ? a.split("=")[1] : d; };
const seconds = +opt("seconds", 10), asJson = args.includes("--json");
const files = args.filter(a => !a.startsWith("--"));
const all = files.length ? files.map(f => path.resolve(f)) : readdirSync(path.join(root, "site/library")).filter(f => f.endsWith(".btlfx")).sort().map(f => path.join(root, "site/library", f));
// played patterns (they read the dials) run from the website only, so the whole-library run leaves them out
const list = files.length ? all : all.filter(f => !BT.dialUse(readFileSync(f, "utf8")).any);

// build the host player (cached by the header's change time)
const tmp = mkdtempSync(path.join(os.tmpdir(), "btlboard-"));
const exe = path.join(os.tmpdir(), "btlboard-run");
const srcs = [path.join(root, "board/btlvm.h"), path.join(root, "board/host/run.cpp")];
if (!existsSync(exe) || srcs.some(s => statSync(s).mtimeMs > statSync(exe).mtimeMs)) {
  const cxx = ["g++", "clang++"].find(c => { try { execFileSync(c, ["--version"], { stdio: "ignore" }); return true; } catch (e) { return false; } });
  if (!cxx) { console.error("Needs g++ or clang++ to build the board player for this computer"); process.exit(2); }
  execFileSync(cxx, ["-O2", "-std=c++17", "-o", exe, path.join(root, "board/host/run.cpp")], { stdio: "inherit" });
}

const SHAPES = [["strip", 150], ["ring", 48], ["shelves", 90], ["matrix", 64]];
const KIND = { strip: 0, ring: 1, shelves: 2, matrix: 3 };
const results = [];

for (const file of list) {
  const text = readFileSync(file, "utf8");
  const p = BT.parse(text);
  const name = path.basename(file);
  if (!p.meta) { results.push({ name, ok: false, errors: p.errors }); continue; }
  const c = compileBoard(p.body, { lineOffset: p.headerLines });
  if (!c.ok) { results.push({ name, ok: false, errors: c.errors.map(e => "line " + e.line + ": " + e.msg) }); continue; }
  const code = path.join(tmp, name + ".btlb");
  writeFileSync(code, c.bytes);
  const params = BT.defaultParams(p.meta);
  const r = { name, ok: true, bytes: c.bytes.length, shapes: {} };
  for (const [kind, n] of SHAPES) {
    const layout = BT.makeLayout(kind, n), N = layout.N, fps = 30, frames = Math.round(seconds * fps), dt = 1 / fps, seed = 7;
    // job file for the host player
    const names = Object.keys(params);
    const parts = [u32(N), u32(KIND[kind]), u32(layout.rows), u32(layout.cols), f32a(layout.x), f32a(layout.y), u32(frames), f32a([dt]), u32(seed), u32(names.length)];
    for (const k of names) { const b = Buffer.from(k); parts.push(Buffer.from([b.length]), b, f32a([+params[k]])); }
    const job = path.join(tmp, "job.bin"), out = path.join(tmp, "out.bin");
    writeFileSync(job, Buffer.concat(parts));
    let hostUs = 0;
    try { const so = execFileSync(exe, [code, job, out], { stdio: ["ignore", "pipe", "pipe"] }); hostUs = 0; void so; }
    catch (e) { r.shapes[kind] = { error: "player crashed: " + e.message.split("\n")[0] }; continue; }
    const ob = readFileSync(out);
    const fb = new Float32Array(ob.buffer, ob.byteOffset, frames * N * 3);
    const tail = ob.subarray(frames * N * 3 * 4);
    const maxSteps = tail.readUInt32LE(0), heapWords = tail.readUInt32LE(4), okRun = tail.readUInt32LE(8) === 1, err = tail.subarray(12).toString();
    // the website's engine, same layout, settings and seed
    const ctx = vm.createContext(Object.create(null));
    const inst = BT.instantiate(text, (src) => vm.runInContext("(function(){" + src + "\n})()", ctx, { timeout: 2000 }), { layout, seed, params });
    let maxDiff = 0, sum = 0, count = 0, firstOff = -1;
    for (let f = 0; f < frames; f++) {
      const leds = inst.frame(dt, f * dt);
      let fmax = 0;
      for (let i = 0; i < N * 3; i++) {
        const a = Math.max(0, Math.min(1, leds[i] || 0)), b = Math.max(0, Math.min(1, fb[f * N * 3 + i] || 0));
        const d = Math.abs(a - b); if (d > fmax) fmax = d; sum += d; count++;
      }
      if (fmax > maxDiff) maxDiff = fmax;
      if (firstOff < 0 && fmax > 0.02) firstOff = f;
    }
    r.shapes[kind] = { ran: okRun, error: err || undefined, maxDiff: +maxDiff.toFixed(4), meanDiff: +(sum / count).toFixed(5),
      sameUntil: firstOff < 0 ? "whole run" : (firstOff / fps).toFixed(1) + " s", memoryBytes: heapWords * 4, maxSteps, hostUs };
  }
  results.push(r);
}

function u32(v) { const b = Buffer.alloc(4); b.writeUInt32LE(v >>> 0); return b; }
function f32a(a) { const b = Buffer.alloc(4 * a.length); a.forEach((v, i) => b.writeFloatLE(v, 4 * i)); return b; }

if (asJson) { console.log(JSON.stringify(results, null, 2)); process.exit(0); }
for (const r of results) {
  if (!r.ok) { console.log("✗ " + r.name + "  doesn't follow the board rules:\n    " + r.errors.join("\n    ")); continue; }
  console.log("✓ " + r.name + "  (" + r.bytes + " bytes of board code)");
  for (const [k, s] of Object.entries(r.shapes)) {
    if (s.error && !s.ran) { console.log("    " + k.padEnd(8) + " stopped: " + s.error); continue; }
    console.log("    " + k.padEnd(8) + " matches the website " + s.sameUntil.padEnd(10) + " biggest difference " + (s.maxDiff * 100).toFixed(1).padStart(5) + "%  average " + (s.meanDiff * 100).toFixed(2) + "%   memory " + (s.memoryBytes / 1024).toFixed(1) + " KB  steps/frame " + s.maxSteps);
  }
}
