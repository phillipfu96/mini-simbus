"""Download and import worldwide ICAO airports and navaids from OurAirports into mcdu_nav.db."""

from __future__ import annotations

import csv
import gzip
import io
import urllib.request
from pathlib import Path

from navdb import NavDatabase

AIRPORTS_URL = "https://davidmegginson.github.io/ourairports-data/airports.csv"
NAVAIDS_URL = "https://davidmegginson.github.io/ourairports-data/navaids.csv"
RUNWAYS_URL = "https://davidmegginson.github.io/ourairports-data/runways.csv"
FIXES_URL = "https://gitlab.com/flightgear/fgdata/-/raw/next/Navaids/fix.dat.gz"


def _fetch_csv(url: str) -> list[dict[str, str]]:
    with urllib.request.urlopen(url, timeout=30) as resp:
        text = resp.read().decode("utf-8", errors="replace")
    return list(csv.DictReader(io.StringIO(text)))


def import_worldwide(db_path: str | Path = "mcdu_nav.db") -> tuple[int, int]:
    """Fetch OurAirports airports + navaids and bulk-load them into SQLite."""
    db = NavDatabase(db_path)
    cur = db.conn.cursor()

    print("Downloading worldwide airports...")
    airport_rows = _fetch_csv(AIRPORTS_URL)
    airports_to_insert: list[tuple[str, str, float, float, int, str]] = []
    seen_icao: set[str] = set()
    ident_to_icao: dict[str, str] = {}

    for r in airport_rows:
        if r.get("type") == "closed":
            continue
        raw_ident = (r.get("ident") or "").strip().upper()
        code = (r.get("icao_code") or raw_ident).strip().upper()
        if not code or len(code) > 6 or code in seen_icao:
            continue
        try:
            lat = float(r["latitude_deg"])
            lon = float(r["longitude_deg"])
        except (ValueError, KeyError):
            continue
        try:
            elev = int(float(r.get("elevation_ft") or 0))
        except ValueError:
            elev = 0
        name = (r.get("name") or code).strip().upper()[:40]
        seen_icao.add(code)
        if raw_ident:
            ident_to_icao[raw_ident] = code
        airports_to_insert.append((code, name, lat, lon, elev, ""))

    cur.executemany(
        """
        INSERT OR IGNORE INTO airports (icao, name, lat, lon, elevation_ft, runways)
        VALUES (?, ?, ?, ?, ?, ?)
        """,
        airports_to_insert,
    )

    print("Downloading worldwide navaids...")
    navaid_rows = _fetch_csv(NAVAIDS_URL)
    navaids_to_insert: list[tuple[str, str, float, float, str]] = []
    for r in navaid_rows:
        ident = (r.get("ident") or "").strip().upper()
        if not ident or len(ident) > 6:
            continue
        try:
            lat = float(r["latitude_deg"])
            lon = float(r["longitude_deg"])
        except (ValueError, KeyError):
            continue
        kind = (r.get("type") or "NAV").strip().upper()[:8]
        freq_khz = (r.get("frequency_khz") or "").strip()
        if freq_khz.isdigit():
            val = int(freq_khz)
            freq = f"{val / 1000:.2f}" if val >= 100000 else f"{val}.0"
        else:
            freq = ""
        navaids_to_insert.append((ident, kind, lat, lon, freq))

    cur.executemany(
        """
        INSERT OR IGNORE INTO waypoints (ident, kind, lat, lon, freq)
        VALUES (?, ?, ?, ?, ?)
        """,
        navaids_to_insert,
    )

    print("Downloading worldwide runways...")
    runway_rows = _fetch_csv(RUNWAYS_URL)
    rwy_map: dict[str, list[str]] = {}
    for r in runway_rows:
        if r.get("closed") == "1":
            continue
        raw_icao = (r.get("airport_ident") or "").strip().upper()
        icao = ident_to_icao.get(raw_icao, raw_icao)
        if not icao:
            continue
        for key in ("le_ident", "he_ident"):
            ident = (r.get(key) or "").strip().upper()
            if ident and len(ident) <= 4:
                lst = rwy_map.setdefault(icao, [])
                if ident not in lst:
                    lst.append(ident)

    cur.executemany(
        "UPDATE airports SET runways = ? WHERE icao = ?",
        [(",".join(rwys), icao) for icao, rwys in rwy_map.items()],
    )

    print("Downloading worldwide RNAV fixes (FlightGear fix.dat.gz)...")
    with urllib.request.urlopen(FIXES_URL, timeout=30) as resp:
        raw_fixes = gzip.decompress(resp.read()).decode("utf-8", errors="replace")

    fixes_to_insert: list[tuple[str, str, float, float, str]] = []
    for line in raw_fixes.splitlines():
        parts = line.split()
        if len(parts) < 3:
            continue
        ident = parts[2].strip().upper()
        if not ident or len(ident) > 6 or not ident.isalnum():
            continue
        try:
            lat = float(parts[0])
            lon = float(parts[1])
        except ValueError:
            continue
        if -90.0 <= lat <= 90.0 and -180.0 <= lon <= 180.0:
            fixes_to_insert.append((ident, "FIX", lat, lon, ""))

    cur.executemany(
        """
        INSERT OR IGNORE INTO waypoints (ident, kind, lat, lon, freq)
        VALUES (?, ?, ?, ?, ?)
        """,
        fixes_to_insert,
    )

    db.conn.commit()
    apts, wpts, _ = db.counts()
    db.close()
    return apts, wpts


if __name__ == "__main__":
    apts, wpts = import_worldwide()
    print(f"Done! Database now has {apts:,} airports and {wpts:,} navaids/waypoints.")
