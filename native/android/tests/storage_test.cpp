#include "Storage.h"
#include "check.h"

#include <chrono>
#include <csignal>
#include <fstream>
#include <random>
#include <sys/resource.h>
#include <sys/wait.h>
#include <unistd.h>

using nv::Storage;
namespace fs = std::filesystem;

namespace
{
    fs::path g_dir;
    fs::path Fresh(const char* name)
    {
        const auto file = g_dir / name / "localStorage.nv";
        fs::remove_all(file.parent_path());
        return file;
    }
    std::u16string U(const std::string& s) { return {s.begin(), s.end()}; }

    void Basics()
    {
        const auto file = Fresh("basics");
        const std::u16string odd = u"é漢\xD83D\xDE00" + std::u16string{char16_t{0xD800}, u'\0', u'"', char16_t{0xFFFF}}; // a lone surrogate and a NUL must survive
        {
            Storage s{file};
            CHECK(s.Length() == 0 && !s.Get(u"a"));
            CHECK(s.Set(u"a", u"1") == Storage::Result::Ok);
            CHECK(s.Set(u"empty", u"") == Storage::Result::Ok);
            CHECK(s.Set(u"", u"empty key") == Storage::Result::Ok);
            CHECK(s.Set(odd, odd) == Storage::Result::Ok);
            CHECK(s.Set(u"gone", u"x") == Storage::Result::Ok && s.Remove(u"gone") == Storage::Result::Ok && s.Remove(u"never") == Storage::Result::Ok);
            CHECK(s.Set(u"a", u"2") == Storage::Result::Ok);
        }
        Storage s{file};
        CHECK(s.Length() == 4);
        CHECK(s.Get(u"a") == u"2");
        CHECK(s.Get(u"empty") == u"" && !s.Get(u"gone"));
        CHECK(s.Get(u"") == u"empty key");
        CHECK(s.Get(odd) == odd);
        CHECK(s.Key(0) == u"" && s.Key(3) && !s.Key(4));
        CHECK(s.Clear() == Storage::Result::Ok && s.Length() == 0);
        CHECK(s.Set(u"after", u"clear") == Storage::Result::Ok);
        s.Sync();
        Storage again{file}; // reading while the first one is open
        CHECK(again.Length() == 1 && again.Get(u"after") == u"clear");
    }

    // Cut the file at every possible length: what was written before the cut must always be there.
    void EveryCut()
    {
        const auto file = Fresh("cut");
        std::vector<uint64_t> ends;
        {
            Storage s{file};
            for (int i = 0; i < 20; ++i)
            {
                s.Set(U("k" + std::to_string(i)), U(std::string(static_cast<size_t>(i * 3), 'v')));
                ends.push_back(s.GetStats().fileBytes);
            }
        }
        std::string whole;
        {
            std::ifstream in{file, std::ios::binary};
            whole.assign(std::istreambuf_iterator<char>{in}, {});
        }
        CHECK(whole.size() == ends.back());
        const auto cut = Fresh("cut2");
        fs::create_directories(cut.parent_path());
        bool all = true;
        for (size_t size = 0; size <= whole.size(); ++size)
        {
            std::ofstream{cut, std::ios::binary | std::ios::trunc}.write(whole.data(), static_cast<std::streamsize>(size));
            size_t expected = 0;
            while (expected < ends.size() && ends[expected] <= size)
            {
                ++expected;
            }
            {
                Storage s{cut};
                all &= s.Length() == expected;
                all &= s.Set(u"new", u"value") == Storage::Result::Ok; // and the store still works after the repair
            }
            Storage s{cut};
            all &= s.Length() == expected + 1 && s.Get(u"new") == u"value" && s.GetStats().droppedBytes == 0;
        }
        CHECK(all);
    }

    void FlippedBits()
    {
        const auto file = Fresh("flip");
        {
            Storage s{file};
            for (int i = 0; i < 50; ++i)
            {
                s.Set(U("key" + std::to_string(i)), U("value" + std::to_string(i)));
            }
        }
        std::string whole;
        {
            std::ifstream in{file, std::ios::binary};
            whole.assign(std::istreambuf_iterator<char>{in}, {});
        }
        std::mt19937 random{7};
        bool all = true;
        for (int round = 0; round < 400; ++round)
        {
            std::string bad = whole;
            bad[random() % bad.size()] ^= static_cast<char>(1u << (random() % 8));
            std::ofstream{file, std::ios::binary | std::ios::trunc}.write(bad.data(), static_cast<std::streamsize>(bad.size()));
            Storage s{file};
            for (size_t i = 0; i < s.Length(); ++i) // never a wrong value, only missing ones
            {
                const auto key = *s.Key(i);
                all &= key.starts_with(u"key") && s.Get(key) == u"value" + key.substr(3);
            }
            all &= s.GetStats().droppedBytes > 0 && fs::exists(file.string() + ".damaged");
        }
        CHECK(all);
    }

