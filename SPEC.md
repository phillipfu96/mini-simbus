# Mini-Simbus v2 — Full A320 Cockpit Simulator Specification (`SPEC.md`)

## 1. Context & Continuity from `mini-simbus` v1
This project is the direct continuation of the existing **`mini-simbus` (A320 MCDU + ND Simulator)** repository.
- **Do NOT rewrite or discard the existing FMS core.** The current modules (`fms.py`, `navdb.py`, `import_navdata.py`, `simbrief_parser.py`, and `test_mcdu.py`) are the navigation and flight-management backbone of the aircraft.
- **What changes:** We are evolving `mini-simbus` from a standalone `tkinter` MCDU+ND into a **full 2D Airbus A320 systems & cockpit simulator**, built **panel by panel** around a central Python aircraft simulation bus (`sim/`), while migrating the presentation layer from `tkinter` to **`pywebview` (SVG + HTML5 Canvas 2D)** so every panel has millimeter-accurate Airbus geometry and 60 FPS displays, still packaged as a standalone Windows `.exe` (`build_exe.bat`).
- **Legacy `tkinter` files (`mcdu_ui.py`, `nd_ui.py`, `main.py`):** Keep them working or archived cleanly until the new `pywebview` shell reaches feature parity, then replace the entry point cleanly.

---

## 2. Visual & Aesthetic Contract (Non-Negotiable)
- **Pure 2D cockpit only:** Zero 3D, zero SaaS/dashboard UI (no sidebars, no drop-shadow cards, no rounded modern widgets, no decorative gradients, no welcome modals, no filler prose).
- **Direct-to-cockpit boot:** Launches straight into the A320 cockpit filling `100vw x 100vh` with zero unintended scrollbars.
- **Exact Airbus Geometry (CAD / Blueprint Rule):**
  - **NEVER** lay out switches inside a subpanel using CSS `flex`/`grid` auto-distribution (`space-between`, `space-around`).
  - Every panel (`Overhead`, `Glareshield/FCU`, `Main Instrument Panel`, `Pedestal`) MUST be rendered inside a fixed-coordinate vector space (`SVG viewBox` or absolute pixel blueprint) where every Korry, toggle, rotary, guard, cutout, and white flow line is placed at exact `(x, y)` coordinates matching the real A320 panel silhouettes and asymmetric spacing in `docs/references/`.
- **Authentic Airbus Palette:**
  - Panel primary: `#4d5b68` | Subpanels / inner frames: `#3c4854`
  - Chassis / bezels: `#1e242b` and `#11151a`
  - CRT / LCD displays (`PFD`, `ND`, `E/WD`, `SD`, `MCDU`): `#05070a`
  - ARINC 429 colors: Green `#00ff41`, Cyan `#00e5ff`, Amber `#ffaa00`, Red `#ff2a2a`, Magenta `#ff44ff`, White `#f0f4f8`.
  - Typography: Technical monospace (`JetBrains Mono`, `Consolas`, `monospace`), condensed UPPERCASE labels.

---

## 3. Architecture & Strict Separation

