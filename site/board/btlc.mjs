// BTL board translator: turns a .btlfx pattern (JavaScript that follows docs/BOARDS.md) into board
// code for the player in board/btlvm.h. Runs in Node and in the browser.
//
//   import { compileBoard } from "./btlc.mjs";
//   const r = compileBoard(body);   // body = the pattern's code (after the header)
//   r.ok, r.errors [{line, msg}], r.bytes (Uint8Array), r.info {functions, globals, symbols, codeBytes}
//
// The format and the opcode and helper numbers must match btlvm.h (FORMAT, OP, HELPERS below).
import { parse } from "./vendor/acorn.mjs";

export const FORMAT = 2;

// Opcodes. Stores and sets leave the stored value on the stack (the translator pops it when unused).
export const OP = Object.fromEntries([
  "NOP", "PUSHK", "PUSHNULL", "PUSHSYM", "LOADG", "STOREG", "LOADL", "STOREL", "GETIDX", "SETIDX",
  "GETF", "SETF", "LEN", "ADD", "SUB", "MUL", "DIV", "MOD", "NEG", "NOT", "LT", "LE", "GT", "GE", "EQ", "NE",
  "BAND", "BOR", "BXOR", "SHL", "SHR", "USHR", "BNOT", "JMP", "JF", "JT", "JFK", "JTK", "CALL", "CALLB",
  "RET", "RETV", "POP", "DUP", "DUP2", "NEWARR", "NEWARRN", "NEWREC", "PUSH", "APOP", "REMOVEAT",
  "INSERTAT", "SPLICE", "DELETE", "FILL", "INDEXOF", "INCLUDES", "SETLEN",
  // pairs fused by the tidy-up pass (optimize below), so the player does one step instead of two
  "STORELP", "STOREGP", "LOADGF", "LOADLF", "KADD", "KSUB", "KMUL", "KDIV", "LOADL2",
  "JFLT", "JFLE", "JFGT", "JFGE", "JFEQ", "JFNE", "SETFP", "SETIDXP",
].map((n, i) => [n, i]));

// Bytes after each opcode (NEWREC: 1 + 2 per field). Must match btlvm.h.
const OPLEN = (() => {
  const L = {}; for (const n of Object.keys(OP)) L[n] = 0;
  Object.assign(L, { PUSHK: 2, PUSHSYM: 2, LOADG: 2, STOREG: 2, LOADL: 1, STOREL: 1, GETF: 3, SETF: 3, JMP: 2, JF: 2, JT: 2,
    JFK: 2, JTK: 2, CALL: 3, CALLB: 2, NEWARR: 1, STORELP: 1, STOREGP: 2, LOADGF: 5, LOADLF: 4, KADD: 2, KSUB: 2, KMUL: 2,
    KDIV: 2, LOADL2: 2, JFLT: 2, JFLE: 2, JFGT: 2, JFGE: 2, JFEQ: 2, JFNE: 2, SETFP: 3 });
  return L;
})();
const OPNAME = Object.fromEntries(Object.entries(OP).map(([n, i]) => [i, n]));
const JUMPS = new Set(["JMP", "JF", "JT", "JFK", "JTK", "JFLT", "JFLE", "JFGT", "JFGE", "JFEQ", "JFNE"]);
const instrLen = (code, at) => { const n = OPNAME[code[at]]; return 1 + (n === "NEWREC" ? 1 + 2 * code[at + 1] : OPLEN[n]); };

