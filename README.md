# Mini-Simbus v2 — Airbus A320 2D Cockpit & Systems Simulator

A pure-2D Airbus A320 flight deck and aircraft systems simulator built with a headless Python simulation engine (`sim/`), SQLite worldwide navigation database (`navdb.py`), full A320 FMS/MCDU (`fms.py`), and a fixed-coordinate SVG + 60 FPS HTML5 Canvas cockpit rendered in `pywebview` (`app.py`).

## Cockpit Views

### Main Instrument Panel & Glareshield (`EFIS`, `FCU`, `PFD`, `ND`, `E/WD`, `SD`)
Sloped Glareshield with `MASTER WARN` / `MASTER CAUT`, `CHRONO`, Captain `EFIS` (`QNH`/`STD`, `CSTR`/`WPT`/`VOR D`/`NDB`/`ARPT`, `LS`/`VOR`/`NAV`/`ARC`/`PLAN`, `10–320 NM`), and push/pull `FCU` (`SPD`, `HDG`, `ALT`, `V/S`, `AP1/AP2`, `A/THR`, `LOC`, `EXPED`, `APPR`), paired with 60 FPS Canvas `PFD`, `ND` (coupled to `fms.py` + `navdb.py`), `ISIS`, `DDRMI`, `E/WD`, `SD` synoptics, `LDG GEAR`, `AUTOBRAKE`, Digital Clock, and `BRAKES & ACCU PRESS`.

![Airbus A320 Main Panel and Glareshield](assets/mainpanel.png)

### Center Pedestal & Dual MCDU
Exact stepped A320 pedestal silhouette with dual `MCDU` units wired to the full FMS (`INIT`, `INIT REQUEST*` SimBrief uplink, `F-PLN`, `TMPY F-PLN`, `LAT/VERT REV`, `DEPARTURE`/`ARRIVAL`, `CLOSEST APTS`, `DIR`, `PROG`, `PERF`, `RAD NAV`, `DATA`), `SWITCHING`, `ECP` (ECAM Control Panel), `RMP 1/2`, `ACP 1/2`, `WX RADAR`, `ATC` transponder, Thrust Quadrant (`REV`/`IDLE`/`CL`/`FLX MCT`/`TO GA` + Pitch Trim wheels + red `A/THR` disconnect), `ENG MASTER 1/2` & `ENG MODE`, `SPEED BRAKE`, `RUD TRIM`, `FLAPS`, and `PARKING BRK`.

![Airbus A320 Center Pedestal and MCDU](assets/pedestal.png)

### 3-Column Overhead Panel
Full 3-column Airbus A320 overhead geometry with white schematic flow lines, guarded Korry pushbuttons, and live system annunciators: `ADIRS` (`IR 1/3/2` + `ADR 1/3/2`), `FLT CTL 1/2`, `EVAC`, `EMER ELEC PWR`, `GPWS`, `RCDR`, `OXYGEN`, `CALLS`, `ENG 1 / APU / ENG 2 FIRE`, `HYD` (`GREEN`/`BLUE`/`YELLOW` + `PTU` + `RAT`), `FUEL` (tank pumps + `X FEED`), `ELEC` (dual battery voltmeters, `BUS TIE`, `IDG 1/2`, `GEN 1/2`, `APU GEN`, `EXT PWR`), `AIR COND` & `BLEED`, `ANTI ICE`, `PROBE/WINDOW HEAT`, `CABIN PRESS`, `EXT LT`, `APU`, `INT LT`, `SIGNS`, `ACP 3`, `RMP 3`, `CARGO HEAT/SMOKE`, `VENTILATION`, and `ENG MAN START`.

![Airbus A320 3-Column Overhead Panel](assets/overhead.png)

---

## Core Capabilities

- **9-System Pure-Python Simulation (`sim/` at 10 Hz):** Electrical (`BAT 1/2`, `EXT PWR`, `GEN 1/2`, `APU GEN`, `BUS TIE`, `AC/DC ESS`, `du_powered` display blanking), `APU` (2s intake flap, 8s spool, EGT curve), `FUEL`, `BLEED` & Packs, `CFM56-5B` Engines (`IGN/START`, detents, fire cutoff), `HYD` (Green/Blue/Yellow + PTU), `ADIRS`, `ECAM` (Level 3 Red / Level 2 Amber alerts, dynamic action checklists, SD auto-page, memos), and 2D Flight Kinematics coupled to FCU + FMS route/constraints.
- **Full A320 FMS & Worldwide Navdata (`fms.py`, `navdb.py`, `simbrief_parser.py`):** SQLite database supporting worldwide airports, runways, navaids, RNAV fixes, persistent filed flight plans, pilot-defined waypoints, and SimBrief OFP navlog paste import.
- **Presets & Failure Injection (`TopBar`):** Instant `COLD & DARK`, `APU RUNNING`, and `READY FOR TAXI` presets, plus live ECAM failure scenarios (`ENG 1 FIRE`, `GEN 1 FAULT`, `HYD G LO PR`, `BLEED 1 FAULT`).

## Run from Source

```powershell
# Install dependencies (pywebview)
python -m pip install -r requirements.txt

# Optional: populate worldwide airports, runways, navaids, and fixes
python import_navdata.py

# Launch the v2 A320 2D Cockpit (pywebview)
python app.py

# Or serve in your browser
python app.py --serve --port 8765

# Run full test suite (FMS + Aircraft Systems + Bridge/UI)
python -m unittest test_mcdu.py -v
python -m unittest discover -s tests -v
```

> **Note:** Standalone Windows `.exe` builds in [GitHub Releases](https://github.com/phillipfu96/mini-simbus/releases/latest) currently package the legacy v1 `tkinter` MCDU (`main.py`); v2 `.exe` packaging (`app.py` + `ui/`) and `SPLIT VIEW` are scheduled for Milestone 6 (see [PROGRESS.md](PROGRESS.md)).

Built with generative AI assistance.
