# BTL Patterns

Light patterns for LED strips that you can preview on a virtual strip, check for safety, and share as a file or a link.

- **Live page:** https://btlstudios.org/patterns/
- **Version:** page 0.9.0, engine 0.4.0, pattern format 1 (shown at the bottom of the page)

## What's in `site/`

| Path | What it is |
| --- | --- |
| `index.html`, `style.css`, `app.js` | The library page: cards, pattern page, editor, share links |
| `log.js` | Troubleshooting log (the **Log** button in the footer) |
| `theme.css`, `site.json` | Colours and font, and the hosting website's home link. The only files a host replaces ([HOSTING.md](../HOSTING.md)) |
| `engine/btlfx-core.js` | Reads pattern files, runs them, measures flashing and power. No page, network or storage code, so the same file runs in the browser and in Node |
| `engine/btlfx-worker.js` | The sandbox one pattern runs in |
| `engine/btlfx-host.js` | Page side of the sandbox: starts workers, stops frozen ones |
| `render/led-view.js` | Draws LEDs on a canvas (strip, ring, shelves, matrix; bare, frosted or channel cover) |
| `library/` | Reviewed patterns, listed in `library/index.json` |

Related: `tools/btlfx-vet.mjs` (the checks, from the command line) and `tests/btlfx.test.mjs`.

## The pattern file (`.btlfx`)

A pattern is one text file of JavaScript. The first comment is a JSON header:

```js
/* btlfx {"btlfx": 1, "id": "my-wave", "name": "My wave", "version": "1.0.0", "author": "me",
  "description": "One or two sentences.", "looks": "What you see, in everyday words.",
  "tags": ["calm"], "leds": 150, "audio": false,
  "params": [
    {"id": "speed", "label": "Speed", "min": 0, "max": 1, "default": 0.3, "step": 0.01},
    {"id": "sparkle", "label": "Sparkle", "type": "toggle", "default": true}
  ]} */

function pixel(i, x, y) {
  hsv(x - now() * params.speed, 1, 1);
}
```

Header fields:

| Field | Required | Notes |
| --- | --- | --- |
| `btlfx` | yes | Always `1` for now |
| `id` | yes | 2 to 48 lowercase letters, digits or dashes. The library file is named `<id>.btlfx` |
| `name` | yes | Up to 48 characters. Names, authors, descriptions and setting labels can't contain slurs or swearing (checked automatically, and by a person for the library) |
| `version` | yes | Like `1.0.0`. Bump it when you change the pattern |
| `author` | no | Up to 40 characters. Leave it out to stay anonymous |
| `description`, `tags` | no | Shown on the card (description up to 400 characters) |
| `looks` | for the library | What you see, in a sentence or two of everyday words (up to 300 characters): what moves, which way, the colours, whether it leaves a trail. People find patterns by describing them, so write it the way someone who has never seen it would ask for it: "A small bright beam races along a dark strip, changing colour and leaving a fading tail." |
| `leds` | no | The LED count it looks best on |
| `audio` | no | `true` if it reacts to music (the page then offers a demo beat or the microphone) |
| `params` | no | Up to 12 settings: sliders (`range`, with `min`, `max`, `default`, `step`, optional `unit`), checkboxes (`toggle`) or drop-down lists (`choice`, with `options` and the number of the `default` option, starting at 0). A choice's value is the option's number |

### Two ways to write one

1. **`function pixel(i, x, y)`** runs for every LED, every frame. Set its colour with `hsv(h, s, v)` or `rgb(r, g, b)`. Add `function frame(dt, t)` if you want to update something once per frame first.
2. **`function render(dt, t)`** runs once per frame and paints whatever it likes with `set(i, r, g, b)`, `setHSV(i, h, s, v)`, `add`, `fade` and `clear`. Use this for things that move (particles, comets). The LEDs keep their colours between frames, so `fade(0.9)` makes trails.

`function setup()` runs once at the start. Everything is 0 to 1: colours, `x` and `y`, slider values (unless the slider says otherwise).

### What a pattern can use

