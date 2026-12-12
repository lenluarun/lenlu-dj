#pragma once
#include <algorithm>
#include <cmath>

// Channel assignment is independent of the physical deck order.
struct Mixer {
  enum Side { left, right, thru };
  enum Curve { power, smooth, sharp };
  double cross = .5, cueMix = 0., master = .85, booth = .75;
  Curve curve = power;
  bool split = false;
  float gain(Side side) const noexcept {
    if (side == thru)
      return 1;
    double x = std::clamp(side == left ? 1. - cross : cross, 0., 1.);
    if (curve == sharp)
      return float(std::min(1., x * 12.5));
    if (curve == smooth)
      return float(x * x * (3. - 2. * x));
    return float(std::sin(x * 1.5707963267948966));
  }
  void prepare(double rate) noexcept {
    release = float(1. - std::exp(-1. / (.08 * rate)));
    envelope = 1;
  }
  void route(float *const *out, int count, int frame) noexcept {
    if (count < 2 || !out[0] || !out[1])
      return;
    // Stereo-linked instantaneous peak protection with 80 ms release.
    float l = out[0][frame], r = out[1][frame];
    if (!std::isfinite(l) || !std::isfinite(r))
      l = r = 0;
    auto peak = std::max(std::abs(l), std::abs(r));
    envelope = std::min(envelope + (1 - envelope) * release,
                        1.f / std::max(1.f, peak));
    l *= envelope;
    r *= envelope;
    if (count >= 6 && out[4] && out[5]) {
      out[4][frame] = l * float(booth);
      out[5][frame] = r * float(booth);
    }
    if (count >= 4 && out[2] && out[3]) {
      const float a = out[2][frame], b = out[3][frame];
      out[2][frame] =
          split ? .5f * (a + b) : float(a * (1. - cueMix) + l * cueMix);
      out[3][frame] =
          split ? .5f * (l + r) : float(b * (1. - cueMix) + r * cueMix);
    }
    out[0][frame] = l * float(master);
    out[1][frame] = r * float(master);
  }

private:
  float envelope = 1, release = .00026f;
};
