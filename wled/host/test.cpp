// Runs the BTL add-on against the stand-in WLED.
//   test <empty folder that plays the light's storage> <folder with .btlp files to add>
#define BTL_HOST_TEST 1
#include "../btl_patterns/btl_patterns.cpp"
#include <filesystem>
#include <fstream>
#include <iostream>
namespace fs = std::filesystem;

static int fails = 0;
#define CHECK(c, what) do { if (!(c)) { fails++; printf("FAIL: %s\n", what); } } while (0)
static int lit(const Segment& s) { int n = 0; for (uint32_t c : s.px) if (c & 0xFFFFFF) n++; return n; }
static void tick(int ms) { strip.now += ms; shim::nowMs += ms; theUsermod->loop(); }
static void run(int mode, int seg, int frames) {
  strip.cur = seg;
  for (int i = 0; i < frames; i++) { strip.modes[mode](); strip.segs[seg].call++; tick(24); }
}
static std::string info() { DynamicJsonDocument d(2048); JsonObject o = d.to<JsonObject>(); theUsermod->addToJsonInfo(o); std::string s; serializeJson(d, s); return s; }
static int shown() { int n = 0; for (const char* nm : strip.names) if (strncmp(nm, "RSVD", 4) != 0) n++; return n; }
static int find(const char* name) { for (size_t i = 0; i < strip.names.size(); i++) if (std::string(strip.names[i]).rfind(std::string("BTL ") + name + "@", 0) == 0) return (int)i; return -1; }
static void defaults(Segment& s, const char* line) {     // what WLED does when an effect is picked: the sliders go to the effect's own starting places
  const char* d = strrchr(line, ';'); if (!d) return;
  auto get = [&](const char* k, int def) { const char* p = strstr(d, k); return p ? atoi(p + strlen(k)) : def; };
  s.speed = get("sx=", 128); s.intensity = get("ix=", 128); s.custom1 = get("c1=", 128); s.custom2 = get("c2=", 128); s.custom3 = get("c3=", 16);
  s.check1 = get("o1=", 0); s.check2 = get("o2=", 0); s.check3 = get("o3=", 0);
}
static void add(const std::string& from, const std::string& name) { fs::copy_file(from + "/" + name, shim::fsRoot + "/" + name, fs::copy_options::overwrite_existing); }

