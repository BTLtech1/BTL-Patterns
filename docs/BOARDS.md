# Patterns that play on boards

**Status: first proof (December 2026).** Nothing here is final. This page collects the rules a pattern
has to follow to run on a board (the BTL Macropad, and later a WLED light with the BTL add-on), and
the gotchas found while building it, so pattern authors know them up front.

A pattern that follows these rules is still ordinary JavaScript: it runs on the website exactly as
before. The website turns it into a small file for boards ("board code"), and a small player on the
board runs that file.

## Why there are rules at all

Boards are tiny computers (an ESP32 has about 300 KB of memory and no room for a JavaScript engine).
The player understands a cut-down JavaScript. Everything below either keeps it small and fast, or
avoids something that behaves differently on a board.

## The rules

### Allowed
- Numbers, `let`, `const`, `var`, `if`/`else`, `for`, `while`, `for (const x of list)`, `break`,
  `continue`, `return`, `? :`, `&&`, `||`, and the usual maths and comparison operators, including
  `+=`, `++`, `%`, `&`, `|`, `^`, `<<`, `>>`.
- Functions declared at the top level: `function step(dt) { ... }`, or
  `const ledOf = (end, k) => ...` written at the top level.
- Lists: `[]`, `[1, 2, 3]`, `new Array(n)`, `new Float32Array(n)`, `new Int32Array(n)`, `list[i]`,
  `list.length`, `push`, `pop`, `fill`, `indexOf`, `includes`, and `splice` (see the gotcha below).
- Records: `{ x: 0, speed: 1 }`, read and set as `p.x`. A record can gain fields later (`p.glow = 1`).
- `null`, `true`, `false`.
- Text only for names you compare, like `layout.kind === "matrix"`. Text is never shown or joined.
- `Math.abs floor ceil round min max pow sqrt exp log sin cos tan atan2 sign PI`, and all the
  helpers patterns already have (`rgb`, `hsv`, `set`, `setHSV`, `add`, `addHSV`, `get`, `fade`,
  `clear`, `clamp`, `mix`, `smoothstep`, `wave`, `tri`, `noise`, `random`, `randomInt`, `palette`,
  `setPalette`, `addPalette`).

### Not allowed (the checker names the line)
- **Functions inside functions, and arrow functions passed to list helpers** (`list.some(x => ...)`,
  `map`, `forEach`, `reduce`, `every`, `filter`). These are closures: the board player has no room for
  them. Use a plain `for` loop instead.
- **Text you build or show** (`"a" + b`, template strings), `switch`, `try`/`catch`, classes, `new`
  on anything but the lists above, `typeof`, spreading (`...list`), and unpacking
  (`const [a, b] = list`).
