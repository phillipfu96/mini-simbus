# Mini-Simbus v2 — Progress Tracker (`PROGRESS.md`)

Tracking panel-by-panel evolution of `mini-simbus` from v1 (`tkinter` MCDU + ND) to v2 (full 2D Airbus A320 cockpit simulator on `pywebview` SVG + Canvas 2D, backed by `sim/` + `fms.py`).

## Milestones

- [x] **Milestone 1 — `sim/` Engine, `AircraftBus` & `fms.py` Coupling**
  - `sim/bus.py`, `sim/presets.py`, `sim/tick.py`, and all 9 `sim/systems/*.py` (`elec`, `apu`, `fuel`, `bleed`, `engines`, `hyd`, `adirs`, `ecam`, `flight`).
  - Deterministic 10Hz (`dt = 0.1s`) loop coupling `flight.py` with `fms.py` active route/constraints and `navdb.py`.
  - Headless verification via `test_mcdu.py`, `tests/test_cold_start.py`, and `tests/test_failures.py` + CI update in `.github/workflows/build.yml`.
- [ ] **Milestone 2 — `pywebview` Shell, `TopBar` & Base Vector Controls**
  - `bridge/server.py`, `app.py`, `requirements.txt`, and `ui/` vector components (`KorryButton`, `RotarySelector`, `FireHandle`, `ToggleSwitch`, `TopBar`, `FitBox`).
- [ ] **Milestone 3 — Pedestal & MCDU (Exact A320 Layout)**
  - Fixed-coordinate `(x, y)` Pedestal matching `docs/references/pedestal.jpg` (`MCDU` wired to `fms.py`, `SWITCHING`, `ECP`, `RMP`, `ACP`, `THRUST LEVERS`, `ENG MASTER 1/2`, `ENG MODE`, `SPEEDBRAKE`, `RUD TRIM`, `FLAPS`, `PARK BRK`, `ATC`).
- [ ] **Milestone 4 — Main Panel: Glareshield (`FCU` + `EFIS`) & Captain/Center Instrument Deck**
  - Fixed-coordinate Glareshield (`EFIS`, `FCU`, `MASTER WARN/CAUT`, `CHRONO`) and Captain + Center Main Instrument Deck matching `docs/references/` (`PFD`, `ND` 60 FPS Canvas wired to `fms.py` + `navdb.py`, `ISIS`/`DDRMI`, `E/WD`, `SD` 7 synoptics, `LDG GEAR`, `AUTOBRAKE`).
- [ ] **Milestone 5 — Overhead Panel (Exact 3-Column A320 Layout)**
  - Fixed-coordinate 3-column Overhead matching `docs/references/overhead.jpg` (`ADIRS`, `FLT CTL`, `EMER ELEC`, `GPWS`, `RCDR`, `OXYGEN`, `ENG/APU FIRE`, `HYD`, `FUEL`, `ELEC`, `AIR COND`, `ANTI ICE`, `PROBE/WINDOW HEAT`, `EXT LT`, `APU`, `CABIN PRESS`, `INT LT`, `SIGNS`, `CARGO`, `VENTILATION`, `ENG MAN START`).
- [ ] **Milestone 6 — `SPLIT VIEW`, Packaging & Final E2E**
  - Full `100vw x 100vh` `SPLIT VIEW`, Cold & Dark -> SimBrief -> Takeoff -> Cruise -> Failure E2E verification, and `build_exe.bat` + `.github/workflows/build.yml` standalone `.exe` packaging.

---

## Milestone Log

### Milestone 1 — `sim/` Engine, `AircraftBus` & `fms.py` Coupling
- **Status:** Completed
- **Summary:**
  - Implemented pure-Python `AircraftBus` (`sim/bus.py`) with JSON serialization and command dispatcher (`dispatch`), zero UI imports, and power-gated MCDU routing (`du_powered`).
  - Implemented all 9 aircraft systems in `sim/systems/`: `elec.py`, `apu.py`, `fuel.py`, `bleed.py`, `engines.py` (CFM56-5B start/detents/fire cutoff), `hyd.py` (Green/Blue/Yellow + PTU), `adirs.py`, `ecam.py` (Level 3 Red / Level 2 Amber alerts, dynamic checklists, SD auto-page, memos), and `flight.py` (2D kinematics coupled to `fms.py` active legs, constraints, sequencing, and discontinuity `HDG` reversion).
  - Added cockpit presets (`Cold & Dark`, `APU Running`, `Ready for Taxi`) in `sim/presets.py` and deterministic 10Hz loop (`SimLoop`) in `sim/tick.py`.
  - Verified 100% green test suite: `test_mcdu.py` (13 tests) + `tests/` (`test_cold_start.py` & `test_failures.py`, 9 tests), and updated `.github/workflows/build.yml`.
