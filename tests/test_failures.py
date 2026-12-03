"""Headless tests for ECAM failure injection, SD auto-page, and dynamic checklist resolution."""

from __future__ import annotations

import tempfile
import unittest
from pathlib import Path

from fms import FmsState
from navdb import NavDatabase
from sim import AircraftBus, SimLoop, apply_ready_for_taxi


class TestEcamFailures(unittest.TestCase):
    def setUp(self) -> None:
        self.tmpdir = tempfile.TemporaryDirectory()
        self.db_path = Path(self.tmpdir.name) / "test_fail_nav.db"
        self.db = NavDatabase(self.db_path)
        self.fms = FmsState(self.db)
        self.bus = AircraftBus()
        apply_ready_for_taxi(self.bus, self.fms)
        self.sim = SimLoop(self.bus, self.fms)

    def tearDown(self) -> None:
        self.db.close()
        self.tmpdir.cleanup()

    def test_eng1_fire_checklist_and_extinguish(self) -> None:
        self.sim.dispatch("engines.detent", {"detent": "CL"})
        self.sim.run_seconds(2.0)

        # Inject ENG 1 FIRE
        self.sim.dispatch("failures.eng1_fire", {"active": True})
        self.sim.step(0.1)

        self.assertTrue(self.bus.ecam.master_warn)
        self.assertEqual(self.bus.ecam.sd_page, "ENG")
        self.assertEqual(len(self.bus.ecam.warnings), 1)
        alert = self.bus.ecam.warnings[0]
        self.assertEqual(alert.code, "ENG1_FIRE")
        self.assertEqual(alert.level, "RED")
        self.assertTrue(all(not a.done for a in alert.actions))

        # Master Warning pushbutton silences lamp while alert remains active
        self.sim.dispatch("ecam.master_warn_ack")
        self.assertFalse(self.bus.ecam.master_warn)
        self.assertEqual(len(self.bus.ecam.warnings), 1)

        # Execute ECAM actions one by one
        self.sim.dispatch("engines.detent1", {"detent": "IDLE"})
        self.assertTrue(self.bus.ecam.warnings[0].actions[0].done)

        self.sim.dispatch("engines.master1", {"on": False})
        self.assertTrue(self.bus.ecam.warnings[0].actions[1].done)

        self.sim.dispatch("engines.fire1_pull", {"pulled": True})
        self.assertTrue(self.bus.ecam.warnings[0].actions[2].done)

        # Discharge Agent 1 -> extinguishes fire, keeps aircraft powered on GEN 2 via BUS TIE
        self.sim.dispatch("engines.fire1_agent1")
        self.sim.run_seconds(3.0)
        self.assertFalse(self.bus.failures.eng1_fire)
        self.assertEqual(len(self.bus.ecam.warnings), 0)
        self.assertFalse(self.bus.engines.eng1.avail)
        self.assertTrue(self.bus.elec.ac1)
        self.assertTrue(self.bus.elec.du_powered)
        self.assertIn("ENG 1", self.bus.ecam.inop_systems)
        self.assertFalse(self.bus.ecam.sts_normal)

    def test_gen1_fault_bus_tie_transfer_and_checklist(self) -> None:
        self.sim.dispatch("failures.gen1_fault", {"active": True})
        self.sim.step(0.1)

        self.assertTrue(self.bus.ecam.master_caut)
        self.assertEqual(self.bus.ecam.sd_page, "ELEC")
        self.assertTrue(self.bus.elec.gen1_fault_light)
        # AC 1 stays powered via BUS TIE from GEN 2
        self.assertTrue(self.bus.elec.ac1)
        self.assertGreater(self.bus.elec.gen2_load_pct, 60.0)

        alert = self.bus.ecam.warnings[0]
        self.assertEqual(alert.code, "ELEC_GEN1_FAULT")
        self.assertFalse(alert.actions[0].done)

        # Perform checklist: GEN 1 -> OFF
        self.sim.dispatch("elec.gen1", {"on": False})
        self.assertTrue(self.bus.ecam.warnings[0].actions[0].done)
        self.assertFalse(self.bus.ecam.master_caut)

        # Clear caution -> transitions to STS page showing GEN 1 INOP
        self.sim.dispatch("ecam.clr")
        self.assertEqual(len(self.bus.ecam.warnings), 0)
        self.assertEqual(self.bus.ecam.sd_page, "STS")
        self.assertIn("GEN 1", self.bus.ecam.inop_systems)

    def test_hyd_g_lo_pr_and_checklist_resolution(self) -> None:
        self.sim.dispatch("failures.hyd_g_lo_pr", {"active": True})
        self.sim.run_seconds(3.0)

        self.assertEqual(self.bus.hyd.green_psi, 0.0)
        self.assertEqual(self.bus.hyd.yellow_psi, 3000.0)
        self.assertEqual(self.bus.hyd.blue_psi, 3000.0)
        self.assertTrue(self.bus.ecam.master_caut)
        self.assertEqual(self.bus.ecam.sd_page, "HYD")

        alert = self.bus.ecam.warnings[0]
        self.assertEqual(alert.code, "HYD_G_LO_PR")
        self.assertEqual([a.done for a in alert.actions], [False, False])

        # Perform checklist: PTU -> OFF, ENG 1 PUMP -> OFF
        self.sim.dispatch("hyd.ptu", {"on": False})
        self.sim.dispatch("hyd.eng1_pump", {"on": False})
        self.assertEqual([a.done for a in self.bus.ecam.warnings[0].actions], [True, True])
        self.assertFalse(self.bus.ecam.master_caut)

        self.sim.dispatch("ecam.clr")
        self.assertEqual(self.bus.ecam.sd_page, "STS")
        self.assertIn("GREEN HYD", self.bus.ecam.inop_systems)

    def test_bleed1_fault_and_crossbleed_recovery(self) -> None:
        self.sim.dispatch("failures.bleed1_fault", {"active": True})
        self.sim.run_seconds(1.5)

        self.assertEqual(self.bus.bleed.left_duct_psi, 0.0)
        self.assertGreater(self.bus.bleed.right_duct_psi, 25.0)
        self.assertTrue(self.bus.ecam.master_caut)
        self.assertEqual(self.bus.ecam.sd_page, "BLEED")

        # Turn ENG 1 BLEED OFF -> checklist satisfied; open X-BLEED to restore Pack 1
        self.sim.dispatch("bleed.eng1", {"on": False})
        self.assertTrue(self.bus.ecam.warnings[0].actions[0].done)
        self.assertFalse(self.bus.ecam.master_caut)

        self.sim.dispatch("bleed.xbleed", {"mode": "OPEN"})
        self.sim.run_seconds(1.5)
        self.assertGreaterEqual(self.bus.bleed.left_duct_psi, 28.0)
        self.assertTrue(self.bus.bleed.pack1_flow)
        self.assertTrue(self.bus.bleed.pack2_flow)

    def test_red_priority_over_amber_and_ecp_recall(self) -> None:
        self.sim.dispatch("failures.gen1_fault", {"active": True})
        self.sim.step(0.1)
        self.assertEqual(self.bus.ecam.sd_page, "ELEC")

        # Inject Level 3 RED ENG 1 FIRE -> takes top slot and switches SD to ENG
        self.sim.dispatch("failures.eng1_fire", {"active": True})
        self.sim.step(0.1)
        self.assertEqual(self.bus.ecam.warnings[0].code, "ENG1_FIRE")
        self.assertEqual(self.bus.ecam.warnings[1].code, "ELEC_GEN1_FAULT")
        self.assertEqual(self.bus.ecam.sd_page, "ENG")

        # Clear top alert and recall via RCL
        self.sim.dispatch("ecam.clr")
        self.assertEqual(len(self.bus.ecam.warnings), 1)
        self.sim.dispatch("ecam.rcl")
        self.assertEqual(len(self.bus.ecam.warnings), 2)


if __name__ == "__main__":
    unittest.main()
