// Tests for the BTL Patterns engine (site/engine/btlfx-core.js) and the vetting tool.
// Run: node --test tests/btlfx.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync, readdirSync, writeFileSync, mkdtempSync, existsSync, mkdirSync, cpSync, rmSync } from "node:fs";
import os from "node:os";
import { execFileSync, spawnSync } from "node:child_process";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..");
const BT = createRequire(import.meta.url)(path.join(root, "site/engine/btlfx-core.js"));
const compile = (src) => vm.runInContext("(function(){" + src + "\n})()", vm.createContext(Object.create(null)), { timeout: 2000 });
const fixture = (f) => readFileSync(path.join(here, "btlfx", f), "utf8");
const lib = (f) => readFileSync(path.join(root, "site/library", f), "utf8");

test("every library pattern parses with no errors", () => {
  for (const f of readdirSync(path.join(root, "site/library")).filter(f => f.endsWith(".btlfx"))) {
    const p = BT.parse(lib(f));
    assert.deepEqual(p.errors, [], f);
    assert.equal(p.meta.id + ".btlfx", f);
  }
});

test("header errors are reported", () => {
  assert.match(BT.parse("function pixel(){}").errors[0], /header/);
  assert.match(BT.parse("/* btlfx {nope} */").errors[0], /JSON/);
  const e = BT.parse('/* btlfx {"btlfx":1,"id":"X Y","name":"","version":"1"} */').errors.join("|");
  assert.match(e, /"id"/); assert.match(e, /"name"/); assert.match(e, /"version"/);
});

test("banned words are refused, but only in code (not comments or strings)", () => {
  assert.equal(BT.staticCheck(fixture("fetcher.btlfx")).ok, false);
  const ok = '/* btlfx {"btlfx":1,"id":"ok-test","name":"OK","version":"1.0.0"} */\n// fetch the window\nconst s = "self import";\nfunction pixel(i){ rgb(0,0,0) }';
  assert.deepEqual(BT.staticCheck(ok).errors, []);
  assert.equal(BT.staticCheck(ok.replace("rgb(0,0,0)", "x.constructor")).ok, false);
});

test("pixel and render patterns produce frames", () => {
  const a = BT.instantiate(lib("ocean-waves.btlfx"), compile, { N: 50 });
  const f = a.frame(1 / 30, 0.5);
  assert.equal(f.length, 150);
  assert.ok(f.some(v => v > 0.05));
  const b = BT.instantiate(lib("btl-hourglass.btlfx"), compile, { N: 40, params: { interval: 0.2 } });
  for (let k = 0; k < 120; k++) b.frame(1 / 30, k / 30);
  assert.ok(b.frame(1 / 30, 4).some(v => v > 0.3), "sand has piled up");
});

test("flashing is a guideline: the strobe fixture is allowed but marked flashing; calm patterns aren't", () => {
  const r = BT.check(fixture("strobe.btlfx"), compile, { N: 60, seconds: 4 });
  assert.equal(r.ok, true, r.errors.join(";"));
  assert.equal(r.flashing, true);
  assert.match(r.cautions.join(" "), /seizures/);
  assert.ok(r.stats.flashPerSec > 3);
  const ok = BT.check(lib("amber-ember.btlfx"), compile, { N: 60, seconds: 4 });
  assert.equal(ok.ok, true, ok.errors.join(";"));
  assert.equal(ok.flashing, false);
});

const pat = (body) => '/* btlfx {"btlfx":1,"id":"t-x","name":"T","version":"1.0.0"} */\n' + body;

test("deep red flashing is caught even when brightness hardly changes", () => {
  // red <-> blue at 5 Hz: the brightness swing is small, but saturated red comes and goes
  const r = BT.check(pat("function pixel(i){ if (Math.floor(now()*10) % 2) rgb(255,0,0); else rgb(0,0,255) }"), compile, { N: 60, seconds: 4 });
  assert.equal(r.flashing, true);
  assert.ok(r.stats.redFlashPerSec > 3);
  assert.match(r.cautions.join(" "), /red/i);
});

test("hard cuts between bright and dark get a note, slow fades don't", () => {
  const cut = BT.check(pat("function pixel(i){ const on = Math.floor(now()/2) % 2; rgb(on?255:0, on?255:0, on?255:0) }"), compile, { N: 60, seconds: 8 });
  assert.equal(cut.flashing, false);
  assert.ok(cut.stats.hardCuts >= 2);
  assert.match(cut.cautions.join(" "), /fade/);
  const fade = BT.check(pat("function pixel(i){ const v = 0.5 + 0.5*Math.sin(now()); rgb(v*255, v*255, v*255) }"), compile, { N: 60, seconds: 8 });
  assert.equal(fade.stats.hardCuts, 0);
});

