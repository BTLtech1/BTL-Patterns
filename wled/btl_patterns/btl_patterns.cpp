// BTL Patterns for WLED: plays .btlp pattern files (from the BTL Patterns library) as WLED effects.
//
// Every .btlp file on the light is an effect called "BTL <name>" (up to BTL_SLOTS of them). Files can be
// added and removed while the light runs: from the light's own page at http://<light>/btl, from the pattern
// library's "Send to my WLED light" button (which opens that page), or with WLED's file page (/edit).
//
//   Speed          the pattern's clock (middle = its own speed, 0 = hold still, full = double)
//   other sliders  the pattern's own settings, in its order: up to four sliders or choices, three switches
//
// A brand new light starts with a few patterns (starters.h). The board's button (BOOT): press = on/off as in
// WLED, double press = the next BTL pattern.
//
// It can also turn the light on at sunset and off at sunrise, all year, with no internet (see "the sun timer").
//
// One BTL pattern runs at a time; a second segment asking for one stays dark. If a pattern can't run, the
// first LED glows dim red and the reason is on WLED's Info page.
//
// Licence: EUPL 1.2, like WLED. btlvm.h is the player, shared with the BTL Macropad.
#include "wled.h"
#include "btlvm.h"
#include "starters.h"
#include "sun.h"
#include <new>
#ifndef BTL_HOST_TEST
#include "btl_page.h"
#include <Preferences.h>
#endif

#define BTL_ADDON_VERSION "0.6.0"   // keep in step with wled/VERSION
#define BTL_SLOTS      16           // effects kept in WLED's list (more files than this are not listed)
#define BTL_MAX_FILE   24576        // biggest .btlp read
#define BTL_MAX_META   4000         // biggest header (name and settings) in a .btlp
#define BTL_KEEP_FREE  40960        // memory left for WLED itself when the player's memory is taken
#define BTL_ARENA_MAX  49152
#define BTL_ARENA_MIN  16384
#define BTL_CTLS       7            // ix, c1, c2, c3 (sliders) and o1, o2, o3 (switches)
#define BTL_MAP_FILE   "/btl.json"  // which file sits in which slot, so presets keep pointing at the same pattern

