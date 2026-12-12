#pragma once
#include "Engine.h"
#include <vector>

// Decoded short samples are immutable until the callback releases them.
struct Clip {
  double rate = 0;
  std::array<std::vector<float>, 2> audio;
  size_t size() const noexcept { return audio[0].size(); }
};

// Eight pads per bank, with fixed polyphony to bound callback work.
class Sampler {
public:
  static constexpr size_t slots = 128;
  enum Action { replace, once, loop, stop, stutter, stopAll };
  struct Command {
    Action action;
    size_t pad;
    const Clip *clip = nullptr;
  };
  bool send(Command c) noexcept { return c.pad < slots && queue.push(c); }
  bool released(size_t pad, const Clip *current) const noexcept {
    return active[pad].load() == current;
  }
  bool playing(size_t pad) const noexcept { return lit[pad].load(); }
  Sampler() {
    for (auto &p : active)
      p.store(nullptr);
    for (auto &p : lit)
      p.store(false);
  }
  void render(float *l, float *r, int frames, double rate) noexcept {
    Command c;
    while (queue.pop(c))
      apply(c);
    for (auto &v : voices) {
      if (!v.clip)
        continue;
      auto &clip = *v.clip;
      const double step = clip.rate / rate;
      const auto end =
          v.mode == stutter
              ? std::min(clip.size(), size_t(std::max(1., clip.rate * .125)))
              : clip.size();
      for (int i = 0; i < frames; ++i) {
        const auto at = size_t(v.position);
        const auto next = at + 1 < end ? at + 1 : (v.mode == once ? at : 0);
        auto sample = [&](size_t ch) {
          const auto &a = clip.audio[ch];
          return a[at] + float(v.position - at) * (a[next] - a[at]);
        };
        l[i] += sample(0);
        r[i] += sample(1);
        v.position += step;
        if (v.position >= end) {
          if (v.mode == once) {
            halt(v);
            break;
          }
          v.position = std::fmod(v.position, double(end));
        }
      }
    }
  }

private:
  struct Voice {
    const Clip *clip = nullptr;
    size_t pad = 0;
    Action mode = once;
    double position = 0;
  };
  std::array<Voice, 16> voices{};
  size_t steal = 0;
  std::array<std::atomic<const Clip *>, slots> active{};
  std::array<std::atomic<bool>, slots> lit{};
  Mailbox<Command, 256> queue;
  void halt(Voice &v) noexcept {
    if (v.clip)
      lit[v.pad].store(false);
    v = {};
  }
  void apply(Command c) noexcept {
    for (auto &v : voices)
      if (c.action == stopAll || (v.clip && v.pad == c.pad))
        halt(v);
    if (c.action == replace) {
      active[c.pad].store(c.clip);
      return;
    }
    if (c.action == stop || c.action == stopAll)
      return;
    auto *clip = active[c.pad].load();
    if (!clip || !clip->size() || clip->size() != clip->audio[1].size() ||
        clip->rate <= 0)
      return;
    auto *slot = freeVoice();
    if (!slot) {
      slot = &voices[steal++ % voices.size()];
      halt(*slot);
    }
    *slot = {clip, c.pad, c.action, 0};
    lit[c.pad].store(true);
  }
  Voice *freeVoice() noexcept {
    for (auto &v : voices)
      if (!v.clip)
        return &v;
    return nullptr;
  }
};
