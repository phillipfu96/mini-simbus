"""pywebview JS-Python API + local static/REST/SSE server streaming AircraftBus at 10Hz."""

from __future__ import annotations

import json
import mimetypes
import queue
import sqlite3
import threading
import time
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any, Optional
from urllib.parse import parse_qs, urlparse

from fms import FmsState, FplnLeg, McduLine
from navdb import NavDatabase
from sim import AircraftBus, DEFAULT_DT, SimLoop, apply_cold_and_dark

mimetypes.add_type("application/javascript", ".js")
mimetypes.add_type("application/javascript", ".mjs")
mimetypes.add_type("text/css", ".css")
mimetypes.add_type("image/svg+xml", ".svg")


def _serialize_mcdu_line(line: McduLine) -> dict[str, Any]:
    return {
        "left": line.left,
        "right": line.right,
        "center": line.center,
        "left_color": line.left_color,
        "right_color": line.right_color,
        "center_color": line.center_color,
        "small": line.small,
    }


def _serialize_leg(leg: FplnLeg) -> dict[str, Any]:
    w = leg.waypoint
    return {
        "ident": leg.ident,
        "raw_ident": w.ident if w is not None else "",
        "kind": w.kind if w is not None else "",
        "lat": w.lat if w is not None else None,
        "lon": w.lon if w is not None else None,
        "freq": w.freq if w is not None else "",
        "alt_ft": leg.alt_ft,
        "spd_kt": leg.spd_kt,
        "via": leg.via,
        "is_discontinuity": leg.is_discontinuity,
        "is_runway": leg.is_runway,
        "overfly": leg.overfly,
    }


class CockpitBridgeApi:
    """Object exposed directly to `window.pywebview.api` inside pywebview."""

    def __init__(self, server: "CockpitServer") -> None:
        self._server = server

    def get_state(self) -> dict[str, Any]:
        return self._server.get_snapshot()

    def dispatch(self, cmd: str, payload: Optional[dict[str, Any]] = None) -> dict[str, Any]:
        ok = self._server.dispatch(cmd, payload)
        return {"ok": ok, "state": self._server.get_snapshot()}

    def get_nearby(self, lat: float, lon: float, radius_nm: float = 80.0) -> dict[str, Any]:
        return self._server.query_nearby(float(lat), float(lon), float(radius_nm))


