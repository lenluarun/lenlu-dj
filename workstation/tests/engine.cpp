#include "../src/Engine.h"
#include <cstdlib>
int main() {
  Mailbox<int, 3> q;
  int value = 0;
  if (!q.push(2) || !q.push(3) || q.push(4) || !q.pop(value) || value != 2 ||
      !q.push(4) || !q.pop(value) || value != 3 || !q.pop(value) ||
      value != 4 || q.pop(value))
    return EXIT_FAILURE;
  BeatGrid g;
  if (g.snap(13000) != 24000 || g.snap(11000) != 0)
    return EXIT_FAILURE;
  StreamCache cache;
  float l = 0, r = 0;
  auto read = [](int64_t start, StreamCache::Page &p) {
    p[0].fill(float(start));
    p[1].fill(1);
  };
  if (cache.sample(0, l, r))
    return EXIT_FAILURE;
  cache.fill(read);
  if (!cache.sample(4098, l, r) || l != 4096 || r != 1)
    return EXIT_FAILURE;
  cache.wanted = 4096 * 16;
  cache.fill(read);
  if (cache.sample(0, l, r) || !cache.sample(4096 * 16, l, r))
    return EXIT_FAILURE;
  cache.wrap = 0;
  cache.fill(read);
  if (!cache.sample(0, l, r) || l != 0 || !cache.sample(4096 * 16, l, r) ||
      l != 4096 * 16 || cache.sample(-1, l, r))
    return EXIT_FAILURE;
}