namespace {

// One of a pattern's settings, tied to one of WLED's controls.
struct Ctl {
  char id[25];
  char type;              // 'r' slider, 'c' choice, 't' switch
  uint8_t where;          // 0 ix, 1 c1, 2 c2, 3 c3, 4 o1, 5 o2, 6 o3
  uint8_t n;              // choice: how many options
  float mn, mx, step, def;
  int16_t defPos, lastPos;
};
struct Slot {
  char file[36];          // "/name.btlp", or empty
  char label[256];        // WLED's effect line; WLED keeps a pointer to it, so it lives here for good
  uint32_t sig;           // size and time of the file when it was read
  uint8_t fx;             // WLED's effect number for this slot
  bool used;
};
Slot     slots[BTL_SLOTS];
bool     mapRead = false;
uint32_t dirSig = 0;                // all the .btlp files together: changes when one is added, removed or replaced
uint32_t scanGen = 0;               // counts scans (the page waits for it to move)
int      extraFiles = 0;            // .btlp files that found no free slot
uint32_t lastScanMs = 0;
volatile bool wantScan = false;     // asked for by the page (web requests run beside the lights, so they only leave notes)
char     wantDelete[36] = "";
char     listJson[2048] = "{\"v\":\"" BTL_ADDON_VERSION "\",\"gen\":0,\"max\":16,\"extra\":0,\"items\":[]}";

btl::Vm*  vm = nullptr;
uint32_t* arena = nullptr;
uint32_t  arenaBytes = 0;
int       curSlot = -1, curSeg = -1, curLen = 0, curW = 0, curH = 0;
bool      curOk = false;
Ctl       ctl[BTL_CTLS];
int       ctlCount = 0;
uint32_t  lastMs = 0;               // strip.now of the frame before
uint32_t  lastUsedMs = 0;           // millis() of the last frame drawn (who owns the player)
float     clockT = 0;
uint32_t  frameUs = 0;              // how long the last frame took
char      lastErr[80] = "";

void freePlayer() {
  if (vm) { delete vm; vm = nullptr; }
  if (arena) { free(arena); arena = nullptr; }
  arenaBytes = 0; curSlot = -1; curSeg = -1; curOk = false; ctlCount = 0;
}
void setErr(const char* e) { strlcpy(lastErr, e ? e : "The pattern stopped", sizeof(lastErr)); }

// ---------------------------------------------------------------- a pattern's settings on WLED's controls
int posMax(uint8_t where) { return where == 3 ? 31 : where < 3 ? 255 : 1; }
int clampI(int v, int lo, int hi) { return v < lo ? lo : v > hi ? hi : v; }
int defPosOf(const Ctl& c) {
  int pm = posMax(c.where);
  if (c.type == 't') return c.def != 0 ? 1 : 0;
  if (c.type == 'c') return clampI((int)(((int)c.def + 0.5f) * (pm + 1) / (c.n ? c.n : 1)), 0, pm);
  return c.mx > c.mn ? clampI((int)((c.def - c.mn) / (c.mx - c.mn) * pm + 0.5f), 0, pm) : 0;
}
float valueOf(const Ctl& c, int pos) {
  if (pos == c.defPos) return c.def;                        // untouched: exactly the pattern's own default
  int pm = posMax(c.where);
  if (c.type == 't') return pos ? 1 : 0;
  if (c.type == 'c') return (float)clampI(pos * c.n / (pm + 1), 0, c.n ? c.n - 1 : 0);
  float v = c.mn + (float)pos / pm * (c.mx - c.mn);
  if (c.step > 0) v = c.mn + roundf((v - c.mn) / c.step) * c.step;
  return v < c.mn ? c.mn : v > c.mx ? c.mx : v;
}
// The settings in a .btlp header, each given the next free control of its kind. labels[] point into `meta`.
int readCtls(JsonDocument& meta, Ctl* out, const char** labels) {
  int n = 0, sliders = 0, switches = 0;
  JsonObject defs = meta["params"].as<JsonObject>();
  for (JsonVariant v : meta["ui"].as<JsonArray>()) {
    JsonArray a = v.as<JsonArray>();
    const char* id = a[0] | ""; const char* type = a[2] | "";
    if (!id[0] || !type[0] || n >= BTL_CTLS) continue;
    Ctl c; memset(&c, 0, sizeof(c));
    strlcpy(c.id, id, sizeof(c.id));
    c.type = type[0];
    if (c.type == 't') { if (switches >= 3) continue; c.where = 4 + switches++; }
    else if (c.type == 'r' || c.type == 'c') { if (sliders >= 4) continue; c.where = sliders++; }
    else continue;
    if (c.type == 'c') { int k = a[3] | 2; c.n = (uint8_t)clampI(k, 1, 64); c.mn = 0; c.mx = c.n - 1; }
    if (c.type == 'r') { c.mn = a[3] | 0.0f; c.mx = a[4] | 1.0f; c.step = a[5] | 0.0f; }
    c.def = defs[id] | (c.type == 'r' ? (c.mn + c.mx) / 2 : 0.0f);
    c.defPos = (int16_t)defPosOf(c); c.lastPos = -1;
    if (labels) labels[n] = a[1] | id;
    out[n++] = c;
  }
  return n;
}
int ctlPos(const Ctl& c) {
  switch (c.where) {
    case 0: return SEGMENT.intensity;
    case 1: return SEGMENT.custom1;
    case 2: return SEGMENT.custom2;
    case 3: return SEGMENT.custom3;
    case 4: return SEGMENT.check1 ? 1 : 0;
    case 5: return SEGMENT.check2 ? 1 : 0;
    default: return SEGMENT.check3 ? 1 : 0;
  }
}

// ---------------------------------------------------------------- the files on the light
// Where the board code starts in a .btlp file (0 = not one); fills meta.
size_t readMeta(const uint8_t* buf, size_t len, JsonDocument& meta) {
  if (len < 16 || memcmp(buf, "BTLP", 4) != 0 || buf[4] != 1) return 0;
  size_t n = buf[5] | (buf[6] << 8);
  if (7 + n >= len || deserializeJson(meta, (const char*)buf + 7, n)) return 0;
  return 7 + n;
}
void emptySlot(Slot& s) { s.file[0] = 0; s.used = false; s.sig = 0; strcpy(s.label, "RSVD"); }   // WLED hides effects called RSVD

// WLED's effect line for a slot: name, the sliders' labels, and where the sliders start.
//   "BTL Aurora@!,Violet,,,,Stars;;;12;sx=128,ix=128,o1=1"
bool makeLabel(Slot& s, const char* path, const char* fileName) {
  File f = WLED_FS.open(path, "r");
  if (!f) return false;
  uint8_t head[7];
  if (f.read(head, 7) != 7 || memcmp(head, "BTLP", 4) != 0 || head[4] != 1) { f.close(); return false; }
  size_t n = head[5] | (head[6] << 8);
  if (n == 0 || n > BTL_MAX_META) { f.close(); return false; }
  char* js = (char*)malloc(n);
  bool ok = js && f.read((uint8_t*)js, n) == (int)n;
  f.close();
  if (ok) {
    DynamicJsonDocument meta(6144);
    ok = !deserializeJson(meta, (const char*)js, n);
    if (ok) {
      char title[29];
      const char* t = meta["name"] | "";
      if (t[0]) strlcpy(title, t, sizeof(title));
      else { size_t nl = strlen(fileName); snprintf(title, sizeof(title), "%.*s", (int)(nl > 5 ? nl - 5 : nl), fileName); }
      for (char* c = title; *c; c++) if (*c == '@' || *c == ',' || *c == ';' || *c == '"' || *c == '\\' || (uint8_t)*c < 32) *c = ' ';
      const char* shown = strncmp(title, "BTL ", 4) == 0 ? title + 4 : title;     // "BTL Tetris" is listed once, not "BTL BTL Tetris"
      Ctl cs[BTL_CTLS]; const char* labels[BTL_CTLS];
      int k = readCtls(meta, cs, labels);
      char names[BTL_CTLS][21]; memset(names, 0, sizeof(names));
      char defs[72] = ""; size_t dl = 0;
      static const char* const KEY[BTL_CTLS] = {"ix", "c1", "c2", "c3", "o1", "o2", "o3"};
      for (int i = 0; i < k; i++) {
        char* d = names[cs[i].where];
        strlcpy(d, labels[i], 21);
        char* par = strstr(d, " (");                                  // "Wind (how much it wavers)" -> "Wind": WLED's labels are short
        if (par && par != d) *par = 0;
        for (char* c = d; *c; c++) if (*c == '@' || *c == ',' || *c == ';' || *c == '"' || *c == '\\' || (uint8_t)*c < 32) *c = ' ';
        dl += snprintf(defs + dl, sizeof(defs) - dl, ",%s=%d", KEY[cs[i].where], (int)cs[i].defPos);
        if (dl >= sizeof(defs)) dl = sizeof(defs) - 1;
      }
      snprintf(s.label, sizeof(s.label), "BTL %s@!,%s,%s,%s,%s,%s,%s,%s;;;12;sx=128%s", shown,
               names[0], names[1], names[2], names[3], names[4], names[5], names[6], defs);
    }
  }
  free(js);
  return ok;
}

bool isBoardFile(const char* path) {
  File f = WLED_FS.open(path, "r");
  if (!f) return false;
  uint8_t head[5];
  bool ok = f.read(head, 5) == 5 && memcmp(head, "BTLP", 4) == 0 && head[4] == 1;
  f.close();
  return ok;
}
void readMap() {
  mapRead = true;
  File f = WLED_FS.open(BTL_MAP_FILE, "r");
  if (!f) return;
  DynamicJsonDocument d(2048);
  if (!deserializeJson(d, f)) {
    int i = 0;
    for (JsonVariant v : d["slots"].as<JsonArray>()) {
      if (i >= BTL_SLOTS) break;
      const char* nm = v | "";
      if (nm[0] && strlen(nm) < sizeof(slots[i].file) - 1) snprintf(slots[i].file, sizeof(slots[i].file), "/%s", nm);
      i++;
    }
  }
  f.close();
}
void writeMap() {
  File f = WLED_FS.open(BTL_MAP_FILE, "w");
  if (!f) return;
  DynamicJsonDocument d(2048);
  JsonArray a = d.createNestedArray("slots");
  for (int i = 0; i < BTL_SLOTS; i++) a.add(slots[i].file[0] ? slots[i].file + 1 : "");
  serializeJson(d, f);
  f.close();
}
void makeList() {
  size_t at = snprintf(listJson, sizeof(listJson), "{\"v\":\"" BTL_ADDON_VERSION "\",\"gen\":%u,\"max\":%d,\"extra\":%d,\"items\":[", (unsigned)scanGen, BTL_SLOTS, extraFiles);
  bool first = true;
  for (int i = 0; i < BTL_SLOTS; i++) {
    if (!slots[i].used || at > sizeof(listJson) - 120) continue;
    const char* nm = slots[i].label + 4; const char* end = strchr(nm, '@');
    at += snprintf(listJson + at, sizeof(listJson) - at, "%s{\"fx\":%d,\"name\":\"%.*s\",\"file\":\"%s\"}", first ? "" : ",",
                   (int)slots[i].fx, (int)(end ? end - nm : 0), nm, slots[i].file + 1);
    first = false;
  }
  snprintf(listJson + at, sizeof(listJson) - at, "]}");
}
bool goodName(const char* nm) {       // lower-case letters, digits, . _ - and ends in .btlp
  size_t nl = strlen(nm);
  if (nl < 6 || nl > 34 || strcmp(nm + nl - 5, ".btlp") != 0) return false;
  for (const char* c = nm; *c; c++) if (!((*c >= 'a' && *c <= 'z') || (*c >= '0' && *c <= '9') || *c == '.' || *c == '_' || *c == '-')) return false;
  return true;
}

// Looks at the .btlp files on the light and brings the effect list in line: new files take a free slot,
// removed ones give theirs up, replaced ones are read again. Cheap when nothing changed.
void scan(bool force) {
  if (!mapRead) readMap();
  struct Found { char name[36]; uint32_t sig; };
  const int MAXF = BTL_SLOTS + 8;
  Found* found = (Found*)malloc(sizeof(Found) * MAXF);
  if (!found) return;
  int nf = 0; uint32_t all = 2166136261u;
  File root = WLED_FS.open("/", "r");
  if (root) {
    for (File f = root.openNextFile(); f; f = root.openNextFile()) {
      const char* full = f.name();
      if (!full || f.isDirectory()) continue;
      const char* nm = strrchr(full, '/'); nm = nm ? nm + 1 : full;
      if (!goodName(nm)) continue;
      uint32_t sig = 2166136261u;
      for (const char* c = nm; *c; c++) sig = (sig ^ (uint8_t)*c) * 16777619u;
      sig = (sig ^ (uint32_t)f.size()) * 16777619u;
      sig = (sig ^ (uint32_t)f.getLastWrite()) * 16777619u;
      all ^= sig * 2654435761u;
      if (nf < MAXF) { strlcpy(found[nf].name, nm, sizeof(found[nf].name)); found[nf].sig = sig; nf++; }
    }
    root.close();
  }
  all ^= (uint32_t)nf;
  if (!force && all == dirSig) { free(found); return; }
  dirSig = all;

  bool mapChanged = false;
  bool* taken = (bool*)calloc(MAXF, 1);
  if (!taken) { free(found); return; }
  for (int i = 0; i < BTL_SLOTS; i++) {                      // slots that already have a file
    Slot& s = slots[i];
    if (!s.file[0]) continue;
    int at = -1;
    for (int k = 0; k < nf; k++) if (strcmp(found[k].name, s.file + 1) == 0) at = k;
    if (at < 0) { if (curSlot == i) freePlayer(); emptySlot(s); mapChanged = true; continue; }
    taken[at] = true;
    if (!s.used || s.sig != found[at].sig) {
      char path[36]; strlcpy(path, s.file, sizeof(path));
      if (makeLabel(s, path, found[at].name)) { s.used = true; s.sig = found[at].sig; if (curSlot == i) freePlayer(); }
      else { if (curSlot == i) freePlayer(); emptySlot(s); mapChanged = true; }
    }
  }
  extraFiles = 0;
  for (int k = 0; k < nf; k++) {                             // new files
    if (taken[k]) continue;
    int freeAt = -1;
    for (int i = 0; i < BTL_SLOTS && freeAt < 0; i++) if (!slots[i].file[0]) freeAt = i;
    char path[36]; snprintf(path, sizeof(path), "/%s", found[k].name);
    if (freeAt < 0) { if (isBoardFile(path)) extraFiles++; continue; }
    Slot& s = slots[freeAt];
    if (!makeLabel(s, path, found[k].name)) continue;        // not a board pattern file
    strlcpy(s.file, path, sizeof(s.file)); s.used = true; s.sig = found[k].sig; mapChanged = true;
  }
  free(taken); free(found);
  if (mapChanged) writeMap();
  scanGen++;
  makeList();
}

// A brand new light (or one put back to factory settings) gets a few patterns, so it can play something with no
// internet. Only then: WLED hasn't written its settings yet, and the add-on has never kept a list here. An update
// never adds them to a light in use, and one that is removed stays removed (the list file stays).
void addStarters() {
  if (WLED_FS.exists("/cfg.json") || WLED_FS.exists(BTL_MAP_FILE)) return;
  for (int i = 0; i < starters::COUNT && i < BTL_SLOTS; i++) {
    char path[40]; snprintf(path, sizeof(path), "/%s.btlp", starters::ALL[i].id);
    File f = WLED_FS.open(path, "w");
    bool ok = f && f.write(starters::ALL[i].data, starters::ALL[i].len) == starters::ALL[i].len;
    if (f) f.close();
    if (!ok) WLED_FS.remove(path);
  }
}

// ---------------------------------------------------------------- the button
#define BTL_BTN_MIN_MS     50       // the same times as WLED's own button code
#define BTL_BTN_DOUBLE_MS 350
uint32_t pressWait = 0;             // a short press was let go then: is a second one coming? (0 = none)

bool havePatterns() {
  for (int i = 0; i < BTL_SLOTS; i++) if (slots[i].used && slots[i].fx != 255) return true;
  return false;
}
// The next pattern in the list after the one the light shows (the first one if it shows something else).
void playNext() {
  Segment& s = strip.getMainSegment();
  int cur = -1;
  for (int i = 0; i < BTL_SLOTS; i++) if (slots[i].used && slots[i].fx == s.mode) cur = i;
  for (int k = 1; k <= BTL_SLOTS; k++) {
    int i = (cur + k + BTL_SLOTS) % BTL_SLOTS;
    if (!slots[i].used || slots[i].fx == 255) continue;
    unloadPlaylist();                                        // or a playlist would change it again
    s.setMode(slots[i].fx, true);                            // with the pattern's own settings
    s.setOption(SEG_OPTION_ON, true);
    if (bri == 0) toggleOnOff();
    stateChanged = true;
    stateUpdated(CALL_MODE_BUTTON);
    return;
  }
}

// ---------------------------------------------------------------- playing
bool loadSlot(int slot, int seg, int len, bool is2D, int w, int h) {
  freePlayer();
  lastErr[0] = 0;
  File f = WLED_FS.open(slots[slot].file, "r");
  if (!f) { setErr("The pattern file is gone"); curSlot = slot; curSeg = seg; curLen = len; curW = w; curH = h; return false; }
  size_t n = f.size();
  uint8_t* buf = (n >= 16 && n <= BTL_MAX_FILE) ? (uint8_t*)malloc(n) : nullptr;
  if (!buf) { f.close(); setErr(n < 16 || n > BTL_MAX_FILE ? "The pattern file is damaged" : "Not enough memory"); curSlot = slot; curSeg = seg; curLen = len; curW = w; curH = h; return false; }
  f.read(buf, n); f.close();

  bool ok = false;
  {
    DynamicJsonDocument meta(6144);
    size_t at = readMeta(buf, n, meta);
    if (!at) setErr("Not a board pattern file");
    else {
      uint32_t biggest = ESP.getMaxAllocHeap();
      uint32_t bytes = biggest > BTL_ARENA_MAX + BTL_KEEP_FREE ? BTL_ARENA_MAX
                     : biggest > BTL_ARENA_MIN + BTL_KEEP_FREE ? biggest - BTL_KEEP_FREE : 0;
      bytes &= ~3u;
      if (bytes) arena = (uint32_t*)malloc(bytes);
      vm = new (std::nothrow) btl::Vm();
      if (!arena || !vm) setErr("Not enough memory");
      else {
        arenaBytes = bytes;
        vm->begin(arena, bytes / 4);
        ok = vm->load(buf + at, n - at);
        if (ok && is2D) {
          // The library's matrix: row after row, every other row backwards (the LED numbers snake).
          float* xy = (float*)malloc(sizeof(float) * 2 * len);
          if (!xy) ok = false;
          else {
            for (int i = 0; i < len; i++) {
              int r = i / w, c = i % w, cc = (r & 1) ? w - 1 - c : c;
              xy[i] = w > 1 ? (float)cc / (w - 1) : 0.5f;
              xy[len + i] = h > 1 ? (float)r / (h - 1) : 0.5f;
            }
            ok = vm->setLayout(btl::MATRIX, len, xy, xy + len, h, w);
            free(xy);
          }
        } else if (ok) ok = vm->setLayout(btl::STRIP, len, nullptr, nullptr, 1, len);
        if (ok) for (JsonPair kv : meta["params"].as<JsonObject>()) vm->setParam(kv.key().c_str(), kv.value().as<float>());
        if (ok) ok = vm->start(esp_random());
        if (!ok) setErr(vm->error ? vm->error : "Couldn't start it");
        else ctlCount = readCtls(meta, ctl, nullptr);
      }
    }
  }
  free(buf);
  if (!ok) { if (vm) { delete vm; vm = nullptr; } if (arena) { free(arena); arena = nullptr; } arenaBytes = 0; ctlCount = 0; }
  curSlot = slot; curSeg = seg; curLen = len; curW = w; curH = h; curOk = ok;
  lastMs = 0; clockT = 0;
  return ok;
}

void feedSound() {
  um_data_t* um = nullptr;
  if (!UsermodManager::getUMData(&um, USERMOD_ID_AUDIOREACTIVE) || !um) return;
  float level = *(float*)um->u_data[0] / 255.0f;
  const uint8_t* fft = (const uint8_t*)um->u_data[2];
  bool peak = *(uint8_t*)um->u_data[3];
  float b = 0, m = 0, hgh = 0;
  for (int i = 0; i < 4; i++) b += fft[i];
  for (int i = 4; i < 10; i++) m += fft[i];
  for (int i = 10; i < 16; i++) hgh += fft[i];
  vm->setAudio(level > 1 ? 1 : level, b / (4 * 255.0f), m / (6 * 255.0f), hgh / (6 * 255.0f), peak ? 1 : 0);
}

void play(int slot) {
  int seg = strip.getCurrSegmentId();
  int len = SEGLEN;
  bool twoD = SEGMENT.is2D();
  int w = twoD ? SEG_W : len, h = twoD ? SEG_H : 1;
  if (twoD) len = w * h;
  uint32_t ms = millis();

  if (!slots[slot].used) { SEGMENT.fill(BLACK); return; }    // an empty slot (its file was removed)
  bool mine = curSlot == slot && curSeg == seg;
  if (!mine && curSeg >= 0 && curSeg != seg && ms - lastUsedMs < 500) { SEGMENT.fill(BLACK); return; }   // the player is busy on another segment
  if (!mine || SEGENV.call == 0 || curLen != len || curW != w || curH != h) loadSlot(slot, seg, len, twoD, w, h);
  lastUsedMs = ms;
  if (!curOk) {                      // couldn't run: one dim red LED, the reason is on the Info page
    SEGMENT.fill(BLACK);
    if (len > 0) SEGMENT.setPixelColor(0, RGBW32(40, 0, 0, 0));
    return;
  }

  for (int i = 0; i < ctlCount; i++) {                       // sliders and switches that moved
    int pos = ctlPos(ctl[i]);
    if (pos == ctl[i].lastPos) continue;
    ctl[i].lastPos = (int16_t)pos;
    vm->setParam(ctl[i].id, valueOf(ctl[i], pos));
  }

  uint32_t now = strip.now;
  float dt = lastMs ? (now - lastMs) / 1000.0f : 1.0f / 42;
  lastMs = now;
  if (dt > 0.1f) dt = 0.1f;
  dt *= SEGMENT.speed / 128.0f;      // Speed slider: middle = the pattern's own speed
  feedSound();
  uint32_t t0 = micros();
  bool ok = vm->frame(dt, clockT);
  frameUs = micros() - t0;
  if (!ok) { setErr(vm->error); curOk = false; delete vm; vm = nullptr; free(arena); arena = nullptr; arenaBytes = 0; return; }
  clockT += dt; if (clockT > 3600) clockT -= 3600;

  const float* L = vm->leds;
  for (int i = 0; i < len; i++) {
    float r = L[i * 3], g = L[i * 3 + 1], b = L[i * 3 + 2];
    uint32_t c = RGBW32(r <= 0 ? 0 : r >= 1 ? 255 : (uint8_t)(r * 255 + 0.5f),
                        g <= 0 ? 0 : g >= 1 ? 255 : (uint8_t)(g * 255 + 0.5f),
                        b <= 0 ? 0 : b >= 1 ? 255 : (uint8_t)(b * 255 + 0.5f), 0);
    if (twoD) { int rr = i / w, cc = i % w; SEGMENT.setPixelColorXY((rr & 1) ? w - 1 - cc : cc, rr, c); }
    else SEGMENT.setPixelColor(i, c);
  }
}

// WLED wants one plain function per effect.
#define BTL_FN(n) void mode_btl_##n() { play(n); }
BTL_FN(0) BTL_FN(1) BTL_FN(2) BTL_FN(3) BTL_FN(4) BTL_FN(5) BTL_FN(6) BTL_FN(7)
BTL_FN(8) BTL_FN(9) BTL_FN(10) BTL_FN(11) BTL_FN(12) BTL_FN(13) BTL_FN(14) BTL_FN(15)
void (*const BTL_FNS[BTL_SLOTS])() = {
  mode_btl_0, mode_btl_1, mode_btl_2, mode_btl_3, mode_btl_4, mode_btl_5, mode_btl_6, mode_btl_7,
  mode_btl_8, mode_btl_9, mode_btl_10, mode_btl_11, mode_btl_12, mode_btl_13, mode_btl_14, mode_btl_15 };

// ---------------------------------------------------------------- the sun timer
// On at sunset, off at sunrise. The light needs its place (typed in once) and the time. WLED's clock is set by any
// phone or computer that opens the light's page, by the internet if there is any, or by a clock chip (WLED's RTC
// add-on). It is lost when the power goes, so the last known time is kept in the light every ten minutes and
// carried on from: after a power cut the clock is behind by as long as the cut lasted, until something sets it.
// It only acts when day turns to night or back (and once after starting), so a light you switch by hand stays
// that way until the next sunset or sunrise.
#define BTL_SUN_SAVE_S  600
#define BTL_SUN_FIRST_S 1767225600u   // 2026: any clock before this is wrong
struct SunSet { bool on = false; float lat = 0, lon = 0; int16_t a = 0, b = 0; };   // a, b: minutes after sunset and after sunrise (minus = before)
SunSet   sunCfg;
bool     sunPlace = false;          // it has been told where it is
bool     clockSure = false;         // set by something since it started, not carried on from before
uint32_t guessS = 0, guessMs = 0;   // the carried-on clock: seconds, and the millis() that goes with it
uint32_t savedS = 0;                // when the clock was last stored
int8_t   sunWas = -1;               // -1 not known yet, 0 day, 1 night
sun::Now sunNow;
uint32_t sunLookS = 0;              // when it was last worked out
bool     sunLookAgain = true;
uint32_t sunTickMs = 0;

#ifndef BTL_HOST_TEST
uint32_t clockLoad() { Preferences p; if (!p.begin("btlsun", true)) return 0; uint32_t t = p.getUInt("t", 0); p.end(); return t; }
void clockSave(uint32_t t) { Preferences p; if (p.begin("btlsun", false)) { p.putUInt("t", t); p.end(); } }
#endif

uint32_t clockNow() {               // seconds since 1970, or 0 if nobody ever told it
  uint32_t t = toki.second();
  clockSure = toki.getTimeSource() != TOKI_TS_NONE && t >= BTL_SUN_FIRST_S;
  if (clockSure) return t;
  if (!guessS) return 0;
  uint32_t ran = (millis() - guessMs) / 1000;               // (counted up in steps, so millis() starting over is fine)
  guessS += ran; guessMs += ran * 1000;
  return guessS;
}
void sunStart() { guessS = clockLoad(); if (guessS < BTL_SUN_FIRST_S) guessS = 0; guessMs = millis(); savedS = guessS; sunWas = -1; sunLookAgain = true; }
void sunLoop() {
  if (millis() - sunTickMs < 1000) return;
  sunTickMs = millis();
  uint32_t t = clockNow();
  if (!t) return;
  if (t - savedS >= BTL_SUN_SAVE_S) { if (sunCfg.on) clockSave(t); savedS = t; }   // (a clock that was put back also counts)
  if (!sunCfg.on || !sunPlace) { sunWas = -1; return; }
  if (millis() < 6000) return;                              // let WLED's own power-on look come up first
  if (sunLookAgain || t < sunLookS || t - sunLookS > 600 || (sunNow.next && t >= sunNow.next)) {
    sunNow = sun::look(t, sunCfg.lat, sunCfg.lon, sunCfg.a, sunCfg.b); sunLookS = t; sunLookAgain = false;
  }
  if (sunWas == (int8_t)sunNow.dark) return;
  sunWas = sunNow.dark;
  if (sunNow.dark == (bri > 0)) return;                     // already right
  toggleOnOff();
  stateUpdated(CALL_MODE_DIRECT_CHANGE);
}
// What the page shows. Times are world time; the page turns them into yours.
int sunJson(char* out, size_t n) {
  uint32_t t = clockNow();
  int64_t from = 0, to = 0;
  if (t && sunPlace) {                                      // the night it is in, or the next one
    int32_t d = (int32_t)floor((t + sunCfg.lon * 240.0) / 86400.0);
    for (int32_t k = d - 1; k <= d + 1; k++) { if (sun::night(k, sunCfg.lat, sunCfg.lon, sunCfg.a, sunCfg.b, from, to) && to > (int64_t)t) break; from = to = 0; }
  }
  return snprintf(out, n, "{\"on\":%s,\"place\":%s,\"lat\":%.2f,\"lon\":%.2f,\"a\":%d,\"b\":%d,\"t\":%lu,\"sure\":%s,\"from\":%lu,\"to\":%lu}",
    sunCfg.on ? "true" : "false", sunPlace ? "true" : "false", sunCfg.lat, sunCfg.lon, sunCfg.a, sunCfg.b, (unsigned long)t, clockSure ? "true" : "false", (unsigned long)from, (unsigned long)to);
}
bool sunGood(const SunSet& s) { return s.lat >= -90 && s.lat <= 90 && s.lon >= -180 && s.lon <= 180 && s.a >= -180 && s.a <= 180 && s.b >= -180 && s.b <= 180; }
void sunUse(const SunSet& s) { sunCfg = s; sunPlace = true; sunWas = -1; sunLookAgain = true; }
SunSet        sunWant;              // left by a web request for loop()
volatile bool sunWanted = false;
volatile uint32_t timeWanted = 0;

#ifndef BTL_HOST_TEST
// The BTL Macropad that drives this light, for the "BTL Macropad" button on WLED's top bar. A pad asks the light
// for its state every few seconds (HTTP, "ESP32HTTPClient"); the spotter below notes who asks, loop() checks once
// that a pad answers there (its /api/meta lists its keys), and the address is kept in the light's settings.
char              padAddr[16] = "";     // the pad's address, or "" if none yet
volatile uint32_t padSeen = 0;          // the last ESP that asked for /json (set by the web server's task)
uint32_t          padTried = 0;         // the last address checked, so each is asked once
uint32_t          padCheckMs = 0;

class PadSpotter : public AsyncWebHandler {   // looks at each request, never takes one
 public:
  bool canHandle(AsyncWebServerRequest* request) override {
    if (request->url().startsWith("/json") && request->hasHeader("User-Agent") &&
        request->header("User-Agent").indexOf("ESP32HTTPClient") >= 0)
      padSeen = (uint32_t)request->client()->remoteIP();
    return false;
  }
};

bool isPad(IPAddress ip) {   // a short wait (under a second), once per address
  WiFiClient c;
  if (!c.connect(ip, 80, 400)) return false;
  c.print(F("GET /api/meta HTTP/1.0\r\nConnection: close\r\n\r\n"));
  char buf[640]; size_t n = 0; uint32_t t = millis();
  while (millis() - t < 700 && n < sizeof(buf) - 1) {
    int a = c.available();
    if (a > 0) n += c.read((uint8_t*)buf + n, min((size_t)a, sizeof(buf) - 1 - n));
    else if (!c.connected()) break;
    else delay(5);
  }
  c.stop(); buf[n] = 0;
  return n > 12 && !strncmp(buf, "HTTP/1.", 7) && !strncmp(buf + 8, " 200", 4) && strstr(buf, "\"maxKeys\"");
}
#endif

}  // namespace

