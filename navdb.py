"""Lightweight SQLite navigation database for the MCDU simulator."""

from __future__ import annotations

import math
import sqlite3
from dataclasses import dataclass
from pathlib import Path
from typing import Optional

EARTH_RADIUS_NM = 3440.065


@dataclass(frozen=True)
class Airport:
    icao: str
    name: str
    lat: float
    lon: float
    elevation_ft: int
    runways: tuple[str, ...]


@dataclass(frozen=True)
class Waypoint:
    ident: str
    kind: str  # FIX, VOR, NDB, APT
    lat: float
    lon: float
    freq: str = ""


@dataclass(frozen=True)
class FiledFlightPlan:
    plan_id: int
    callsign: str
    origin: str
    destination: str
    cruise_fl: int
    route_str: str
    created_at: str
    plan_json: str = ""


SEED_AIRPORTS: list[tuple[str, str, float, float, int, str]] = [
    ("KJFK", "NEW YORK KENNEDY", 40.6398, -73.7789, 13, "04L,04R,13L,13R,22L,22R,31L,31R"),
    ("KLAX", "LOS ANGELES INTL", 33.9425, -118.4081, 128, "06L,06R,07L,07R,24L,24R,25L,25R"),
    ("KORD", "CHICAGO OHARE", 41.9742, -87.9073, 680, "09L,09R,10L,10C,10R,27L,27R,28L,28C,28R"),
    ("KATL", "ATLANTA HARTSFIELD", 33.6407, -84.4277, 1026, "08L,08R,09L,09R,10,26L,26R,27L,27R,28"),
    ("KSFO", "SAN FRANCISCO INTL", 37.6213, -122.3790, 13, "01L,01R,10L,10R,19L,19R,28L,28R"),
    ("KMIA", "MIAMI INTL", 25.7959, -80.2870, 9, "08L,08R,09,12,26L,26R,27,30"),
    ("KBOS", "BOSTON LOGAN", 42.3656, -71.0096, 19, "04L,04R,09,15R,22L,22R,27,33L"),
    ("CYYZ", "TORONTO PEARSON", 43.6777, -79.6248, 569, "05,06L,06R,15L,15R,23,24L,24R,33L,33R"),
    ("EGLL", "LONDON HEATHROW", 51.4700, -0.4543, 83, "09L,09R,27L,27R"),
    ("EGKK", "LONDON GATWICK", 51.1537, -0.1821, 203, "08R,26L"),
    ("LFPG", "PARIS CHARLES DE GAULLE", 49.0097, 2.5479, 392, "08L,08R,09L,09R,26L,26R,27L,27R"),
    ("EDDF", "FRANKFURT MAIN", 50.0379, 8.5622, 364, "07C,07L,07R,18,25C,25L,25R"),
    ("EDDM", "MUNICH", 48.3538, 11.7861, 1487, "08L,08R,26L,26R"),
    ("EHAM", "AMSTERDAM SCHIPHOL", 52.3105, 4.7683, -11, "04,06,09,18C,18L,18R,22,24,27,36C,36L,36R"),
    ("LEMD", "MADRID BARAJAS", 40.4983, -3.5676, 2000, "14L,14R,18L,18R,32L,32R,36L,36R"),
    ("LEBL", "BARCELONA EL PRAT", 41.2974, 2.0833, 14, "06L,06R,02,24L,24R,20"),
    ("LIRF", "ROME FIUMICINO", 41.8003, 12.2389, 15, "07,16L,16R,25,34L,34R"),
    ("LSZH", "ZURICH", 47.4582, 8.5555, 1417, "10,14,16,28,32,34"),
    ("OMDB", "DUBAI INTL", 25.2532, 55.3657, 62, "12L,12R,30L,30R"),
    ("VHHH", "HONG KONG INTL", 22.3080, 113.9185, 28, "07L,07C,07R,25L,25C,25R"),
    ("RJTT", "TOKYO HANEDA", 35.5494, 139.7798, 21, "04,05,16L,16R,22,23,34L,34R"),
    ("WSSS", "SINGAPORE CHANGI", 1.3644, 103.9915, 22, "02L,02C,02R,20L,20C,20R"),
    ("YSSY", "SYDNEY KINGSFORD SMITH", -33.9399, 151.1753, 21, "07,16L,16R,25,34L,34R"),
    ("SBGR", "SAO PAULO GUARULHOS", -23.4356, -46.4731, 2461, "09L,09R,27L,27R"),
]

