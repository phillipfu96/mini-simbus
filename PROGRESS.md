# Mini-Simbus v2 — Progress Tracker (`PROGRESS.md`)

Tracking panel-by-panel evolution of `mini-simbus` from v1 (`tkinter` MCDU + ND) to v2 (full 2D Airbus A320 cockpit simulator on `pywebview` SVG + Canvas 2D, backed by `sim/` + `fms.py`).

## Milestones

- [x] **Milestone 1 — `sim/` Engine, `AircraftBus` & `fms.py` Coupling**
  - `sim/bus.py`, `sim/presets.py`, `sim/tick.py`, and all 9 `sim/systems/*.py` (`elec`, `apu`, `fuel`, `bleed`, `engines`, `hyd`, `adirs`, `ecam`, `flight`).
  - Deterministic 10Hz (`dt = 0.1s`) loop coupling `flight.py` with `fms.py` active route/constraints and `navdb.py`.
  - Headless verification via `test_mcdu.py`, `tests/test_cold_start.py`, and `tests/test_failures.py` + CI update in `.github/workflows/build.yml`.
- [x] **Milestone 2 — `pywebview` Shell, `TopBar` & Base Vector Controls**
  - `bridge/server.py`, `app.py`, `requirements.txt`, and `ui/` vector components (`KorryButton`, `RotarySelector`, `FireHandle`, `ToggleSwitch`, `TopBar`, `FitBox`).
- [x] **Milestone 3 — Pedestal & MCDU (Exact A320 Layout)**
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
  - Implemented pure-Python `AircraftBus` (`sim/bus.py`), presets (`sim/presets.py`), 10Hz `SimLoop` (`sim/tick.py`), and all 9 aircraft systems in `sim/systems/` coupled to `fms.py` + `navdb.py`.

### Milestone 2 — `pywebview` Shell, `TopBar` & Base Vector Controls
- **Status:** Completed (`e034644`)
- **Summary:**
  - Implemented `bridge/server.py`, `app.py`, `requirements.txt`, `TopBar.js`, `FitBox.js`, and fixed-coordinate SVG primitives (`KorryButton`, `RotarySelector`, `FireHandle`, `ToggleSwitch`).

### Milestone 3 — Pedestal & MCDU (Exact A320 Layout)
- **Status:** Completed
- **Summary:**
  - Implemented `ui/pedestal/McduUnit.js` with full 14-line ARINC 429 screen renderer, L1–L6 / R1–R6 LSKs, function/page keys, circular numeric keypad + alpha keypad, physical keyboard input support, `INIT REQUEST*` SimBrief modal hook, and strict `du_powered` blanking/lockout.
  - Implemented `ui/pedestal/PedestalPanel.js` (`viewBox="0 0 1120 1500"`) reproducing the stepped A320 pedestal silhouette and subpanels from `docs/references/pedestal.jpg`: dual MCDUs, `SWITCHING`, `ECP` (synoptic page buttons + `CLR`/`STS`/`RCL`/`ALL`/`T.O CONFIG`/`EMER CANC`), `RMP 1/2` (`ACTIVE <-> STBY` swap), `ACP 1/2`, `FLOOD/INTEG LT`, `WX RADAR`, `ATC` squawk, `THRUST LEVERS` (`REV`/`IDLE`/`CL`/`FLX`/`TOGA` + Pitch Trim wheels + red `A/THR` disconnect), `ENG MASTER 1/2` + `ENG MODE` + `FAULT/FIRE` blocks, `SPEED BRAKE` (`GND SPLRS ARMED` + `RET`/`1/2`/`FULL`), `RUD TRIM` (`RESET` + `NOSE L/R`), `FLAPS` (`0..FULL`), `PARKING BRK`, and cockpit printer bay.
  - Verified with `tests/test_pedestal.py` (26/26 total tests passing, 0 CSS flex/grid) and side-by-side live screenshot comparison against `docs/references/pedestal.jpg`.
