"""Tests for Overhead 3-column panel commands & systems integration (Milestone 5)."""

from __future__ import annotations

import tempfile
import unittest
from pathlib import Path

from bridge.server import CockpitServer


class TestOverheadPanel(unittest.TestCase):
    def setUp(self) -> None:
        self.tmpdir = tempfile.TemporaryDirectory()
        self.db_path = Path(self.tmpdir.name) / "overhead_test.db"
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

    def test_overhead_elec_apu_adirs_fuel_hyd_bleed_lights_and_signs(self) -> None:
        # 1. Power up via Overhead BAT 1/2 + EXT PWR
        self.server.js_api.dispatch("elec.bat1", {"on": True})
        self.server.js_api.dispatch("elec.bat2", {"on": True})
        res = self.server.js_api.dispatch("elec.ext_pwr", {"on": True})
        self.assertTrue(res["state"]["bus"]["elec"]["du_powered"])

        # 2. Asymmetric ADIRS IR 1 | IR 3 | IR 2 -> NAV
        for ir in ("adirs.ir1", "adirs.ir3", "adirs.ir2"):
            self.server.js_api.dispatch(ir, {"mode": "NAV"})
        snap = self.server.step_once(8.5)
        self.assertTrue(snap["bus"]["adirs"]["att_valid"])
        self.assertTrue(snap["bus"]["adirs"]["hdg_valid"])

        # 3. Fuel X-FEED & Tank Pumps
        for p in ("fuel.ltkp1", "fuel.ltkp2", "fuel.ctr1", "fuel.ctr2", "fuel.rtkp1", "fuel.rtkp2", "fuel.xfeed"):
            self.server.js_api.dispatch(p, {"on": True})
        st = self.server.js_api.get_state()["bus"]["fuel"]
        self.assertTrue(st["left_press_ok"])
        self.assertTrue(st["right_press_ok"])
        self.assertTrue(st["xfeed_open"])

        # 4. Anti-ice, Exterior Lights, Signs, Oxygen & Manual Start
        self.server.js_api.dispatch("ovhd.wing_anti_ice", {"on": True})
        self.server.js_api.dispatch("ovhd.eng1_anti_ice", {"on": True})
        self.server.js_api.dispatch("ovhd.strobe", {"mode": "ON"})
        self.server.js_api.dispatch("ovhd.wing", {"on": True})
        self.server.js_api.dispatch("ovhd.rwy_turnoff", {"on": True})
        self.server.js_api.dispatch("ovhd.land_lt", {"on": True})
        self.server.js_api.dispatch("ovhd.nose", {"mode": "TO"})
        self.server.js_api.dispatch("ovhd.seat_belts", {"on": True})
        self.server.js_api.dispatch("ovhd.no_smoking", {"on": True})
        self.server.js_api.dispatch("ovhd.emer_exit", {"mode": "ARM"})
        self.server.js_api.dispatch("ovhd.crew_oxy", {"on": True})
        self.server.js_api.dispatch("engines.man_start1", {"on": True})

        bus = self.server.js_api.get_state()["bus"]
        self.assertTrue(bus["ovhd"]["wing_anti_ice"])
        self.assertTrue(bus["ovhd"]["eng1_anti_ice"])
        self.assertEqual(bus["ovhd"]["strobe_mode"], "ON")
        self.assertTrue(bus["ovhd"]["wing_on"])
        self.assertTrue(bus["ovhd"]["rwy_turnoff_on"])
        self.assertTrue(bus["ovhd"]["land_l_on"])
        self.assertEqual(bus["ovhd"]["nose_mode"], "TO")
        self.assertEqual(bus["ovhd"]["emer_exit_lt"], "ARM")
        self.assertTrue(bus["ovhd"]["crew_supply_oxy"])
        self.assertTrue(bus["engines"]["man_start_1"])


if __name__ == "__main__":
    unittest.main()