SEED_WAYPOINTS: list[tuple[str, str, float, float, str]] = [
    ("BETTE", "FIX", 40.5833, -72.9500, ""),
    ("ACK", "VOR", 41.2819, -70.0267, "116.20"),
    ("TUSKY", "FIX", 43.5000, -67.0000, ""),
    ("YQX", "VOR", 48.9369, -54.5681, "112.70"),
    ("DOTTY", "FIX", 52.0000, -50.0000, ""),
    ("MALOT", "FIX", 53.0000, -15.0000, ""),
    ("DOGAL", "FIX", 54.0000, -15.0000, ""),
    ("SUNOT", "FIX", 57.0000, -15.0000, ""),
    ("GISTI", "FIX", 52.2000, -10.5000, ""),
    ("STU", "VOR", 51.9947, -5.0403, "113.10"),
    ("CPT", "VOR", 51.4917, -1.2197, "114.35"),
    ("OCK", "VOR", 51.3050, -0.4472, "115.30"),
    ("LAM", "VOR", 51.6461, 0.1517, "115.60"),
    ("BNN", "VOR", 51.7261, -0.5497, "113.75"),
    ("DVR", "VOR", 51.1625, 1.3592, "114.95"),
    ("KONAN", "FIX", 51.1308, 2.0000, ""),
    ("KOK", "VOR", 51.0947, 2.6517, "114.50"),
    ("NIK", "VOR", 51.1650, 4.1839, "117.40"),
    ("SPY", "VOR", 52.5403, 4.8539, "113.30"),
    ("PAM", "VOR", 52.3347, 5.0922, "117.80"),
    ("SONEB", "FIX", 50.8000, 7.2000, ""),
    ("FFM", "VOR", 50.0536, 8.6372, "114.20"),
    ("RID", "NDB", 49.7817, 8.5478, "382.0"),
    ("DIK", "VOR", 49.8614, 6.1297, "114.40"),
    ("REM", "VOR", 49.3117, 4.0453, "112.30"),
    ("MOPAR", "FIX", 48.9000, 3.2000, ""),
    ("PGS", "VOR", 48.9997, 2.6236, "117.05"),
    ("BUBLI", "FIX", 48.2000, 2.5000, ""),
    ("LUL", "VOR", 47.6883, 6.2956, "117.10"),
    ("KLO", "VOR", 47.4583, 8.5456, "114.85"),
    ("TRA", "VOR", 47.6894, 8.4369, "114.30"),
    ("CHI", "VOR", 45.0708, 12.2814, "114.10"),
    ("OST", "VOR", 41.8039, 12.2375, "114.90"),
    ("RBO", "VOR", 40.4689, -3.5575, "114.95"),
    ("BCN", "VOR", 41.3072, 2.1078, "114.30"),
    ("LAX", "VOR", 33.9331, -118.4320, "113.60"),
    ("SFO", "VOR", 37.6195, -122.3739, "115.80"),
    ("ORD", "VOR", 41.9877, -87.9049, "113.90"),
    ("ATL", "VOR", 33.6291, -84.4351, "116.90"),
    ("JFK", "VOR", 40.6329, -73.7714, "115.90"),
]


