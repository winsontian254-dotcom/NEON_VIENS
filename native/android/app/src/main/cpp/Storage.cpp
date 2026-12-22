#include "Storage.h"

#include <array>
#include <cerrno>
#include <chrono>
#include <cstring>

#include <fcntl.h>
#include <sys/stat.h>
#include <unistd.h>

namespace nv
{
    namespace
    {
        // File: Magic, then records: crc32(4) flags(1) keyBytes(4) valueBytes(4) key value. Little endian. The CRC covers flags..value.
        constexpr char Magic[8] = {'N', 'V', 'S', 'T', 'O', 'R', '1', '\n'};
        constexpr size_t HeaderBytes = 13;
        constexpr uint8_t OpSet = 1, OpRemove = 2, OpClear = 3, OpMask = 0x0f, WideKey = 0x10, WideValue = 0x20;

        // The usual CRC-32, eight bytes at a time ("slicing by 8"): a save is written while the game runs.
        uint32_t Crc32(const char* data, size_t size)
        {
            static const auto tables = [] {
                std::array<std::array<uint32_t, 256>, 8> t{};
                for (uint32_t i = 0; i < 256; ++i)
                {
                    uint32_t c = i;
                    for (int k = 0; k < 8; ++k)
                    {
                        c = (c & 1) ? 0xedb88320u ^ (c >> 1) : c >> 1;
                    }
                    t[0][i] = c;
                }
                for (uint32_t i = 0; i < 256; ++i)
                {
                    for (size_t k = 1; k < 8; ++k)
                    {
                        t[k][i] = (t[k - 1][i] >> 8) ^ t[0][t[k - 1][i] & 0xff];
                    }
                }
                return t;
            }();
            const auto& t = tables;
            const auto* p = reinterpret_cast<const uint8_t*>(data);
            uint32_t crc = 0xffffffffu;
            for (; size >= 8; size -= 8, p += 8)
            {
                crc ^= static_cast<uint32_t>(p[0]) | static_cast<uint32_t>(p[1]) << 8 | static_cast<uint32_t>(p[2]) << 16 | static_cast<uint32_t>(p[3]) << 24;
                crc = t[7][crc & 0xff] ^ t[6][(crc >> 8) & 0xff] ^ t[5][(crc >> 16) & 0xff] ^ t[4][crc >> 24] ^ t[3][p[4]] ^ t[2][p[5]] ^ t[1][p[6]] ^ t[0][p[7]];
            }
            for (; size > 0; --size, ++p)
            {
                crc = t[0][(crc ^ *p) & 0xff] ^ (crc >> 8);
            }
            return crc ^ 0xffffffffu;
        }

        void Put32(std::string& out, uint32_t v)
        {
            for (int i = 0; i < 4; ++i)
            {
                out.push_back(static_cast<char>((v >> (8 * i)) & 0xff));
            }
        }

        uint32_t Get32(const char* p)
        {
            uint32_t v = 0;
            for (int i = 0; i < 4; ++i)
            {
                v |= static_cast<uint32_t>(static_cast<uint8_t>(p[i])) << (8 * i);
            }
            return v;
        }

        std::string Encode(const std::u16string& text, bool& wide)
        {
            char16_t all = 0;
            for (char16_t c : text)
            {
                all |= c;
            }
            wide = all > 0xff;
            std::string out(wide ? text.size() * 2 : text.size(), '\0');
            const char16_t* from = text.data();
            char* to = out.data();
            if (wide)
            {
                for (size_t i = 0; i < text.size(); ++i)
                {
                    to[2 * i] = static_cast<char>(from[i] & 0xff);
                    to[2 * i + 1] = static_cast<char>(from[i] >> 8);
                }
            }
            else
            {
                for (size_t i = 0; i < text.size(); ++i)
                {
                    to[i] = static_cast<char>(from[i]);
                }
            }
            return out;
        }

