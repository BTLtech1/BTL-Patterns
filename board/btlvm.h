// BTL board player: runs board code made by board/btlc.mjs from a .btlfx pattern.
// One header, no dependencies beyond <math.h>/<string.h>/<stdint.h>. Used by the BTL Macropad
// firmware, the host tests (board/host) and, later, the WLED add-on and the website (as WebAssembly).
//
//   btl::Vm vm;
//   vm.begin(arena, arenaWords);                 // memory for lists and records (uint32_t words)
//   vm.load(bytes, len);                          // board code; false + vm.error on a bad file
//   vm.setLayout(btl::STRIP, N, xs, ys, rows, cols);
//   vm.setParam("speed", 0.5f);                   // any time; unknown names are ignored
//   vm.start(seed);                               // runs the top-level code and setup()
//   vm.frame(dt, t);                              // one frame; vm.leds = N*3 floats, 0..1
//
// Rules for authors and the reasons for them: docs/BOARDS.md.
#pragma once
#include <math.h>
#include <stdint.h>
#include <string.h>

namespace btl {

static const uint8_t FORMAT = 2;
enum Op : uint8_t {
  NOP, PUSHK, PUSHNULL, PUSHSYM, LOADG, STOREG, LOADL, STOREL, GETIDX, SETIDX,
  GETF, SETF, LEN, ADD, SUB, MUL, DIV, MOD, NEG, NOT, LT, LE, GT, GE, EQ, NE,
  BAND, BOR, BXOR, SHL, SHR, USHR, BNOT, JMP, JF, JT, JFK, JTK, CALL, CALLB,
  RET, RETV, POP, DUP, DUP2, NEWARR, NEWARRN, NEWREC, PUSH, APOP, REMOVEAT,
  INSERTAT, SPLICE, DELETE, FILL, INDEXOF, INCLUDES, SETLEN,
  STORELP, STOREGP, LOADGF, LOADLF, KADD, KSUB, KMUL, KDIV, LOADL2,     // pairs the translator fuses
  JFLT, JFLE, JFGT, JFGE, JFEQ, JFNE, SETFP, SETIDXP, OP_COUNT,
};
enum Helper : uint8_t {
  H_RGB, H_HSV, H_SET, H_SETHSV, H_ADD, H_ADDHSV, H_GET, H_FADE, H_CLEAR, H_CLAMP, H_MIX,
  H_SMOOTHSTEP, H_WAVE, H_TRI, H_NOISE, H_RANDOM, H_RANDOMINT, H_PALETTE, H_SETPALETTE, H_ADDPALETTE, H_NOW,
  H_ABS, H_FLOOR, H_CEIL, H_ROUND, H_MIN, H_MAX, H_POW, H_SQRT, H_EXP, H_LOG, H_SIN, H_COS, H_TAN, H_ATAN2,
  H_SIGN, H_TRUNC, H_COUNT,
};
enum Kind : uint8_t { STRIP, RING, SHELVES, MATRIX };
// Host globals, in the translator's order (HOST_GLOBALS)
enum : uint16_t { G_N, G_LAYOUT, G_PARAMS, G_AUDIO, G_PI2 };

// ---- values: a 32-bit float, or (in the unused NaN codes) null / a name / a list or record
typedef uint32_t V;
static const uint32_t BOX = 0xFF800000u, T_NULL = 1, T_SYM = 2, T_REF = 3;
static inline V num(float f) { if (f != f) return 0x7FC00000u; V v; memcpy(&v, &f, 4); return v; }
static inline float fl(V v) { float f; memcpy(&f, &v, 4); return f; }
static inline bool isBoxed(V v) { return (v & 0xFF800000u) == BOX && (v & 0x007FFFFFu) >= 0x00100000u; }
static inline uint32_t tagOf(V v) { return isBoxed(v) ? (v >> 20) & 7 : 0; }
static inline V box(uint32_t tag, uint32_t payload) { return BOX | (tag << 20) | (payload & 0xFFFFF); }
static const V NUL = BOX | (T_NULL << 20);
static const V ZERO = 0x00000000u, ONE = 0x3F800000u;   // 0.0f and 1.0f

// Palettes, same table as site/engine/btlfx-core.js (position, r, g, b; 0..255)
static const uint8_t PAL_DATA[] = {
  0, 0, 25, 255, 63, 38, 140, 117, 127, 86, 255, 0, 191, 167, 140, 19, 255, 255, 25, 41,
  0, 0, 0, 0, 46, 77, 0, 0, 96, 177, 0, 0, 108, 196, 38, 9, 119, 215, 76, 19, 146, 235, 115, 29, 174, 255, 153, 41, 188, 255, 178, 41, 202, 255, 204, 41, 218, 255, 230, 41, 234, 255, 255, 41, 244, 255, 255, 143, 255, 255, 255, 255,
  0, 181, 0, 0, 22, 218, 85, 0, 51, 255, 170, 0, 85, 211, 85, 77, 135, 167, 0, 169, 198, 73, 0, 188, 255, 0, 0, 207,
  0, 0, 0, 0, 59, 0, 51, 117, 119, 0, 102, 255, 149, 38, 153, 255, 180, 86, 204, 255, 217, 167, 230, 255, 255, 255, 255, 255,
  0, 0, 150, 92, 55, 0, 150, 92, 200, 255, 72, 0, 255, 255, 72, 0,
  0, 255, 95, 23, 30, 255, 82, 0, 60, 223, 13, 8, 90, 144, 44, 2, 120, 255, 110, 17, 150, 255, 69, 0, 180, 158, 13, 11, 210, 241, 82, 17, 255, 213, 37, 4,
  0, 1, 5, 45, 64, 0, 200, 23, 128, 0, 255, 0, 170, 0, 243, 45, 200, 0, 135, 7, 255, 1, 5, 45,
  0, 255, 0, 0, 42, 255, 255, 0, 85, 0, 255, 0, 128, 0, 255, 255, 170, 0, 0, 255, 213, 255, 0, 255, 255, 255, 0, 0,
  0, 120, 30, 0, 90, 255, 85, 0, 170, 255, 120, 10, 230, 255, 150, 40, 255, 200, 70, 0,
  0, 0, 10, 60, 80, 0, 60, 160, 150, 0, 140, 200, 210, 60, 200, 220, 255, 0, 20, 90,
};
static const uint16_t PAL_START[] = {0, 20, 72, 100, 128, 144, 180, 204, 232, 252, 272};
static const int PAL_COUNT = 10;

struct Fn { uint8_t nparams, nlocals, maxStack; uint32_t offset; };
struct Frame { const uint8_t* ret; uint16_t bp; uint16_t fn; };

class Vm {
 public:
  // ---- what the host reads
  float* leds = nullptr;        // N*3, 0..1 (may go past 1 with add(); clamp when sending)
  int N = 0;
  const char* error = nullptr;  // set when something went wrong; the pattern stops
  uint32_t lastSteps = 0, maxSteps = 0;
  uint32_t stepLimit = 200000;  // loop rounds + function calls per call into the pattern; past it the pattern is stopped

