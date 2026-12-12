#pragma once
#include <algorithm>
#include <array>
#include <cmath>
#include <string>
#include <vector>

// Estimate a beat period from a 100 Hz onset-strength envelope, using
// normalized autocorrelation.
inline double estimateTempo(const std::vector<double> &onset) {
  if (onset.size() < 400)
    return 0;
  double best = .16;
  int period = 0;
  for (int lag = 30; lag <= 100; ++lag) {
    double cross = 0, left = 0, right = 0;
    for (size_t i = static_cast<size_t>(lag); i < onset.size(); ++i) {
      const auto a = onset[i], b = onset[i - lag];
      cross += a * b;
      left += a * a;
      right += b * b;
    }
    const auto score = cross / std::sqrt(left * right + 1.e-20);
    if (score > best + 1.e-6) {
      best = score;
      period = lag;
    }
  }
  return period ? 6000. / period : 0.;
}

// Accumulate equal-tempered pitch classes across short Hann-windowed excerpts.
// Compare the centered chroma to the 24 Krumhansl-Schmuckler key profiles.
class KeyAnalyzer {
  std::array<double, 12> chroma{};

public:
  void add(const float *samples, int size, double rate) {
    if (size < 2 || rate <= 0)
      return;
    std::vector<double> window(size);
    for (int i = 0; i < size; ++i)
      window[i] =
          samples[i] * (.5 - .5 * std::cos(6.283185307179586 * i / (size - 1)));
    for (int midi = 36; midi < 84; ++midi) {
      double f = 440. * std::exp2((midi - 69) / 12.);
      if (f >= rate * .5)
        break;
      const double coeff = 2 * std::cos(6.283185307179586 * f / rate);
      double a = 0, b = 0;
      for (auto x : window) {
        const double y = x + coeff * a - b;
        b = a;
        a = y;
      }
      chroma[midi % 12] +=
          std::sqrt(std::max(0., a * a + b * b - coeff * a * b)) / size;
    }
  }
  std::string label() const {
    static constexpr double profiles[2][12] = {
        {6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29,
         2.88},
        {6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34,
         3.17}};
    static constexpr const char *names[] = {"C",  "Db", "D",  "Eb", "E",  "F",
                                            "F#", "G",  "Ab", "A",  "Bb", "B"};
    double best = .45, avg = 0;
    for (double x : chroma)
      avg += x / 12;
    if (avg < .00001)
      return "";
    std::string result;
    for (int minor = 0; minor < 2; ++minor) {
      double mean = 0;
      for (double x : profiles[minor])
        mean += x / 12;
      for (int root = 0; root < 12; ++root) {
        double xy = 0, xx = 0, yy = 0;
        for (int k = 0; k < 12; ++k) {
          double x = chroma[(root + k) % 12] - avg,
                 y = profiles[minor][k] - mean;
          xx += x * x;
          yy += y * y;
          xy += x * y;
        }
        double score = xy / std::sqrt(xx * yy + 1.e-20);
        if (score > best) {
          best = score;
          const int wheel = (7 + 7 * (root + minor * 3)) % 12;
          result = std::string(names[root]) + (minor ? "m " : " ") +
                   std::to_string(1 + wheel) + (minor ? "A" : "B") + " / " +
                   std::to_string(1 + (wheel + 5) % 12) + (minor ? "m" : "d");
        }
      }
    }
    return result;
  }
};
