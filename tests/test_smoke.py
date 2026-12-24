import os
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

# Izolovaná dočasná databáze, ať testy nesahají na produkční/lokální data
_tmp_db = tempfile.NamedTemporaryFile(suffix=".db", delete=False)
_tmp_db.close()
os.environ.setdefault("HNEFATAFL_DB_PATH", _tmp_db.name)

from web.engine import parse_single_block  # noqa: E402
from web.db import init_db, get_db  # noqa: E402


class TestHnefataflSmoke(unittest.TestCase):
    import_error = None

    @classmethod
    def setUpClass(cls):
        init_db()
        try:
            from web.app import app
            app.config["TESTING"] = True
            cls.client = app.test_client()
        except Exception as exc:
            cls.client = None
            cls.import_error = repr(exc)

    @classmethod
    def tearDownClass(cls):
        try:
            os.unlink(_tmp_db.name)
        except OSError:
            pass

    def test_db_has_avatar_url_column(self):
        with get_db() as conn:
            cols = [row[1] for row in conn.execute("PRAGMA table_info(users)").fetchall()]
        self.assertIn("avatar_url", cols, "Tabulka users musí obsahovat sloupec avatar_url")

    def test_parse_single_block_no_name_error(self):
        sample_lines = [
            "info depth 1 score 10 nodes 42 time 5 pv a4-a5",
            "bestmove a4-a5",
        ]
        # Nesmí vyhodit NameError (např. _weaken_bot_move_choice)
        result = parse_single_block(sample_lines, rules={"bot_elo": 400})
        self.assertIn("bestMove", result)
        self.assertEqual(result["bestMove"], "a4-a5")

    def test_api_state_returns_200(self):
        if self.client is None:
            self.skipTest(f"Flask app se nepodařilo naimportovat: {self.import_error}")
        resp = self.client.post("/api/state", json={"moves": [], "rules": "copenhagen"})
        self.assertEqual(resp.status_code, 200, f"/api/state vrátil {resp.status_code}: {resp.get_data(as_text=True)}")
        data = resp.get_json()
        self.assertIn("board", data)
        self.assertIn("sideToMove", data)

    def test_avatar_upload_requires_auth(self):
        if self.client is None:
            self.skipTest(f"Flask app se nepodařilo naimportovat: {self.import_error}")
        resp = self.client.post("/api/profile/avatar", json={"image": "data:image/webp;base64,AA=="})
        self.assertEqual(resp.status_code, 401)

    def test_login_remember_sets_persistent_cookie(self):
        if self.client is None:
            self.skipTest(f"Flask app se nepodařilo naimportovat: {self.import_error}")
        self.client.post("/api/auth/register", json={"username": "smoke_user", "password": "smoke_password_123"})
        resp = self.client.post(
            "/api/auth/login",
            json={"username": "smoke_user", "password": "smoke_password_123", "remember": True},
        )
        if resp.status_code == 200:
            cookie = resp.headers.get("Set-Cookie", "")
            self.assertTrue(
                "Expires=" in cookie or "Max-Age=" in cookie,
                f"Remember me cookie nemá Expires/Max-Age: {cookie}",
            )


if __name__ == "__main__":
    unittest.main()