class NavDatabase:
    """SQLite-backed navigation and flight plan database."""

    def __init__(self, db_path: str | Path = "mcdu_nav.db") -> None:
        self.db_path = Path(db_path)
        self.conn = sqlite3.connect(self.db_path, timeout=15.0)
        self.conn.row_factory = sqlite3.Row
        self._init_schema()
        self._migrate_waypoints_if_needed()
        self._migrate_filed_plans_if_needed()
        self._seed_if_empty()

    def _migrate_filed_plans_if_needed(self) -> None:
        """Add plan_json column to legacy filed_plans tables if missing."""
        cols = [r["name"] for r in self.conn.execute("PRAGMA table_info(filed_plans)").fetchall()]
        if "plan_json" not in cols:
            self.conn.execute("ALTER TABLE filed_plans ADD COLUMN plan_json TEXT NOT NULL DEFAULT ''")
            self.conn.commit()

    def _migrate_waypoints_if_needed(self) -> None:
        """Upgrade legacy single-ident-PK waypoints table to multi-ident table."""
        cols = [r["name"] for r in self.conn.execute("PRAGMA table_info(waypoints)").fetchall()]
        if "id" in cols:
            return
        cur = self.conn.cursor()
        cur.executescript(
            """
            DROP INDEX IF EXISTS idx_waypoints_ident;
            ALTER TABLE waypoints RENAME TO waypoints_old;
            CREATE TABLE waypoints (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                ident TEXT NOT NULL,
                kind TEXT NOT NULL,
                lat REAL NOT NULL,
                lon REAL NOT NULL,
                freq TEXT NOT NULL DEFAULT '',
                UNIQUE(ident, lat, lon)
            );
            CREATE INDEX idx_waypoints_ident ON waypoints(ident);
            INSERT OR IGNORE INTO waypoints (ident, kind, lat, lon, freq)
            SELECT ident, kind, lat, lon, freq FROM waypoints_old;
            DROP TABLE waypoints_old;
            """
        )
        self.conn.commit()

    def _init_schema(self) -> None:
        existing_tables = {
            r[0]
            for r in self.conn.execute(
                "SELECT name FROM sqlite_master WHERE type = 'table'"
            ).fetchall()
        }
        existing_indexes = {
            r[0]
            for r in self.conn.execute(
                "SELECT name FROM sqlite_master WHERE type = 'index'"
            ).fetchall()
        }
        needed_tables = {"airports", "waypoints", "filed_plans"}
        needed_indexes = {"idx_airports_lat_lon", "idx_waypoints_ident", "idx_waypoints_kind_lat_lon"}
        if needed_tables.issubset(existing_tables) and needed_indexes.issubset(existing_indexes):
            return

        cur = self.conn.cursor()
        cur.executescript(
            """
            CREATE TABLE IF NOT EXISTS airports (
                icao TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                lat REAL NOT NULL,
                lon REAL NOT NULL,
                elevation_ft INTEGER NOT NULL,
                runways TEXT NOT NULL
            );
            CREATE INDEX IF NOT EXISTS idx_airports_lat_lon ON airports(lat, lon);

            CREATE TABLE IF NOT EXISTS waypoints (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                ident TEXT NOT NULL,
                kind TEXT NOT NULL,
                lat REAL NOT NULL,
                lon REAL NOT NULL,
                freq TEXT NOT NULL DEFAULT '',
                UNIQUE(ident, lat, lon)
            );
            CREATE INDEX IF NOT EXISTS idx_waypoints_ident ON waypoints(ident);
            CREATE INDEX IF NOT EXISTS idx_waypoints_kind_lat_lon ON waypoints(kind, lat, lon);

            CREATE TABLE IF NOT EXISTS filed_plans (
                plan_id INTEGER PRIMARY KEY AUTOINCREMENT,
                callsign TEXT NOT NULL,
                origin TEXT NOT NULL,
                destination TEXT NOT NULL,
                cruise_fl INTEGER NOT NULL,
                route_str TEXT NOT NULL,
                plan_json TEXT NOT NULL DEFAULT '',
                created_at TEXT NOT NULL DEFAULT (datetime('now'))
            );
            """
        )
        self.conn.commit()

    def _seed_if_empty(self) -> None:
        cur = self.conn.cursor()
        changed = False
        apt_count = cur.execute("SELECT COUNT(*) FROM airports").fetchone()[0]
        if apt_count == 0:
            cur.executemany(
                "INSERT INTO airports (icao, name, lat, lon, elevation_ft, runways) VALUES (?, ?, ?, ?, ?, ?)",
                SEED_AIRPORTS,
            )
            changed = True
        wpt_count = cur.execute("SELECT COUNT(*) FROM waypoints").fetchone()[0]
        if wpt_count == 0:
            cur.executemany(
                "INSERT INTO waypoints (ident, kind, lat, lon, freq) VALUES (?, ?, ?, ?, ?)",
                SEED_WAYPOINTS,
            )
            changed = True
        if changed:
            self.conn.commit()

    def close(self) -> None:
        self.conn.close()

    def get_airport(self, icao: str) -> Optional[Airport]:
        code = icao.strip().upper()
        row = self.conn.execute("SELECT * FROM airports WHERE icao = ?", (code,)).fetchone()
        if not row:
            return None
        rwys = tuple(r for r in row["runways"].split(",") if r)
        return Airport(
            icao=row["icao"],
            name=row["name"],
            lat=row["lat"],
            lon=row["lon"],
            elevation_ft=row["elevation_ft"],
            runways=rwys,
        )

    def get_waypoint(
        self, ident: str, ref_lat: Optional[float] = None, ref_lon: Optional[float] = None
    ) -> Optional[Waypoint]:
        code = ident.strip().upper()
        rows = self.conn.execute("SELECT * FROM waypoints WHERE ident = ?", (code,)).fetchall()
        candidates = [
            Waypoint(
                ident=row["ident"],
                kind=row["kind"],
                lat=row["lat"],
                lon=row["lon"],
                freq=row["freq"],
            )
            for row in rows
        ]
        apt = self.get_airport(code)
        if apt:
            candidates.append(Waypoint(ident=apt.icao, kind="APT", lat=apt.lat, lon=apt.lon))
        if not candidates:
            return None
        if len(candidates) == 1 or ref_lat is None or ref_lon is None:
            return candidates[0]
        return min(candidates, key=lambda w: great_circle_nm(ref_lat, ref_lon, w.lat, w.lon))

    def add_airport(
        self, icao: str, name: str, lat: float, lon: float, elevation_ft: int = 0, runways: str = "09,27"
    ) -> Airport:
        code = icao.strip().upper()
        self.conn.execute(
            """
            INSERT OR REPLACE INTO airports (icao, name, lat, lon, elevation_ft, runways)
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            (code, name.strip().upper(), lat, lon, elevation_ft, runways),
        )
        self.conn.commit()
        return self.get_airport(code)  # type: ignore[return-value]

    def add_waypoint(self, ident: str, kind: str, lat: float, lon: float, freq: str = "") -> Waypoint:
        code = ident.strip().upper()
        self.conn.execute(
            """
            INSERT OR IGNORE INTO waypoints (ident, kind, lat, lon, freq)
            VALUES (?, ?, ?, ?, ?)
            """,
            (code, kind.strip().upper(), lat, lon, freq.strip()),
        )
        self.conn.commit()
        return self.get_waypoint(code, ref_lat=lat, ref_lon=lon)  # type: ignore[return-value]

    def file_flight_plan(
        self,
        callsign: str,
        origin: str,
        destination: str,
        cruise_fl: int,
        waypoints: list[str],
        plan_json: str = "",
    ) -> int:
        route_str = " ".join(w.strip().upper() for w in waypoints if w.strip())
        cur = self.conn.execute(
            """
            INSERT INTO filed_plans (callsign, origin, destination, cruise_fl, route_str, plan_json)
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            (callsign.strip().upper(), origin.strip().upper(), destination.strip().upper(), cruise_fl, route_str, plan_json),
        )
        self.conn.commit()
        return int(cur.lastrowid)

    def list_filed_plans(self, limit: int = 20) -> list[FiledFlightPlan]:
        rows = self.conn.execute(
            "SELECT * FROM filed_plans ORDER BY plan_id DESC LIMIT ?", (limit,)
        ).fetchall()
        return [
            FiledFlightPlan(
                plan_id=r["plan_id"],
                callsign=r["callsign"],
                origin=r["origin"],
                destination=r["destination"],
                cruise_fl=r["cruise_fl"],
                route_str=r["route_str"],
                created_at=r["created_at"],
                plan_json=r["plan_json"] if "plan_json" in r.keys() else "",
            )
            for r in rows
        ]

    def get_filed_plan(self, plan_id: int) -> Optional[FiledFlightPlan]:
        r = self.conn.execute("SELECT * FROM filed_plans WHERE plan_id = ?", (plan_id,)).fetchone()
        if not r:
            return None
        return FiledFlightPlan(
            plan_id=r["plan_id"],
            callsign=r["callsign"],
            origin=r["origin"],
            destination=r["destination"],
            cruise_fl=r["cruise_fl"],
            route_str=r["route_str"],
            created_at=r["created_at"],
            plan_json=r["plan_json"] if "plan_json" in r.keys() else "",
        )

    def delete_filed_plan(self, plan_id: int) -> None:
        self.conn.execute("DELETE FROM filed_plans WHERE plan_id = ?", (plan_id,))
        self.conn.commit()

    def counts(self) -> tuple[int, int, int]:
        apts = self.conn.execute("SELECT COUNT(*) FROM airports").fetchone()[0]
        wpts = self.conn.execute("SELECT COUNT(*) FROM waypoints").fetchone()[0]
        plans = self.conn.execute("SELECT COUNT(*) FROM filed_plans").fetchone()[0]
        return int(apts), int(wpts), int(plans)

    @staticmethod
    def _bbox_clause(lat: float, lon: float, radius_nm: float) -> tuple[str, list[float]]:
        d_lat = radius_nm / 60.0
        cos_lat = max(0.15, math.cos(math.radians(lat)))
        d_lon = min(180.0, (radius_nm / 60.0) / cos_lat)
        min_lat = max(-90.0, lat - d_lat)
        max_lat = min(90.0, lat + d_lat)
        if d_lon >= 180.0:
            return "lat BETWEEN ? AND ?", [min_lat, max_lat]
        min_lon = lon - d_lon
        max_lon = lon + d_lon
        if min_lon < -180.0:
            return "(lat BETWEEN ? AND ?) AND (lon >= ? OR lon <= ?)", [min_lat, max_lat, min_lon + 360.0, max_lon]
        if max_lon > 180.0:
            return "(lat BETWEEN ? AND ?) AND (lon >= ? OR lon <= ?)", [min_lat, max_lat, min_lon, max_lon - 360.0]
        return "(lat BETWEEN ? AND ?) AND (lon BETWEEN ? AND ?)", [min_lat, max_lat, min_lon, max_lon]

    def find_airports_nearby(
        self,
        lat: float,
        lon: float,
        radius_nm: float,
        limit: int = 30,
        major_only: bool = False,
        sort_by_distance: bool = False,
    ) -> list[Airport]:
        """Return nearby airports within radius_nm, prioritizing larger/closer airports."""
        where, params = self._bbox_clause(lat, lon, radius_nm)
        extra = " AND LENGTH(icao) = 4 AND runways != ''"
        if major_only:
            extra += " AND (LENGTH(runways) - LENGTH(REPLACE(runways, ',', ''))) >= 3"
        rows = self.conn.execute(f"SELECT * FROM airports WHERE {where}{extra}", params).fetchall()
        # Fallback if database only has seed/small airports matching major_only
        if major_only and not rows:
            rows = self.conn.execute(
                f"SELECT * FROM airports WHERE {where} AND LENGTH(icao) = 4 AND runways != ''", params
            ).fetchall()

        scored: list[tuple[int, float, Airport]] = []
        for r in rows:
            d = great_circle_nm(lat, lon, r["lat"], r["lon"])
            if d > radius_nm:
                continue
            rwys = tuple(x for x in r["runways"].split(",") if x)
            apt = Airport(
                icao=r["icao"],
                name=r["name"],
                lat=r["lat"],
                lon=r["lon"],
                elevation_ft=r["elevation_ft"],
                runways=rwys,
            )
            scored.append((-len(rwys), d, apt))
        if sort_by_distance:
            scored.sort(key=lambda item: (item[1], item[0]))
        else:
            scored.sort(key=lambda item: (item[0], item[1]))
        return [item[2] for item in scored[:limit]]

    def find_vors_nearby(
        self, lat: float, lon: float, radius_nm: float, limit: int = 35
    ) -> list[Waypoint]:
        """Return nearby VOR / VOR-DME / VORTAC navaids within radius_nm."""
        where, params = self._bbox_clause(lat, lon, radius_nm)
        rows = self.conn.execute(
            f"SELECT * FROM waypoints WHERE kind IN ('VOR', 'VOR-DME', 'VORTAC') AND {where}",
            params,
        ).fetchall()
        scored: list[tuple[float, Waypoint]] = []
        for r in rows:
            d = great_circle_nm(lat, lon, r["lat"], r["lon"])
            if d > radius_nm:
                continue
            scored.append(
                (
                    d,
                    Waypoint(
                        ident=r["ident"],
                        kind=r["kind"],
                        lat=r["lat"],
                        lon=r["lon"],
                        freq=r["freq"],
                    ),
                )
            )
        scored.sort(key=lambda item: item[0])
        # Deduplicate co-located entries sharing the same ident (e.g. seed + OurAirports)
        result: list[Waypoint] = []
        for _, wpt in scored:
            if any(
                existing.ident == wpt.ident and great_circle_nm(existing.lat, existing.lon, wpt.lat, wpt.lon) < 5.0
                for existing in result
            ):
                continue
            result.append(wpt)
            if len(result) >= limit:
                break
        return result


def great_circle_nm(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Return great-circle distance in nautical miles."""
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return EARTH_RADIUS_NM * 2 * math.atan2(math.sqrt(a), math.sqrt(1 - a))


def initial_bearing_deg(lat1: float, lon1: float, lat2: float, lon2: float) -> int:
    """Return initial true bearing in degrees (001-360)."""
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dl = math.radians(lon2 - lon1)
    y = math.sin(dl) * math.cos(p2)
    x = math.cos(p1) * math.sin(p2) - math.sin(p1) * math.cos(p2) * math.cos(dl)
    brg = (math.degrees(math.atan2(y, x)) + 360) % 360
    deg = round(brg) % 360
    return 360 if deg == 0 else deg
