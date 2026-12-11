#include "../src/Channel.h"
#include <chrono>
#include <cstdio>
#include <cstdlib>
#include <new>

// Test-only allocation fence for the processing thread.
thread_local bool rendering = false;
void *operator new(std::size_t size) {
  if (rendering)
    std::abort();
  if (auto p = std::malloc(size ? size : 1))
    return p;
  throw std::bad_alloc();
}
void operator delete(void *p) noexcept { std::free(p); }
void operator delete(void *p, std::size_t) noexcept { std::free(p); }
void *operator new[](std::size_t size) { return ::operator new(size); }
void operator delete[](void *p) noexcept { std::free(p); }
void operator delete[](void *p, std::size_t) noexcept { std::free(p); }

int main() {
  constexpr int count = 2400, block = 256;
  std::array<Channel, 4> channels;
  for (auto &ch : channels) {
    ch.prepare(48000);
    ch.wet = .4f;
  }
  std::vector<double> times(count);
  double checksum = 0;
  for (int b = 0; b < count; ++b) {
    auto start = std::chrono::steady_clock::now();
    rendering = true;
    for (int n = 0; n < block; ++n)
      for (auto &ch : channels) {
        float l = ((n + b) % 61 == 0) ? .5f : 0.f, r = l;
        ch.process(l, r, 128);
        checksum += l + r;
      }
    rendering = false;
    times[b] = std::chrono::duration<double, std::micro>(
                   std::chrono::steady_clock::now() - start)
                   .count();
  }
  std::sort(times.begin(), times.end());
  std::printf("Four-channel DSP, 48 kHz / 256 frames: p50 %.2f us, p99 %.2f "
              "us, max %.2f us\n",
              times[count / 2], times[count * 99 / 100], times.back());
  return std::isfinite(checksum) && checksum > 0 ? 0 : 1;
}
