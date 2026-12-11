#pragma once
#include <algorithm>
#include <array>
#include <atomic>
#include <cmath>
#include <cstdint>

// A page belongs exclusively to the worker or the render callback until
// released.
class StreamCache {
public:
  static constexpr int frames = 4096;
  using Page = std::array<std::array<float, frames>, 2>;
  std::atomic<int64_t> wanted{0};
  template <class Read> void fill(Read read) {
    const auto first = wanted.load(std::memory_order_relaxed) / frames;
    for (int offset : {0, 1, -1, 2}) {
      auto page = first + offset;
      if (page < 0)
        continue;
      auto &slot = slots[static_cast<size_t>(page) % slots.size()];
      if (slot.key.load() == page || slot.busy.exchange(true))
        continue;
      read(page * frames, slot.samples);
      slot.key.store(page);
      slot.busy.store(false);
    }
  }
  bool sample(int64_t pos, float &l, float &r) noexcept {
    const auto page = pos / frames;
    auto &slot = slots[static_cast<size_t>(page) % slots.size()];
    if (slot.busy.exchange(true))
      return false;
    const bool valid = slot.key.load() == page;
    if (valid) {
      l = slot.samples[0][pos % frames];
      r = slot.samples[1][pos % frames];
    }
    slot.busy.store(false);
    return valid;
  }

private:
  struct Slot {
    std::atomic<bool> busy{false};
    std::atomic<int64_t> key{-1};
    Page samples{};
  };
  std::array<Slot, 8> slots{};
};
static_assert(std::atomic<int64_t>::is_always_lock_free &&
              std::atomic<bool>::is_always_lock_free);

// Beat locations use source-sample coordinates, independent of the output
// device rate.
struct BeatGrid {
  double rate = 48000, bpm = 120, origin = 0;
  double beat() const { return rate * 60 / bpm; }
  double snap(double frame) const {
    return origin + std::round((frame - origin) / beat()) * beat();
  }
};

// Commands are produced by the message thread and consumed once at block
// boundaries.
template <class T, size_t N> class Mailbox {
  std::array<T, N> data{};
  std::atomic<size_t> head{0}, tail{0};

public:
  bool push(T value) noexcept {
    auto h = head.load();
    auto next = (h + 1) % N;
    if (next == tail.load())
      return false;
    data[h] = value;
    head.store(next);
    return true;
  }
  bool pop(T &value) noexcept {
    auto t = tail.load();
    if (t == head.load())
      return false;
    value = data[t];
    tail.store((t + 1) % N);
    return true;
  }
};