```text
mini-simbus/
├── docs/
│   └── references/           # Real A320 panel references:
│                             # overhead.jpg, pedestal.jpg, efis.jpg,
│                             # glareshield-left.jpg, glareshield-center.jpg,
│                             # glareshield-right.jpg, mainpanel.jpg
├── fms.py                    # EXISTING: Full A320 FMS (INIT, F-PLN, TMPY, LAT/VERT REV, DIR, PROG, PERF, RAD NAV, DATA)
├── navdb.py                  # EXISTING: SQLite worldwide navdata queries
├── import_navdata.py         # EXISTING: Navdata importer
├── simbrief_parser.py        # EXISTING: SimBrief OFP parser
├── sim/                      # NEW: Pure Python aircraft systems (0 UI imports, 100% testable headless)
│   ├── bus.py                # AircraftBus state dataclass + command dispatcher + JSON serialization
│   ├── presets.py            # Cold & Dark, APU Running, Ready for Taxi
│   ├── tick.py               # Deterministic 10Hz loop (dt = 0.1s) syncing sim/ <-> fms.py
│   └── systems/
│       ├── elec.py           # BAT 1/2, EXT PWR, GEN 1/2, APU GEN, BUS TIE, AC/DC ESS, du_powered
│       ├── apu.py            # Intake flap (2s), spool 0->100% (8s), EGT curve, AVAIL
│       ├── fuel.py           # Left/Center/Right tanks, pumps, burn, X-FEED, MODE SEL
│       ├── bleed.py          # ENG 1/2 bleed, APU bleed, X-BLEED (SHUT/AUTO/OPEN), duct PSI, PACK 1/2
│       ├── engines.py        # CFM56-5B N1/N2/EGT/FF, IGN/START sequence, REV/IDLE/CL/FLX/TOGA
│       ├── hyd.py            # Green (ENG 1), Blue (ELEC), Yellow (ENG 2/ELEC), PTU (3000 PSI)
│       ├── adirs.py          # IR 1/2/3 alignment + ATT/HDG validity flags
│       ├── ecam.py           # Green memos, Amber/Red alerts + dynamic action checklists + SD auto-page
│       └── flight.py         # Simplified 2D flight kinematics coupled to FCU + fms.py active route/constraints
├── bridge/
│   └── server.py             # pywebview JS-Python API + state stream (10Hz state push / command handlers)
├── ui/                       # Pure SVG + Canvas 2D cockpit (no system logic, reads AircraftBus only)
│   ├── index.html
│   ├── styles/
│   ├── components/           # KorryButton, RotarySelector, FireHandle, ToggleSwitch, TopBar, FitBox
│   ├── overhead/             # Exact coordinate-mapped A320 Overhead SVG/panels
│   ├── mainpanel/            # Glareshield (EFIS + FCU), Captain PFD/ND (60fps Canvas), ISIS/DDRMI, E/WD, SD, LDG GEAR
│   └── pedestal/             # MCDU (wired to fms.py), SWITCHING, ECP, RMP, Thrust Quadrant, Flaps, Speedbrake, Park Brk, Rud Trim
├── tests/
│   ├── test_mcdu.py          # EXISTING FMS tests (must stay 100% green)
│   ├── test_cold_start.py    # Cold & Dark -> APU -> ADIRS -> Engine Start -> Takeoff/AP
│   └── test_failures.py      # ECAM failure injection & checklist resolution
└── app.py                    # pywebview entry point (replaces tkinter main.py when v2 is complete)
```

---

## 4. FMS Continuity Requirements (`fms.py` + `navdb.py` + `simbrief_parser.py`)
All existing `mini-simbus` capabilities MUST remain operational and be wired into the new cockpit:
- **MCDU Pages:** `INIT` (including `INIT REQUEST*` SimBrief import), `F-PLN`, `TMPY F-PLN` (`ERASE` / `INSERT*`), `LAT REV` (`DEPARTURE` / `ARRIVAL` runways, SID/STAR, `NEXT WPT`, `CLOSEST APTS`), `VERT REV`, `DIR`, `PROG`, `PERF`, `RAD NAV`, and `DATA`.
- **ND Integration:** The new 60 FPS Canvas `ND` reads directly from `fms.py` + `navdb.py` to render active/temporary flight plans, SID/STAR paths, `ARPT`/`VOR`/`WPT`/`CSTR` overlays, `ARC`/`NAV`/`PLAN` modes, and `F-PLN` scroll centering.
- **Power Rule:** When `bus.elec.du_powered` is `False` (no AC1/AC2/AC ESS), the MCDU CRT, PFD, ND, E/WD, and SD are completely black (`#05070a`) and unresponsive to keys.

---

## 5. Top Bar (Fixed 36px, `#11151a`)
- **Views:** `[ OVERHEAD ]` `[ MAIN PANEL ]` `[ PEDESTAL & MCDU ]` `[ SPLIT VIEW ]`
- **Presets:** `[ COLD & DARK ]` `[ APU RUNNING ]` `[ READY FOR TAXI ]`
- **Failures (red indicator when active):** `[ ENG 1 FIRE ]` `[ GEN 1 FAULT ]` `[ HYD G LO PR ]` `[ BLEED 1 FAULT ]`
- **Sim Controls:** `SIM 10Hz` badge, `[ PAUSE / RUN ]`, `[ RESET ]`, `[ SIMBRIEF ]` (modal/paste input for OFP import).

---

## 6. Panel-by-Panel Milestone Plan (Strict Order)
Build **one milestone at a time**. Do NOT start Milestone `N+1` until Milestone `N` passes all automated tests and visual layout verification.

