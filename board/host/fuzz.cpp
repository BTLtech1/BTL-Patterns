// Fuzz test for the board player: thousands of damaged copies of real board code must be refused or
// run safely, never crash. Built with -fsanitize=address,undefined by tests/btlfx.test.mjs.
// fuzz <code.btlb> ...
#include "../btlvm.h"
#include <cstdio>
#include <vector>
#include <random>
int main(int argc, char** argv) {
  int trials = 3000;   // per file
  int loaded = 0, ran = 0, total = 0;
  static uint32_t arena[32 * 1024];
  std::mt19937 rng(12345);
  for (int f = 1; f < argc; f++) {
    FILE* fp = fopen(argv[f], "rb"); std::vector<uint8_t> orig(200000); orig.resize(fread(orig.data(), 1, orig.size(), fp)); fclose(fp);
    for (int trial = 0; trial < trials; trial++) {
      std::vector<uint8_t> b = orig;
      int muts = 1 + rng() % 8;
      for (int m = 0; m < muts; m++) {
        int kind = rng() % 4; size_t at = rng() % b.size();
        if (kind == 0) b[at] = rng();
        else if (kind == 1) b[at] ^= 1 << (rng() % 8);
        else if (kind == 2 && b.size() > 20) b.resize(b.size() - rng() % 10);
        else b[at] = (uint8_t)(rng() % 80);   // a likely opcode
      }
      btl::Vm* vm = new btl::Vm(); vm->begin(arena, 32 * 1024); vm->stepLimit = 20000;
      total++;
      if (vm->load(b.data(), b.size()) && vm->setLayout(btl::STRIP, 60, nullptr, nullptr, 1, 60)) {
        loaded++;
        if (vm->start(7)) { for (int i = 0; i < 5 && vm->frame(1/30.f, i/30.f); i++) {} ran++; }
      }
      delete vm;
    }
  }
  printf("%d corrupted files: %d passed the load check, %d started; no crash\n", total, loaded, ran);
}
