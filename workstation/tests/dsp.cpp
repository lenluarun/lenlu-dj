#include "../src/Analyzer.h"
#include "../src/Channel.h"
#include "../src/Effects.h"
int main() {
  std::vector<double> clicks(2000);
  if (estimateTempo(clicks) != 0)
    return 1;
  for (size_t i = 0; i < clicks.size(); i += 50)
    clicks[i] = 1;
  if (estimateTempo(clicks) != 120)
    return 2;
  Channel ch;
  ch.prepare(48000);
  ch.wet = .5f;
  for (int i = 0; i < 12001; ++i) {
    float l = (i == 0) ? 1.f : 0.f, r = l;
    ch.process(l, r, 120.);
    const float expected = i == 0 ? 1.f : i == 12000 ? .5f : 0.f;
    if (std::abs(l - expected) > 1.e-5f || std::abs(r - expected) > 1.e-5f)
      return 3;
  }
  EffectRack rack;
  rack.prepare(48000);
  for (size_t i = 0; i < 7; ++i)
    rack.toggle(i);
  for (int n = 0; n < 96000; ++n) {
    float l = float(std::sin(n * .01)), r = l;
    rack.process(l, r, 120);
    if (!std::isfinite(l) || !std::isfinite(r))
      return 4;
  }
}