  void begin(uint32_t* arena, uint32_t words) { heap = arena; heapWords = words; reset(); }

  bool load(const uint8_t* b, uint32_t len) {
    reset();
    const uint8_t* p = b; const uint8_t* end = b + len;
    if (len < 8 || memcmp(p, "BTLB", 4) != 0) return fail("Not board code");
    if (p[4] != FORMAT) return fail("Board code from a different version");
    if (p[5] != H_COUNT) return fail("Board code from a different player version");
    p += 6;
    auto has = [&](uint32_t n) { return (uint32_t)(end - p) >= n; };   // every read checks there's enough file left
    if (!has(2)) return fail("Board code is cut short");
    nConst = rd16(p); constP = p;
    if (!has(4u * nConst + 2)) return fail("Board code is cut short");
    p += 4u * nConst;
    nSym = rd16(p); symP = p;
    for (uint32_t i = 0; i < nSym; i++) { if (!has(1) || !has(1u + *p)) return fail("Board code is cut short"); p += 1 + *p; }
    const uint32_t symBytes = (uint32_t)(p - symP);
    if (!has(4)) return fail("Board code is cut short");
    nGlobals = rd16(p);
    nFns = rd16(p);
    if (nFns > MAX_FNS || nFns == 0) return fail("Too many functions");
    if (nGlobals < 5) return fail("Bad board code");
    if (!has(6u * nFns + 8 + 4)) return fail("Board code is cut short");
    for (uint32_t i = 0; i < nFns; i++) { fns[i].nparams = p[0]; fns[i].nlocals = p[1]; fns[i].maxStack = 0; p += 2; fns[i].offset = rd32(p); }
    for (int i = 0; i < 4; i++) entry[i] = rd16(p);
    codeLen = rd32(p);
    if (!codeLen || !has(codeLen) || codeLen > 0xFFFF) return fail("Board code is cut short");
    for (uint32_t i = 0; i < nFns; i++) if (fns[i].offset >= codeLen || (i && fns[i].offset <= fns[i - 1].offset)) return fail("Bad function table");
    for (int i = 0; i < 4; i++) if (entry[i] != 0xFFFF && entry[i] >= nFns) return fail("Bad function table");
    // constants and code go into RAM: faster than flash, and the code keeps field-position notes.
    // The names go too, so nothing points into the caller's file after load() (it can be freed).
    uint32_t ko = allocCells(nConst ? nConst : 1), co = allocCells((codeLen + 3) / 4), so = allocCells(symBytes / 4 + 1);
    if (!ko || !co || !so) return false;
    memcpy(heap + so, symP, symBytes); symP = reinterpret_cast<const uint8_t*>(heap + so);
    memcpy(heap + ko, constP, 4u * nConst); konsts = heap + ko;
    memcpy(heap + co, p, codeLen); code = reinterpret_cast<uint8_t*>(heap + co);
    uint32_t tmpWords = (3 * codeLen + 8) / 4;                 // scratch for the check, given back after
    if (top + tmpWords > heapWords) return fail("Out of memory (board code too big for this board)");
    if (!verify(reinterpret_cast<uint8_t*>(heap + top))) return false;
    globals = allocCells(nGlobals);
    if (!globals) return false;
    for (uint32_t i = 0; i < nGlobals; i++) heap[globals + i] = NUL;
    loaded = true;
    return true;
  }

  // Layout: xs, ys (0..1) per LED. Call after load(), before start().
  bool setLayout(Kind kind, int n, const float* xs, const float* ys, int rows, int cols) {
    if (!loaded) return fail("Nothing loaded");
    N = n;
    uint32_t ledWords = (uint32_t)n * 3;
    uint32_t off = allocCells(ledWords); if (!off && ledWords) return false;
    leds = reinterpret_cast<float*>(heap + off);
    for (uint32_t i = 0; i < ledWords; i++) leds[i] = 0;
    gvar(G_N) = num((float)n);
    gvar(G_PI2) = num(6.2831853f);
    static const char* KINDS[] = {"strip", "ring", "shelves", "matrix"};
    V lay = newRec(8); if (lay == NUL) return false;
    V ax = newArr(n, n), ay = newArr(n, n); if (ax == NUL || ay == NUL) return false;
    for (int i = 0; i < n; i++) { arrSet(ax, i, num(xs ? xs[i] : (n > 1 ? (float)i / (n - 1) : 0.5f))); arrSet(ay, i, num(ys ? ys[i] : 0.5f)); }
    int s = findSym(KINDS[kind]);
    setField(lay, "kind", s >= 0 ? box(T_SYM, s) : NUL);
    setField(lay, "N", num((float)n)); setField(lay, "rows", num((float)rows)); setField(lay, "cols", num((float)cols));
    setField(lay, "x", ax); setField(lay, "y", ay);
    layX = ax; layY = ay;
    gvar(G_LAYOUT) = lay;
    gvar(G_PARAMS) = newRec(8);
    V au = newRec(5);
    gvar(G_AUDIO) = au;
    setAudio(0, 0, 0, 0, 0);
    return !error;
  }
  void setParam(const char* name, float v) { if (gvar(G_PARAMS) != NUL) setField(gvar(G_PARAMS), name, num(v)); }
  void setAudio(float level, float bass, float mid, float high, float beat) {
    V au = gvar(G_AUDIO); if (au == NUL) return;
    setField(au, "level", num(level)); setField(au, "bass", num(bass)); setField(au, "mid", num(mid));
    setField(au, "high", num(high)); setField(au, "beat", num(beat));
  }

  // Runs the top-level code, then setup(). seed: same as the website's for the same random numbers.
  bool start(uint32_t seed) {
    if (!loaded || error) return false;
    rng = seed;
    for (int i = 0; i < 256; i++) perm[i] = (uint8_t)i;    // noise table, made like the website's
    for (int i = 255; i > 0; i--) { int j = (int)floor(rand01() * (i + 1)); uint8_t t = perm[i]; perm[i] = perm[j]; perm[j] = t; }
    time = 0;
    if (!run(0, 0)) return false;
    if (entry[0] != 0xFFFF && !run(entry[0], 0)) return false;
    return true;
  }

