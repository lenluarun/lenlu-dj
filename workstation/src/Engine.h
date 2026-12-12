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
  std::atomic<int64_t> wanted{0}, wrap{-1};
  template <class Read> void fill(Read read) {
    auto preload = [&read](auto &bank, int64_t position) {
      if (position < 0)
        return;
      const auto first = position / frames;
      for (int offset : {0, 1, -1, 2}) {
        auto page = first + offset;
        if (page < 0)
          continue;
        auto &slot = bank[static_cast<size_t>(page) % bank.size()];
        if (slot.key.load() == page || slot.busy.exchange(true))
          continue;
        read(page * frames, slot.samples);
        slot.key.store(page);
        slot.busy.store(false);
      }
    };
    preload(slots, wanted.load());
    // A long loop may wrap to a page that aliases the current slot.
    preload(boundary, wrap.load());
  }
  bool sample(int64_t pos, float &l, float &r) noexcept {
    if (pos < 0)
      return false;
    const auto page = pos / frames;
    auto fetch = [&](auto &bank) {
      auto &slot = bank[static_cast<size_t>(page) % bank.size()];
      if (slot.key.load() != page)
        return false;
      if (slot.busy.exchange(true))
        return false;
      const bool valid = slot.key.load() == page;
      if (valid) {
        l = slot.samples[0][pos % frames];
        r = slot.samples[1][pos % frames];
      }
      slot.busy.store(false);
      return valid;
    };
    return fetch(slots) || fetch(boundary);
  }

private:
  struct Slot {
    std::atomic<bool> busy{false};
    std::atomic<int64_t> key{-1};
    Page samples{};
  };
  std::array<Slot, 8> slots{};
  std::array<Slot, 4> boundary{};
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
