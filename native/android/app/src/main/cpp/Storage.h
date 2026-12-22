// The store behind window.localStorage: synchronous, lossless for any JavaScript string, and crash safe.
//
// All values live in memory. Every change is appended to a journal file with one write() before the call returns,
// so it survives the process being killed at any later moment; fdatasync() follows within a fraction of a second on a
// background thread (and at once in Sync(), which the app calls when it is paused) so it also survives a power cut.
// Each record carries a CRC: a record cut short by a crash is dropped at the next start and everything before it is kept.
// When the journal holds mostly outdated records it is rewritten to a temporary file that replaces it atomically.
#pragma once

#include <condition_variable>
#include <cstddef>
#include <cstdint>
#include <filesystem>
#include <map>
#include <mutex>
#include <optional>
#include <string>
#include <thread>

namespace nv
{
    class Storage
    {
    public:
        enum class Result { Ok, QuotaExceeded, IoError };

        struct Stats
        {
            size_t records{};       // records read at start-up
            size_t droppedBytes{};  // damaged bytes dropped at start-up
            size_t compactions{};
            uint64_t fileBytes{};
        };

        static constexpr size_t DefaultQuota = 64u * 1024u * 1024u;
        static constexpr uint64_t DefaultCompactAt = 4u * 1024u * 1024u;

        explicit Storage(std::filesystem::path file, size_t quotaBytes = DefaultQuota, uint64_t compactAt = DefaultCompactAt);
        ~Storage();
        Storage(const Storage&) = delete;
        Storage& operator=(const Storage&) = delete;

        std::optional<std::u16string> Get(const std::u16string& key) const;
        Result Set(const std::u16string& key, const std::u16string& value);
        Result Remove(const std::u16string& key);
        Result Clear();
        size_t Length() const;
        std::optional<std::u16string> Key(size_t index) const;

        // Blocks until everything written so far is on the storage device.
        void Sync();
        Stats GetStats() const;

    private:
        struct Value
        {
            std::string bytes; // Latin-1, or UTF-16LE when wide
            bool wide{};
        };

        void Load();
        bool Append(const std::string& record);
        void CompactIfNeeded();
        bool Compact();
        void SyncLoop();
        void RequestSync();

        const std::filesystem::path m_file;
        const size_t m_quota;
        const uint64_t m_compactAt;

        mutable std::mutex m_mutex;
        std::map<std::u16string, Value> m_values;
        size_t m_liveBytes{};
        uint64_t m_fileBytes{};
        int m_fd{-1};
        Stats m_stats;

        std::condition_variable m_syncWake;
        bool m_syncWanted{};
        bool m_stop{};
        std::thread m_syncThread;
    };
}