// Tidy-up pass over one function's code: fuses common pairs (load a field, add a constant, store and
// drop, compare and jump...) into one instruction, then lays the code out again and fixes the jumps.
// A pair is only fused when nothing jumps to its second half.
function optimize(code) {
  const ins = [];
  for (let at = 0; at < code.length;) { const n = instrLen(code, at); ins.push({ at, op: OPNAME[code[at]], b: code.slice(at + 1, at + n) }); at += n; }
  const rel16 = (b, i = 0) => { const v = b[i] | (b[i + 1] << 8); return v & 0x8000 ? v - 0x10000 : v; };
  for (const x of ins) if (JUMPS.has(x.op)) x.target = x.at + 1 + x.b.length + rel16(x.b);
  const targets = new Set(ins.filter(x => x.target !== undefined).map(x => x.target));
  const CMP = { LT: "JFLT", LE: "JFLE", GT: "JFGT", GE: "JFGE", EQ: "JFEQ", NE: "JFNE" };
  const KOP = { ADD: "KADD", SUB: "KSUB", MUL: "KMUL", DIV: "KDIV" };
  const out = [];
  for (let i = 0; i < ins.length; i++) {
    const a = ins[i], b = ins[i + 1];
    if (b && !targets.has(b.at)) {
      let f = null;
      if (a.op === "STOREL" && b.op === "POP") f = { op: "STORELP", b: a.b };
      else if (a.op === "STOREG" && b.op === "POP") f = { op: "STOREGP", b: a.b };
      else if (a.op === "SETF" && b.op === "POP") f = { op: "SETFP", b: a.b };
      else if (a.op === "SETIDX" && b.op === "POP") f = { op: "SETIDXP", b: [] };
      else if (a.op === "LOADG" && b.op === "GETF") f = { op: "LOADGF", b: [...a.b, ...b.b] };
      else if (a.op === "LOADL" && b.op === "GETF") f = { op: "LOADLF", b: [...a.b, ...b.b] };
      else if (a.op === "PUSHK" && KOP[b.op]) f = { op: KOP[b.op], b: a.b };
      else if (a.op === "LOADL" && b.op === "LOADL") f = { op: "LOADL2", b: [...a.b, ...b.b] };
      else if (CMP[a.op] && b.op === "JF") f = { op: CMP[a.op], b: b.b, target: b.target };
      else if (a.op === "POP" && (b.op === "RET")) f = { op: "RET", b: [] };
      if (f) { f.at = a.at; out.push(f); i++; continue; }
    }
    out.push(a);
  }
  const where = new Map(); let pos = 0;
  for (const x of out) { where.set(x.at, pos); x.newAt = pos; pos += 1 + x.b.length; }
  const res = new Uint8Array(pos);
  for (const x of out) {
    res[x.newAt] = OP[x.op]; const bytes = Array.from(x.b);
    if (x.target !== undefined) {
      if (!where.has(x.target)) throw new Fail(null, "Internal: a jump lost its target");
      const r = where.get(x.target) - (x.newAt + 3); bytes[0] = r & 255; bytes[1] = (r >> 8) & 255;
    }
    res.set(bytes, x.newAt + 1);
  }
  return res;
}

// Helpers the player provides, in this order (CALLB index). Math.* map to the same table.
export const HELPERS = ["rgb", "hsv", "set", "setHSV", "add", "addHSV", "get", "fade", "clear", "clamp", "mix",
  "smoothstep", "wave", "tri", "noise", "random", "randomInt", "palette", "setPalette", "addPalette", "now",
  "abs", "floor", "ceil", "round", "min", "max", "pow", "sqrt", "exp", "log", "sin", "cos", "tan", "atan2",
  "sign", "trunc"];
const MATH = new Set(["abs", "floor", "ceil", "round", "min", "max", "pow", "sqrt", "exp", "log", "sin", "cos", "tan", "atan2", "sign", "trunc"]);
// Names the player gives every pattern, at these global slots.
export const HOST_GLOBALS = ["N", "layout", "params", "audio", "PI2"];
// Entry points looked up by name.
const ENTRIES = ["setup", "render", "pixel", "frame"];
const CLOSURE_METHODS = new Set(["some", "every", "map", "forEach", "reduce", "filter", "find", "findIndex", "sort", "flatMap"]);
const ARRAY_CTORS = new Set(["Array", "Float32Array", "Int32Array", "Uint8Array", "Float64Array", "Int16Array", "Uint16Array"]);

class Fail extends Error { constructor(node, msg) { super(msg); this.line = node && node.loc ? node.loc.start.line : 0; } }

