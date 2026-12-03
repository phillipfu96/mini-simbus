"""Cockpit state presets: Cold & Dark, APU Running, Ready for Taxi."""

from __future__ import annotations

from typing import TYPE_CHECKING, Optional

from sim.bus import (
    AdirsState,
    AircraftBus,
    ApuState,
    BleedState,
    EcamState,
    EfisState,
    ElecState,
    EnginesState,
    FailureState,
    FcuState,
    FlightState,
    FuelState,
    HydState,
    OverheadLightsSignsState,
)
from sim.systems import (
    update_adirs,
    update_apu,
    update_bleed,
    update_ecam,
    update_elec,
    update_engines,
    update_flight,
    update_fuel,
    update_hyd,
)
from sim.systems.flight import sync_ground_origin_from_fms

if TYPE_CHECKING:
    from fms import FmsState


def refresh_static_systems(bus: AircraftBus, fms: Optional["FmsState"] = None) -> None:
    """Zero-dt pass so all derived voltages, buses, pressures, and ECAM states are immediate."""
    update_elec(bus, 0.0)
    update_fuel(bus, 0.0)
    update_apu(bus, 0.0)
    update_bleed(bus, 0.0)
    update_engines(bus, 0.0)
    update_elec(bus, 0.0)
    update_hyd(bus, 0.0)
    update_adirs(bus, 0.0)
    update_flight(bus, 0.0, fms)
    update_ecam(bus, 0.0)


def apply_cold_and_dark(bus: AircraftBus, fms: Optional["FmsState"] = None) -> None:
    """Reset AircraftBus to full Cold & Dark at gate."""
    bus.sim_time_s = 0.0
    bus.tick_count = 0
    bus.paused = False

    bus.elec = ElecState()
    bus.apu = ApuState()
    bus.fuel = FuelState()
    bus.bleed = BleedState()
    bus.engines = EnginesState()
    bus.hyd = HydState()
    bus.adirs = AdirsState()
    bus.fcu = FcuState()
    bus.efis = EfisState()
    bus.flight = FlightState()
    bus.failures = FailureState()
    bus.ecam = EcamState()
    bus.ovhd = OverheadLightsSignsState()

    if fms is not None and fms.origin:
        sync_ground_origin_from_fms(bus, fms, "", "")
    elif fms is not None:
        apt = fms.db.get_airport("LEMD") or fms.db.get_airport("KJFK")
        if apt is not None:
            bus.flight.lat = apt.lat
            bus.flight.lon = apt.lon
            bus.flight.ground_elev_ft = float(apt.elevation_ft)
            bus.flight.alt_ft = float(apt.elevation_ft)

    refresh_static_systems(bus, fms)


def apply_apu_running(bus: AircraftBus, fms: Optional["FmsState"] = None) -> None:
    """Configure aircraft powered by APU with ADIRS aligned, ready for FMS & engine start."""
    apply_cold_and_dark(bus, fms)

    bus.elec.bat1_on = True
    bus.elec.bat2_on = True
    bus.elec.apu_gen_on = True

    bus.apu.master_sw = True
    bus.apu.flap_open_pct = 100.0
    bus.apu.n_pct = 100.0
    bus.apu.egt_c = 425.0
    bus.apu.avail = True

    bus.bleed.apu_bleed_on = True

    bus.adirs.ir1_mode = "NAV"
    bus.adirs.ir2_mode = "NAV"
    bus.adirs.ir3_mode = "NAV"
    bus.adirs.ir1_align_pct = 100.0
    bus.adirs.ir2_align_pct = 100.0
    bus.adirs.ir3_align_pct = 100.0

    bus.ovhd.nav_logo_on = True
    bus.ovhd.seat_belts_on = True
    bus.ovhd.no_smoking_on = True
    bus.ovhd.emer_exit_lt = "ARM"

    refresh_static_systems(bus, fms)


def apply_ready_for_taxi(bus: AircraftBus, fms: Optional["FmsState"] = None) -> None:
    """Configure aircraft with both CFM56-5B engines running, flaps 1+F, ready for taxi/takeoff."""
    apply_apu_running(bus, fms)

    # All fuel pumps ON
    bus.fuel.ltkp1_on = True
    bus.fuel.ltkp2_on = True
    bus.fuel.rtkp1_on = True
    bus.fuel.rtkp2_on = True
    bus.fuel.ctr1_on = True
    bus.fuel.ctr2_on = True

    # Both engines stabilized at idle
    for eng in (bus.engines.eng1, bus.engines.eng2):
        eng.master_on = True
        eng.avail = True
        eng.starting = False
        eng.detent = "IDLE"
        eng.n1_pct = 19.5
        eng.n2_pct = 58.5
        eng.egt_c = 390.0
        eng.ff_kg_h = 275.0
        eng.oil_psi = 68.0
        eng.oil_temp_c = 88.0
    bus.engines.mode_selector = "NORM"

    # APU shut down after start
    bus.bleed.apu_bleed_on = False
    bus.apu.master_sw = False
    bus.apu.avail = False
    bus.apu.n_pct = 0.0
    bus.apu.flap_open_pct = 0.0
    bus.apu.egt_c = 15.0

    # Hydraulics pressurized
    bus.hyd.green_psi = 3000.0
    bus.hyd.blue_psi = 3000.0
    bus.hyd.yellow_psi = 3000.0

    # Departure configuration
    bus.flight.flaps_idx = 1
    bus.flight.gnd_spoilers_armed = True
    bus.flight.autobrake = "MAX"
    bus.flight.park_brk = True

    bus.ovhd.beacon_on = True
    bus.ovhd.nose_mode = "TAXI"
    bus.ovhd.strobe_mode = "AUTO"

    refresh_static_systems(bus, fms)
