"""Airbus A320-style Flight Management System (FMS) state machine and MCDU page renderer.

Exposes a clean `NavSnapshot` + listener API (`add_listener`, `get_nav_snapshot`) so an
external MFD / Navigation Display (ND) can subscribe and render active (green) and
temporary (yellow dashed) flight plans without coupling to the MCDU UI.
"""

from __future__ import annotations

import copy
from dataclasses import dataclass
from typing import Callable, Optional

from navdb import NavDatabase, Waypoint, great_circle_nm, initial_bearing_deg
from simbrief_parser import parse_coord_pair, parse_simbrief_navlog

# Display colors supported by the MCDU UI
WHITE = "#F4F6F8"
GREEN = "#39E75F"
CYAN = "#38BDF8"
AMBER = "#FBBF24"
MAGENTA = "#E879F9"
DIM = "#64748B"

STATUS_MESSAGES = {
    "NOT IN DATABASE",
    "FORMAT ERROR",
    "NO F-PLN",
    "F-PLN FILED",
    "TMPY F-PLN ACTIVE",
    "NOT ALLOWED",
    "WPT STORED",
    "AOC ACT F-PLN UPLINK",
    "INVALID OFP",
}


@dataclass
class McduLine:
    left: str = ""
    right: str = ""
    center: str = ""
    left_color: str = WHITE
    right_color: str = WHITE
    center_color: str = WHITE
    small: bool = False


@dataclass
class FplnLeg:
    waypoint: Optional[Waypoint]
    alt_ft: Optional[int] = None
    spd_kt: Optional[int] = None
    via: str = "DCT"
    is_discontinuity: bool = False
    is_runway: bool = False
    overfly: bool = False

    @property
    def ident(self) -> str:
        if self.is_discontinuity or self.waypoint is None:
            return "---F-PLN DISCONTINUITY---"
        return f"{self.waypoint.ident}Δ" if self.overfly else self.waypoint.ident


@dataclass(frozen=True)
class NavSnapshot:
    """Read-only navigation state snapshot designed for an MFD / Navigation Display."""

    origin: str
    destination: str
    dep_runway: str
    arr_runway: str
    flt_nbr: str
    cruise_fl: int
    active_legs: tuple[FplnLeg, ...]
    tmpy_legs: Optional[tuple[FplnLeg, ...]]
    active_leg_idx: int
    scroll_offset: int
    total_distance_nm: float


