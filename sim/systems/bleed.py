"""A320 Pneumatic Bleed & Air Conditioning System (ENG 1/2, APU Bleed, X-BLEED, Packs)."""

from __future__ import annotations

from sim.bus import AircraftBus


def update_bleed(bus: AircraftBus, dt: float) -> None:
    bl = bus.bleed
    dc_ok = bus.elec.dc_ess or bus.elec.dc1 or bus.elec.dc2

    # APU Bleed has priority over ENG 1 bleed on the left pneumatic duct
    bl.apu_bleed_valve_open = (
        dc_ok
        and bl.apu_bleed_on
        and bus.apu.avail
        and not bus.apu.fire_pb_pulled
    )

    # Engine bleed pressures
    eng1_bleed_ok = (
        bl.eng1_bleed_on
        and bus.engines.eng1.n2_pct >= 50.0
        and not bus.engines.eng1.fire_pb_pulled
        and not bus.failures.bleed1_fault
        and not bl.apu_bleed_valve_open
    )
    eng2_bleed_ok = (
        bl.eng2_bleed_on
        and bus.engines.eng2.n2_pct >= 50.0
        and not bus.engines.eng2.fire_pb_pulled
        and not (bl.apu_bleed_valve_open and bl.xbleed_mode in ("AUTO", "OPEN"))
    )

    bl.bleed1_fault_light = bl.eng1_bleed_on and bus.failures.bleed1_fault
    bl.bleed2_fault_light = False

    # Crossbleed valve: SHUT -> closed, OPEN -> open, AUTO -> open whenever APU bleed valve is open
    if bl.xbleed_mode == "OPEN":
        bl.xbleed_valve_open = True
    elif bl.xbleed_mode == "SHUT":
        bl.xbleed_valve_open = False
    else:
        bl.xbleed_valve_open = bl.apu_bleed_valve_open

    # Raw duct source pressures
    left_src_psi = 0.0
    if bl.apu_bleed_valve_open:
        left_src_psi = 40.0
    elif eng1_bleed_ok:
        left_src_psi = 36.0 + min(8.0, (bus.engines.eng1.n1_pct - 20.0) * 0.1)

    right_src_psi = 0.0
    if eng2_bleed_ok:
        right_src_psi = 36.0 + min(8.0, (bus.engines.eng2.n1_pct - 20.0) * 0.1)

    if bl.xbleed_valve_open:
        shared_psi = max(left_src_psi, right_src_psi)
        target_left = shared_psi
        target_right = shared_psi
    else:
        target_left = left_src_psi
        target_right = right_src_psi

    # Packs automatically close during engine start sequence (IGN/START) so full duct PSI feeds starters
    start_inhibit = bus.engines.mode_selector == "IGN_START" and (
        bus.engines.eng1.starting or bus.engines.eng2.starting or not (bus.engines.eng1.avail and bus.engines.eng2.avail)
    )
    bl.pack1_flow = bl.pack1_on and target_left >= 20.0 and not start_inhibit
    bl.pack2_flow = bl.pack2_on and target_right >= 20.0 and not start_inhibit

    if bl.pack1_flow:
        target_left = max(28.0, target_left - 2.0)
    if bl.pack2_flow:
        target_right = max(28.0, target_right - 2.0)

    if dt > 0.0:
        rate = 60.0 * dt
        bl.left_duct_psi = round(_step_toward(bl.left_duct_psi, target_left, rate), 1)
        bl.right_duct_psi = round(_step_toward(bl.right_duct_psi, target_right, rate), 1)
    else:
        bl.left_duct_psi = round(target_left, 1)
        bl.right_duct_psi = round(target_right, 1)


def _step_toward(cur: float, target: float, max_step: float) -> float:
    if abs(target - cur) <= max_step:
        return target
    return cur + max_step if target > cur else cur - max_step
