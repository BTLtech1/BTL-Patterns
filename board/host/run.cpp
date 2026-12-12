// Host runner for the board player, used by tools/board-check.mjs.
// run <code.btlb> <job.bin> <out.bin>
// job.bin: u32 N, u32 kind, u32 rows, u32 cols, f32 xs[N], f32 ys[N], u32 frames, f32 dt, u32 seed,
//          u32 nParams, then per param: u8 nameLen, name, f32 value
// out.bin: frames * N * 3 f32, then u32 maxSteps, u32 heapUsedWords, u32 ok, error text
#include <cstdio>
#include <cstdlib>
#include <vector>
#include <string>
#include <chrono>
#include "../btlvm.h"

static std::vector<uint8_t> slurp(const char* p) { FILE* f = fopen(p, "rb"); if (!f) { perror(p); exit(2); } std::vector<uint8_t> b; uint8_t buf[4096]; size_t n; while ((n = fread(buf, 1, sizeof buf, f)) > 0) b.insert(b.end(), buf, buf + n); fclose(f); return b; }
template <class T> static T rd(const uint8_t*& p) { T v; memcpy(&v, p, sizeof v); p += sizeof v; return v; }

int main(int argc, char** argv) {
  if (argc < 4) { fprintf(stderr, "run code.btlb job.bin out.bin\n"); return 2; }
  auto code = slurp(argv[1]), job = slurp(argv[2]);
  const uint8_t* p = job.data();
  uint32_t N = rd<uint32_t>(p), kind = rd<uint32_t>(p), rows = rd<uint32_t>(p), cols = rd<uint32_t>(p);
  std::vector<float> xs(N), ys(N);
  for (auto& x : xs) x = rd<float>(p);
  for (auto& y : ys) y = rd<float>(p);
  uint32_t frames = rd<uint32_t>(p); float dt = rd<float>(p); uint32_t seed = rd<uint32_t>(p), np = rd<uint32_t>(p);
  static uint32_t arena[48 * 1024];
  btl::Vm vm; vm.begin(arena, sizeof arena / 4);
  bool ok = vm.load(code.data(), code.size()) && vm.setLayout((btl::Kind)kind, N, xs.data(), ys.data(), rows, cols);
  for (uint32_t i = 0; i < np; i++) { uint8_t n = *p++; std::string name((const char*)p, n); p += n; float v = rd<float>(p); vm.setParam(name.c_str(), v); }
  if (ok) ok = vm.start(seed);
  FILE* out = fopen(argv[3], "wb");
  std::vector<float> blank(N * 3, 0);
  auto t0 = std::chrono::steady_clock::now();
  for (uint32_t f = 0; f < frames; f++) {
    if (ok) ok = vm.frame(dt, f * dt);
    fwrite(ok ? vm.leds : blank.data(), 4, N * 3, out);
  }
  double us = std::chrono::duration<double, std::micro>(std::chrono::steady_clock::now() - t0).count() / (frames ? frames : 1);
  uint32_t tail[3] = {vm.maxSteps, vm.heapUsed(), ok ? 1u : 0u};
  fwrite(tail, 4, 3, out);
  const char* e = vm.error ? vm.error : "";
  fwrite(e, 1, strlen(e), out);
  fclose(out);
  fprintf(stderr, "%.1f us/frame on this computer\n", us);
  return 0;
}
