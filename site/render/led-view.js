/* BTL Patterns: draws a strip of LEDs on a canvas so it looks like real lights.
 * Layout comes from BTLFX.makeLayout (strip, ring, shelves, matrix). Diffuser:
 *   bare     - you see each LED, with a soft glow around it
 *   frosted  - LEDs behind a milky cover: the dots all but disappear into wide, soft spots
 *   channel  - aluminium channel with a diffuser: one continuous glowing line, neighbours blending */
(function (root) {
  "use strict";
  // LED PWM values look much brighter to the eye than the same numbers on a screen. A gentle curve
  // lifts dim LEDs, applied to brightness only (all three channels by the same factor) so the
  // colour itself stays what the pattern asked for: a deep amber stays amber, not yellow.
  const LUT = new Float32Array(256);
  for (let i = 1; i < 256; i++) LUT[i] = Math.pow(i / 255, 1 / 1.8) * 255 / i;
  const css = (R, G, B, f) => { const m = R > G ? (R > B ? R : B) : (G > B ? G : B), k = LUT[m] * (f || 1);
    return "rgb(" + (R * k | 0) + "," + (G * k | 0) + "," + (B * k | 0) + ")"; };

  class LedView {
    constructor(canvas, opts) {
      opts = opts || {};
      this.c = canvas; this.ctx = canvas.getContext("2d");
      this.g = document.createElement("canvas"); this.gctx = this.g.getContext("2d");
      this.diffuser = opts.diffuser || "bare";
      this.pad = opts.pad == null ? 0.06 : opts.pad;
      this.layout = null; this.bytes = null;
      this.dpr = 1; this.w = 0; this.h = 0;
    }
    setLayout(layout) { this.layout = layout; this.measure(); }
    setDiffuser(d) { this.diffuser = d; this.measure(); if (this.bytes) this.draw(this.bytes); }
    measure() {
      const r = this.c.getBoundingClientRect();
      const dpr = Math.min(2, root.devicePixelRatio || 1);
      const w = Math.max(1, Math.round(r.width * dpr)), h = Math.max(1, Math.round(r.height * dpr));
      if (w !== this.w || h !== this.h || dpr !== this.dpr) {
        this.w = this.c.width = w; this.h = this.c.height = h; this.dpr = dpr;
      }
      const L = this.layout;
      if (!L) return;
      // fit the layout's aspect inside the canvas with a margin
      const pad = Math.round(Math.min(w, h) * this.pad) + 6 * dpr;
      let bw = w - pad * 2, bh = h - pad * 2;
      if (bw / bh > L.aspect) bw = bh * L.aspect; else bh = bw / L.aspect;
      if (L.kind === "strip") { bw = w - pad * 2; bh = 0; }
      this.box = { x: (w - bw) / 2, y: (h - bh) / 2, w: bw, h: bh };
      const N = L.N;
      let pitch;
      if (L.kind === "strip") pitch = bw / Math.max(1, N - 1);
      else if (L.kind === "ring") pitch = Math.PI * bw / N;
      else pitch = Math.min(bw / Math.max(1, L.cols - 1), L.rows > 1 ? bh / (L.rows - 1) : bw);
      this.pitch = pitch;
      this.px = new Float32Array(N); this.py = new Float32Array(N);
      for (let i = 0; i < N; i++) { this.px[i] = this.box.x + L.x[i] * bw; this.py[i] = this.box.y + L.y[i] * bh; }
      // glow buffer: a small copy of the scene that gets stretched back up = cheap blur on every browser.
      // Its scale follows the LED spacing so each LED is about one soft pixel there (no blocky glow).
      const k = this.diffuser === "channel" ? 0.9 : this.diffuser === "frosted" ? 2.2 : 1;
      // (on a dense strip the LEDs run together anyway, so its haze is kept as wide as a 60-LED strip's)
      const gs = Math.max(L.kind === "matrix" ? 4 : 9, Math.min(28, Math.round(pitch * k / 1.3)));
      this.gs = gs;
      this.g.width = Math.max(2, Math.ceil(w / gs)); this.g.height = Math.max(2, Math.ceil(h / gs));
      // bloom buffer: the glow buffer squeezed 3x more
      this.b = this.b || document.createElement("canvas");
      this.b.width = Math.max(2, Math.ceil(this.g.width / 3)); this.b.height = Math.max(2, Math.ceil(this.g.height / 3));
      // channel line buffer: the line is drawn small and stretched back up, so neighbouring LEDs blend
      this.ls = Math.max(2, Math.min(6, Math.round(pitch / 2)));
      this.l = this.l || document.createElement("canvas");
      this.l.width = Math.max(2, Math.ceil(w / this.ls)); this.l.height = Math.max(2, Math.ceil(h / this.ls));
    }
    draw(bytes) {
      this.bytes = bytes;
      const L = this.layout;
      if (!L || !bytes) return;
      const r = this.c.getBoundingClientRect();
      if (Math.round(r.width * this.dpr) !== this.w || Math.round(r.height * this.dpr) !== this.h) this.measure();
      const ctx = this.ctx, w = this.w, h = this.h, N = Math.min(L.N, bytes.length / 3 | 0);
      const d = this.diffuser, pitch = this.pitch, dpr = this.dpr;
      const gs = this.gs;
      // background
      ctx.globalCompositeOperation = "source-over";
      ctx.globalAlpha = 1;
      ctx.fillStyle = "#0b0c0e"; ctx.fillRect(0, 0, w, h);
      // the strip itself (PCB / channel), drawn faintly
      const rad = Math.max(1.6 * dpr, Math.min(pitch * (d === "bare" ? 0.38 : 0.48), 8 * dpr));
      ctx.strokeStyle = d === "channel" ? "#2a2d31" : "#17191c";
      ctx.lineWidth = Math.max(2 * dpr, rad * (d === "channel" ? 3.2 : 2.4));
      ctx.lineCap = "round"; ctx.lineJoin = "round";
      ctx.beginPath();
      if (L.kind === "ring") { ctx.arc(this.box.x + this.box.w / 2, this.box.y + this.box.h / 2, this.box.w / 2, 0, Math.PI * 2); }
      else if (L.kind === "matrix") { /* no strip line for a matrix */ }
      else for (let i = 0; i < N; i++) {
        const nx = this.px[i], ny = this.py[i];
        if (i === 0 || (L.kind === "shelves" && Math.abs(ny - this.py[i - 1]) > 1)) ctx.moveTo(nx, ny); else ctx.lineTo(nx, ny);
      }
      ctx.stroke();
      // glow layer
      const g = this.gctx, gw = this.g.width, gh = this.g.height;
      g.globalCompositeOperation = "source-over";
      g.clearRect(0, 0, gw, gh);
      g.globalCompositeOperation = "lighter";
      const gsz = Math.max(1, Math.min(3, (d === "channel" ? pitch * 1.1 : pitch) / gs));
      // On a dense strip the dots overlap here and their light adds up. Left alone, the strongest channel
      // hits its ceiling first and the colour drifts (bright orange turned yellow). Each LED gives only its
      // share, so a full strip adds up to its own colour.
      const share = Math.min(1, (pitch / gs) / (gsz + 0.5));
      for (let i = 0; i < N; i++) {
        const R = bytes[i * 3], G = bytes[i * 3 + 1], B = bytes[i * 3 + 2];
        if ((R | G | B) === 0) continue;
        g.fillStyle = css(R, G, B, share);
        g.beginPath(); g.arc(this.px[i] / gs, this.py[i] / gs, gsz / 2 + 0.25, 0, Math.PI * 2); g.fill();   // round, so no blocky glow
      }
      ctx.globalCompositeOperation = "lighter";
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      // LedView.glow (0..1, the Glow choice on the page) turns the glow, bloom and wall wash down or off
      const glowA = (d === "channel" ? 1 : d === "frosted" ? 1 : 0.9) * LedView.glow;
      ctx.globalAlpha = glowA;
      ctx.drawImage(this.g, 0, 0, gw, gh, 0, 0, gw * gs, gh * gs);
      if (d === "frosted") { ctx.globalAlpha = 0.25 * LedView.glow; ctx.drawImage(this.g, 0, 0, gw, gh, 0, 0, gw * gs, gh * gs); }   // the cover spreads the light: brighter, wider spots
      // a second, wider pass for bloom (same alignment, just softer)
      const bc = this.b.getContext("2d"), bw = this.b.width, bh = this.b.height;
      bc.globalCompositeOperation = "copy"; bc.imageSmoothingEnabled = true;
      bc.drawImage(this.g, 0, 0, gw, gh, 0, 0, bw, bh);
      ctx.globalAlpha = glowA * 0.7;
      ctx.drawImage(this.b, 0, 0, bw, bh, 0, 0, bw * (gw * gs / bw), bh * (gh * gs / bh));
      // light spilling onto the wall behind a strip or shelf: the glow stretched tall and faint
      if (L.kind === "strip") {
        // squeeze the glow into a very small canvas first so the wash is soft in every direction
        const w2 = this.w2 || (this.w2 = document.createElement("canvas")), x2 = w2.getContext("2d");
        const ww = Math.max(2, Math.ceil(gw / 5)), wh = 3;
        if (w2.width !== ww || w2.height !== wh) { w2.width = ww; w2.height = wh; }
        x2.globalCompositeOperation = "copy"; x2.imageSmoothingEnabled = true;
        x2.drawImage(this.g, 0, 0, gw, gh, 0, 0, ww, wh);
        const hh = Math.min(h * 1.6, pitch * 60 + 40 * dpr), cy = this.box.y;
        ctx.globalAlpha = glowA * 0.45;
        ctx.drawImage(w2, 0, 0, ww, wh, -w * 0.02, cy - hh / 2, w * 1.04, hh);
      }
      // the LEDs themselves
      if (d === "channel" && L.kind !== "matrix") this.drawChannel(bytes, N, rad);
      else {
        ctx.globalAlpha = d === "bare" ? 1 : d === "frosted" ? 0.14 : 0.35;
        // a bare LED is painted over the haze in its own colour, not added to it: adding pushed bright
        // colours towards yellow and white, and so did neighbouring dots that touch on a dense strip
        if (d === "bare") ctx.globalCompositeOperation = "source-over";
        const r0 = d === "frosted" ? rad * 1.5 : d === "channel" ? rad * 1.1 : rad;
        for (let i = 0; i < N; i++) {
          const R = bytes[i * 3], G = bytes[i * 3 + 1], B = bytes[i * 3 + 2];
          if ((R | G | B) === 0) continue;
          // A dim LED may only brighten what is under it. Painted solid it was darker than the strip and the haze: a
          // black circle, while a fully dark LED shows none, so faint backgrounds flicked between circles and grey.
          if (d === "bare") {
            const m = Math.max(R, G, B), over = Math.min(1, (LUT[m] * m - 40) / 100);
            if (over < 1) {
              ctx.globalAlpha = 1; ctx.globalCompositeOperation = "lighten"; ctx.fillStyle = css(R, G, B);
              ctx.beginPath(); ctx.arc(this.px[i], this.py[i], r0, 0, Math.PI * 2); ctx.fill();
              ctx.globalCompositeOperation = "source-over";
              if (over <= 0) continue;
            }
            ctx.globalAlpha = over;
          }
          ctx.fillStyle = css(R, G, B);
          ctx.beginPath(); ctx.arc(this.px[i], this.py[i], r0, 0, Math.PI * 2); ctx.fill();
        }
      }
      ctx.globalCompositeOperation = "lighter";
      // a white-hot centre on bright bare LEDs, like the real chip
      if (d === "bare" && rad > 2 * dpr) {
        ctx.fillStyle = "#fff";
        for (let i = 0; i < N; i++) {
          const m = Math.max(bytes[i * 3], bytes[i * 3 + 1], bytes[i * 3 + 2]);
          if (m < 170) continue;
          ctx.globalAlpha = (m - 170) / 340;
          ctx.beginPath(); ctx.arc(this.px[i], this.py[i], rad * 0.45, 0, Math.PI * 2); ctx.fill();
        }
      }
      ctx.globalAlpha = 1; ctx.globalCompositeOperation = "source-over";
    }
    // Diffuser channel: one continuous line along the strip's shape (round ends), each LED colouring its
    // own stretch from halfway to the previous LED to halfway to the next. Drawn on a small canvas and
    // stretched back up, so neighbours blend into each other the way a real diffuser does. No dots.
    drawChannel(bytes, N, rad) {
      const L = this.layout, ls = this.ls, lc = this.l.getContext("2d"), lw = this.l.width, lh = this.l.height;
      lc.globalCompositeOperation = "source-over"; lc.clearRect(0, 0, lw, lh);
      lc.globalCompositeOperation = "lighter";
      lc.lineWidth = Math.max(1, rad * 2.4 / ls); lc.lineCap = "round"; lc.lineJoin = "round";
      const ring = L.kind === "ring";
      const near = (a, b) => b >= 0 && b < N && !(L.kind === "shelves" && Math.abs(this.py[a] - this.py[b]) > 1);
      for (let i = 0; i < N; i++) {
        const R = bytes[i * 3], G = bytes[i * 3 + 1], B = bytes[i * 3 + 2];
        if ((R | G | B) === 0) continue;
        const p = ring ? (i + N - 1) % N : i - 1, n = ring ? (i + 1) % N : i + 1;
        const x = this.px[i] / ls, y = this.py[i] / ls;
        lc.strokeStyle = css(R, G, B);
        lc.beginPath();
        if (near(i, p)) lc.moveTo((this.px[p] / ls + x) / 2, (this.py[p] / ls + y) / 2); else lc.moveTo(x, y);
        lc.lineTo(x, y);
        if (near(i, n)) lc.lineTo((this.px[n] / ls + x) / 2, (this.py[n] / ls + y) / 2);
        lc.stroke();
      }
      const ctx = this.ctx;
      ctx.globalCompositeOperation = "lighter"; ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = "high";
      ctx.globalAlpha = 0.85;
      ctx.drawImage(this.l, 0, 0, lw, lh, 0, 0, lw * ls, lh * ls);
    }
  }
  LedView.glow = 1;
  root.LedView = LedView;
})(window);
