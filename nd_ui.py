"""Airbus A320-style Navigation Display (ND / MFD) widget built with pure Tkinter Canvas.

Subscribes to `FmsState` via `NavSnapshot` so it renders:
- Active flight plan in solid green
- Temporary flight plan (`TMPY F-PLN`) in dashed amber/yellow
- ARC (track-up 120 deg), ROSE NAV (track-up 360 deg), and PLAN (north-up, synced to MCDU F-PLN scroll)
- Range selector (10, 20, 40, 80, 160, 320 NM) and CSTR/WPT overlays
"""

from __future__ import annotations

import math
import tkinter as tk
from tkinter import font as tkfont
from typing import Optional

from fms import AMBER, CYAN, DIM, GREEN, MAGENTA, WHITE, FmsState, FplnLeg, NavSnapshot
from navdb import initial_bearing_deg

ND_BG = "#040609"
ND_RING = "#334155"
ND_TICK = "#94A3B8"
BEZEL_BG = "#181B20"
KEY_BG = "#262B35"
KEY_ACTIVE_BG = "#1E3A5F"
KEY_FG = "#F1F5F9"

RANGES_NM = (10, 20, 40, 80, 160, 320)
MODES = ("ARC", "NAV", "PLAN")


def latlon_to_en_nm(ref_lat: float, ref_lon: float, lat: float, lon: float) -> tuple[float, float]:
    """Convert (lat, lon) to local East/North offsets in nautical miles relative to (ref_lat, ref_lon)."""
    d_north = (lat - ref_lat) * 60.0
    d_lon = ((lon - ref_lon + 180.0) % 360.0) - 180.0
    d_east = d_lon * 60.0 * math.cos(math.radians(ref_lat))
    return d_east, d_north


def rotate_en_for_heading(east_nm: float, north_nm: float, heading_deg: float) -> tuple[float, float]:
    """Rotate (east, north) so `heading_deg` points straight up (+y_up, +x_right)."""
    rad = math.radians(heading_deg)
    cos_h = math.cos(rad)
    sin_h = math.sin(rad)
    x_right = east_nm * cos_h - north_nm * sin_h
    y_up = east_nm * sin_h + north_nm * cos_h
    return x_right, y_up


