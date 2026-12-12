#pragma once
#include <algorithm>
#include <array>
#include <cmath>
#include <vector>

// A processor owns its delay state. All storage is allocated before rendering.
class Effect {
public:
  virtual ~Effect() = default;
  virtual void prepare(double sampleRate) = 0;
  virtual void process(float &left, float &right, double bpm) noexcept = 0;
};

enum class EffectType { Flanger, Phaser, Crusher, Gate, Sweep, Reverb, Roll };

// These processors share a bounded delay line per slot so the performer can
// switch algorithms in a block.
class BeatEffect final : public Effect {
public:
  explicit BeatEffect(EffectType type) : kind(type) {}
  void prepare(double sampleRate) override {
    rate = sampleRate;
    line.assign(static_cast<size_t>(rate * 2.0) + 1, {});
    cursor = 0;
    phase = 0;
    states = {};
  }
  void process(float &left, float &right, double bpm) noexcept override {
    const double beat = rate * 60. / std::clamp(bpm, 20., 400.);
    const auto mod = float(.5 - .5 * std::cos(6.283185307 * phase));
    float values[]{left, right};
    for (size_t ch = 0; ch < 2; ++ch) {
      float x = values[ch], y = x;
      auto &state = states[ch];
      switch (kind) {
      case EffectType::Flanger: {
        auto t = tap(rate * (.001 + .004 * mod), ch);
        y = .65f * x + .65f * t;
        line[cursor][ch] = x + .45f * t;
        break;
      }
      case EffectType::Phaser: {
        float a = .15f + .7f * mod;
        float u = x;
        for (auto &z : state) {
          const float v = -a * u + z;
          z = u + a * v;
          u = v;
        }
        y = .5f * (x + u);
        break;
      }
      case EffectType::Crusher:
        y = std::round(x * 24.f) / 24.f;
        break;
      case EffectType::Gate: {
        float target = phase < .5 ? 1.f : 0.f;
        state[0] += .02f * (target - state[0]);
        y = x * state[0];
        break;
      }
      case EffectType::Sweep: {
        float a = .015f + .5f * mod;
        state[0] += a * (x - state[0]);
        y = state[0];
        break;
      }
      case EffectType::Reverb: {
        float a = tap(rate * (ch ? .037 : .031), ch), b = tap(rate * .071, ch);
        line[cursor][ch] = x + .48f * a + .27f * b;
        y = .3f * x + .4f * (a + b);
        break;
      }
      case EffectType::Roll: {
        auto offset = static_cast<size_t>(phase * beat * .25);
        offset = std::min(offset, line.size() - 1);
        if (capture)
          line[offset][ch] = x;
        y = line[offset][ch];
        break;
      }
      }
      values[ch] = x + wet * (y - x);
    }
    left = values[0];
    right = values[1];
    cursor = (cursor + 1) % line.size();
    phase += (kind == EffectType::Roll ? 4. : 1.) / beat;
    if (phase >= 1.) {
      phase -= 1.;
      capture = false;
    }
  }
  void retrigger() {
    phase = 0;
    capture = true;
  }
  float wet = .5f;

private:
  float tap(double delay, size_t ch) const noexcept {
    auto n = std::clamp<size_t>(static_cast<size_t>(delay), 1, line.size() - 1);
    return line[(cursor + line.size() - n) % line.size()][ch];
  }
  EffectType kind;
  double rate = 48000, phase = 0;
  bool capture = true;
  size_t cursor = 0;
  std::array<std::array<float, 4>, 2> states{};
  std::vector<std::array<float, 2>> line;
};

// Seven independent enable switches form an ordered insert chain.
class EffectRack {
public:
  void prepare(double rate) {
    for (auto &e : effects)
      e.prepare(rate);
  }
  void toggle(size_t i) {
    if (i < effects.size()) {
      enabled[i] = !enabled[i];
      if (enabled[i])
        effects[i].retrigger();
    }
  }
  void setWet(float value) {
    for (auto &e : effects)
      e.wet = value;
  }
  void process(float &l, float &r, double bpm) noexcept {
    for (size_t i = 0; i < effects.size(); ++i)
      if (enabled[i])
        effects[i].process(l, r, bpm);
  }

private:
  std::array<bool, 7> enabled{};
  std::array<BeatEffect, 7> effects{
      {BeatEffect(EffectType::Flanger), BeatEffect(EffectType::Phaser),
       BeatEffect(EffectType::Crusher), BeatEffect(EffectType::Gate),
       BeatEffect(EffectType::Sweep), BeatEffect(EffectType::Reverb),
       BeatEffect(EffectType::Roll)}};
};
