"""Parser for SimBrief OFP navlogs and A320/SimBrief lat/lon coordinate strings."""

from __future__ import annotations

import json
import re
import urllib.error
import urllib.parse
import urllib.request
from dataclasses import dataclass
from typing import Any, Optional

SIMBRIEF_API_URL = "https://www.simbrief.com/api/xml.fetcher.php?username={username}&json=1"


@dataclass(frozen=True)
class ParsedNavlogLeg:
    ident: str
    via: str
    lat: float
    lon: float
    alt_ft: Optional[int] = None


@dataclass(frozen=True)
class ParsedSimbriefPlan:
    origin: str
    destination: str
    cruise_fl: int
    legs: tuple[ParsedNavlogLeg, ...]
    flt_nbr: str = ""
    cost_index: Optional[int] = None
    dep_runway: str = ""
    arr_runway: str = ""
    block_fuel: str = ""
    zfw: str = ""


_LAT_RE = re.compile(r"([NS])(\d{2})(\d{2}(?:\.\d+)?)|(\d{2})(\d{2}(?:\.\d+)?)([NS])")
_LON_RE = re.compile(r"([EW])(\d{3})(\d{2}(?:\.\d+)?)|(\d{3})(\d{2}(?:\.\d+)?)([EW])")


def parse_coord_pair(text: str) -> Optional[tuple[float, float]]:
    """Parse lat/lon strings like 'N3954.0/W00125.9', '3954.0N/00125.9W', or '39.9,-1.43'."""
    s = text.strip().upper()
    if not s:
        return None

    # Try decimal "lat/lon" or "lat,lon"
    sep = "/" if "/" in s else ("," if "," in s else None)
    if sep:
        p1, p2 = (p.strip() for p in s.split(sep, 1))
        try:
            lat, lon = float(p1), float(p2)
            if -90.0 <= lat <= 90.0 and -180.0 <= lon <= 180.0:
                return lat, lon
        except ValueError:
            pass

    m_lat = _LAT_RE.search(s)
    m_lon = _LON_RE.search(s)
    if not m_lat or not m_lon:
        return None

    if m_lat.group(1):
        hem, deg, mins = m_lat.group(1), int(m_lat.group(2)), float(m_lat.group(3))
    else:
        deg, mins, hem = int(m_lat.group(4)), float(m_lat.group(5)), m_lat.group(6)
    if deg > 90 or mins >= 60.0:
        return None
    lat = deg + mins / 60.0
    if lat > 90.0:
        return None
    if hem == "S":
        lat = -lat

    if m_lon.group(1):
        hem, deg, mins = m_lon.group(1), int(m_lon.group(2)), float(m_lon.group(3))
    else:
        deg, mins, hem = int(m_lon.group(4)), float(m_lon.group(5)), m_lon.group(6)
    if deg > 180 or mins >= 60.0:
        return None
    lon = deg + mins / 60.0
    if lon > 180.0:
        return None
    if hem == "W":
        lon = -lon

    return round(lat, 6), round(lon, 6)


def parse_simbrief_navlog(text: str) -> Optional[ParsedSimbriefPlan]:
    """Parse a pasted SimBrief OFP navlog block into origin, destination, and legs."""
    blocks = [b.strip() for b in re.split(r"\n\s*\n", text.strip()) if b.strip()]
    parsed_legs: list[ParsedNavlogLeg] = []
    max_fl = 0

    for block in blocks:
        lines = [ln.rstrip() for ln in block.splitlines() if ln.strip()]
        if len(lines) < 2:
            continue

        # Find lat line (contains Nxxxx.x / Sxxxx.x) and lon line (Exxxxx.x / Wxxxxx.x)
        lat_idx = next((i for i, ln in enumerate(lines) if _LAT_RE.search(ln)), -1)
        lon_idx = next((i for i, ln in enumerate(lines) if _LON_RE.search(ln)), -1)
        if lat_idx == -1 or lon_idx == -1:
            continue

        coords = parse_coord_pair(f"{lines[lat_idx]} {lines[lon_idx]}")
        if not coords:
            continue
        lat, lon = coords

        # Skip pseudo-waypoints (T O C, T O D) and FIR boundaries (-LECM)
        lat_prefix = lines[lat_idx][:11].strip().upper()
        lon_prefix = lines[lon_idx][:11].strip().upper()
        if lat_prefix in ("T O C", "T O D", "TOC", "TOD") or lat_prefix.startswith("-"):
            continue

        ident = lon_prefix.split()[0] if lon_prefix else ""
        if not ident or ident.startswith("-") or len(ident) > 6:
            continue

        # Header line (line before lat_idx) usually holds VIA/AIRWAY/SID/STAR and FL
        via = "DCT"
        alt_ft: Optional[int] = None
        if lat_idx > 0:
            header = lines[lat_idx - 1].strip().upper()
            tokens = header.split()
            if tokens:
                if re.match(r"^[A-Z0-9]{2,7}$", tokens[0]) and not tokens[0].isdigit():
                    via = tokens[0][:7]
                # Look for 3-digit flight level token (e.g., 190, 140, 087, 350)
                for tok in tokens[1:4]:
                    if re.match(r"^\d{3}$", tok):
                        fl_val = int(tok)
                        if 20 <= fl_val <= 450:
                            alt_ft = fl_val * 100
                            max_fl = max(max_fl, fl_val)
                            break

        parsed_legs.append(ParsedNavlogLeg(ident=ident, via=via, lat=lat, lon=lon, alt_ft=alt_ft))

    if len(parsed_legs) < 2:
        return None

    return ParsedSimbriefPlan(
        origin=parsed_legs[0].ident,
        destination=parsed_legs[-1].ident,
        cruise_fl=max_fl or 350,
        legs=tuple(parsed_legs),
    )


