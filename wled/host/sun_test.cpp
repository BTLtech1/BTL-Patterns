// The sun timer: the sums against published times, then whole years on a pretend light with power cuts.
#define BTL_HOST_TEST 1
#include "../btl_patterns/btl_patterns.cpp"
#include <chrono>

static int fails = 0;
#define CHECK(c, ...) do { if (!(c)) { fails++; printf("FAIL: "); printf(__VA_ARGS__); printf("\n"); } } while (0)
static int64_t utc(int y, int m, int d, int hh = 0, int mm = 0) {      // days from the civil calendar
  y -= m <= 2; int era = y / 400, yoe = y - era * 400, doy = (153 * (m + (m > 2 ? -3 : 9)) + 2) / 5 + d - 1, doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
  return ((int64_t)era * 146097 + doe - 719468) * 86400 + hh * 3600 + mm * 60;
}
static uint32_t realNow;                                   // the true time; the light only knows what it is told
static void pass(uint32_t s) { realNow += s; shim::nowMs += s * 1000; sunLoop(); }
static void powerOn(uint8_t b, uint32_t outFor) { realNow += outFor; shim::nowMs = 0; toki = Toki(); bri = b; briLast = 128; sunStart(); for (int i = 0; i < 8; i++) pass(1); }
static bool dark() { return sun::look(realNow, sunCfg.lat, sunCfg.lon, sunCfg.a, sunCfg.b).dark; }

