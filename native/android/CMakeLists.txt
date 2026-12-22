# Neon Veins native: the C++ side of the Android app (libneonveins.so) and its host tests.
#
# Android:  cmake -DCMAKE_TOOLCHAIN_FILE=<ndk>/build/cmake/android.toolchain.cmake -DBABYLON_NATIVE_DIR=... (see build.sh)
# Tests:    cmake -DNV_HOST_TESTS=ON ... (see tests/run-tests.sh)
cmake_minimum_required(VERSION 3.22)
project(NeonVeinsNative LANGUAGES C CXX)

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_POSITION_INDEPENDENT_CODE ON)
if(NOT CMAKE_BUILD_TYPE)
    set(CMAKE_BUILD_TYPE Release)
endif()

set(BABYLON_NATIVE_DIR "" CACHE PATH "Checkout of Babylon Native (patched by native/engine)")
if(NOT EXISTS "${BABYLON_NATIVE_DIR}/CMakeLists.txt")
    message(FATAL_ERROR "Set BABYLON_NATIVE_DIR to a Babylon Native checkout.")
endif()
option(NV_GAME "Include native/audio, for the real game (build.sh --game)" OFF)
get_filename_component(NV_NATIVE_DIR "${CMAKE_CURRENT_LIST_DIR}/.." ABSOLUTE)

# ---- Babylon Native, reduced to what the game needs ----
# Off: apps, camera, XR (Cardboard mode is drawn by the game itself), test helpers, the JavaScript debugger.
set(BABYLON_NATIVE_BUILD_APPS OFF CACHE BOOL "" FORCE)
set(BABYLON_NATIVE_INSTALL OFF CACHE BOOL "" FORCE)
set(BABYLON_NATIVE_EMBEDDING ON CACHE BOOL "" FORCE)
set(BABYLON_NATIVE_EMBEDDING_ANDROID OFF CACHE BOOL "" FORCE) # app/src/main/cpp/jni.cpp is this app's own JNI layer
set(BABYLON_NATIVE_BGFX_TRACE OFF CACHE BOOL "" FORCE)
set(BABYLON_NATIVE_PLUGIN_NATIVECAMERA OFF CACHE BOOL "" FORCE)
set(BABYLON_NATIVE_PLUGIN_NATIVEXR OFF CACHE BOOL "" FORCE)
set(BABYLON_NATIVE_PLUGIN_EXTERNALTEXTURE OFF CACHE BOOL "" FORCE)
set(BABYLON_NATIVE_PLUGIN_SHADERTOOL OFF CACHE BOOL "" FORCE)
set(BABYLON_NATIVE_PLUGIN_NATIVETRACING OFF CACHE BOOL "" FORCE)
set(BABYLON_NATIVE_PLUGIN_TESTUTILS OFF CACHE BOOL "" FORCE)
set(BABYLON_NATIVE_PLUGIN_NATIVEWEBGPU OFF CACHE BOOL "" FORCE)
set(JSRUNTIMEHOST_CORE_APPRUNTIME_V8_INSPECTOR OFF CACHE BOOL "" FORCE)
set(JSRUNTIMEHOST_TESTS OFF CACHE BOOL "" FORCE)

add_subdirectory("${BABYLON_NATIVE_DIR}" "${CMAKE_BINARY_DIR}/BabylonNative" EXCLUDE_FROM_ALL)

if(NV_GAME)
    add_subdirectory("${NV_NATIVE_DIR}/audio" "${CMAKE_BINARY_DIR}/WebAudio" EXCLUDE_FROM_ALL) # the target WebAudio
endif()
add_subdirectory(app/src/main/cpp)

option(NV_HOST_TESTS "Build the programs in tests/" OFF)
if(NV_HOST_TESTS)
    add_subdirectory(tests)
endif()