- **`==` and `!=`**: use `===` and `!==` (they're the same on boards, but not in JavaScript).

## Gotchas (things that behave differently on a board)

1. **Numbers are 32-bit decimals on boards** (about 7 significant digits; JavaScript has about 16).
   Most patterns never notice. Where it shows: a clock that keeps growing. After a day, `t` is about
   86 400 and only has 2–3 digits left after the decimal point, so `Math.sin(t * 40)` starts to step.
   Use `wave(t * speed)` and the other looping helpers, or keep your own time that wraps
   (`phase = (phase + dt * speed) % 1`).
2. **Make lists and records once, in `setup()` (or when a setting changes), then reuse them.** The
   board player can't free memory yet, so a pattern that makes a new record every frame (a new spark
   object each time one is born) runs out after a while and stops. Keep a fixed pool and reuse it, or
   move records between lists (that's free).
3. **`splice`:** `list.splice(i, 1)[0]` (take one out) and `list.splice(i, 0, x)` (put one in) cost
   nothing. Any other use of what `splice` returns makes a new list each time (see 2).
4. **Timers that fire at an exact moment can fire a frame early (or late).** Found on Hourglass: it adds
   `dt` (1/30 s) every frame and drips when the total reaches 0.5 s. Fifteen lots of 1/30 come to just
   under 0.5 in JavaScript and just over 0.5 in 32-bit numbers, so the board dripped one frame sooner,
   and from then on the two showed different grains. Change the drip time to 0.47 s and they match for
   the whole test. It only matters when the board and the website should match exactly; the pattern
   looks right either way. If you want them to match, give timers a little slack
   (`if (timer >= interval - 1e-4)`) or count frames instead of adding up seconds.
5. **Simulations drift apart over time.** Patterns that bounce particles off each other (Hourglass,
   Tetris) react to tiny rounding differences, so after a while the board and the website show the same
   kind of motion but not grain for grain. Patterns driven by time alone (Breathe, waves) keep matching.
6. **Settings arrive as numbers.** A tick-box setting is 1 or 0 on a board, not `true` or `false`. Write
   `if (params.stars)`, not `if (params.stars === true)`.
7. **Every frame has a time limit.** A pattern that loops too long in one frame is stopped on the
   board (it can't freeze the light). The checker shows how close a pattern comes.

## How it fits together

- `site/board/btlc.mjs`: the translator (pattern → board code), and the board file format (`.btlp`:
  a few lines of facts about the pattern, then its board code). Runs on the website and in the tools.
- `board/btlvm.h`: the player, in C++. The same file goes into the pad's firmware and the WLED add-on.
- `tools/board-check.mjs`: translates every library pattern, runs the board version next to the real
  one and reports which play on boards and how closely they match.
- On the website, **Save to my pad** on a pattern's page sends it to the BTL Macropad (through the pad's
  own page), and **Board file (.btlp)** downloads it for loading on the pad's page without internet. The
  pad keeps up to 12, plays them by itself, and steps through them with the key action "Next stored
  pattern". **One file for my pad** (under Favourites, or any other list) puts up to 12 board files in one
  file, a "set" (`packSet` in `btlc.mjs`): the pad's page saves them all in one go. `/api/vmbench` on the pad times the stored ones on that chip.

## First results (December 2026)

- All 11 library patterns translate. Tetris needed a rewrite with plain loops and reused lists (same game,
  frame for frame, on the website).
- A 20-minute run on every shape caught Hourglass making a small new list every frame on Shelves and
  Matrix (`for (const r of [0, 2])`, and a `{...}` returned from a helper): on a board it stopped after a
  while. A list written out inside a loop or a function that runs every frame is a new list every time:
  make it once at the top. The tests now run every pattern for three minutes on every shape.
- Board code is small: 200–600 bytes for most patterns, 5.7 KB for Hourglass. 5–10 patterns on a
  board is no problem for space.
- Eight of them make the same picture as the website (within 0.05%) for the whole test on every shape.
  Hourglass differs only because of gotcha 4; with the drip time moved off the exact frame it matches
  too, on strip, ring, shelves and matrix.
- Memory while running: 1–4 KB for simple patterns, about 11 KB for Hourglass on 150 LEDs.
- **Speed on real boards** (300 LEDs, `/api/vmbench` on the pad, pad firmware 1.36.3). Frames a second
  each could do; lights look smooth from about 30. Every last frame was identical to the computer's.

  | Pattern | ESP32 (240 MHz), first player | ESP32, faster player | ESP32-C3 (160 MHz), faster player |
  | --- | --- | --- | --- |
  | Fireflies | 190 | 434 | 285 |
  | Breathe | 90 | 170 | 69 |
  | Hourglass | 78 | 161 | 65 |
  | Aurora | 26 | 48 | 15 |

  The C3 has no hardware for decimals, so maths-heavy patterns (Aurora: three noise values and four
  smoothsteps for every LED) are about 3x slower there; patterns that mostly move things around
  (Fireflies, Hourglass) are closer. Memory while playing: 6-24 KB.

## Notes for firmware developers

- A board file's header also lists the settings for a light's own controls: `"ui": [[id, label, "r", min, max, step], [id, label, "t"], [id, label, "c", options]]` (slider, switch, choice), in the pattern's order. The WLED add-on puts them on WLED's sliders; the pad ignores them. Put the settings people will reach for most first: WLED has room for four sliders and three switches.
- The player is used by the BTL Macropad and by the WLED add-on ([wled/README.md](../wled/README.md)). Keep one-letter function names out of it: WLED defines macros called `R( G( B( W(`, and Arduino defines `BIN`.

- `btlvm.h` is self-contained; copy it as is (the pad keeps a copy in `BTL_Macropad/btlvm.h`).
- Its internal macros are prefixed `BTLVM_`. An earlier version used `BIN`, which Arduino already
  defines (`Serial.print(x, BIN)`); it silently replaced and then removed Arduino's. Keep the prefix.
- The player checks board code once when it's loaded: every instruction complete, every name, constant,
  variable and function real, every jump landing on an instruction in the same function, and the most
  stack each function can need. The main loop then runs without per-step checks. A fuzz test
  (`board/host/fuzz.cpp`, run by the tests with memory checking on) feeds it thousands of damaged files:
  they must be refused or run safely, never crash. Keep it passing.
- The per-frame limit counts loop rounds and function calls (straight-line code can't run long on its
  own), 200 000 by default.
- The translator fuses common pairs of steps into one (load a field, add a constant, compare and jump...).
  Fusing only happens where nothing jumps into the middle of the pair.
- The player needs about 6.5 KB for itself (on 32-bit chips) plus an area you give it for lists and records (the pad's test
  uses 64 KB). It allocates nothing else.
