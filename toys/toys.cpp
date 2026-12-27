// BTL Macropad light toys, built for the browser: the pad's own toy code (toy_logic.h, copied from
// btl-macropad by tools/build-toys.sh), so every toy on the website behaves exactly like on a real strip.
// The page calls these: init(mode, leds, seed), turn(clicks), turn2(clicks), click2(), key(k), step(dt) -> frame().
#include "toy_logic.h"

extern "C" void* memset(void* d, int c, size_t n) { unsigned char* p = (unsigned char*)d; while (n--) *p++ = (unsigned char)c; return d; }
extern "C" void* memcpy(void* d, const void* s, size_t n) { unsigned char* p = (unsigned char*)d; const unsigned char* q = (const unsigned char*)s; while (n--) *p++ = *q++; return d; }

// Set up when the page loads, never again. If a field in toy::Toy has no starting value, the toy needs code to
// set it up, and the wasm linker then reruns that before every call: the toy forgets everything each frame
// (seen: every toy stuck on Ball). This line makes that a build error instead: give the field a value (= {}).
[[clang::require_constant_initialization]] static toy::Toy game;
static uint8_t px[1200 * 3];

#define EXPORT(name) extern "C" __attribute__((export_name(#name)))
EXPORT(init) void init(int mode, int leds, unsigned seed) {
  game.setSeed(seed);
  game.begin(leds < 1 ? 1 : leds > 1200 ? 1200 : leds);
  game.setMode(toy::usable((toy::Mode)mode));
  memset(px, 0, sizeof(px));
}
EXPORT(turn) void turn(int clicks) { game.input(clicks); }
EXPORT(turn2) void turn2(int clicks) { game.input2(clicks); }
EXPORT(click2) int click2() { if (!game.hasAlt()) return 0; game.alt2 = !game.alt2; return game.alt2 ? 2 : 1; }
// Self-play: Pong, Pinball, Breakout and Egg catch play themselves until a dial is turned. 1 if this toy can.
EXPORT(self_play) int self_play(int on) { game.selfPlay = on != 0; return game.selfPlay && game.canSelfPlay() ? 1 : 0; }
EXPORT(step) void step(float dt) { game.step(dt); toy::render(game, px, dt); }
EXPORT(frame) uint8_t* frame() { return px; }
EXPORT(leds) int leds() { return game.len; }
EXPORT(moving) int moving() { return game.moving() ? 1 : 0; }
EXPORT(mode_count) int mode_count() { return (int)toy::Mode::Count; }
EXPORT(offered) int offered(int m) { return toy::offered((toy::Mode)m) ? 1 : 0; }
EXPORT(has_alt) int has_alt() { return game.hasAlt() ? 1 : 0; }
// The pad's keys (k = 0 is Key 1), for the games played on them
EXPORT(key) void key(int k) { game.key(k); }
EXPORT(wants_keys) int wants_keys() { return game.wantsKeys() ? 1 : 0; }
// The music toys normally hear the BTL Music app; on the website they get a demo beat from the page.
EXPORT(music_levels) void music_levels(float volume, float bass, float swell, int hue) { game.musicLevels(volume, bass, swell, (uint8_t)hue); }
EXPORT(music_hit) void music_hit(float kick, float clap, float hat, float note, float change) { game.musicHit(kick, clap, hat, note, change); }
EXPORT(music_bands) void music_bands(float a, float b, float c, float d, float e, float f) { const float six[6] = {a, b, c, d, e, f}; game.musicBands(six); }
EXPORT(music_tempo) void music_tempo(int on, int bpm) { game.musicTempo(on != 0, (uint8_t)bpm); }
EXPORT(music_beat) void music_beat(int pos) { game.musicBeat((uint8_t)pos); }