class CockpitServer:
    """Thread-safe 10Hz simulation runner, SQLite FMS wrapper, and local loopback HTTP/SSE server."""

    def __init__(
        self,
        db_path: str | Path,
        ui_dir: str | Path,
        host: str = "127.0.0.1",
        port: int = 0,
        preset: str = "cold_and_dark",
    ) -> None:
        self.db_path = Path(db_path)
        self.ui_dir = Path(ui_dir).resolve()
        self.host = host
        self._requested_port = port

        self._lock = threading.RLock()
        self._db = NavDatabase(self.db_path)
        # Re-open connection with check_same_thread=False; all access is serialized by self._lock
        self._db.conn.close()
        self._db.conn = sqlite3.connect(self.db_path, timeout=15.0, check_same_thread=False)
        self._db.conn.row_factory = sqlite3.Row
        self.fms = FmsState(self._db)
        self.bus = AircraftBus()
        apply_cold_and_dark(self.bus, self.fms)
        self.sim = SimLoop(self.bus, self.fms)
        if preset and preset != "cold_and_dark":
            self.sim.apply_preset(preset)

        self._subscribers: list[queue.Queue[str]] = []
        self._sub_lock = threading.Lock()
        self._running = False
        self._tick_thread: Optional[threading.Thread] = None
        self._httpd: Optional[ThreadingHTTPServer] = None
        self._http_thread: Optional[threading.Thread] = None

        self._latest_snapshot: dict[str, Any] = self._build_snapshot_locked()
        self._latest_json: str = json.dumps(self._latest_snapshot)
        self.js_api = CockpitBridgeApi(self)

    @property
    def port(self) -> int:
        if self._httpd is None:
            return self._requested_port
        return int(self._httpd.server_address[1])

    @property
    def url(self) -> str:
        return f"http://{self.host}:{self.port}/"

    # ------------------------------------------------------------------
    # State Snapshot & Command Execution
    # ------------------------------------------------------------------
    def _build_snapshot_locked(self) -> dict[str, Any]:
        title, rows, scratch = self.fms.render()
        snap = self.fms.get_nav_snapshot()
        return {
            "bus": self.bus.to_dict(),
            "mcdu": {
                "page": self.fms.page,
                "is_tmpy": self.fms.is_tmpy,
                "title": _serialize_mcdu_line(title),
                "rows": [
                    [_serialize_mcdu_line(lbl), _serialize_mcdu_line(val)]
                    for lbl, val in rows
                ],
                "scratchpad": _serialize_mcdu_line(scratch),
            },
            "nav": {
                "origin": snap.origin,
                "destination": snap.destination,
                "dep_runway": snap.dep_runway,
                "arr_runway": snap.arr_runway,
                "flt_nbr": snap.flt_nbr,
                "cruise_fl": snap.cruise_fl,
                "active_leg_idx": snap.active_leg_idx,
                "scroll_offset": snap.scroll_offset,
                "total_distance_nm": round(snap.total_distance_nm, 1),
                "vor1": snap.vor1,
                "vor2": snap.vor2,
                "ils": self.fms.ils,
                "adf1": self.fms.adf1,
                "v1": self.fms.v1,
                "vr": self.fms.vr,
                "v2": self.fms.v2,
                "active_legs": [_serialize_leg(leg) for leg in snap.active_legs],
                "tmpy_legs": (
                    [_serialize_leg(leg) for leg in snap.tmpy_legs]
                    if snap.tmpy_legs is not None
                    else None
                ),
            },
        }

    def _refresh_and_broadcast_locked(self) -> None:
        self._latest_snapshot = self._build_snapshot_locked()
        self._latest_json = json.dumps(self._latest_snapshot)
        payload = self._latest_json
        with self._sub_lock:
            dead: list[queue.Queue[str]] = []
            for q in self._subscribers:
                try:
                    # Drop stale frame if slow client fell behind so stream stays real-time
                    if q.full():
                        try:
                            q.get_nowait()
                        except queue.Empty:
                            pass
                    q.put_nowait(payload)
                except Exception:
                    dead.append(q)
            for q in dead:
                self._subscribers.remove(q)

    def get_snapshot(self) -> dict[str, Any]:
        with self._lock:
            return self._latest_snapshot

    def get_snapshot_json(self) -> str:
        with self._lock:
            return self._latest_json

    def step_once(self, dt: float = DEFAULT_DT) -> dict[str, Any]:
        with self._lock:
            self.sim.step(dt)
            self._refresh_and_broadcast_locked()
            return self._latest_snapshot

    def dispatch(self, cmd: str, payload: Optional[dict[str, Any]] = None) -> bool:
        with self._lock:
            ok = self.sim.dispatch(cmd, payload)
            self._refresh_and_broadcast_locked()
            return ok

    def query_nearby(self, lat: float, lon: float, radius_nm: float = 80.0) -> dict[str, Any]:
        rad = max(5.0, min(360.0, radius_nm))
        with self._lock:
            apts = self._db.find_airports_nearby(lat, lon, radius_nm=rad, limit=30)
            vors = self._db.find_vors_nearby(lat, lon, radius_nm=rad, limit=35)
        return {
            "airports": [
                {"icao": a.icao, "name": a.name, "lat": a.lat, "lon": a.lon, "elev_ft": a.elevation_ft}
                for a in apts
            ],
            "vors": [
                {"ident": v.ident, "kind": v.kind, "lat": v.lat, "lon": v.lon, "freq": v.freq}
                for v in vors
            ],
        }

    # ------------------------------------------------------------------
    # Lifecycle (10Hz Tick Thread + HTTP/SSE Server)
    # ------------------------------------------------------------------
    def start(self, run_sim_loop: bool = True) -> str:
        if self._httpd is not None:
            return self.url

        server_ref = self

        class CockpitRequestHandler(BaseHTTPRequestHandler):
            protocol_version = "HTTP/1.1"

            def log_message(self, format: str, *args: Any) -> None:
                return  # Keep console silent at 10Hz

            def _send_json(self, body: str, status: int = HTTPStatus.OK) -> None:
                raw = body.encode("utf-8")
                self.send_response(status)
                self.send_header("Content-Type", "application/json; charset=utf-8")
                self.send_header("Cache-Control", "no-store")
                self.send_header("Content-Length", str(len(raw)))
                self.end_headers()
                self.wfile.write(raw)

            def do_GET(self) -> None:
                parsed = urlparse(self.path)
                route = parsed.path

                if route == "/api/state":
                    self._send_json(server_ref.get_snapshot_json())
                    return

                if route == "/api/nearby":
                    qs = parse_qs(parsed.query)
                    try:
                        lat = float(qs.get("lat", [server_ref.bus.flight.lat])[0])
                        lon = float(qs.get("lon", [server_ref.bus.flight.lon])[0])
                        rad = float(qs.get("radius", ["80"])[0])
                    except ValueError:
                        self._send_json('{"error":"invalid query"}', HTTPStatus.BAD_REQUEST)
                        return
                    self._send_json(json.dumps(server_ref.query_nearby(lat, lon, rad)))
                    return

                if route == "/api/stream":
                    self.send_response(HTTPStatus.OK)
                    self.send_header("Content-Type", "text/event-stream; charset=utf-8")
                    self.send_header("Cache-Control", "no-cache, no-store")
                    self.send_header("Connection", "keep-alive")
                    self.end_headers()

                    q: queue.Queue[str] = queue.Queue(maxsize=3)
                    q.put_nowait(server_ref.get_snapshot_json())
                    with server_ref._sub_lock:
                        server_ref._subscribers.append(q)
                    try:
                        while server_ref._running:
                            try:
                                msg = q.get(timeout=1.0)
                                chunk = f"data: {msg}\n\n".encode("utf-8")
                                self.wfile.write(chunk)
                                self.wfile.flush()
                            except queue.Empty:
                                self.wfile.write(b": keepalive\n\n")
                                self.wfile.flush()
                    except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError, OSError):
                        pass
                    finally:
                        with server_ref._sub_lock:
                            if q in server_ref._subscribers:
                                server_ref._subscribers.remove(q)
                    return

                # Serve static UI files from ui_dir
                rel = route.lstrip("/") or "index.html"
                target = (server_ref.ui_dir / rel).resolve()
                if not str(target).startswith(str(server_ref.ui_dir)) or not target.is_file():
                    self._send_json('{"error":"not found"}', HTTPStatus.NOT_FOUND)
                    return

                data = target.read_bytes()
                ctype, _ = mimetypes.guess_type(str(target))
                self.send_response(HTTPStatus.OK)
                self.send_header("Content-Type", ctype or "application/octet-stream")
                self.send_header("Cache-Control", "no-store")
                self.send_header("Content-Length", str(len(data)))
                self.end_headers()
                self.wfile.write(data)

            def do_POST(self) -> None:
                parsed = urlparse(self.path)
                if parsed.path != "/api/cmd":
                    self._send_json('{"error":"not found"}', HTTPStatus.NOT_FOUND)
                    return

                length = int(self.headers.get("Content-Length", "0"))
                raw = self.rfile.read(length) if length > 0 else b"{}"
                try:
                    body = json.loads(raw.decode("utf-8"))
                    cmd = str(body.get("cmd", ""))
                    payload = body.get("payload")
                except (ValueError, TypeError):
                    self._send_json('{"ok":false,"error":"invalid json"}', HTTPStatus.BAD_REQUEST)
                    return

                ok = server_ref.dispatch(cmd, payload if isinstance(payload, dict) else None)
                resp = f'{{"ok":{ "true" if ok else "false" },"state":{server_ref.get_snapshot_json()}}}'
                self._send_json(resp)

        class QuietThreadingHTTPServer(ThreadingHTTPServer):
            def handle_error(self, request: Any, client_address: Any) -> None:
                import sys
                exc = sys.exc_info()[1]
                if isinstance(exc, (BrokenPipeError, ConnectionResetError, ConnectionAbortedError, OSError)):
                    return
                super().handle_error(request, client_address)

        self._running = True
        self._httpd = QuietThreadingHTTPServer((self.host, self._requested_port), CockpitRequestHandler)
        self._httpd.daemon_threads = True
        self._http_thread = threading.Thread(target=self._httpd.serve_forever, name="CockpitHTTP", daemon=True)
        self._http_thread.start()

        if run_sim_loop:
            self._tick_thread = threading.Thread(target=self._sim_loop_worker, name="CockpitSim10Hz", daemon=True)
            self._tick_thread.start()

        return self.url

    def _sim_loop_worker(self) -> None:
        next_t = time.perf_counter()
        while self._running:
            next_t += DEFAULT_DT
            self.step_once(DEFAULT_DT)
            sleep_s = next_t - time.perf_counter()
            if sleep_s > 0.0:
                time.sleep(sleep_s)
            else:
                next_t = time.perf_counter()

    def stop(self) -> None:
        self._running = False
        if self._httpd is not None:
            try:
                self._httpd.shutdown()
                self._httpd.server_close()
            except OSError:
                pass
            self._httpd = None
        if self._tick_thread is not None and self._tick_thread.is_alive():
            self._tick_thread.join(timeout=1.0)
        self._tick_thread = None
        with self._lock:
            try:
                self._db.close()
            except Exception:
                pass
