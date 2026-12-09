"""Airbus A320-style Flight Management System (FMS) state machine and MCDU page renderer.

Exposes a clean `NavSnapshot` + listener API (`add_listener`, `get_nav_snapshot`) so an
external MFD / Navigation Display (ND) can subscribe and render active (green) and
temporary (yellow dashed) flight plans without coupling to the MCDU UI.
"""

from __future__ import annotations

import copy
import json
from dataclasses import dataclass
from typing import Callable, Optional

from navdb import Airport, NavDatabase, Waypoint, great_circle_nm, initial_bearing_deg
from simbrief_parser import (
    ParsedSimbriefPlan,
    fetch_simbrief_by_username,
    parse_coord_pair,
    parse_simbrief_navlog,
)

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
    vor1: str = ""
    vor2: str = ""


class FmsState:
    """Core A320 MCDU / FMS logic with TMPY F-PLN, LAT/VERT REV, DEP/ARR, and ND hooks."""

    def __init__(self, db: NavDatabase) -> None:
        self.db = db
        self.page: str = "INIT_A"
        self.scratchpad: str = ""
        self.scroll_offset: int = 0
        self._fpln_scroll_offset: int = 0

        # INIT A / B fields
        self.origin: str = ""
        self.destination: str = ""
        self.tmpy_destination: Optional[str] = None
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
        self._closest_apts: list[tuple[Airport, int, float]] = []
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

    def _display_destination(self) -> str:
        return self.tmpy_destination if self.tmpy_destination is not None else self.destination

    def get_nav_snapshot(self) -> NavSnapshot:
        return NavSnapshot(
            origin=self.origin,
            destination=self._display_destination(),
            dep_runway=self.tmpy_dep_runway if self.tmpy_dep_runway is not None else self.dep_runway,
            arr_runway=self.tmpy_arr_runway if self.tmpy_arr_runway is not None else self.arr_runway,
            flt_nbr=self.flt_nbr,
            cruise_fl=self.cruise_fl,
            active_legs=tuple(copy.deepcopy(self.legs)),
            tmpy_legs=tuple(copy.deepcopy(self.tmpy_legs)) if self.tmpy_legs is not None else None,
            active_leg_idx=self.active_leg_idx,
            scroll_offset=self.scroll_offset,
            total_distance_nm=self.total_distance_nm(),
            vor1=self.vor1,
            vor2=self.vor2,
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
            self.tmpy_destination = self.destination
            self.tmpy_dep_runway = self.dep_runway
            self.tmpy_arr_runway = self.arr_runway
        return self.tmpy_legs

    def commit_tmpy(self) -> None:
        if self.tmpy_legs is not None:
            self.legs = self.tmpy_legs
            self.tmpy_legs = None
            if self.tmpy_destination is not None:
                self.destination = self.tmpy_destination
                self.tmpy_destination = None
            if self.tmpy_dep_runway is not None:
                self.dep_runway = self.tmpy_dep_runway
                self.tmpy_dep_runway = None
            if self.tmpy_arr_runway is not None:
                self.arr_runway = self.tmpy_arr_runway
                self.tmpy_arr_runway = None
            self.active_leg_idx = min(self.active_leg_idx, max(0, len(self.legs) - 1))
            self.scroll_offset = min(self.scroll_offset, max(0, len(self.legs) - 1))
            self._fpln_scroll_offset = min(self._fpln_scroll_offset, max(0, len(self.legs) - 1))
            self._notify()

    def erase_tmpy(self) -> None:
        self.tmpy_legs = None
        self.tmpy_destination = None
        self.tmpy_dep_runway = None
        self.tmpy_arr_runway = None
        self.scroll_offset = min(self.scroll_offset, max(0, len(self.legs) - 1))
        self._fpln_scroll_offset = min(self._fpln_scroll_offset, max(0, len(self.legs) - 1))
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

    def _max_fpln_scroll(self) -> int:
        return max(0, len(self._display_legs()) - 1)

    def _return_to_fpln(self) -> None:
        self.page = "F-PLN"
        self.scroll_offset = max(0, min(self._fpln_scroll_offset, self._max_fpln_scroll()))
        self._fpln_scroll_offset = self.scroll_offset
        self._notify()

    def key_page(self, page: str) -> None:
        if self.page == "F-PLN" and page != "F-PLN":
            self._fpln_scroll_offset = self.scroll_offset
        old_scroll = self.scroll_offset
        self.page = page
        if page == "F-PLN":
            self.scroll_offset = max(0, min(self._fpln_scroll_offset, self._max_fpln_scroll()))
            self._fpln_scroll_offset = self.scroll_offset
        else:
            self.scroll_offset = 0
        if self.scroll_offset != old_scroll:
            self._notify()

    def key_scroll(self, delta: int) -> None:
        if self.page == "F-PLN":
            max_off = self._max_fpln_scroll()
            new_off = max(0, min(max_off, self.scroll_offset + delta))
            if new_off != self.scroll_offset:
                self.scroll_offset = new_off
                self._fpln_scroll_offset = new_off
                self._notify()
        elif self.page == "DATA_PLANS":
            plans = self.db.list_filed_plans(limit=50)
            max_off = max(0, len(plans) - 4)
            self.scroll_offset = max(0, min(max_off, self.scroll_offset + delta))
        elif self.page in ("DEPARTURE", "ARRIVAL"):
            rwys = self._current_proc_runways()
            max_off = max(0, len(rwys) - 4)
            self.scroll_offset = max(0, min(max_off, self.scroll_offset + delta))
        elif self.page == "CLOSEST_APTS":
            max_off = max(0, len(self._closest_apts) - 4)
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
            "CLOSEST_APTS": self._lsk_closest_apts,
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
        if self.scratchpad in STATUS_MESSAGES:
            self.scratchpad = ""
            return ""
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
            self.tmpy_destination = None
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
                plan_payload = {
                    "dep_runway": self.dep_runway,
                    "arr_runway": self.arr_runway,
                    "legs": [
                        {
                            "ident": leg.waypoint.ident if leg.waypoint else "",
                            "kind": leg.waypoint.kind if leg.waypoint else "",
                            "lat": leg.waypoint.lat if leg.waypoint else None,
                            "lon": leg.waypoint.lon if leg.waypoint else None,
                            "freq": leg.waypoint.freq if leg.waypoint else "",
                            "alt_ft": leg.alt_ft,
                            "spd_kt": leg.spd_kt,
                            "via": leg.via,
                            "is_discontinuity": leg.is_discontinuity,
                            "is_runway": leg.is_runway,
                            "overfly": leg.overfly,
                        }
                        for leg in self.legs
                    ],
                }
                self.last_filed_id = self.db.file_flight_plan(
                    self.flt_nbr,
                    self.origin,
                    self.destination,
                    self.cruise_fl,
                    enroute,
                    plan_json=json.dumps(plan_payload),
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
                    self.scroll_offset = min(self.scroll_offset, max(0, len(target_legs) - 1))
                    self._fpln_scroll_offset = self.scroll_offset
                    self._notify()
                    return
                if 0 < leg_idx < len(target_legs) - 1:
                    popped = target_legs.pop(leg_idx)
                    if popped.is_runway:
                        if popped.via == "DEP":
                            self.tmpy_dep_runway = ""
                        elif popped.via == "ARR":
                            self.tmpy_arr_runway = ""
                    # Insert a discontinuity if removing an enroute fix between two legs
                    if leg_idx < len(target_legs) and not target_legs[leg_idx].is_discontinuity:
                        if not target_legs[leg_idx - 1].is_discontinuity:
                            target_legs.insert(leg_idx, FplnLeg(waypoint=None, is_discontinuity=True))
                    self.scroll_offset = min(self.scroll_offset, max(0, len(target_legs) - 1))
                    self._fpln_scroll_offset = self.scroll_offset
                    self._notify()
                else:
                    self.scratchpad = "NOT ALLOWED"
                return

            if not val:
                # Open A320 LAT REV page for this leg (unless discontinuity)
                if legs[leg_idx].is_discontinuity:
                    return
                self._fpln_scroll_offset = self.scroll_offset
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
                self._fpln_scroll_offset = self.scroll_offset
                self.rev_leg_idx = leg_idx
                self.page = "VERT_REV"
                return
            if not self._apply_constraint_str(leg_idx, val):
                self.scratchpad = "FORMAT ERROR"

    def _lsk_lat_rev(self, side: str, row: int) -> None:
        legs = self._display_legs()
        if self.rev_leg_idx >= len(legs):
            self._return_to_fpln()
            return
        leg = legs[self.rev_leg_idx]
        disp_dest = self._display_destination()
        is_orig = self.rev_leg_idx == 0 and leg.waypoint is not None and leg.waypoint.ident == self.origin
        is_dest = (
            self.rev_leg_idx == len(legs) - 1
            and leg.waypoint is not None
            and leg.waypoint.ident == disp_dest
        )

        if side == "L" and row == 6:
            self._return_to_fpln()
            return

        if side == "L" and row == 1 and is_orig:
            self.scroll_offset = 0
            self.page = "DEPARTURE"
            return

        if side == "R" and row == 1 and is_dest:
            self.scroll_offset = 0
            self.page = "ARRIVAL"
            return

        if side == "L" and row == 2 and not is_dest:
            self._open_closest_apts(leg)
            return

        if side == "R" and row == 2 and not is_dest:
            val = self._consume_scratchpad()
            if not val:
                return
            if self._insert_waypoint_spec(val, self.rev_leg_idx):
                self._return_to_fpln()
            return

    def _open_closest_apts(self, leg: FplnLeg) -> None:
        if leg.waypoint is None:
            return
        lat, lon = leg.waypoint.lat, leg.waypoint.lon
        found: list[Airport] = []
        for radius in (200.0, 600.0, 2000.0):
            apts = self.db.find_airports_nearby(lat, lon, radius_nm=radius, limit=24, sort_by_distance=True)
            found = [a for a in apts if a.icao != leg.waypoint.ident]
            if len(found) >= 4:
                break
        self._closest_apts = [
            (
                apt,
                initial_bearing_deg(lat, lon, apt.lat, apt.lon),
                great_circle_nm(lat, lon, apt.lat, apt.lon),
            )
            for apt in found[:20]
        ]
        self.scroll_offset = 0
        self.page = "CLOSEST_APTS"

    def _lsk_closest_apts(self, side: str, row: int) -> None:
        if side == "L" and row == 6:
            self._return_to_fpln()
            return
        if side == "L" and 1 <= row <= 4:
            idx = self.scroll_offset + (row - 1)
            if idx < len(self._closest_apts):
                apt, _, _ = self._closest_apts[idx]
                target = self._ensure_tmpy()
                keep_end = min(self.rev_leg_idx + 1, len(target))
                new_dest_leg = FplnLeg(
                    waypoint=Waypoint(apt.icao, "APT", apt.lat, apt.lon),
                    alt_ft=apt.elevation_ft,
                    via="DEST",
                )
                target[:] = target[:keep_end] + [new_dest_leg]
                self.tmpy_destination = apt.icao
                self.tmpy_arr_runway = ""
                dest_idx = len(target) - 1
                base_scroll = self._fpln_scroll_offset
                if dest_idx < base_scroll:
                    base_scroll = max(0, dest_idx - 1)
                elif dest_idx >= base_scroll + 4:
                    base_scroll = dest_idx - 3
                self._fpln_scroll_offset = max(0, min(base_scroll, dest_idx))
                self._return_to_fpln()

    def _lsk_departure(self, side: str, row: int) -> None:
        if side == "L" and row == 6:
            self._return_to_fpln()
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
                self._return_to_fpln()

    def _lsk_arrival(self, side: str, row: int) -> None:
        if side == "L" and row == 6:
            self._return_to_fpln()
            return
        if side == "L" and 1 <= row <= 4:
            rwys = self._current_proc_runways()
            idx = self.scroll_offset + (row - 1)
            if idx < len(rwys):
                rwy = rwys[idx]
                target = self._ensure_tmpy()
                self.tmpy_arr_runway = rwy
                apt = self.db.get_airport(self._display_destination())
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
                self._return_to_fpln()

    def _lsk_vert_rev(self, side: str, row: int) -> None:
        if side == "L" and row == 6:
            self._return_to_fpln()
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
        if self.is_tmpy:
            self.scratchpad = "TMPY F-PLN ACTIVE"
            return
        if row == 1:
            val = self._consume_scratchpad()
            if not val:
                return
            for i, leg in enumerate(self.legs):
                if leg.waypoint and leg.waypoint.ident == val:
                    self.active_leg_idx = i
                    self._notify()
                    self._return_to_fpln()
                    return
            ref_lat, ref_lon = None, None
            if self.legs:
                idx = min(self.active_leg_idx, len(self.legs) - 1)
                for j in range(idx, -1, -1):
                    if not self.legs[j].is_discontinuity and self.legs[j].waypoint is not None:
                        ref_lat, ref_lon = self.legs[j].waypoint.lat, self.legs[j].waypoint.lon
                        break
            wpt = self.db.get_waypoint(val, ref_lat=ref_lat, ref_lon=ref_lon)
            if not wpt:
                self.scratchpad = "NOT IN DATABASE"
                return
            self.legs.insert(self.active_leg_idx, FplnLeg(waypoint=wpt, alt_ft=self.cruise_fl * 100, spd_kt=290))
            self._notify()
            self._return_to_fpln()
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
                self._return_to_fpln()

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
            self._notify()
        elif side == "R" and row == 1:
            self.vor2 = val[:6]
            self._notify()
        elif side == "L" and row == 3:
            self.ils = val[:6]
            self._notify()
        elif side == "L" and row == 5:
            self.adf1 = val[:6]
            self._notify()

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
        icao = self.origin if self.page == "DEPARTURE" else self._display_destination()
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
        # Insert after `after_idx`, after any departure runway on origin, and never after destination
        if after_idx == 0 and len(target) > 1 and target[1].is_runway and target[1].via == "DEP":
            insert_at = min(len(target) - 1, 2)
        else:
            insert_at = min(len(target) - 1, after_idx + 1) if target else 0
        # If the next slot was a discontinuity, replace it cleanly
        if insert_at < len(target) and target[insert_at].is_discontinuity:
            target[insert_at] = FplnLeg(waypoint=wpt, alt_ft=self.cruise_fl * 100, spd_kt=290, via=via)
        else:
            target.insert(insert_at, FplnLeg(waypoint=wpt, alt_ft=self.cruise_fl * 100, spd_kt=290, via=via))
        # Keep the newly inserted waypoint in view without jumping back to the top
        base_scroll = self.scroll_offset if self.page == "F-PLN" else self._fpln_scroll_offset
        if insert_at < base_scroll:
            base_scroll = insert_at
        elif insert_at >= base_scroll + 4:
            base_scroll = insert_at - 3
        base_scroll = max(0, min(base_scroll, max(0, len(target) - 1)))
        self._fpln_scroll_offset = base_scroll
        if self.page == "F-PLN":
            self.scroll_offset = base_scroll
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
        self._fpln_scroll_offset = 0

    def import_simbrief_text(self, text: str) -> bool:
        """Parse a SimBrief OFP navlog, store any missing fixes in DB, and load the route."""
        parsed = parse_simbrief_navlog(text)
        if not parsed:
            self.scratchpad = "INVALID OFP"
            return False
        return self.import_simbrief_plan(parsed)

    def import_simbrief_username(self, username: str) -> bool:
        """Fetch the latest SimBrief OFP for `username` and load it into the active F-PLN."""
        parsed = fetch_simbrief_by_username(username)
        if not parsed:
            self.scratchpad = "INVALID OFP"
            return False
        return self.import_simbrief_plan(parsed)

    def import_simbrief_plan(self, parsed: ParsedSimbriefPlan) -> bool:
        """Load a ParsedSimbriefPlan into the FMS, persisting any missing fixes in DB."""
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
        self.tmpy_destination = None
        self.dep_runway = parsed.dep_runway or ""
        self.arr_runway = parsed.arr_runway or ""
        self.tmpy_legs = None
        self.tmpy_dep_runway = None
        self.tmpy_arr_runway = None
        self.cruise_fl = parsed.cruise_fl
        if parsed.flt_nbr:
            self.flt_nbr = parsed.flt_nbr
        if parsed.cost_index is not None:
            self.cost_index = max(0, min(999, parsed.cost_index))
        if parsed.block_fuel:
            self.block_fuel = parsed.block_fuel[:6]
        if parsed.zfw:
            self.zfw = parsed.zfw[:10]

        new_legs: list[FplnLeg] = [
            FplnLeg(waypoint=Waypoint(apt_o.icao, "APT", apt_o.lat, apt_o.lon), alt_ft=apt_o.elevation_ft, via="ORIG")
        ]
        for pl in parsed.legs[1:-1]:
            wpt = self.db.get_waypoint(pl.ident, ref_lat=pl.lat, ref_lon=pl.lon)
            if not wpt or great_circle_nm(pl.lat, pl.lon, wpt.lat, wpt.lon) > 5.0:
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
        self._fpln_scroll_offset = 0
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
        self.tmpy_destination = None
        self.dep_runway = ""
        self.arr_runway = ""
        self.tmpy_legs = None
        self.tmpy_dep_runway = None
        self.tmpy_arr_runway = None
        self.cruise_fl = plan.cruise_fl
        self._rebuild_endpoints(apt_o, apt_d)

        loaded_from_json = False
        if plan.plan_json:
            try:
                data = json.loads(plan.plan_json)
                raw_legs = data.get("legs") or []
                restored: list[FplnLeg] = []
                for item in raw_legs:
                    if item.get("is_discontinuity"):
                        restored.append(FplnLeg(waypoint=None, is_discontinuity=True))
                    elif item.get("ident") and item.get("lat") is not None and item.get("lon") is not None:
                        wpt = Waypoint(
                            ident=item["ident"],
                            kind=item.get("kind") or "FIX",
                            lat=float(item["lat"]),
                            lon=float(item["lon"]),
                            freq=item.get("freq") or "",
                        )
                        restored.append(
                            FplnLeg(
                                waypoint=wpt,
                                alt_ft=item.get("alt_ft"),
                                spd_kt=item.get("spd_kt"),
                                via=item.get("via") or "DCT",
                                is_runway=bool(item.get("is_runway", False)),
                                overfly=bool(item.get("overfly", False)),
                            )
                        )
                if len(restored) >= 2:
                    self.legs = restored
                    self.dep_runway = data.get("dep_runway") or ""
                    self.arr_runway = data.get("arr_runway") or ""
                    loaded_from_json = True
            except (ValueError, TypeError, KeyError):
                loaded_from_json = False

        if not loaded_from_json:
            ref_lat, ref_lon = apt_o.lat, apt_o.lon
            for ident in plan.route_str.split():
                wpt = self.db.get_waypoint(ident, ref_lat=ref_lat, ref_lon=ref_lon)
                if wpt:
                    self.legs.insert(
                        len(self.legs) - 1,
                        FplnLeg(waypoint=wpt, alt_ft=self.cruise_fl * 100, spd_kt=290),
                    )
                    ref_lat, ref_lon = wpt.lat, wpt.lon
        self._notify()
        return True

    def total_distance_nm(self) -> float:
        legs = self._display_legs()
        if len(legs) < 2:
            return 0.0
        total = 0.0
        for a, b in zip(legs, legs[1:]):
            if a.is_discontinuity or b.is_discontinuity or a.waypoint is None or b.waypoint is None:
                continue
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
            "CLOSEST_APTS": self._render_closest_apts,
            "DIR": self._render_dir,
            "PROG": self._render_prog,
            "PERF": self._render_perf,
            "RAD_NAV": self._render_rad_nav,
            "DATA_PLANS": self._render_data_plans,
            "PILOT_WPT": self._render_pilot_wpt,
        }
        return renderers.get(self.page, self._render_data)()

    def _scratch_line(self) -> McduLine:
        color = AMBER if self.scratchpad in ("NOT IN DATABASE", "FORMAT ERROR", "NO F-PLN", "NOT ALLOWED", "INVALID OFP", "TMPY F-PLN ACTIVE") else WHITE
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

                prev_leg = legs[idx - 1] if idx > 0 else None
                prev_wpt = (
                    prev_leg.waypoint
                    if prev_leg is not None and not prev_leg.is_discontinuity and prev_leg.waypoint is not None
                    else None
                )

                if prev_wpt and leg.waypoint:
                    dist = great_circle_nm(prev_wpt.lat, prev_wpt.lon, leg.waypoint.lat, leg.waypoint.lon)
                    brg = initial_bearing_deg(prev_wpt.lat, prev_wpt.lon, leg.waypoint.lat, leg.waypoint.lon)
                    lbl = McduLine(left=f" {leg.via} {brg:03d}°", right=f"{dist:4.0f}NM ", small=True, left_color=DIM, right_color=DIM)
                elif prev_leg is not None and prev_leg.is_discontinuity:
                    lbl = McduLine(left=f" {leg.via} ---°", right="----NM ", small=True, left_color=DIM, right_color=DIM)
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
        disp_dest = self._display_destination()
        rows.append(
            (
                McduLine(left=" DEST", right="DIST ", small=True, left_color=DIM, right_color=DIM),
                McduLine(left=disp_dest or "----", right=f"{dest_dist:5.0f}NM", left_color=AMBER if tmpy else GREEN, right_color=AMBER if tmpy else GREEN),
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
        disp_dest = self._display_destination()
        is_orig = self.rev_leg_idx == 0 and ident == self.origin
        is_dest = self.rev_leg_idx == len(legs) - 1 and ident == disp_dest

        title = McduLine(center=f"LAT REV FROM {ident}", center_color=WHITE)
        r1_lbl = McduLine(left=" DEPARTURE" if is_orig else "", right="ARRIVAL " if is_dest else "", small=True)
        r1_val = McduLine(
            left="<DEPARTURE" if is_orig else "",
            right="ARRIVAL>" if is_dest else "",
            left_color=WHITE,
            right_color=WHITE,
        )
        r2_lbl = McduLine(left=" NEW DEST" if not is_dest else "", right="NEXT WPT " if not is_dest else "", small=True)
        r2_val = McduLine(
            left="<CLOSEST APTS" if not is_dest else "",
            right="[     ]" if not is_dest else "",
            left_color=CYAN,
            right_color=CYAN,
        )

        rows = [
            (r1_lbl, r1_val),
            (r2_lbl, r2_val),
            (McduLine(left=" HINT: WPT OR AWY/WPT", small=True, left_color=DIM), McduLine()),
            (McduLine(), McduLine()),
            (McduLine(), McduLine()),
            (McduLine(left=" RETURN", small=True), McduLine(left="<F-PLN", left_color=WHITE)),
        ]
        return title, rows, self._scratch_line()

    def _render_closest_apts(self):
        legs = self._display_legs()
        ref_ident = legs[self.rev_leg_idx].ident if self.rev_leg_idx < len(legs) else "-----"
        scroll_cue = " ↑↓" if len(self._closest_apts) > 4 else ""
        title = McduLine(left="CLOSEST APTS", right=f"{ref_ident}{scroll_cue}", left_color=WHITE, right_color=GREEN)
        rows: list[tuple[McduLine, McduLine]] = []
        for i in range(4):
            idx = self.scroll_offset + i
            if idx < len(self._closest_apts):
                apt, brg, dist = self._closest_apts[idx]
                lbl = McduLine(left=f" {apt.name[:17]}", right=f"{brg:03d}° {dist:3.0f}NM ", small=True, left_color=DIM, right_color=DIM)
                val = McduLine(left=f"<{apt.icao}", right="NEW DEST", left_color=CYAN, right_color=AMBER)
                rows.append((lbl, val))
            else:
                rows.append((McduLine(), McduLine()))
        rows.append((McduLine(left=" SELECT TO FINISH ROUTE", small=True, left_color=DIM), McduLine()))
        rows.append((McduLine(left=" RETURN", small=True), McduLine(left="<F-PLN", left_color=WHITE)))
        return title, rows, self._scratch_line()

    def _render_proc_page(self):
        is_dep = self.page == "DEPARTURE"
        icao = self.origin if is_dep else self._display_destination()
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