  bool frame(float dt, float t) {
    if (error) return false;
    time = t;
    if (entry[1] != 0xFFFF) {
      stack[sp++] = num(dt); stack[sp++] = num(t); if (!run(entry[1], 2)) return false;
    } else {
      if (entry[3] != 0xFFFF) { stack[sp++] = num(dt); stack[sp++] = num(t); if (!run(entry[3], 2)) return false; }
      if (entry[2] != 0xFFFF) {
        V ax = layX, ay = layY;
        uint32_t steps = 0;
        for (int i = 0; i < N; i++) {
          cur = i;
          stack[sp++] = num((float)i); stack[sp++] = arrGet(ax, i); stack[sp++] = arrGet(ay, i);
          if (!run(entry[2], 3)) return false;
          steps += lastSteps;
        }
        lastSteps = steps;
      }
    }
    if (lastSteps > maxSteps) maxSteps = lastSteps;
    return true;
  }
  uint32_t heapUsed() const { return top; }
  uint32_t heapSize() const { return heapWords; }

 private:
  static const int MAX_FNS = 96, STACK = 256, FRAMES = 40, MAX_OBJ = 1024;
  uint32_t* heap = nullptr; uint32_t heapWords = 0, top = 1;   // word 0 unused (0 = "no block")
  uint32_t handles[MAX_OBJ]; uint16_t nObj = 0;
  bool loaded = false;
  uint32_t nConst = 0, nSym = 0, nGlobals = 0, nFns = 0, codeLen = 0;
  const uint8_t *constP = nullptr, *symP = nullptr; uint8_t* code = nullptr; const V* konsts = nullptr;
  Fn fns[MAX_FNS]; uint16_t entry[4];
  uint32_t globals = 0;
  V layX = NUL, layY = NUL;   // LED positions (kept here: the pattern may never name layout.x)
  V stack[STACK]; int sp = 0;
  Frame frames[FRAMES]; int fp = 0;
  int cur = 0; float time = 0;
  uint32_t rng = 1; uint8_t perm[256];

  void reset() { layX = layY = NUL; top = 1; nObj = 0; loaded = false; error = nullptr; sp = fp = 0; leds = nullptr; N = 0; maxSteps = lastSteps = 0; }
  bool fail(const char* m) { if (!error) error = m; return false; }
  static uint16_t rd16(const uint8_t*& p) { uint16_t v = p[0] | (p[1] << 8); p += 2; return v; }
  static uint32_t rd32(const uint8_t*& p) { uint32_t v = p[0] | (p[1] << 8) | ((uint32_t)p[2] << 16) | ((uint32_t)p[3] << 24); p += 4; return v; }
  V& gvar(uint16_t i) { return heap[globals + i]; }
  int findSym(const char* s) {
    const uint8_t* p = symP; size_t n = strlen(s);
    for (uint32_t i = 0; i < nSym; i++) { if (p[0] == n && memcmp(p + 1, s, n) == 0) return (int)i; p += 1 + p[0]; }
    return -1;
  }

  // ---- memory: a bump area. Lists and records have a handle (so they can grow and move) and a
  // header word: kind (2 bits) | length (15) | capacity (15). Records hold (name, value) pairs.
  uint32_t allocCells(uint32_t n) {
    if (top + n > heapWords) { fail("Out of memory (make lists and records once, in setup)"); return 0; }
    uint32_t o = top; top += n; return o;
  }
  static uint32_t hdr(uint32_t kind, uint32_t len, uint32_t cap) { return (kind << 30) | (len << 15) | cap; }
  uint32_t& H(V r) { return heap[handles[r & 0xFFFFF]]; }
  uint32_t kindOf(V r) { return tagOf(r) == T_REF ? H(r) >> 30 : 0; }
  uint32_t lenOf(V r) { return (H(r) >> 15) & 0x7FFF; }
  uint32_t capOf(V r) { return H(r) & 0x7FFF; }
  V* data(V r) { return heap + handles[r & 0xFFFFF] + 1; }
  V newObj(uint32_t kind, uint32_t len, uint32_t cap) {
    if (cap > 0x7FFF) { fail("A list is too long for a board (32767 items)"); return NUL; }
    if (nObj >= MAX_OBJ) { fail("Too many lists and records (make them once, in setup)"); return NUL; }
    uint32_t words = 1 + (kind == 2 ? 2 * cap : cap);
    uint32_t o = allocCells(words); if (!o) return NUL;
    heap[o] = hdr(kind, len, cap);
    handles[nObj] = o;
    return box(T_REF, nObj++);
  }
  V newArr(uint32_t len, uint32_t cap) {
    V a = newObj(1, len, cap < len ? len : cap); if (a == NUL) return NUL;
    V* d = data(a); for (uint32_t i = 0; i < capOf(a); i++) d[i] = (i < len) ? num(0) : NUL;
    return a;
  }
  V newRec(uint32_t cap) { return newObj(2, 0, cap); }
  bool grow(V r, uint32_t want) {   // make room for `want` items/fields
    uint32_t cap = capOf(r);
    if (want <= cap) return true;
    uint32_t nc = cap < 4 ? 4 : cap * 2; while (nc < want) nc *= 2; if (nc > 0x7FFF) nc = 0x7FFF;
    if (want > nc) return fail("A list is too long for a board");
    uint32_t kind = kindOf(r), per = kind == 2 ? 2 : 1;
    uint32_t o = allocCells(1 + per * nc); if (!o) return false;
    uint32_t old = handles[r & 0xFFFFF];
    memcpy(heap + o + 1, heap + old + 1, 4u * per * cap);
    heap[o] = hdr(kind, lenOf(r), nc);
    handles[r & 0xFFFFF] = o;
    return true;
  }
  void setLen(V r, uint32_t len) { H(r) = hdr(kindOf(r), len, capOf(r)); }
  V arrGet(V a, int i) { if (kindOf(a) != 1 || i < 0 || (uint32_t)i >= lenOf(a)) return NUL; return data(a)[i]; }
  void arrSet(V a, int i, V v) { data(a)[i] = v; }
  V* fieldSlot(V r, uint32_t id) {
    V* d = data(r); uint32_t n = lenOf(r);
    for (uint32_t i = 0; i < n; i++) if (d[2 * i] == id) return &d[2 * i + 1];
    return nullptr;
  }
  bool setFieldId(V r, uint32_t id, V v) {
    V* s = fieldSlot(r, id); if (s) { *s = v; return true; }
    uint32_t n = lenOf(r); if (!grow(r, n + 1)) return false;
    V* d = data(r); d[2 * n] = id; d[2 * n + 1] = v; setLen(r, n + 1); return true;
  }
  void setField(V r, const char* name, V v) { int s = findSym(name); if (s >= 0 && kindOf(r) == 2) setFieldId(r, (uint32_t)s, v); }
  V field(V r, const char* name) { int s = findSym(name); if (s < 0 || kindOf(r) != 2) return NUL; V* p = fieldSlot(r, (uint32_t)s); return p ? *p : NUL; }

