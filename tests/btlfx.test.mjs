// Tests for the BTL Patterns engine (site/engine/btlfx-core.js) and the vetting tool.
// Run: node --test tests/btlfx.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync, readdirSync } from "node:fs";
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

test("the strobe fixture fails the flash check, library patterns pass", () => {
  const r = BT.check(fixture("strobe.btlfx"), compile, { N: 60, seconds: 4 });
  assert.equal(r.ok, false);
  assert.match(r.errors.join(" "), /strobe/);
  assert.ok(r.stats.flashPerSec > 3);
  const ok = BT.check(lib("amber-ember.btlfx"), compile, { N: 60, seconds: 4 });
  assert.equal(ok.ok, true, ok.errors.join(";"));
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
