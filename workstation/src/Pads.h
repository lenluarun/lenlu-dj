#pragma once
#include <array>
#include <cmath>
#include <cstddef>

// Track coordinates are in source frames. A zero end denotes a simple cue.
struct Marker {
  double start = -1, end = 0;
  bool valid(double length) const noexcept {
    return start >= 0 && start < length &&
           (end == 0 || (end > start && end <= length));
  }
};

// Keep undo and redo bounded and allocation-free in the render callback.
struct Pads {
  using Bank = std::array<Marker, 8>;
  Bank bank{};
  struct Edit {
    size_t index{};
    Marker before{}, after{};
  };
  std::array<Edit, 32> history{};
  size_t cursor = 0, count = 0;
  void write(size_t index, Marker marker) noexcept {
    if (cursor == history.size()) {
      for (size_t i = 1; i < cursor; ++i)
        history[i - 1] = history[i];
      --cursor;
    }
    history[cursor++] = {index, bank[index], marker};
    count = cursor;
    bank[index] = marker;
  }
  bool step(bool forward, size_t &index) noexcept {
    if (forward ? cursor == count : cursor == 0)
      return false;
    const auto &edit = history[forward ? cursor++ : --cursor];
    index = edit.index;
    bank[index] = forward ? edit.after : edit.before;
    return true;
  }
};
