"""A320 ADIRS System (IR 1/2/3 alignment + ATT / HDG / IAS validity flags)."""

from __future__ import annotations

from sim.bus import AircraftBus


def update_adirs(bus: AircraftBus, dt: float) -> None:
    ad = bus.adirs
    pwr_ok = bus.elec.ac1 or bus.elec.ac2 or bus.elec.ac_ess or bus.elec.dc_bat_bus or bus.elec.dc_ess

    dur = max(0.5, ad.align_duration_s)
    step = (100.0 / dur) * dt if dt > 0.0 else 0.0

    in_align = False
    att_ok = False
    hdg_ok = False

    for idx in (1, 2, 3):
        mode = getattr(ad, f"ir{idx}_mode")
        pct = getattr(ad, f"ir{idx}_align_pct")
        if not pwr_ok or mode == "OFF":
            pct = 0.0
        else:
            if pct < 100.0:
                pct = min(100.0, round(pct + step, 2))
                if pct < 100.0:
                    in_align = True
            if pct >= 100.0:
                att_ok = True
                if mode == "NAV":
                    hdg_ok = True
        setattr(ad, f"ir{idx}_align_pct", pct)

    ad.ir_in_align = in_align
    ad.att_valid = att_ok and pwr_ok
    ad.hdg_valid = hdg_ok and pwr_ok
    ad.ias_valid = pwr_ok and (ad.adr1_on or ad.adr2_on or ad.adr3_on)

    # Disengage AP if ADIRS attitude becomes invalid
    if not ad.att_valid:
        bus.fcu.ap1 = False
        bus.fcu.ap2 = False
