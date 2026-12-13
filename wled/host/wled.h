// A stand-in for WLED, just enough to run the BTL add-on on a computer (tests only; never built into a light).
#pragma once
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <string>
#include <vector>
#include <memory>
#include <dirent.h>
#include <sys/stat.h>
#include <cmath>
#include <ctime>
#include "ArduinoJson-v6.h"

typedef uint8_t byte;
#define PROGMEM
#define F(s) (s)
#define BLACK 0u
#define RGBW32(r, g, b, w) (uint32_t((byte(w) << 24) | (byte(r) << 16) | (byte(g) << 8) | (byte(b))))
// WLED's own short macros: the player must live with these
#define R(c) (byte((c) >> 16))
#define G(c) (byte((c) >> 8))
#define B(c) (byte(c))
#define W(c) (byte((c) >> 24))

namespace shim {
  inline uint32_t nowMs = 1000;                 // the test moves the clock
  inline uint32_t biggestFree = 120000;
  inline std::string fsRoot = ".";
  inline size_t strlcpy_(char* d, const char* s, size_t n) { size_t l = strlen(s); if (n) { size_t c = l < n - 1 ? l : n - 1; memcpy(d, s, c); d[c] = 0; } return l; }
}
#define strlcpy shim::strlcpy_
inline uint32_t millis() { return shim::nowMs; }
inline uint32_t micros() { return shim::nowMs * 1000; }
inline uint32_t esp_random() { return 12345; }
struct EspClass { uint32_t getMaxAllocHeap() { return shim::biggestFree; } };
inline EspClass ESP;

class File {
 public:
  File() {}
  File(const std::string& path, const std::string& name, bool forWrite = false) : _name(name) {
    if (forWrite) { FILE* f = fopen(path.c_str(), "wb"); if (f) _f = std::shared_ptr<FILE>(f, fclose); return; }
    struct stat st;
    if (stat(path.c_str(), &st) != 0) return;
    _mtime = st.st_mtime;
    if (S_ISDIR(st.st_mode)) { DIR* d = opendir(path.c_str()); if (d) _dir = std::shared_ptr<DIR>(d, closedir); _path = path; _isDir = true; }
    else { FILE* f = fopen(path.c_str(), "rb"); if (f) _f = std::shared_ptr<FILE>(f, fclose); _size = st.st_size; }
  }
  explicit operator bool() const { return _f || _dir; }   // closes by itself when the last copy goes, like the real one
  size_t size() const { return _size; }
  int read(uint8_t* b, size_t n) { return _f ? (int)fread(b, 1, n, _f.get()) : -1; }
  int read() { int c = _f ? fgetc(_f.get()) : EOF; return c == EOF ? -1 : c; }                  // (ArduinoJson reads and writes through these)
  size_t readBytes(char* b, size_t n) { return _f ? fread(b, 1, n, _f.get()) : 0; }
  size_t write(uint8_t c) { return _f ? fwrite(&c, 1, 1, _f.get()) : 0; }
  size_t write(const uint8_t* b, size_t n) { return _f ? fwrite(b, 1, n, _f.get()) : 0; }
  time_t getLastWrite() const { return _mtime; }
  void close() { _f.reset(); _dir.reset(); }
  const char* name() const { return _name.c_str(); }
  bool isDirectory() const { return _isDir; }
  File openNextFile() {
    if (!_dir) return File();
    while (dirent* e = readdir(_dir.get())) { if (e->d_name[0] == '.') continue; return File(_path + "/" + e->d_name, std::string("/") + e->d_name); }
    return File();
  }
 private:
  std::shared_ptr<FILE> _f; std::shared_ptr<DIR> _dir; size_t _size = 0; time_t _mtime = 0; bool _isDir = false; std::string _name, _path;
};
struct FsClass {
  File open(const char* p, const char* mode = "r") { return File(shim::fsRoot + (strcmp(p, "/") ? p : ""), p, mode[0] == 'w'); }
  bool remove(const char* p) { return ::remove((shim::fsRoot + p).c_str()) == 0; }
};
inline FsClass WLED_FS;

struct Segment {
  int len = 100, w = 100, h = 1; uint8_t speed = 128; uint32_t call = 0;
  uint8_t intensity = 128, custom1 = 128, custom2 = 128, custom3 = 16; bool check1 = false, check2 = false, check3 = false;
  std::vector<uint32_t> px;
  bool is2D() const { return w > 1 && h > 1; }
  void fill(uint32_t c) { px.assign(is2D() ? w * h : len, c); }
  void setPixelColor(int i, uint32_t c) { if ((size_t)i >= px.size()) px.resize(i + 1); px[i] = c; }
  void setPixelColorXY(int x, int y, uint32_t c) { setPixelColor(y * w + x, c); }
};
typedef void (*mode_ptr)();
struct Strip {
  uint32_t now = 1000; int cur = 0;
  std::vector<Segment> segs = std::vector<Segment>(2);
  std::vector<mode_ptr> modes; std::vector<const char*> names;
  uint8_t addEffect(uint8_t, mode_ptr fn, const char* name) { modes.push_back(fn); names.push_back(name); return (uint8_t)(200 + modes.size() - 1); }   // (WLED gives numbers after its own effects)
  uint8_t getCurrSegmentId() const { return cur; }
};
inline Strip strip;
#define SEGMENT strip.segs[strip.cur]
#define SEGENV  strip.segs[strip.cur]
#define SEGLEN  (strip.segs[strip.cur].len)
#define SEG_W   (strip.segs[strip.cur].w)
#define SEG_H   (strip.segs[strip.cur].h)

struct um_data_t { size_t u_size; int* u_type; void** u_data; };
#define USERMOD_ID_UNSPECIFIED 1
#define USERMOD_ID_AUDIOREACTIVE 32
struct UsermodManager { static bool getUMData(um_data_t**, uint8_t) { return false; } };
class Usermod {
 public:
  virtual ~Usermod() {}
  virtual void setup() {}
  virtual void loop() {}
  virtual void addToJsonInfo(JsonObject&) {}
  virtual uint16_t getId() { return 0; }
};
inline Usermod* theUsermod = nullptr;
#define REGISTER_USERMOD(x) static const int reg_##x = (theUsermod = &x, 0)
