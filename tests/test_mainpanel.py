"""Tests for Glareshield (EFIS + FCU) and Main Panel controls (Milestone 4)."""

from __future__ import annotations

import tempfile
import unittest
from pathlib import Path

from bridge.server import CockpitServer


class TestMainPanelAndGlareshield(unittest.TestCase):
    def setUp(self) -> None:
        self.tmpdir = tempfile.TemporaryDirectory()
        self.db_path = Path(self.tmpdir.name) / "mainpanel_test.db"
        self.ui_dir = Path(__file__).resolve().parent.parent / "ui"
        self.server = CockpitServer(
            db_path=self.db_path,
            ui_dir=self.ui_dir,
            host="127.0.0.1",
            port=0,
            preset="ready_for_taxi",
        )

    def tearDown(self) -> None:
        self.server.stop()
        self.tmpdir.cleanup()

    def test_efis_baro_mode_range_overlays_and_navaid_pointers(self) -> None:
        # Baro QNH & STD
        r = self.server.js_api.dispatch("efis.baro", {"hpa": 1021, "std": False})
        self.assertEqual(r["state"]["bus"]["efis"]["baro_hpa"], 1021)
        self.assertFalse(r["state"]["bus"]["efis"]["baro_std"])
        r = self.server.js_api.dispatch("efis.baro", {"std": True})
        self.assertTrue(r["state"]["bus"]["efis"]["baro_std"])

        # ND Mode & Range
        for mode in ("ILS", "VOR", "NAV", "ARC", "PLAN"):
            res = self.server.js_api.dispatch("efis.nd_mode", {"mode": mode})
            self.assertEqual(res["state"]["bus"]["efis"]["nd_mode"], mode)
        for rng in (10, 20, 40, 80, 160, 320):
            res = self.server.js_api.dispatch("efis.nd_range", {"range_nm": rng})
            self.assertEqual(res["state"]["bus"]["efis"]["nd_range_nm"], rng)

        # Overlays & ADF/VOR 1/2
        self.server.js_api.dispatch("efis.arpt", {"on": True})
        self.server.js_api.dispatch("efis.vor_d", {"on": True})
        v = self.server.js_api.dispatch("efis.vor_adf", {"unit": 1, "mode": "VOR"})
        self.assertTrue(v["state"]["bus"]["efis"]["arpt"])
        self.assertTrue(v["state"]["bus"]["efis"]["vor_d"])
        self.assertEqual(v["state"]["bus"]["efis"]["vor_adf_1"], "VOR")

    def test_fcu_push_pull_modes_and_gear_autobrake(self) -> None:
        # Selected vs Managed Speed, Heading, Altitude, and V/S
        s = self.server.js_api.dispatch("fcu.spd", {"managed": False, "value": 210})
        self.assertFalse(s["state"]["bus"]["fcu"]["spd_managed"])
        self.assertEqual(s["state"]["bus"]["fcu"]["spd_kt"], 210)

        h = self.server.js_api.dispatch("fcu.hdg", {"managed": False, "value": 275})
        self.assertFalse(h["state"]["bus"]["fcu"]["hdg_managed"])
        self.assertEqual(h["state"]["bus"]["fcu"]["hdg_deg"], 275)

        self.server.js_api.dispatch("fcu.alt_step", {"step1000": False})
        a = self.server.js_api.dispatch("fcu.alt", {"managed": False, "value": 6500})
        self.assertFalse(a["state"]["bus"]["fcu"]["alt_step_1000"])
        self.assertEqual(a["state"]["bus"]["fcu"]["alt_ft"], 6500)

        vs = self.server.js_api.dispatch("fcu.vs", {"active": True, "value": 1500})
        self.assertTrue(vs["state"]["bus"]["fcu"]["vs_active"])
        self.assertEqual(vs["state"]["bus"]["fcu"]["vs_fpm"], 1500)

        # LOC, EXPED, APPR, Autobrake, Gear transit
        self.assertTrue(self.server.js_api.dispatch("fcu.loc", {"on": True})["state"]["bus"]["fcu"]["loc"])
        self.assertTrue(self.server.js_api.dispatch("fcu.exped", {"on": True})["state"]["bus"]["fcu"]["exped"])
        self.assertTrue(self.server.js_api.dispatch("fcu.appr", {"on": True})["state"]["bus"]["fcu"]["appr"])

        ab = self.server.js_api.dispatch("flight.autobrake", {"mode": "MED"})
        self.assertEqual(ab["state"]["bus"]["flight"]["autobrake"], "MED")

        self.server.js_api.dispatch("flight.gear", {"down": False})
        snap = self.server.step_once(2.0)
        self.assertLess(snap["bus"]["flight"]["gear_pos_pct"], 100.0)
        self.assertGreater(snap["bus"]["flight"]["gear_pos_pct"], 0.0)


if __name__ == "__main__":
    unittest.main()