class NavDisplayFrame(tk.Frame):
    """Lightweight A320 EFIS Navigation Display panel."""

    def __init__(self, parent: tk.Widget, fms: FmsState, size: int = 440) -> None:
        super().__init__(parent, bg=BEZEL_BG)
        self.fms = fms
        self.size = size
        self.mode: str = "PLAN"
        self.range_idx: int = 3  # 80 NM default
        self.show_cstr: bool = True
        self.show_wpt_lbl: bool = True
        self.show_arpt: bool = False
        self.show_vor: bool = False
        self.snapshot: NavSnapshot = fms.get_nav_snapshot()

        self.font_hud = tkfont.Font(family="Consolas", size=10, weight="bold")
        self.font_lbl = tkfont.Font(family="Consolas", size=8, weight="bold")
        self.font_btn = tkfont.Font(family="Segoe UI", size=8, weight="bold")

        self._mode_btns: dict[str, tk.Button] = {}
        self._range_btns: dict[int, tk.Button] = {}
        self._build_ui()
        self.fms.add_listener(self.on_nav_update)
        self.redraw()

    @property
    def range_nm(self) -> int:
        return RANGES_NM[self.range_idx]

    def _make_btn(self, parent: tk.Widget, text: str, cmd, width: int = 5) -> tk.Button:
        return tk.Button(
            parent,
            text=text,
            width=width,
            bg=KEY_BG,
            fg=KEY_FG,
            activebackground="#3E4656",
            activeforeground=KEY_FG,
            relief="flat",
            bd=0,
            highlightthickness=1,
            highlightbackground="#111318",
            takefocus=0,
            cursor="hand2",
            font=self.font_btn,
            command=cmd,
        )

    def _build_ui(self) -> None:
        # Top EFIS control bar (Mode + Overlays)
        top_bar = tk.Frame(self, bg=BEZEL_BG, pady=4)
        top_bar.pack(fill="x")

        tk.Label(top_bar, text="ND:", bg=BEZEL_BG, fg=DIM, font=self.font_btn).pack(side="left", padx=(0, 4))
        for m in MODES:
            b = self._make_btn(top_bar, m, lambda mode=m: self.set_mode(mode), width=4)
            b.pack(side="left", padx=2)
            self._mode_btns[m] = b

        self.cstr_btn = self._make_btn(top_bar, "CSTR", self._toggle_cstr, width=4)
        self.cstr_btn.pack(side="right", padx=2)
        self.wpt_btn = self._make_btn(top_bar, "WPT", self._toggle_wpt, width=4)
        self.wpt_btn.pack(side="right", padx=2)
        self.vor_btn = self._make_btn(top_bar, "VOR", self._toggle_vor, width=4)
        self.vor_btn.pack(side="right", padx=2)
        self.arpt_btn = self._make_btn(top_bar, "ARPT", self._toggle_arpt, width=4)
        self.arpt_btn.pack(side="right", padx=2)

        # Main EFIS CRT Canvas
        self.canvas = tk.Canvas(
            self,
            width=self.size,
            height=self.size,
            bg=ND_BG,
            highlightthickness=2,
            highlightbackground="#0F131A",
        )
        self.canvas.pack(pady=4)
        self.canvas.bind("<MouseWheel>", self._on_wheel)

        # Bottom EFIS Range bar
        rng_bar = tk.Frame(self, bg=BEZEL_BG, pady=4)
        rng_bar.pack(fill="x")
        tk.Label(rng_bar, text="RANGE NM:", bg=BEZEL_BG, fg=DIM, font=self.font_btn).pack(side="left", padx=(0, 4))
        for idx, r in enumerate(RANGES_NM):
            b = self._make_btn(rng_bar, str(r), lambda i=idx: self.set_range_idx(i), width=4)
            b.pack(side="left", padx=2)
            self._range_btns[idx] = b

        self._sync_button_styles()

    def _sync_button_styles(self) -> None:
        for m, b in self._mode_btns.items():
            b.config(bg=KEY_ACTIVE_BG if m == self.mode else KEY_BG, fg=GREEN if m == self.mode else KEY_FG)
        for idx, b in self._range_btns.items():
            b.config(bg=KEY_ACTIVE_BG if idx == self.range_idx else KEY_BG, fg=CYAN if idx == self.range_idx else KEY_FG)
        self.cstr_btn.config(bg=KEY_ACTIVE_BG if self.show_cstr else KEY_BG, fg=MAGENTA if self.show_cstr else KEY_FG)
        self.wpt_btn.config(bg=KEY_ACTIVE_BG if self.show_wpt_lbl else KEY_BG, fg=GREEN if self.show_wpt_lbl else KEY_FG)
        self.vor_btn.config(bg=KEY_ACTIVE_BG if self.show_vor else KEY_BG, fg=CYAN if self.show_vor else KEY_FG)
        self.arpt_btn.config(bg=KEY_ACTIVE_BG if self.show_arpt else KEY_BG, fg=MAGENTA if self.show_arpt else KEY_FG)

    def set_mode(self, mode: str) -> None:
        self.mode = mode
        self._sync_button_styles()
        self.redraw()

    def set_range_idx(self, idx: int) -> None:
        self.range_idx = max(0, min(len(RANGES_NM) - 1, idx))
        self._sync_button_styles()
        self.redraw()

    def _toggle_cstr(self) -> None:
        self.show_cstr = not self.show_cstr
        self._sync_button_styles()
        self.redraw()

    def _toggle_wpt(self) -> None:
        self.show_wpt_lbl = not self.show_wpt_lbl
        self._sync_button_styles()
        self.redraw()

    def _toggle_arpt(self) -> None:
        self.show_arpt = not self.show_arpt
        self._sync_button_styles()
        self.redraw()

    def _toggle_vor(self) -> None:
        self.show_vor = not self.show_vor
        self._sync_button_styles()
        self.redraw()

    def _on_wheel(self, event: tk.Event) -> None:
        if event.delta > 0:
            self.set_range_idx(self.range_idx - 1)
        elif event.delta < 0:
            self.set_range_idx(self.range_idx + 1)

    def on_nav_update(self, snapshot: NavSnapshot) -> None:
        self.snapshot = snapshot
        self.redraw()

    # ------------------------------------------------------------------
    # Rendering
    # ------------------------------------------------------------------
    def _active_from_to_indices(self) -> tuple[Optional[int], Optional[int]]:
        """Return (from_idx, to_idx) into snapshot.active_legs aligned with MCDU active_leg_idx."""
        legs = self.snapshot.active_legs
        valid_idxs = [i for i, l in enumerate(legs) if not l.is_discontinuity and l.waypoint is not None]
        if not valid_idxs:
            return None, None
        act_idx = min(self.snapshot.active_leg_idx, len(legs) - 1)
        if act_idx == 0:
            from_idx = valid_idxs[0]
            to_idx = next((i for i in valid_idxs if i > from_idx), None)
            return from_idx, to_idx
        # After DIR TO (active_leg_idx > 0), active_leg_idx is the TO waypoint
        to_idx = act_idx if act_idx in valid_idxs else next((i for i in valid_idxs if i >= act_idx), valid_idxs[-1])
        prev_valid = [i for i in valid_idxs if i < to_idx]
        from_idx = prev_valid[-1] if prev_valid else to_idx
        return from_idx, to_idx

    def _reference_frame(self) -> tuple[Optional[float], Optional[float], float]:
        """Return (center_lat, center_lon, map_up_heading_deg)."""
        snap = self.snapshot
        legs = snap.tmpy_legs if snap.tmpy_legs is not None else snap.active_legs
        valid = [l for l in legs if not l.is_discontinuity and l.waypoint is not None]
        if not valid:
            return None, None, 0.0

        if self.mode == "PLAN":
            idx = min(snap.scroll_offset, len(legs) - 1)
            focus = legs[idx] if (0 <= idx < len(legs) and not legs[idx].is_discontinuity and legs[idx].waypoint) else valid[0]
            return focus.waypoint.lat, focus.waypoint.lon, 0.0  # North-up

        # ARC / NAV: center on FROM leg, track-up toward TO leg
        from_idx, to_idx = self._active_from_to_indices()
        if from_idx is None:
            return valid[0].waypoint.lat, valid[0].waypoint.lon, 0.0
        ac_leg = snap.active_legs[from_idx]
        next_leg = snap.active_legs[to_idx] if to_idx is not None else None

        hdg = (
            float(initial_bearing_deg(ac_leg.waypoint.lat, ac_leg.waypoint.lon, next_leg.waypoint.lat, next_leg.waypoint.lon))
            if next_leg and next_leg.waypoint and ac_leg.waypoint and to_idx != from_idx
            else 0.0
        )
        return ac_leg.waypoint.lat, ac_leg.waypoint.lon, hdg

    def _project(
        self, lat: float, lon: float, ref_lat: float, ref_lon: float, hdg_deg: float, cx: float, cy: float, px_per_nm: float
    ) -> tuple[float, float]:
        east, north = latlon_to_en_nm(ref_lat, ref_lon, lat, lon)
        if self.mode != "PLAN":
            xr, yu = rotate_en_for_heading(east, north, hdg_deg)
        else:
            xr, yu = east, north
        return cx + xr * px_per_nm, cy - yu * px_per_nm

    def redraw(self) -> None:
        c = self.canvas
        c.delete("all")
        s = self.size
        cx = s / 2
        cy = s * 0.80 if self.mode == "ARC" else s * 0.52
        radius = s * 0.62 if self.mode == "ARC" else s * 0.38
        px_per_nm = radius / self.range_nm

        ref_lat, ref_lon, hdg_deg = self._reference_frame()

        # Draw compass rings / range arcs
        self._draw_compass(cx, cy, radius, hdg_deg)

        if ref_lat is not None and ref_lon is not None:
            # 0. Optional nearby ARPT / VOR background overlays
            if self.show_arpt:
                self._draw_airports_overlay(ref_lat, ref_lon, hdg_deg, cx, cy, px_per_nm)
            if self.show_vor:
                self._draw_vors_overlay(ref_lat, ref_lon, hdg_deg, cx, cy, px_per_nm)
            # 1. Active route (solid green)
            self._draw_route(self.snapshot.active_legs, ref_lat, ref_lon, hdg_deg, cx, cy, px_per_nm, is_tmpy=False)
            # 2. Temporary route (dashed yellow/amber)
            if self.snapshot.tmpy_legs is not None:
                self._draw_route(self.snapshot.tmpy_legs, ref_lat, ref_lon, hdg_deg, cx, cy, px_per_nm, is_tmpy=True)

        # Draw aircraft symbol in ARC / NAV
        if self.mode != "PLAN":
            self._draw_aircraft(cx, cy)

        # Top HUD readouts
        self._draw_hud(hdg_deg)

    def _draw_compass(self, cx: float, cy: float, radius: float, hdg_deg: float) -> None:
        c = self.canvas
        half_r = radius / 2
        if self.mode == "ARC":
            c.create_arc(cx - radius, cy - radius, cx + radius, cy + radius, start=30, extent=120, style="arc", outline=WHITE, width=1.5)
            c.create_arc(cx - half_r, cy - half_r, cx + half_r, cy + half_r, start=30, extent=120, style="arc", outline=ND_RING, dash=(4, 4))
            c.create_text(cx - half_r * 0.88, cy - half_r * 0.52, text=f"{self.range_nm // 2}", fill=CYAN, font=self.font_lbl)
            c.create_text(cx - radius * 0.88, cy - radius * 0.52, text=f"{self.range_nm}", fill=CYAN, font=self.font_lbl)
            # Heading lubber line (yellow)
            c.create_line(cx, cy - radius - 8, cx, cy - radius + 6, fill=AMBER, width=2)
            for rel in range(-60, 61, 10):
                ang = math.radians(90 - rel)
                x1, y1 = cx + radius * math.cos(ang), cy - radius * math.sin(ang)
                tick_len = 8 if rel % 30 == 0 else 4
                x2, y2 = cx + (radius + tick_len) * math.cos(ang), cy - (radius + tick_len) * math.sin(ang)
                c.create_line(x1, y1, x2, y2, fill=ND_TICK)
                if rel % 30 == 0:
                    lbl_deg = int((hdg_deg + rel) % 360) // 10
                    lx, ly = cx + (radius + 17) * math.cos(ang), cy - (radius + 17) * math.sin(ang)
                    c.create_text(lx, ly, text=f"{lbl_deg:02d}", fill=WHITE, font=self.font_lbl)
        else:
            c.create_oval(cx - radius, cy - radius, cx + radius, cy + radius, outline=ND_RING, width=1.2)
            c.create_oval(cx - half_r, cy - half_r, cx + half_r, cy + half_r, outline=ND_RING, dash=(4, 4))
            c.create_text(cx + half_r * 0.72, cy + half_r * 0.72, text=f"{self.range_nm // 2}", fill=CYAN, font=self.font_lbl)
            c.create_text(cx + radius * 0.72, cy + radius * 0.72, text=f"{self.range_nm}", fill=CYAN, font=self.font_lbl)
            if self.mode == "PLAN":
                for label, ang_deg in (("N", 90), ("E", 0), ("S", 270), ("W", 180)):
                    rad = math.radians(ang_deg)
                    lx = cx + (radius + 12) * math.cos(rad)
                    ly = cy - (radius + 12) * math.sin(rad)
                    c.create_text(lx, ly, text=label, fill=WHITE, font=self.font_lbl)
            else:
                c.create_line(cx, cy - radius - 8, cx, cy - radius + 6, fill=AMBER, width=2)
                for deg in range(0, 360, 30):
                    rel = (deg - hdg_deg) % 360
                    ang = math.radians(90 - rel)
                    lx = cx + (radius + 13) * math.cos(ang)
                    ly = cy - (radius + 13) * math.sin(ang)
                    c.create_text(lx, ly, text=f"{deg // 10:02d}", fill=ND_TICK, font=self.font_lbl)

    def _draw_airports_overlay(
        self, ref_lat: float, ref_lon: float, hdg_deg: float, cx: float, cy: float, px_per_nm: float
    ) -> None:
        c = self.canvas
        search_nm = self.range_nm * 1.45
        apts = self.fms.db.find_airports_nearby(
            ref_lat, ref_lon, radius_nm=search_nm, limit=35, major_only=(self.range_nm >= 160)
        )
        route_apts = {self.snapshot.origin, self.snapshot.destination}
        placed: list[tuple[float, float]] = []
        margin = 16
        for apt in apts:
            if apt.icao in route_apts:
                continue
            x, y = self._project(apt.lat, apt.lon, ref_lat, ref_lon, hdg_deg, cx, cy, px_per_nm)
            if not (margin <= x <= self.size - margin and 38 <= y <= self.size - 24):
                continue
            if any((x - px) ** 2 + (y - py) ** 2 < 28 ** 2 for px, py in placed):
                continue
            placed.append((x, y))
            # Airbus magenta 4-spoke airport star
            r = 4
            d = 3
            c.create_line(x - r, y, x + r, y, fill=MAGENTA, width=1.2)
            c.create_line(x, y - r, x, y + r, fill=MAGENTA, width=1.2)
            c.create_line(x - d, y - d, x + d, y + d, fill=MAGENTA, width=1.2)
            c.create_line(x - d, y + d, x + d, y - d, fill=MAGENTA, width=1.2)
            c.create_text(x + 7, y, text=apt.icao, fill=MAGENTA, font=self.font_lbl, anchor="w")

    def _draw_vors_overlay(
        self, ref_lat: float, ref_lon: float, hdg_deg: float, cx: float, cy: float, px_per_nm: float
    ) -> None:
        c = self.canvas
        search_nm = self.range_nm * 1.45
        vors = self.fms.db.find_vors_nearby(ref_lat, ref_lon, radius_nm=search_nm, limit=35)
        tuned = {v.strip().upper() for v in (self.snapshot.vor1, self.snapshot.vor2) if v.strip()}
        placed: list[tuple[float, float]] = []
        margin = 16
        for wpt in vors:
            x, y = self._project(wpt.lat, wpt.lon, ref_lat, ref_lon, hdg_deg, cx, cy, px_per_nm)
            if not (margin <= x <= self.size - margin and 38 <= y <= self.size - 24):
                continue
            is_tuned = (wpt.ident in tuned) or (bool(wpt.freq) and wpt.freq in tuned)
            if not is_tuned and any((x - px) ** 2 + (y - py) ** 2 < 28 ** 2 for px, py in placed):
                continue
            placed.append((x, y))
            col = CYAN if is_tuned else MAGENTA
            # Airbus VOR symbol (hexagon / cross-circle)
            r = 5
            pts = []
            for k in range(6):
                ang = math.radians(k * 60)
                pts.extend((x + r * math.cos(ang), y + r * math.sin(ang)))
            c.create_polygon(*pts, outline=col, fill=ND_BG, width=1.3 if is_tuned else 1.1)
            c.create_oval(x - 1, y - 1, x + 1, y + 1, outline=col, fill=col)
            c.create_text(x + 7, y - 4 if is_tuned and wpt.freq else y, text=wpt.ident, fill=col, font=self.font_lbl, anchor="w")
            if is_tuned and wpt.freq:
                c.create_text(x + 7, y + 7, text=wpt.freq, fill=CYAN, font=self.font_lbl, anchor="w")

    def _draw_route(
        self,
        legs: tuple[FplnLeg, ...],
        ref_lat: float,
        ref_lon: float,
        hdg_deg: float,
        cx: float,
        cy: float,
        px_per_nm: float,
        is_tmpy: bool,
    ) -> None:
        c = self.canvas
        line_color = AMBER if is_tmpy else GREEN
        dash = (6, 4) if is_tmpy else None

        pts: list[Optional[tuple[float, float]]] = []
        for leg in legs:
            if leg.is_discontinuity or leg.waypoint is None:
                pts.append(None)
            else:
                pts.append(self._project(leg.waypoint.lat, leg.waypoint.lon, ref_lat, ref_lon, hdg_deg, cx, cy, px_per_nm))

        # Draw leg segments (broken at discontinuities)
        for i in range(len(pts) - 1):
            p1, p2 = pts[i], pts[i + 1]
            if p1 is not None and p2 is not None:
                c.create_line(p1[0], p1[1], p2[0], p2[1], fill=line_color, width=2, dash=dash)

        # Draw waypoint markers & labels
        _, to_idx = self._active_from_to_indices()
        for idx, (leg, pt) in enumerate(zip(legs, pts)):
            if pt is None or leg.waypoint is None:
                continue
            x, y = pt
            if not (-30 <= x <= self.size + 30 and -30 <= y <= self.size + 30):
                continue

            is_to = (not is_tmpy) and (to_idx is not None) and (idx == to_idx)
            w_col = AMBER if is_tmpy else (WHITE if is_to else GREEN)

            if leg.waypoint.kind == "APT":
                c.create_rectangle(x - 4, y - 4, x + 4, y + 4, outline=w_col, width=1.5)
            else:
                # Airbus 4-point diamond star
                r = 5
                c.create_polygon(x, y - r, x + r, y, x, y + r, x - r, y, outline=w_col, fill=ND_BG, width=1.5)
                if leg.overfly:
                    c.create_polygon(x, y - 9, x + 7, y + 5, x - 7, y + 5, outline=WHITE, fill="", width=1)

            if self.show_wpt_lbl:
                c.create_text(x + 8, y - 7, text=leg.ident, fill=w_col, font=self.font_lbl, anchor="w")

            if self.show_cstr and not is_tmpy and leg.alt_ft and leg.waypoint.kind != "APT":
                alt_s = f"FL{leg.alt_ft // 100:03d}" if leg.alt_ft >= 10000 else f"{leg.alt_ft}"
                c.create_text(x + 8, y + 6, text=alt_s, fill=MAGENTA, font=self.font_lbl, anchor="w")

    def _draw_aircraft(self, cx: float, cy: float) -> None:
        c = self.canvas
        c.create_line(cx, cy - 10, cx, cy + 10, fill=AMBER, width=2)
        c.create_line(cx - 10, cy - 1, cx + 10, cy - 1, fill=AMBER, width=2)
        c.create_line(cx - 5, cy + 7, cx + 5, cy + 7, fill=AMBER, width=2)

    def _draw_hud(self, hdg_deg: float) -> None:
        c = self.canvas
        snap = self.snapshot
        # Top-left: Mode + Heading/Track
        c.create_text(10, 14, text=f"GS ---  TAS ---", fill=GREEN, font=self.font_lbl, anchor="w")
        c.create_text(10, 28, text=f"TRK {int(hdg_deg):03d}°  {self.mode}", fill=WHITE, font=self.font_hud, anchor="w")

        # Top-right: Active route summary or TMPY indicator
        if snap.origin and snap.destination:
            c.create_text(self.size - 10, 14, text=f"{snap.origin}/{snap.destination}", fill=WHITE, font=self.font_hud, anchor="e")
            c.create_text(self.size - 10, 28, text=f"{snap.total_distance_nm:4.0f} NM  FL{snap.cruise_fl:03d}", fill=GREEN, font=self.font_lbl, anchor="e")
        else:
            c.create_text(self.size - 10, 14, text="NO ACTIVE F-PLN", fill=AMBER, font=self.font_lbl, anchor="e")

        if snap.tmpy_legs is not None:
            c.create_text(self.size / 2, self.size - 14, text="TMPY F-PLN", fill=AMBER, font=self.font_hud)
        elif self.mode == "PLAN" and snap.active_legs:
            c.create_text(self.size / 2, self.size - 14, text="USE MCDU ↑/↓ TO STEP F-PLN", fill=DIM, font=self.font_lbl)
