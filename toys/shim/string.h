// Minimal string.h for building the toys to WebAssembly (no C library there). Defined in toys.cpp.
#pragma once
#include <stddef.h>
extern "C" void* memset(void* d, int c, size_t n);
extern "C" void* memcpy(void* d, const void* s, size_t n);
