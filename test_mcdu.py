"""Unit tests for the MCDU navigation database and A320 FMS state machine."""

from __future__ import annotations

import tempfile
import unittest
from pathlib import Path

from fms import FmsState, NavSnapshot
from navdb import NavDatabase, great_circle_nm, initial_bearing_deg
from nd_ui import latlon_to_en_nm, rotate_en_for_heading


class TestMcdu(unittest.TestCase):
    def setUp(self) -> None:
        self.tmpdir = tempfile.TemporaryDirectory()
        self.db_path = Path(self.tmpdir.name) / "test_nav.db"
        self.db = NavDatabase(self.db_path)
        self.fms = FmsState(self.db)

    def tearDown(self) -> None:
        self.db.close()
        self.tmpdir.cleanup()

    def _type(self, text: str) -> None:
        for ch in text:
            self.fms.key_char(ch)

    def test_icao_lookup_and_math(self) -> None:
        kjfk = self.db.get_airport("kjfk")
        egll = self.db.get_airport("EGLL")
        self.assertIsNotNone(kjfk)
        self.assertIsNotNone(egll)
        dist = great_circle_nm(kjfk.lat, kjfk.lon, egll.lat, egll.lon)
        brg = initial_bearing_deg(kjfk.lat, kjfk.lon, egll.lat, egll.lon)
        self.assertGreater(dist, 2900)
        self.assertLess(dist, 3100)
        self.assertGreater(brg, 40)
        self.assertLess(brg, 65)

    def test_a320_tmpy_insert_erase_and_file(self) -> None:
        snapshots: list[NavSnapshot] = []
        self.fms.add_listener(snapshots.append)

        # INIT A: KJFK/EGLL
        self._type("KJFK/EGLL")
        self.fms.press_lsk("R", 1)
        self.assertEqual([l.ident for l in self.fms.legs], ["KJFK", "EGLL"])

        # Switch to F-PLN, insert BETTE -> enters TMPY F-PLN
        self.fms.key_page("F-PLN")
        self._type("BETTE")
        self.fms.press_lsk("L", 1)
        self.assertTrue(self.fms.is_tmpy)
        self.assertEqual([l.ident for l in self.fms.legs], ["KJFK", "EGLL"])
        self.assertIsNotNone(snapshots[-1].tmpy_legs)

        # Insert MALOT via airway UN858/MALOT while in TMPY
        self._type("UN858/MALOT")
        self.fms.press_lsk("L", 2)
        # Commit TMPY with R6 (INSERT*)
        self.fms.press_lsk("R", 6)
        self.assertFalse(self.fms.is_tmpy)
        self.assertEqual([l.ident for l in self.fms.legs], ["KJFK", "BETTE", "MALOT", "EGLL"])
        self.assertEqual(self.fms.legs[2].via, "UN858")

        # Test TMPY ERASE (L6)
        self._type("ACK")
        self.fms.press_lsk("L", 1)
        self.assertTrue(self.fms.is_tmpy)
        self.fms.press_lsk("L", 6)  # ERASE
        self.assertFalse(self.fms.is_tmpy)
        self.assertEqual([l.ident for l in self.fms.legs], ["KJFK", "BETTE", "MALOT", "EGLL"])

        # File flight plan (L6 on active F-PLN)
        self.fms.press_lsk("L", 6)
        self.assertEqual(self.fms.scratchpad, "F-PLN FILED")
        self.assertIsNotNone(self.fms.last_filed_id)

        # Load into a fresh FMS instance
        fms2 = FmsState(self.db)
        self.assertTrue(fms2.load_filed_plan(self.fms.last_filed_id))
        self.assertEqual([l.ident for l in fms2.legs], ["KJFK", "BETTE", "MALOT", "EGLL"])

    def test_lat_rev_departure_arrival_and_discontinuity(self) -> None:
        self._type("KJFK/EGLL")
        self.fms.press_lsk("R", 1)
        self.fms.key_page("F-PLN")

        # Click L1 (KJFK) with empty scratchpad -> LAT REV -> L1 DEPARTURE -> L1 (04L)
        self.fms.press_lsk("L", 1)
        self.assertEqual(self.fms.page, "LAT_REV")
        self.fms.press_lsk("L", 1)
        self.assertEqual(self.fms.page, "DEPARTURE")
        self.fms.press_lsk("L", 1)
        self.assertEqual(self.fms.page, "F-PLN")
        self.assertTrue(self.fms.is_tmpy)
        self.fms.press_lsk("R", 6)  # INSERT*
        self.assertEqual(self.fms.dep_runway, "04L")
        self.assertEqual([l.ident for l in self.fms.legs], ["KJFK", "KJFK04L", "EGLL"])

        # Insert BETTE after KJFK04L, commit, then CLR BETTE -> creates discontinuity -> CLR closes it
        self._type("BETTE")
        self.fms.press_lsk("L", 2)
        self.fms.press_lsk("R", 6)  # INSERT*
        self.assertEqual([l.ident for l in self.fms.legs], ["KJFK", "KJFK04L", "BETTE", "EGLL"])

        self.fms.key_clr()
        self.fms.press_lsk("L", 3)  # CLR BETTE
        self.fms.press_lsk("R", 6)  # INSERT*
        self.assertTrue(self.fms.legs[2].is_discontinuity)

        self.fms.key_clr()
        self.fms.press_lsk("L", 3)  # CLR discontinuity
        self.fms.press_lsk("R", 6)  # INSERT*
        self.assertEqual([l.ident for l in self.fms.legs], ["KJFK", "KJFK04L", "EGLL"])

    def test_vert_rev_constraints(self) -> None:
        self._type("KJFK/EGLL")
        self.fms.press_lsk("R", 1)
        self.fms.key_page("F-PLN")
        self._type("BETTE")
        self.fms.press_lsk("L", 1)
        self.fms.press_lsk("R", 6)  # INSERT*

        # Inline R2 constraint: 250/FL180
        self._type("250/FL180")
        self.fms.press_lsk("R", 2)
        self.fms.press_lsk("R", 6)  # INSERT*
        self.assertEqual(self.fms.legs[1].spd_kt, 250)
        self.assertEqual(self.fms.legs[1].alt_ft, 18000)

    def test_unknown_icao_shows_not_in_database(self) -> None:
        self._type("ZZZZ/EGLL")
        self.fms.press_lsk("R", 1)
        self.assertEqual(self.fms.scratchpad, "NOT IN DATABASE")

    def test_overfly_dir_to_and_delete_filed_plan(self) -> None:
        self._type("KJFK/EGLL")
        self.fms.press_lsk("R", 1)
        self.fms.key_page("F-PLN")
        self._type("BETTE")
        self.fms.press_lsk("L", 1)
        self._type("MALOT")
        self.fms.press_lsk("L", 2)
        self.fms.press_lsk("R", 6)  # INSERT*

        # Toggle overfly on BETTE
        self.fms.key_char("Δ")
        self.fms.press_lsk("L", 2)
        self.fms.press_lsk("R", 6)  # INSERT*
        self.assertTrue(self.fms.legs[1].overfly)
        self.assertEqual(self.fms.legs[1].ident, "BETTEΔ")

        # DIR page: pick L4 (MALOT, since L2=KJFK, L3=BETTE, L4=MALOT)
        self.fms.key_page("DIR")
        self.fms.press_lsk("L", 4)
        self.assertEqual(self.fms.page, "F-PLN")
        self.assertEqual(self.fms.active_leg_idx, 2)

        # File plan, open DATA_PLANS, clear "F-PLN FILED" message then delete with CLR + L1
        self.fms.press_lsk("L", 6)
        self.assertEqual(self.fms.scratchpad, "F-PLN FILED")
        self.fms.press_lsk("R", 6)
        self.assertEqual(self.fms.page, "DATA_PLANS")
        self.assertEqual(len(self.db.list_filed_plans()), 1)
        self.fms.key_clr()  # clears "F-PLN FILED"
        self.fms.key_clr()  # enters "CLR"
        self.assertEqual(self.fms.scratchpad, "CLR")
        self.fms.press_lsk("L", 1)
        self.assertEqual(len(self.db.list_filed_plans()), 0)

    def test_simbrief_levc_lemd_import_and_pilot_waypoint(self) -> None:
        sample_ofp = """
                                   298                     3.8   0.2
VALENCIA    N3929.4      ...  59   299         M021
LEVC       W00028.9 0000 ...       159  380               ....  ....

CENTA8A                      188   299  .65 288/021  M24   3.2   0.8
CALLES (VAL N3942.4 0005 ...  56   299         M021  M01
CLS        W00059.2 0005 ...  27   132  380          359  ....  ....
117.55

CENTA8A                      190   300  .65 288/022  M25   3.2   0.8
T O C       N3942.5 0001 ...  66   299  402    M022  M02
           W00059.3 0006 ...   0   132  380       2  358  ....  ....

MADRID FIR/UIR
-LECM       N3945.2 0000 ...
           W00105.6 0006 ...   5   127

CENTA8A                      190   298  .56 288/022  M25   3.1   1.0
CENTA       N3954.0 0004 ...  73   299  342    M022  M02
CENTA      W00125.9 0010 ...  19   108  320       2  358  ....  ....

N733                         190   298  .56 307/025  M24   2.9   1.1
PRADO       N4008.9 0006 ...  70   299  343    M025  M01
PRADO      W00200.6 0016 ...  30    78  318       4  350  ....  ....

PRADO3D                      190   269  .56 307/025  M24   2.9   1.2
MD550       N4015.7 0002 ...  58   269  342    M025  M01
MD550      W00216.9 0018 ...  14    64  317       4  350  ....  ....

PRADO3D                      190   270  .56 307/025  M24   2.8   1.2
T O D       N4015.7 0001 ...  59   269  342    M020  M01
           W00222.2 0019 ...   4    60  322       4  349  ....  ....

PRADO3D                      140   269  .59 295/019  M15   2.8   1.3
SIRGU       N4015.6 0002 ...  60   269         M017  M02
SIRGU      W00236.0 0021 ...  11    49  353          346  ....  ....

PRADO3D                      087   303  .44 325/020  M04   2.7   1.4
RUDBI       N4015.5 0005 ...  50   303         M012  M02
RUDBI      W00308.2 0026 ...  25    24  272          346  ....  ....

PRADO3D                                                    2.6   1.5
ADOLFO SUAR N4028.3 0008 ...
LEMD       W00333.6 0034 ...  24
"""
        ok = self.fms.import_simbrief_text(sample_ofp)
        self.assertTrue(ok)
        self.assertEqual(self.fms.origin, "LEVC")
        self.assertEqual(self.fms.destination, "LEMD")
        self.assertEqual(self.fms.cruise_fl, 190)
        self.assertEqual(
            [l.ident for l in self.fms.legs],
            ["LEVC", "CLS", "CENTA", "PRADO", "MD550", "SIRGU", "RUDBI", "LEMD"],
        )
        self.assertEqual(self.fms.legs[1].via, "CENTA8A")
        self.assertEqual(self.fms.legs[3].via, "N733")
        self.assertEqual(self.fms.legs[4].via, "PRADO3D")
        self.assertEqual(self.fms.legs[6].alt_ft, 8700)
        # Missing fixes were persisted to DB
        self.assertIsNotNone(self.db.get_waypoint("CENTA"))
        self.assertIsNotNone(self.db.get_waypoint("RUDBI"))

        # Test DATA -> NEW WAYPOINT (PILOT_WPT)
        self.fms.key_page("DATA")
        self.fms.press_lsk("L", 2)
        self.assertEqual(self.fms.page, "PILOT_WPT")
        self._type("MYFIX")
        self.fms.press_lsk("L", 1)
        self._type("N4010.0/W00210.0")
        self.fms.press_lsk("L", 2)
        self.fms.press_lsk("R", 6)  # STORE*
        self.assertEqual(self.fms.scratchpad, "WPT STORED")
        self.assertIsNotNone(self.db.get_waypoint("MYFIX"))

    def test_nd_projection_and_plan_scroll_sync(self) -> None:
        # 1 degree north == 60 NM north, 0 NM east
        east, north = latlon_to_en_nm(40.0, -3.0, 41.0, -3.0)
        self.assertAlmostEqual(east, 0.0, places=3)
        self.assertAlmostEqual(north, 60.0, places=3)

        # Rotate due-east waypoint (10, 0) for heading 090 -> straight up (0, 10)
        xr, yu = rotate_en_for_heading(10.0, 0.0, 90.0)
        self.assertAlmostEqual(xr, 0.0, places=3)
        self.assertAlmostEqual(yu, 10.0, places=3)

        # Verify MCDU F-PLN scroll updates NavSnapshot.scroll_offset for ND PLAN mode
        snaps: list[NavSnapshot] = []
        self.fms.add_listener(snaps.append)
        self._type("KJFK/EGLL")
        self.fms.press_lsk("R", 1)
        self.fms.key_page("F-PLN")
        for w in ("BETTE", "ACK", "TUSKY", "MALOT"):
            self._type(w)
            self.fms.press_lsk("L", 1)
        self.fms.press_lsk("R", 6)  # INSERT*
        self.assertEqual(snaps[-1].scroll_offset, 0)
        self.fms.key_scroll(1)
        self.assertEqual(snaps[-1].scroll_offset, 1)


if __name__ == "__main__":
    unittest.main()
