// Lights on at sunset, off at sunrise: the sums, with nothing from WLED in them (wled/host/sun_test.cpp checks them).
// Everything is in world time (seconds since 1970, UTC), so time zones and daylight saving never come into it.
// The sun's place is worked out from the date (the usual NOAA formulas), so it is right for any year, offline.
#pragma once
#include <math.h>
#include <stdint.h>

namespace sun {
static const double RAD = 0.017453292519943295;

// For day n (days since 1970, by the sun at this longitude): when the sun is highest, and how long before and
// after that it rises and sets. half = 0 when it never comes up, 43200 when it never goes down.
inline void event(int32_t n, double lat, double lon, int side, double& at, double& half) {
  half = 21600; at = n * 86400.0 + 43200 - lon * 240;
  double noon = at;
  for (int k = 0; k < 4; k++) {                            // the sun moves a little during the day: close in on it
    double T = ((noon + side * half) / 86400.0 - 10957.5) / 36525;
    double L = fmod(280.46646 + T * 36000.76983, 360), M = (357.52911 + T * 35999.05029) * RAD, e = 0.016708634 - T * 0.000042037;
    double C = sin(M) * (1.914602 - T * 0.004817) + sin(2 * M) * 0.019993 + sin(3 * M) * 0.000289;
    double om = (125.04 - 1934.136 * T) * RAD, lam = (L + C - 0.00569 - 0.00478 * sin(om)) * RAD, ep = (23.4392911 - 0.0130042 * T + 0.00256 * cos(om)) * RAD;
    double dec = asin(sin(ep) * sin(lam)), y = tan(ep / 2); y *= y; L *= RAD;
    double eq = 240 / RAD * (y * sin(2 * L) - 2 * e * sin(M) + 4 * e * y * sin(M) * cos(2 * L) - y * y / 2 * sin(4 * L) - 1.25 * e * e * sin(2 * M));   // seconds
    double c = cos(90.833 * RAD) / (cos(lat * RAD) * cos(dec)) - tan(lat * RAD) * tan(dec);
    noon = at - eq;
    half = c >= 1 ? 0 : c <= -1 ? 43200 : acos(c) / RAD * 240;
  }
  at = noon;
}

// The night that starts on day n: from sunset (plus `on` minutes) to the next sunrise (plus `off` minutes).
// false when there is none (the sun stays up).
inline bool night(int32_t n, double lat, double lon, int on, int off, int64_t& from, int64_t& to) {
  double a, ha, b, hb;
  event(n, lat, lon, 1, a, ha); event(n + 1, lat, lon, -1, b, hb);
  if (ha >= 43200 || hb >= 43200) return false;
  from = (int64_t)(a + ha) + (ha > 0 ? on * 60 : 0);       // (no sun at all: dark from noon to noon, nothing to shift)
  to   = (int64_t)(b - hb) + (hb > 0 ? off * 60 : 0);
  return to > from;
}

struct Now { bool dark = false; int64_t next = 0; };        // next = when it changes (0 = not in the next few days)
inline Now look(int64_t t, double lat, double lon, int on, int off) {
  Now r; int32_t day = (int32_t)floor((t + lon * 240) / 86400.0);
  for (int32_t n = day - 2; n <= day + 3; n++) {
    int64_t from, to;
    if (!night(n, lat, lon, on, off, from, to)) continue;
    if (r.dark) { if (from <= r.next) { if (to > r.next) r.next = to; continue; } break; }   // nights that run together
    if (t >= from && t < to) { r.dark = true; r.next = to; }
    else if (t < from) { r.next = from; break; }
  }
  return r;
}
}  // namespace sun