int main() {
  // published sunrise and sunset times (UTC), to two minutes
  struct { const char* what; double lat, lon; int64_t day; int rise, set; } known[] = {
    {"Greenwich, June 21 2024", 51.48, 0.0, utc(2024, 6, 21), 3 * 60 + 43, 20 * 60 + 21},
    {"Greenwich, December 21 2024", 51.48, 0.0, utc(2024, 12, 21), 8 * 60 + 4, 15 * 60 + 53},
  };
  for (auto& k : known) {
    int32_t n = (int32_t)(k.day / 86400); double at, h;
    sun::event(n, k.lat, k.lon, -1, at, h); double rise = (at - h - k.day) / 60;
    sun::event(n, k.lat, k.lon, 1, at, h);  double set = (at + h - k.day) / 60;
    CHECK(fabs(rise - k.rise) <= 2 && fabs(set - k.set) <= 2, "%s: %.1f %.1f, should be %d %d", k.what, rise, set, k.rise, k.set);
  }
  // `next` is exactly where it flips, everywhere and with the minutes shifted
  for (double lat : {-75.0, -34.0, 0.0, 26.0, 40.0, 60.0, 71.0}) for (double lon : {-179.9, -105.0, 0.0, 151.0, 179.9}) for (int a : {0, -30, 45}) {
    int64_t t = utc(2027, 1, 1), end = utc(2028, 1, 1); int flips = 0; bool ok = true; int64_t was = t;
    while (t < end) {
      sun::Now r = sun::look(t, lat, lon, a, -a);
      if (!r.next) { t += 43200; continue; }
      ok = ok && r.next > t && sun::look(r.next - 1, lat, lon, a, -a).dark == r.dark;
      if (fabs(lat) < 60) ok = ok && sun::look(r.next, lat, lon, a, -a).dark != r.dark && r.next - was < 18 * 3600;
      was = t = r.next; flips++;
    }
    CHECK(ok, "lat %.0f lon %.0f shift %d: flips in the right places", lat, lon, a);
    if (fabs(lat) < 60) CHECK(flips >= 729 && flips <= 732, "lat %.0f lon %.0f: %d changes in a year, should be two a day", lat, lon, flips);
  }
  CHECK(sun::look(utc(2027, 12, 21, 12), 75, 0, 30, 30).dark, "no sun at all: on all day");
  CHECK(!sun::look(utc(2027, 6, 21, 0), 75, 0, -30, 30).dark, "sun all night: off");

  // a year on a light that was told its place and the time once, and never again
  realNow = (uint32_t)utc(2027, 1, 1, 18); shim::nowMs = 0; shim::clockFlash = 0; bri = 128; sunStart(); for (int i = 0; i < 10; i++) pass(1);
  CHECK(bri == 128 && clockNow() == 0, "nothing happens before it is set up");
  setTimeFromAPI(realNow); SunSet s; s.on = true; s.lat = 40.0f; s.lon = -105.0f; sunUse(s);
  int bad = 0, changes = 0; uint8_t last = bri; pass(1); last = bri;
  CHECK((bri > 0) == dark(), "it goes to the right state when it is switched on");
  for (int i = 0; i < 366 * 1440; i++) { pass(60); if (bri != last) { changes++; last = bri; } if ((bri > 0) != dark()) bad++; }
  printf("a year with no internet: %d minutes wrong, %d switches, clock stored %d times\n", bad, changes, shim::clockWrites);
  CHECK(bad <= 740 && changes >= 731 && changes <= 733, "a whole year with no internet");        // (a minute either side of each switch)
  CHECK(clockNow() / 60 == realNow / 60, "the clock is still right after millis() started over seven times");

  // switched by hand: it stays that way until the next sunset or sunrise
  while (!dark()) pass(60); pass(60); pass(60); CHECK(bri > 0, "on after sunset");
  toggleOnOff(); for (int i = 0; i < 120; i++) pass(60); CHECK(bri == 0 && dark(), "turned off by hand at night, it stays off");
  while (dark()) pass(60); pass(60); toggleOnOff(); for (int i = 0; i < 120; i++) pass(60); CHECK(bri > 0 && !dark(), "turned on by hand in the day, it stays on");
  while (!dark()) pass(60); pass(60); while (dark()) pass(60); pass(60); pass(60); CHECK(bri == 0, "and the next sunrise turns it off");

  // a short power cut, both by day and by night (the light comes back on by itself, as WLED does)
  pass(3600); powerOn(128, 120); CHECK(!dark() && bri == 0 && !clockSure, "back in the day: goes off again");
  while (!dark()) pass(60); pass(7200); powerOn(0, 120); CHECK(dark() && bri > 0, "back at night: comes on, although sunset has passed");
  // five hours without power: behind by that much, until a phone opens the page
  uint32_t was = realNow; powerOn(128, 5 * 3600); uint32_t behind = realNow - clockNow();
  printf("after five hours without power the clock is %d minutes behind\n", (int)(behind / 60));
  CHECK(behind >= 5 * 3600 - 5 && behind <= 5 * 3600 + 660 && realNow > was, "the clock carries on from where it stopped");
  setTimeFromAPI(realNow); sunLookAgain = true; pass(1); pass(1); CHECK(clockSure && (bri > 0) == dark(), "opening the page puts it right at once");
  // a clock that was wrong and is put back
  setTimeFromAPI(realNow + 40 * 86400 + 43200); sunLookAgain = true; pass(1); setTimeFromAPI(realNow); sunLookAgain = true; pass(1); pass(1); CHECK((bri > 0) == dark(), "a wrong clock put right");
  // off means off
  s.on = false; sunUse(s); uint8_t now = bri; for (int i = 0; i < 2880; i++) pass(60); CHECK(bri == now, "switched off, it leaves the light alone");
  char j[240]; int n = sunJson(j, sizeof(j)); printf("%s\n", j); CHECK(n > 0 && n < (int)sizeof(j), "the page's answer fits");
  auto t0 = std::chrono::steady_clock::now(); for (int i = 0; i < 1000; i++) sunNow = sun::look(realNow + i * 86400, 40, -105, 0, 0);
  printf("one look: %.1f us here\n", std::chrono::duration<double, std::micro>(std::chrono::steady_clock::now() - t0).count() / 1000);
  printf(fails ? "%d FAILED\n" : "all good\n", fails);
  return fails ? 1 : 0;
}