| Name | What it is |
| --- | --- |
| `N` | Number of LEDs |
| `params` | Current slider values, by id |
| `audio` | `{level, bass, mid, high, beat}`, all 0 to 1 (`beat` is 1 on the frame of a beat) |
| `dial`, `dial2` | The two dials, for patterns you play (see Played patterns below) |
| `layout` | `{kind, x[], y[], rows, cols}` for the current shape |
| `now()` | Seconds since the pattern started |
| `rgb`, `hsv` | Colour the current LED (in `pixel`) |
| `set`, `setHSV`, `add`, `addHSV`, `get(i, channel)` | Colour or read any LED (in `render`) |
| `fade(k)`, `clear()` | Dim or blank everything |
| `wave(v)`, `tri(v)` | Smooth and pointed waves, 0 to 1, repeating every 1 |
| `noise(v)` | Smooth random hills, 0 to 1 |
| `random()`, `randomInt(a, b)` | Repeatable random numbers (the same every time the page opens) |
| `palette(p, t, v)` | Colour the current LED from palette `p` (a number or a name) at position `t` (0 to 1, wraps), brightness `v` |
| `setPalette(i, p, t, v)`, `addPalette(i, p, t, v)` | The same for any LED |
| `PALETTES` | The palette names, in order: Tertiary, Fire, Sunset, Icefire, Orange & Teal, Orangery, Aurora (all copied from WLED), Rainbow, Amber sand, Ocean |
| `clamp`, `mix`, `smoothstep`, `PI2`, `Math` | The usual maths |

### Played patterns (toys)

A pattern that reads the dials is a played pattern: a toy someone else can try, and send in.

| Name | What it is |
| --- | --- |
| `dial.turn` | Clicks turned since the last frame: positive one way, negative the other, 0 when it's still |
| `dial.pos` | Every click so far, added up |
| `dial2.turn`, `dial2.pos` | The same for the second dial |
| `dial2.tap` | `true` on the one frame the second dial is pressed |

- **Where the dials come from.** On the website, the dials under the preview (drag, scroll or arrow keys). On real lights, press Play on my lights: the pad's own dials play it, and so do the dials on the pad's page. The pad's toy dial is `dial`; its other dial is `dial2`, and stops doing its usual job (brightness, say) while the pattern plays.
- **The page has to stay open.** A played pattern runs in the browser and its frames go to the lights through the pad. It can't be saved on a pad or sent to a WLED light yet. The toys built into the pad don't need a page; a played pattern that's good enough can be sent to BTL to become one.
- **Pressing the first dial isn't available.** On the pad that press steps to the next toy.
- **Clicks arrive a little late on real lights** (a frame or two), so design for turning and flicking, not split-second timing.
- **The check plays it.** The 20 second test turns the dials for the pattern (slow turns, fast spins each way, flicks, rests, the second dial and its press), so flashing is measured while it's being played. Until someone touches a dial, previews are played the same way so they move.
- **Old patterns are safe.** A pattern with its own variable called `dial` or `dial2` keeps its own; it isn't treated as played.
- Start from the editor's **Start a toy** button, or from `library/dial-comet.btlfx`.

## How it's kept safe

Patterns are code, so the page treats every pattern as if a stranger wrote it:

1. **Word check.** Before anything runs, the code (with comments and strings removed) is scanned for things a pattern never needs: network calls, storage, `eval`, `Function`, `constructor`, `globalThis` and so on. A hit refuses the file. This is only the first fence.
2. **Sealed worker.** Each pattern runs in its own Web Worker. Before the pattern's code exists, the worker removes `fetch`, `XMLHttpRequest`, `WebSocket`, `importScripts`, storage, timers and more. The worker is built from a Blob so it inherits the page's Content-Security-Policy, which only allows connections back to this site. Even a pattern that finds its way to `Function` finds nothing useful.
3. **No freezing.** A frame that takes over 500 ms gets the worker killed. A pattern that takes over 3 seconds to start is refused.
4. **Flashing (a guideline, not a rule).** A 20 second test run on 300 LEDs counts brightness swings of 10% or more, over the whole strip and over each quarter of it, and separately counts deep red coming and going (red flashing is the riskiest kind). The guideline is 3 flashes a second or fewer (the WCAG "three flashes" idea, adapted to a strip). Patterns that flash more are allowed, but they're marked **⚠ Flashing**, their previews don't animate, and they never start until someone presses Play. Sudden snaps between bright and dark get a note too: a short fade is easier on the eyes.
5. **Power estimate.** The same run estimates amps at full brightness (20 mA per colour channel per LED, about 1 mA idle), so people can size their supply. WLED's brightness limiter keeps the real draw under the "Maximum PSU Current" setting.
6. **Pattern text is never HTML.** Names, descriptions and code are always put on the page as text.

