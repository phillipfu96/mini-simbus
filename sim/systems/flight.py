"""Simplified 2D A320 Flight Kinematics coupled to FCU + fms.py active route & constraints."""

from __future__ import annotations

import math
import re
from typing import TYPE_CHECKING, Optional

from navdb import great_circle_nm, initial_bearing_deg
from sim.bus import AircraftBus

if TYPE_CHECKING:
    from fms import FmsState

_RWY_HDG_RE = re.compile(r"^(\d{2})[LCR]?$")


def _runway_heading_deg(rwy: str) -> Optional[float]:
    m = _RWY_HDG_RE.match(rwy.strip().upper())
    if not m:
        return None
    num = int(m.group(1))
    if 1 <= num <= 36:
        return float(num * 10)
    return None


def sync_ground_origin_from_fms(
    bus: AircraftBus,
    fms: Optional["FmsState"],
    last_origin: str,
    last_rwy: str,
) -> tuple[str, str]:
    """Reposition aircraft to FMS origin/runway when stationary on the ground."""
    if fms is None:
        return last_origin, last_rwy

    fl = bus.flight
    orig = fms.origin
    rwy = fms.dep_runway

    if not fl.on_ground or fl.gs_kt >= 1.0 or not orig:
        return orig or last_origin, rwy or last_rwy

    if orig != last_origin:
        apt = fms.db.get_airport(orig)
        if apt is not None:
            fl.lat = apt.lat
            fl.lon = apt.lon
            fl.ground_elev_ft = float(apt.elevation_ft)
            fl.alt_ft = float(apt.elevation_ft)
            fl.agl_ft = 0.0

    if orig != last_origin or rwy != last_rwy:
        hdg = _runway_heading_deg(rwy) if rwy else None
        if hdg is None and len(fms.legs) >= 2:
            a, b = fms.legs[0].waypoint, fms.legs[1].waypoint
            if a is not None and b is not None and (a.lat != b.lat or a.lon != b.lon):
                hdg = float(initial_bearing_deg(a.lat, a.lon, b.lat, b.lon))
        if hdg is not None:
            fl.hdg_deg = hdg
            fl.trk_deg = hdg
            bus.fcu.hdg_deg = int(round(hdg)) or 360

    return orig, rwy


