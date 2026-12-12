// BTL Patterns for WLED: plays .btlp pattern files (from the BTL Patterns library) as WLED effects.
//
// Put .btlp files on the light (WLED's own file upload: http://<light>/edit, or POST /upload) and restart it:
// each file shows up in the effect list as "BTL <name>" (up to BTL_MAX_PATTERNS of them). The Speed slider is the pattern's clock
// (middle = normal speed). One BTL pattern runs at a time; a second segment asking for one stays dark.
//
// Licence: EUPL 1.2, like WLED. btlvm.h is the player, shared with the BTL Macropad.
#include "wled.h"
#include "btlvm.h"
#include <new>

#ifndef BTL_MAX_PATTERNS
#define BTL_MAX_PATTERNS 8          // effects added to the list (files beyond this are ignored)
#endif
#define BTL_MAX_FILE   24576        // biggest .btlp read
#define BTL_KEEP_FREE  40960        // memory left for WLED itself when the player's memory is taken
#define BTL_ARENA_MAX  49152
#define BTL_ARENA_MIN  16384

namespace {

struct Slot { char file[36]; char label[48]; };   // label is the effect's name line, kept for WLED
Slot     slots[BTL_MAX_PATTERNS];
int      slotCount = 0;

btl::Vm*  vm = nullptr;
uint32_t* arena = nullptr;
uint32_t  arenaBytes = 0;
int       curSlot = -1, curSeg = -1, curLen = 0, curW = 0, curH = 0;
bool      curOk = false;
uint32_t  lastMs = 0;               // strip.now of the frame before
uint32_t  lastUsedMs = 0;           // millis() of the last frame drawn (who owns the player)
float     clockT = 0;
uint32_t  frameUs = 0;              // how long the last frame took
char      lastErr[80] = "";

void freePlayer() {
  if (vm) { delete vm; vm = nullptr; }
  if (arena) { free(arena); arena = nullptr; }
  arenaBytes = 0; curSlot = -1; curSeg = -1; curOk = false;
}
void setErr(const char* e) { strlcpy(lastErr, e ? e : "The pattern stopped", sizeof(lastErr)); }

// Where the board code starts in a .btlp file (0 = not one); fills meta.
size_t readMeta(const uint8_t* buf, size_t len, JsonDocument& meta) {
  if (len < 16 || memcmp(buf, "BTLP", 4) != 0 || buf[4] != 1) return 0;
  size_t n = buf[5] | (buf[6] << 8);
  if (7 + n >= len || deserializeJson(meta, (const char*)buf + 7, n)) return 0;
  return 7 + n;
}

bool loadSlot(int slot, int seg, int len, bool is2D, int w, int h) {
  freePlayer();
  lastErr[0] = 0;
  File f = WLED_FS.open(slots[slot].file, "r");
  if (!f) { setErr("The pattern file is gone"); return false; }
  size_t n = f.size();
  if (n < 16 || n > BTL_MAX_FILE) { f.close(); setErr("The pattern file is damaged"); return false; }
  uint8_t* buf = (uint8_t*)malloc(n);
  if (!buf) { f.close(); setErr("Not enough memory"); return false; }
  f.read(buf, n); f.close();

  bool ok = false;
  {
    DynamicJsonDocument meta(2048);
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
      }
    }
  }
  free(buf);
  if (!ok) { if (vm) { delete vm; vm = nullptr; } if (arena) { free(arena); arena = nullptr; } arenaBytes = 0; }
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

  bool mine = curSlot == slot && curSeg == seg;
  if (!mine && curSeg >= 0 && curSeg != seg && ms - lastUsedMs < 500) { SEGMENT.fill(BLACK); return; }   // the player is busy on another segment
  if (!mine || SEGENV.call == 0 || curLen != len || curW != w || curH != h) loadSlot(slot, seg, len, twoD, w, h);
  lastUsedMs = ms;
  if (!curOk) {                      // couldn't run: one dim red LED, the reason is on the Info page
    SEGMENT.fill(BLACK);
    if (len > 0) SEGMENT.setPixelColor(0, RGBW32(40, 0, 0, 0));
    return;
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
void (*const BTL_FNS[])() = { mode_btl_0, mode_btl_1, mode_btl_2, mode_btl_3, mode_btl_4, mode_btl_5, mode_btl_6, mode_btl_7,
                              mode_btl_8, mode_btl_9, mode_btl_10, mode_btl_11, mode_btl_12, mode_btl_13, mode_btl_14, mode_btl_15 };

}  // namespace

