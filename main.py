"""Entry point for the minimalistic MCDU simulator."""

from __future__ import annotations

import os
import shutil
import sqlite3
import sys
from pathlib import Path

from mcdu_ui import McduApp


def _sqlite_writable(db_path: Path) -> bool:
    """Return True if SQLite can open and lock `db_path` for read/write (fails on VM shared folders)."""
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


def _resolve_db_path() -> Path:
    """Resolve a writable path for mcdu_nav.db in both source and frozen (.exe) runs."""
    if getattr(sys, "frozen", False):
        exe_dir = Path(sys.executable).resolve().parent
        bundled = Path(getattr(sys, "_MEIPASS", "")) / "mcdu_nav.db"
        # Network / VM shared UNC paths break SQLite locking; go straight to local AppData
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


def main() -> None:
    app = McduApp(db_path=str(_resolve_db_path()))
    app.mainloop()


if __name__ == "__main__":
    main()
