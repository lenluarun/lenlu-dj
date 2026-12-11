#include "../src/Library.h"
int main() {
  Library db(":memory:");
  db.remember({"Night Drive", "/first"});
  db.remember({"Night Drive", "/second"});
  db.remember({"Sunrise", "/first"});
  auto night = db.search("NIGHT");
  return night.size() != 1 || night.front().path != "/second" ||
         db.search("").size() != 2;
}
