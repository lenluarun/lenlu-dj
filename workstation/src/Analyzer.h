#pragma once
#include <algorithm>
#include <cmath>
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
