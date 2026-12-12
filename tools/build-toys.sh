#!/usr/bin/env bash
# Builds the BTL Macropad's light toys for the browser: site/toys/toys.wasm.
# The toy code is the pad's own (toy_logic.h in BTLtech1/btl-macropad), so the website's toys behave
# exactly like the real ones. Run this after the toys change on the pad, then commit toys/toy_logic.h
# and site/toys/toys.wasm. Needs clang with the wasm32 target and wasm-ld (Ubuntu: apt install clang lld).
#   tools/build-toys.sh                      copy toy_logic.h from ../btl-macropad if it's there, else download it
#   tools/build-toys.sh --keep               build from the toys/toy_logic.h already here
set -euo pipefail
cd "$(dirname "$0")/.."
if [ "${1:-}" != "--keep" ]; then
  if [ -f ../btl-macropad/BTL_Macropad/toy_logic.h ]; then cp ../btl-macropad/BTL_Macropad/toy_logic.h toys/toy_logic.h
  else curl -fsSL https://raw.githubusercontent.com/BTLtech1/btl-macropad/main/BTL_Macropad/toy_logic.h -o toys/toy_logic.h; fi
fi
clang++ --target=wasm32 -O2 -std=c++17 -nostdlib -fno-exceptions -fno-rtti -isystem toys/shim \
  -Wl,--no-entry -Wl,--allow-undefined -Wl,--export-dynamic -Wl,--strip-all \
  -o site/toys/toys.wasm toys/toys.cpp
echo "site/toys/toys.wasm: $(wc -c < site/toys/toys.wasm) bytes, from toy_logic.h $(sha256sum toys/toy_logic.h | cut -c1-12)"