        std::u16string Decode(const char* data, size_t size, bool wide)
        {
            const auto* from = reinterpret_cast<const uint8_t*>(data);
            std::u16string out(wide ? size / 2 : size, u'\0');
            char16_t* to = out.data();
            for (size_t i = 0; i < out.size(); ++i)
            {
                to[i] = wide ? static_cast<char16_t>(from[2 * i] | from[2 * i + 1] << 8) : static_cast<char16_t>(from[i]);
            }
            return out;
        }

        std::string MakeRecord(uint8_t op, const std::u16string& key, const std::string& value, bool wideValue)
        {
            bool wideKey{};
            const std::string k = Encode(key, wideKey);
            std::string record;
            record.reserve(HeaderBytes + k.size() + value.size());
            Put32(record, 0);
            record.push_back(static_cast<char>(op | (wideKey ? WideKey : 0) | (wideValue ? WideValue : 0)));
            Put32(record, static_cast<uint32_t>(k.size()));
            Put32(record, static_cast<uint32_t>(value.size()));
            record += k;
            record += value;
            const uint32_t crc = Crc32(record.data() + 4, record.size() - 4);
            for (int i = 0; i < 4; ++i)
            {
                record[static_cast<size_t>(i)] = static_cast<char>((crc >> (8 * i)) & 0xff);
            }
            return record;
        }

        bool WriteAll(int fd, const char* data, size_t size)
        {
            while (size > 0)
            {
                const ssize_t n = ::write(fd, data, size);
                if (n < 0)
                {
                    if (errno == EINTR)
                    {
                        continue;
                    }
                    return false;
                }
                data += n;
                size -= static_cast<size_t>(n);
            }
            return true;
        }

        std::string ReadFile(const std::filesystem::path& file)
        {
            std::string out;
            const int fd = ::open(file.c_str(), O_RDONLY | O_CLOEXEC);
            if (fd < 0)
            {
                return out;
            }
            struct stat st{};
            if (::fstat(fd, &st) == 0 && st.st_size > 0)
            {
                out.resize(static_cast<size_t>(st.st_size));
                size_t at = 0;
                while (at < out.size())
                {
                    const ssize_t n = ::read(fd, out.data() + at, out.size() - at);
                    if (n < 0 && errno == EINTR)
                    {
                        continue;
                    }
                    if (n <= 0)
                    {
                        break;
                    }
                    at += static_cast<size_t>(n);
                }
                out.resize(at);
            }
            ::close(fd);
            return out;
        }

        void SyncDirectory(const std::filesystem::path& dir)
        {
            const int fd = ::open(dir.c_str(), O_RDONLY | O_DIRECTORY | O_CLOEXEC);
            if (fd >= 0)
            {
                ::fsync(fd);
                ::close(fd);
            }
        }

        std::filesystem::path TempOf(const std::filesystem::path& file)
        {
            return std::filesystem::path{file.string() + ".tmp"};
        }
    }

    Storage::Storage(std::filesystem::path file, size_t quotaBytes, uint64_t compactAt)
        : m_file{std::move(file)}
        , m_quota{quotaBytes}
        , m_compactAt{compactAt}
    {
        std::error_code ignored;
        std::filesystem::create_directories(m_file.parent_path(), ignored);
        std::filesystem::remove(TempOf(m_file), ignored); // a rewrite that never finished; the journal itself is still whole
        Load();
        m_syncThread = std::thread{[this] { SyncLoop(); }};
    }

    Storage::~Storage()
    {
        {
            std::scoped_lock lock{m_mutex};
            m_stop = true;
        }
        m_syncWake.notify_all();
        m_syncThread.join();
        if (m_fd >= 0)
        {
            ::fdatasync(m_fd);
            ::close(m_fd);
        }
    }

