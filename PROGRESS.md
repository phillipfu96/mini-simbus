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
- [x] **Milestone 4 — Main Panel: Glareshield (`FCU` + `EFIS`) & Captain/Center Instrument Deck**
  - Fixed-coordinate Glareshield (`EFIS`, `FCU`, `MASTER WARN/CAUT`, `CHRONO`) and Captain + Center Main Instrument Deck matching `docs/references/` (`PFD`, `ND` 60 FPS Canvas wired to `fms.py` + `navdb.py`, `ISIS`/`DDRMI`, `E/WD`, `SD` 7 synoptics, `LDG GEAR`, `AUTOBRAKE`).
- [x] **Milestone 5 — Overhead Panel (Exact 3-Column A320 Layout)**
  - Fixed-coordinate 3-column Overhead matching `docs/references/overhead.jpg` (`ADIRS`, `FLT CTL`, `EMER ELEC`, `GPWS`, `RCDR`, `OXYGEN`, `ENG/APU FIRE`, `HYD`, `FUEL`, `ELEC`, `AIR COND`, `ANTI ICE`, `PROBE/WINDOW HEAT`, `EXT LT`, `APU`, `CABIN PRESS`, `INT LT`, `SIGNS`, `CARGO`, `VENTILATION`, `ENG MAN START`).
- [x] **Milestone 6 — `SPLIT VIEW`, Packaging & Final Release**
  - Full `100vw x 100vh` `SPLIT VIEW` (`MainPanelView` + `PedestalPanel`), and `build_exe.bat` + `.github/workflows/build.yml` updated to package `MiniSimbus_A320.exe` (`app.py` + `--add-data "ui;ui"`).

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
- **Status:** Completed (`8246979`)
- **Summary:**
  - Implemented `ui/pedestal/McduUnit.js` and `ui/pedestal/PedestalPanel.js` (`viewBox="0 0 1120 1500"`) matching `docs/references/pedestal.jpg` with dual MCDUs wired to `fms.py`, `SWITCHING`, `ECP`, `RMP 1/2`, `ACP 1/2`, Thrust Quadrant + Trim Wheels, `ENG MASTER 1/2`, `SPEED BRAKE`, `RUD TRIM`, `FLAPS`, and `PARKING BRK`.

### Milestone 4 — Main Panel: Glareshield (`FCU` + `EFIS`) & Captain/Center Instrument Deck
- **Status:** Completed (`cfcf70f`)
- **Summary:**
  - Implemented 60 FPS HTML5 Canvas displays (`PfdCanvas.js`, `NdCanvas.js`, `EwdCanvas.js`, `SdCanvas.js`) and `MainPanelView.js` (`1680 x 980`) matching `glareshield-*.jpg`, `efis.jpg`, and Captain + Center sections of `mainpanel.jpg`.

### Milestone 5 — Overhead Panel (Exact 3-Column A320 Layout)
- **Status:** Completed (`62876bd`)
- **Summary:**
  - Implemented `ui/overhead/OverheadView.js` (`viewBox="0 0 1500 1540"`) matching `docs/references/overhead.jpg`, fixed label clearances, and refreshed `assets/` showcase screenshots and `README.md`.

### Milestone 6 — `SPLIT VIEW`, Packaging & Final Release
- **Status:** Completed
- **Summary:**
  - Implemented `ui/components/SplitView.js` (fixed absolute 65%/35% dual-FitBox layout combining `MainPanelView` + `PedestalPanel` with zero CSS flex/grid and MCDU keyboard support) and wired it into `ui/main.js`.
  - Migrated `build_exe.bat` and `.github/workflows/build.yml` to build standalone `MiniSimbus_A320.exe` from `app.py` with `--add-data "mcdu_nav.db;." --add-data "ui;ui" --collect-submodules webview`.
  - Verified 29/29 unit tests (`test_mcdu.py` + `tests/`, including zero flex/grid check across `SplitView.js`).
