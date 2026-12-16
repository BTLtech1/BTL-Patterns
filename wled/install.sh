#!/usr/bin/env bash
# Puts the BTL add-on into a WLED source folder (WLED 16), ready to build:
#   wled/install.sh path/to/WLED
#   cd path/to/WLED && pio run -e btl_c3
set -e
here="$(cd "$(dirname "$0")" && pwd)"
wled="${1:?give the WLED source folder}"
[ -d "$wled/usermods" ] || { echo "$wled doesn't look like WLED's source (no usermods folder)"; exit 1; }
mkdir -p "$wled/usermods/btl_patterns"
cp "$here/btl_patterns/btl_patterns.cpp" "$here/btl_patterns/btl_page.h" "$here/btl_patterns/library.json" "$here/../board/btlvm.h" "$wled/usermods/btl_patterns/"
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
[ "$(grep -c 'data-tip=' "$ui/index.htm")" = 8 ] || { echo "Expected 8 top-bar tips in WLED's index.htm"; exit 1; }
grep -q "BTL top-bar tips" "$ui/index.css" || cat "$here/ui/top-tips.css" >> "$ui/index.css"
echo "Top-bar tips added to WLED's page"
