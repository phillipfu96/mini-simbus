"""A320 APU System (Air intake flap 2s, spool 0->100% in 8s, EGT curve, AVAIL)."""

from __future__ import annotations

from sim.bus import AircraftBus


def update_apu(bus: AircraftBus, dt: float) -> None:
    apu = bus.apu
    dc_ok = bus.elec.dc_bat_bus or bus.elec.dc_ess or bus.elec.ac1

    if apu.fire_pb_pulled:
        apu.master_sw = False
        apu.start_pb = False
        apu.starting = False
        apu.avail = False

    # Air intake flap: 0 -> 100% in 2.0s when MASTER SW ON and DC power present
    if apu.master_sw and dc_ok and not apu.fire_pb_pulled:
        if dt > 0.0 and apu.flap_open_pct < 100.0:
            apu.flap_open_pct = min(100.0, round(apu.flap_open_pct + (100.0 / 2.0) * dt, 2))
    else:
        apu.start_pb = False
        apu.starting = False
        # Flap closes once APU has spooled down below 7%
        if dt > 0.0 and apu.n_pct < 7.0 and apu.flap_open_pct > 0.0:
            apu.flap_open_pct = max(0.0, round(apu.flap_open_pct - (100.0 / 2.0) * dt, 2))

    # Spool 0 -> 100% in 8.0s once START pressed, flap fully open, and fuel available
    can_run = apu.master_sw and dc_ok and bus.fuel.apu_fuel_avail and not apu.fire_pb_pulled and not apu.fault

    if can_run and (apu.starting or apu.avail):
        if apu.flap_open_pct >= 100.0:
            if dt > 0.0 and apu.n_pct < 100.0:
                apu.n_pct = min(100.0, round(apu.n_pct + (100.0 / 8.0) * dt, 2))
            if apu.n_pct >= 99.5:
                apu.n_pct = 100.0
                apu.avail = True
                apu.starting = False
                apu.start_pb = False
    else:
        apu.avail = False
        apu.starting = False
        apu.start_pb = False
        if dt > 0.0 and apu.n_pct > 0.0:
            apu.n_pct = max(0.0, round(apu.n_pct - 18.0 * dt, 2))

    # Realistic APU EGT curve: ambient 15°C -> peak ~685°C around N=65% -> stabilizes ~415°C (+bleed load)
    if apu.n_pct <= 5.0 and not apu.starting:
        target_egt = 15.0
    elif not apu.avail and apu.starting:
        if apu.n_pct < 65.0:
            target_egt = 15.0 + (apu.n_pct / 65.0) * 670.0
        else:
            target_egt = 685.0 - ((apu.n_pct - 65.0) / 35.0) * 270.0
    elif apu.avail:
        bleed_extra = 45.0 if bus.bleed.apu_bleed_valve_open else 0.0
        gen_extra = 12.0 if bus.elec.apu_gen_load_pct > 0.0 else 0.0
        target_egt = 415.0 + bleed_extra + gen_extra
    else:
        target_egt = 15.0 + apu.n_pct * 3.5

    if dt > 0.0:
        rate = 140.0 if target_egt > apu.egt_c else (95.0 if (apu.starting or apu.avail) else 45.0)
        if abs(target_egt - apu.egt_c) <= rate * dt:
            apu.egt_c = round(target_egt, 1)
        elif target_egt > apu.egt_c:
            apu.egt_c = round(apu.egt_c + rate * dt, 1)
        else:
            apu.egt_c = round(apu.egt_c - rate * dt, 1)
