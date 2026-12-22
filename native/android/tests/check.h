#pragma once
#include <cstdio>
#include <cstdlib>
inline int g_checks = 0, g_failures = 0;
#define CHECK(condition) (++g_checks, (condition) ? (void)0 : (void)(++g_failures, std::printf("  FAIL %s:%d  %s\n", __FILE__, __LINE__, #condition)))
inline int Finish(const char* name) { std::printf("%s: %d checks, %d failed\n", name, g_checks, g_failures); return g_failures == 0 ? 0 : 1; }