class FmsState:
    """Core A320 MCDU / FMS logic with TMPY F-PLN, LAT/VERT REV, DEP/ARR, and ND hooks."""

    def __init__(self, db: NavDatabase) -> None:
        self.db = db
        self.page: str = "INIT_A"
        self.scratchpad: str = ""
        self.scroll_offset: int = 0

        # INIT A / B fields
        self.origin: str = ""
        self.destination: str = ""
        self.dep_runway: str = ""
        self.arr_runway: str = ""
        self.tmpy_dep_runway: Optional[str] = None
        self.tmpy_arr_runway: Optional[str] = None
        self.flt_nbr: str = "AAL100"
        self.co_rte: str = ""
        self.cruise_fl: int = 350
        self.cost_index: int = 30
        self.zfw: str = "142.5/28.0"
        self.block_fuel: str = "18.4"

        # PERF fields
        self.v1: int = 142
        self.vr: int = 148
        self.v2: int = 154

        # RAD NAV fields
        self.vor1: str = "115.90"
        self.vor2: str = "113.60"
        self.ils: str = "110.90"
        self.adf1: str = "382.0"

        # Active & Temporary (A320 yellow) flight plan legs
        self.legs: list[FplnLeg] = []
        self.tmpy_legs: Optional[list[FplnLeg]] = None
        self.active_leg_idx: int = 0
        self.rev_leg_idx: int = 0
        self.last_filed_id: Optional[int] = None

        # Pilot-defined waypoint editor state
        self.pw_ident: str = ""
        self.pw_coords: Optional[tuple[float, float]] = None
        self.pw_coords_str: str = ""

        # Optional UI callback triggered by INIT A -> R2 (INIT REQUEST*)
        self.on_init_request: Optional[Callable[[], None]] = None

        # Observer callbacks for future MFD / ND
        self._listeners: list[Callable[[NavSnapshot], None]] = []

    # ------------------------------------------------------------------
    # MFD / ND Integration API
    # ------------------------------------------------------------------
    def add_listener(self, callback: Callable[[NavSnapshot], None]) -> None:
        if callback not in self._listeners:
            self._listeners.append(callback)

    def remove_listener(self, callback: Callable[[NavSnapshot], None]) -> None:
        if callback in self._listeners:
            self._listeners.remove(callback)

    def get_nav_snapshot(self) -> NavSnapshot:
        return NavSnapshot(
            origin=self.origin,
            destination=self.destination,
            dep_runway=self.tmpy_dep_runway if self.tmpy_dep_runway is not None else self.dep_runway,
            arr_runway=self.tmpy_arr_runway if self.tmpy_arr_runway is not None else self.arr_runway,
            flt_nbr=self.flt_nbr,
            cruise_fl=self.cruise_fl,
            active_legs=tuple(copy.deepcopy(self.legs)),
            tmpy_legs=tuple(copy.deepcopy(self.tmpy_legs)) if self.tmpy_legs is not None else None,
            active_leg_idx=self.active_leg_idx,
            scroll_offset=self.scroll_offset,
            total_distance_nm=self.total_distance_nm(),
        )

    def _notify(self) -> None:
        if not self._listeners:
            return
        snap = self.get_nav_snapshot()
        for cb in list(self._listeners):
            cb(snap)

    # ------------------------------------------------------------------
    # Active vs Temporary Flight Plan Helpers
    # ------------------------------------------------------------------
    @property
    def is_tmpy(self) -> bool:
        return self.tmpy_legs is not None

    def _display_legs(self) -> list[FplnLeg]:
        return self.tmpy_legs if self.tmpy_legs is not None else self.legs

    def _ensure_tmpy(self) -> list[FplnLeg]:
        if self.tmpy_legs is None:
            self.tmpy_legs = copy.deepcopy(self.legs)
            self.tmpy_dep_runway = self.dep_runway
            self.tmpy_arr_runway = self.arr_runway
        return self.tmpy_legs

    def commit_tmpy(self) -> None:
        if self.tmpy_legs is not None:
            self.legs = self.tmpy_legs
            self.tmpy_legs = None
            if self.tmpy_dep_runway is not None:
                self.dep_runway = self.tmpy_dep_runway
                self.tmpy_dep_runway = None
            if self.tmpy_arr_runway is not None:
                self.arr_runway = self.tmpy_arr_runway
                self.tmpy_arr_runway = None
            self.active_leg_idx = min(self.active_leg_idx, max(0, len(self.legs) - 1))
            self.scroll_offset = min(self.scroll_offset, max(0, len(self.legs) - 4))
            self._notify()

    def erase_tmpy(self) -> None:
        self.tmpy_legs = None
        self.tmpy_dep_runway = None
        self.tmpy_arr_runway = None
        self.scroll_offset = min(self.scroll_offset, max(0, len(self.legs) - 4))
        self._notify()

    # ------------------------------------------------------------------
    # Keypad & Scratchpad
    # ------------------------------------------------------------------
    def key_char(self, ch: str) -> None:
        if self.scratchpad in STATUS_MESSAGES:
            self.scratchpad = ""
        if len(self.scratchpad) < 22:
            self.scratchpad += ch.upper()

    def key_clr(self) -> None:
        if self.scratchpad in STATUS_MESSAGES:
            self.scratchpad = ""
        elif self.scratchpad:
            self.scratchpad = self.scratchpad[:-1]
        else:
            self.scratchpad = "CLR"

    def key_clear_scratchpad(self) -> None:
        self.scratchpad = ""

    def key_page(self, page: str) -> None:
        self.page = page
        self.scroll_offset = 0

    def key_scroll(self, delta: int) -> None:
        if self.page == "F-PLN":
            max_off = max(0, len(self._display_legs()) - 4)
            new_off = max(0, min(max_off, self.scroll_offset + delta))
            if new_off != self.scroll_offset:
                self.scroll_offset = new_off
                self._notify()
        elif self.page == "DATA_PLANS":
            plans = self.db.list_filed_plans(limit=50)
            max_off = max(0, len(plans) - 4)
            self.scroll_offset = max(0, min(max_off, self.scroll_offset + delta))
        elif self.page in ("DEPARTURE", "ARRIVAL"):
            rwys = self._current_proc_runways()
            max_off = max(0, len(rwys) - 4)
            self.scroll_offset = max(0, min(max_off, self.scroll_offset + delta))

    # ------------------------------------------------------------------
    # LSK Dispatch
    # ------------------------------------------------------------------
    def press_lsk(self, side: str, row: int) -> None:
        """Handle L1-L6 or R1-R6."""
        handler = {
            "INIT_A": self._lsk_init_a,
            "INIT_B": self._lsk_init_b,
            "F-PLN": self._lsk_fpln,
            "LAT_REV": self._lsk_lat_rev,
            "VERT_REV": self._lsk_vert_rev,
            "DEPARTURE": self._lsk_departure,
            "ARRIVAL": self._lsk_arrival,
            "DIR": self._lsk_dir,
            "PROG": self._lsk_prog,
            "PERF": self._lsk_perf,
            "RAD_NAV": self._lsk_rad_nav,
            "DATA": self._lsk_data,
            "DATA_PLANS": self._lsk_data_plans,
            "PILOT_WPT": self._lsk_pilot_wpt,
        }.get(self.page)
        if handler:
            handler(side, row)

    def _consume_scratchpad(self) -> str:
        val = self.scratchpad.strip().upper()
        self.scratchpad = ""
        return val

    # ------------------------------------------------------------------
    # Page Handlers
    # ------------------------------------------------------------------
    def _lsk_init_a(self, side: str, row: int) -> None:
        if side == "R" and row == 1:
            val = self._consume_scratchpad()
            if "/" not in val:
                self.scratchpad = "FORMAT ERROR"
                return
            orig, dest = (p.strip() for p in val.split("/", 1))
            apt_o = self.db.get_airport(orig)
            apt_d = self.db.get_airport(dest)
            if not apt_o or not apt_d:
                self.scratchpad = "NOT IN DATABASE"
                return
            self.origin = apt_o.icao
            self.destination = apt_d.icao
            self.dep_runway = ""
            self.arr_runway = ""
            self.tmpy_legs = None
            self.tmpy_dep_runway = None
            self.tmpy_arr_runway = None
            self._rebuild_endpoints(apt_o, apt_d)
            self._notify()
        elif side == "R" and row == 2:
            if self.on_init_request:
                self.on_init_request()
        elif side == "L" and row == 3:
            val = self._consume_scratchpad()
            if val:
                self.flt_nbr = val[:10]
                self._notify()
        elif side == "L" and row == 1:
            val = self._consume_scratchpad()
            if val:
                self.co_rte = val[:10]
        elif side == "L" and row == 5:
            val = self._consume_scratchpad()
            if val.isdigit():
                self.cost_index = max(0, min(999, int(val)))
            elif val:
                self.scratchpad = "FORMAT ERROR"
        elif side == "L" and row == 6:
            val = self._consume_scratchpad()
            if val.startswith("FL"):
                val = val[2:]
            if val.isdigit():
                self.cruise_fl = max(10, min(450, int(val)))
                self._notify()
            elif val:
                self.scratchpad = "FORMAT ERROR"
        elif side == "R" and row == 6:
            self.page = "INIT_B"

    def _lsk_init_b(self, side: str, row: int) -> None:
        if side == "R" and row == 1:
            val = self._consume_scratchpad()
            if val:
                self.zfw = val[:10]
        elif side == "R" and row == 2:
            val = self._consume_scratchpad()
            if val:
                self.block_fuel = val[:6]
        elif side == "L" and row == 6:
            self.page = "INIT_A"

    def _lsk_fpln(self, side: str, row: int) -> None:
        # Row 6: TMPY ERASE/INSERT* or FILE/PLANS
        if row == 6:
            if self.is_tmpy:
                if side == "L":
                    self.erase_tmpy()
                else:
                    self.commit_tmpy()
                return
            if side == "L":
                if not self.origin or not self.destination or len(self.legs) < 2:
                    self.scratchpad = "NO F-PLN"
                    return
                enroute = [
                    leg.waypoint.ident
                    for leg in self.legs[1:-1]
                    if not leg.is_discontinuity and not leg.is_runway and leg.waypoint is not None
                ]
                self.last_filed_id = self.db.file_flight_plan(
                    self.flt_nbr, self.origin, self.destination, self.cruise_fl, enroute
                )
                self.scratchpad = "F-PLN FILED"
                return
            if side == "R":
                self.key_page("DATA_PLANS")
                return

        if not (1 <= row <= 4):
            return

        legs = self._display_legs()
        leg_idx = self.scroll_offset + (row - 1)
        if leg_idx >= len(legs):
            return

        if side == "L":
            val = self._consume_scratchpad()
            if val == "Δ":
                if legs[leg_idx].is_discontinuity:
                    return
                target_legs = self._ensure_tmpy()
                target_legs[leg_idx].overfly = not target_legs[leg_idx].overfly
                self._notify()
                return

            if val == "CLR":
                target_legs = self._ensure_tmpy()
                if target_legs[leg_idx].is_discontinuity:
                    target_legs.pop(leg_idx)
                    self.scroll_offset = min(self.scroll_offset, max(0, len(target_legs) - 4))
                    self._notify()
                    return
                if 0 < leg_idx < len(target_legs) - 1:
                    target_legs.pop(leg_idx)
                    # Insert a discontinuity if removing an enroute fix between two legs
                    if leg_idx < len(target_legs) and not target_legs[leg_idx].is_discontinuity:
                        if not target_legs[leg_idx - 1].is_discontinuity:
                            target_legs.insert(leg_idx, FplnLeg(waypoint=None, is_discontinuity=True))
                    self.scroll_offset = min(self.scroll_offset, max(0, len(target_legs) - 4))
                    self._notify()
                else:
                    self.scratchpad = "NOT ALLOWED"
                return

            if not val:
                # Open A320 LAT REV page for this leg (unless discontinuity)
                if legs[leg_idx].is_discontinuity:
                    return
                self.rev_leg_idx = leg_idx
                self.scroll_offset = 0
                self.page = "LAT_REV"
                return

            # Quick inline waypoint insertion (supports "WPT" or "AWY/WPT")
            self._insert_waypoint_spec(val, leg_idx)
            return

        if side == "R":
            if legs[leg_idx].is_discontinuity:
                return
            val = self._consume_scratchpad()
            if not val:
                self.rev_leg_idx = leg_idx
                self.page = "VERT_REV"
                return
            if not self._apply_constraint_str(leg_idx, val):
                self.scratchpad = "FORMAT ERROR"

    def _lsk_lat_rev(self, side: str, row: int) -> None:
        legs = self._display_legs()
        if self.rev_leg_idx >= len(legs):
            self.key_page("F-PLN")
            return
        leg = legs[self.rev_leg_idx]
        is_orig = self.rev_leg_idx == 0 and leg.waypoint is not None and leg.waypoint.ident == self.origin
        is_dest = (
            self.rev_leg_idx == len(legs) - 1
            and leg.waypoint is not None
            and leg.waypoint.ident == self.destination
        )

        if side == "L" and row == 6:
            self.key_page("F-PLN")
            return

        if side == "L" and row == 1 and is_orig:
            self.scroll_offset = 0
            self.page = "DEPARTURE"
            return

        if side == "R" and row == 1 and is_dest:
            self.scroll_offset = 0
            self.page = "ARRIVAL"
            return

        if side == "R" and row == 2 and not is_dest:
            val = self._consume_scratchpad()
            if not val:
                return
            if self._insert_waypoint_spec(val, self.rev_leg_idx):
                self.key_page("F-PLN")
            return

    def _lsk_departure(self, side: str, row: int) -> None:
        if side == "L" and row == 6:
            self.key_page("F-PLN")
            return
        if side == "L" and 1 <= row <= 4:
            rwys = self._current_proc_runways()
            idx = self.scroll_offset + (row - 1)
            if idx < len(rwys):
                rwy = rwys[idx]
                target = self._ensure_tmpy()
                self.tmpy_dep_runway = rwy
                apt = self.db.get_airport(self.origin)
                if apt:
                    rwy_wpt = Waypoint(f"{apt.icao}{rwy}", "RWY", apt.lat, apt.lon)
                    # Replace existing departure runway leg or insert right after origin
                    if len(target) > 1 and target[1].is_runway and target[1].via == "DEP":
                        target[1] = FplnLeg(waypoint=rwy_wpt, alt_ft=apt.elevation_ft, via="DEP", is_runway=True)
                    else:
                        target.insert(1, FplnLeg(waypoint=rwy_wpt, alt_ft=apt.elevation_ft, via="DEP", is_runway=True))
                self._notify()
                self.key_page("F-PLN")

    def _lsk_arrival(self, side: str, row: int) -> None:
        if side == "L" and row == 6:
            self.key_page("F-PLN")
            return
        if side == "L" and 1 <= row <= 4:
            rwys = self._current_proc_runways()
            idx = self.scroll_offset + (row - 1)
            if idx < len(rwys):
                rwy = rwys[idx]
                target = self._ensure_tmpy()
                self.tmpy_arr_runway = rwy
                apt = self.db.get_airport(self.destination)
                if apt:
                    rwy_wpt = Waypoint(f"{apt.icao}{rwy}", "RWY", apt.lat, apt.lon)
                    # Replace existing arrival runway leg or insert right before destination
                    if len(target) >= 2 and target[-2].is_runway and target[-2].via == "ARR":
                        target[-2] = FplnLeg(waypoint=rwy_wpt, alt_ft=apt.elevation_ft, via="ARR", is_runway=True)
                    else:
                        target.insert(
                            len(target) - 1,
                            FplnLeg(waypoint=rwy_wpt, alt_ft=apt.elevation_ft, via="ARR", is_runway=True),
                        )
                self._notify()
                self.key_page("F-PLN")

    def _lsk_vert_rev(self, side: str, row: int) -> None:
        if side == "L" and row == 6:
            self.key_page("F-PLN")
            return
        val = self._consume_scratchpad()
        if not val:
            return
        if side == "L" and row == 3:
            if val.isdigit():
                target = self._ensure_tmpy()
                target[self.rev_leg_idx].spd_kt = int(val)
                self._notify()
            else:
                self.scratchpad = "FORMAT ERROR"
        elif side == "R" and row == 3:
            alt = self._parse_alt(val)
            if alt is not None:
                target = self._ensure_tmpy()
                target[self.rev_leg_idx].alt_ft = alt
                self._notify()
            else:
                self.scratchpad = "FORMAT ERROR"

    def _lsk_dir(self, side: str, row: int) -> None:
        if side != "L":
            return
        if row == 1:
            val = self._consume_scratchpad()
            if not val:
                return
            for i, leg in enumerate(self.legs):
                if leg.waypoint and leg.waypoint.ident == val:
                    self.active_leg_idx = i
                    self._notify()
                    self.page = "F-PLN"
                    return
            wpt = self.db.get_waypoint(val)
            if not wpt:
                self.scratchpad = "NOT IN DATABASE"
                return
            self.legs.insert(self.active_leg_idx, FplnLeg(waypoint=wpt, alt_ft=self.cruise_fl * 100, spd_kt=290))
            self._notify()
            self.page = "F-PLN"
            return
        if 2 <= row <= 5:
            upcoming = [
                i for i, leg in enumerate(self.legs)
                if i >= self.active_leg_idx and not leg.is_discontinuity and leg.waypoint is not None
            ]
            pick = row - 2
            if pick < len(upcoming):
                self.active_leg_idx = upcoming[pick]
                self._notify()
                self.page = "F-PLN"

    def _lsk_prog(self, side: str, row: int) -> None:
        if side == "L" and row == 1:
            val = self._consume_scratchpad()
            if val.startswith("FL"):
                val = val[2:]
            if val.isdigit():
                self.cruise_fl = max(10, min(450, int(val)))
                self._notify()

    def _lsk_perf(self, side: str, row: int) -> None:
        val = self._consume_scratchpad()
        if not val.isdigit():
            if val:
                self.scratchpad = "FORMAT ERROR"
            return
        spd = int(val)
        if side == "L" and row == 1:
            self.v1 = spd
        elif side == "L" and row == 2:
            self.vr = spd
        elif side == "L" and row == 3:
            self.v2 = spd

    def _lsk_rad_nav(self, side: str, row: int) -> None:
        val = self._consume_scratchpad()
        if not val:
            return
        if side == "L" and row == 1:
            self.vor1 = val[:6]
        elif side == "R" and row == 1:
            self.vor2 = val[:6]
        elif side == "L" and row == 3:
            self.ils = val[:6]
        elif side == "L" and row == 5:
            self.adf1 = val[:6]

    def _lsk_data(self, side: str, row: int) -> None:
        if side == "L" and row == 1:
            self.key_page("DATA_PLANS")
        elif side == "L" and row == 2:
            self.pw_ident = ""
            self.pw_coords = None
            self.pw_coords_str = ""
            self.key_page("PILOT_WPT")

    def _lsk_pilot_wpt(self, side: str, row: int) -> None:
        if side == "L" and row == 6:
            self.key_page("DATA")
            return
        if side == "L" and row == 1:
            val = self._consume_scratchpad()
            if val and len(val) <= 6 and val.isalnum():
                self.pw_ident = val
            elif val:
                self.scratchpad = "FORMAT ERROR"
        elif side == "L" and row == 2:
            val = self._consume_scratchpad()
            coords = parse_coord_pair(val)
            if coords:
                self.pw_coords = coords
                self.pw_coords_str = f"{coords[0]:+.4f}/{coords[1]:+.4f}"
            elif val:
                self.scratchpad = "FORMAT ERROR"
        elif side == "R" and row == 6:
            if not self.pw_ident or not self.pw_coords:
                self.scratchpad = "FORMAT ERROR"
                return
            self.db.add_waypoint(self.pw_ident, "FIX", self.pw_coords[0], self.pw_coords[1])
            self.scratchpad = "WPT STORED"
            self.pw_ident = ""
            self.pw_coords = None
            self.pw_coords_str = ""

    def _lsk_data_plans(self, side: str, row: int) -> None:
        if side == "L" and row == 6:
            self.key_page("F-PLN")
            return
        if side == "L" and 1 <= row <= 4:
            plans = self.db.list_filed_plans(limit=50)
            idx = self.scroll_offset + (row - 1)
            if idx < len(plans):
                val = self._consume_scratchpad()
                plan = plans[idx]
                if val == "CLR":
                    self.db.delete_filed_plan(plan.plan_id)
                    self.scroll_offset = min(self.scroll_offset, max(0, len(plans) - 5))
                    return
                self.load_filed_plan(plan.plan_id)
                self.key_page("F-PLN")

    # ------------------------------------------------------------------
    # Helpers
    # ------------------------------------------------------------------
    def _current_proc_runways(self) -> tuple[str, ...]:
        icao = self.origin if self.page == "DEPARTURE" else self.destination
        apt = self.db.get_airport(icao) if icao else None
        if apt and apt.runways:
            return apt.runways
        return ("09", "27")

    def _insert_waypoint_spec(self, spec: str, after_idx: int) -> bool:
        via = "DCT"
        ident = spec
        if "/" in spec:
            via_part, ident_part = spec.split("/", 1)
            via = via_part.strip()[:7] or "DCT"
            ident = ident_part.strip()

        # Use nearest preceding leg coordinates so duplicate global idents (e.g. CENTA, PRADO)
        # resolve to the one along our route.
        cur_legs = self._display_legs()
        ref_lat, ref_lon = None, None
        for j in range(min(after_idx, len(cur_legs) - 1), -1, -1):
            if not cur_legs[j].is_discontinuity and cur_legs[j].waypoint is not None:
                ref_lat, ref_lon = cur_legs[j].waypoint.lat, cur_legs[j].waypoint.lon
                break

        wpt = self.db.get_waypoint(ident, ref_lat=ref_lat, ref_lon=ref_lon)
        if not wpt:
            self.scratchpad = "NOT IN DATABASE"
            return False
        target = self._ensure_tmpy()
        # Insert after `after_idx`, but never after the destination airport
        insert_at = min(len(target) - 1, after_idx + 1) if target else 0
        # If the next slot was a discontinuity, replace it cleanly
        if insert_at < len(target) and target[insert_at].is_discontinuity:
            target[insert_at] = FplnLeg(waypoint=wpt, alt_ft=self.cruise_fl * 100, spd_kt=290, via=via)
        else:
            target.insert(insert_at, FplnLeg(waypoint=wpt, alt_ft=self.cruise_fl * 100, spd_kt=290, via=via))
        self._notify()
        return True

    @staticmethod
    def _parse_alt(text: str) -> Optional[int]:
        s = text.strip().upper()
        if s.startswith("FL") and s[2:].isdigit():
            return int(s[2:]) * 100
        if s.isdigit():
            val = int(s)
            return val * 100 if val <= 450 else val
        return None

    def _apply_constraint_str(self, leg_idx: int, val: str) -> bool:
        target = self._ensure_tmpy()
        if "/" in val:
            spd_s, alt_s = val.split("/", 1)
            spd_s, alt_s = spd_s.strip(), alt_s.strip()
            if spd_s:
                if not spd_s.isdigit():
                    return False
                target[leg_idx].spd_kt = int(spd_s)
            if alt_s:
                alt = self._parse_alt(alt_s)
                if alt is None:
                    return False
                target[leg_idx].alt_ft = alt
            self._notify()
            return True
        alt = self._parse_alt(val)
        if alt is None:
            return False
        target[leg_idx].alt_ft = alt
        self._notify()
        return True

    def _rebuild_endpoints(self, apt_o, apt_d) -> None:
        w_o = Waypoint(apt_o.icao, "APT", apt_o.lat, apt_o.lon)
        w_d = Waypoint(apt_d.icao, "APT", apt_d.lat, apt_d.lon)
        self.legs = [
            FplnLeg(waypoint=w_o, alt_ft=apt_o.elevation_ft, via="ORIG"),
            FplnLeg(waypoint=w_d, alt_ft=apt_d.elevation_ft, via="DEST"),
        ]
        self.active_leg_idx = 0
        self.scroll_offset = 0

    def import_simbrief_text(self, text: str) -> bool:
        """Parse a SimBrief OFP navlog, store any missing fixes in DB, and load the route."""
        parsed = parse_simbrief_navlog(text)
        if not parsed:
            self.scratchpad = "INVALID OFP"
            return False

        # Ensure origin & destination airports exist in DB
        orig_leg, dest_leg = parsed.legs[0], parsed.legs[-1]
        apt_o = self.db.get_airport(orig_leg.ident) or self.db.add_airport(
            orig_leg.ident, orig_leg.ident, orig_leg.lat, orig_leg.lon
        )
        apt_d = self.db.get_airport(dest_leg.ident) or self.db.add_airport(
            dest_leg.ident, dest_leg.ident, dest_leg.lat, dest_leg.lon
        )

        self.origin = apt_o.icao
        self.destination = apt_d.icao
        self.dep_runway = ""
        self.arr_runway = ""
        self.tmpy_legs = None
        self.tmpy_dep_runway = None
        self.tmpy_arr_runway = None
        self.cruise_fl = parsed.cruise_fl

        new_legs: list[FplnLeg] = [
            FplnLeg(waypoint=Waypoint(apt_o.icao, "APT", apt_o.lat, apt_o.lon), alt_ft=apt_o.elevation_ft, via="ORIG")
        ]
        for pl in parsed.legs[1:-1]:
            wpt = self.db.get_waypoint(pl.ident)
            if not wpt:
                wpt = self.db.add_waypoint(pl.ident, "FIX", pl.lat, pl.lon)
            new_legs.append(
                FplnLeg(
                    waypoint=wpt,
                    alt_ft=pl.alt_ft or (self.cruise_fl * 100),
                    spd_kt=290,
                    via=pl.via,
                )
            )
        new_legs.append(
            FplnLeg(waypoint=Waypoint(apt_d.icao, "APT", apt_d.lat, apt_d.lon), alt_ft=apt_d.elevation_ft, via=dest_leg.via or "DEST")
        )

        self.legs = new_legs
        self.active_leg_idx = 0
        self.scroll_offset = 0
        self.page = "F-PLN"
        self.scratchpad = "AOC ACT F-PLN UPLINK"
        self._notify()
        return True

    def load_filed_plan(self, plan_id: int) -> bool:
        plan = self.db.get_filed_plan(plan_id)
        if not plan:
            return False
        apt_o = self.db.get_airport(plan.origin)
        apt_d = self.db.get_airport(plan.destination)
        if not apt_o or not apt_d:
            return False
        self.flt_nbr = plan.callsign
        self.origin = apt_o.icao
        self.destination = apt_d.icao
        self.dep_runway = ""
        self.arr_runway = ""
        self.tmpy_legs = None
        self.cruise_fl = plan.cruise_fl
        self._rebuild_endpoints(apt_o, apt_d)
        for ident in plan.route_str.split():
            wpt = self.db.get_waypoint(ident)
            if wpt:
                self.legs.insert(
                    len(self.legs) - 1,
                    FplnLeg(waypoint=wpt, alt_ft=self.cruise_fl * 100, spd_kt=290),
                )
        self._notify()
        return True

    def total_distance_nm(self) -> float:
        legs = [l for l in self._display_legs() if not l.is_discontinuity and l.waypoint is not None]
        if len(legs) < 2:
            return 0.0
        total = 0.0
        for a, b in zip(legs, legs[1:]):
            total += great_circle_nm(a.waypoint.lat, a.waypoint.lon, b.waypoint.lat, b.waypoint.lon)
        return total

    # ------------------------------------------------------------------
    # Screen Renderer (Title + 6 label/data pairs + Scratchpad)
    # ------------------------------------------------------------------
    def render(self) -> tuple[McduLine, list[tuple[McduLine, McduLine]], McduLine]:
        """Return (title_line, 6 (label, value) row pairs, scratchpad_line)."""
        renderers = {
            "INIT_A": self._render_init_a,
            "INIT_B": self._render_init_b,
            "F-PLN": self._render_fpln,
            "LAT_REV": self._render_lat_rev,
            "VERT_REV": self._render_vert_rev,
            "DEPARTURE": self._render_proc_page,
            "ARRIVAL": self._render_proc_page,
            "DIR": self._render_dir,
            "PROG": self._render_prog,
            "PERF": self._render_perf,
            "RAD_NAV": self._render_rad_nav,
            "DATA_PLANS": self._render_data_plans,
            "PILOT_WPT": self._render_pilot_wpt,
        }
        return renderers.get(self.page, self._render_data)()

    def _scratch_line(self) -> McduLine:
        color = AMBER if self.scratchpad in ("NOT IN DATABASE", "FORMAT ERROR", "NO F-PLN", "NOT ALLOWED", "INVALID OFP") else WHITE
        if self.scratchpad in ("F-PLN FILED", "WPT STORED", "AOC ACT F-PLN UPLINK"):
            color = GREEN
        return McduLine(left=self.scratchpad, left_color=color)

    def _render_init_a(self):
        title = McduLine(center="INIT", right="1/2", center_color=WHITE, right_color=WHITE)
        from_to = f"{self.origin}/{self.destination}" if self.origin and self.destination else "____/____"
        ft_color = CYAN if self.origin and self.destination else AMBER
        rows = [
            (McduLine(left=" CO RTE", right="FROM/TO ", small=True), McduLine(left=self.co_rte or "------", right=from_to, left_color=CYAN, right_color=ft_color)),
            (McduLine(left=" ALTN/CO RTE", right="SIMBRIEF ", small=True), McduLine(left="----/------", right="INIT REQUEST*", left_color=DIM, right_color=AMBER)),
            (McduLine(left=" FLT NBR", small=True), McduLine(left=self.flt_nbr, left_color=CYAN)),
            (McduLine(), McduLine()),
            (McduLine(left=" COST INDEX", small=True), McduLine(left=str(self.cost_index), left_color=CYAN)),
            (McduLine(left=" CRZ FL", right="INIT B ", small=True), McduLine(left=f"FL{self.cruise_fl:03d}", right=">", left_color=CYAN, right_color=WHITE)),
        ]
        return title, rows, self._scratch_line()

    def _render_init_b(self):
        title = McduLine(center="INIT", right="2/2", center_color=WHITE, right_color=WHITE)
        rows = [
            (McduLine(right="ZFW/ZFWCG ", small=True), McduLine(right=self.zfw, right_color=CYAN)),
            (McduLine(right="BLOCK ", small=True), McduLine(right=self.block_fuel, right_color=CYAN)),
            (McduLine(), McduLine()),
            (McduLine(), McduLine()),
            (McduLine(), McduLine()),
            (McduLine(left=" INIT A", small=True), McduLine(left="<", left_color=WHITE)),
        ]
        return title, rows, self._scratch_line()

    def _render_fpln(self):
        tmpy = self.is_tmpy
        legs = self._display_legs()
        title_txt = "TMPY F-PLN" if tmpy else "F-PLN"
        title_col = AMBER if tmpy else WHITE
        scroll_cue = " ↑↓" if len(legs) > 4 else ""
        title = McduLine(left=title_txt, right=f"{self.flt_nbr}{scroll_cue}", left_color=title_col, right_color=GREEN)

        rows: list[tuple[McduLine, McduLine]] = []
        for i in range(4):
            idx = self.scroll_offset + i
            if idx < len(legs):
                leg = legs[idx]
                if leg.is_discontinuity:
                    rows.append(
                        (
                            McduLine(left=" CLR TO CLOSE", small=True, left_color=DIM),
                            McduLine(center="---F-PLN DISCONTINUITY---", center_color=AMBER if tmpy else WHITE),
                        )
                    )
                    continue

                prev_wpt = None
                for j in range(idx - 1, -1, -1):
                    if not legs[j].is_discontinuity and legs[j].waypoint is not None:
                        prev_wpt = legs[j].waypoint
                        break

                if prev_wpt and leg.waypoint:
                    dist = great_circle_nm(prev_wpt.lat, prev_wpt.lon, leg.waypoint.lat, leg.waypoint.lon)
                    brg = initial_bearing_deg(prev_wpt.lat, prev_wpt.lon, leg.waypoint.lat, leg.waypoint.lon)
                    lbl = McduLine(left=f" {leg.via} {brg:03d}°", right=f"{dist:4.0f}NM ", small=True, left_color=DIM, right_color=DIM)
                else:
                    lbl = McduLine(left=" ORIG", small=True, left_color=DIM)

                alt_s = f"FL{leg.alt_ft // 100:03d}" if leg.alt_ft and leg.alt_ft >= 10000 else f"{leg.alt_ft or 0:5d}"
                if tmpy:
                    color = AMBER
                elif idx == self.active_leg_idx:
                    color = WHITE
                else:
                    color = GREEN
                val = McduLine(left=leg.ident, right=f"{leg.spd_kt or '---'}/{alt_s}", left_color=color, right_color=AMBER if tmpy else CYAN)
                rows.append((lbl, val))
            else:
                rows.append((McduLine(), McduLine()))

        dest_dist = self.total_distance_nm()
        rows.append(
            (
                McduLine(left=" DEST", right="DIST ", small=True, left_color=DIM, right_color=DIM),
                McduLine(left=self.destination or "----", right=f"{dest_dist:5.0f}NM", left_color=AMBER if tmpy else GREEN, right_color=AMBER if tmpy else GREEN),
            )
        )
        if tmpy:
            rows.append(
                (
                    McduLine(left=" TMPY", right="TMPY ", small=True, left_color=AMBER, right_color=AMBER),
                    McduLine(left="<ERASE", right="INSERT*", left_color=AMBER, right_color=AMBER),
                )
            )
        else:
            rows.append(
                (
                    McduLine(left=" FILE F-PLN", right="FILED ", small=True),
                    McduLine(left="<FILE", right="PLANS>", left_color=AMBER, right_color=CYAN),
                )
            )
        return title, rows, self._scratch_line()

    def _render_lat_rev(self):
        legs = self._display_legs()
        leg = legs[self.rev_leg_idx] if self.rev_leg_idx < len(legs) else None
        ident = leg.ident if leg else "-----"
        is_orig = self.rev_leg_idx == 0 and ident == self.origin
        is_dest = self.rev_leg_idx == len(legs) - 1 and ident == self.destination

        title = McduLine(center=f"LAT REV FROM {ident}", center_color=WHITE)
        r1_lbl = McduLine(left=" DEPARTURE" if is_orig else "", right="ARRIVAL " if is_dest else "", small=True)
        r1_val = McduLine(
            left="<DEPARTURE" if is_orig else "",
            right="ARRIVAL>" if is_dest else "",
            left_color=WHITE,
            right_color=WHITE,
        )
        r2_lbl = McduLine(right="NEXT WPT " if not is_dest else "", small=True)
        r2_val = McduLine(right="[     ]" if not is_dest else "", right_color=CYAN)

        rows = [
            (r1_lbl, r1_val),
            (r2_lbl, r2_val),
            (McduLine(left=" HINT: WPT OR AWY/WPT", small=True, left_color=DIM), McduLine()),
            (McduLine(), McduLine()),
            (McduLine(), McduLine()),
            (McduLine(left=" RETURN", small=True), McduLine(left="<F-PLN", left_color=WHITE)),
        ]
        return title, rows, self._scratch_line()

    def _render_proc_page(self):
        is_dep = self.page == "DEPARTURE"
        icao = self.origin if is_dep else self.destination
        cur_rwy = (self.tmpy_dep_runway or self.dep_runway) if is_dep else (self.tmpy_arr_runway or self.arr_runway)
        rwys = self._current_proc_runways()
        title = McduLine(
            center=f"{'DEP' if is_dep else 'ARR'} {icao}",
            right=f"RWY {cur_rwy or '---'}",
            center_color=WHITE,
            right_color=AMBER if self.is_tmpy else GREEN,
        )
        rows: list[tuple[McduLine, McduLine]] = []
        for i in range(4):
            idx = self.scroll_offset + i
            if idx < len(rwys):
                rwy = rwys[idx]
                lbl = McduLine(left=" AVAIL RWY", small=True, left_color=DIM)
                val = McduLine(left=f"<{rwy}", right="ILS" if not is_dep else "SID", left_color=CYAN, right_color=DIM)
                rows.append((lbl, val))
            else:
                rows.append((McduLine(), McduLine()))
        rows.append((McduLine(left=" USE ↑/↓ FOR MORE", small=True, left_color=DIM), McduLine()))
        rows.append((McduLine(left=" RETURN", small=True), McduLine(left="<F-PLN", left_color=WHITE)))
        return title, rows, self._scratch_line()

    def _render_vert_rev(self):
        legs = self._display_legs()
        leg = legs[self.rev_leg_idx] if self.rev_leg_idx < len(legs) else None
        ident = leg.ident if leg else "-----"
        spd = str(leg.spd_kt) if leg and leg.spd_kt else "---"
        alt = (
            f"FL{leg.alt_ft // 100:03d}"
            if leg and leg.alt_ft and leg.alt_ft >= 10000
            else (str(leg.alt_ft) if leg and leg.alt_ft else "-----")
        )
        title = McduLine(center=f"VERT REV AT {ident}", center_color=WHITE)
        rows = [
            (McduLine(), McduLine()),
            (McduLine(), McduLine()),
            (McduLine(left=" SPD CSTR", right="ALT CSTR ", small=True), McduLine(left=spd, right=alt, left_color=MAGENTA, right_color=MAGENTA)),
            (McduLine(), McduLine()),
            (McduLine(), McduLine()),
            (McduLine(left=" RETURN", small=True), McduLine(left="<F-PLN", left_color=WHITE)),
        ]
        return title, rows, self._scratch_line()

    def _render_dir(self):
        title = McduLine(center="DIR TO", center_color=WHITE)
        active = self.legs[self.active_leg_idx].ident if self.legs else "-----"
        upcoming = [
            leg for i, leg in enumerate(self.legs)
            if i >= self.active_leg_idx and not leg.is_discontinuity and leg.waypoint is not None
        ]
        rows: list[tuple[McduLine, McduLine]] = [
            (McduLine(left=" DIR TO", small=True), McduLine(left=f"*{active}", left_color=CYAN)),
        ]
        for idx in range(4):
            if idx < len(upcoming):
                rows.append((McduLine(left=" F-PLN WPT", small=True, left_color=DIM), McduLine(left=f"<{upcoming[idx].ident}", left_color=WHITE)))
            else:
                rows.append((McduLine(), McduLine()))
        rows.append((McduLine(), McduLine()))
        return title, rows, self._scratch_line()

    def _render_prog(self):
        title = McduLine(center="PROG", right=self.flt_nbr, center_color=WHITE, right_color=GREEN)
        dist = self.total_distance_nm()
        rows = [
            (McduLine(left=" CRZ", right="OPT ", small=True), McduLine(left=f"FL{self.cruise_fl:03d}", right="FL370", left_color=CYAN, right_color=GREEN)),
            (McduLine(left=" DEST", right="DIST ", small=True), McduLine(left=self.destination or "----", right=f"{dist:5.0f}NM", left_color=GREEN, right_color=GREEN)),
            (McduLine(), McduLine()),
            (McduLine(), McduLine()),
            (McduLine(), McduLine()),
            (McduLine(), McduLine()),
        ]
        return title, rows, self._scratch_line()

    def _render_perf(self):
        title = McduLine(center="TAKE OFF", center_color=WHITE)
        rows = [
            (McduLine(left=" V1", small=True), McduLine(left=str(self.v1), left_color=CYAN)),
            (McduLine(left=" VR", small=True), McduLine(left=str(self.vr), left_color=CYAN)),
            (McduLine(left=" V2", small=True), McduLine(left=str(self.v2), left_color=CYAN)),
            (McduLine(), McduLine()),
            (McduLine(), McduLine()),
            (McduLine(), McduLine()),
        ]
        return title, rows, self._scratch_line()

    def _render_rad_nav(self):
        title = McduLine(center="RAD NAV", center_color=WHITE)
        rows = [
            (McduLine(left=" VOR1/FREQ", right="VOR2/FREQ ", small=True), McduLine(left=self.vor1, right=self.vor2, left_color=CYAN, right_color=CYAN)),
            (McduLine(), McduLine()),
            (McduLine(left=" ILS/FREQ", small=True), McduLine(left=self.ils, left_color=CYAN)),
            (McduLine(), McduLine()),
            (McduLine(left=" ADF1/FREQ", small=True), McduLine(left=self.adf1, left_color=CYAN)),
            (McduLine(), McduLine()),
        ]
        return title, rows, self._scratch_line()

    def _render_data(self):
        apts, wpts, plans = self.db.counts()
        title = McduLine(center="DATA INDEX", center_color=WHITE)
        rows = [
            (McduLine(left=" FILED PLANS", small=True), McduLine(left=f"<PLANS ({plans})", left_color=CYAN)),
            (McduLine(left=" PILOT WAYPOINTS", small=True), McduLine(left="<NEW WAYPOINT", left_color=CYAN)),
            (McduLine(left=" NAV DATABASE", small=True), McduLine(left=f"APTS:{apts} WPTS:{wpts}", left_color=GREEN)),
            (McduLine(), McduLine()),
            (McduLine(), McduLine()),
            (McduLine(), McduLine()),
        ]
        return title, rows, self._scratch_line()

    def _render_pilot_wpt(self):
        title = McduLine(center="NEW WAYPOINT", center_color=WHITE)
        rows = [
            (McduLine(left=" IDENT", small=True), McduLine(left=self.pw_ident or "[     ]", left_color=CYAN)),
            (McduLine(left=" LAT/LON", small=True), McduLine(left=self.pw_coords_str or "[N3954.0/W00125.9]", left_color=CYAN)),
            (McduLine(left=" EX: N3954.0/W00125.9", small=True, left_color=DIM), McduLine()),
            (McduLine(), McduLine()),
            (McduLine(), McduLine()),
            (McduLine(left=" RETURN", right="SAVE TO DB ", small=True), McduLine(left="<DATA", right="STORE*", left_color=WHITE, right_color=AMBER)),
        ]
        return title, rows, self._scratch_line()

    def _render_data_plans(self):
        plans = self.db.list_filed_plans(limit=50)
        title = McduLine(center="FILED F-PLNS", right=f"{len(plans)}", center_color=WHITE, right_color=GREEN)
        rows: list[tuple[McduLine, McduLine]] = []
        for i in range(4):
            idx = self.scroll_offset + i
            if idx < len(plans):
                p = plans[idx]
                lbl = McduLine(left=f" #{p.plan_id} {p.callsign}", right=f"FL{p.cruise_fl:03d} ", small=True, left_color=DIM, right_color=DIM)
                val = McduLine(left=f"<{p.origin}/{p.destination}", right=p.route_str[:12], left_color=CYAN, right_color=WHITE)
                rows.append((lbl, val))
            else:
                rows.append((McduLine(), McduLine()))
        rows.append((McduLine(), McduLine()))
        rows.append((McduLine(left=" RETURN", small=True), McduLine(left="<F-PLN", left_color=WHITE)))
        return title, rows, self._scratch_line()
