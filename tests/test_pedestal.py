"""Tests for Pedestal & MCDU commands through CockpitServer (Milestone 3)."""

from __future__ import annotations

import tempfile
import unittest
from pathlib import Path

from bridge.server import CockpitServer


class TestPedestalAndMcdu(unittest.TestCase):
    def setUp(self) -> None:
        self.tmpdir = tempfile.TemporaryDirectory()
        self.db_path = Path(self.tmpdir.name) / "pedestal_test.db"
        self.ui_dir = Path(__file__).resolve().parent.parent / "ui"
        self.server = CockpitServer(
            db_path=self.db_path,
            ui_dir=self.ui_dir,
            host="127.0.0.1",
            port=0,
            preset="cold_and_dark",
        )

    def tearDown(self) -> None:
        self.server.stop()
        self.tmpdir.cleanup()

    def test_mcdu_power_rule_and_fms_pages_through_bridge(self) -> None:
        # 1. Cold & Dark: MCDU commands rejected when du_powered is False
        res = self.server.js_api.dispatch("mcdu.key_char", {"ch": "K"})
        self.assertFalse(res["ok"])
        self.assertEqual(res["state"]["mcdu"]["scratchpad"]["left"], "")

        # 2. Power aircraft via APU RUNNING -> MCDU accepts route entry, TMPY F-PLN, RAD NAV, PERF
        self.server.js_api.dispatch("preset.apu_running", {})
        for ch in "LEMD/LEBL":
            self.assertTrue(self.server.js_api.dispatch("mcdu.key_char", {"ch": ch})["ok"])
        r1 = self.server.js_api.dispatch("mcdu.lsk", {"side": "R", "row": 1})
        self.assertTrue(r1["ok"])
        self.assertEqual(r1["state"]["nav"]["origin"], "LEMD")
        self.assertEqual(r1["state"]["nav"]["destination"], "LEBL")

        # Insert RBO on F-PLN -> TMPY -> INSERT*
        self.server.js_api.dispatch("mcdu.key_page", {"page": "F-PLN"})
        for ch in "RBO":
            self.server.js_api.dispatch("mcdu.key_char", {"ch": ch})
        tmpy = self.server.js_api.dispatch("mcdu.lsk", {"side": "L", "row": 1})
        self.assertTrue(tmpy["state"]["mcdu"]["is_tmpy"])
        committed = self.server.js_api.dispatch("mcdu.lsk", {"side": "R", "row": 6})
        self.assertFalse(committed["state"]["mcdu"]["is_tmpy"])
        self.assertEqual(
            [leg["ident"] for leg in committed["state"]["nav"]["active_legs"]],
            ["LEMD", "RBO", "LEBL"],
        )

    def test_pedestal_quadrant_ecp_flaps_speedbrake_rud_trim_and_park_brk(self) -> None:
        self.server.js_api.dispatch("preset.ready_for_taxi", {})

        # ECP manual SD page selection & toggle back to auto
        sd = self.server.js_api.dispatch("ecam.sd_page", {"page": "FUEL"})
        self.assertEqual(sd["state"]["bus"]["ecam"]["sd_page"], "FUEL")
        sd2 = self.server.js_api.dispatch("ecam.sd_page", {"page": "FUEL"})
        self.assertNotEqual(sd2["state"]["bus"]["ecam"]["sd_page"], "FUEL")

        # Thrust levers detent -> FLX arms A/THR
        thr = self.server.js_api.dispatch("engines.detent", {"detent": "FLX"})
        self.assertEqual(thr["state"]["bus"]["engines"]["eng1"]["detent"], "FLX")
        self.assertEqual(thr["state"]["bus"]["engines"]["eng2"]["detent"], "FLX")
        self.assertTrue(thr["state"]["bus"]["fcu"]["athr"])

        # Flaps, Speedbrake, Rudder Trim, Parking Brake
        fl = self.server.js_api.dispatch("flight.flaps", {"idx": 3})
        self.assertEqual(fl["state"]["bus"]["flight"]["flaps_idx"], 3)

        sb = self.server.js_api.dispatch("flight.spd_brk", {"pct": 50})
        self.assertEqual(sb["state"]["bus"]["flight"]["spd_brk_pct"], 50.0)
        self.assertFalse(sb["state"]["bus"]["flight"]["gnd_spoilers_armed"])

        self.server.js_api.dispatch("flight.rud_trim", {"delta": -1.5})
        rt = self.server.js_api.get_state()
        self.assertAlmostEqual(rt["bus"]["flight"]["rud_trim_deg"], -1.5, places=1)
        self.server.js_api.dispatch("flight.rud_trim", {"reset": True})
        self.assertEqual(self.server.js_api.get_state()["bus"]["flight"]["rud_trim_deg"], 0.0)

        pb = self.server.js_api.dispatch("flight.park_brk", {"on": False})
        self.assertFalse(pb["state"]["bus"]["flight"]["park_brk"])

    def test_simbrief_json_username_fetch_uplink(self) -> None:
        from unittest.mock import patch
        from simbrief_parser import parse_simbrief_json

        sample_json = {
            "fetch": {"status": "Success"},
            "origin": {"icao_code": "LEVC", "pos_lat": "39.4893", "pos_long": "-0.4816", "elevation": "240", "plan_rwy": "30"},
            "destination": {"icao_code": "LEMD", "pos_lat": "40.4722", "pos_long": "-3.5608", "elevation": "2000", "plan_rwy": "32R"},
            "general": {"initial_altitude": "19000", "costindex": "25"},
            "atc": {"callsign": "IBE1234"},
            "fuel": {"plan_ramp": "6400"},
            "weights": {"est_zfw": "58400"},
            "navlog": {
                "fix": [
                    {"ident": "CLS", "via_airway": "CENTA8A", "pos_lat": "39.7066", "pos_long": "-0.9866", "altitude_feet": "18800"},
                    {"ident": "TOC", "via_airway": "CENTA8A", "pos_lat": "39.7100", "pos_long": "-0.9900", "altitude_feet": "19000"},
                    {"ident": "CENTA", "via_airway": "CENTA8A", "pos_lat": "39.9000", "pos_long": "-1.4317", "altitude_feet": "19000"},
                ]
            },
        }
        parsed = parse_simbrief_json(sample_json)
        self.assertIsNotNone(parsed)
        self.assertEqual(parsed.origin, "LEVC")
        self.assertEqual(parsed.destination, "LEMD")
        self.assertEqual(parsed.cruise_fl, 190)
        self.assertEqual(parsed.flt_nbr, "IBE1234")
        self.assertEqual([l.ident for l in parsed.legs], ["LEVC", "CLS", "CENTA", "LEMD"])

        self.server.js_api.dispatch("preset.apu_running", {})
        with patch("fms.fetch_simbrief_by_username", return_value=parsed):
            res = self.server.js_api.dispatch("mcdu.simbrief", {"username": "pilot_test"})
        self.assertTrue(res["ok"])
        self.assertEqual(res["state"]["mcdu"]["scratchpad"]["left"], "AOC ACT F-PLN UPLINK")
        self.assertEqual(res["state"]["nav"]["origin"], "LEVC")
        self.assertEqual(res["state"]["nav"]["destination"], "LEMD")
        self.assertEqual(res["state"]["nav"]["flt_nbr"], "IBE1234")


if __name__ == "__main__":
    unittest.main()