class BtlPatternsUsermod : public Usermod {
 public:
  void setup() override {
    // Every .btlp file on the light becomes an effect. (New files show after a restart.)
    File root = WLED_FS.open("/", "r");
    if (!root) return;
    int max = BTL_MAX_PATTERNS < 16 ? BTL_MAX_PATTERNS : 16;
    for (File f = root.openNextFile(); f && slotCount < max; f = root.openNextFile()) {
      const char* full = f.name();
      if (!full || f.isDirectory()) continue;
      const char* nm = strrchr(full, '/'); nm = nm ? nm + 1 : full;
      size_t nl = strlen(nm);
      if (nl < 6 || nl > 34 || strcmp(nm + nl - 5, ".btlp") != 0) continue;
      uint8_t head[7];
      if (f.read(head, 7) != 7 || memcmp(head, "BTLP", 4) != 0 || head[4] != 1) continue;   // not a board pattern file
      char title[29];
      snprintf(title, sizeof(title), "%.*s", (int)(nl - 5), nm);                            // the file's name, unless it carries one
      size_t n = head[5] | (head[6] << 8);
      if (n > 0 && n < 2048) {
        char* js = (char*)malloc(n);
        if (js && f.read((uint8_t*)js, n) == (int)n) {
          DynamicJsonDocument meta(2048);
          if (!deserializeJson(meta, (const char*)js, n)) { const char* t = meta["name"] | ""; if (t[0]) strlcpy(title, t, sizeof(title)); }
        }
        free(js);
      }
      for (char* c = title; *c; c++) if (*c == '@' || *c == ',' || *c == ';') *c = ' ';      // these mean things in WLED's effect line
      Slot& s = slots[slotCount];
      snprintf(s.file, sizeof(s.file), "/%s", nm);
      const char* shown = strncmp(title, "BTL ", 4) == 0 ? title + 4 : title;               // "BTL Tetris" is listed once, not "BTL BTL Tetris"
      snprintf(s.label, sizeof(s.label), "BTL %s@!;;;12", shown);                           // Speed slider; fine on strips and matrices
      strip.addEffect(255, BTL_FNS[slotCount], s.label);
      slotCount++;
    }
  }
  void loop() override {
    // let the memory go a few seconds after the last BTL frame (another effect was picked)
    if ((vm || arena) && millis() - lastUsedMs > 5000) freePlayer();
  }
  void addToJsonInfo(JsonObject& root) override {
    JsonObject user = root["u"];
    if (user.isNull()) user = root.createNestedObject("u");
    JsonArray a = user.createNestedArray(F("BTL patterns"));
    a.add(slotCount);
    a.add(F(" on this light"));
    if (curOk && vm) {
      JsonArray b = user.createNestedArray(F("BTL playing"));
      b.add(frameUs / 1000.0f);
      b.add(F(" ms a frame"));
      JsonArray c = user.createNestedArray(F("BTL memory"));
      c.add((int)(vm->heapUsed() * 4 / 1024));
      c.add(F(" KB used"));
    }
    if (lastErr[0]) { JsonArray e = user.createNestedArray(F("BTL problem")); e.add(lastErr); }
  }
  uint16_t getId() override { return USERMOD_ID_UNSPECIFIED; }
};

static BtlPatternsUsermod btl_patterns;
REGISTER_USERMOD(btl_patterns);