def update_flight(bus: AircraftBus, dt: float, fms: Optional["FmsState"] = None) -> None:
    fl = bus.flight
    fcu = bus.fcu

    # Update FMS navigation targets & sequence active leg
    nav_brg = _update_fms_guidance(bus, fms)

    # Gear actuator transit (0 <-> 100% in ~4s)
    if dt > 0.0:
        gear_target = 100.0 if fl.gear_down else 0.0
        fl.gear_pos_pct = round(_step(fl.gear_pos_pct, gear_target, 25.0 * dt), 1)

    # Available thrust ratio from both engines (each TOGA 95% N1 => 0.5 of max aircraft thrust)
    n1_1 = bus.engines.eng1.n1_pct if bus.engines.eng1.avail else 0.0
    n1_2 = bus.engines.eng2.n1_pct if bus.engines.eng2.avail else 0.0
    rev_1 = bus.engines.eng1.detent == "REV" and fl.on_ground and bus.engines.eng1.avail
    rev_2 = bus.engines.eng2.detent == "REV" and fl.on_ground and bus.engines.eng2.avail

    thr_1 = -0.32 if rev_1 else max(0.0, (n1_1 - 19.5) / 75.5) * 0.5
    thr_2 = -0.32 if rev_2 else max(0.0, (n1_2 - 19.5) / 75.5) * 0.5
    total_thr = thr_1 + thr_2  # -0.64 .. +1.0

    vr_kt = float(fms.vr if fms is not None else 145)
    v2_kt = float(fms.v2 if fms is not None else 152)

    if fl.on_ground:
        fl.alt_ft = fl.ground_elev_ft
        fl.agl_ft = 0.0
        fl.vs_fpm = 0.0
        fl.roll_deg = 0.0
        fcu.ap1 = False
        fcu.ap2 = False

        if dt > 0.0:
            # Ground longitudinal acceleration (kt/s)
            drag_kt_s = 0.25 + (fl.ias_kt ** 2) * 0.00018
            if fl.park_brk:
                brk_decel = 9.0
            elif total_thr < 0.0 or (fl.autobrake != "OFF" and fl.ias_kt > 40.0 and total_thr < 0.05):
                brk_decel = {"OFF": 1.2, "LO": 3.2, "MED": 5.0, "MAX": 8.5}.get(fl.autobrake, 2.0)
            else:
                brk_decel = 0.35

            net_accel = total_thr * 8.5 - drag_kt_s - (brk_decel if fl.ias_kt > 0.0 or total_thr < 0.12 else 0.0)
            fl.ias_kt = round(max(0.0, fl.ias_kt + net_accel * dt), 2)
            fl.tas_kt = fl.ias_kt
            fl.gs_kt = fl.ias_kt
            fl.mach = round(fl.tas_kt / 661.5, 3)

            # Rotation & liftoff once IAS >= VR with takeoff thrust
            if fl.ias_kt >= vr_kt and total_thr >= 0.40:
                fl.pitch_deg = round(_step(fl.pitch_deg, 13.5, 6.0 * dt), 2)
                if fl.pitch_deg >= 8.5:
                    fl.on_ground = False
                    fl.vs_fpm = 1800.0
                    fl.alt_ft = round(fl.ground_elev_ft + (fl.vs_fpm / 60.0) * dt, 1)
                    fl.agl_ft = round(fl.alt_ft - fl.ground_elev_ft, 1)
            else:
                fl.pitch_deg = round(_step(fl.pitch_deg, 0.0, 5.0 * dt), 2)

            _integrate_position(fl, dt)
        _update_fma(bus, fms, v2_kt)
        return

    # ------------------------------------------------------------------
    # Airborne kinematics (2D + vertical profile)
    # ------------------------------------------------------------------
    ap_engaged = (fcu.ap1 or fcu.ap2) and bus.adirs.att_valid
    target_spd = float(fl.fms_target_spd_kt if fcu.spd_managed else fcu.spd_kt)
    target_alt = float(fl.fms_target_alt_ft if fcu.alt_managed else fcu.alt_ft)

    # Vertical speed & pitch guidance
    alt_err = target_alt - fl.alt_ft
    if ap_engaged:
        if fcu.vs_active:
            cmd_vs = float(fcu.vs_fpm)
            if (alt_err >= 0.0 and cmd_vs > 0.0 and alt_err < 250.0) or (alt_err <= 0.0 and cmd_vs < 0.0 and alt_err > -250.0):
                cmd_vs = max(-1500.0, min(1500.0, alt_err * 5.0))
        else:
            if abs(alt_err) <= 40.0:
                cmd_vs = alt_err * 4.0
            elif alt_err > 0.0:
                max_clb = 2400.0 if fl.alt_ft < 24000.0 else 1500.0
                if total_thr < 0.35:
                    max_clb = 400.0
                cmd_vs = min(max_clb, alt_err * 4.5)
            else:
                max_des = -2200.0 if not fcu.exped else -3400.0
                cmd_vs = max(max_des, alt_err * 4.5)
    else:
        # Initial climb pitch hold with FD / manual takeoff climb before AP engagement
        cmd_vs = 1900.0 if total_thr >= 0.45 else -700.0

    # Autothrust N1 command (active when FCU A/THR ON and levers in CL)
    in_cl_detent = bus.engines.eng1.detent == "CL" or bus.engines.eng2.detent == "CL"
    if fcu.athr and in_cl_detent:
        spd_err = target_spd - fl.ias_kt
        if not fcu.vs_active and alt_err > 150.0:
            # THR CLB + speed protection
            fl.athr_cmd_n1_pct = max(65.0, min(89.5, 86.5 + spd_err * 0.35))
        elif not fcu.vs_active and alt_err < -150.0:
            # THR IDLE open/managed descent + low-speed floor
            fl.athr_cmd_n1_pct = max(19.5, min(55.0, 22.0 + spd_err * 1.1))
        else:
            # SPEED / MACH hold in cruise or V/S mode
            base_n1 = 56.0 + (fl.ias_kt - 200.0) * 0.11 + (cmd_vs / 2000.0) * 18.0
            fl.athr_cmd_n1_pct = max(19.5, min(89.0, base_n1 + spd_err * 1.6))

    if dt > 0.0:
        fl.vs_fpm = round(_step(fl.vs_fpm, cmd_vs, 950.0 * dt), 1)
        fl.alt_ft = round(fl.alt_ft + (fl.vs_fpm / 60.0) * dt, 1)
        if fl.alt_ft <= fl.ground_elev_ft and fl.vs_fpm < 0.0:
            fl.alt_ft = fl.ground_elev_ft
            fl.agl_ft = 0.0
            fl.vs_fpm = 0.0
            fl.on_ground = True
            fl.pitch_deg = 0.0
            fl.roll_deg = 0.0
            fcu.ap1 = False
            fcu.ap2 = False
            return

        fl.agl_ft = round(max(0.0, fl.alt_ft - fl.ground_elev_ft), 1)
        target_pitch = max(-6.0, min(16.0, 2.2 + (fl.vs_fpm / 320.0)))
        fl.pitch_deg = round(_step(fl.pitch_deg, target_pitch, 5.0 * dt), 2)

        # Airspeed physics
        flap_drag = fl.flaps_idx * 0.38
        gear_drag = (fl.gear_pos_pct / 100.0) * 0.45
        spdbrk_drag = (fl.spd_brk_pct / 100.0) * 0.85
        aero_drag = 0.55 + ((fl.ias_kt / 250.0) ** 2) * 1.65 + flap_drag + gear_drag + spdbrk_drag
        climb_penalty = (fl.vs_fpm / 1000.0) * 1.05
        thrust_accel = total_thr * 5.6
        ias_dot = thrust_accel - aero_drag - climb_penalty

        # Tight speed convergence when A/THR is actively holding SPEED/MACH or pitch is holding speed in CLB/DES
        if fcu.athr and in_cl_detent:
            ias_dot += (target_spd - fl.ias_kt) * 0.45

        fl.ias_kt = round(max(115.0, min(365.0, fl.ias_kt + ias_dot * dt)), 2)
        tas_factor = 1.0 + (fl.alt_ft / 1000.0) * 0.017
        fl.tas_kt = round(fl.ias_kt * tas_factor, 2)
        fl.gs_kt = fl.tas_kt
        sos_kt = max(573.0, 661.5 - (min(36089.0, fl.alt_ft) / 1000.0) * 2.45)
        fl.mach = round(fl.tas_kt / sos_kt, 3)

        # Lateral guidance (NAV managed vs HDG selected)
        if ap_engaged:
            desired_hdg = nav_brg if (fcu.hdg_managed and nav_brg is not None) else float(fcu.hdg_deg)
            hdg_err = _wrap_deg_180(desired_hdg - fl.hdg_deg)
            target_roll = max(-25.0, min(25.0, hdg_err * 1.2))
            fl.roll_deg = round(_step(fl.roll_deg, target_roll, 10.0 * dt), 2)
            # Coordinated turn rate: omega (deg/s) = 1091 * tan(bank) / TAS
            turn_rate = (1091.0 * math.tan(math.radians(fl.roll_deg))) / max(130.0, fl.tas_kt)
            if abs(hdg_err) <= abs(turn_rate * dt) and abs(fl.roll_deg) < 4.0:
                fl.hdg_deg = _norm_hdg(desired_hdg)
            else:
                fl.hdg_deg = _norm_hdg(fl.hdg_deg + turn_rate * dt)
        else:
            fl.roll_deg = round(_step(fl.roll_deg, 0.0, 8.0 * dt), 2)

        fl.trk_deg = fl.hdg_deg
        _integrate_position(fl, dt)

    _update_fma(bus, fms, v2_kt)


