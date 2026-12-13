# BTL patterns on WLED

An add-on (a WLED "usermod") that plays BTL patterns on a light running [WLED](https://kno.wled.ge/).
Each pattern file on the light shows up in WLED's effect list as **BTL name**, next to WLED's own effects,
and works with everything WLED already does: presets, playlists, schedules, segments, brightness, the app.

Status: **running on a real light** (ESP32-C3, 100 LEDs, WLED 16.0.1, December 2026). ESP32-C3 only so far.

## How it works

- WLED's effects are built into its firmware, so new ones normally mean a new firmware. This add-on is built in
  once, and after that patterns are just small files (`.btlp`, about 0.3 to 6 KB each) sent over Wi-Fi.
- The files are the same board files the BTL Macropad stores: the website's **Download for a board** button
  makes them, or `node tools/btlp.mjs pattern.btlfx`. The rules for patterns that can run on a board are in
  [docs/BOARDS.md](../docs/BOARDS.md).
- Put files on the light with WLED's own file page (`http://<light>/edit`) or
  `curl -F "data=@aurora.btlp;filename=/aurora.btlp" http://<light>/upload`, then restart the light:
  the list of effects is made when it starts. Up to 8 patterns are listed.
- **Speed** is the pattern's clock: the middle is the pattern's own speed, 0 holds it still, full is double.
- The pattern's other settings run at their defaults for now.
- With WLED's sound add-on (audioreactive) and a microphone, patterns that listen to music get it.
- A 2D matrix segment gets the library's matrix layout; anything else is a strip.
- One BTL pattern runs at a time. A second segment asking for one stays dark.
- If a pattern can't run, the first LED glows dim red and the reason is on WLED's Info page
  ("BTL problem"). Info also shows how long a frame takes and how much memory the pattern uses.
- The player's memory (up to 48 KB, always leaving 40 KB for WLED) is taken when a BTL effect starts and
  given back 5 seconds after another effect takes over.

## Building it

```
git clone --branch v16.0.1 https://github.com/wled/WLED
wled/install.sh WLED            # copies the add-on and the player in, and a platformio_override.ini
cd WLED && npm ci && pio run -e btl_c3
```

Size on an ESP32-C3 (WLED 16.0.1 with audioreactive): 1,297,712 bytes with the add-on, 1,270,224 without
(27 KB more), in a 1,572,864-byte slot.

## Testing without a light

`wled/host/` holds a stand-in for the few parts of WLED the add-on touches, so the add-on's real code runs on a
computer: files found and named, frames on a strip and a matrix, a broken file, too little memory, Speed at 0,
memory given back. It is part of `node --test tests/btlfx.test.mjs`.

## Things learned (for anyone making a WLED add-on)

- WLED defines one-letter macros `R( G( B( W(`. Any code included after `wled.h` must not have functions
  with those names (the player's `G()` had to be renamed).
- An effect's name line is `Name@sliders;colours;palette;flags`. `@ , ;` in a name break it.
- WLED keeps the pointer to the name line: it must stay in memory for good.
- Effects can only be added while WLED starts, and the web page remembers the list, so a new file needs a restart.
- Check the real size of the `.bin` against the app slot; the "Flash: 82%" line is not the whole story.

Licence: the add-on is built into WLED, which is EUPL 1.2.
