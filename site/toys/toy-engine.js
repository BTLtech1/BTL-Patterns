/* BTL Patterns: the BTL Macropad's light toys in the browser.
 * toys.wasm is the pad's own toy code (toy_logic.h) built for WebAssembly, so a toy here moves exactly
 * like on a real strip. Each toy gets its own small instance (the toy code keeps one game at a time).
 * It's BTL's own code from the btl-macropad repo, not a submitted pattern, so it isn't sandboxed;
 * it can only do arithmetic: its only imports are sin, cos, exp, pow and min/max. */
(function (root) {
  "use strict";
  let modPromise = null;
  const env = { sinf: Math.sin, cosf: Math.cos, expf: Math.exp, powf: Math.pow, exp2f: (x) => Math.pow(2, x), fminf: Math.min, fmaxf: Math.max };

  function module() {
    if (!modPromise) modPromise = fetch("toys/toys.wasm", { cache: "no-cache" }).then(r => { if (!r.ok) throw new Error("toys.wasm " + r.status); return r.arrayBuffer(); })
      .then(b => WebAssembly.compile(b));
    return modPromise;
  }

  // A demo beat for the two music toys (on the pad they hear the BTL Music app)
  function musicDemo(T, t, dt, mode) {
    const bpm = 112, beat = 60 / bpm, ph = (t % beat) / beat, prev = ((t - dt) % beat) / beat;
    const hit = ph < prev;                                     // a new beat started this frame
    const bar = Math.floor(t / beat) % 4, chordEvery = 8;
    T.music_levels(0.55 + 0.25 * Math.sin(t * 0.7), Math.exp(-ph * 5), 0.5 + 0.3 * Math.sin(t * 0.21), (Math.floor(t / (beat * chordEvery)) * 40) % 256);
    if (mode === 20) {
      const b = (k) => Math.max(0, Math.min(1, 0.35 + 0.3 * Math.sin(t * (1.3 + k * 0.7) + k) + (k < 2 ? 0.4 * Math.exp(-ph * 6) : 0)));
      T.music_bands(b(0), b(1), b(2), b(3), b(4), b(5));
    }
    if (hit) {
      T.music_tempo(1, bpm);
      T.music_beat(bar);
      T.music_hit(bar % 2 === 0 ? 1 : 0, bar % 2 ? 0.8 : 0, 0.5, Math.random() < 0.3 ? 0.6 : 0, Math.floor(t / beat) % chordEvery === 0 ? 1 : 0);
    } else if (Math.abs(ph - 0.5) < dt / beat) T.music_hit(0, 0, 0.6, 0, 0);   // off-beat hi-hat
  }

  // Real sound for the two music toys: what the page hears (microphone or computer audio), turned into the
  // same messages the BTL Music app sends the pad. a = {level, bass, mid, high, beat, bands[6]}, all 0 to 1.
  function musicLive(toy, a, t) {
    const T = toy.T, m = toy.m || (toy.m = { swell: 0, hi: 0, mid: 0, last: 0, gap: 0.5, pos: 0, hue: 0 });
    m.swell += (a.level - m.swell) * 0.02;                     // the slow rise and fall of the song
    m.hue = (m.hue + a.mid * 0.6 + 0.05) % 256;                // the colour drifts on, faster when there's more going on
    T.music_levels(a.level, a.bass, m.swell, m.hue | 0);
    if (toy.mode === 20 && a.bands) T.music_bands(a.bands[0], a.bands[1], a.bands[2], a.bands[3], a.bands[4], a.bands[5]);
    const hat = a.high > m.hi * 1.4 && a.high > 0.15, clap = a.mid > m.mid * 1.35 && a.mid > 0.2;
    m.hi += (a.high - m.hi) * 0.1; m.mid += (a.mid - m.mid) * 0.1;
    if (a.beat) {
      if (m.last && t - m.last < 1.5) m.gap += ((t - m.last) - m.gap) * 0.3;   // the time between beats, smoothed
      m.last = t; m.pos = (m.pos + 1) % 4;
      T.music_tempo(1, Math.max(60, Math.min(180, Math.round(60 / m.gap))));
      T.music_beat(m.pos);
      T.music_hit(1, clap ? 0.8 : 0, hat ? 0.5 : 0, 0, 0);
    } else if (hat || clap) T.music_hit(0, clap ? 0.8 : 0, hat ? 0.5 : 0, 0, 0);
  }

  class Toy {
    constructor(inst, mode, leds) {
      this.T = inst.exports; this.mode = mode; this.t = 0;
      this.T.init(mode, leds, (Math.random() * 0xffffffff) >>> 0 || 7);
      this.N = this.T.leds();
    }
    turn(n) { if (n) this.T.turn(n | 0); }
    turn2(n) { if (n) this.T.turn2(n | 0); }
    click2() { return this.T.click2(); }
    // The pad's keys (k = 0 is Key 1), for the games played on them; an older toys.wasm has no keys
    key(k) { if (this.T.key) this.T.key(k | 0); }
    wantsKeys() { return !!(this.T.wants_keys && this.T.wants_keys()); }
    // Lets the games that can (Pong, Pinball, Breakout, Egg catch) play themselves until a dial is turned. True if this one can.
    selfPlay(on) { return !!(this.T.self_play && this.T.self_play(on ? 1 : 0)); }
    hasAlt() { return !!this.T.has_alt(); }
    // One frame: returns a fresh copy of the RGB bytes (N * 3)
    step(dt) {
      if (this.mode === 19 || this.mode === 20) {
        // this.sound (set by the page) gives what the page hears right now, or nothing for the made-up beat
        const a = this.sound ? this.sound(this.t) : null;
        if (a) musicLive(this, a, this.t); else musicDemo(this.T, this.t, dt, this.mode);
      }
      this.T.step(dt); this.t += dt;
      return new Uint8Array(this.T.memory.buffer, this.T.frame(), this.N * 3).slice();
    }
  }

  async function create(mode, leds) {
    const inst = await WebAssembly.instantiate(await module(), { env });
    return new Toy(inst, mode, leds);
  }
  let listPromise = null;
  function list() {
    if (!listPromise) listPromise = fetch("toys/toys.json", { cache: "no-cache" }).then(r => { if (!r.ok) throw new Error("toys.json " + r.status); return r.json(); }).then(j => j.toys);
    return listPromise;
  }
  root.BTLToys = { create, list };
})(window);