class BtlPatternsUsermod : public Usermod {
 public:
  void setup() override {
    // The slots are added to WLED's effect list once, empty (WLED hides effects called RSVD); files fill them.
    for (int i = 0; i < BTL_SLOTS; i++) { emptySlot(slots[i]); slots[i].fx = strip.addEffect(255, BTL_FNS[i], slots[i].label); }
    addStarters();
    scan(true);
    sunStart();
#ifndef BTL_HOST_TEST
    // the sun timer: read it, set the clock (?t=, like WLED's own page does), or change it (?on=&lat=&lon=&a=&b=)
    server.on("/btl/sun", HTTP_GET, [](AsyncWebServerRequest* request) { char j[240]; sunJson(j, sizeof(j)); request->send(200, "application/json", j); });
    server.on("/btl/sun", HTTP_POST, [](AsyncWebServerRequest* request) {
      auto num = [request](const char* k, double d) { return request->hasParam(k) ? atof(request->getParam(k)->value().c_str()) : d; };
      if (request->hasParam("on")) {
        if (!correctPIN) { request->send(401, "text/plain", "Locked"); return; }
        SunSet s; s.on = num("on", 0) != 0; s.lat = num("lat", 999); s.lon = num("lon", 999); s.a = (int16_t)num("a", 0); s.b = (int16_t)num("b", 0);
        if (!sunGood(s) || sunWanted) { request->send(400, "text/plain", "Bad settings"); return; }
        sunWant = s; sunWanted = true;
      }
      uint32_t t = request->hasParam("t") ? strtoul(request->getParam("t")->value().c_str(), nullptr, 10) : 0;
      if (t >= BTL_SUN_FIRST_S) timeWanted = t;
      request->send(200, "application/json", "{}");
    });
    // The light's own page for its patterns. Web requests only leave notes; loop() does the work.
    server.on("/btl/list", HTTP_GET, [](AsyncWebServerRequest* request) { request->send(200, "application/json", listJson); });
    server.on("/btl/rescan", HTTP_POST, [](AsyncWebServerRequest* request) { wantScan = true; request->send(200, "application/json", "{}"); });
    server.on("/btl/delete", HTTP_POST, [](AsyncWebServerRequest* request) {
      if (!correctPIN) { request->send(401, "text/plain", "Locked"); return; }
      String nm = request->hasParam("file") ? request->getParam("file")->value() : String();
      if (!goodName(nm.c_str())) { request->send(400, "text/plain", "Bad name"); return; }
      strlcpy(wantDelete, nm.c_str(), sizeof(wantDelete));
      request->send(200, "application/json", "{}");
    });
    server.on("/btl", HTTP_GET, [](AsyncWebServerRequest* request) { request->send_P(200, "text/html", BTL_PAGE); });
    // the top bar's "BTL Macropad" button: the pad's own page, or BTL's Macropad page if no pad has been seen yet
    server.on("/btl/macropad", HTTP_GET, [](AsyncWebServerRequest* request) {
      if (padAddr[0]) request->redirect(String(F("http://")) + padAddr + '/');
      else request->redirect(F("https://btltech1.github.io/btl-macropad/"));
    });
    server.addHandler(new PadSpotter());   // added before WLED's own pages, so it sees every request first
#endif
  }
  // WLED asks this before it handles a button itself. Only a short press of the first button is taken over, to see
  // whether a second one follows; holding it (random colour, 5 s = the light's own Wi-Fi, 10 s = factory reset)
  // stays WLED's. A double press the owner gave a preset stays WLED's too, and so does everything while there
  // are no patterns.
  bool handleButton(uint8_t b) override {
    if (b != 0) return false;
    Button& k = buttons[0];
    bool push = k.type == BTN_TYPE_PUSH || k.type == BTN_TYPE_PUSH_ACT_HIGH || k.type == BTN_TYPE_TOUCH;
    if (!push || k.macroDoublePress || (!pressWait && !havePatterns())) { pressWait = 0; return false; }
    uint32_t now = millis();
    if (isButtonPressed(0)) { if (k.longPressed) pressWait = 0; return false; }     // held down: WLED times it
    if (k.pressedBefore) {                                                          // just let go
      if (k.longPressed) { pressWait = 0; return false; }
      if (now - k.pressedTime < BTL_BTN_MIN_MS) return false;                       // a bounce: WLED drops it
      k.pressedBefore = false;
      if (pressWait) { pressWait = 0; playNext(); }
      else pressWait = now ? now : 1;
      return true;
    }
    if (pressWait && now - pressWait > BTL_BTN_DOUBLE_MS) { pressWait = 0; shortPressAction(0); }   // it was a single one
    return false;
  }
  void loop() override {
    uint32_t ms = millis();
    if (wantDelete[0]) {
      char path[40]; snprintf(path, sizeof(path), "/%s", wantDelete);
      wantDelete[0] = 0;
      WLED_FS.remove(path);
      wantScan = true;
    }
    if (wantScan) { wantScan = false; lastScanMs = ms; scan(true); }
    else if (ms - lastScanMs > 5000) { lastScanMs = ms; scan(false); }       // files added some other way (WLED's file page)
    // let the memory go a few seconds after the last BTL frame (another effect was picked)
    if ((vm || arena) && ms - lastUsedMs > 5000) freePlayer();
    if (timeWanted) { setTimeFromAPI(timeWanted); timeWanted = 0; sunLookAgain = true; savedS = 0; }
    if (sunWanted) {
      sunUse(sunWant); sunWanted = false;
#ifndef BTL_HOST_TEST
      if (sunCfg.on) {                                      // where there is internet, let WLED keep its clock right
        ntpEnabled = true;
        if (WLED_CONNECTED && !ntpConnected) ntpConnected = ntpUdp.begin(ntpLocalPort);
      }
      configNeedsWrite = true;
#endif
    }
    sunLoop();
#ifndef BTL_HOST_TEST
    uint32_t seen = padSeen;
    if (seen && seen != padTried && ms - padCheckMs > 2000) {
      padTried = seen; padCheckMs = ms;
      IPAddress ip(seen); char a[16]; strlcpy(a, ip.toString().c_str(), sizeof(a));
      if (strcmp(a, padAddr) && isPad(ip)) { strlcpy(padAddr, a, sizeof(padAddr)); configNeedsWrite = true; }
    }
#endif
  }
#ifndef BTL_HOST_TEST
  void addToConfig(JsonObject& root) override {
    JsonObject top = root.createNestedObject(F("BTL Patterns"));
    top[F("Macropad")] = padAddr;   // also shown on Config > Usermods, where it can be changed or cleared
    top[F("Sunset on, sunrise off")] = sunCfg.on;
    if (sunPlace) { top[F("Latitude")] = sunCfg.lat; top[F("Longitude")] = sunCfg.lon; top[F("Minutes after sunset")] = sunCfg.a; top[F("Minutes after sunrise")] = sunCfg.b; }
  }
  bool readFromConfig(JsonObject& root) override {
    JsonObject top = root[F("BTL Patterns")];
    if (top.isNull()) return false;
    const char* a = top[F("Macropad")] | "";
    IPAddress ip;
    if (!a[0] || ip.fromString(a)) strlcpy(padAddr, a, sizeof(padAddr));
    if (!top[F("Latitude")].isNull()) {
      SunSet s; s.on = top[F("Sunset on, sunrise off")] | false; s.lat = top[F("Latitude")] | 999.0f; s.lon = top[F("Longitude")] | 999.0f;
      s.a = top[F("Minutes after sunset")] | 0; s.b = top[F("Minutes after sunrise")] | 0;
      if (sunGood(s) && (!sunPlace || s.on != sunCfg.on || s.lat != sunCfg.lat || s.lon != sunCfg.lon || s.a != sunCfg.a || s.b != sunCfg.b)) sunUse(s);
    }
    return true;
  }
#endif
  void addToJsonInfo(JsonObject& root) override {
    JsonObject user = root["u"];
    if (user.isNull()) user = root.createNestedObject("u");
    int n = 0; for (int i = 0; i < BTL_SLOTS; i++) if (slots[i].used) n++;
    JsonArray a = user.createNestedArray(F("BTL patterns"));
    a.add(n);
    a.add(F(" on this light (add-on " BTL_ADDON_VERSION ")"));
    if (curOk && vm) {
      JsonArray b = user.createNestedArray(F("BTL playing"));
      b.add(frameUs / 1000.0f);
      b.add(F(" ms a frame"));
      JsonArray c = user.createNestedArray(F("BTL memory"));
      c.add((int)(vm->heapUsed() * 4 / 1024));
      c.add(F(" KB used"));
    }
    if (sunCfg.on && sunPlace) {
      JsonArray d = user.createNestedArray(F("BTL sun timer"));
      if (!clockNow()) d.add(F("waiting for the time: open /btl once"));
      else { d.add(sunNow.dark ? F("night, lights on") : F("day, lights off")); if (!clockSure) d.add(F(" (clock unsure since the power cut: open /btl once)")); }
    }
    if (lastErr[0]) { JsonArray e = user.createNestedArray(F("BTL problem")); e.add(lastErr); }
  }
  uint16_t getId() override { return USERMOD_ID_UNSPECIFIED; }
};

static BtlPatternsUsermod btl_patterns;
REGISTER_USERMOD(btl_patterns);
