# Notes for AI coding assistants (and humans in a hurry)

BTL Patterns: a library of light patterns for WLED strips, a browser page that previews and safety-checks them, and the tools that vet submissions.

## Layout

- `site/` is exactly what gets published at `/patterns/` (see [HOSTING.md](HOSTING.md)). No build step.
  - `engine/btlfx-core.js`: format parser, static check, safety meter (flashing, power, speed). Shared by the page, the vetting tool and the Submit Worker. Plain JS, no dependencies, works in browsers, Node and bundlers.
  - `engine/btlfx-worker.js`, `engine/btlfx-host.js`: the sandbox (a Web Worker per pattern, with a frame watchdog).
  - `render/led-view.js`: the virtual LED strip. `app.js`: the page. `library/`: the patterns and `index.json`.
  - `library/picks.json`: BTL's picks, a hand-made list of pattern ids (BTL edits it; the checker makes sure every id exists).
  - `theme.css`, `site.json`: the only files a hosting website may replace.
- `tools/btlfx-vet.mjs`: checks patterns in Node (worker threads + `vm`, with a time limit). `--summary=file.md` writes the plain-English report used on pull requests.
- `tools/build-index.mjs`: rebuilds `site/library/index.json` from the files (dates, version, flashing). CI runs it after merges to main and commits the result; contributors only add the `.btlfx` file.
- `tests/`: `node --test tests/btlfx.test.mjs`.
- `site/board/btlc.mjs` (+ `vendor/acorn.mjs`): turns a pattern into board code and `.btlp` board files. `board/btlvm.h`: the C++ player (the pad keeps a copy; change it here). `tools/board-check.mjs`: runs both side by side. Rules for authors: [docs/BOARDS.md](docs/BOARDS.md). The player page (`site/player.js`) answers `compile {route}` with `compiled {id, name, file}` for the pad's "Save to my pad".
- `wled/`: the WLED add-on that plays `.btlp` files as WLED effects ([wled/README.md](wled/README.md)). `wled/host/` is a stand-in for WLED so the add-on is tested on a computer; `wled/install.sh` copies it (and `board/btlvm.h`) into a WLED source folder. `tools/btlp.mjs` makes `.btlp` files from the command line. `tools/make-starters.mjs` makes the patterns a brand new light or pad starts with (`wled/btl_patterns/starters.h`, and with `--pad=` the pad's `starters.h`): run both when one of those patterns changes. Runs on a real ESP32-C3 light (100 LEDs).

## Playing on real lights

"Play on my lights" opens the pad's page (`http://<pad>/#patterns/<route>` or `#toy/<n>`). The pad's page loads `site/player.html` in a hidden frame and talks to it by `postMessage` (all messages carry `btlfx: 1`):
- pad page to player: `play` (`route`, `ok` = flashing already agreed), `pad` (`len`), `input` (`turn`, `turn2`, `tap2`: the dials, for a played pattern), `next`, `stop`, `stopped`
- player to pad page: `hello`, `start`, `frame` (`rgb`: RGB bytes, one per LED), `stop`, `now` (`name`, `idx`, `of`, `dials`), `ask` (flashing: needs a tap), `error` (`why`)

The player stays https and sandboxed; it never talks to the pad directly (it can't: the pad is http on a home network). The pad page checks the frame's origin. Shared patterns (`/s/`) are fully checked in the player before they play; flashing ones always need a tap (on the website, or on the pad's page).

## Played patterns

A pattern that reads `dial` or `dial2` is a played pattern (people's own toys). `BT.dialUse(text)` says which dials it reads; `instantiate().setInput({turn, turn2, tap2})` feeds them; `check()` plays them with `testHands` so flashing is measured while played. They run in the browser only: the board translator refuses them with a plain message, so no Save to my pad or Send to my WLED light. On real lights the player tells the pad's page (`now.dials`: 1 = dial, 2 = second dial), the page adds `?dials=` to each `/api/frame`, the pad counts those dials and returns them in the reply (`d`, `d2`, `t2`), and the page passes them to the player as `input`. See docs/FORMAT.md.

## Toys

`site/toys/toys.wasm` is the pad's `toy_logic.h` built with `tools/build-toys.sh` (clang, wasm32, no C library: `toys/shim/` supplies the few headers; sin/cos/exp/pow come from JavaScript). Rebuild it whenever the toys change on the pad. `site/toys/toys.json` lists them (`mode` is the pad's toy number). A toy with `"self": true` can play itself (`canSelfPlay()` in `toy_logic.h`, switched on by `self_play(1)`; a turned dial or a pressed key takes over for 15 seconds). A toy with `"extra": true` (and a short `"why"`) goes in the "More toys" section at the bottom: it plays much like another toy or is a bit plain, and the pad leaves it off the dial (`toy::offered` is false) but can still start it.

## Before every commit

```bash
node --test tests/btlfx.test.mjs
node tools/btlfx-vet.mjs
```

Bump `APP_VERSION` in `site/app.js` for page changes and `VERSION` in `site/engine/btlfx-core.js` for engine changes.

## Rules

1. **Rules vs guidelines.** Rules (the pattern can't be used): the sandbox, the banned-word code scan, freezing, broken files, the name word filter. Never loosen these without a clear reason in the commit. Guidelines (allowed, but labelled): flashing over 3 a second, deep red flashing, hard cuts. Flashing patterns must stay marked "⚠ Flashing" and must never start playing without the viewer pressing Play (cards don't animate them either).
2. **Keep the page's CSP.** Patterns may only reach this site and `api.github.com`. Don't add CDNs, inline scripts or other sites.
3. **CI must never run untrusted code with secrets.** The check workflow uses `pull_request` (read-only, no secrets). Never switch it to `pull_request_target`.
4. **The format is public.** Patterns people already made must keep working. Add new helpers; don't change what existing ones do. Bump `FORMAT` only for a breaking change.
5. **User-facing text** (page, README): short sentences, no jargon.
6. The website (a separate private repo) treats this repo as read-only and replaces only `theme.css` and `site.json`.

## Finding patterns: the catalogue and the search

- Every library pattern needs a `"looks"` line in its header: what you see, in everyday words. The checker
  fails a library pattern without one.
- `BT.Looker` (in `site/engine/btlfx-core.js`) watches a pattern play inside `check()` and reports what the
  lights do in a fixed list of words (`BT.LOOK_WORDS`) plus colours. Change a threshold there and the
  catalogue changes: rebuild it and look at what each pattern is now called.
- `node tools/build-index.mjs` writes `site/library/index.json`, `site/library/catalog.json`,
  `site/library/catalog.txt` and `site/llms.txt` together (`--check` covers all four). GitHub rebuilds and
  commits them after a merge. Never edit them by hand.
- The library page loads `catalog.json`, not the pattern files. A pattern's code is fetched by `textOf(item)`
  when it first plays: `item.text` is empty until then, so anything that needs the code must await `textOf`.
- `site/search.js` is the search (`BTLSearch.build`, `BTLSearch.search`), also used by the tests. New synonyms
  go in its `GROUPS` list. Keep the file plain ASCII.
- Built for thousands: the page builds 24 cards at a time ("Show more"). Meaning-based search (comparing
  sentence meanings with numbers worked out ahead of time) is not built: it needs a service to turn the typed
  sentence into numbers, which would live on BTL Studios' Worker.