  // ---- values as numbers: plain numbers fast; null counts as 0, anything else as NaN (like JavaScript)
  static inline float nf(V v) { if ((v & 0xFF800000u) != BOX) return fl(v); uint32_t t = tagOf(v); return t == 0 ? fl(v) : (t == T_NULL ? 0.0f : NAN); }
  static inline bool truthy(V v) { uint32_t t = tagOf(v); if (t == 0) { float f = fl(v); return f != 0 && f == f; } return t != T_NULL; }
  static inline int32_t toI32(float f) {
    if (f > -2147483648.0f && f < 2147483648.0f) return (int32_t)f;   // the usual case: no double maths
    if (!(f == f) || isinf(f)) return 0;
    double d = f < 0 ? ceil((double)f) : floor((double)f);
    d = fmod(d, 4294967296.0); if (d < 0) d += 4294967296.0;
    return (int32_t)(uint32_t)d;
  }
  static inline int32_t clampPos(int32_t i, int32_t n) { if (i < 0) i += n; if (i < 0) return 0; return i > n ? n : i; }
  static inline bool eq(V a, V b) { if (tagOf(a) == 0 && tagOf(b) == 0) return fl(a) == fl(b); return a == b; }

  // ---- random numbers and noise: the website's mulberry32
  double rand01() {
    rng += 0x6D2B79F5u;
    uint32_t t = rng;
    t = (t ^ (t >> 15)) * (t | 1u);
    t ^= t + (t ^ (t >> 7)) * (t | 61u);
    return (double)(t ^ (t >> 14)) / 4294967296.0;
  }
  float grad(int i) { return (perm[i & 255] / 255.0f) * 2 - 1; }
  float noise(float v) {
    float fi = floorf(v); int i = (int)fi; float f = v - fi, u = f * f * f * (f * (f * 6 - 15) + 10);
    float a = grad(i) * f, b = grad(i + 1) * (f - 1);
    return ((a + (b - a) * u) + 1) / 2;
  }
  static void hsv2rgb(float h, float s, float v, float* o) {
    h = h - floorf(h); s = s < 0 ? 0 : s > 1 ? 1 : s; v = v < 0 ? 0 : v > 1 ? 1 : v;
    int i = (int)floorf(h * 6); float f = h * 6 - i, p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
    switch (i % 6) { case 0: o[0] = v; o[1] = t; o[2] = p; break; case 1: o[0] = q; o[1] = v; o[2] = p; break; case 2: o[0] = p; o[1] = v; o[2] = t; break;
      case 3: o[0] = p; o[1] = q; o[2] = v; break; case 4: o[0] = t; o[1] = p; o[2] = v; break; default: o[0] = v; o[1] = p; o[2] = q; }
  }
  static void pal2rgb(V pv, float t, float* o) {
    int k = tagOf(pv) == 0 ? (int)fl(pv) : 0; if (k < 0 || k >= PAL_COUNT) k = 0;
    const uint8_t* st = PAL_DATA + PAL_START[k]; int n = PAL_START[k + 1] - PAL_START[k];
    float x = (t - floorf(t)) * 255; int j = 0;
    while (j + 4 < n && st[j + 4] < x) j += 4;
    int a = j, b = j + 4 < n - 4 ? j + 4 : n - 4; float span = (float)st[b] - st[a];
    float f = span > 0 ? (x - st[a]) / span : 0; f = f < 0 ? 0 : f > 1 ? 1 : f;
    for (int c = 0; c < 3; c++) o[c] = (st[a + 1 + c] + (st[b + 1 + c] - st[a + 1 + c]) * f) / 255.0f;
  }
  inline int ledIndex(V v) { int32_t i = toI32(nf(v)); return (i >= 0 && i < N) ? i : -1; }

  V helper(uint8_t id, V* a, int n) {
    auto A = [&](int i) { return i < n ? nf(a[i]) : NAN; };
    float c[3];
    switch (id) {
      case H_RGB: if (leds) { float* o = leds + cur * 3; o[0] = A(0); o[1] = A(1); o[2] = A(2); } return NUL;
      case H_HSV: if (leds) hsv2rgb(A(0), A(1), A(2), leds + cur * 3); return NUL;
      case H_SET: { int i = ledIndex(a[0]); if (i >= 0) { float* o = leds + i * 3; o[0] = A(1); o[1] = A(2); o[2] = A(3); } return NUL; }
      case H_SETHSV: { int i = ledIndex(a[0]); if (i >= 0) hsv2rgb(A(1), A(2), A(3), leds + i * 3); return NUL; }
      case H_ADD: { int i = ledIndex(a[0]); if (i >= 0) { float* o = leds + i * 3; o[0] += A(1); o[1] += A(2); o[2] += A(3); } return NUL; }
      case H_ADDHSV: { int i = ledIndex(a[0]); if (i >= 0) { hsv2rgb(A(1), A(2), A(3), c); float* o = leds + i * 3; o[0] += c[0]; o[1] += c[1]; o[2] += c[2]; } return NUL; }
      case H_GET: { int i = ledIndex(a[0]); int ch = toI32(A(1)); if (i < 0 || ch < 0 || ch > 2) return num(0); return num(leds[i * 3 + ch]); }
      case H_FADE: { float k = A(0); for (int i = 0; i < N * 3; i++) leds[i] *= k; return NUL; }
      case H_CLEAR: for (int i = 0; i < N * 3; i++) leds[i] = 0; return NUL;
      case H_CLAMP: { float v = A(0), lo = A(1), hi = A(2); return num(v < lo ? lo : v > hi ? hi : v); }
      case H_MIX: { float x = A(0), y = A(1), t = A(2); return num(x + (y - x) * t); }
      case H_SMOOTHSTEP: { float e0 = A(0), e1 = A(1), t = (A(2) - e0) / (e1 - e0); t = t < 0 ? 0 : t > 1 ? 1 : t; if (t != t) t = 0; return num(t * t * (3 - 2 * t)); }
      case H_WAVE: { float v = A(0); return num((sinf((v - floorf(v)) * 6.2831853f) + 1) / 2); }
      case H_TRI: { float v = A(0); v -= floorf(v); return num(v < 0.5f ? v * 2 : 2 - v * 2); }
      case H_NOISE: return num(noise(A(0)));
      case H_RANDOM: return num((float)rand01());
      case H_RANDOMINT: { float lo = A(0), hi = A(1); return num(lo + (float)floor(rand01() * (hi - lo + 1))); }
      case H_PALETTE: case H_SETPALETTE: case H_ADDPALETTE: {
        int off = id == H_PALETTE ? 0 : 1; int i = id == H_PALETTE ? cur : ledIndex(a[0]);
        if (i < 0 || !leds) return NUL;
        pal2rgb(n > off ? a[off] : num(0), A(off + 1), c);
        float k = n > off + 2 ? A(off + 2) : 1; float* o = leds + i * 3;
        if (id == H_ADDPALETTE) { o[0] += c[0] * k; o[1] += c[1] * k; o[2] += c[2] * k; } else { o[0] = c[0] * k; o[1] = c[1] * k; o[2] = c[2] * k; }
        return NUL;
      }
      case H_NOW: return num(time);
      case H_ABS: return num(fabsf(A(0)));
      case H_FLOOR: return num(floorf(A(0)));
      case H_CEIL: return num(ceilf(A(0)));
      case H_ROUND: return num(floorf(A(0) + 0.5f));
      case H_MIN: { float m = INFINITY; for (int i = 0; i < n; i++) { float v = nf(a[i]); if (v != v) return num(NAN); if (v < m) m = v; } return num(m); }
      case H_MAX: { float m = -INFINITY; for (int i = 0; i < n; i++) { float v = nf(a[i]); if (v != v) return num(NAN); if (v > m) m = v; } return num(m); }
      case H_POW: return num(powf(A(0), A(1)));
      case H_SQRT: return num(sqrtf(A(0)));
      case H_EXP: return num(expf(A(0)));
      case H_LOG: return num(logf(A(0)));
      case H_SIN: return num(sinf(A(0)));
      case H_COS: return num(cosf(A(0)));
      case H_TAN: return num(tanf(A(0)));
      case H_ATAN2: return num(atan2f(A(0), A(1)));
      case H_SIGN: { float v = A(0); return num(v > 0 ? 1.0f : v < 0 ? -1.0f : v); }
      case H_TRUNC: return num(truncf(A(0)));
    }
    return NUL;
  }

