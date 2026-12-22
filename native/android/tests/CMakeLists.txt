# The storage library, and HostServices + host.js inside a real Babylon Native JavaScript runtime: JavaScriptCore on this
# machine, and the V8 of the app when built for Android (run-arm64.sh runs that build with QEMU).
add_executable(storage_test storage_test.cpp ../app/src/main/cpp/Storage.cpp)
target_include_directories(storage_test PRIVATE ../app/src/main/cpp)
target_compile_options(storage_test PRIVATE -Wall -Wextra -Werror -frtti)

add_executable(host_test host_test.cpp)
target_link_libraries(host_test PRIVATE nv_host AppRuntime Console Scheduling TextEncoder TextDecoder AbortController Blob File Performance Window)

# The self-test scene in a window, drawn by Babylon Native: run it under Xvfb and look at the picture.
if(NOT ANDROID)
    find_package(X11 REQUIRED)
    add_executable(scene_test scene_test.cpp)
    target_link_libraries(scene_test PRIVATE nv_host Embedding X11::X11)
    if(NV_GAME) # the real game, joined as in the app
        add_executable(game_test game_test.cpp)
        target_link_libraries(game_test PRIVATE nv_host Embedding WebAudio bgfx X11::X11)
    endif()
endif()
