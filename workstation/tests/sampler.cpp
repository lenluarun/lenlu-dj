#include "../src/Sampler.h"
#include "../src/Mixer.h"
int main() {
  Sampler sampler;
  Clip a{8, {{{.25f, .5f}, {.5f, .25f}}}};
  float l[8]{}, r[8]{};
  sampler.send({Sampler::replace, 0, &a});
  sampler.send({Sampler::once, 0});
  sampler.render(l, r, 5, 16);
  if (l[1] != .375f || l[2] != .5f || r[0] != .5f || l[4] != 0 ||
      sampler.playing(0))
    return 1;
  sampler.send({Sampler::replace, 8, &a});
  sampler.send({Sampler::loop, 8});
  sampler.send({Sampler::stutter, 0});
  sampler.render(l + 5, r + 5, 3, 8);
  if (l[5] != .5f || l[6] != .75f || l[7] != .5f || !sampler.playing(8))
    return 2;
  float *out[]{l, r};
  Mixer mixer;
  mixer.master = .5;
  mixer.route(out, 2, 6);
  if (l[6] != .375f || r[6] != .375f)
    return 3;
  sampler.send({Sampler::replace, 0, nullptr});
  sampler.send({Sampler::loop, 8});
  float x = 0, y = 0;
  sampler.render(&x, &y, 1, 8);
  if (x != .25f || sampler.playing(0) || !sampler.released(0, nullptr))
    return 4;
  sampler.send({Sampler::stopAll, 0});
  sampler.render(&x, &y, 1, 8);
  if (x != .25f || sampler.playing(8) || sampler.send({Sampler::once, 128}))
    return 5;
}