    void Storage::Load()
    {
        const std::string data = ReadFile(m_file);
        size_t good = 0;
        if (data.size() >= sizeof(Magic) && std::memcmp(data.data(), Magic, sizeof(Magic)) == 0)
        {
            good = sizeof(Magic);
            while (data.size() - good >= HeaderBytes)
            {
                const char* p = data.data() + good;
                const uint8_t flags = static_cast<uint8_t>(p[4]);
                const uint64_t keyBytes = Get32(p + 5), valueBytes = Get32(p + 9);
                const uint64_t size = HeaderBytes + keyBytes + valueBytes;
                if (size > data.size() - good || Crc32(p + 4, static_cast<size_t>(size) - 4) != Get32(p))
                {
                    break;
                }
                const std::u16string key = Decode(p + HeaderBytes, static_cast<size_t>(keyBytes), (flags & WideKey) != 0);
                switch (flags & OpMask)
                {
                    case OpSet:
                        m_values[key] = Value{std::string{p + HeaderBytes + keyBytes, static_cast<size_t>(valueBytes)}, (flags & WideValue) != 0};
                        break;
                    case OpRemove:
                        m_values.erase(key);
                        break;
                    case OpClear:
                        m_values.clear();
                        break;
                    default:
                        break; // written by a newer version: the CRC is right, so skipping it is safe
                }
                good += static_cast<size_t>(size);
                ++m_stats.records;
            }
        }
        m_stats.droppedBytes = data.size() - good;
        if (m_stats.droppedBytes > 0)
        {
            // Keep what is about to be cut off, in case somebody has to look at it.
            const int fd = ::open((m_file.string() + ".damaged").c_str(), O_WRONLY | O_CREAT | O_TRUNC | O_CLOEXEC, 0600);
            if (fd >= 0)
            {
                WriteAll(fd, data.data() + good, m_stats.droppedBytes);
                ::close(fd);
            }
        }
        for (const auto& [key, value] : m_values)
        {
            m_liveBytes += key.size() * 2 + value.bytes.size();
        }

        m_fd = ::open(m_file.c_str(), O_WRONLY | O_CREAT | O_APPEND | O_CLOEXEC, 0600);
        if (m_fd >= 0 && good < data.size() && ::ftruncate(m_fd, static_cast<off_t>(good)) != 0)
        {
            Compact(); // cannot cut the tail: write a fresh file instead
            return;
        }
        m_fileBytes = good;
        if (m_fd >= 0 && good == 0 && WriteAll(m_fd, Magic, sizeof(Magic)))
        {
            m_fileBytes = sizeof(Magic);
        }
    }

    bool Storage::Append(const std::string& record)
    {
        if (m_fd < 0)
        {
            return false;
        }
        if (!WriteAll(m_fd, record.data(), record.size()))
        {
            // Out of space: take the partial record back, or the records after it would be unreadable.
            [[maybe_unused]] const int ignored = ::ftruncate(m_fd, static_cast<off_t>(m_fileBytes));
            return false;
        }
        m_fileBytes += record.size();
        RequestSync();
        return true;
    }

    std::optional<std::u16string> Storage::Get(const std::u16string& key) const
    {
        std::scoped_lock lock{m_mutex};
        const auto it = m_values.find(key);
        if (it == m_values.end())
        {
            return std::nullopt;
        }
        return Decode(it->second.bytes.data(), it->second.bytes.size(), it->second.wide);
    }

    Storage::Result Storage::Set(const std::u16string& key, const std::u16string& value)
    {
        Value encoded;
        encoded.bytes = Encode(value, encoded.wide);
        std::scoped_lock lock{m_mutex};
        const auto it = m_values.find(key);
        if (it != m_values.end() && it->second.wide == encoded.wide && it->second.bytes == encoded.bytes)
        {
            return Result::Ok;
        }
        const size_t before = it == m_values.end() ? 0 : key.size() * 2 + it->second.bytes.size();
        const size_t after = key.size() * 2 + encoded.bytes.size();
        if (m_liveBytes - before + after > m_quota)
        {
            return Result::QuotaExceeded;
        }
        if (!Append(MakeRecord(OpSet, key, encoded.bytes, encoded.wide)))
        {
            return Result::IoError;
        }
        m_values[key] = std::move(encoded);
        m_liveBytes = m_liveBytes - before + after;
        CompactIfNeeded();
        return Result::Ok;
    }

