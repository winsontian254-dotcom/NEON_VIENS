/* For tests/run-arm64.sh (LD_PRELOAD): there is no log daemon, so what the app and Android's libraries log goes to the terminal. */
#include <stdarg.h>
#include <stdio.h>
#include <stdlib.h>

int __android_log_write(int priority, const char* tag, const char* text) { return fprintf(stderr, "  %c/%s: %s\n", "??VDIWEFS"[priority & 7], tag ? tag : "", text); }
int __android_log_buf_write(int buffer, int priority, const char* tag, const char* text) { (void)buffer; return __android_log_write(priority, tag, text); }
int __android_log_vprint(int priority, const char* tag, const char* format, va_list arguments)
{
    char text[4096];
    vsnprintf(text, sizeof(text), format, arguments);
    return __android_log_write(priority, tag, text);
}
int __android_log_print(int priority, const char* tag, const char* format, ...)
{
    va_list arguments;
    va_start(arguments, format);
    const int n = __android_log_vprint(priority, tag, format, arguments);
    va_end(arguments);
    return n;
}
