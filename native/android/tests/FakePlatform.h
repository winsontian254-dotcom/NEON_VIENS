// Host.java for the host tests: answers the same calls, and records what it was asked.
#pragma once
#include "HostServices.h"

#include <cstdio>
#include <filesystem>
#include <fstream>
#include <map>
#include <mutex>

class FakePlatform final : public nv::Platform
{
public:
    explicit FakePlatform(std::filesystem::path assets) : m_assets{std::move(assets)} {}

    std::u16string info = uR"({"model":"Test Phone","sdk":34,"release":"14","language":"zh-TW","languages":["zh-TW","en-US"],"cores":8,"memory":8,"refresh":120,"version":"0.1","code":1,"width":2400,"height":1080,"ratio":2.625,"angle":90,"insets":{"left":80,"top":0,"right":0,"bottom":0}})";
    std::weak_ptr<nv::HostServices> host;
    bool quiet = false;

    std::u16string Call(const std::u16string& name, const std::u16string& json, const std::vector<std::byte>& body) override
    {
        std::string text;
        for (std::byte b : body)
        {
            text.push_back(static_cast<char>(b));
        }
        {
            std::scoped_lock lock{m_mutex};
            m_calls.push_back({Ascii(name), Ascii(json), text});
        }
        if (name == u"info") return info;
        if (name == u"getMode") return m_mode;
        if (name == u"setMode") { m_mode = json == u"\"cardboard\"" ? u"cardboard" : u"normal"; return {}; }
        if (name == u"online") return u"true";
        if (name == u"http") Http(json, body);
        if (name == u"mark") Log(nv::LogLevel::Info, "mark " + Ascii(json));
        if (name == u"memory") return u"(on a phone)";
        return {};
    }

    std::optional<std::string> ReadAsset(const std::string& path) override
    {
        const auto extra = files.find(path);
        if (extra != files.end())
        {
            return extra->second;
        }
        // The phone's fonts: stand-ins of this machine under the names Android uses
        static const std::map<std::string, std::string> fonts{
            {"/system/fonts/Roboto-Regular.ttf", "liberation/LiberationSans-Regular.ttf"}, {"/system/fonts/Roboto-Bold.ttf", "liberation/LiberationSans-Bold.ttf"},
            {"/system/fonts/DroidSansMono.ttf", "dejavu/DejaVuSansMono.ttf"}};
        const auto font = fonts.find(path);
        std::ifstream in{font != fonts.end() ? std::filesystem::path{"/usr/share/fonts/truetype"} / font->second : m_assets / path, std::ios::binary};
        if (!in)
        {
            return std::nullopt;
        }
        return std::string{std::istreambuf_iterator<char>{in}, {}};
    }

    void Log(nv::LogLevel level, const std::string& text) override
    {
        std::scoped_lock lock{m_mutex};
        m_log += text + "\n";
        if (level == nv::LogLevel::Error)
        {
            m_errors += text + "\n";
        }
        if (!quiet || level == nv::LogLevel::Error)
        {
            std::printf("  [%s] %s\n", level == nv::LogLevel::Error ? "error" : level == nv::LogLevel::Warn ? "warn" : "log", text.substr(0, 1500).c_str());
        }
    }

    struct Request { std::string name, json, body; };
    std::vector<Request> Calls(const std::string& name)
    {
        std::scoped_lock lock{m_mutex};
        std::vector<Request> out;
        for (const auto& call : m_calls)
        {
            if (call.name == name) out.push_back(call);
        }
        return out;
    }
    std::string LogText() { std::scoped_lock lock{m_mutex}; return m_log; }
    std::string Errors() { std::scoped_lock lock{m_mutex}; return m_errors; }
    std::map<std::string, std::string> files;

private:
    static std::string Ascii(const std::u16string& s)
    {
        std::string out;
        for (char16_t c : s) out.push_back(c < 128 ? static_cast<char>(c) : '?');
        return out;
    }

    // A tiny server: /status/<n> answers with that status, /echo returns the body, /down does not answer, /never keeps waiting.
    void Http(const std::u16string& json, const std::vector<std::byte>& body)
    {
        const std::string text = Ascii(json);
        const auto id = text.substr(6, text.find(',') - 6); // {"id":N,...
        const auto answer = [&](const std::string& status, const std::string& type, std::vector<std::byte> data) {
            const std::string out = "{\"id\":" + id + ",\"status\":" + status + ",\"statusText\":\"X\",\"url\":\"https://test/final\",\"error\":\"UnknownHostException\",\"headers\":[\"Content-Type\",\"" + type + "\",\"X-A\",\"1\",\"x-a\",\"2\"]}";
            host.lock()->Emit(u"http", {out.begin(), out.end()}, std::move(data));
        };
        const auto bytes = [](const std::string& s) { std::vector<std::byte> v; for (char c : s) v.push_back(static_cast<std::byte>(c)); return v; };
        const auto status = text.find("/status/");
        if (status != std::string::npos) answer(text.substr(status + 8, 3), "application/json", bytes("{\"error\":\"no such player \xE6\xBC\xA2\"}"));
        else if (text.find("/echo") != std::string::npos) answer("200", "application/octet-stream", body);
        else if (text.find("/down") != std::string::npos) answer("0", "", {});
    }

    std::filesystem::path m_assets;
    std::mutex m_mutex;
    std::vector<Request> m_calls;
    std::string m_log, m_errors;
    std::u16string m_mode = u"normal";
};
