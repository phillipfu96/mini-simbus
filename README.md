# A320 MCDU Simulator

A lightweight, zero-dependency Windows MCDU and Navigation Display (ND) simulator written in Python (`tkinter` + SQLite).

![A320 MCDU and Navigation Display Simulator](assets/preview.png)

## Features

- A320 flight plan workflow: `INIT`, `F-PLN`, `TMPY F-PLN` (`ERASE` / `INSERT*`), `LAT REV` (`DEPARTURE` / `ARRIVAL` / `NEXT WPT` / `CLOSEST APTS`), `VERT REV`, `DIR`, `PROG`, `PERF`, `RAD NAV`, and `DATA`.
- Local SQLite navigation database supporting worldwide airports, runways, navaids, and RNAV fixes, plus persistent filed flight plans and pilot-defined waypoints.
- SimBrief OFP navlog paste import (`INIT REQUEST*`).
- Docked Navigation Display (`ARC`, `NAV`, and `PLAN` modes synced to MCDU `F-PLN` scrolling) with `ARPT`, `VOR`, `WPT`, and `CSTR` overlays.

## Download (Windows)

Grab the standalone **`A320_MCDU.exe`** (includes the worldwide navigation database — no Python required) from the [latest GitHub Release](https://github.com/phillipfu96/mini-simbus/releases/latest).

## Run from Source

```powershell
# Optional: populate worldwide airports, runways, navaids, and fixes
python import_navdata.py

# Run the simulator
python main.py

# Run tests
python -m unittest test_mcdu.py -v
```

## Note

Built with generative AI assistance.