export function compileBoard(body, opts = {}) {
  const lineOffset = opts.lineOffset || 0;
  let ast;
  try { ast = parse(body, { ecmaVersion: 2022, sourceType: "script", locations: true }); }
  catch (e) { return { ok: false, errors: [{ line: (e.loc ? e.loc.line : 0) + lineOffset, msg: "Couldn't read the code: " + e.message.replace(/\s*\(\d+:\d+\)$/, "") }] }; }

  const errors = [];
  const consts = [], constIdx = new Map();
  const syms = [], symIdx = new Map();
  const globals = new Map(HOST_GLOBALS.map((n, i) => [n, i]));
  const funcs = [];            // {name, params, node, isArrow}
  const funcIdx = new Map();
  const code = [];
  const err = (node, msg) => { throw new Fail(node, msg); };

  const k = (v) => { const key = Object.is(v, -0) ? "-0" : String(v); if (!constIdx.has(key)) { constIdx.set(key, consts.length); consts.push(v); } return constIdx.get(key); };
  const sym = (s) => { if (!symIdx.has(s)) { symIdx.set(s, syms.length); syms.push(s); } return symIdx.get(s); };
  const emit = (...b) => { for (const x of b) code.push(x & 255); };
  const u16 = (v) => emit(v & 255, v >> 8);
  const op = (name) => emit(OP[name]);
  const here = () => code.length;
  const jump = (name) => { op(name); const at = here(); u16(0); return at; };
  const patch = (at, to) => { const rel = to - (at + 2); if (rel < -32768 || rel > 32767) throw new Fail(null, "A function is too long for the board"); code[at] = rel & 255; code[at + 1] = (rel >> 8) & 255; };
  const jumpTo = (name, to) => { op(name); const at = here(); u16(0); patch(at, to); };

  // ---- pass 1: top-level functions and globals
  const top = [];
  for (const st of ast.body) {
    if (st.type === "FunctionDeclaration") { addFunc(st.id.name, st); continue; }
    if (st.type === "VariableDeclaration") {
      const rest = [];
      for (const d of st.declarations) {
        if (d.id.type !== "Identifier") { errors.push(at(d, "Unpacking (const [a, b] = ...) isn't supported on boards: use separate lines")); continue; }
        const init = d.init;
        if (st.kind === "const" && init && (init.type === "ArrowFunctionExpression" || init.type === "FunctionExpression")) { addFunc(d.id.name, init); continue; }
        if (!globals.has(d.id.name)) globals.set(d.id.name, globals.size);
        rest.push(d);
      }
      if (rest.length) top.push({ ...st, declarations: rest });
      continue;
    }
    top.push(st);
  }
  function addFunc(name, node) {
    if (funcIdx.has(name)) { errors.push(at(node, "\"" + name + "\" is defined twice")); return; }
    funcIdx.set(name, funcs.length + 1);         // 0 is the top-level code
    funcs.push({ name, node });
  }
  function at(node, msg) { return { line: (node.loc ? node.loc.start.line : 0) + lineOffset, msg }; }

  // ---- pass 2: compile each function
  const fnTable = [];   // {name, nparams, nlocals, offset}
  let F = null;         // current function: {scopes: [Map], nlocals, loops: []}

  function newFn() { return { scopes: [new Map()], nlocals: 0, loops: [] }; }
  function declare(name, node) {
    const s = F.scopes[F.scopes.length - 1];
    if (s.has(name)) err(node, "\"" + name + "\" is declared twice here");
    if (F.nlocals >= 255) err(node, "Too many local names in one function (the board allows 255)");
    s.set(name, F.nlocals); return F.nlocals++;
  }
  function hidden() { if (F.nlocals >= 255) throw new Fail(null, "Too many local names in one function"); return F.nlocals++; }
  function lookup(name) {
    if (F) for (let i = F.scopes.length - 1; i >= 0; i--) if (F.scopes[i].has(name)) return { kind: "local", slot: F.scopes[i].get(name) };
    if (globals.has(name)) return { kind: "global", slot: globals.get(name) };
    return null;
  }

  function compileFunction(name, node, isTop) {
    F = newFn();
    const offset = here();
    let nparams = 0;
    if (!isTop) {
      for (const p of node.params) {
        if (p.type !== "Identifier") err(p, "Default values, unpacking and ...rest in function inputs aren't supported on boards");
        declare(p.name, p); nparams++;
      }
      if (node.body.type !== "BlockStatement") { expr(node.body); op("RETV"); }
      else { block(node.body.body, true); op("RET"); }
    } else {
      for (const st of node) stmt(st);
      op("RET");
    }
    if (!opts.noOptimize) { const tidy = optimize(code.slice(offset)); code.length = offset; for (const x of tidy) code.push(x); }
    fnTable.push({ name, nparams, nlocals: F.nlocals, offset });
    F = null;
  }

  function block(list, noScope) {
    if (!noScope) F.scopes.push(new Map());
    for (const fn of list) if (fn.type === "FunctionDeclaration") err(fn, "Functions inside functions aren't supported on boards: move \"" + fn.id.name + "\" to the top level");
    for (const st of list) stmt(st);
    if (!noScope) F.scopes.pop();
  }

  function stmt(s) {
    switch (s.type) {
      case "EmptyStatement": return;
      case "ExpressionStatement": expr(s.expression, false); return;
      case "VariableDeclaration":
        for (const d of s.declarations) {
          if (d.id.type !== "Identifier") err(d, "Unpacking (const [a, b] = ...) isn't supported on boards: use separate lines");
          if (d.init && (d.init.type === "ArrowFunctionExpression" || d.init.type === "FunctionExpression")) err(d, "Functions inside functions aren't supported on boards: move \"" + d.id.name + "\" to the top level");
          if (F.scopes.length === 1 && isTopLevel) {           // a top-level global
            if (d.init) { expr(d.init); op("STOREG"); u16(globals.get(d.id.name)); op("POP"); }
            continue;
          }
          if (d.init) expr(d.init); else op("PUSHNULL");
          const slot = declare(d.id.name, d);
          op("STOREL"); emit(slot); op("POP");
        }
        return;
      case "BlockStatement": block(s.body); return;
      case "IfStatement": {
        expr(s.test); const jf = jump("JF");
        stmt(s.consequent);
        if (s.alternate) { const je = jump("JMP"); patch(jf, here()); stmt(s.alternate); patch(je, here()); }
        else patch(jf, here());
        return;
      }
      case "WhileStatement": {
        const loop = { breaks: [], conts: [] }; F.loops.push(loop);
        const top = here(); expr(s.test); const jf = jump("JF");
        stmt(s.body);
        loop.conts.forEach(a => patch(a, top)); jumpTo("JMP", top); patch(jf, here());
        loop.breaks.forEach(a => patch(a, here())); F.loops.pop();
        return;
      }
      case "DoWhileStatement": {
        const loop = { breaks: [], conts: [] }; F.loops.push(loop);
        const top = here(); stmt(s.body);
        loop.conts.forEach(a => patch(a, here())); expr(s.test); jumpTo("JT", top);
        loop.breaks.forEach(a => patch(a, here())); F.loops.pop();
        return;
      }
      case "ForStatement": {
        F.scopes.push(new Map());
        if (s.init) { if (s.init.type === "VariableDeclaration") stmt(s.init); else expr(s.init, false); }
        const loop = { breaks: [], conts: [] }; F.loops.push(loop);
        const top = here(); let jf = null;
        if (s.test) { expr(s.test); jf = jump("JF"); }
        stmt(s.body);
        loop.conts.forEach(a => patch(a, here()));
        if (s.update) expr(s.update, false);
        jumpTo("JMP", top);
        if (jf !== null) patch(jf, here());
        loop.breaks.forEach(a => patch(a, here())); F.loops.pop();
        F.scopes.pop();
        return;
      }
      case "ForOfStatement": {
        F.scopes.push(new Map());
        const la = hidden(), li = hidden();
        expr(s.right); op("STOREL"); emit(la); op("POP");
        op("PUSHK"); u16(k(0)); op("STOREL"); emit(li); op("POP");
        let target;
        if (s.left.type === "VariableDeclaration") {
          const d = s.left.declarations[0];
          if (d.id.type !== "Identifier") err(d, "Unpacking in for...of isn't supported on boards");
          target = { kind: "local", slot: declare(d.id.name, d) };
        } else if (s.left.type === "Identifier") { target = lookup(s.left.name); if (!target) err(s.left, "Unknown name \"" + s.left.name + "\""); }
        else err(s.left, "for...of needs a plain name");
        const loop = { breaks: [], conts: [] }; F.loops.push(loop);
        const top = here();
        op("LOADL"); emit(li); op("LOADL"); emit(la); op("LEN"); op("LT"); const jf = jump("JF");
        op("LOADL"); emit(la); op("LOADL"); emit(li); op("GETIDX"); store(target); op("POP");
        stmt(s.body);
        loop.conts.forEach(a => patch(a, here()));
        op("LOADL"); emit(li); op("PUSHK"); u16(k(1)); op("ADD"); op("STOREL"); emit(li); op("POP");
        jumpTo("JMP", top); patch(jf, here());
        loop.breaks.forEach(a => patch(a, here())); F.loops.pop();
        F.scopes.pop();
        return;
      }
      case "BreakStatement": if (s.label) err(s, "Labels aren't supported on boards"); if (!F.loops.length) err(s, "break outside a loop"); F.loops[F.loops.length - 1].breaks.push(jump("JMP")); return;
      case "ContinueStatement": if (s.label) err(s, "Labels aren't supported on boards"); if (!F.loops.length) err(s, "continue outside a loop"); F.loops[F.loops.length - 1].conts.push(jump("JMP")); return;
      case "ReturnStatement": if (s.argument) { expr(s.argument); op("RETV"); } else op("RET"); return;
      case "FunctionDeclaration": err(s, "Functions inside functions aren't supported on boards: move \"" + s.id.name + "\" to the top level"); return;
      case "SwitchStatement": err(s, "switch isn't supported on boards: use if / else if"); return;
      case "TryStatement": case "ThrowStatement": err(s, "try / throw aren't supported on boards"); return;
      case "ClassDeclaration": err(s, "Classes aren't supported on boards: use records like { x: 0 }"); return;
      case "ForInStatement": err(s, "for...in isn't supported on boards: use for...of or a counting loop"); return;
      case "LabeledStatement": err(s, "Labels aren't supported on boards"); return;
      default: err(s, "\"" + s.type + "\" isn't supported on boards");
    }
  }
  let isTopLevel = false;

  function store(t) { if (t.kind === "local") { op("STOREL"); emit(t.slot); } else { op("STOREG"); u16(t.slot); } }
  function load(t) { if (t.kind === "local") { op("LOADL"); emit(t.slot); } else { op("LOADG"); u16(t.slot); } }

  const BIN = { "+": "ADD", "-": "SUB", "*": "MUL", "/": "DIV", "%": "MOD", "<": "LT", "<=": "LE", ">": "GT", ">=": "GE",
    "===": "EQ", "!==": "NE", "&": "BAND", "|": "BOR", "^": "BXOR", "<<": "SHL", ">>": "SHR", ">>>": "USHR" };

  // Compile an expression. want=false: the caller doesn't need its value (statements), so nothing is left.
  function expr(e, want = true) {
    switch (e.type) {
      case "Literal": {
        if (!want) return;
        if (typeof e.value === "number") { op("PUSHK"); u16(k(e.value)); }
        else if (typeof e.value === "boolean") { op("PUSHK"); u16(k(e.value ? 1 : 0)); }
        else if (e.value === null) op("PUSHNULL");
        else if (typeof e.value === "string") { op("PUSHSYM"); u16(sym(e.value)); }
        else err(e, "This kind of value isn't supported on boards");
        return;
      }
      case "Identifier": {
        if (e.name === "undefined") { if (want) op("PUSHNULL"); return; }
        if (e.name === "Infinity") { if (want) { op("PUSHK"); u16(k(Infinity)); } return; }
        if (e.name === "NaN") { if (want) { op("PUSHK"); u16(k(NaN)); } return; }
        const t = lookup(e.name);
        if (!t && (e.name === "dial" || e.name === "dial2")) err(e, "It reads the dials. Played patterns can't be kept on a board yet: they play from the website (Play on my lights)");
        if (!t) { if (funcIdx.has(e.name) || HELPERS.includes(e.name)) err(e, "Functions can only be called on boards, not passed around (\"" + e.name + "\")"); err(e, "Unknown name \"" + e.name + "\""); }
        if (want) load(t);
        return;
      }
      case "TemplateLiteral": err(e, "Text you build (template strings) isn't supported on boards"); return;
      case "ArrayExpression": {
        if (e.elements.length > 255) err(e, "A list written out can have at most 255 items on boards");
        for (const el of e.elements) { if (!el) err(e, "Gaps in lists aren't supported"); if (el.type === "SpreadElement") err(el, "Spreading (...list) isn't supported on boards"); expr(el); }
        op("NEWARR"); emit(e.elements.length); if (!want) op("POP"); return;
      }
      case "ObjectExpression": {
        if (e.properties.length > 255) err(e, "A record can have at most 255 fields");
        const ids = [];
        for (const p of e.properties) {
          if (p.type !== "Property" || p.kind !== "init" || p.method || p.computed) err(p, "Records only take plain fields like { x: 0 } on boards");
          const name = p.key.type === "Identifier" ? p.key.name : String(p.key.value);
          ids.push(sym(name)); expr(p.value);
        }
        op("NEWREC"); emit(ids.length); ids.forEach(u16); if (!want) op("POP"); return;
      }
      case "UnaryExpression": {
        if (e.operator === "typeof") err(e, "typeof isn't supported on boards");
        if (e.operator === "delete") err(e, "delete isn't supported on boards");
        if (e.operator === "+") { expr(e.argument, want); return; }
        if (e.operator === "void") { expr(e.argument, false); if (want) op("PUSHNULL"); return; }
        expr(e.argument);
        op({ "-": "NEG", "!": "NOT", "~": "BNOT" }[e.operator]);
        if (!want) op("POP"); return;
      }
      case "BinaryExpression": {
        if (e.operator === "==" || e.operator === "!=") err(e, "Use " + e.operator + "= instead of " + e.operator + " (they're the same on boards, not in JavaScript)");
        if (e.operator === "in" || e.operator === "instanceof") err(e, e.operator + " isn't supported on boards");
        if (e.operator === "**") { emitCallHelper("pow", [e.left, e.right], e); if (!want) op("POP"); return; }
        if (e.operator === "+" && (isStr(e.left) || isStr(e.right))) err(e, "Joining text isn't supported on boards");
        expr(e.left); expr(e.right); op(BIN[e.operator]); if (!want) op("POP"); return;
      }
      case "LogicalExpression": {
        if (e.operator === "??") err(e, "?? isn't supported on boards: use ||");
        expr(e.left); const j = jump(e.operator === "&&" ? "JFK" : "JTK"); expr(e.right); patch(j, here());
        if (!want) op("POP"); return;
      }
      case "ConditionalExpression": {
        expr(e.test); const jf = jump("JF"); expr(e.consequent, want); const je = jump("JMP"); patch(jf, here()); expr(e.alternate, want); patch(je, here());
        return;
      }
      case "SequenceExpression": e.expressions.forEach((x, i) => expr(x, want && i === e.expressions.length - 1)); return;
      case "AssignmentExpression": assign(e, want); return;
      case "UpdateExpression": update(e, want); return;
      case "MemberExpression": {
        if (e.object.type === "Identifier" && e.object.name === "Math" && !lookup("Math")) {
          if (e.property.name === "PI") { if (want) { op("PUSHK"); u16(k(Math.PI)); } return; }
          if (e.property.name === "E") { if (want) { op("PUSHK"); u16(k(Math.E)); } return; }
          err(e, "Math." + e.property.name + " can only be called");
        }
        if (e.optional) err(e, "?. isn't supported on boards");
        expr(e.object);
        if (e.computed) { expr(e.property); op("GETIDX"); }
        else if (e.property.name === "length") op("LEN");
        else { op("GETF"); u16(sym(e.property.name)); emit(255); }
        if (!want) op("POP"); return;
      }
      case "CallExpression": call(e, want); return;
      case "NewExpression": {
        if (e.callee.type === "Identifier" && ARRAY_CTORS.has(e.callee.name)) { arrayCtor(e); if (!want) op("POP"); return; }
        err(e, "new is only for lists on boards (new Array(n), new Float32Array(n))"); return;
      }
      case "ArrowFunctionExpression": case "FunctionExpression":
        err(e, "Functions inside functions (and arrow functions passed to list helpers) aren't supported on boards: use a plain loop"); return;
      case "ThisExpression": err(e, "this isn't supported on boards"); return;
      case "SpreadElement": err(e, "Spreading (...list) isn't supported on boards"); return;
      case "ChainExpression": err(e, "?. isn't supported on boards"); return;
      default: err(e, "\"" + e.type + "\" isn't supported on boards");
    }
  }
  const isStr = (e) => (e.type === "Literal" && typeof e.value === "string") || e.type === "TemplateLiteral";

  function arrayCtor(e) {
    if (e.arguments.length !== 1) err(e, "On boards, make lists with a size: new Array(n)");
    expr(e.arguments[0]); op("NEWARRN");
  }

  function lvalue(t) {
    if (t.type === "Identifier") { const v = lookup(t.name); if (!v) err(t, "Unknown name \"" + t.name + "\" (declare it with let first)"); if (v.kind === "global" && v.slot < HOST_GLOBALS.length) err(t, "\"" + t.name + "\" is given by the player and can't be changed"); return { kind: "var", v }; }
    if (t.type === "MemberExpression") {
      if (t.computed) return { kind: "idx", obj: t.object, key: t.property };
      if (t.property.name === "length") return { kind: "len", obj: t.object };
      return { kind: "field", obj: t.object, id: sym(t.property.name) };
    }
    err(t, "Can't assign to this on boards");
  }

  function assign(e, want) {
    const L = lvalue(e.left);
    const opn = e.operator === "=" ? null : e.operator.slice(0, -1);
    if (opn && !BIN[opn]) err(e, e.operator + " isn't supported on boards");
    if (opn === "+" && isStr(e.right)) err(e, "Joining text isn't supported on boards");
    if (L.kind === "var") {
      if (opn) { load(L.v); expr(e.right); op(BIN[opn]); } else expr(e.right);
      store(L.v);
    } else if (L.kind === "len") {
      if (opn) err(e, "On boards, set .length directly (list.length = 0)");
      expr(L.obj); expr(e.right); op("SETLEN");
    } else if (L.kind === "field") {
      expr(L.obj);
      if (opn) { op("DUP"); op("GETF"); u16(L.id); emit(255); expr(e.right); op(BIN[opn]); } else expr(e.right);
      op("SETF"); u16(L.id); emit(255);
    } else {
      expr(L.obj); expr(L.key);
      if (opn) { op("DUP2"); op("GETIDX"); expr(e.right); op(BIN[opn]); } else expr(e.right);
      op("SETIDX");
    }
    if (!want) op("POP");
  }

  function update(e, want) {
    // x++ / ++x / x-- / --x. When the old value is wanted (postfix), it's the new value minus the step.
    const L = lvalue(e.argument), d = e.operator === "++" ? 1 : -1;
    if (L.kind === "len") err(e, "On boards, set .length directly (list.length = n)");
    const bump = () => { op("PUSHK"); u16(k(1)); op(d > 0 ? "ADD" : "SUB"); };
    if (L.kind === "var") { load(L.v); bump(); store(L.v); }
    else if (L.kind === "field") { expr(L.obj); op("DUP"); op("GETF"); u16(L.id); emit(255); bump(); op("SETF"); u16(L.id); emit(255); }
    else { expr(L.obj); expr(L.key); op("DUP2"); op("GETIDX"); bump(); op("SETIDX"); }
    if (!want) { op("POP"); return; }
    if (!e.prefix) { op("PUSHK"); u16(k(1)); op(d > 0 ? "SUB" : "ADD"); }
  }

  function emitCallHelper(name, args, node) {
    if (args.length > 255) err(node, "Too many inputs");
    for (const a of args) { if (a.type === "SpreadElement") err(a, "Spreading (...list) isn't supported on boards"); expr(a); }
    op("CALLB"); emit(HELPERS.indexOf(name)); emit(args.length);
  }

  function call(e, want) {
    const c = e.callee;
    if (e.optional) err(e, "?. isn't supported on boards");
    if (c.type === "Identifier") {
      if (ARRAY_CTORS.has(c.name) && !lookup(c.name)) { arrayCtor(e); if (!want) op("POP"); return; }
      if (funcIdx.has(c.name) && !(F && F.scopes.some(s => s.has(c.name)))) {
        if (e.arguments.length > 255) err(e, "Too many inputs");
        for (const a of e.arguments) { if (a.type === "SpreadElement") err(a, "Spreading isn't supported on boards"); expr(a); }
        op("CALL"); u16(funcIdx.get(c.name)); emit(e.arguments.length);
        if (!want) op("POP"); return;
      }
      if (HELPERS.includes(c.name) && !MATH.has(c.name) && !lookup(c.name)) { emitCallHelper(c.name, e.arguments, e); if (!want) op("POP"); return; }
      if (lookup(c.name)) err(e, "\"" + c.name + "\" isn't a function you can call on boards (only top-level functions and the helpers)");
      err(e, "Unknown function \"" + c.name + "\"");
    }
    if (c.type === "MemberExpression" && !c.computed) {
      const m = c.property.name;
      if (c.object.type === "Identifier" && c.object.name === "Math" && !lookup("Math")) {
        if (!MATH.has(m)) err(e, "Math." + m + " isn't supported on boards");
        emitCallHelper(m, e.arguments, e); if (!want) op("POP"); return;
      }
      if (CLOSURE_METHODS.has(m)) err(e, "." + m + "(...) needs a function inside a function, which boards don't support: use a plain for loop");
      const n = e.arguments.length;
      const obj = () => expr(c.object);
      switch (m) {
        case "push": if (n !== 1) err(e, "On boards, push one item at a time"); obj(); expr(e.arguments[0]); op("PUSH"); break;
        case "pop": if (n) err(e, "pop() takes nothing"); obj(); op("APOP"); break;
        case "fill": if (n !== 1) err(e, "On boards, fill takes just the value: list.fill(0)"); obj(); expr(e.arguments[0]); op("FILL"); break;
        case "indexOf": if (n !== 1) err(e, "indexOf takes one value on boards"); obj(); expr(e.arguments[0]); op("INDEXOF"); break;
        case "includes": if (n !== 1) err(e, "includes takes one value on boards"); obj(); expr(e.arguments[0]); op("INCLUDES"); break;
        case "splice": {
          if (n === 3 && isZero(e.arguments[1])) { obj(); expr(e.arguments[0]); expr(e.arguments[2]); op("INSERTAT"); break; }
          if (n !== 2) err(e, "On boards, splice is list.splice(i, count) or list.splice(i, 0, item)");
          obj(); expr(e.arguments[0]); expr(e.arguments[1]); op(want ? "SPLICE" : "DELETE"); break;
        }
        default: err(e, "." + m + "(...) isn't supported on boards");
      }
      if (!want) op("POP"); return;
    }
    err(e, "This kind of call isn't supported on boards");
  }
  const isZero = (a) => a.type === "Literal" && a.value === 0;

  // list.splice(i, 1)[0] takes one item out without making a new list
  function rewriteTakeOne(node) {
    // Walk the tree and replace X.splice(i, 1)[0] with a marker the compiler turns into REMOVEAT.
    if (!node || typeof node !== "object") return;
    for (const key of Object.keys(node)) {
      const v = node[key];
      if (Array.isArray(v)) v.forEach(rewriteTakeOne);
      else if (v && typeof v.type === "string") {
        if (v.type === "MemberExpression" && v.computed && isZero(v.property) && v.object.type === "CallExpression" &&
          v.object.callee.type === "MemberExpression" && !v.object.callee.computed && v.object.callee.property.name === "splice" &&
          v.object.arguments.length === 2 && v.object.arguments[1].type === "Literal" && v.object.arguments[1].value === 1) {
          node[key] = { type: "TakeOne", list: v.object.callee.object, index: v.object.arguments[0], loc: v.loc };
        } else rewriteTakeOne(v);
      }
    }
  }
  rewriteTakeOne(ast);
  const baseExpr = expr;
  expr = function (e, want = true) {   // eslint-disable-line no-func-assign
    if (e.type === "TakeOne") { baseExpr(e.list); baseExpr(e.index); op("REMOVEAT"); if (!want) op("POP"); return; }
    return baseExpr(e, want);
  };

  // ---- compile: the top-level code first (function 0), then the functions
  try {
    isTopLevel = true; compileFunction("(top)", top, true); isTopLevel = false;
  } catch (e) { if (e instanceof Fail) errors.push({ line: e.line + lineOffset, msg: e.message }); else throw e; }
  for (const f of funcs) {
    try { compileFunction(f.name, f.node, false); }
    catch (e) { if (e instanceof Fail) errors.push({ line: e.line + lineOffset, msg: e.message }); else throw e; F = null; fnTable.push({ name: f.name, nparams: 0, nlocals: 0, offset: 0 }); }
  }
  if (!ENTRIES.slice(1, 3).some(n => funcIdx.has(n))) errors.push({ line: 0, msg: "A pattern needs a function render(dt, t) or pixel(i, x, y)" });
  if (consts.length > 65535 || syms.length > 65535 || globals.size > 65535) errors.push({ line: 0, msg: "The pattern is too big for a board" });
  if (errors.length) return { ok: false, errors };

  // ---- write the file
  const out = [];
  const w8 = (v) => out.push(v & 255), w16 = (v) => { w8(v); w8(v >> 8); }, w32 = (v) => { w16(v & 0xffff); w16(v >>> 16); };
  const f32 = new DataView(new ArrayBuffer(4));
  "BTLB".split("").forEach(ch => w8(ch.charCodeAt(0)));
  w8(FORMAT); w8(HELPERS.length);
  w16(consts.length); for (const v of consts) { f32.setFloat32(0, v, true); for (let i = 0; i < 4; i++) w8(f32.getUint8(i)); }
  w16(syms.length); for (const s of syms) { const b = new TextEncoder().encode(s); if (b.length > 255) return { ok: false, errors: [{ line: 0, msg: "A name is too long: " + s.slice(0, 20) }] }; w8(b.length); b.forEach(w8); }
  w16(globals.size);
  w16(fnTable.length);
  for (const f of fnTable) { w8(f.nparams); w8(f.nlocals); w32(f.offset); }
  for (const n of ENTRIES) w16(funcIdx.has(n) ? funcIdx.get(n) : 0xffff);
  w32(code.length); code.forEach(w8);
  return {
    ok: true, errors: [], bytes: Uint8Array.from(out),
    info: { functions: fnTable.length, globals: globals.size, symbols: syms.length, constants: consts.length, codeBytes: code.length, fileBytes: out.length },
  };
}