    Storage::Result Storage::Remove(const std::u16string& key)
    {
        std::scoped_lock lock{m_mutex};
        const auto it = m_values.find(key);
        if (it == m_values.end())
        {
            return Result::Ok;
        }
        if (!Append(MakeRecord(OpRemove, key, {}, false)))
        {
            return Result::IoError;
        }
        m_liveBytes -= key.size() * 2 + it->second.bytes.size();
        m_values.erase(it);
        CompactIfNeeded();
        return Result::Ok;
    }

    Storage::Result Storage::Clear()
    {
        std::scoped_lock lock{m_mutex};
        if (m_values.empty())
        {
            return Result::Ok;
        }
        if (!Append(MakeRecord(OpClear, {}, {}, false)))
        {
            return Result::IoError;
        }
        m_values.clear();
        m_liveBytes = 0;
        CompactIfNeeded();
        return Result::Ok;
    }

    size_t Storage::Length() const
    {
        std::scoped_lock lock{m_mutex};
        return m_values.size();
    }

    std::optional<std::u16string> Storage::Key(size_t index) const
    {
        std::scoped_lock lock{m_mutex};
        if (index >= m_values.size())
        {
            return std::nullopt;
        }
        return std::next(m_values.begin(), static_cast<std::ptrdiff_t>(index))->first;
    }

    void Storage::CompactIfNeeded()
    {
        if (m_fileBytes > m_compactAt && m_fileBytes > 3 * static_cast<uint64_t>(m_liveBytes))
        {
            Compact();
        }
    }

    bool Storage::Compact()
    {
        const auto temp = TempOf(m_file);
        const int fd = ::open(temp.c_str(), O_WRONLY | O_CREAT | O_TRUNC | O_APPEND | O_CLOEXEC, 0600);
        if (fd < 0)
        {
            return false;
        }
        uint64_t written = sizeof(Magic);
        bool ok = WriteAll(fd, Magic, sizeof(Magic));
        for (auto it = m_values.begin(); ok && it != m_values.end(); ++it)
        {
            const std::string record = MakeRecord(OpSet, it->first, it->second.bytes, it->second.wide);
            ok = WriteAll(fd, record.data(), record.size());
            written += record.size();
        }
        ok = ok && ::fsync(fd) == 0 && ::rename(temp.c_str(), m_file.c_str()) == 0;
        if (!ok)
        {
            ::close(fd);
            ::unlink(temp.c_str());
            return false;
        }
        SyncDirectory(m_file.parent_path());
        if (m_fd >= 0)
        {
            ::close(m_fd);
        }
        m_fd = fd;
        m_fileBytes = written;
        ++m_stats.compactions;
        return true;
    }

    void Storage::RequestSync()
    {
        m_syncWanted = true;
        m_syncWake.notify_all();
    }

    void Storage::SyncLoop()
    {
        std::unique_lock lock{m_mutex};
        while (!m_stop)
        {
            m_syncWake.wait(lock, [this] { return m_syncWanted || m_stop; });
            if (m_stop)
            {
                break;
            }
            m_syncWake.wait_for(lock, std::chrono::milliseconds{250}, [this] { return m_stop; }); // gather a burst of writes into one sync
            m_syncWanted = false;
            const int fd = m_fd >= 0 ? ::dup(m_fd) : -1; // a rewrite may close m_fd meanwhile
            lock.unlock();
            if (fd >= 0)
            {
                ::fdatasync(fd);
                ::close(fd);
            }
            lock.lock();
        }
    }

    void Storage::Sync()
    {
        std::scoped_lock lock{m_mutex};
        if (m_fd >= 0)
        {
            ::fdatasync(m_fd);
        }
        m_syncWanted = false;
    }

    Storage::Stats Storage::GetStats() const
    {
        std::scoped_lock lock{m_mutex};
        Stats stats = m_stats;
        stats.fileBytes = m_fileBytes;
        return stats;
    }
}
