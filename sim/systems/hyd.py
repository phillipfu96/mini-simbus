"""A320 Hydraulic System (Green ENG 1, Blue ELEC/RAT, Yellow ENG 2/ELEC, PTU 3000 PSI)."""

from __future__ import annotations

from sim.bus import AircraftBus


def update_hyd(bus: AircraftBus, dt: float) -> None:
    hy = bus.hyd
    fl = bus.flight

    # RAT deploys automatically on dual AC1+AC2 loss above 100 kt or manual command
    if hy.rat_man_on or (not bus.elec.ac1 and not bus.elec.ac2 and not fl.on_ground and fl.ias_kt >= 100.0):
        hy.rat_deployed = True

    # Primary pump sources
    green_pump_ok = (
        hy.eng1_pump_on
        and bus.engines.eng1.n2_pct >= 45.0
        and not bus.engines.eng1.fire_pb_pulled
        and not bus.failures.hyd_g_lo_pr
    )
    yellow_eng_ok = (
        hy.eng2_pump_on
        and bus.engines.eng2.n2_pct >= 45.0
        and not bus.engines.eng2.fire_pb_pulled
    )
    yellow_elec_ok = hy.yellow_elec_pump_on and bus.elec.ac2

    # Blue electric pump runs on AC1 when at least one ENG MASTER is ON / engine running (or OVRD / airborne)
    blue_elec_ok = (
        hy.blue_elec_pump_on
        and bus.elec.ac1
        and (
            bus.engines.eng1.master_on
            or bus.engines.eng2.master_on
            or bus.engines.eng1.avail
            or bus.engines.eng2.avail
            or hy.blue_elec_ovrd
            or not fl.on_ground
        )
    )
    blue_rat_ok = hy.rat_deployed and not fl.on_ground and fl.ias_kt >= 85.0

    target_green = 3000.0 if green_pump_ok else 0.0
    target_yellow = 3000.0 if (yellow_eng_ok or yellow_elec_ok) else 0.0
    target_blue = 3000.0 if (blue_elec_ok or blue_rat_ok) else (2500.0 if hy.rat_man_on and not fl.on_ground else 0.0)

    # PTU bidirectional transfer (>500 PSI differential), inhibited during single-engine ground start w/ park brk
    single_eng_park_inhibit = (
        fl.on_ground
        and fl.park_brk
        and (bus.engines.eng1.master_on != bus.engines.eng2.master_on)
    )
    hy.ptu_active = False
    if hy.ptu_auto and not single_eng_park_inhibit:
        if abs(target_green - target_yellow) > 500.0 and (target_green >= 2500.0 or target_yellow >= 2500.0):
            hy.ptu_active = True
            if target_green < 2500.0 and not bus.failures.hyd_g_lo_pr:
                target_green = 2950.0
            elif target_yellow < 2500.0:
                target_yellow = 2950.0

    if dt > 0.0:
        rate_up = 2200.0 * dt
        rate_dn = 1400.0 * dt
        hy.green_psi = round(_slew(hy.green_psi, target_green, rate_up, rate_dn), 0)
        hy.yellow_psi = round(_slew(hy.yellow_psi, target_yellow, rate_up, rate_dn), 0)
        hy.blue_psi = round(_slew(hy.blue_psi, target_blue, rate_up, rate_dn), 0)
    else:
        hy.green_psi = target_green
        hy.yellow_psi = target_yellow
        hy.blue_psi = target_blue


def _slew(cur: float, target: float, rate_up: float, rate_dn: float) -> float:
    if target >= cur:
        return min(target, cur + rate_up)
    return max(target, cur - rate_dn)
