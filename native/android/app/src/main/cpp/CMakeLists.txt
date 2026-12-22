# Platform-independent part: storage and the JavaScript bindings. The host tests build it with the engine of this machine.
add_library(nv_host STATIC Storage.cpp HostServices.cpp EngineSetup.cpp)
target_include_directories(nv_host PUBLIC .)
target_link_libraries(nv_host PUBLIC napi JsRuntime)
target_compile_options(nv_host PRIVATE -Wall -Wextra -Werror)
if(NAPI_JAVASCRIPT_ENGINE STREQUAL "V8")
    target_compile_definitions(nv_host PRIVATE NV_ENGINE_V8=1)
endif()

if(ANDROID)
    add_library(neonveins SHARED jni.cpp)
    target_compile_options(neonveins PRIVATE -Wall -Wextra -Werror)
    target_link_libraries(neonveins PRIVATE nv_host Embedding AndroidExtensions android log EGL GLESv3 z)
    # Only JNI_OnLoad is visible from outside; everything unused is dropped.
    target_link_options(neonveins PRIVATE -Wl,--gc-sections -Wl,--exclude-libs,ALL -Wl,--version-script=${CMAKE_CURRENT_SOURCE_DIR}/exports.map)
    set_property(TARGET neonveins PROPERTY LINK_DEPENDS ${CMAKE_CURRENT_SOURCE_DIR}/exports.map)

    # The C++ side of the other native areas, switched on with NV_AREAS (see build.sh). Their JavaScript is listed in tools/make_assets.py,
    # and the engine area is patches to Babylon Native itself, which build.sh applies.
    if("audio" IN_LIST NV_AREAS)
        add_subdirectory("${NV_NATIVE_DIR}/audio" "${CMAKE_BINARY_DIR}/WebAudio" EXCLUDE_FROM_ALL)
        target_link_libraries(neonveins PRIVATE WebAudio)
        target_compile_definitions(neonveins PRIVATE NV_WITH_AUDIO=1)
    endif()
endif()
