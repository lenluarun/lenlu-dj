#pragma once
#include <algorithm>
#include <array>
#include <cmath>
#include <vector>

// Fixed-state three-band crossover EQ and tempo delay for one stereo channel.
class Channel {
public:
  void prepare(double sampleRate) {
    rate = sampleRate;
    bassCoeff = float(1 - std::exp(-6.2831853 * 250 / rate));
    trebleCoeff = float(1 - std::exp(-6.2831853 * 3200 / rate));
    delay.assign(static_cast<size_t>(std::ceil(rate * 2)) * 2, 0);
    offset = 0;
    low = {};
    smooth = {};
  }
  void process(float &l, float &r, double bpm) noexcept {
    float samples[]{l, r};
    const size_t frames = delay.size() / 2;
    const auto tap = std::min(frames - 1, static_cast<size_t>(rate * 30 / bpm));
    const auto read = (offset + frames - tap) % frames;
    for (size_t ch = 0; ch < 2; ++ch) {
      const float x = samples[ch];
      low[ch] += bassCoeff * (x - low[ch]);
      smooth[ch] += trebleCoeff * (x - smooth[ch]);
      float mixed = low[ch] * gain[0] + (smooth[ch] - low[ch]) * gain[1] +
                    (x - smooth[ch]) * gain[2];
      const float echo = delay[read * 2 + ch];
      delay[offset * 2 + ch] = mixed + echo * 0.42f;
      samples[ch] = mixed + wet * echo;
    }
    offset = (offset + 1) % frames;
    l = samples[0];
    r = samples[1];
  }
  std::array<float, 3> gain{{1, 1, 1}};
  float wet = 0;

private:
  double rate = 48000;
  float bassCoeff{}, trebleCoeff{};
  std::array<float, 2> low{}, smooth{};
  std::vector<float> delay;
  size_t offset{};
};
