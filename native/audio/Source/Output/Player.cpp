#include "Player.h"

#include <algorithm>
#include <cstdlib>
#include <vector>

namespace nva
{
    namespace
    {
        std::mutex g_playersMutex;
        std::vector<Player*> g_players;
        bool g_paused{false};
    }

    Player::Player()
    {
        // For tests on machines without sound: NEON_AUDIO_NULL=1 skips the device.
        const bool noDevice = std::getenv("NEON_AUDIO_NULL") != nullptr;
        m_output = noDevice ? nullptr : Output::openDevice(0);
        if (!m_output)
        {
            m_output = Output::openNull(0);
            m_standIn = !noDevice;
        }
        m_context = std::make_unique<Context>(m_output->sampleRate());
        std::lock_guard<std::mutex> players{g_playersMutex};
        g_players.push_back(this);
        m_hostPaused = g_paused;
        std::lock_guard<std::mutex> lock{m_mutex};
        update();
    }

    Player::~Player()
    {
        {
            std::lock_guard<std::mutex> players{g_playersMutex};
            g_players.erase(std::remove(g_players.begin(), g_players.end(), this), g_players.end());
        }
        close();
    }

    void Player::update()
    {
        const bool run = m_wanted && !m_hostPaused && !m_closed;
        if (run && !m_started && m_output)
        {
            m_started = m_output->start(*this);
        }
        else if (!run && m_started)
        {
            m_output->stop();
            m_started = false;
        }
        m_running.store(m_wanted && !m_closed && (m_started || m_hostPaused), std::memory_order_release);
    }

    void Player::resume()
    {
        std::lock_guard<std::mutex> lock{m_mutex};
        m_wanted = true;
        update();
    }

    void Player::suspend()
    {
        std::lock_guard<std::mutex> lock{m_mutex};
        m_wanted = false;
        update();
    }

    void Player::close()
    {
        std::lock_guard<std::mutex> lock{m_mutex};
        m_closed = true;
        update();
        m_output.reset();
    }

    void Player::setHostPaused(bool paused)
    {
        std::lock_guard<std::mutex> lock{m_mutex};
        m_hostPaused = paused;
        update();
    }

    void Player::setAllPaused(bool paused)
    {
        std::lock_guard<std::mutex> players{g_playersMutex};
        g_paused = paused;
        for (Player* p : g_players)
        {
            p->setHostPaused(paused);
        }
    }

    void Player::maintain()
    {
        std::lock_guard<std::mutex> lock{m_mutex};
        if (m_closed || !m_output || !(m_output->lost() || m_standIn) || m_untilRetry-- > 0)
        {
            return;
        }
#if defined(__ANDROID__)
        if (auto device = Output::openDevice(m_context->sampleRate()))
        {
            if (m_started)
            {
                m_output->stop();
                m_started = false;
            }
            m_output = std::move(device);   // same sample rate as before: the context cannot change its rate
            m_standIn = false;
            m_untilRetry = 0;
            update();
            return;
        }
#endif
        m_untilRetry = 50;
    }

    double Player::latency()
    {
        std::lock_guard<std::mutex> lock{m_mutex};
        return m_output ? m_output->latency() : 0;
    }

    const char* Player::outputName()
    {
        std::lock_guard<std::mutex> lock{m_mutex};
        return m_output ? m_output->name() : "closed";
    }

    void Player::onRender(float* out, int frames)
    {
        while (frames > 0)
        {
            if (m_used == kQuantum)
            {
                m_context->render(m_left, m_right);
                m_used = 0;
            }
            const int n = std::min(frames, kQuantum - m_used);
            for (int i = 0; i < n; i++)
            {
                out[2 * i] = std::min(std::max(m_left[m_used + i], -1.0f), 1.0f);
                out[2 * i + 1] = std::min(std::max(m_right[m_used + i], -1.0f), 1.0f);
            }
            out += 2 * n;
            m_used += n;
            frames -= n;
        }
    }
}
