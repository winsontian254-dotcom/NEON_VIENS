// What HostServices needs from the operating system. The app implements it with JNI (jni.cpp), the host tests with a fake.
#pragma once

#include <cstddef>
#include <optional>
#include <string>
#include <vector>

namespace nv
{
    enum class LogLevel { Debug, Info, Warn, Error };

    class Platform
    {
    public:
        virtual ~Platform() = default;

        // A named request from host.js ("vibrate", "http", "share" ...). The argument is JSON text and the body raw bytes.
        // Runs on the JavaScript thread, so it must not block. The names are documented in host.js and implemented in Host.java.
        virtual std::u16string Call(const std::u16string& name, const std::u16string& json, const std::vector<std::byte>& body) = 0;

        // A file of the app's assets, or nothing when it does not exist. Any thread.
        virtual std::optional<std::string> ReadAsset(const std::string& path) = 0;

        // Any thread.
        virtual void Log(LogLevel level, const std::string& text) = 0;
    };
}
