/* Loads the app's library with the real Android linker (tests/run-arm64.sh): every library it needs and every symbol must be there. */
#include <dlfcn.h>
#include <stdio.h>

int main(int argc, char** argv)
{
    int failed = 0;
    for (int i = 1; i < argc; ++i)
    {
        void* library = dlopen(argv[i], RTLD_NOW);
        if (library == NULL)
        {
            printf("  FAIL %s\n", dlerror());
            failed = 1;
            continue;
        }
        printf("  loaded %s, JNI_OnLoad %s\n", argv[i], dlsym(library, "JNI_OnLoad") ? "found" : "not exported");
    }
    puts(failed ? "load_test: failed" : "load_test: ok");
    return failed;
}