  // ---- checking the code once, when it's loaded ----
  // Every instruction must be whole, use real constants, names, globals, locals, functions and helpers,
  // and every jump must land on the start of an instruction in the same function. It also works out the
  // most stack each function can need, so the interpreter itself doesn't check each step.
  static int opLen(const uint8_t* c) {
    switch (c[0]) {
      case PUSHK: case PUSHSYM: case LOADG: case STOREG: case JMP: case JF: case JT: case JFK: case JTK: case CALLB:
      case STOREGP: case KADD: case KSUB: case KMUL: case KDIV: case LOADL2: case JFLT: case JFLE: case JFGT: case JFGE:
      case JFEQ: case JFNE: return 3;
      case LOADL: case STOREL: case NEWARR: case STORELP: return 2;
      case GETF: case SETF: case CALL: case SETFP: return 4;
      case LOADLF: return 5;
      case LOADGF: return 6;
      case NEWREC: return 2 + 2 * c[1];
      default: return c[0] < OP_COUNT ? 1 : 0;
    }
  }
  static bool isJump(uint8_t o) { return o == JMP || o == JF || o == JT || o == JFK || o == JTK || (o >= JFLT && o <= JFNE); }
  bool verify(uint8_t* tmp) {   // tmp: codeLen bytes (marks), then 2*codeLen bytes (stack depth at each instruction)
    int16_t* depth = reinterpret_cast<int16_t*>(tmp + ((codeLen + 1) & ~1u));
    for (uint32_t f = 0; f < nFns; f++) {
      uint32_t start = fns[f].offset, end = f + 1 < nFns ? fns[f + 1].offset : codeLen;
      if (end <= start || end > codeLen) return fail("Bad function table");
      if (fns[f].nparams > fns[f].nlocals) return fail("Bad function table");
      // 1: instruction starts and their operands
      for (uint32_t ip = start; ip < end;) {
        const uint8_t* c = code + ip; int n = opLen(c);
        if (!n || ip + n > end) return fail("Bad instruction in board code");
        tmp[ip] = 1; for (int k = 1; k < n; k++) tmp[ip + k] = 0;
        uint16_t a16 = n >= 3 ? (uint16_t)(c[1] | (c[2] << 8)) : 0;
        switch (c[0]) {
          case PUSHK: case KADD: case KSUB: case KMUL: case KDIV: if (a16 >= nConst) return fail("Bad constant"); break;
          case PUSHSYM: case GETF: case SETF: case SETFP: if (a16 >= nSym) return fail("Bad name"); break;
          case LOADG: case STOREG: case STOREGP: if (a16 >= nGlobals) return fail("Bad global"); break;
          case LOADGF: if (a16 >= nGlobals || (uint16_t)(c[3] | (c[4] << 8)) >= nSym) return fail("Bad global"); break;
          case LOADL: case STOREL: case STORELP: if (c[1] >= fns[f].nlocals) return fail("Bad local"); break;
          case LOADLF: if (c[1] >= fns[f].nlocals || (uint16_t)(c[2] | (c[3] << 8)) >= nSym) return fail("Bad local"); break;
          case LOADL2: if (c[1] >= fns[f].nlocals || c[2] >= fns[f].nlocals) return fail("Bad local"); break;
          case CALL: if (a16 >= nFns) return fail("Bad function"); break;
          case CALLB: if (c[1] >= H_COUNT) return fail("Bad helper"); break;
          case NEWREC: for (int k = 0; k < c[1]; k++) if ((uint16_t)(c[2 + 2 * k] | (c[3 + 2 * k] << 8)) >= nSym) return fail("Bad name"); break;
        }
        ip += n;
      }
      // 2: jumps land on instructions; stack depth is the same whichever way the code gets somewhere
      for (uint32_t ip = start; ip < end; ip++) depth[ip] = -1;
      uint32_t work[64]; int nw = 0; work[nw++] = start; depth[start] = 0;
      int maxD = 0;
      while (nw) {
        uint32_t ip = work[--nw];
        while (true) {
          const uint8_t* c = code + ip; int n = opLen(c), d = depth[ip], pops = 0, pushes = 0;
          bool falls = true; int32_t target = -1; int tdepth = 0;
          switch (c[0]) {
            case NOP: break;
            case PUSHK: case PUSHNULL: case PUSHSYM: case LOADG: case LOADL: case LOADGF: case LOADLF: pushes = 1; break;
            case LOADL2: pushes = 2; break;
            case STOREG: case STOREL: case GETF: case LEN: case NEG: case NOT: case BNOT: case NEWARRN: case APOP:
            case KADD: case KSUB: case KMUL: case KDIV: pops = 1; pushes = 1; break;
            case STOREGP: case STORELP: case POP: pops = 1; break;
            case GETIDX: case SETF: case ADD: case SUB: case MUL: case DIV: case MOD: case LT: case LE: case GT: case GE:
            case EQ: case NE: case BAND: case BOR: case BXOR: case SHL: case SHR: case USHR: case PUSH: case REMOVEAT:
            case FILL: case INDEXOF: case INCLUDES: case SETLEN: pops = 2; pushes = 1; break;
            case SETFP: pops = 2; break;
            case SETIDX: case INSERTAT: case SPLICE: case DELETE: pops = 3; pushes = 1; break;
            case SETIDXP: pops = 3; break;
            case DUP: pops = 1; pushes = 2; break;
            case DUP2: pops = 2; pushes = 4; break;
            case CALL: pops = c[3]; pushes = 1; break;
            case CALLB: pops = c[2]; pushes = 1; break;
            case NEWARR: case NEWREC: pops = c[1]; pushes = 1; break;
            case RET: falls = false; break;
            case RETV: pops = 1; falls = false; break;
            case JMP: falls = false; break;
            case JF: case JT: pops = 1; break;
            case JFK: case JTK: pops = 1; break;   // jumping keeps the value; going on drops it
            case JFLT: case JFLE: case JFGT: case JFGE: case JFEQ: case JFNE: pops = 2; break;
            default: return fail("Bad instruction in board code");
          }
          if (d < pops) return fail("Bad board code (stack)");
          int nd = d - pops + pushes;
          if (nd > maxD) maxD = nd;
          if (isJump(c[0])) {
            target = (int32_t)(ip + 3) + (int16_t)(c[1] | (c[2] << 8));
            tdepth = (c[0] == JFK || c[0] == JTK) ? d : nd;
            if (target < (int32_t)start || target >= (int32_t)end || !tmp[target]) return fail("Bad jump in board code");
            if (depth[target] < 0) { if (nw >= 64) return fail("Board code too tangled"); depth[target] = (int16_t)tdepth; work[nw++] = (uint32_t)target; }
            else if (depth[target] != tdepth) return fail("Bad board code (stack)");
          }
          if (!falls) break;
          ip += n;
          if (ip >= end) return fail("Board code runs off the end of a function");
          if (depth[ip] >= 0) { if (depth[ip] != nd) return fail("Bad board code (stack)"); break; }
          depth[ip] = (int16_t)nd;
        }
      }
      if (maxD + fns[f].nlocals > STACK - 8) return fail("A function needs too much room");
      fns[f].maxStack = (uint8_t)(maxD > 255 ? 255 : maxD);
    }
    return true;
  }

