// Minimal math.h for building the toys to WebAssembly. The simple ones are single WebAssembly
// instructions; sin, cos, exp and pow come from the page's Math (imported as "env").
#pragma once
static inline float sqrtf(float x) { return __builtin_sqrtf(x); }
static inline float fabsf(float x) { return __builtin_fabsf(x); }
static inline float floorf(float x) { return __builtin_floorf(x); }
static inline float ceilf(float x) { return __builtin_ceilf(x); }
static inline float truncf(float x) { return __builtin_truncf(x); }
static inline float fminf(float a, float b) { return __builtin_fminf(a, b); }
static inline float fmaxf(float a, float b) { return __builtin_fmaxf(a, b); }
static inline float fmodf(float x, float y) { return y == 0 ? 0 : x - truncf(x / y) * y; }   // same sign as x, like C
extern "C" float sinf(float x) __attribute__((import_module("env"), import_name("sinf")));
extern "C" float cosf(float x) __attribute__((import_module("env"), import_name("cosf")));
extern "C" float expf(float x) __attribute__((import_module("env"), import_name("expf")));
extern "C" float powf(float x, float y) __attribute__((import_module("env"), import_name("powf")));
