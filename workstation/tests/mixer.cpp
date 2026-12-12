#include "../src/Mixer.h"
#include <array>
int main() {
  Mixer m;
  for (auto curve : {Mixer::smooth, Mixer::power, Mixer::sharp}) {
    m.curve = curve;
    for (int i = 0; i <= 100; ++i) {
      m.cross = i * .01;
      auto a = m.gain(Mixer::left), b = m.gain(Mixer::right);
      if (a < 0 || b < 0 || a > 1 || b > 1 || m.gain(Mixer::thru) != 1)
        return 1;
      if (curve == Mixer::power && std::abs(a * a + b * b - 1) > 1.e-5)
        return 2;
    }
    if (m.gain(Mixer::left) != 0 || m.gain(Mixer::right) != 1)
      return 3;
  }
  float frame[6] = {.5f, -.25f, 1, 0, 0, 0};
  float *outputs[6];
  for (int i = 0; i < 6; ++i)
    outputs[i] = frame + i;
  m.master = 0;
  m.booth = .5;
  m.route(outputs, 6, 0);
  if (frame[0] != 0 || frame[1] != 0 || frame[2] != 1 || frame[3] != 0 ||
      frame[4] != .25f || frame[5] != -.125f)
    return 4;
  frame[0] = .5f;
  frame[1] = .25f;
  m.split = true;
  m.route(outputs, 4, 0);
  if (frame[2] != .5f || frame[3] != .375f)
    return 5;
  frame[0] = 1;
  frame[1] = 0;
  m.split = false;
  m.cueMix = .5;
  m.route(outputs, 4, 0);
  Mixer loud;
  loud.prepare(48000);
  loud.master = 1;
  float a = 4, b = -2;
  float *stereo[]{&a, &b};
  loud.route(stereo, 2, 0);
  if (a != 1 || b != -.5f)
    return 6;
  for (int n = 0; n < 48000; ++n) {
    a = b = .5f;
    loud.route(stereo, 2, 0);
    if (a != b || a > .5f)
      return 7;
  }
  if (a < .499f)
    return 8;
  return frame[2] != .75f || frame[3] != .1875f;
}
