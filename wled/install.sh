#!/usr/bin/env bash
# Puts the BTL add-on into a WLED source folder (WLED 16), ready to build:
#   wled/install.sh path/to/WLED
#   cd path/to/WLED && pio run -e btl_c3
set -e
here="$(cd "$(dirname "$0")" && pwd)"
wled="${1:?give the WLED source folder}"
[ -d "$wled/usermods" ] || { echo "$wled doesn't look like WLED's source (no usermods folder)"; exit 1; }
mkdir -p "$wled/usermods/btl_patterns"
cp "$here/btl_patterns/btl_patterns.cpp" "$here/btl_patterns/btl_page.h" "$here/btl_patterns/starters.h" "$here/btl_patterns/sun.h" "$here/btl_patterns/library.json" "$here/../board/btlvm.h" "$wled/usermods/btl_patterns/"
if [ -e "$wled/platformio_override.ini" ] && ! grep -q "btl_patterns" "$wled/platformio_override.ini"; then
  echo "Left your platformio_override.ini alone: add btl_patterns to custom_usermods yourself (see wled/platformio_override.ini)"
else cp "$here/platformio_override.ini" "$wled/platformio_override.ini"; fi
echo "BTL add-on copied into $wled/usermods/btl_patterns"

# Hover tips on the buttons along the top of WLED's main page, saying what each one is for. WLED builds its
# page from wled00/data when it compiles, so the tips go into those files. If a newer WLED renames a button,
# stop here rather than build without its tip.
ui="$wled/wled00/data"
tip() { # the button's label, its tip (no | in it)
  grep -q "<p class=\"tab-label\">$1</p>" "$ui/index.htm" || { echo "WLED's top bar has no \"$1\" button any more: fix the tips in wled/install.sh"; exit 1; }
  sed -i "/<p class=\"tab-label\">$1<\/p>/{/data-tip=/!s|<button |<button data-tip=\"$2\" |}" "$ui/index.htm"
}
tip "Power"   "Turn the lights on or off"
tip "Timer"   "Slowly dim, then turn off. Change the time in Config → LED Preferences → Timed light"
tip "Sync"    "Make your other WLED lights copy this one"
tip "Peek"    "Show what the strip is doing, right on this page"
tip "Info"    "About this light: version, Wi-Fi signal, power use"
tip "Nodes"   "Other WLED lights on your Wi-Fi"
tip "Config"  "Settings: LEDs, Wi-Fi, sync, time"
tip "PC Mode" "Wide layout with everything side by side"
# and a "BTL build" button at the end of the bar that opens the light's BTL page, so the BTL parts are easy
# to find and plainly marked as BTL's, not WLED's.
grep -q 'id="buttonBtl"' "$ui/index.htm" || sed -i "/<p class=\"tab-label\">PC Mode<\/p>/a\\
			<button id=\"buttonBtl\" data-tip=\"This light runs BTL's build of WLED. Open BTL's page: patterns on this light and BTL updates\" onclick=\"window.location.href=getURL('/btl');\"><i class=\"icons\">\&#xe34b;</i><p class=\"tab-label\">BTL<span class=\"btlw\"> build</span></p></button>" "$ui/index.htm"
# and a "Macropad" button after it: the BTL Macropad that drives this light (the light notices it), or BTL's
# Macropad page until one has.
grep -q 'id="buttonPad"' "$ui/index.htm" || sed -i "/id=\"buttonBtl\"/a\\
			<button id=\"buttonPad\" data-tip=\"Open the page of the BTL Macropad that controls this light (or BTL's Macropad page, until one does)\" onclick=\"window.open(getURL('/btl/macropad'),'_blank');\"><i class=\"icons\"><svg class=\"btlkeys\" viewBox=\"0 0 24 24\"><rect x=\"2\" y=\"5\" width=\"5.5\" height=\"5.5\" rx=\"1.2\"/><rect x=\"9.25\" y=\"5\" width=\"5.5\" height=\"5.5\" rx=\"1.2\"/><rect x=\"16.5\" y=\"5\" width=\"5.5\" height=\"5.5\" rx=\"1.2\"/><rect x=\"2\" y=\"13.5\" width=\"5.5\" height=\"5.5\" rx=\"1.2\"/><rect x=\"9.25\" y=\"13.5\" width=\"5.5\" height=\"5.5\" rx=\"1.2\"/><rect x=\"16.5\" y=\"13.5\" width=\"5.5\" height=\"5.5\" rx=\"1.2\"/></svg></i><p class=\"tab-label\"><span class=\"btlw\">Macropad</span><span class=\"btln\">Pad</span></p></button>" "$ui/index.htm"
[ "$(grep -c 'data-tip=' "$ui/index.htm")" = 10 ] || { echo "Expected 10 top-bar tips in WLED's index.htm"; exit 1; }
grep -q "BTL top-bar tips" "$ui/index.css" || cat "$here/ui/top-tips.css" >> "$ui/index.css"
echo "Top-bar tips added to WLED's page"

# LED settings: WLED's "Length" box is the number of LEDs, not metres. Keep WLED's word (guides use it) and add "(# of LEDs)".
sed -i 's|Length: <input type="number" name="LC|Length (# of LEDs): <input title="How many LEDs are on this strip. Count them, or LEDs per metre × metres." type="number" name="LC|; s|Length: <input type="number" name="XC|Length (# of LEDs): <input type="number" name="XC|' "$ui/settings_leds.htm"
[ "$(grep -c 'Length (# of LEDs): <input' "$ui/settings_leds.htm")" = 2 ] || { echo "WLED's LED settings page has changed: fix the Length (# of LEDs) label in wled/install.sh"; exit 1; }
echo "LED settings say Length (# of LEDs)"

# The setup hotspot is "BTL WLED" (platformio_override.ini sets it). WLED's "settings erased" message names its
# own hotspot, so give it the right name.
sed -i 's|Connect to WLED-AP to setup again|Connect to the BTL WLED Wi-Fi to set it up again|' "$wled/wled00/set.cpp"
grep -q "Connect to the BTL WLED Wi-Fi" "$wled/wled00/set.cpp" || { echo "WLED's settings-erased message has changed: fix the hotspot name in wled/install.sh"; exit 1; }

# Settings help: a "?" after each setting with a plain-English note (wled/ui/help/<page>.js, shown by
# wled/ui/settings-help.js). First make sure every note still has its setting on this WLED's pages.
node "$here/ui/check-help.mjs" "$ui" > /dev/null || { node "$here/ui/check-help.mjs" "$ui" | grep -v "notes checked"; echo "Fix wled/ui/help for this WLED"; exit 1; }
for h in "$here"/ui/help/*.js; do
  f="$ui/settings_$(basename "$h" .js).htm"
  grep -q "BTL help:" "$f" && continue
  { echo "<script>"; cat "$h" "$here/ui/settings-help.js"; echo "</script>"; } > "$f.help"
  awk -v help="$f.help" '/<\/body>/ && !done { while ((getline l < help) > 0) print l; done = 1 } { print }' "$f" > "$f.new"
  mv "$f.new" "$f"; rm "$f.help"
  grep -q "BTL help:" "$f" || { echo "Couldn't add the help to $f"; exit 1; }
done
echo "Help added to WLED's settings pages"