def _update_fms_guidance(bus: AircraftBus, fms: Optional["FmsState"]) -> Optional[float]:
    fl = bus.flight
    fcu = bus.fcu

    if fms is None:
        fl.active_wpt_ident = ""
        fl.dist_to_active_nm = 0.0
        fl.brg_to_active_deg = fl.hdg_deg
        fl.fms_target_spd_kt = 250 if fl.alt_ft < 10000.0 else 290
        fl.fms_target_alt_ft = fcu.alt_ft
        return None

    legs = fms.legs
    changed = False

    # Once airborne or rolling past origin, advance active_leg_idx off index 0 (ORIG / DEP RWY)
    if legs:
        fms.active_leg_idx = max(0, min(fms.active_leg_idx, len(legs) - 1))
        while fms.active_leg_idx < len(legs) - 1:
            cur = legs[fms.active_leg_idx]
            if cur.via == "ORIG" or (cur.is_runway and cur.via == "DEP" and not fl.on_ground and fl.agl_ft > 50.0):
                fms.active_leg_idx += 1
                changed = True
                continue
            if not cur.is_discontinuity and cur.waypoint is not None and not fl.on_ground:
                dist = great_circle_nm(fl.lat, fl.lon, cur.waypoint.lat, cur.waypoint.lon)
                capture_nm = 0.35 if cur.overfly else max(0.9, fl.gs_kt / 260.0)
                if dist <= capture_nm and fms.active_leg_idx < len(legs) - 1:
                    fms.active_leg_idx += 1
                    changed = True
                    # Revert from NAV to HDG if sequencing into a discontinuity
                    if legs[fms.active_leg_idx].is_discontinuity and fcu.hdg_managed:
                        fcu.hdg_managed = False
                        fcu.hdg_deg = int(round(fl.hdg_deg)) or 360
                    continue
            break

    if changed:
        fms._notify()

    # Compute bearing & distance to active waypoint
    nav_brg: Optional[float] = None
    active_leg = legs[fms.active_leg_idx] if (legs and 0 <= fms.active_leg_idx < len(legs)) else None
    if active_leg is not None and not active_leg.is_discontinuity and active_leg.waypoint is not None:
        wpt = active_leg.waypoint
        fl.active_wpt_ident = wpt.ident
        fl.dist_to_active_nm = round(great_circle_nm(fl.lat, fl.lon, wpt.lat, wpt.lon), 2)
        brg = float(initial_bearing_deg(fl.lat, fl.lon, wpt.lat, wpt.lon))
        fl.brg_to_active_deg = brg
        nav_brg = brg
    else:
        fl.active_wpt_ident = ""
        fl.dist_to_active_nm = 0.0
        fl.brg_to_active_deg = fl.hdg_deg

    # Managed speed target from flight phase + FMS leg constraints + flaps
    if fl.agl_ft < 1400.0 and fl.on_ground:
        m_spd = fms.v2 + 10
    elif fl.agl_ft < 1500.0 and fl.vs_fpm >= 0.0:
        m_spd = fms.v2 + 10
    elif fl.flaps_idx > 0:
        m_spd = {1: 205, 2: 180, 3: 155, 4: 138}.get(fl.flaps_idx, 205)
    elif fl.alt_ft < 10000.0:
        m_spd = 250
    else:
        m_spd = 290

    if active_leg is not None and active_leg.spd_kt:
        m_spd = min(m_spd, active_leg.spd_kt) if fl.alt_ft < 10000.0 else active_leg.spd_kt
    fl.fms_target_spd_kt = int(max(125, min(340, m_spd)))

    # Managed altitude target: respects upcoming waypoint altitude constraints bounded by FCU clearance
    m_alt = fcu.alt_ft
    if legs and fcu.alt_managed:
        if fcu.alt_ft >= fl.alt_ft - 100.0:
            # Climb: cap at lowest upcoming CSTR above current alt and below FCU alt
            cstrs = [
                leg.alt_ft
                for leg in legs[fms.active_leg_idx:-1]
                if not leg.is_discontinuity and leg.alt_ft is not None and leg.alt_ft >= fl.alt_ft - 150.0
            ]
            if cstrs:
                m_alt = min(fcu.alt_ft, min(cstrs))
        else:
            # Descent: floor at highest upcoming CSTR below current alt and above FCU alt
            cstrs = [
                leg.alt_ft
                for leg in legs[fms.active_leg_idx:]
                if not leg.is_discontinuity and leg.alt_ft is not None and leg.alt_ft <= fl.alt_ft + 150.0
            ]
            if cstrs:
                m_alt = max(fcu.alt_ft, max(cstrs))
    fl.fms_target_alt_ft = int(m_alt)

    return nav_brg


