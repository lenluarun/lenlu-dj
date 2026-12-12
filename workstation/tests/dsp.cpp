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
  for (int minor = 0; minor < 2; ++minor) {
    KeyAnalyzer keys;
    std::vector<float> notes(12000);
    keys.add(notes.data(), int(notes.size()), 48000);
    if (!keys.label().empty())
      return 5;
    for (auto i : {0, minor ? 3 : 4, 7}) {
      double freq = 440 * std::exp2(((minor ? 57 : 60) + i - 69) / 12.);
      for (int n = 0; n < int(notes.size()); ++n)
        notes[n] += float((i == 0 ? 1. : .7) *
                          std::sin(6.283185307179586 * freq * n / 48000));
    }
    keys.add(notes.data(), int(notes.size()), 48000);
    if (keys.label() != (minor ? "Am 8A / 1m" : "C 8B / 1d"))
      return 6;
  }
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
  ch.wet = 0;
  ch.setFilter(1);
  for (int n = 0; n < 1000; ++n) {
    float l = 1, r = 1;
    ch.process(l, r, 120.);
    if (n > 900 && std::abs(l) > .0001)
      return 7;
  }
  ch.setFilter(-1);
  for (int n = 0; n < 1000; ++n) {
    float l = n % 2 ? 1 : -1, r = l;
    ch.process(l, r, 120.);
    if (n > 900 && std::abs(l) > .01)
      return 8;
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
