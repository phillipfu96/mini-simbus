"""A320 CFM56-5B Engine Simulation (IGN/START sequence, REV/IDLE/CL/FLX/TOGA, Fire cutoff)."""

from __future__ import annotations

from sim.bus import AircraftBus, EngineChannel


def update_engines(bus: AircraftBus, dt: float) -> None:
    mode = bus.engines.mode_selector
    _update_single_engine(
        bus=bus,
        eng=bus.engines.eng1,
        duct_psi=bus.bleed.left_duct_psi,
        fuel_avail=bus.fuel.eng1_fuel_avail,
        man_start=bus.engines.man_start_1,
        mode=mode,
        dt=dt,
    )
    _update_single_engine(
        bus=bus,
        eng=bus.engines.eng2,
        duct_psi=bus.bleed.right_duct_psi,
        fuel_avail=bus.fuel.eng2_fuel_avail,
        man_start=bus.engines.man_start_2,
        mode=mode,
        dt=dt,
    )


def _update_single_engine(
    bus: AircraftBus,
    eng: EngineChannel,
    duct_psi: float,
    fuel_avail: bool,
    man_start: bool,
    mode: str,
    dt: float,
) -> None:
    fadec_pwr = bus.elec.dc_ess or bus.elec.ac1 or bus.elec.ac2 or bus.elec.dc_bat_bus
    isolated = eng.fire_pb_pulled or not fadec_pwr

    # Shutdown / cutoff condition
    if isolated or (not eng.master_on and mode != "CRANK"):
        eng.starter_valve_open = False
        eng.igniter_on = False
        eng.starting = False
        eng.avail = False
        eng.ff_kg_h = 0.0
        if dt > 0.0:
            eng.n1_pct = round(max(0.0, eng.n1_pct - 9.0 * dt), 2)
            eng.n2_pct = round(max(0.0, eng.n2_pct - 14.0 * dt), 2)
            eng.egt_c = round(_step(eng.egt_c, 15.0, 35.0 * dt), 1)
            eng.oil_psi = round(max(0.0, eng.n2_pct * 1.1), 1)
        return

    # Dry crank mode
    if mode == "CRANK" and not eng.master_on:
        if man_start and duct_psi >= 25.0 and eng.n2_pct < 24.0:
            eng.starter_valve_open = True
            eng.igniter_on = False
            eng.starting = False
            if dt > 0.0:
                eng.n2_pct = round(min(24.0, eng.n2_pct + 6.5 * dt), 2)
                eng.n1_pct = round(min(4.0, eng.n2_pct * 0.16), 2)
                eng.egt_c = round(_step(eng.egt_c, 20.0, 45.0 * dt), 1)
        else:
            eng.starter_valve_open = False
            if dt > 0.0:
                eng.n2_pct = round(max(0.0, eng.n2_pct - 8.0 * dt), 2)
                eng.n1_pct = round(max(0.0, eng.n1_pct - 5.0 * dt), 2)
        eng.ff_kg_h = 0.0
        eng.avail = False
        return

    # Start sequence (automatic FADEC start when mode == IGN_START and MASTER ON)
    if not eng.avail:
        if not fuel_avail and eng.n2_pct >= 22.0:
            # Wet/dry motoring without fuel: N2 stalls at starter limit (~24%)
            eng.igniter_on = False
            eng.ff_kg_h = 0.0
            eng.starter_valve_open = mode == "IGN_START" and duct_psi >= 25.0
            if dt > 0.0 and eng.starter_valve_open:
                eng.n2_pct = round(_step(eng.n2_pct, 24.0, 5.0 * dt), 2)
            elif dt > 0.0:
                eng.n2_pct = round(max(0.0, eng.n2_pct - 10.0 * dt), 2)
            return

        if mode == "IGN_START" and (duct_psi >= 25.0 or eng.n2_pct >= 22.0):
            eng.starting = True
            eng.starter_valve_open = eng.n2_pct < 50.0 and duct_psi >= 25.0
            if eng.n2_pct < 22.0:
                eng.igniter_on = False
                eng.ff_kg_h = 0.0
                if dt > 0.0:
                    eng.n2_pct = round(min(22.5, eng.n2_pct + 7.5 * dt), 2)
                    eng.n1_pct = round(eng.n2_pct * 0.18, 2)
                    eng.egt_c = round(_step(eng.egt_c, 35.0, 20.0 * dt), 1)
            else:
                eng.igniter_on = eng.n2_pct < 50.0
                eng.ff_kg_h = 310.0
                if dt > 0.0:
                    eng.n2_pct = round(min(58.5, eng.n2_pct + 9.5 * dt), 2)
                    target_n1 = 4.0 + ((eng.n2_pct - 22.0) / 36.5) * 15.5
                    eng.n1_pct = round(_step(eng.n1_pct, target_n1, 6.5 * dt), 2)
                    # Start EGT peak (~535°C around N2=42%) before settling to 390°C idle
                    peak_egt = 535.0 if eng.n2_pct < 46.0 else 395.0
                    eng.egt_c = round(_step(eng.egt_c, peak_egt, 95.0 * dt), 1)
                if eng.n2_pct >= 58.0:
                    eng.avail = True
                    eng.starting = False
                    eng.starter_valve_open = False
                    eng.igniter_on = False
        else:
            eng.starting = False
            eng.starter_valve_open = False
            eng.igniter_on = False
            eng.ff_kg_h = 0.0
            if dt > 0.0:
                eng.n2_pct = round(max(0.0, eng.n2_pct - 10.0 * dt), 2)
                eng.n1_pct = round(max(0.0, eng.n1_pct - 6.0 * dt), 2)
        eng.oil_psi = round(min(75.0, eng.n2_pct * 1.25), 1)
        return

    # Running engine: verify fuel still available
    if not fuel_avail:
        eng.avail = False
        eng.ff_kg_h = 0.0
        return

    eng.starter_valve_open = False
    eng.igniter_on = mode == "IGN_START"

    # Compute target N1 from thrust lever detent / A/THR
    target_n1 = _target_n1_for_detent(bus, eng)
    if dt > 0.0:
        spool_rate = 16.0 * dt
        eng.n1_pct = round(_step(eng.n1_pct, target_n1, spool_rate), 2)
    else:
        eng.n1_pct = round(target_n1, 2)

    target_n2 = 58.5 + ((max(19.5, eng.n1_pct) - 19.5) / 75.5) * 37.5
    target_egt = 390.0 + ((max(19.5, eng.n1_pct) - 19.5) / 75.5) * 430.0
    if bus.failures.eng1_fire and eng is bus.engines.eng1:
        target_egt = max(target_egt, 890.0)

    # Single-engine fuel flow: ~275 kg/h idle -> ~1250 kg/h cruise -> ~2650 kg/h TOGA
    norm = max(0.0, (eng.n1_pct - 19.5) / 75.5)
    alt_factor = max(0.52, 1.0 - (bus.flight.alt_ft / 85000.0))
    eng.ff_kg_h = round((275.0 + (norm ** 1.35) * 2450.0) * alt_factor, 1)

    if dt > 0.0:
        eng.n2_pct = round(_step(eng.n2_pct, target_n2, 18.0 * dt), 2)
        eng.egt_c = round(_step(eng.egt_c, target_egt, 65.0 * dt), 1)
        eng.oil_temp_c = round(_step(eng.oil_temp_c, 88.0 + norm * 22.0, 2.5 * dt), 1)
    else:
        eng.n2_pct = round(target_n2, 2)
        eng.egt_c = round(target_egt, 1)

    eng.oil_psi = round(68.0 + norm * 24.0, 1)


def _target_n1_for_detent(bus: AircraftBus, eng: EngineChannel) -> float:
    det = eng.detent
    if det == "REV":
        return 52.0 if bus.flight.on_ground else 19.5
    if det == "IDLE":
        return 19.5
    if det == "CL":
        if bus.fcu.athr and not bus.flight.on_ground:
            return max(19.5, min(89.5, bus.flight.athr_cmd_n1_pct))
        return 82.0
    if det == "FLX":
        return 88.5
    if det == "TOGA":
        return 95.0
    return 19.5


def _step(cur: float, target: float, max_delta: float) -> float:
    if abs(target - cur) <= max_delta:
        return target
    return cur + max_delta if target > cur else cur - max_delta
