"""Tests for bridge/server.py HTTP/SSE/JS-API endpoints and strict CSS/CAD rules."""

from __future__ import annotations

import json
import re
import tempfile
import unittest
import urllib.request
from pathlib import Path

from bridge.server import CockpitServer


class TestCockpitBridge(unittest.TestCase):
    def setUp(self) -> None:
        self.tmpdir = tempfile.TemporaryDirectory()
        self.db_path = Path(self.tmpdir.name) / "bridge_test.db"
        self.ui_dir = Path(__file__).resolve().parent.parent / "ui"
        self.server = CockpitServer(
            db_path=self.db_path,
            ui_dir=self.ui_dir,
            host="127.0.0.1",
            port=0,
            preset="cold_and_dark",
        )
        self.base_url = self.server.start(run_sim_loop=False)

    def tearDown(self) -> None:
        self.server.stop()
        self.tmpdir.cleanup()

    def test_static_files_state_cmd_sse_and_js_api(self) -> None:
        # 1. Static HTML & JS module served
        with urllib.request.urlopen(self.base_url, timeout=3.0) as resp:
            html = resp.read().decode("utf-8")
            self.assertEqual(resp.status, 200)
            self.assertIn("cockpit-root", html)

        # 2. Initial Cold & Dark state via GET /api/state
        with urllib.request.urlopen(f"{self.base_url}api/state", timeout=3.0) as resp:
            snap = json.loads(resp.read().decode("utf-8"))
            self.assertFalse(snap["bus"]["elec"]["du_powered"])
            self.assertEqual(snap["mcdu"]["page"], "INIT_A")

        # 3. POST /api/cmd to activate APU RUNNING preset -> du_powered True
        req = urllib.request.Request(
            f"{self.base_url}api/cmd",
            data=json.dumps({"cmd": "preset.apu_running", "payload": {}}).encode("utf-8"),
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        with urllib.request.urlopen(req, timeout=3.0) as resp:
            res = json.loads(resp.read().decode("utf-8"))
            self.assertTrue(res["ok"])
            self.assertTrue(res["state"]["bus"]["elec"]["du_powered"])
            self.assertTrue(res["state"]["bus"]["apu"]["avail"])

        # 4. pywebview JS API parity
        api_res = self.server.js_api.dispatch("failures.gen1_fault", {"active": True})
        self.assertTrue(api_res["ok"])
        self.assertTrue(api_res["state"]["bus"]["failures"]["gen1_fault"])
        self.assertEqual(api_res["state"]["bus"]["ecam"]["sd_page"], "ELEC")

        # 5. Nearby query endpoint
        nearby = self.server.js_api.get_nearby(51.47, -0.4543, 60.0)
        self.assertIn("EGLL", [a["icao"] for a in nearby["airports"]])

        # 6. SSE /api/stream emits valid JSON data frame immediately
        with urllib.request.urlopen(f"{self.base_url}api/stream", timeout=3.0) as resp:
            first_line = resp.readline().decode("utf-8")
            self.assertTrue(first_line.startswith("data: "))
            frame = json.loads(first_line[6:])
            self.assertIn("bus", frame)
            self.assertIn("mcdu", frame)
            self.assertIn("nav", frame)

    def test_no_css_flex_or_grid_in_ui_panels(self) -> None:
        forbidden_re = re.compile(r"display\s*:\s*(inline-)?(flex|grid)\b", re.IGNORECASE)
        for path in self.ui_dir.rglob("*"):
            if path.is_file() and path.suffix in (".css", ".js", ".html"):
                text = path.read_text(encoding="utf-8")
                self.assertIsNone(
                    forbidden_re.search(text),
                    f"Forbidden CSS flex/grid found in {path}",
                )


if __name__ == "__main__":
    unittest.main()