// ---- board files (.btlp): what a board stores for one pattern
//   "BTLP", version (1), meta length (2 bytes, low first), meta as JSON, then the board code.
//   meta = { id, name, version, flashing, params: { <setting id>: <default number> } }
export function packBoard(meta, code) {
  const m = new TextEncoder().encode(JSON.stringify({
    id: String(meta.id), name: String(meta.name || meta.id).slice(0, 48), version: String(meta.version || ""),
    flashing: !!meta.flashing, params: meta.params || {}, ui: meta.ui || [],
  }));
  if (m.length > 4000) throw new Error("Too many settings for a board file");
  const out = new Uint8Array(7 + m.length + code.length);
  out.set([0x42, 0x54, 0x4c, 0x50, 1, m.length & 255, m.length >> 8]);
  out.set(m, 7); out.set(code, 7 + m.length);
  return out;
}
export function unpackBoard(bytes) {
  if (bytes.length < 16 || bytes[0] !== 0x42 || bytes[1] !== 0x54 || bytes[2] !== 0x4c || bytes[3] !== 0x50) throw new Error("Not a board pattern file");
  if (bytes[4] !== 1) throw new Error("A board pattern file from a different version");
  const n = bytes[5] | (bytes[6] << 8);
  if (7 + n > bytes.length) throw new Error("The file is cut short");
  return { meta: JSON.parse(new TextDecoder().decode(bytes.subarray(7, 7 + n))), code: bytes.subarray(7 + n) };
}
// Everything a board needs for one pattern, from its text: { ok, errors, file (Uint8Array), meta, codeBytes }.
// numericDefaults: the pattern's settings as numbers (BTLFX.defaultParams(meta)).
// Several board files in one (a "set"), so a whole list of patterns loads in one go:
//   "BTLS", 1, how many, then for each: its length (two bytes, low first) and the board file itself.
export const SET_MAX = 12;   // a pad holds 12 patterns
export function packSet(files) {
  if (!files.length || files.length > SET_MAX) throw new Error("A set holds 1 to " + SET_MAX + " patterns");
  const out = new Uint8Array(files.reduce((n, f) => n + 2 + f.length, 6));
  out.set([0x42, 0x54, 0x4c, 0x53, 1, files.length]);
  let at = 6;
  for (const f of files) { out[at] = f.length & 255; out[at + 1] = f.length >> 8; out.set(f, at + 2); at += 2 + f.length; }
  return out;
}
export function unpackSet(b) {
  if (b.length < 7 || b[0] !== 0x42 || b[1] !== 0x54 || b[2] !== 0x4c || b[3] !== 0x53 || b[4] !== 1) throw new Error("not a set of board files");
  const out = []; let at = 6;
  for (let i = 0; i < b[5]; i++) {
    const n = b[at] | (b[at + 1] << 8);
    if (at + 2 > b.length || at + 2 + n > b.length) throw new Error("the set is cut short");
    out.push(b.subarray(at + 2, at + 2 + n)); at += 2 + n;
  }
  return out;
}

