import os
import socket
import tempfile
import threading
import time
import unittest
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

_tmp_db = tempfile.NamedTemporaryFile(suffix=".db", delete=False)
_tmp_db.close()
os.environ.setdefault("HNEFATAFL_DB_PATH", _tmp_db.name)

try:
    from playwright.sync_api import sync_playwright
    HAS_PLAYWRIGHT = True
except ImportError:
    HAS_PLAYWRIGHT = False


def _free_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


@unittest.skipUnless(HAS_PLAYWRIGHT, "Playwright není nainstalovaný")
class TestHnefataflE2E(unittest.TestCase):
    server_thread = None
    port = None
    base_url = None

    @classmethod
    def setUpClass(cls):
        from werkzeug.serving import make_server
        from web.app import app

        cls.port = _free_port()
        cls.base_url = f"http://127.0.0.1:{cls.port}"

        # Povol lokální testovací origin v Socket.IO, ať to nehází 400 na random portu
        socketio_ext = app.extensions.get("socketio")
        if socketio_ext is not None and hasattr(socketio_ext, "server"):
            socketio_ext.server.eio.cors_allowed_origins = "*"

        cls.server = make_server("127.0.0.1", cls.port, app, threaded=True)
        cls.server_thread = threading.Thread(target=cls.server.serve_forever, daemon=True)
        cls.server_thread.start()
        time.sleep(0.3)

    @classmethod
    def tearDownClass(cls):
        if hasattr(cls, "server"):
            cls.server.shutdown()
        try:
            os.unlink(_tmp_db.name)
        except OSError:
            pass

    def _check_board_renders(self, viewport):
        console_errors = []
        server_errors = []

        with sync_playwright() as p:
            browser = p.chromium.launch(headless=True)
            context = browser.new_context(viewport=viewport)
            page = context.new_page()

            page.on("pageerror", lambda err: console_errors.append(str(err)))
            page.on(
                "console",
                lambda msg: console_errors.append(msg.text)
                if msg.type == "error" and "socket.io" not in msg.text.lower()
                else None,
            )
            page.on(
                "response",
                lambda res: server_errors.append(f"{res.status} {res.url}")
                if res.status >= 500
                else None,
            )

            # domcontentloaded místo networkidle (Socket.IO drží spojení otevřené)
            page.goto(self.base_url, wait_until="domcontentloaded")
            page.wait_for_timeout(800)

            bot_btn = page.get_by_text("Play vs Bot")
            if bot_btn.count() > 0:
                if not bot_btn.first.is_visible():
                    # Na mobilu je sidebar sbalený za hamburger menu (≡)
                    menu_btn = page.locator("header button, button.menu-toggle, button[aria-label*=menu i]").first
                    if menu_btn.count() > 0 and menu_btn.is_visible():
                        menu_btn.click()
                        page.wait_for_timeout(300)
                # Na Home page je akordeon "Play" ve výchozím stavu sbalený
                play_trigger = page.locator("button.nav-accordion-trigger", has_text="Play").first
                if play_trigger.count() > 0 and play_trigger.get_attribute("aria-expanded") == "false":
                    play_trigger.click()
                    page.wait_for_timeout(200)
                if bot_btn.first.is_visible():
                    bot_btn.first.click()
                    page.wait_for_timeout(500)

            start_btn = page.get_by_role("button", name="Start")
            if start_btn.count() > 0:
                start_btn.first.click()

            board = page.locator(".board").first
            board.wait_for(state="visible", timeout=5000)
            box = board.bounding_box()

            self.assertIsNotNone(box, "Deska (.board) nemá žádný bounding box")
            self.assertGreater(box["width"], 150, f"Deska je moc úzká: {box}")
            self.assertGreater(box["height"], 150, f"Deska je moc nízká: {box}")
            self.assertGreater(page.locator(".piece").count(), 10, "Na desce chybí figurky (.piece)")

            self.assertEqual(server_errors, [], f"Server vrátil 5xx chyby: {server_errors}")
            self.assertEqual(console_errors, [], f"Chyby v konzoli prohlížeče: {console_errors}")

            browser.close()

    def test_desktop_game_board_visible(self):
        self._check_board_renders({"width": 1280, "height": 800})

    def test_mobile_game_board_visible(self):
        self._check_board_renders({"width": 390, "height": 844})


if __name__ == "__main__":
    unittest.main()
