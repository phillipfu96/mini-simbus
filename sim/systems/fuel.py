"""A320 Fuel System (Left/Center/Right tanks, AC pumps, X-FEED, MODE SEL, fuel burn)."""

from __future__ import annotations

from sim.bus import AircraftBus


def update_fuel(bus: AircraftBus, dt: float) -> None:
    fu = bus.fuel
    ac_ok = bus.elec.ac1 or bus.elec.ac2
    dc_ok = bus.elec.dc_bat_bus or bus.elec.dc_ess or ac_ok

    # Wing tank pump pressures
    fu.left_press_ok = ac_ok and (fu.ltkp1_on or fu.ltkp2_on) and fu.left_kg > 1.0
    fu.right_press_ok = ac_ok and (fu.rtkp1_on or fu.rtkp2_on) and fu.right_kg > 1.0

    # Center tank pumps: in AUTO mode, inhibited when slats/flaps extended for takeoff or empty
    ctr_auto_inhibit = (not fu.mode_sel_man) and (bus.flight.flaps_idx > 0 and bus.flight.on_ground)
    fu.center_press_ok = ac_ok and (fu.ctr1_on or fu.ctr2_on) and fu.center_kg > 1.0 and not ctr_auto_inhibit

    # APU has its own DC fuel pump fed from left manifold (or right via X-FEED)
    left_manifold_has_fuel = fu.left_kg > 1.0 or fu.center_press_ok or (fu.xfeed_open and fu.right_kg > 1.0)
    right_manifold_has_fuel = fu.right_kg > 1.0 or fu.center_press_ok or (fu.xfeed_open and fu.left_kg > 1.0)

    fu.apu_fuel_avail = dc_ok and left_manifold_has_fuel and not bus.apu.fire_pb_pulled

    # Engines receive pressurized fuel from pumps or gravity/suction feed below FL200 when LP valve open
    suction_ok = bus.flight.alt_ft < 20000.0
    eng1_feed = fu.left_press_ok or fu.center_press_ok or (fu.xfeed_open and fu.right_press_ok) or (suction_ok and left_manifold_has_fuel)
    eng2_feed = fu.right_press_ok or fu.center_press_ok or (fu.xfeed_open and fu.left_press_ok) or (suction_ok and right_manifold_has_fuel)

    fu.eng1_fuel_avail = eng1_feed and not bus.engines.eng1.fire_pb_pulled
    fu.eng2_fuel_avail = eng2_feed and not bus.engines.eng2.fire_pb_pulled

    if dt > 0.0:
        # Burn from Engines + APU (~110 kg/h when running)
        burn1 = (bus.engines.eng1.ff_kg_h / 3600.0) * dt
        burn2 = (bus.engines.eng2.ff_kg_h / 3600.0) * dt
        burn_apu = ((115.0 if bus.apu.n_pct > 25.0 else 0.0) / 3600.0) * dt

        fu.fu_eng1_kg = round(fu.fu_eng1_kg + burn1, 3)
        fu.fu_eng2_kg = round(fu.fu_eng2_kg + burn2, 3)

        _draw_fuel(fu, side="L", amount_kg=burn1 + burn_apu)
        _draw_fuel(fu, side="R", amount_kg=burn2)

    fu.fob_kg = round(fu.left_kg + fu.center_kg + fu.right_kg, 1)


def _draw_fuel(fu, side: str, amount_kg: float) -> None:
    if amount_kg <= 0.0:
        return
    # Center tank feeds first when pressurized
    if fu.center_press_ok and fu.center_kg > 0.0:
        take = min(fu.center_kg, amount_kg)
        fu.center_kg = round(fu.center_kg - take, 3)
        amount_kg -= take
    if amount_kg <= 0.0:
        return

    if side == "L":
        if fu.left_kg > 0.0 and (not fu.xfeed_open or fu.left_press_ok or not fu.right_press_ok):
            take = min(fu.left_kg, amount_kg)
            fu.left_kg = round(fu.left_kg - take, 3)
            amount_kg -= take
        if amount_kg > 0.0 and fu.xfeed_open and fu.right_kg > 0.0:
            fu.right_kg = round(max(0.0, fu.right_kg - amount_kg), 3)
    else:
        if fu.right_kg > 0.0 and (not fu.xfeed_open or fu.right_press_ok or not fu.left_press_ok):
            take = min(fu.right_kg, amount_kg)
            fu.right_kg = round(fu.right_kg - take, 3)
            amount_kg -= take
        if amount_kg > 0.0 and fu.xfeed_open and fu.left_kg > 0.0:
            fu.left_kg = round(max(0.0, fu.left_kg - amount_kg), 3)