test("names: the word filter blocks slurs and swearing but not innocent words, and blank authors are fine", () => {
  for (const ok of ["Slow Breath", "Scunthorpe glow", "Cocktail hour", "Peacock", "Raccoon", "Japan night", "Assassin"]) assert.equal(BT.badWords(ok), false, ok);
  for (const bad of ["Hitler mode", "H1tl3r", "f.u.c.k", "Fuuuuck yeah", "Nazi"]) assert.equal(BT.badWords(bad), true, bad);
  const head = (m) => BT.parse('/* btlfx ' + JSON.stringify(Object.assign({ btlfx: 1, id: "n-x", name: "Nice", version: "1.0.0" }, m)) + ' */\nfunction pixel(i){ rgb(0,0,0) }').errors;
  assert.deepEqual(head({}), []);
  assert.match(head({ name: "Nazi glow" }).join(), /isn't allowed/);
  assert.match(head({ author: "fuck" }).join(), /author/);
  assert.match(head({ params: [{ id: "a", type: "choice", options: ["Calm", "Hitler"] }] }).join(), /setting 1/);
  assert.match(head({ author: "x".repeat(41) }).join(), /40/);
});

test("setMeta renames a pattern and keeps its code", () => {
  const t = lib("candle.btlfx");
  const n = BT.setMeta(t, { name: "Tea light */ test", author: null, id: BT.slugify("Tea light */ test") });
  const p = BT.parse(n);
  assert.deepEqual(p.errors, []);
  assert.equal(p.meta.name, "Tea light */ test");
  assert.equal(p.meta.id, "tea-light-test");
  assert.equal(p.meta.author, undefined);
  assert.equal(p.body.trim(), BT.parse(t).body.trim());
});

test("power estimate: 300 LEDs full white is about 18 A", () => {
  const m = BT.Meter(300);
  const white = new Float32Array(900).fill(1);
  const r = m.feed(white, 1 / 30);
  assert.ok(Math.abs(r.amps - 18.3) < 0.01, String(r.amps));
});

test("a pattern can't reach process, require or fetch even by building Function", () => {
  const inst = BT.instantiate(fixture("escape.btlfx"), compile, { N: 10 });
  assert.doesNotThrow(() => inst.frame(1 / 30, 0));
});

test("share links round-trip", async () => {
  const text = lib("btl-hourglass.btlfx");
  const code = await BT.encodeShare(text);
  assert.ok(code.length < text.length, "compressed");
  assert.equal(await BT.decodeShare(code), text);
});

test("layouts have the right sizes", () => {
  for (const k of ["strip", "ring", "shelves", "matrix"]) {
    const L = BT.makeLayout(k, 100);
    assert.equal(L.N, 100); assert.equal(L.x.length, 100);
    assert.ok([...L.x].every(v => v >= 0 && v <= 1) && [...L.y].every(v => v >= 0 && v <= 1), k);
  }
});

test("vetting tool: library passes, a frozen pattern is stopped", () => {
  execFileSync(process.execPath, [path.join(root, "tools/btlfx-vet.mjs")], { stdio: "pipe" });
  const r = spawnSync(process.execPath, [path.join(root, "tools/btlfx-vet.mjs"), "--timeout=3000", path.join(here, "btlfx/loop.btlfx")], { encoding: "utf8" });
  assert.equal(r.status, 1);
  assert.match(r.stdout, /froze/);
});

test("choice settings validate and default to their option number", () => {
  const head = (p) => '/* btlfx {"btlfx":1,"id":"c-test","name":"C","version":"1.0.0","params":[' + JSON.stringify(p) + ']} */\nfunction pixel(i){ rgb(0,0,0) }';
  assert.deepEqual(BT.parse(head({ id: "mode", type: "choice", options: ["A", "B"], default: 1 })).errors, []);
  assert.equal(BT.defaultParams(BT.parse(head({ id: "mode", type: "choice", options: ["A", "B"], default: 1 })).meta).mode, 1);
  assert.match(BT.parse(head({ id: "mode", type: "choice", options: ["A"] })).errors.join(), /2 to 16/);
  assert.match(BT.parse(head({ id: "mode", type: "choice", options: ["A", "B"], default: 5 })).errors.join(), /default/);
});

test("palettes: WLED Tertiary blends blue to red, names and numbers both work", () => {
  const o = new Float32Array(3);
  BT.paletteRgb(0, 0, o, 0); assert.ok(o[2] > 0.9 && o[0] < 0.05, "starts blue");
  BT.paletteRgb("Tertiary (WLED 34)", 0.999, o, 0); assert.ok(o[0] > 0.95, "ends red");
  BT.paletteRgb(8, 0.5, o, 0); assert.ok(o[0] > 0.9 && o[2] < 0.1, "amber sand is amber");
  const inst = BT.instantiate(lib("btl-hourglass.btlfx"), compile, { N: 60 });
  for (let k = 0; k < 90; k++) inst.frame(1 / 30, k / 30);
  assert.ok(inst.frame(1 / 30, 3).some(v => v > 0.3), "hourglass draws with palettes");
});

test("library list is built from the files: new ones added, version bumps marked updated, deleted ones dropped", () => {
  const tmp = mkdtempSync(path.join(os.tmpdir(), "btlfx-idx-"));
  const L = path.join(tmp, "site/library");
  mkdirSync(L, { recursive: true });
  cpSync(path.join(root, "site/library"), L, { recursive: true });
  const run = (...a) => spawnSync(process.execPath, [path.join(root, "tools/build-index.mjs"), "--root=" + tmp, ...a], { encoding: "utf8" });
  // A pull request adds only its .btlfx file, so the committed list may be behind here: bring the copy up to date
  // first. (Keeping the real list current is the push-to-main job's work, not the tests'.)
  assert.equal(run("--today=2026-01-01").status, 0);
  assert.equal(run("--check").status, 0, "the list is stable once built");
  // a new pattern: just its file
  writeFileSync(path.join(L, "zz-new.btlfx"), '/* btlfx {"btlfx":1,"id":"zz-new","name":"ZZ New","version":"1.0.0"} */\nfunction pixel(i){ rgb(10,10,10) }\n');
  // a new version of an existing one
  const candle = path.join(L, "candle.btlfx");
  writeFileSync(candle, readFileSync(candle, "utf8").replace(/"version":\s*"[^"]+"/, '"version": "9.9.9"'));
  rmSync(path.join(L, "fireflies.btlfx"));
  assert.equal(run("--check").status, 1);
  const r = run("--today=2030-01-02");
  assert.equal(r.status, 0, r.stderr);
  const idx = JSON.parse(readFileSync(path.join(L, "index.json"), "utf8"));
  const by = Object.fromEntries(idx.patterns.map(e => [e.file, e]));
  assert.deepEqual(by["zz-new.btlfx"], { file: "zz-new.btlfx", reviewed: true, added: "2030-01-02", version: "1.0.0" });
  assert.equal(by["candle.btlfx"].updated, "2030-01-02");
  assert.equal(by["candle.btlfx"].added, "2026-12-11");
  assert.equal(by["fireflies.btlfx"], undefined);
  assert.equal(by["ocean-waves.btlfx"].updated, undefined, "untouched patterns keep their dates");
  assert.equal(run("--check").status, 0, "running it again changes nothing");
  rmSync(tmp, { recursive: true, force: true });
});

test("checker: every file in the library folder is checked, and a wrong file name fails there", () => {
  const r = spawnSync(process.execPath, [path.join(root, "tools/btlfx-vet.mjs"), "--json"], { encoding: "utf8" });
  const j = JSON.parse(r.stdout);
  const files = readdirSync(path.join(root, "site/library")).filter(f => f.endsWith(".btlfx"));
  assert.equal(j.reports.length, files.length);
});

test("light toys: the browser build of the pad's toy code runs every toy in toys.json", async () => {
  const m = await WebAssembly.compile(readFileSync(path.join(root, "site/toys/toys.wasm")));
  const env = { sinf: Math.sin, cosf: Math.cos, expf: Math.exp, powf: Math.pow, exp2f: (x) => Math.pow(2, x), fminf: Math.min, fmaxf: Math.max };
  for (const imp of WebAssembly.Module.imports(m)) assert.ok(imp.module === "env" && imp.name in env, "unexpected import " + imp.module + "." + imp.name);
  const toys = JSON.parse(readFileSync(path.join(root, "site/toys/toys.json"), "utf8")).toys;
  assert.ok(toys.length >= 20);
  for (const t of toys) {
    const T = (await WebAssembly.instantiate(m, { env })).exports;
    assert.equal(T.offered(t.mode), t.extra ? 0 : 1, t.name + (t.extra ? " is an extra: off the pad's dial" : " is a toy the pad offers"));
    T.init(t.mode, 120, 7);
    let lit = 0;
    for (let f = 0; f < 90; f++) {
      if (f % 15 === 0) T.turn(f % 30 ? 4 : -3);
      if (t.mode === 20) T.music_bands(0.8, 0.5, 0.3, 0.6, 0.2, 0.4);
      if (t.mode === 19 && f % 10 === 0) T.music_hit(1, 0, 0, 0, 0);
      T.step(1 / 30);
      if (new Uint8Array(T.memory.buffer, T.frame(), 360).some(v => v > 0)) lit++;
    }
    assert.ok(lit > 30, t.name + " lights up");
  }
});
test("light toys: the games marked \"self\" play themselves for minutes, and a turned dial takes over", async () => {
  const m = await WebAssembly.compile(readFileSync(path.join(root, "site/toys/toys.wasm")));
  const env = { sinf: Math.sin, cosf: Math.cos, expf: Math.exp, powf: Math.pow, exp2f: (x) => Math.pow(2, x), fminf: Math.min, fmaxf: Math.max };
  const toys = JSON.parse(readFileSync(path.join(root, "site/toys/toys.json"), "utf8")).toys;
  for (const t of toys) {
    const T = (await WebAssembly.instantiate(m, { env })).exports;
    T.init(t.mode, 120, 7);
    assert.equal(T.self_play(1), t.self ? 1 : 0, t.name + (t.self ? " can play itself" : " isn't marked as playing itself"));
    if (!t.self) continue;
    const px = () => Buffer.from(new Uint8Array(T.memory.buffer, T.frame(), 360)).toString("latin1");
    const looks = new Set();
    let still = 0, stillest = 0, last = "";
    for (let f = 0; f < 30 * 180; f++) {
      T.step(1 / 30);
      const now = px();
      still = now === last ? still + 1 / 30 : 0; last = now;
      if (still > stillest) stillest = still;
      if (f % 30 === 0) looks.add(now);
    }
    // (Simon only has four sections to light, so it has fewer different looks than the others)
    assert.ok(looks.size > (t.id === "simon" ? 20 : 60) && stillest < 4 && T.moving(), t.name + " keeps playing (" + looks.size + " different moments of 180, still for " + stillest.toFixed(1) + " s at most)");
    for (const N of [60, 150]) {               // nobody pressed Play for what it does next, so it must stay calm
      const F = (await WebAssembly.instantiate(m, { env })).exports, meter = BT.Meter(N), leds = new Float32Array(N * 3);
      F.init(t.mode, N, 3); F.self_play(1);
      for (let f = 0; f < 40 * 300; f++) {
        F.step(1 / 40);
        const p = new Uint8Array(F.memory.buffer, F.frame(), N * 3);
        for (let i = 0; i < N * 3; i++) leds[i] = p[i] / 255;
        meter.feed(leds, 1 / 40);
      }
      const flash = meter.report().flashPerSec;
      assert.ok(flash <= 3, t.name + " playing itself on " + N + " LEDs flashes " + flash + " times a second");
    }
  }
});

// ---- board code: the translator (board/btlc.mjs) and the player (board/btlvm.h)
test("board: every library pattern translates", async () => {
  const { compileBoard } = await import("../site/board/btlc.mjs");
  const lib = path.join(root, "site/library");
  for (const f of readdirSync(lib).filter(f => f.endsWith(".btlfx"))) {
    const text = readFileSync(path.join(lib, f), "utf8");
    if (BT.dialUse(text).any) continue;        // played patterns run from the website only
    const p = BT.parse(text);
    const r = compileBoard(p.body, { lineOffset: p.headerLines });
    assert.ok(r.ok, f + ": " + JSON.stringify(r.errors));
    assert.ok(r.bytes.length < 8000, f + " board code is small");
  }
});

test("board: the rules name the line and say what to do", async () => {
  const { compileBoard } = await import("../site/board/btlc.mjs");
  const bad = (code, re) => { const r = compileBoard(code); assert.equal(r.ok, false, code); assert.match(r.errors.map(e => e.msg).join(" "), re); return r; };
  const r = bad("let a = [1, 2];\nfunction render() {\n  a.some(x => x > 1);\n}", /plain for loop/);
  assert.equal(r.errors[0].line, 3);
  bad("function render() { const s = `x${1}`; }", /template/);
  bad("function render() { if (1 == 2) {} }", /===/);
  bad("function render() { function inner() {} }", /top level/);
  bad("function render() { switch (1) {} }", /switch/);
  bad("function render() { const [a, b] = [1, 2]; }", /Unpacking/);
  bad("function render() { N = 5; }", /given by the player/);
  bad("function setup() {}", /render\(dt, t\) or pixel/);
  assert.ok(compileBoard("const ledOf = (i) => i * 2;\nlet list = [];\nfunction render(dt) { list.push({ x: ledOf(1) }); list.length = 0; for (const p of list) p.x += dt; }").ok);
});

test("board: the player makes the same picture as the website", { skip: spawnSync("g++", ["--version"]).status !== 0 && "needs g++" }, () => {
  const out = execFileSync("node", [path.join(root, "tools/board-check.mjs"), "--json", "--seconds=4",
    ...["breathe", "aurora", "fireflies", "candle"].map(n => path.join(root, "site/library", n + ".btlfx"))], { encoding: "utf8" });
  for (const r of JSON.parse(out)) {
    assert.ok(r.ok, r.name);
    for (const [shape, s] of Object.entries(r.shapes)) {
      assert.ok(s.ran, r.name + " " + shape + ": " + s.error);
      assert.ok(s.maxDiff < 0.01, r.name + " on " + shape + " differs by " + s.maxDiff);
    }
  }
});

test("board: damaged board code is refused or runs safely, never crashes", { skip: spawnSync("g++", ["--version"]).status !== 0 && "needs g++" }, async () => {
  const { compileBoard } = await import("../site/board/btlc.mjs");
  const dir = mkdtempSync(path.join(os.tmpdir(), "btlfuzz-")), exe = path.join(dir, "fuzz");
  execFileSync("g++", ["-O1", "-std=c++17", "-fsanitize=address,undefined", "-fno-sanitize-recover=all", "-o", exe, path.join(root, "board/host/fuzz.cpp")]);
  const files = ["breathe", "aurora", "fireflies", "btl-hourglass"].map(n => {
    const p = BT.parse(readFileSync(path.join(root, "site/library", n + ".btlfx"), "utf8"));
    const f = path.join(dir, n + ".btlb"); writeFileSync(f, compileBoard(p.body).bytes); return f;
  });
  const out = execFileSync(exe, files, { encoding: "utf8" });
  assert.match(out, /no crash/);
  rmSync(dir, { recursive: true, force: true });
});

test("board: every library pattern keeps running (no memory creeping up)", { skip: spawnSync("g++", ["--version"]).status !== 0 && "needs g++" }, () => {
  // three minutes of frames on every shape: a pattern that makes a new list or record each frame runs out
  const out = execFileSync("node", [path.join(root, "tools/board-check.mjs"), "--json", "--seconds=180"], { encoding: "utf8", maxBuffer: 1 << 26 });
  for (const r of JSON.parse(out)) {
    assert.ok(r.ok, r.name + " translates");
    for (const [shape, sh] of Object.entries(r.shapes)) assert.ok(sh.ran, r.name + " on " + shape + ": " + sh.error);
  }
});

// The WLED add-on, run against a stand-in for WLED (wled/host). Needs WLED's copy of ArduinoJson 6:
// set WLED_JSON to the folder holding ArduinoJson-v6.h, or it is fetched from WLED's repo.
function wledJson() {
  const want = "ArduinoJson-v6.h";
  for (const d of [process.env.WLED_JSON, path.join(os.tmpdir(), "btl-wled-json")]) if (d && existsSync(path.join(d, want))) return d;
  const d = path.join(os.tmpdir(), "btl-wled-json"); mkdirSync(d, { recursive: true });
  const r = spawnSync("curl", ["-fsSL", "--max-time", "30", "-o", path.join(d, want), "https://raw.githubusercontent.com/wled/WLED/v16.0.1/wled00/src/dependencies/json/ArduinoJson-v6.h"]);
  if (r.status !== 0) { rmSync(path.join(d, want), { force: true }); return null; }
  return d;
}
test("WLED add-on: files become effects without a restart, sliders are the pattern's settings, and failures are safe", { skip: spawnSync("g++", ["--version"]).status !== 0 && "needs g++" }, (t) => {
  const json = wledJson();
  if (!json) return t.skip("couldn't get WLED's ArduinoJson header");
  const dir = mkdtempSync(path.join(os.tmpdir(), "btl-wled-"));
  const src = path.join(dir, "src"), files = path.join(dir, "fs"); mkdirSync(files);
  const made = spawnSync("node", [path.join(root, "tools/btlp.mjs"), "--out=" + src], { encoding: "utf8" });
  assert.equal(made.status, 0, made.stdout);
  const exe = path.join(dir, "wledtest");
  const cc = spawnSync("g++", ["-std=c++17", "-g", "-O1", "-fsanitize=address,undefined", "-I" + path.join(root, "wled/host"), "-I" + path.join(root, "board"), "-I" + json, "-o", exe, path.join(root, "wled/host/test.cpp")], { encoding: "utf8" });
  assert.equal(cc.status, 0, cc.stderr);
  const run = spawnSync(exe, [files, src], { encoding: "utf8" });
  assert.equal(run.status, 0, run.stdout + run.stderr);
  assert.match(run.stdout, /all good/);
  // a brand new light: the starter patterns and the button, then the same light started again
  const fresh = path.join(dir, "new"); mkdirSync(fresh);
  for (const how of ["new", "again"]) {
    const r = spawnSync(exe, [fresh, how], { encoding: "utf8" });
    assert.equal(r.status, 0, how + ": " + r.stdout + r.stderr);
    assert.match(r.stdout, /all good/);
  }
});
test("WLED add-on: the sun timer is right all year with no internet, and after power cuts", { skip: spawnSync("g++", ["--version"]).status !== 0 && "needs g++" }, (t) => {
  const json = wledJson();
  if (!json) return t.skip("couldn't get WLED's ArduinoJson header");
  const dir = mkdtempSync(path.join(os.tmpdir(), "btl-sun-")), exe = path.join(dir, "suntest");
  const cc = spawnSync("g++", ["-std=c++17", "-O1", "-I" + path.join(root, "wled/host"), "-I" + path.join(root, "board"), "-I" + json, "-o", exe, path.join(root, "wled/host/sun_test.cpp")], { encoding: "utf8" });
  assert.equal(cc.status, 0, cc.stderr);
  const run = spawnSync(exe, [], { encoding: "utf8" });
  assert.equal(run.status, 0, run.stdout + run.stderr);
  assert.match(run.stdout, /all good/);
});
test("starter patterns: the light's file is up to date, and none of them flash", async () => {
  const s = await import("../tools/make-starters.mjs");
  assert.equal(readFileSync(path.join(root, "wled/btl_patterns/starters.h"), "utf8").replace(/\r\n/g, "\n"), s.header(s.LIGHT), "run node tools/make-starters.mjs");
  for (const id of new Set([...s.LIGHT, ...s.PAD])) {
    assert.equal(BT.check(lib(id + ".btlfx"), compile, { N: 60, seconds: 4 }).flashing, false, id + " must not flash");
  }
});
test("WLED add-on: the light's page is valid and board files carry the settings", async () => {
  const page = readFileSync(path.join(root, "wled/btl_patterns/btl_page.h"), "utf8");
  const js = /<script>([\s\S]*?)<\/script>/.exec(page)[1];
  assert.doesNotThrow(() => new vm.Script(js), "the page's script parses");
  assert.ok(!page.includes(')BTLPAGE"', page.indexOf("<script>")) || page.indexOf(')BTLPAGE"') > page.indexOf("</script>"), "the page text ends after the script");
  // typing in where the light is
  const { place, wrongSide } = new Function(/const place=v=>[\s\S]*?wrongSide=.*?;/.exec(js)[0] + "return { place, wrongSide }")();
  for (const v of ["39.74, -104.99", "39.74 -104.99", "39.74 N, 104.99 W", "39.74\u00b0 N 104.99\u00b0 W", "39.74n,104.99w"]) assert.deepEqual(place(v), ["39.74", "-104.99"], v);
  assert.deepEqual(place("33.87 S, 151.21 E"), ["-33.87", "151.21"]);
  assert.deepEqual(place("40, -105"), ["40.00", "-105.00"]);
  for (const v of ["", "Denver", "39.74", "91, 0", "0, 181", "39.74, -104.99, 5"]) assert.equal(place(v), null, v);
  assert.ok(wrongSide(105, -105) && !wrongSide(-105, -105) && !wrongSide(-120, -105) && !wrongSide(2, 15) && !wrongSide(151, 150) && !wrongSide(178, 180), "a forgotten minus is noticed");
  const ver = readFileSync(path.join(root, "wled/VERSION"), "utf8").trim();
  assert.ok(readFileSync(path.join(root, "wled/btl_patterns/btl_patterns.cpp"), "utf8").includes('#define BTL_ADDON_VERSION "' + ver + '"'), "the add-on's version matches wled/VERSION");
  const { boardFile, unpackBoard } = await import("../site/board/btlc.mjs");
  const p = BT.parse(lib("btl-hourglass.btlfx"));
  const f = boardFile(p.body, p.headerLines, p.meta, BT.defaultParams(p.meta), false);
  const m = unpackBoard(f.file).meta;
  assert.deepEqual(m.ui[0], ["interval", "Time between drips", "r", 0.1, 3, 0.1]);
  assert.deepEqual(m.ui.find(u => u[0] === "colors").slice(2), ["c", 6]);
  assert.deepEqual(m.ui.find(u => u[0] === "flip").slice(2), ["t"]);
  assert.ok(Object.keys(m.params).every(k => m.ui.some(u => u[0] === k)), "every setting is in the list");
});

test("played patterns: the dials reach the pattern, old names are safe, and the check plays it", () => {
  const txt = lib("dial-comet.btlfx");
  assert.deepEqual(BT.dialUse(txt), { dial: true, dial2: true, any: true });
  assert.equal(BT.dialUse(lib("aurora.btlfx")).any, false);
  const inst = BT.instantiate(txt, compile, { N: 60, seed: 1 });
  const brightest = () => { let b = 0, at = -1; for (let i = 0; i < 60; i++) { const v = inst.leds[i * 3] + inst.leds[i * 3 + 1] + inst.leds[i * 3 + 2]; if (v > b) { b = v; at = i; } } return at; };
  for (let f = 0; f < 10; f++) inst.frame(1 / 30, f / 30);
  const rest = brightest();
  inst.setInput({ turn: 3 }); inst.setInput({ turn: 2 });            // clicks add up until the next frame
  for (let f = 0; f < 30; f++) inst.frame(1 / 30, f / 30);
  const fwd = brightest();
  inst.setInput({ turn: -12 });
  for (let f = 0; f < 30; f++) inst.frame(1 / 30, f / 30);
  assert.ok(fwd > rest + 5 && brightest() < rest - 5, "turning one way then the other moves it: " + [rest, fwd, brightest()]);
  inst.setInput({ turn: "9", turn2: NaN, tap2: 0 }); inst.setInput(null); inst.setInput({ turn: 1e9 });   // rubbish counts as nothing
  const before = brightest(); for (let f = 0; f < 5; f++) inst.frame(1 / 30, 0);
  assert.ok(Math.abs(brightest() - before) <= 1);
  // a pattern with its own variable called dial keeps it and isn't "played"
  const own = '/* btlfx {"btlfx":1,"id":"own-dial","name":"Own dial","version":"1.0.0","leds":30} */\nlet dial = 3; // dial.turn in a comment\nfunction render(dt){ for (let i = 0; i < N; i++) set(i, dial / 10, 0, 0); }';
  assert.equal(BT.dialUse(own).any, false);
  assert.ok(Math.abs(BT.instantiate(own, compile, { N: 5 }).frame(0.03, 0)[0] - 0.3) < 1e-6);
  // the checker plays it, and reports that it is played
  const r = BT.check(txt, compile, { N: 100, seconds: 10 });
  assert.ok(r.ok && r.dials.any && r.stats.brightnessAvg > 0.002, JSON.stringify(r.errors));
  // the hands are the same every time
  assert.deepEqual(BT.testHands(77, 30), BT.testHands(77, 30));
});
test("played patterns: boards say why they can't keep one", async () => {
  const { boardFile } = await import("../site/board/btlc.mjs");
  const p = BT.parse(lib("dial-comet.btlfx"));
  const f = boardFile(p.body, p.headerLines, p.meta, BT.defaultParams(p.meta), false);
  assert.equal(f.ok, false);
  assert.match(f.errors[0].msg, /reads the dials/);
});

// ---------------------------------------------------------------- finding patterns by describing them
const Search = createRequire(import.meta.url)(path.join(root, "site/search.js"));
const catalogue = () => JSON.parse(readFileSync(path.join(root, "site/library/catalog.json"), "utf8"));
const searchAll = () => { const c = catalogue(); return Search.build([...c.patterns.map(p => ({ ...p, kind: "pattern" })), ...c.toys.map(t => ({ ...t, description: t.how, kind: "toy" }))]); };

test("what it looks like: the checker names what the lights do", () => {
  const N = 120, run = (draw, seconds = 6) => { const L = BT.Looker(N), dt = 1 / 30; for (let f = 0; f < seconds * 30; f++) { const leds = new Float32Array(N * 3); draw(leds, f, f * dt); L.feed(leds, dt); } return L.report(); };
  // a dot with a fading tail that runs one way, changing colour
  const comet = run((leds, f, t) => { const head = (f * 1.5) % N; for (let k = 0; k < 12; k++) { const i = Math.floor(head - k); if (i < 0) continue; const [r, g, b] = hsv((t * 0.3) % 1, 1, 1 - k / 12); leds[i * 3] = r; leds[i * 3 + 1] = g; leds[i * 3 + 2] = b; } });
  for (const w of ["a few lights", "travels", "leaves a trail", "changes colour"]) assert.ok(comet.tags.includes(w), "comet should be \"" + w + "\": " + comet.tags);
  assert.ok(!comet.tags.includes("sparkles") && !comet.tags.includes("fills the strip"));
  // the whole strip one steady blue
  const still = run((leds) => { for (let i = 0; i < N; i++) leds[i * 3 + 2] = 0.8; });
  assert.deepEqual(still.tags, ["fills the strip", "still"]); assert.deepEqual(still.colours, ["blue"]);
  // the whole strip getting brighter and dimmer
  const breathe = run((leds, f, t) => { for (let i = 0; i < N; i++) leds[i * 3] = 0.5 + 0.45 * Math.sin(t * 2); });
  assert.ok(breathe.tags.includes("pulses") && breathe.tags.includes("fills the strip") && !breathe.tags.includes("travels"), String(breathe.tags));
  // white points popping up at random
  const rnd = BT.mulberry32(5);
  const spark = run((leds, f) => { if (f % 3 === 0) spark_at = 6 + Math.floor(rnd() * (N - 12)); for (let c = 0; c < 3; c++) leds[spark_at * 3 + c] = 1; });
  assert.ok(spark.tags.includes("sparkles") && spark.colours.includes("white"), String(spark.tags) + " " + spark.colours);
  // a rainbow along the strip
  const bow = run((leds, f, t) => { for (let i = 0; i < N; i++) { const [r, g, b] = hsv((i / N + t * 0.05) % 1, 1, 1); leds[i * 3] = r; leds[i * 3 + 1] = g; leds[i * 3 + 2] = b; } });
  assert.ok(bow.tags.includes("rainbow") && bow.tags.includes("fills the strip"), String(bow.tags));
  // nothing lit: nothing to say
  assert.deepEqual(run(() => {}).tags, []);
  // only words from the published list
  for (const r of [comet, still, breathe, spark, bow]) for (const w of r.tags) assert.ok(BT.LOOK_WORDS.includes(w), w);
});
let spark_at = 10;
// hue 0 to 1 -> [r, g, b], 0 to 1 (for drawing test frames)
function hsv(h, sat, val) { const i = Math.floor(h * 6), f = h * 6 - i, p = val * (1 - sat), q = val * (1 - f * sat), t = val * (1 - (1 - f) * sat); return [[val, t, p], [q, val, p], [p, val, t], [p, q, val], [t, p, val], [val, p, q]][i % 6]; }

test("one file for the pad: several board files go in and come out the same", async () => {
  const { boardFile, packSet, unpackSet, unpackBoard, SET_MAX } = await import("../site/board/btlc.mjs");
  const files = ["btl-hourglass", "candle", "btl-pinball"].map(id => { const p = BT.parse(readFileSync(path.join(root, "site/library", id + ".btlfx"), "utf8")); return boardFile(p.body, p.headerLines, p.meta, BT.defaultParams(p.meta), false).file; });
  const set = packSet(files), back = unpackSet(set);
  assert.equal(back.length, 3);
  back.forEach((b, i) => assert.deepEqual([...b], [...files[i]]));
  assert.equal(unpackBoard(back[2]).meta.id, "btl-pinball");
  assert.throws(() => unpackSet(set.subarray(0, set.length - 5)), /cut short/);
  assert.throws(() => unpackSet(files[0]), /not a set/);
  assert.throws(() => packSet(Array(SET_MAX + 1).fill(files[1])));
});

test("search: an everyday description finds the closest patterns first", () => {
  const idx = searchAll(), top = (q, n = 3) => Search.search(idx, q).slice(0, n).map(r => r.entry.id);
  const beam = top("a small beam of light that travels and changes color as it goes leaving a trail of sparkles behind", 2);
  assert.deepEqual(beam.sort(), ["dial-comet", "rainbow-comet"]);
  assert.equal(top("northern lights")[0], "aurora");
  assert.deepEqual(top("falling green code", 2).sort(), ["btl-matrix", "matrix"]);   // the pattern and the toy
  assert.equal(top("police")[0], "police-lights");
  assert.equal(top("sand timer")[0].slice(0, 13), "btl-hourglass");
  assert.equal(top("ping pong game")[0], "pong");
  assert.equal(top("blue waves")[0], "ocean-waves");
  assert.equal(top("racing comet")[0], "rainbow-comet");                        // the word typed beats its synonyms
  assert.ok(top("something calm and warm for bedtime", 4).includes("amber-ember"));
  assert.ok(top("spar", 8).includes("fireflies"));                              // half-typed words still find things
  assert.deepEqual(Search.search(idx, "qqqzzz"), []);
  assert.deepEqual(Search.search(idx, "the a of and"), []);                     // nothing but filler: no search
  // words that mean the same count as one idea; filler is dropped
  assert.deepEqual(Search.ideas("A twinkling streak that races"), ["sparkle", "beam", "travel"]);
});

test("search: holds up on a library of thousands", () => {
  const big = Array.from({ length: 5000 }, (_, k) => ({ id: "p" + k, name: "Pattern " + k, looks: k % 50 === 7 ? "a red comet with a long trail" : "the whole strip glows " + ["blue", "green", "pink"][k % 3], tags: ["calm"] }));
  const idx = Search.build(big), t0 = Date.now(), r = Search.search(idx, "red comet with a trail");
  assert.ok(Date.now() - t0 < 500, "a search over 5,000 took " + (Date.now() - t0) + " ms");
  assert.equal(r.length, 100); assert.ok(r.every(x => x.entry.looks.startsWith("a red comet")));
});

test("the catalogue matches the library and is up to date", () => {
  const c = catalogue(), files = readdirSync(path.join(root, "site/library")).filter(f => f.endsWith(".btlfx"));
  assert.equal(c.patterns.length, files.length);
  for (const p of c.patterns) {
    assert.ok(files.includes(p.file) && p.id && p.name && p.version, p.file);
    assert.ok(p.looks && p.looks.length >= 25, p.id + " needs a looks line");
    for (const w of p.seen) assert.ok(BT.LOOK_WORDS.includes(w), p.id + ": " + w);
    assert.equal(p.code, undefined);                                           // never the code itself
  }
  assert.ok(c.toys.length >= 20 && c.toys.every(t => t.id && t.name && t.looks));
  const txt = readFileSync(path.join(root, "site/library/catalog.txt"), "utf8"), llms = readFileSync(path.join(root, "site/llms.txt"), "utf8");
  for (const p of c.patterns) assert.ok(txt.includes("#/p/" + p.id), p.id + " missing from catalog.txt");
  assert.ok(llms.includes("library/catalog.txt") && llms.includes("library/catalog.json") && llms.startsWith("# BTL Patterns"));
  const r = spawnSync(process.execPath, [path.join(root, "tools/build-index.mjs"), "--check"], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stdout + r.stderr);
});
