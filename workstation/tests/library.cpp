#include "../src/Library.h"
int main() {
  Library db(":memory:");
  db.remember({"Night Drive", "/first"});
  db.remember({"Night Drive", "/second"});
  db.remember({"Sunrise", "/first"});
  Pads pads;
  for (size_t i = 0; i < 8; ++i) {
    pads.write(i, {i * 10., i % 2 ? i * 10. + 5. : 0.});
    db.store("/first", i, pads.bank[i]);
  }
  auto saved = db.pads("/first", 80);
  for (size_t i = 0; i < 8; ++i)
    if (saved[i].start != pads.bank[i].start ||
        saved[i].end != pads.bank[i].end)
      return 2;
  if (db.pads("/second", 80)[3].start >= 0 ||
      db.pads("/first", 74)[7].start >= 0)
    return 3;
  db.store("/first", 3, {});
  if (db.pads("/first", 80)[3].start >= 0)
    return 4;
  size_t index = 0;
  if (!pads.step(false, index) || index != 7 || pads.bank[7].start >= 0 ||
      !pads.step(true, index) || pads.bank[7].end != 75)
    return 5;
  for (int i = 0; i < 50; ++i)
    pads.write(2, {double(i), 0});
  for (int i = 0; i < 32; ++i)
    if (!pads.step(false, index))
      return 6;
  if (pads.step(false, index) || pads.bank[2].start != 17)
    return 7;
  pads.write(2, {10., 0});
  if (pads.step(true, index))
    return 8;
  auto night = db.search("NIGHT");
  return night.size() != 1 || night.front().path != "/second" ||
         db.search("").size() != 2;
}