  // ---- the interpreter: runs function `fi` with `argc` arguments already on the stack
  bool run(uint16_t fi, int argc) {
    if (fi >= nFns) return fail("Bad function");
    int baseFp = fp;
    if (!enter(fi, argc, nullptr)) return false;
    const uint8_t* ip = code + fns[fi].offset;
    V* S = stack + sp;                       // stack top (next free slot)
    V* Lc = stack + frames[fp - 1].bp;       // this call's locals
    uint32_t budget = stepLimit;             // loop rounds and calls allowed in this call
#define BTLVM_U16(o) ((uint16_t)(ip[o] | (ip[(o) + 1] << 8)))
#define BTLVM_I16(o) ((int16_t)(ip[o] | (ip[(o) + 1] << 8)))
#define BTLVM_JUMP(len) { int16_t d_ = BTLVM_I16(1); ip += (len) + d_; if (d_ < 0 && !--budget) goto slow; continue; }
#define BTLVM_BIN(expr) { float b_ = nf(S[-1]), a_ = nf(S[-2]); S[-2] = num(expr); S--; ip += 1; continue; }
#define BTLVM_KBIN(expr) { float b_ = fl(K[BTLVM_U16(1)]), a_ = nf(S[-1]); S[-1] = num(expr); ip += 3; continue; }
#define BTLVM_CMP(expr) { float b_ = nf(S[-1]), a_ = nf(S[-2]); S[-2] = (expr) ? ONE : ZERO; S--; ip += 1; continue; }
#define BTLVM_JCMP(expr) { float b_ = nf(S[-1]), a_ = nf(S[-2]); S -= 2; if (!(expr)) BTLVM_JUMP(3); ip += 3; continue; }
#define BTLVM_IBIN(expr) { int32_t b_ = toI32(nf(S[-1])), a_ = toI32(nf(S[-2])); S[-2] = num((float)(expr)); S--; ip += 1; continue; }
#define BTLVM_SYNC() (sp = (int)(S - stack))
    const V* K = konsts;
    while (true) {
      switch (*ip) {
        case NOP: ip += 1; continue;
        case PUSHK: *S++ = K[BTLVM_U16(1)]; ip += 3; continue;
        case PUSHNULL: *S++ = NUL; ip += 1; continue;
        case PUSHSYM: *S++ = box(T_SYM, BTLVM_U16(1)); ip += 3; continue;
        case LOADG: *S++ = gvar(BTLVM_U16(1)); ip += 3; continue;
        case STOREG: gvar(BTLVM_U16(1)) = S[-1]; ip += 3; continue;
        case STOREGP: gvar(BTLVM_U16(1)) = *--S; ip += 3; continue;
        case LOADL: *S++ = Lc[ip[1]]; ip += 2; continue;
        case LOADL2: S[0] = Lc[ip[1]]; S[1] = Lc[ip[2]]; S += 2; ip += 3; continue;
        case STOREL: Lc[ip[1]] = S[-1]; ip += 2; continue;
        case STORELP: Lc[ip[1]] = *--S; ip += 2; continue;
        case GETIDX: {
          V k = S[-1], a = S[-2];
          if (kindOf(a) != 1) { if (a == NUL) { fail("Reading from null (a list or record that isn't there)"); goto slow; } if (tagOf(a) == T_REF) { fail("[...] on a record: use .name on boards"); goto slow; } S[-2] = NUL; S--; ip += 1; continue; }
          float f = nf(k); int i = (int)f; S[-2] = ((float)i == f) ? arrGet(a, i) : NUL; S--; ip += 1; continue;
        }
        case SETIDX: case SETIDXP: {
          V v = S[-1], k = S[-2], a = S[-3];
          if (kindOf(a) != 1) { fail(a == NUL ? "Setting a value in null (a list that isn't there)" : "[...] = on something that isn't a list"); goto slow; }
          float f = nf(k); int i = (int)f;
          if ((float)i != f || i < 0) { fail("List positions must be whole numbers from 0"); goto slow; }
          uint32_t len = lenOf(a);
          if ((uint32_t)i >= len) { if (!grow(a, i + 1)) goto slow; V* d = data(a); for (uint32_t j = len; j < (uint32_t)i; j++) d[j] = NUL; setLen(a, i + 1); }
          data(a)[i] = v;
          if (*ip == SETIDX) { S[-3] = v; S -= 2; } else S -= 3;
          ip += 1; continue;
        }
        case GETF: { V r = S[-1]; if (!getField(r, BTLVM_U16(1), const_cast<uint8_t*>(ip) + 3, S[-1])) goto slow; ip += 4; continue; }
        case LOADGF: { V r = gvar(BTLVM_U16(1)); if (!getField(r, BTLVM_U16(3), const_cast<uint8_t*>(ip) + 5, *S)) goto slow; S++; ip += 6; continue; }
        case LOADLF: { V r = Lc[ip[1]]; if (!getField(r, BTLVM_U16(2), const_cast<uint8_t*>(ip) + 4, *S)) goto slow; S++; ip += 5; continue; }
        case SETF: case SETFP: {
          V v = S[-1], r = S[-2];
          if (kindOf(r) != 2) { fail(r == NUL ? "Setting a field of null (a record that isn't there)" : ".name = on something that isn't a record"); goto slow; }
          uint16_t id = BTLVM_U16(1); uint8_t& cache = const_cast<uint8_t*>(ip)[3];
          V* d = data(r);
          if (cache < lenOf(r) && d[2 * cache] == id) d[2 * cache + 1] = v;
          else { if (!setFieldId(r, id, v)) goto slow; int at = slotIndex(r, id); if (at >= 0 && at < 255) cache = (uint8_t)at; }
          if (*ip == SETF) { S[-2] = v; S--; } else S -= 2;
          ip += 4; continue;
        }
        case LEN: { V a = S[-1]; S[-1] = kindOf(a) == 1 ? num((float)lenOf(a)) : NUL; ip += 1; continue; }
        case ADD: BTLVM_BIN(a_ + b_)
        case SUB: BTLVM_BIN(a_ - b_)
        case MUL: BTLVM_BIN(a_ * b_)
        case DIV: BTLVM_BIN(a_ / b_)
        case MOD: BTLVM_BIN(fmodf(a_, b_))
        case KADD: BTLVM_KBIN(a_ + b_)
        case KSUB: BTLVM_KBIN(a_ - b_)
        case KMUL: BTLVM_KBIN(a_ * b_)
        case KDIV: BTLVM_KBIN(a_ / b_)
        case NEG: S[-1] = num(-nf(S[-1])); ip += 1; continue;
        case NOT: S[-1] = truthy(S[-1]) ? ZERO : ONE; ip += 1; continue;
        case LT: BTLVM_CMP(a_ < b_)
        case LE: BTLVM_CMP(a_ <= b_)
        case GT: BTLVM_CMP(a_ > b_)
        case GE: BTLVM_CMP(a_ >= b_)
        case EQ: { bool e = eq(S[-2], S[-1]); S[-2] = e ? ONE : ZERO; S--; ip += 1; continue; }
        case NE: { bool e = eq(S[-2], S[-1]); S[-2] = e ? ZERO : ONE; S--; ip += 1; continue; }
        case BAND: BTLVM_IBIN(a_ & b_)
        case BOR: BTLVM_IBIN(a_ | b_)
        case BXOR: BTLVM_IBIN(a_ ^ b_)
        case SHL: BTLVM_IBIN((int32_t)((uint32_t)a_ << (b_ & 31)))
        case SHR: BTLVM_IBIN(a_ >> (b_ & 31))
        case USHR: { int32_t b_ = toI32(nf(S[-1])), a_ = toI32(nf(S[-2])); S[-2] = num((float)((uint32_t)a_ >> (b_ & 31))); S--; ip += 1; continue; }
        case BNOT: S[-1] = num((float)~toI32(nf(S[-1]))); ip += 1; continue;
        case JMP: BTLVM_JUMP(3)
        case JF: { if (!truthy(*--S)) BTLVM_JUMP(3); ip += 3; continue; }
        case JT: { if (truthy(*--S)) BTLVM_JUMP(3); ip += 3; continue; }
        case JFK: { if (!truthy(S[-1])) BTLVM_JUMP(3); S--; ip += 3; continue; }
        case JTK: { if (truthy(S[-1])) BTLVM_JUMP(3); S--; ip += 3; continue; }
        case JFLT: BTLVM_JCMP(a_ < b_)
        case JFLE: BTLVM_JCMP(a_ <= b_)
        case JFGT: BTLVM_JCMP(a_ > b_)
        case JFGE: BTLVM_JCMP(a_ >= b_)
        case JFEQ: { bool e = eq(S[-2], S[-1]); S -= 2; if (!e) BTLVM_JUMP(3); ip += 3; continue; }
        case JFNE: { bool e = eq(S[-2], S[-1]); S -= 2; if (e) BTLVM_JUMP(3); ip += 3; continue; }
        case CALL: {
          uint16_t f = BTLVM_U16(1); uint8_t n = ip[3];
          if (!--budget) goto slow;
          BTLVM_SYNC();
          if (!enter(f, n, ip + 4)) goto slow;
          S = stack + sp; Lc = stack + frames[fp - 1].bp;
          ip = code + fns[f].offset; continue;
        }
        case CALLB: {
          uint8_t h = ip[1], n = ip[2];
          V r = helper(h, S - n, n); S -= n; *S++ = r; ip += 3; continue;
        }
        case RET: case RETV: {
          V r = *ip == RETV ? S[-1] : NUL;
          Frame fr = frames[--fp]; sp = fr.bp; S = stack + sp;
          if (fp == baseFp) { lastSteps = stepLimit - budget; return !error; }
          *S++ = r; Lc = stack + frames[fp - 1].bp; ip = fr.ret; continue;
        }
        case POP: S--; ip += 1; continue;
        case DUP: S[0] = S[-1]; S++; ip += 1; continue;
        case DUP2: S[0] = S[-2]; S[1] = S[-1]; S += 2; ip += 1; continue;
        case NEWARR: {
          uint8_t n = ip[1]; V a = newArr(n, n); if (a == NUL) goto slow;
          V* d = data(a); for (int i = n - 1; i >= 0; i--) d[i] = *--S; *S++ = a; ip += 2; continue;
        }
        case NEWARRN: {
          float f = nf(S[-1]); if (!(f >= 0) || f > 32767) { fail("List size must be 0 to 32767"); goto slow; }
          V a = newArr((uint32_t)f, (uint32_t)f); if (a == NUL) goto slow; S[-1] = a; ip += 1; continue;
        }
        case NEWREC: {
          uint8_t n = ip[1]; V r = newRec(n + 2); if (r == NUL) goto slow;
          V* vals = S - n;
          for (int i = 0; i < n; i++) if (!setFieldId(r, BTLVM_U16(2 + 2 * i), vals[i])) goto slow;
          S -= n; *S++ = r; ip += 2 + 2 * n; continue;
        }
        case PUSH: {
          V v = S[-1], a = S[-2]; if (kindOf(a) != 1) { fail(".push on something that isn't a list"); goto slow; }
          uint32_t n = lenOf(a); if (!grow(a, n + 1)) goto slow;
          data(a)[n] = v; setLen(a, n + 1); S[-2] = num((float)(n + 1)); S--; ip += 1; continue;
        }
        case APOP: {
          V a = S[-1]; if (kindOf(a) != 1) { fail(".pop on something that isn't a list"); goto slow; }
          uint32_t n = lenOf(a); if (!n) { S[-1] = NUL; ip += 1; continue; }
          S[-1] = data(a)[n - 1]; setLen(a, n - 1); ip += 1; continue;
        }
        case REMOVEAT: case DELETE: case SPLICE: {
          uint8_t o = *ip;
          V cnt = o == REMOVEAT ? ONE : *--S; V k = *--S, a = S[-1];
          if (kindOf(a) != 1) { fail(".splice on something that isn't a list"); goto slow; }
          int32_t n = (int32_t)lenOf(a), i = clampPos(toI32(nf(k)), n), c = toI32(nf(cnt));
          if (c < 0) c = 0;
          if (c > n - i) c = n - i;
          V out = NUL;
          if (o == REMOVEAT) out = c ? data(a)[i] : NUL;
          else if (o == SPLICE) { out = newArr(c, c); if (out == NUL) goto slow; V* d = data(a); V* od = data(out); for (int j = 0; j < c; j++) od[j] = d[i + j]; }
          V* d = data(a); memmove(d + i, d + i + c, 4u * (n - i - c)); setLen(a, n - c);
          S[-1] = out; ip += 1; continue;
        }
        case INSERTAT: {
          V v = S[-1], k = S[-2], a = S[-3]; if (kindOf(a) != 1) { fail(".splice on something that isn't a list"); goto slow; }
          int32_t n = (int32_t)lenOf(a), i = clampPos(toI32(nf(k)), n);
          if (!grow(a, n + 1)) goto slow;
          V* d = data(a); memmove(d + i + 1, d + i, 4u * (n - i)); d[i] = v; setLen(a, n + 1);
          S -= 2; S[-1] = NUL; ip += 1; continue;
        }
        case FILL: {
          V v = S[-1], a = S[-2]; if (kindOf(a) != 1) { fail(".fill on something that isn't a list"); goto slow; }
          V* d = data(a); for (uint32_t i = 0; i < lenOf(a); i++) d[i] = v; S--; ip += 1; continue;
        }
        case INDEXOF: case INCLUDES: {
          V v = S[-1], a = S[-2]; if (kindOf(a) != 1) { fail(".indexOf on something that isn't a list"); goto slow; }
          int found = -1; V* d = data(a); for (uint32_t i = 0; i < lenOf(a); i++) if (eq(d[i], v)) { found = (int)i; break; }
          S[-2] = *ip == INDEXOF ? num((float)found) : (found >= 0 ? ONE : ZERO); S--; ip += 1; continue;
        }
        case SETLEN: {
          V v = S[-1], a = S[-2]; if (kindOf(a) != 1) { fail(".length = on something that isn't a list"); goto slow; }
          float f = nf(v); if (!(f >= 0) || f > 32767 || (float)(int)f != f) { fail("A list's length must be a whole number from 0"); goto slow; }
          uint32_t n = lenOf(a), want = (uint32_t)f;
          if (want > n) { if (!grow(a, want)) goto slow; V* d = data(a); for (uint32_t j = n; j < want; j++) d[j] = NUL; }
          setLen(a, want); S[-2] = v; S--; ip += 1; continue;
        }
        default: fail("Unknown instruction"); goto slow;
      }
    }
  slow:   // something went wrong (or the pattern ran too long): stop, and leave the stack as it was
    if (!error) fail("Too slow: the pattern took too many steps in one frame");
    lastSteps = stepLimit - budget;
    fp = baseFp; sp = fp ? frames[fp - 1].bp : 0;
    return false;
#undef BTLVM_U16
#undef BTLVM_I16
#undef BTLVM_JUMP
#undef BTLVM_BIN
#undef BTLVM_KBIN
#undef BTLVM_CMP
#undef BTLVM_JCMP
#undef BTLVM_IBIN
#undef BTLVM_SYNC
  }
  // A field read with a remembered position (cache, in the code itself: 255 = nothing yet)
  inline bool getField(V r, uint16_t id, uint8_t* cache, V& out) {
    if (kindOf(r) != 2) { if (r == NUL) return fail("Reading a field of null (a record that isn't there)"); out = NUL; return true; }
    V* d = data(r); uint32_t n = lenOf(r), c = *cache;
    if (c < n && d[2 * c] == id) { out = d[2 * c + 1]; return true; }
    for (uint32_t i = 0; i < n; i++) if (d[2 * i] == id) { out = d[2 * i + 1]; if (i < 255) *cache = (uint8_t)i; return true; }
    out = NUL; return true;
  }
  int slotIndex(V r, uint32_t id) { V* d = data(r); uint32_t n = lenOf(r); for (uint32_t i = 0; i < n; i++) if (d[2 * i] == id) return (int)i; return -1; }
  bool enter(uint16_t f, int argc, const uint8_t* ret) {
    if (fp >= FRAMES) return fail("Too deep (functions calling functions)");
    const Fn& fn = fns[f];
    while (argc > fn.nparams) { sp--; argc--; }
    int bp = sp - argc;
    if (bp + fn.nlocals + fn.maxStack + 4 > STACK) return fail("Too deep (stack)");
    while (argc < fn.nparams) { stack[sp++] = NUL; argc++; }
    for (int i = fn.nparams; i < fn.nlocals; i++) stack[sp++] = NUL;
    frames[fp++] = Frame{ret, (uint16_t)bp, f};
    return true;
  }
};

}  // namespace btl