export function boardFile(body, headerLines, meta, numericDefaults, flashing) {
  const c = compileBoard(body, { lineOffset: headerLines || 0 });
  if (!c.ok) return { ok: false, errors: c.errors };
  const params = {};
  for (const [k, v] of Object.entries(numericDefaults || {})) { const n = typeof v === "boolean" ? (v ? 1 : 0) : +v; if (Number.isFinite(n)) params[k] = n; }
  // ui: what a light needs to offer the settings on its own controls, in the pattern's order:
  //   [id, label, "r", min, max, step]  a slider      [id, label, "t"]  a switch      [id, label, "c", options]  a choice
  const ui = [];
  for (const q of meta.params || []) {
    if (!(q.id in params)) continue;
    const type = q.type || "range", label = String(q.label || q.id).slice(0, 24);
    if (type === "toggle") ui.push([q.id, label, "t"]);
    else if (type === "choice") ui.push([q.id, label, "c", (q.options || []).length]);
    else ui.push([q.id, label, "r", +(q.min ?? 0), +(q.max ?? 1), +(q.step ?? 0)]);
  }
  const m = { id: meta.id, name: meta.name, version: meta.version, flashing: !!flashing, params, ui };
  return { ok: true, errors: [], file: packBoard(m, c.bytes), meta: m, codeBytes: c.bytes.length };
}
