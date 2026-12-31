# BTL patterns on WLED

An add-on (a WLED "usermod") that plays BTL patterns on a light running [WLED](https://kno.wled.ge/).
Each pattern file on the light shows up in WLED's effect list as **BTL name**, next to WLED's own effects,
and works with everything WLED already does: presets, playlists, schedules, segments, brightness, the app.

Install page (ready-made builds for the ESP32-C3, the classic ESP32 and the ESP32-S3): https://btltech1.github.io/BTL-Patterns/

Status: **running on a real light** (ESP32-C3, 100 LEDs, WLED 16.0.1, December 2026): updating over Wi-Fi, adding patterns without a restart, the sliders and Send to my WLED light all work there. Installing on a blank ESP32-C3 over USB from the install page works too: it flashes, joins Wi-Fi and opens as WLED 16.0.1. Builds for the ESP32-C3, the classic ESP32 and the ESP32-S3 (4 MB boards like the S3 SuperMini, and the 16 MB "N16R8" DevKit); the classic ESP32 and S3 builds have not been tried on a board yet.

## How it works

- WLED's effects are built into its firmware, so new ones normally mean a new firmware. This add-on is built in
  once, and after that patterns are just small files (`.btlp`, about 0.4 to 6 KB each) sent over Wi-Fi.
- The files are the same board files the BTL Macropad stores: the website's **Download for a board** button
  makes them, or `node tools/btlp.mjs pattern.btlfx`. The rules for patterns that can run on a board are in
  [docs/BOARDS.md](../docs/BOARDS.md).
- **Adding patterns, no restart needed:**
  - the library's **Send to my WLED light** button opens the light's own page (`http://<light>/btl#add/p/<id>`),
    which asks, fetches the pattern from the library and stores it;
  - or pick `.btlp` files on `http://<light>/btl` (one pattern each, or the website's **One file for my pad** with
    several in it);
  - or use WLED's file page (`/edit`): the add-on looks for changed files every 5 seconds.
  WLED's own page reads the effect list when it loads, so reload it to see a new pattern.
- **A brand new light starts with eight patterns** (Candle, Aurora, Fireflies, Ocean Waves, Amber Ember, Rainbow Comet,
  Rolling Wipe, Hourglass), so it can play something with no internet. They go on once, the first time a blank or erased board starts. An update never adds them to a
  light already in use, and one you remove stays removed. They are board files in
  `btl_patterns/starters.h`, made by `node tools/make-starters.mjs` (run it when one of those patterns changes; the
  tests check it).
- **The board's button (BOOT):** press = lights on/off, press twice quickly = the next BTL pattern. Holding it does what
  WLED does (over 5 seconds opens the light's own Wi-Fi, over 10 erases everything). If you gave the double press a
  preset in WLED (Config > Time & Macros), that wins. While there is a pattern on the light, a single press waits a
  third of a second to see if a second one follows. On the ESP32-C3, BOOT is pin 9: new lights use it, a light set up
  before 0.4.0 keeps the button pin it has (Config > LED Preferences).
- **Sunset and sunrise (0.6.0):** on `http://<light>/btl`, switch on *Turn on at sunset and off at sunrise* and give the
  light its place once. It works out the sun's times itself for any date, so it follows the seasons with no internet.
  Each can be up to two hours earlier or later. A light you switch by hand stays that way until the next sunset or sunrise.
  - **The clock:** the light needs the time. Opening its page sets it, and so does the internet if the light has any (a
    public time server, as WLED does). While it has power it keeps time by itself (it may drift by some minutes a year).
  - **After a power cut** it carries on from the last time it stored (every ten minutes), so it is behind by as long as the
    cut lasted until someone opens the page or it finds the internet. A clock chip with its own battery (DS3231, with WLED's
    RTC add-on built in) would close that gap; BTL's builds don't have that add-on yet.
  - The place is kept on the light only, rounded to about a kilometre. Anyone on the same Wi-Fi can read it there.
- Up to 16 patterns are listed (8 before 0.5.0). WLED only lets effects be added while it starts, so the add-on adds 16 slots
  then (hidden while empty) and fills them from the files. Which file sits in which slot is kept in
  `/btl.json` on the light, so presets keep pointing at the same pattern after a restart.
- **Speed** is the pattern's clock: the middle is the pattern's own speed, 0 holds it still, full is double.
- **The other sliders are the pattern's settings**, in the pattern's order: its first four sliders and
  choices go on Intensity, Custom 1, Custom 2 and Custom 3, its first three switches on the three checkboxes.
  They are labelled with the pattern's own words and start at its defaults. Settings beyond those stay at
  their defaults.
- With WLED's sound add-on (audioreactive) and a microphone, patterns that listen to music get it.
- A 2D matrix segment gets the library's matrix layout; anything else is a strip.
- One BTL pattern runs at a time. A second segment asking for one stays dark.
- If a pattern can't run, the first LED glows dim red and the reason is on WLED's Info page
  ("BTL problem"). Info also shows how long a frame takes and how much memory the pattern uses.
- The player's memory (up to 48 KB, always leaving 40 KB for WLED) is taken when a BTL effect starts and
  given back 5 seconds after another effect takes over.

## The light's page and its addresses

| Address | What it does |
| --- | --- |
| `GET /btl` | The page: list, Play, Remove, add files, and `#add/p/<id>` or `#add/s/<shared>` from the library |
| `GET /btl/list` | `{"gen", "max", "extra", "items": [{"fx", "name", "file"}]}` (`fx` is WLED's effect number) |
| `GET /btl/sun` | The sun timer: its settings, the light's clock (`t`, `sure`) and the next night (`from`, `to`), in world time |
| `POST /btl/sun?t=` | Set the clock (seconds since 1970). With `on`, `lat`, `lon`, `a`, `b` it also changes the timer (refused while the PIN lock is on) |
| `POST /btl/rescan` | Look at the files now (the page calls it after an upload) |
| `POST /btl/delete?file=name.btlp` | Remove a pattern (refused while WLED's PIN lock is on) |

Uploads go through WLED's own `/upload`. The library is https and a light is http, so the library can't talk to
a light: the light's page loads the library's player (`player.html`) in a hidden frame and asks it for the
board file, the same way the BTL Macropad's page does.

## Updating a light

The light's own page (`http://<light>/btl`) checks the install page's `version.json` and, when a newer BTL build
is out, shows **Update now**. The browser fetches the file for that board (matched by WLED's release name) and
posts it to the light's own `/update`, the same door WLED's update screen uses, so the light's PIN and update
lock still apply. Settings and patterns are kept. Lights on add-on 0.2.0 or older don't have the button: update
those once by hand from the install page.

The BTL builds set `WLED_REPO` to "unknown", which takes away WLED's own **Auto update** button: it would fetch
plain WLED and the patterns would stop showing.

## The setup hotspot

When a BTL light can't reach a Wi-Fi network, it opens its own Wi-Fi called **BTL WLED** (WLED's is "WLED-AP"),
password `wled1234`. Join it from a phone to set the light's Wi-Fi. A light that was set up before 0.3.7 keeps the
hotspot name it already saved; change it under Config → WiFi Setup if you like.

## Pins left free for LEDs

Plain WLED's music add-on (AudioReactive) holds pins 14, 15 and 32 for a microphone from the start, so WLED refuses
them for LEDs ("Sorry, pins ... can't be used"). The BTL builds start with no microphone pins (`I2S_SDPIN`,
`I2S_WSPIN` and `I2S_CKPIN` set to -1). Someone who wires a microphone sets its pins under Config → Usermods →
AudioReactive. Lights set up before 0.3.9 keep the pins they saved; set them to -1 there to free them.

## WLED's top bar: tips, the BTL build button and the Macropad button

The BTL builds add a short tip to each button along the top of WLED's main page (Power, Timer, Sync, Peek, Info,
Nodes, Config, PC Mode), shown below the button when the mouse rests on it. They also add a **BTL build** button
at the end of the bar ("BTL" on narrower screens) that opens the light's BTL page, so people can find it and can
see which parts are BTL's rather than WLED's.

After it comes **Macropad** ("Pad" on narrower screens). It opens the page of the BTL Macropad that controls the
light, in a new tab (`/btl/macropad` sends the browser there). A pad asks its lights for their state every few
seconds; the add-on notes who asks, checks once that a pad answers at that address (`/api/meta`), and keeps the
address in the light's settings (Config → Usermods → BTL Patterns → Macropad, where it can be changed). Until a
pad has been seen, the button opens BTL's Macropad page. A pad with a page password isn't recognised. `install.sh` writes these into WLED's `wled00/data/index.htm` and
adds `wled/ui/top-tips.css` to `index.css` before the build (that file also makes room on the bar for the extra
button at every screen width). If a newer WLED renames a button, the script stops with a message instead of
building without it.

On WLED's LED settings page, the script also labels "Length" as **Length (# of LEDs)** (it reads like metres;
WLED's word stays so its guides still match), with a hover note on the main one. Same rule: if WLED changes that page, the script stops.

## Help on WLED's settings pages

Every setting on WLED's settings pages (WiFi, LED, UI, Sync, Time, Security, Usermods, 2D) gets a small **?** after
it with a plain-English note: hover it with a mouse, or tap it on a phone or in the WLED app. The notes are in
`wled/ui/help/<page>.js` (pairs of the setting's form name, as a pattern, and its note); `wled/ui/settings-help.js`
shows them and keeps them in step as WLED adds or hides rows. `install.sh` puts both at the end of each settings
page. Before that, `wled/ui/check-help.mjs` checks that every note still has its setting on this WLED's pages, and
the build stops if one doesn't, so a WLED update that renames a setting is caught.

To add or change a note, edit the page's file in `wled/ui/help/` and run
`node wled/ui/check-help.mjs path/to/WLED/wled00/data`.

## Building it

```
git clone --branch v16.0.1 https://github.com/wled/WLED
wled/install.sh WLED            # copies the add-on and the player in, and a platformio_override.ini
cd WLED && npm ci && pio run -e btl_c3 -e btl_esp32 -e btl_s3 -e btl_s3_16
```

`.github/workflows/wled.yml` does this on every change and publishes the install page from `wled/web/`.
`wled/VERSION` is the add-on's version (also `BTL_ADDON_VERSION` in the code); `wled/WLED_TAG` is the WLED it
is built on.

On the classic ESP32 the firmware is 1,345,920 bytes in the same 1,572,864-byte slot, and its bootloader goes at
0x1000 (the C3's goes at 0), which the install page's manifest takes care of.

On the ESP32-S3 there are two builds, because the chip alone doesn't say how much memory a board has: `btl_s3`
(4 MB flash, 2 MB PSRAM: 1,272,464 bytes in the 1,572,864-byte slot) and `btl_s3_16` (16 MB flash, 8 MB octal PSRAM:
1,274,144 bytes in a 3,145,728-byte slot). The install page's main button carries the 4 MB one; the 16 MB one has
its own button and manifest (`manifest-s3-16.json`).

Size on an ESP32-C3 (WLED 16.0.1 with audioreactive): about 1,311,000 bytes with the add-on, 1,270,224 without
(40 KB more), in a 1,572,864-byte slot.

## Testing without a light

`wled/host/` holds a stand-in for the few parts of WLED the add-on touches, so the add-on's real code runs on a
computer: files arriving and leaving while it runs, names and slider labels, frames on a strip and a matrix,
sliders changing settings, a broken file, too little memory, Speed at 0, memory given back. It is part of
`node --test tests/btlfx.test.mjs`.

## Things learned (for anyone making a WLED add-on)

- WLED defines one-letter macros `R( G( B( W(`. Any code included after `wled.h` must not have functions
  with those names (the player's `G()` had to be renamed).
- An effect's name line is `Name@sliders;colours;palette;flags;defaults`. `@ , ;` in a name break it.
  Sliders are, in order: speed, intensity, custom 1, custom 2, custom 3 (0 to 31), then three checkboxes.
- WLED keeps the pointer to the name line: it must stay in memory for good. That also means the text can be
  changed later, which is how slots get their names without a restart.
- Effects can only be added while WLED starts. An effect called `RSVD` is hidden from the list.
- Web requests run beside the lights. A request handler should only leave a note; `loop()` does the work.
- Don't keep pointers into a file buffer you are about to free (the player kept its names table there:
  found by the address checker in the host test, not on the light).
- Check the real size of the `.bin` against the app slot; the "Flash: 82%" line is not the whole story.

Licence: the add-on is built into WLED, which is EUPL 1.2.
