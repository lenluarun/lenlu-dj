#pragma once
#include "Pads.h"
#include <memory>
#include <sqlite3.h>
#include <stdexcept>
#include <string>
#include <vector>

// Short-lived worker-thread connection to the local media catalogue.
class Library {
  struct Close {
    void operator()(sqlite3 *db) const { sqlite3_close(db); }
  };
  struct Finalize {
    void operator()(sqlite3_stmt *s) const { sqlite3_finalize(s); }
  };
  std::unique_ptr<sqlite3, Close> db;
  using Statement = std::unique_ptr<sqlite3_stmt, Finalize>;
  Statement prepare(const char *query) {
    sqlite3_stmt *ptr = nullptr;
    if (sqlite3_prepare_v2(db.get(), query, -1, &ptr, nullptr) != SQLITE_OK)
      throw std::runtime_error("Library query failed");
    return Statement(ptr);
  }
  static void bind(sqlite3_stmt *s, int index, const std::string &text) {
    if (sqlite3_bind_text(s, index, text.c_str(), -1, SQLITE_TRANSIENT) !=
        SQLITE_OK)
      throw std::runtime_error("Library field unavailable");
  }

public:
  struct Track {
    std::string title, path;
  };
  explicit Library(const std::string &filename) {
    sqlite3 *ptr = nullptr;
    auto result = sqlite3_open(filename.c_str(), &ptr);
    db.reset(ptr);
    if (result != SQLITE_OK)
      throw std::runtime_error("Library unavailable");
    sqlite3_busy_timeout(ptr, 2500);
    if (sqlite3_exec(
            ptr,
            "CREATE TABLE IF NOT EXISTS media(path TEXT PRIMARY KEY,title TEXT "
            "NOT NULL,opened INTEGER NOT NULL,loads INTEGER NOT NULL);"
            "CREATE TABLE IF NOT EXISTS pads(path TEXT NOT NULL,slot INTEGER "
            "NOT NULL CHECK(slot BETWEEN 0 AND 7),"
            "start REAL NOT NULL,stop REAL NOT NULL,PRIMARY KEY(path,slot))",
            nullptr, nullptr, nullptr) != SQLITE_OK)
      throw std::runtime_error("Library unavailable");
  }
  void store(const std::string &path, size_t index, Marker marker) {
    if (index >= 8)
      throw std::out_of_range("Pad index");
    auto s = prepare(marker.start < 0
                         ? "DELETE FROM pads WHERE path=?1 AND slot=?2"
                         : "INSERT OR REPLACE INTO pads VALUES(?1,?2,?3,?4)");
    bind(s.get(), 1, path);
    if (sqlite3_bind_int(s.get(), 2, int(index)) != SQLITE_OK ||
        (marker.start >= 0 &&
         (sqlite3_bind_double(s.get(), 3, marker.start) != SQLITE_OK ||
          sqlite3_bind_double(s.get(), 4, marker.end) != SQLITE_OK)) ||
        sqlite3_step(s.get()) != SQLITE_DONE)
      throw std::runtime_error("Could not save pad");
  }
  Pads::Bank pads(const std::string &path, double length) {
    Pads::Bank bank{};
    auto s = prepare("SELECT slot,start,stop FROM pads WHERE path=?1");
    bind(s.get(), 1, path);
    int result;
    while ((result = sqlite3_step(s.get())) == SQLITE_ROW) {
      auto i = size_t(sqlite3_column_int(s.get(), 0));
      Marker m{sqlite3_column_double(s.get(), 1),
               sqlite3_column_double(s.get(), 2)};
      if (i < bank.size() && m.valid(length))
        bank[i] = m;
    }
    if (result != SQLITE_DONE)
      throw std::runtime_error("Could not read pads");
    return bank;
  }
  void remember(const Track &track) {
    auto s = prepare(
        "INSERT INTO media VALUES(?1,?2,unixepoch(),1) ON CONFLICT(path) DO "
        "UPDATE SET title=excluded.title,opened=excluded.opened,loads=loads+1");
    bind(s.get(), 1, track.path);
    bind(s.get(), 2, track.title);
    if (sqlite3_step(s.get()) != SQLITE_DONE)
      throw std::runtime_error("Could not save track");
  }
  std::vector<Track> search(const std::string &term) {
    auto s = prepare(
        "SELECT title,path FROM media WHERE instr(lower(title),lower(?1))>0 "
        "ORDER BY opened DESC,title LIMIT 200");
    bind(s.get(), 1, term);
    std::vector<Track> tracks;
    int result;
    while ((result = sqlite3_step(s.get())) == SQLITE_ROW)
      tracks.push_back(
          {reinterpret_cast<const char *>(sqlite3_column_text(s.get(), 0)),
           reinterpret_cast<const char *>(sqlite3_column_text(s.get(), 1))});
    if (result != SQLITE_DONE)
      throw std::runtime_error("Could not read tracks");
    return tracks;
  }
};