def parse_simbrief_json(data: dict[str, Any]) -> Optional[ParsedSimbriefPlan]:
    """Parse a SimBrief JSON API response into a ParsedSimbriefPlan."""
    if not isinstance(data, dict):
        return None
    fetch = data.get("fetch") or {}
    status = str(fetch.get("status", "Success"))
    if status and status.lower() != "success":
        return None

    orig_d = data.get("origin") or {}
    dest_d = data.get("destination") or {}
    orig_icao = str(orig_d.get("icao_code") or "").strip().upper()
    dest_icao = str(dest_d.get("icao_code") or "").strip().upper()
    if not orig_icao or not dest_icao:
        return None

    try:
        orig_lat = float(orig_d["pos_lat"])
        orig_lon = float(orig_d["pos_long"])
        dest_lat = float(dest_d["pos_lat"])
        dest_lon = float(dest_d["pos_long"])
    except (KeyError, TypeError, ValueError):
        return None

    orig_elev = _safe_int(orig_d.get("elevation"))
    dest_elev = _safe_int(dest_d.get("elevation"))
    dep_rwy = str(orig_d.get("plan_rwy") or "").strip().upper()
    arr_rwy = str(dest_d.get("plan_rwy") or "").strip().upper()

    general = data.get("general") or {}
    atc = data.get("atc") or {}
    init_alt = _safe_int(general.get("initial_altitude")) or 35000
    cruise_fl = max(10, min(450, round(init_alt / 100)))
    cost_index = _safe_int(general.get("costindex"))
    flt_nbr = str(
        atc.get("callsign")
        or f"{general.get('icao_airline', '')}{general.get('flight_number', '')}"
    ).strip().upper()[:10]

    fuel_d = data.get("fuel") or {}
    ramp_kg = _safe_float(fuel_d.get("plan_ramp"))
    block_fuel = f"{ramp_kg / 1000.0:.1f}" if ramp_kg is not None and ramp_kg > 0 else ""

    weights_d = data.get("weights") or {}
    zfw_kg = _safe_float(weights_d.get("est_zfw"))
    zfw_str = f"{zfw_kg / 1000.0:.1f}/28.0" if zfw_kg is not None and zfw_kg > 0 else ""

    navlog = data.get("navlog") or {}
    raw_fixes = navlog.get("fix") or []
    if isinstance(raw_fixes, dict):
        raw_fixes = [raw_fixes]

    legs: list[ParsedNavlogLeg] = [
        ParsedNavlogLeg(ident=orig_icao, via="ORIG", lat=orig_lat, lon=orig_lon, alt_ft=orig_elev)
    ]

    skip_idents = {"TOC", "TOD", "T/C", "T/D", "T O C", "T O D", orig_icao, dest_icao}
    for fx in raw_fixes:
        if not isinstance(fx, dict):
            continue
        ident = str(fx.get("ident") or "").strip().upper()
        if not ident or ident in skip_idents or ident.startswith("-") or len(ident) > 6:
            continue
        try:
            lat = float(fx["pos_lat"])
            lon = float(fx["pos_long"])
        except (KeyError, TypeError, ValueError):
            continue
        via = str(fx.get("via_airway") or "DCT").strip().upper()[:7] or "DCT"
        alt_ft = _safe_int(fx.get("altitude_feet"))
        legs.append(ParsedNavlogLeg(ident=ident, via=via, lat=lat, lon=lon, alt_ft=alt_ft))

    legs.append(
        ParsedNavlogLeg(ident=dest_icao, via="DEST", lat=dest_lat, lon=dest_lon, alt_ft=dest_elev)
    )

    return ParsedSimbriefPlan(
        origin=orig_icao,
        destination=dest_icao,
        cruise_fl=cruise_fl,
        legs=tuple(legs),
        flt_nbr=flt_nbr,
        cost_index=cost_index,
        dep_runway=dep_rwy,
        arr_runway=arr_rwy,
        block_fuel=block_fuel,
        zfw=zfw_str,
    )


def fetch_simbrief_by_username(username: str, timeout: float = 10.0) -> Optional[ParsedSimbriefPlan]:
    """Fetch the latest SimBrief OFP for `username` via the public SimBrief JSON API."""
    user = username.strip()
    if not user:
        return None
    url = SIMBRIEF_API_URL.format(username=urllib.parse.quote(user))
    req = urllib.request.Request(url, headers={"User-Agent": "Mini-Simbus/2.0"})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            if resp.status != 200:
                return None
            data = json.loads(resp.read().decode("utf-8"))
    except (urllib.error.URLError, TimeoutError, ValueError, OSError):
        return None
    return parse_simbrief_json(data)


def _safe_int(val: Any) -> Optional[int]:
    try:
        return int(round(float(val)))
    except (TypeError, ValueError):
        return None


def _safe_float(val: Any) -> Optional[float]:
    try:
        return float(val)
    except (TypeError, ValueError):
        return None
