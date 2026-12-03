# Mini-Simbus v2 — Progress Tracker (`PROGRESS.md`)

Tracking panel-by-panel evolution of `mini-simbus` from v1 (`tkinter` MCDU + ND) to v2 (full 2D Airbus A320 cockpit simulator on `pywebview` SVG + Canvas 2D, backed by `sim/` + `fms.py`).

## Milestones

- [x] **Milestone 1 — `sim/` Engine, `AircraftBus` & `fms.py` Coupling**
  - `sim/bus.py`, `sim/presets.py`, `sim/tick.py`, and all 9 `sim/systems/*.py` (`elec`, `apu`, `fuel`, `bleed`, `engines`, `hyd`, `adirs`, `ecam`, `flight`).
  - Deterministic 10Hz (`dt = 0.1s`) loop coupling `flight.py` with `fms.py` active route/constraints and `navdb.py`.
  - Headless verification via `test_mcdu.py`, `tests/test_cold_start.py`, and `tests/test_failures.py` + CI update in `.github/workflows/build.yml`.
- [x] **Milestone 2 — `pywebview` Shell, `TopBar` & Base Vector Controls**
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
- **Status:** Completed (`0465bc8`)
- **Summary:**
  - Implemented pure-Python `AircraftBus` (`sim/bus.py`) with JSON serialization and command dispatcher (`dispatch`), zero UI imports, and power-gated MCDU routing (`du_powered`).
  - Implemented all 9 aircraft systems in `sim/systems/`: `elec.py`, `apu.py`, `fuel.py`, `bleed.py`, `engines.py`, `hyd.py`, `adirs.py`, `ecam.py`, and `flight.py` coupled to `fms.py` + `navdb.py`.
  - Added presets (`Cold & Dark`, `APU Running`, `Ready for Taxi`) and 10Hz `SimLoop` (`sim/tick.py`).
  - Verified 100% green test suite (`test_mcdu.py` + `tests/`).

### Milestone 2 — `pywebview` Shell, `TopBar` & Base Vector Controls
- **Status:** Completed
- **Summary:**
  - Implemented `bridge/server.py` (`CockpitServer` + `CockpitBridgeApi`) providing thread-safe 10Hz SSE state push (`/api/stream`), REST/JS-API command dispatch, `NavSnapshot` & MCDU serialization, and nearby airport/VOR queries.
  - Added `app.py` (`pywebview` 100vw x 100vh cockpit launcher + `--serve` headless verification mode) and `requirements.txt` (`pywebview>=5.0`), and updated `.github/workflows/build.yml`.
  - Built fixed-coordinate SVG hardware primitives in `ui/components/`: `FitBox.js`, `TopBar.js` (36px `#11151a` with Views, Presets, Failure LEDs, 10Hz badge, Pause/Reset, SimBrief modal), `KorryButton.js` (dual ARINC 429 legends, vertical `AUTO` text, FCU triple bars, hinged safety flip guard), `RotarySelector.js`, `FireHandle.js`, `ToggleSwitch.js`, and `svg.js` (zero CSS flex/grid).
  - Verified with `tests/test_bridge.py` (24/24 total tests passing) and live screenshot inspection at `1600x960` confirming exact Airbus palette, `du_powered` blanking rule, zero scrollbars, and zero visual overlaps.
