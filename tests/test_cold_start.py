"""End-to-end headless Cold & Dark -> APU -> ADIRS -> Engine Start -> Takeoff/AP/FMS test."""

from __future__ import annotations

import ast
import json
import tempfile
import unittest
from pathlib import Path

from fms import FmsState
from navdb import NavDatabase
from sim import AircraftBus, SimLoop, apply_cold_and_dark


class TestColdStartAndFlight(unittest.TestCase):
    def setUp(self) -> None:
        self.tmpdir = tempfile.TemporaryDirectory()
        self.db_path = Path(self.tmpdir.name) / "test_sim_nav.db"
        self.db = NavDatabase(self.db_path)
        self.fms = FmsState(self.db)
        self.bus = AircraftBus()
        apply_cold_and_dark(self.bus, self.fms)
        self.sim = SimLoop(self.bus, self.fms)

    def tearDown(self) -> None:
        self.db.close()
        self.tmpdir.cleanup()

    def _mcdu_type(self, text: str) -> None:
        for ch in text:
            ok = self.sim.dispatch("mcdu.key_char", {"ch": ch})
            self.assertTrue(ok)

    def test_sim_package_has_zero_ui_imports(self) -> None:
        sim_root = Path(__file__).resolve().parent.parent / "sim"
        forbidden = {"tkinter", "webview", "PyQt5", "PySide6", "pygame"}
        py_files = list(sim_root.rglob("*.py"))
        self.assertGreaterEqual(len(py_files), 12)
        for path in py_files:
            tree = ast.parse(path.read_text(encoding="utf-8"), filename=str(path))
            for node in ast.walk(tree):
                if isinstance(node, ast.Import):
                    for alias in node.names:
                        root_mod = alias.name.split(".")[0]
                        self.assertNotIn(root_mod, forbidden, f"Forbidden UI import {root_mod} in {path}")
                elif isinstance(node, ast.ImportFrom) and node.module:
                    root_mod = node.module.split(".")[0]
                    self.assertNotIn(root_mod, forbidden, f"Forbidden UI import {root_mod} in {path}")

    def test_cold_and_dark_to_apu_adirs_engines_takeoff_and_fms_climb(self) -> None:
        # 1. Cold & Dark verification & power rule
        self.assertFalse(self.bus.elec.du_powered)
        self.assertFalse(self.bus.elec.ac1)
        self.assertFalse(self.bus.elec.dc_bat_bus)
        # MCDU keys are ignored while du_powered is False
        self.assertFalse(self.sim.dispatch("mcdu.key_char", {"ch": "K"}))
        self.assertEqual(self.fms.scratchpad, "")

        # Bus JSON serialization round-trips cleanly
        payload = json.loads(self.bus.to_json())
        self.assertFalse(payload["elec"]["du_powered"])

        # 2. Batteries ON -> DC buses alive, AC/DUs still dark on ground
        self.sim.dispatch("elec.bat1", {"on": True})
        self.sim.dispatch("elec.bat2", {"on": True})
        self.assertTrue(self.bus.elec.dc_bat_bus)
        self.assertTrue(self.bus.elec.dc_ess)
        self.assertFalse(self.bus.elec.du_powered)

        # 3. APU start: 2s intake flap + 8s spool -> AVAIL & AC/DUs powered
        self.sim.dispatch("apu.master", {"on": True})
        self.sim.run_seconds(1.0)
        self.assertGreater(self.bus.apu.flap_open_pct, 40.0)
        self.assertLess(self.bus.apu.flap_open_pct, 100.0)
        self.sim.run_seconds(1.2)
        self.assertEqual(self.bus.apu.flap_open_pct, 100.0)

        self.sim.dispatch("apu.start")
        peak_egt = 0.0
        for _ in range(85):
            self.sim.step(0.1)
            peak_egt = max(peak_egt, self.bus.apu.egt_c)
        self.assertTrue(self.bus.apu.avail)
        self.assertEqual(self.bus.apu.n_pct, 100.0)
        self.assertGreater(peak_egt, 600.0)
        self.assertLess(self.bus.apu.egt_c, 500.0)
        self.assertTrue(self.bus.elec.ac1)
        self.assertTrue(self.bus.elec.ac2)
        self.assertTrue(self.bus.elec.ac_ess)
        self.assertTrue(self.bus.elec.du_powered)

        # 4. ADIRS alignment
        for ir in ("adirs.ir1", "adirs.ir2", "adirs.ir3"):
            self.sim.dispatch(ir, {"mode": "NAV"})
        self.sim.run_seconds(2.0)
        self.assertTrue(self.bus.adirs.ir_in_align)
        self.assertFalse(self.bus.adirs.att_valid)
        self.sim.run_seconds(7.0)
        self.assertFalse(self.bus.adirs.ir_in_align)
        self.assertTrue(self.bus.adirs.att_valid)
        self.assertTrue(self.bus.adirs.hdg_valid)
        self.assertTrue(self.bus.adirs.ias_valid)

        # 5. Program FMS via power-gated MCDU commands: KJFK (04L) -> BETTE (220/FL080) -> ACK -> EGLL
        self._mcdu_type("KJFK/EGLL")
        self.sim.dispatch("mcdu.lsk", {"side": "R", "row": 1})
        kjfk = self.db.get_airport("KJFK")
        self.assertAlmostEqual(self.bus.flight.lat, kjfk.lat, places=3)
        self.assertAlmostEqual(self.bus.flight.lon, kjfk.lon, places=3)
        self.assertEqual(self.bus.flight.ground_elev_ft, float(kjfk.elevation_ft))

        self.sim.dispatch("mcdu.key_page", {"page": "F-PLN"})
        self.sim.dispatch("mcdu.lsk", {"side": "L", "row": 1})  # LAT REV KJFK
        self.sim.dispatch("mcdu.lsk", {"side": "L", "row": 1})  # DEPARTURE
        self.sim.dispatch("mcdu.lsk", {"side": "L", "row": 1})  # 04L
        self._mcdu_type("BETTE")
        self.sim.dispatch("mcdu.lsk", {"side": "L", "row": 2})
        self._mcdu_type("ACK")
        self.sim.dispatch("mcdu.lsk", {"side": "L", "row": 3})
        self._mcdu_type("220/FL080")
        self.sim.dispatch("mcdu.lsk", {"side": "R", "row": 3})  # Constraint on BETTE
        self.sim.dispatch("mcdu.lsk", {"side": "R", "row": 6})  # INSERT*
        self.assertEqual(self.fms.dep_runway, "04L")
        self.assertEqual(self.bus.flight.hdg_deg, 40.0)

        # 6. Fuel pumps + APU Bleed + Engine 2 & Engine 1 start
        for pump in ("fuel.ltkp1", "fuel.ltkp2", "fuel.rtkp1", "fuel.rtkp2", "fuel.ctr1", "fuel.ctr2"):
            self.sim.dispatch(pump, {"on": True})
        self.sim.dispatch("bleed.apu", {"on": True})
        self.sim.run_seconds(1.5)
        self.assertTrue(self.bus.bleed.apu_bleed_valve_open)
        self.assertTrue(self.bus.bleed.xbleed_valve_open)
        self.assertGreaterEqual(self.bus.bleed.left_duct_psi, 36.0)
        self.assertGreaterEqual(self.bus.bleed.right_duct_psi, 36.0)

        self.sim.dispatch("engines.mode", {"mode": "IGN_START"})
        self.assertFalse(self.bus.bleed.pack1_flow)
        self.assertFalse(self.bus.bleed.pack2_flow)

        # Start ENG 2
        self.sim.dispatch("engines.master2", {"on": True})
        self.sim.run_seconds(8.0)
        self.assertTrue(self.bus.engines.eng2.avail)
        self.assertAlmostEqual(self.bus.engines.eng2.n1_pct, 19.5, delta=1.0)
        self.assertGreaterEqual(self.bus.hyd.yellow_psi, 2900.0)
        self.assertGreaterEqual(self.bus.hyd.blue_psi, 2900.0)

        # Start ENG 1
        self.sim.dispatch("engines.master1", {"on": True})
        self.sim.run_seconds(8.0)
        self.assertTrue(self.bus.engines.eng1.avail)
        self.assertAlmostEqual(self.bus.engines.eng1.n1_pct, 19.5, delta=1.0)
        self.assertGreaterEqual(self.bus.hyd.green_psi, 2900.0)
        self.assertGreater(self.bus.elec.gen1_load_pct, 0.0)
        self.assertGreater(self.bus.elec.gen2_load_pct, 0.0)
        self.assertEqual(self.bus.elec.apu_gen_load_pct, 0.0)

        # After-start flow: ENG MODE NORM, APU BLEED OFF, APU MASTER OFF
        self.sim.dispatch("engines.mode", {"mode": "NORM"})
        self.sim.dispatch("bleed.apu", {"on": False})
        self.sim.dispatch("apu.master", {"on": False})
        self.sim.run_seconds(1.5)
        self.assertTrue(self.bus.bleed.pack1_flow)
        self.assertTrue(self.bus.bleed.pack2_flow)

        # 7. Takeoff config & FLX takeoff roll
        self.sim.dispatch("flight.flaps", {"idx": 1})
        self.sim.dispatch("flight.spd_brk", {"armed": True})
        self.sim.dispatch("flight.autobrake", {"mode": "MAX"})
        self.sim.dispatch("flight.park_brk", {"on": False})
        self.assertIn("T.O CONFIG NORMAL", [m.text for m in self.bus.ecam.memos])

        self.sim.dispatch("fcu.alt", {"value": 12000, "managed": True})
        self.sim.dispatch("fcu.hdg", {"managed": True})
        self.sim.dispatch("fcu.spd", {"managed": True})

        self.sim.dispatch("engines.detent", {"detent": "FLX"})
        self.assertTrue(self.bus.fcu.athr)
        self.assertEqual(self.bus.flight.fma_thr, "MAN FLX +52")
        self.assertEqual(self.bus.flight.fma_vert, "SRS")

        self.sim.run_seconds(35.0)
        self.assertFalse(self.bus.flight.on_ground)
        self.assertGreater(self.bus.flight.agl_ft, 200.0)
        self.assertEqual(self.bus.flight.active_wpt_ident, "BETTE")

        # 8. Gear up, Flaps 0, Thrust levers CL, AP1 ON -> FMS lateral NAV & 220/FL080 CSTR capture
        self.sim.dispatch("flight.gear", {"down": False})
        self.sim.dispatch("flight.flaps", {"idx": 0})
        self.sim.dispatch("engines.detent", {"detent": "CL"})
        self.sim.dispatch("fcu.ap1", {"on": True})
        self.assertTrue(self.bus.fcu.ap1)
        self.assertEqual(self.bus.flight.fma_lat, "NAV")
        self.assertEqual(self.bus.flight.fma_vert, "CLB")
        self.assertEqual(self.bus.flight.fma_thr, "THR CLB")

        # Climb to BETTE's FL080 altitude constraint (FCU set to 12000, managed caps at 8000)
        self.sim.run_seconds(240.0)
        self.assertAlmostEqual(self.bus.flight.alt_ft, 8000.0, delta=80.0)
        self.assertEqual(self.bus.flight.fma_vert, "ALT CSTR")
        self.assertAlmostEqual(self.bus.flight.ias_kt, 220.0, delta=8.0)

    def test_presets_apu_running_and_ready_for_taxi(self) -> None:
        self.assertTrue(self.sim.dispatch("preset.apu_running"))
        self.assertTrue(self.bus.apu.avail)
        self.assertTrue(self.bus.elec.du_powered)
        self.assertTrue(self.bus.adirs.att_valid)
        self.assertFalse(self.bus.engines.eng1.avail)

        self.assertTrue(self.sim.dispatch("preset.ready_for_taxi"))
        self.assertTrue(self.bus.engines.eng1.avail)
        self.assertTrue(self.bus.engines.eng2.avail)
        self.assertFalse(self.bus.apu.avail)
        self.assertEqual(self.bus.hyd.green_psi, 3000.0)
        self.assertEqual(self.bus.hyd.blue_psi, 3000.0)
        self.assertEqual(self.bus.hyd.yellow_psi, 3000.0)
        self.assertEqual(self.bus.flight.flaps_idx, 1)

    def test_waypoint_sequencing_and_discontinuity_hdg_reversion(self) -> None:
        self.sim.dispatch("preset.ready_for_taxi")
        # Build short custom leg right ahead of KJFK: WPT1 (~3 NM north) -> DISCO -> EGLL
        self.db.add_waypoint("WPT1", "FIX", 40.6900, -73.7789)
        self.db.add_waypoint("WPT2", "FIX", 40.7600, -73.7789)

        self._mcdu_type("KJFK/EGLL")
        self.sim.dispatch("mcdu.lsk", {"side": "R", "row": 1})
        self.sim.dispatch("mcdu.key_page", {"page": "F-PLN"})
        self._mcdu_type("WPT1")
        self.sim.dispatch("mcdu.lsk", {"side": "L", "row": 1})
        self._mcdu_type("WPT2")
        self.sim.dispatch("mcdu.lsk", {"side": "L", "row": 2})
        self.sim.dispatch("mcdu.lsk", {"side": "R", "row": 6})  # INSERT*

        # Delete WPT2 to leave a F-PLN DISCONTINUITY right after WPT1
        self.sim.dispatch("mcdu.key_clr")
        self.sim.dispatch("mcdu.lsk", {"side": "L", "row": 3})
        self.sim.dispatch("mcdu.lsk", {"side": "R", "row": 6})  # INSERT*
        self.assertTrue(self.fms.legs[2].is_discontinuity)

        snapshots = []
        self.fms.add_listener(snapshots.append)

        # Align northward on ground, takeoff, engage AP1 in managed NAV
        self.bus.flight.hdg_deg = 360.0
        self.bus.flight.trk_deg = 360.0
        self.sim.dispatch("flight.park_brk", {"on": False})
        self.sim.dispatch("engines.detent", {"detent": "TOGA"})
        self.sim.run_seconds(32.0)
        self.assertFalse(self.bus.flight.on_ground)
        self.assertEqual(self.bus.flight.active_wpt_ident, "WPT1")

        self.sim.dispatch("engines.detent", {"detent": "CL"})
        self.sim.dispatch("fcu.ap1", {"on": True})
        self.assertEqual(self.bus.flight.fma_lat, "NAV")

        # Fly across WPT1 (~3 NM at ~220 kt -> ~45s): sequences into DISCONTINUITY and reverts NAV -> HDG
        self.sim.run_seconds(60.0)
        self.assertEqual(self.fms.active_leg_idx, 2)
        self.assertFalse(self.bus.fcu.hdg_managed)
        self.assertEqual(self.bus.flight.fma_lat, "HDG")
        self.assertGreater(len(snapshots), 0)


if __name__ == "__main__":
    unittest.main()
