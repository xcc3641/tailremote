#pragma once
#include <atomic>
#include <cstddef>
#include <cstdint>
#include <functional>
#include <thread>

namespace tv {
class Loopback {
public:
    using PacketCallback = std::function<void(const uint8_t* opusData, size_t len, uint32_t rtpTs48k)>;

    ~Loopback() { stop(); }
    bool start(PacketCallback onPacket);
    void stop();
    bool running() const { return running_.load(std::memory_order_relaxed); }

    // Diagnostics: stage 0=idle 1=opening 2=capturing 3=open-failed.
    struct Stats { int stage; uint64_t packets, silent, frames; const char* errOp; long errHr; };
    Stats stats() const {
        return {stage_.load(), packets_.load(), silent_.load(), frames_.load(), errOp_.load(), errHr_.load()};
    }

private:
    std::atomic_int stage_{0};
    std::atomic<uint64_t> packets_{0}, silent_{0}, frames_{0};
    std::atomic<const char*> errOp_{nullptr};
    std::atomic<long> errHr_{0};
    std::jthread thread_;
    std::atomic_bool running_{false};
};
} // namespace tv
