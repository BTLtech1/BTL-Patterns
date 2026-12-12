// Runs the BTL add-on against the stand-in WLED: files found, effects named, frames lit, matrix, errors, memory let go.
//   test <folder with .btlp files>
#include "../btl_patterns/btl_patterns.cpp"
#include <cassert>
#include <iostream>

static int fails = 0;
#define CHECK(c, what) do { if (!(c)) { fails++; printf("FAIL: %s\n", what); } } while (0)
static int lit(const Segment& s) { int n = 0; for (uint32_t c : s.px) if (c & 0xFFFFFF) n++; return n; }
static void run(int mode, int seg, int frames) {
  strip.cur = seg;
  for (int i = 0; i < frames; i++) { strip.modes[mode](); strip.segs[seg].call++; strip.now += 24; shim::nowMs += 24; theUsermod->loop(); }
}
static std::string info() { DynamicJsonDocument d(2048); JsonObject o = d.to<JsonObject>(); theUsermod->addToJsonInfo(o); std::string s; serializeJson(d, s); return s; }

int main(int argc, char** argv) {
  shim::fsRoot = argc > 1 ? argv[1] : ".";
  { // a file that says it's a board pattern but holds rubbish, and one that isn't a pattern at all
    FILE* f = fopen((shim::fsRoot + "/zz-broken.btlp").c_str(), "wb");
    fwrite("BTLP\001\021\000{\"name\":\"Broken\"}xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx", 1, 7 + 17 + 32, f); fclose(f);
    f = fopen((shim::fsRoot + "/notes.btlp").c_str(), "wb"); fwrite("hello there, not a pattern", 1, 26, f); fclose(f); }
  theUsermod->setup();
  int n = (int)strip.modes.size();
  printf("%d effects\n", n);
  CHECK(n >= 5 && n <= BTL_MAX_PATTERNS, "between 5 and the most allowed effects were added");
  int bad = -1;
  for (int m = 0; m < n; m++) {
    std::string name = strip.names[m];
    CHECK(name.rfind("BTL ", 0) == 0 && name.rfind("BTL BTL", 0) != 0 && name.find("@!;;;12") != std::string::npos, "effect line looks right");
    if (name.find("Broken") != std::string::npos) { bad = m; continue; }
    // a 100-LED strip
    Segment& s = strip.segs[0]; s = Segment(); s.len = 100; s.w = 100; s.h = 1;
    int most = 0; for (int k = 0; k < 20; k++) { run(m, 0, 10); int l = lit(s); if (l > most) most = l; }
    printf("  %-34s strip: up to %3d of 100 lit   %s\n", name.c_str(), most, info().c_str());
    CHECK(most > 0, "something lit on the strip");
    CHECK(s.px.size() == 100, "wrote 100 LEDs");
    // a 10 x 10 matrix
    s = Segment(); s.len = 100; s.w = 10; s.h = 10;
    most = 0; for (int k = 0; k < 20; k++) { run(m, 0, 10); int l = lit(s); if (l > most) most = l; }
    CHECK(most > 0, "something lit on the matrix");
    CHECK(s.px.size() == 100, "wrote the matrix's 100 LEDs");
    // a second segment asking at the same time stays dark and doesn't take the player
    Segment& t = strip.segs[1]; t = Segment(); t.len = 30; t.w = 30;
    run((m + 1) % n == bad ? m : (m + 1) % n, 1, 3);
    CHECK(lit(t) == 0, "second segment stays dark");
    shim::nowMs += 1000; strip.now += 1000;
  }
  CHECK(bad >= 0, "the broken file's effect is there");
  if (bad >= 0) {
    Segment& s = strip.segs[0]; s = Segment();
    shim::nowMs += 6000; theUsermod->loop();
    run(bad, 0, 5);
    CHECK(lit(s) == 1 && s.px[0] == RGBW32(40, 0, 0, 0), "a file that can't run shows one dim red LED");
    CHECK(info().find("BTL problem") != std::string::npos, "and the reason is on the Info page");
    printf("  broken: %s\n", info().c_str());
  }
  // too little memory: no crash, red LED
  { Segment& s = strip.segs[0]; s = Segment(); shim::nowMs += 6000; theUsermod->loop(); shim::biggestFree = 30000;
    run(bad == 0 ? 1 : 0, 0, 3); CHECK(lit(s) == 1, "not enough memory shows the red LED"); shim::biggestFree = 120000; }
  // Speed at 0 freezes the picture
  { Segment& s = strip.segs[0]; s = Segment(); shim::nowMs += 6000; theUsermod->loop(); int m = bad == 0 ? 1 : 0;
    run(m, 0, 30); s.speed = 0; run(m, 0, 2); auto a = s.px; run(m, 0, 20); CHECK(a == s.px, "Speed 0 holds the picture still"); }
  // memory is let go after another effect takes over
  shim::nowMs += 6000; theUsermod->loop();
  CHECK(info().find("BTL playing") == std::string::npos, "player let go after 5 quiet seconds");
  printf(fails ? "%d FAILED\n" : "all good\n", fails);
  return fails ? 1 : 0;
}
