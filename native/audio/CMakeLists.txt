# WebAudio for Babylon Native. Three ways to build it:
#   * inside a Babylon Native build: add_subdirectory(<this folder> WebAudio) after Babylon Native, link `WebAudio`
#   * on its own: the core library, its tests and the benchmark
#   * -DNVA_NODE_ADDON=ON -DNVA_NODE_INCLUDE=... -DNVA_NODE_ADDON_API=...: the binding as a Node addon for the tests
cmake_minimum_required(VERSION 3.18)
project(NeonAudio LANGUAGES CXX)

if(NOT CMAKE_CXX_STANDARD)
    set(CMAKE_CXX_STANDARD 17)
    set(CMAKE_CXX_STANDARD_REQUIRED ON)
endif()
if(NOT CMAKE_BUILD_TYPE AND NOT CMAKE_CONFIGURATION_TYPES)
    set(CMAKE_BUILD_TYPE Release)
endif()

set(NVA_CORE_SOURCES
    "Source/Core/Common.h"
    "Source/Core/Convolver.cpp"
    "Source/Core/Convolver.h"
    "Source/Core/FastMath.h"
    "Source/Core/Fft.cpp"
    "Source/Core/Fft.h"
    "Source/Core/Graph.cpp"
    "Source/Core/Graph.h"
    "Source/Core/Nodes.cpp"
    "Source/Core/Nodes.h"
    "Source/Core/Param.cpp"
    "Source/Core/PeriodicWave.cpp"
    "Source/Core/PeriodicWave.h"
    "Source/Output/Output.h"
    "Source/Output/OutputAndroid.cpp"
    "Source/Output/OutputNull.cpp"
    "Source/Output/Player.cpp"
    "Source/Output/Player.h")

find_package(Threads REQUIRED)

add_library(NeonAudioCore STATIC ${NVA_CORE_SOURCES})
target_include_directories(NeonAudioCore PUBLIC "Source")
target_link_libraries(NeonAudioCore PUBLIC Threads::Threads)
set_target_properties(NeonAudioCore PROPERTIES POSITION_INDEPENDENT_CODE ON FOLDER Polyfills)
if(MSVC)
    target_compile_options(NeonAudioCore PRIVATE /O2)
else()
    # The inner loops rely on the compiler's vectoriser, so the core is optimised in debug builds as well.
    target_compile_options(NeonAudioCore PRIVATE -O3 -fno-math-errno -fno-trapping-math -Wall -Wextra)
    # Times and sample positions must round as in Chromium. With fused multiply-add (the default on ARM), start * rate - frame
    # comes out as 1e-13 instead of 0, and an oscillator starts one sample late.
    set_source_files_properties("Source/Core/Graph.cpp" "Source/Core/Param.cpp" PROPERTIES COMPILE_OPTIONS "-ffp-contract=off")
endif()
if(ANDROID)
    target_link_libraries(NeonAudioCore PRIVATE OpenSLES dl log)
endif()

if(TARGET napi)
    add_library(WebAudio
        "Include/Babylon/Polyfills/WebAudio.h"
        "Source/Binding/Bindings.cpp"
        "Source/Binding/Bindings.h"
        "Source/Binding/WebAudio.cpp")
    target_include_directories(WebAudio PUBLIC "Include")
    target_link_libraries(WebAudio
        PUBLIC napi
        PRIVATE Foundation
        PRIVATE NeonAudioCore)
    set_property(TARGET WebAudio PROPERTY FOLDER Polyfills)
endif()

if(NVA_NODE_ADDON)
    add_library(neon_audio MODULE "Source/Binding/Bindings.cpp" "Source/Binding/Bindings.h" "tests/node/addon.cpp")
    target_include_directories(neon_audio PRIVATE "${NVA_NODE_INCLUDE}" "${NVA_NODE_ADDON_API}")
    target_compile_definitions(neon_audio PRIVATE NAPI_VERSION=8 NAPI_CPP_EXCEPTIONS)
    target_link_libraries(neon_audio PRIVATE NeonAudioCore)
    set_target_properties(neon_audio PROPERTIES PREFIX "" SUFFIX ".node")
endif()

if(CMAKE_SOURCE_DIR STREQUAL CMAKE_CURRENT_SOURCE_DIR AND NOT ANDROID)
    enable_testing()
    add_executable(core_test "tests/core_test.cpp")
    target_link_libraries(core_test PRIVATE NeonAudioCore ${CMAKE_DL_LIBS})
    add_test(NAME core_test COMMAND core_test)
endif()