The library is reviewed by a person as well, and CI runs `tools/btlfx-vet.mjs` on every library file.

## Sharing

- **Link:** "Copy share link" packs the whole pattern (compressed) into the part of the link after `#`. Browsers don't send that part to the server, so nothing is uploaded. Opening a link checks the pattern before it plays and marks it "not reviewed".
- **File:** "Download file" saves the `.btlfx`. Drop it on "Make or check" to open it.
- **Send to BTL:** "Send to BTL for the library" (on patterns that aren't in the library yet) asks for a name (BTL may tweak it) and, optionally, your name or nickname, then sends it: straight from the website where that's set up (no account needed), or as a pre-filled GitHub issue. See [CONTRIBUTING.md](../CONTRIBUTING.md).
- **Into the library (pull request):** add only the file, `site/library/<id>.btlfx`. The library list (`site/library/index.json`) is rebuilt automatically when the change is merged (`tools/build-index.mjs`), with the date it was added and an "updated" date when its version changes. Check it first:

```bash
node tools/btlfx-vet.mjs                    # checks every library pattern
node tools/btlfx-vet.mjs my-pattern.btlfx   # checks one file
node --test tests/btlfx.test.mjs            # engine tests
```

## The library page

- **What's new:** your browser remembers which version of each pattern you've seen. On your next visit, new patterns are marked **New**, changed ones **Updated**, and a "What's new" filter and banner list them (with "Download the new ones"). Opening a pattern or pressing "Mark all as seen" clears the marks. The first visit just remembers everything.
- **Sort:** newest first (by the `added` or `updated` date in `library/index.json`), most votes, or name.
- **Sets:** **BTL's picks** (the ids listed in `site/library/picks.json`, in that order; hidden while the list is empty), **Soothing** and **Party / rave** (made from tags: soothing = calm, relax, night, warm, water, slow; party = fast, music, audio, rainbow, party, rave, beat), **Crowd favourites** (the top 20 by votes, once there are votes), favourites, any tag, or a search. Whatever is showing can be downloaded as one .zip, or played on your lights as a playlist (30 s to 5 min each, flashing ones skipped unless ticked). Playlist links look like `#/l/<seconds>/<id>,<id>,...`.
- **Download all:** one .zip with every pattern file and a short README.
- **Favourites (☆):** saved on your device only.
- **Votes (★):** on the hosting website (btlstudios.org), the star on a pattern is a favourite on that device and a vote. One vote per browser per pattern; un-starring takes it back. Counts come from the site's vote service (see HOSTING.md). Other copies of the page just keep favourites.

## Troubleshooting

- The **Log** button at the bottom of the page shows what happened (patterns starting, errors with line numbers, checks, timings). **Copy** puts it on the clipboard for a bug report. It stays on your device.
- The browser console shows the same lines, starting with `[BTL]`.
- Opening `index.html` straight from disk won't work (browsers block workers from files). Serve the folder, for example `cd web && python3 -m http.server`, then open http://localhost:8000/patterns/.

## How patterns are found

People search the library by describing what they want to see, and AI agents read the catalogue. Three things
feed that, per pattern:

- **`looks`**, written by you (above).
- **What the checker saw.** While it plays your pattern to count flashes, it also notes what the lights do, in
  a fixed set of words: fills the strip, a few lights, still, slow, fast, travels, back and forth, sparkles,
  leaves a trail, pulses, changes colour, rainbow, plus the colours. Nobody types these, so they're the same
  for every pattern.
- **`tags`**, `name` and `description`.

They're gathered into `site/library/catalog.json` (and `catalog.txt`, the same as plain text) by
`tools/build-index.mjs`. The page loads the catalogue to list and search, and only fetches a pattern's code when
it plays. `site/llms.txt` tells AI agents where those files are. The search itself is `site/search.js`: it drops
filler words, treats words that mean the same as one idea (beam, comet, streak), and ranks the closest first.