def _integrate_position(fl, dt: float) -> None:
    if fl.gs_kt <= 0.01 or dt <= 0.0:
        return
    dist_nm = (fl.gs_kt / 3600.0) * dt
    rad = math.radians(fl.trk_deg)
    d_north_nm = dist_nm * math.cos(rad)
    d_east_nm = dist_nm * math.sin(rad)
    fl.lat = round(max(-89.9, min(89.9, fl.lat + d_north_nm / 60.0)), 6)
    cos_lat = max(0.05, math.cos(math.radians(fl.lat)))
    lon = fl.lon + (d_east_nm / (60.0 * cos_lat))
    fl.lon = round(((lon + 180.0) % 360.0) - 180.0, 6)


def _update_fma(bus: AircraftBus, fms: Optional["FmsState"], v2_kt: float) -> None:
    fl = bus.flight
    fcu = bus.fcu
    det = bus.engines.eng1.detent if bus.engines.eng1.avail else bus.engines.eng2.detent

    if not bus.elec.du_powered:
        fl.fma_thr = fl.fma_vert = fl.fma_lat = fl.fma_appr = fl.fma_ap = ""
        return

    # Column 1: Thrust
    if det == "TOGA":
        fl.fma_thr = "MAN TOGA"
    elif det == "FLX":
        fl.fma_thr = "MAN FLX +52"
    elif fcu.athr and det == "CL" and not fl.on_ground:
        target_alt = float(fl.fms_target_alt_ft if fcu.alt_managed else fcu.alt_ft)
        if not fcu.vs_active and target_alt - fl.alt_ft > 150.0:
            fl.fma_thr = "THR CLB"
        elif not fcu.vs_active and target_alt - fl.alt_ft < -150.0:
            fl.fma_thr = "THR IDLE"
        else:
            fl.fma_thr = "MACH" if fl.alt_ft >= 28000.0 else "SPEED"
    else:
        fl.fma_thr = ""

    # Column 2: Vertical
    target_alt = float(fl.fms_target_alt_ft if fcu.alt_managed else fcu.alt_ft)
    if fl.on_ground:
        fl.fma_vert = "SRS" if det in ("FLX", "TOGA") else ""
    elif fcu.vs_active:
        fl.fma_vert = f"V/S {fcu.vs_fpm:+d}"
    elif abs(target_alt - fl.alt_ft) <= 60.0:
        crz = (fms.cruise_fl * 100) if fms is not None else 35000
        if abs(fl.alt_ft - crz) <= 100.0:
            fl.fma_vert = "ALT CRZ"
        elif fcu.alt_managed and fl.fms_target_alt_ft != fcu.alt_ft:
            fl.fma_vert = "ALT CSTR"
        else:
            fl.fma_vert = "ALT"
    elif target_alt > fl.alt_ft:
        fl.fma_vert = "CLB" if fcu.alt_managed else "OP CLB"
    else:
        fl.fma_vert = "DES" if fcu.alt_managed else "OP DES"

    # Column 3: Lateral
    if fl.on_ground:
        fl.fma_lat = "RWY" if det in ("FLX", "TOGA") else ""
    else:
        fl.fma_lat = "NAV" if (fcu.hdg_managed and fl.active_wpt_ident) else "HDG"

    # Column 4 & 5: Approach capability & AP/FD/ATHR status
    fl.fma_appr = "CAT 3 DUAL" if (fcu.appr and fcu.ap1 and fcu.ap2) else ("CAT 1" if fcu.appr else "")
    ap_tokens: list[str] = []
    if fcu.ap1 and fcu.ap2:
        ap_tokens.append("AP1+2")
    elif fcu.ap1:
        ap_tokens.append("AP1")
    elif fcu.ap2:
        ap_tokens.append("AP2")
    if fcu.fd1 or fcu.fd2:
        ap_tokens.append("1FD2")
    if fcu.athr:
        ap_tokens.append("A/THR")
    fl.fma_ap = " ".join(ap_tokens)


def _step(cur: float, target: float, max_delta: float) -> float:
    if abs(target - cur) <= max_delta:
        return target
    return cur + max_delta if target > cur else cur - max_delta


def _wrap_deg_180(deg: float) -> float:
    return ((deg + 180.0) % 360.0) - 180.0


def _norm_hdg(deg: float) -> float:
    val = round(deg % 360.0, 2)
    return 360.0 if val == 0.0 else val