    // A process that is killed while it writes: every value it had finished writing must be there.
    void Killed()
    {
        int lost = 0, wrong = 0, total = 0;
        for (int round = 0; round < 25; ++round)
        {
            const auto file = Fresh("killed");
            int pipes[2];
            CHECK(::pipe(pipes) == 0);
            const pid_t child = ::fork();
            if (child == 0)
            {
                Storage s{file, Storage::DefaultQuota, 200'000}; // small limit: rewrites happen all the time
                for (int i = 1;; ++i)
                {
                    s.Set(u"save", U(std::to_string(i) + ":" + std::string(5000, static_cast<char>('a' + i % 26))));
                    if (::write(pipes[1], &i, sizeof(i)) != sizeof(i))
                    {
                        ::_exit(1);
                    }
                }
            }
            ::close(pipes[1]);
            int done = 0, value = 0;
            const auto end = std::chrono::steady_clock::now() + std::chrono::milliseconds{20 + round * 7};
            while (std::chrono::steady_clock::now() < end && ::read(pipes[0], &value, sizeof(value)) == sizeof(value))
            {
                done = value;
            }
            ::kill(child, SIGKILL);
            ::waitpid(child, nullptr, 0);
            while (::read(pipes[0], &value, sizeof(value)) == sizeof(value))
            {
                done = value;
            }
            ::close(pipes[0]);
            Storage s{file};
            const auto text = s.Get(u"save");
            const int found = text ? std::atoi(std::string{text->begin(), text->end()}.c_str()) : 0;
            lost += found < done;
            wrong += text && *text != U(std::to_string(found) + ":" + std::string(5000, static_cast<char>('a' + found % 26)));
            total += done;
        }
        std::printf("  killed 25 times during %d writes: %d lost, %d damaged\n", total, lost, wrong);
        CHECK(lost == 0 && wrong == 0 && total > 100);
    }

    void Rewrites()
    {
        const auto file = Fresh("rewrites");
        {
            Storage s{file, Storage::DefaultQuota, 100'000};
            s.Set(u"keep", u"漢字");
            for (int i = 0; i < 2000; ++i)
            {
                s.Set(u"save", U(std::string(1000, static_cast<char>('a' + i % 26)) + std::to_string(i)));
            }
            CHECK(s.GetStats().compactions > 5 && s.GetStats().fileBytes < 110'000);
        }
        CHECK(fs::file_size(file) < 110'000 && !fs::exists(file.string() + ".tmp"));
        std::ofstream{file.string() + ".tmp"} << "left over from a rewrite that was cut off";
        Storage s{file};
        CHECK(s.Get(u"keep") == u"漢字" && s.Get(u"save")->ends_with(u"1999") && !fs::exists(file.string() + ".tmp"));
    }

    void Limits()
    {
        const auto file = Fresh("limits");
        {
            Storage s{file, 10'000};
            CHECK(s.Set(u"a", std::u16string(9000, u'x')) == Storage::Result::Ok);
            CHECK(s.Set(u"b", std::u16string(2000, u'x')) == Storage::Result::QuotaExceeded && !s.Get(u"b"));
            CHECK(s.Set(u"a", std::u16string(4000, u'漢')) == Storage::Result::Ok);
            CHECK(s.Set(u"b", std::u16string(1000, u'x')) == Storage::Result::Ok);
        }
        // a full disk, played with a limit on the file size
        std::signal(SIGXFSZ, SIG_IGN);
        Storage s{file};
        const auto before = s.GetStats().fileBytes;
        rlimit old{};
        ::getrlimit(RLIMIT_FSIZE, &old);
        const rlimit small{before + 500, old.rlim_max};
        ::setrlimit(RLIMIT_FSIZE, &small);
        CHECK(s.Set(u"c", std::u16string(5000, u'y')) == Storage::Result::IoError && !s.Get(u"c"));
        CHECK(s.Set(u"d", u"fits") == Storage::Result::Ok);
        ::setrlimit(RLIMIT_FSIZE, &old);
        CHECK(s.Set(u"c", u"now it fits") == Storage::Result::Ok);
        s.Sync();
        Storage again{file};
        CHECK(again.GetStats().droppedBytes == 0 && again.Get(u"d") == u"fits" && again.Get(u"c") == u"now it fits" && again.Length() == 4);
    }

    // The check value every CRC-32 must give, through a file written byte by byte here: the format must not change by accident.
    void Format()
    {
        const auto file = Fresh("format");
        fs::create_directories(file.parent_path());
        const std::string record{"\x01\x01\x00\x00\x00\x02\x00\x00\x00" "k" "v1", 12}; // set, key 1 byte, value 2 bytes
        uint32_t crc = 0xffffffffu;
        for (unsigned char c : record)
        {
            crc ^= c;
            for (int k = 0; k < 8; ++k)
            {
                crc = (crc & 1) ? 0xedb88320u ^ (crc >> 1) : crc >> 1;
            }
        }
        crc ^= 0xffffffffu;
        std::string whole = "NVSTOR1\n";
        for (int i = 0; i < 4; ++i)
        {
            whole.push_back(static_cast<char>((crc >> (8 * i)) & 0xff));
        }
        std::ofstream{file, std::ios::binary}.write((whole + record).data(), static_cast<std::streamsize>(whole.size() + record.size()));
        Storage s{file};
        CHECK(s.Length() == 1 && s.Get(u"k") == u"v1" && s.GetStats().droppedBytes == 0);
    }

    void Speed()
    {
        Storage s{Fresh("speed")};
        const std::u16string save(1'500'000, u'x'); // a very large save
        const auto start = std::chrono::steady_clock::now();
        for (int i = 0; i < 20; ++i)
        {
            s.Set(u"save", save + U(std::to_string(i)));
        }
        const auto ms = std::chrono::duration_cast<std::chrono::milliseconds>(std::chrono::steady_clock::now() - start).count() / 20.0;
        std::printf("  writing 1.5 MB takes %.1f ms here\n", ms);
    }
}

int main()
{
    g_dir = fs::temp_directory_path() / ("nv_storage_test_" + std::to_string(::getpid()));
    Basics();
    EveryCut();
    FlippedBits();
    Rewrites();
    Limits();
    Format();
    Speed();
    Killed();
    fs::remove_all(g_dir);
    return Finish("storage_test");
}