1. **Milestone 1 — `sim/` Engine, `AircraftBus` & `fms.py` Coupling**
   - Implement `sim/bus.py`, `sim/presets.py`, `sim/tick.py`, and all 9 `sim/systems/*.py`.
   - Couple `flight.py` with `fms.py` active waypoints, target speeds/altitudes, and `navdb.py` coordinates.
   - Verify with `test_mcdu.py`, `tests/test_cold_start.py`, and `tests/test_failures.py`.
   - Update `.github/workflows/build.yml` test step to run both `test_mcdu.py` and `python -m unittest discover -s tests -v`.
2. **Milestone 2 — `pywebview` Shell, `TopBar` & Base Vector Controls**
   - Set up `bridge/server.py` + `app.py` + `ui/` base components (`KorryButton` with dual legends & flip guard, `RotarySelector`, `FireHandle`, `ToggleSwitch`, `FitBox`).
   - Add `requirements.txt` (including `pywebview`) and update `.github/workflows/build.yml` to install `-r requirements.txt`.
3. **Milestone 3 — Pedestal & MCDU (Exact A320 Layout)**
   - Match `docs/references/pedestal.jpg` exact layout: `MCDU` (wired to full `fms.py`), `SWITCHING` and `ECP` (ECAM Control Panel) positioned between the MCDUs, `RMP`, `ACP`, `THRUST LEVERS` with trim wheels (`REV`/`IDLE`/`CL`/`FLX`/`TOGA`), `ENG MASTER 1/2` + `ENG MODE`, `SPEEDBRAKE`, `RUD TRIM`, `FLAPS`, `PARK BRK`, and `ATC`.
4. **Milestone 4 — Main Panel: Glareshield (`FCU` + `EFIS`) & Captain/Center Instrument Deck**
   - Glareshield matched against `glareshield-left.jpg`, `efis.jpg`, `glareshield-center.jpg`, and `glareshield-right.jpg` (`CHRONO`, `MASTER WARN/CAUT`, `SIDE STICK PRIORITY`, `EFIS`, `FCU`).
   - Main Instrument Deck using **only the Captain side + Center section** of `docs/references/mainpanel.jpg` (omit F/O duplicate screens): 60 FPS Canvas `PFD` & `ND` (connected to `fms.py` + `navdb.py`), `ISIS`/`DDRMI`, `E/WD`, `SD` (7 synoptics), and `LDG GEAR` / `AUTOBRAKE` / `CHRONO` / `BRK PRESS`.
5. **Milestone 5 — Overhead Panel (Exact 3-Column A320 Layout)**
   - Match `docs/references/overhead.jpg` exact beveled silhouettes, cutouts, and white flow lines: Left (`ADIRS` with keypad + 3 IR rotaries, `FLT CTL`, `EVAC`, `EMER ELEC PWR`, `GPWS`, `RCDR`, `OXYGEN`, `CALLS`, `WIPER/RAIN RPLNT`), Center (`ENG/APU FIRE`, `HYD`, `FUEL`, `ELEC`, `AIR COND`, `ANTI ICE`, `PROBE/WINDOW HEAT`, `EXT LT`, `APU`, `CABIN PRESS`, `INT LT`, `SIGNS`), Right (`ACP`, `RMP`, `FLT CTL 2`, `CARGO HEAT/SMOKE`, `VENTILATION`, `ENG MAN START`, `WIPER/RAIN RPLNT`).
6. **Milestone 6 — `SPLIT VIEW`, Packaging & Final E2E**
   - Full `100vw x 100vh` `SPLIT VIEW`, zero overlaps/scrollbars, full Cold & Dark -> SimBrief -> Takeoff -> Cruise -> Failure E2E check, and update `build_exe.bat` + `.github/workflows/build.yml` (`--add-data "ui;ui"` and `app.py` entry point) for standalone `.exe` release.

---

## 7. Milestone Closing Rule (Definition of Done)
Before marking any milestone `[x]` in `PROGRESS.md`:
1. Run the full test suite (`python -m unittest discover -s tests` / `pytest`) — 0 failures.
2. Launch `app.py`, capture a screenshot of the newly built panel, and **visually compare it side-by-side against `docs/references/`** to confirm exact panel silhouettes, proportions, button positions, zero clipping, and zero overlaps.
3. Update `PROGRESS.md` with a concise summary and commit (`git add . && git commit -m "feat(mX): <summary>"`).
