PRAGMA foreign_keys = ON;
BEGIN IMMEDIATE;
CREATE TABLE track (
    id INTEGER PRIMARY KEY,
    sha256 BLOB UNIQUE NOT NULL CHECK(length(sha256) = 32),
    title TEXT NOT NULL,
    source_rate INTEGER NOT NULL CHECK(source_rate > 0),
    frames INTEGER NOT NULL CHECK(frames > 0),
    detected_key TEXT
);
CREATE TABLE media_location (
    path TEXT PRIMARY KEY NOT NULL,
    track_id INTEGER NOT NULL REFERENCES track ON DELETE CASCADE
);
CREATE TABLE grid_anchor (
    track_id INTEGER NOT NULL REFERENCES track ON DELETE CASCADE,
    frame INTEGER NOT NULL CHECK(frame >= 0),
    beat REAL NOT NULL,
    bpm REAL NOT NULL CHECK(bpm > 0),
    PRIMARY KEY(track_id, frame)
);
CREATE TABLE hot_cue (
    track_id INTEGER NOT NULL REFERENCES track ON DELETE CASCADE,
    slot INTEGER NOT NULL CHECK(slot >= 0),
    frame INTEGER NOT NULL CHECK(frame >= 0),
    label TEXT NOT NULL DEFAULT '',
    PRIMARY KEY(track_id, slot)
);
CREATE TABLE saved_loop (
    id INTEGER PRIMARY KEY,
    track_id INTEGER NOT NULL REFERENCES track ON DELETE CASCADE,
    label TEXT NOT NULL DEFAULT '',
    first_frame INTEGER NOT NULL CHECK(first_frame >= 0),
    end_frame INTEGER NOT NULL CHECK(end_frame > first_frame)
);
CREATE INDEX loops_by_track ON saved_loop(track_id);
PRAGMA user_version = 1;
COMMIT;
