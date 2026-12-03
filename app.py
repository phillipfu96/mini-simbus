"""Mini-Simbus v2 entry point (`pywebview` 2D Airbus A320 Cockpit Simulator).

Supports normal native window launch (`python app.py`) as well as `--serve` mode for
automated browser / screenshot verification (`python app.py --serve --port 8765`).
"""

from __future__ import annotations

import argparse
import os
import shutil
import signal
import sqlite3
import sys
import time
from pathlib import Path

from bridge.server import CockpitServer


def _sqlite_writable(db_path: Path) -> bool:
    try:
        conn = sqlite3.connect(db_path, timeout=3.0)
        try:
            conn.execute("BEGIN IMMEDIATE")
            conn.rollback()
        finally:
            conn.close()
        return True
    except sqlite3.OperationalError:
        return False


def _unpack_to_local_appdata(bundled: Path) -> Path:
    fallback_dir = Path(os.environ.get("LOCALAPPDATA", str(Path.home()))) / "A320_MCDU"
    fallback_dir.mkdir(parents=True, exist_ok=True)
    target = fallback_dir / "mcdu_nav.db"
    if not target.exists() and bundled.is_file():
        shutil.copy2(bundled, target)
    return target


def resolve_db_path() -> Path:
    """Resolve writable mcdu_nav.db path in both source and PyInstaller frozen runs."""
    if getattr(sys, "frozen", False):
        exe_dir = Path(sys.executable).resolve().parent
        bundled = Path(getattr(sys, "_MEIPASS", "")) / "mcdu_nav.db"
        if str(exe_dir).startswith("\\\\"):
            return _unpack_to_local_appdata(bundled)
        target = exe_dir / "mcdu_nav.db"
        created_here = False
        try:
            if not target.exists() and bundled.is_file():
                shutil.copy2(bundled, target)
                created_here = True
            if _sqlite_writable(target):
                return target
        except OSError:
            pass
        if created_here:
            try:
                target.unlink()
            except OSError:
                pass
        return _unpack_to_local_appdata(bundled)
    return Path(__file__).resolve().parent / "mcdu_nav.db"


def resolve_ui_dir() -> Path:
    """Resolve `ui/` static folder in both source and PyInstaller frozen runs."""
    if getattr(sys, "frozen", False):
        meipass = Path(getattr(sys, "_MEIPASS", ""))
        if (meipass / "ui").is_dir():
            return meipass / "ui"
    return Path(__file__).resolve().parent / "ui"


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Mini-Simbus v2 — A320 2D Cockpit Simulator")
    parser.add_argument("--serve", action="store_true", help="Run HTTP/SSE cockpit server without opening pywebview")
    parser.add_argument("--port", type=int, default=0, help="TCP port on 127.0.0.1 (0 = ephemeral)")
    parser.add_argument(
        "--preset",
        default="cold_and_dark",
        choices=("cold_and_dark", "apu_running", "ready_for_taxi"),
        help="Initial aircraft state preset",
    )
    args = parser.parse_args(argv)

    server = CockpitServer(
        db_path=resolve_db_path(),
        ui_dir=resolve_ui_dir(),
        host="127.0.0.1",
        port=args.port,
        preset=args.preset,
    )
    url = server.start(run_sim_loop=True)

    if args.serve:
        print(f"MINI_SIMBUS_URL={url}", flush=True)
        stop_flag = False

        def _handle_sig(_sig: int, _frame: object) -> None:
            nonlocal stop_flag
            stop_flag = True

        signal.signal(signal.SIGINT, _handle_sig)
        signal.signal(signal.SIGTERM, _handle_sig)
        try:
            while not stop_flag:
                time.sleep(0.25)
        finally:
            server.stop()
        return 0

    import webview

    window = webview.create_window(
        title="Mini-Simbus v2 — Airbus A320 Cockpit",
        url=url,
        js_api=server.js_api,
        width=1600,
        height=960,
        min_size=(1100, 680),
        background_color="#11151a",
    )
    try:
        webview.start(debug=False)
    finally:
        server.stop()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
