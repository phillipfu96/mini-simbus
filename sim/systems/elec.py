"""A320 Electrical System (BAT 1/2, EXT PWR, GEN 1/2, APU GEN, BUS TIE, AC/DC ESS, du_powered)."""

from __future__ import annotations

from sim.bus import AircraftBus


def update_elec(bus: AircraftBus, dt: float) -> None:
    el = bus.elec
    fl = bus.flight

    # External power only available when parked on ground at low speed
    el.ext_pwr_avail = fl.on_ground and fl.gs_kt < 2.0
    if not el.ext_pwr_avail:
        el.ext_pwr_on = False

    # Generator source availability
    gen1_source_ok = (
        el.gen1_on
        and el.idg1_connected
        and bus.engines.eng1.avail
        and not bus.engines.eng1.fire_pb_pulled
        and not bus.failures.gen1_fault
    )
    gen2_source_ok = (
        el.gen2_on
        and el.idg2_connected
        and bus.engines.eng2.avail
        and not bus.engines.eng2.fire_pb_pulled
    )
    apu_gen_source_ok = el.apu_gen_on and bus.apu.avail and not bus.apu.fire_pb_pulled
    ext_source_ok = el.ext_pwr_on and el.ext_pwr_avail

    # Fault annunciators on GEN Korry pushbuttons
    el.gen1_fault_light = el.gen1_on and (
        bus.failures.gen1_fault or not el.idg1_connected or not bus.engines.eng1.avail
    )
    el.gen2_fault_light = el.gen2_on and (not el.idg2_connected or not bus.engines.eng2.avail)

    # Airbus AC bus priority: Own ENG GEN > APU GEN > EXT PWR > Opposite ENG GEN (via BUS TIE)
    ac1_src = ""
    ac2_src = ""

    if gen1_source_ok:
        ac1_src = "GEN1"
    if gen2_source_ok:
        ac2_src = "GEN2"

    # Cross-supply unpowered main AC buses when BUS TIE is AUTO
    if el.bus_tie_auto:
        if not ac1_src:
            if apu_gen_source_ok:
                ac1_src = "APU"
            elif ext_source_ok:
                ac1_src = "EXT"
            elif gen2_source_ok:
                ac1_src = "GEN2"
        if not ac2_src:
            if apu_gen_source_ok:
                ac2_src = "APU"
            elif ext_source_ok:
                ac2_src = "EXT"
            elif gen1_source_ok:
                ac2_src = "GEN1"

    el.ac1 = bool(ac1_src)
    el.ac2 = bool(ac2_src)

    # Emergency generator (RAT / Blue hyd driven) or static inverter in flight on batteries
    el.emer_gen_running = (
        (el.emer_gen_man_on or (not el.ac1 and not el.ac2 and not fl.on_ground and fl.ias_kt > 100.0))
        and bus.hyd.blue_psi >= 2000.0
    )
    bat_any = el.bat1_on or el.bat2_on
    static_inv_ess = bat_any and not fl.on_ground and fl.ias_kt >= 50.0

    # AC ESS normally fed by AC 1, or AC 2 when ALTN selected, or EMER GEN / static inverter
    if el.ac_ess_feed_altn:
        el.ac_ess = el.ac2 or el.emer_gen_running or static_inv_ess
    else:
        el.ac_ess = el.ac1 or el.emer_gen_running or static_inv_ess

    # Transformer Rectifiers & DC buses
    el.tr1_v = 28.5 if el.ac1 else 0.0
    el.tr2_v = 28.5 if el.ac2 else 0.0
    el.ess_tr_v = 28.5 if (el.ac_ess or el.emer_gen_running) else 0.0

    el.dc1 = el.ac1 or (el.ac2 and el.bus_tie_auto)
    el.dc2 = el.ac2 or (el.ac1 and el.bus_tie_auto)
    el.dc_bat_bus = el.dc1 or el.dc2 or bat_any
    el.dc_ess = el.dc1 or el.ess_tr_v > 0.0 or bat_any

    # Battery charge / discharge dynamics
    if dt > 0.0:
        charging = el.dc1 or el.dc2
        for bat_attr, sw_on in (("bat1_v", el.bat1_on), ("bat2_v", el.bat2_on)):
            v = getattr(el, bat_attr)
            if sw_on and charging:
                v = min(28.4, v + 0.15 * dt)
            elif sw_on and not charging:
                drain = 0.04 if bus.apu.starting else 0.008
                v = max(21.0, v - drain * dt)
            setattr(el, bat_attr, round(v, 2))

    # Generator load percentages
    el.gen1_load_pct = (72.0 if ac2_src == "GEN1" else 41.0) if ac1_src == "GEN1" else 0.0
    el.gen2_load_pct = (72.0 if ac1_src == "GEN2" else 39.0) if ac2_src == "GEN2" else 0.0
    apu_buses = int(ac1_src == "APU") + int(ac2_src == "APU")
    el.apu_gen_load_pct = 34.0 * apu_buses

    # SPEC §4 Power Rule: DUs and MCDU require AC1, AC2, or AC ESS
    el.du_powered = el.ac1 or el.ac2 or el.ac_ess
