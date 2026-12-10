import sqlite3
import unittest
from pathlib import Path


class SchemaTests(unittest.TestCase):
    def test_asset_identity_edit_ranges_and_cascade(self):
        db = sqlite3.connect(":memory:")
        self.addCleanup(db.close)
        db.executescript((Path(__file__).resolve().parents[1] / "library/001_core.sql").read_text())
        db.execute("INSERT INTO track VALUES (1, zeroblob(32), 'Drums', 48000, 96000, NULL)")
        db.execute("INSERT INTO hot_cue VALUES (1, 1024, 9000, 'Fill')")
        with self.assertRaises(sqlite3.IntegrityError):
            db.execute("INSERT INTO saved_loop VALUES (1, 1, '', 10, 10)")
        db.execute("DELETE FROM track")
        self.assertEqual(db.execute("SELECT count(*) FROM hot_cue").fetchone()[0], 0)


if __name__ == "__main__":
    unittest.main()
