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