int main(int argc, char** argv) {
  if (argc < 3) { printf("test <storage folder> <folder with .btlp files>\n"); return 2; }
  shim::fsRoot = argv[1]; std::string src = argv[2];
  theUsermod->setup();
  CHECK((int)strip.modes.size() == BTL_SLOTS, "the slots are added once, at the start");
  CHECK(shown() == 0, "with no files, every slot is hidden");

  // ---- files arrive while the light runs (WLED's file page): they show up without a restart
  for (const char* n : {"aurora.btlp", "candle.btlp", "breathe.btlp", "btl-tetris.btlp", "btl-hourglass.btlp"}) add(src, n);
  { FILE* f = fopen((shim::fsRoot + "/zz-broken.btlp").c_str(), "wb");      // says it's a board pattern but holds rubbish
    fwrite("BTLP\001\021\000{\"name\":\"Broken\"}xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx", 1, 7 + 17 + 32, f); fclose(f);
    f = fopen((shim::fsRoot + "/notes.btlp").c_str(), "wb"); fwrite("hello there, not a pattern", 1, 26, f); fclose(f);   // not a pattern at all
    f = fopen((shim::fsRoot + "/Bad Name.btlp").c_str(), "wb"); fwrite("x", 1, 1, f); fclose(f); }
  tick(6000);
  printf("%d effects showing\n", shown());
  CHECK(shown() == 6, "five patterns and the broken one show; other files don't");
  for (const char* nm : strip.names) if (strncmp(nm, "RSVD", 4) != 0) printf("  %s\n", nm);
  CHECK(find("Aurora") >= 0 && find("Tetris") >= 0 && find("Hourglass") >= 0 && find("Slow Breath") >= 0, "named from the file's header, BTL said once");
  CHECK(std::string(listJson).find("\"name\":\"Aurora\",\"file\":\"aurora.btlp\"") != std::string::npos, "the page's list has them");
  { std::string line = strip.names[find("Hourglass")];
    CHECK(line.find("@!,Time between drips,How much sand,Gravity,Colours,Change colour when i,Random drip types,;;;12;sx=128,") != std::string::npos, "the pattern's settings label WLED's sliders and switches");
    CHECK(line.find("o1=1,o2=1") != std::string::npos && line.find("c3=2,") != std::string::npos, "and start at the pattern's defaults");
    CHECK(std::string(strip.names[find("Candle")]).find("@!,Flame colour,Wind,Brightness,") != std::string::npos, "long labels are cut at the bracket"); }
  int bad = find("Broken");
  CHECK(bad >= 0, "the broken file's effect is there");

  for (const char* name : {"Aurora", "Candle", "Slow Breath", "Tetris", "Hourglass"}) {
    int m = find(name);
    Segment& s = strip.segs[0]; s = Segment(); s.len = 100; s.w = 100; s.h = 1; defaults(s, strip.names[m]);
    int most = 0; for (int k = 0; k < 20; k++) { run(m, 0, 10); int l = lit(s); if (l > most) most = l; }
    printf("  %-12s strip: up to %3d of 100 lit   %s\n", name, most, info().c_str());
    CHECK(most > 0, "something lit on the strip");
    CHECK(s.px.size() == 100, "wrote 100 LEDs");
    s = Segment(); s.len = 100; s.w = 10; s.h = 10; defaults(s, strip.names[m]);                 // a 10 x 10 matrix
    most = 0; for (int k = 0; k < 20; k++) { run(m, 0, 10); int l = lit(s); if (l > most) most = l; }
    CHECK(most > 0, "something lit on the matrix");
    CHECK(s.px.size() == 100, "wrote the matrix's 100 LEDs");
    Segment& t = strip.segs[1]; t = Segment(); t.len = 30; t.w = 30;                              // a second segment at the same time stays dark
    run(find(strcmp(name, "Candle") ? "Candle" : "Aurora"), 1, 3);
    CHECK(lit(t) == 0, "second segment stays dark");
    tick(1000);
  }

  // ---- sliders are the pattern's settings
  { int m = find("Slow Breath"); Segment& s = strip.segs[0];
    tick(6000); s = Segment(); defaults(s, strip.names[m]); run(m, 0, 40);
    CHECK(ctlCount == 3 && ctl[1].lastPos == ctl[1].defPos, "untouched sliders sit at the defaults");
    uint32_t a = s.px[50];
    s.custom1 = 0; run(m, 0, 2); uint32_t red = s.px[50];                                          // Colour (hue) all the way down: red
    printf("  Slow Breath: default colour %06x, hue slider at 0 %06x\n", a & 0xFFFFFF, red & 0xFFFFFF);
    CHECK(R(red) > 0 && G(red) < R(red) / 2 && B(red) < R(red) / 2 && a != red, "moving a slider changes the pattern's setting");
    s.speed = 0; run(m, 0, 2); auto still = s.px; run(m, 0, 20); CHECK(still == s.px, "Speed 0 holds the picture still"); }
  { int m = find("Hourglass"); Segment& s = strip.segs[0];
    tick(6000); s = Segment(); defaults(s, strip.names[m]); run(m, 0, 5); int full = lit(s);
    s.custom1 = 0; run(m, 0, 5); int less = lit(s);                                                // How much sand: least
    printf("  Hourglass: %d lit at the default, %d with the sand slider at 0\n", full, less);
    CHECK(less < full / 2, "the sand slider changes how much sand"); }

  // ---- failures are safe
  { Segment& s = strip.segs[0]; s = Segment(); tick(6000); run(bad, 0, 5);
    CHECK(lit(s) == 1 && s.px[0] == RGBW32(40, 0, 0, 0), "a file that can't run shows one dim red LED");
    CHECK(info().find("BTL problem") != std::string::npos, "and the reason is on the Info page");
    printf("  broken: %s\n", info().c_str()); }
  { Segment& s = strip.segs[0]; s = Segment(); tick(6000); shim::biggestFree = 30000;
    run(find("Candle"), 0, 3); CHECK(lit(s) == 1, "not enough memory shows the red LED"); shim::biggestFree = 120000; }

  // ---- removing, replacing, filling up
  { int aur = find("Aurora"), can = find("Candle");
    wantScan = false; strlcpy(wantDelete, "aurora.btlp", sizeof(wantDelete)); uint32_t g = scanGen; tick(30);   // what the page's Remove leaves for loop()
    CHECK(scanGen != g && find("Aurora") < 0 && !fs::exists(shim::fsRoot + "/aurora.btlp"), "Remove deletes the file and hides the effect");
    CHECK(find("Candle") == can, "the others keep their places");
    Segment& s = strip.segs[0]; s = Segment(); run(aur, 0, 3); CHECK(lit(s) == 0, "an emptied slot stays dark");
    add(src, "fireflies.btlp"); wantScan = true; tick(30);
    CHECK(find("Fireflies") == aur, "a new file takes the free slot");
    std::string map; { std::ifstream in(shim::fsRoot + "/btl.json"); std::getline(in, map); }
    printf("  map: %s\n", map.c_str());
    CHECK(map.find("\"fireflies.btlp\"") != std::string::npos && map.find("aurora") == std::string::npos, "the slot map is kept on the light");
    // replace Candle's file with Ocean Waves under the same name: the slot follows the file
    tick(6000); s = Segment(); run(can, 0, 5); CHECK(curSlot >= 0, "Candle is playing");
    fs::copy_file(src + "/ocean-waves.btlp", shim::fsRoot + "/candle.btlp", fs::copy_options::overwrite_existing);
    fs::last_write_time(shim::fsRoot + "/candle.btlp", fs::file_time_type::clock::now() + std::chrono::seconds(5));
    tick(6000);
    CHECK(find("Ocean Waves") == can, "a replaced file is read again");
    for (const char* n : {"rainbow-comet.btlp", "beat-pulse.btlp", "amber-ember.btlp", "aurora.btlp"}) add(src, n);
    wantScan = true; tick(30);
    printf("  full: %d showing, %d not listed   %s\n", shown(), extraFiles, listJson);
    CHECK(shown() == BTL_SLOTS && extraFiles == 2, "eight are listed; the rest are counted as not listed"); }

  tick(6000);
  CHECK(info().find("BTL playing") == std::string::npos, "player let go after 5 quiet seconds");
  printf(fails ? "%d FAILED\n" : "all good\n", fails);
  return fails ? 1 : 0;
}
