"""A320 ECAM Warning, Caution, Dynamic Action Checklist, Memo & SD Auto-Page System."""

from __future__ import annotations

from sim.bus import AircraftBus, EcamAction, EcamAlert, EcamMemo


def update_ecam(bus: AircraftBus, dt: float) -> None:
    ec = bus.ecam
    raw_alerts: list[EcamAlert] = []
    inop: list[str] = []

    # 1. LEVEL 3 RED: ENG 1 FIRE
    if bus.failures.eng1_fire:
        e1 = bus.engines.eng1
        raw_alerts.append(
            EcamAlert(
                code="ENG1_FIRE",
                level="RED",
                system="ENG",
                title="ENG 1 FIRE",
                sd_page="ENG",
                actions=[
                    EcamAction("THR LEVER 1 ... IDLE", done=(e1.detent == "IDLE")),
                    EcamAction("ENG MASTER 1 ... OFF", done=(not e1.master_on)),
                    EcamAction("ENG 1 FIRE PB ... PULL", done=e1.fire_pb_pulled),
                    EcamAction("AGENT 1 ... DISCH", done=e1.agent1_disch),
                ],
            )
        )
        inop.extend(["ENG 1", "CAT 3 DUAL"])
    elif bus.engines.eng1.fire_pb_pulled:
        inop.extend(["ENG 1", "GEN 1", "GREEN HYD", "ENG 1 BLEED", "CAT 3 DUAL"])

    # 2. LEVEL 2 AMBER: ELEC GEN 1 FAULT
    if bus.failures.gen1_fault:
        raw_alerts.append(
            EcamAlert(
                code="ELEC_GEN1_FAULT",
                level="AMBER",
                system="ELEC",
                title="ELEC GEN 1 FAULT",
                sd_page="ELEC",
                actions=[
                    EcamAction("GEN 1 ... OFF", done=(not bus.elec.gen1_on)),
                ],
            )
        )
        if "GEN 1" not in inop:
            inop.append("GEN 1")

    # 3. LEVEL 2 AMBER: HYD G SYS LO PR
    if bus.failures.hyd_g_lo_pr:
        raw_alerts.append(
            EcamAlert(
                code="HYD_G_LO_PR",
                level="AMBER",
                system="HYD",
                title="HYD G SYS LO PR",
                sd_page="HYD",
                actions=[
                    EcamAction("PTU ... OFF", done=(not bus.hyd.ptu_auto)),
                    EcamAction("ENG 1 PUMP ... OFF", done=(not bus.hyd.eng1_pump_on)),
                ],
            )
        )
        for sys_name in ("GREEN HYD", "NORM BRK", "CAT 3 DUAL"):
            if sys_name not in inop:
                inop.append(sys_name)

    # 4. LEVEL 2 AMBER: AIR ENG 1 BLEED FAULT
    if bus.failures.bleed1_fault:
        actions = [EcamAction("ENG 1 BLEED ... OFF", done=(not bus.bleed.eng1_bleed_on))]
        if bus.ovhd.wing_anti_ice:
            actions.append(EcamAction("WING ANTI ICE ... OFF", done=False))
        raw_alerts.append(
            EcamAlert(
                code="BLEED1_FAULT",
                level="AMBER",
                system="AIR",
                title="AIR ENG 1 BLEED FAULT",
                sd_page="BLEED",
                actions=actions,
            )
        )
        for sys_name in ("ENG 1 BLEED", "WING A.ICE"):
            if sys_name not in inop:
                inop.append(sys_name)

    # Prune stale tracking codes when underlying failure is removed
    active_raw_codes = {a.code for a in raw_alerts}
    ec.acked_warn_codes = [c for c in ec.acked_warn_codes if c in active_raw_codes]
    ec.acked_caut_codes = [c for c in ec.acked_caut_codes if c in active_raw_codes]
    ec.cleared_codes = [c for c in ec.cleared_codes if c in active_raw_codes]
    ec.auto_triggered_codes = [c for c in ec.auto_triggered_codes if c in active_raw_codes]

    # Sort RED Level 3 before AMBER Level 2
    raw_alerts.sort(key=lambda a: 0 if a.level == "RED" else 1)

    # Filter out operator-cleared alerts (only alerts without pending actions or explicitly CLR'd)
    visible_alerts = [a for a in raw_alerts if a.code not in ec.cleared_codes]
    ec.warnings = visible_alerts
    ec.inop_systems = inop
    ec.sts_normal = len(inop) == 0

    # Master Warning & Master Caution lights
    # Unacknowledged active alerts illuminate MASTER WARN / MASTER CAUT; once all actions on a caution
    # are completed, MASTER CAUT extinguishes automatically.
    ec.master_warn = any(
        a.level == "RED" and a.code not in ec.acked_warn_codes
        for a in visible_alerts
    )
    ec.master_caut = any(
        a.level == "AMBER"
        and a.code not in ec.acked_caut_codes
        and any(not act.done for act in a.actions)
        for a in visible_alerts
    )

    # Automatic System Display (SD) page selection
    new_fault_sd: str | None = None
    for a in visible_alerts:
        if a.code not in ec.auto_triggered_codes:
            ec.auto_triggered_codes.append(a.code)
            if new_fault_sd is None:
                new_fault_sd = a.sd_page

    if new_fault_sd is not None:
        # New failure overrides manual ECP selection to show the affected synoptic immediately
        ec.sd_manual_page = None
        ec.sd_page = new_fault_sd
    elif ec.sd_manual_page is not None:
        ec.sd_page = ec.sd_manual_page
    elif visible_alerts and any(not act.done for act in visible_alerts[0].actions):
        ec.sd_page = visible_alerts[0].sd_page
    else:
        ec.sd_page = _flight_phase_sd_page(bus)

    # Green / Amber E/WD Memos
    ec.memos = _build_memos(bus)


def _flight_phase_sd_page(bus: AircraftBus) -> str:
    fl = bus.flight
    e1, e2 = bus.engines.eng1, bus.engines.eng2
    if fl.on_ground:
        if bus.apu.starting or (bus.apu.master_sw and not bus.apu.avail):
            return "APU"
        if bus.engines.mode_selector == "IGN_START" or e1.starting or e2.starting:
            return "ENG"
        if not e1.avail and not e2.avail:
            return "DOOR"
        if e1.detent in ("FLX", "TOGA") or e2.detent in ("FLX", "TOGA"):
            return "ENG"
        return "WHEEL"
    if fl.agl_ft < 1500.0 and fl.gear_down:
        return "WHEEL"
    return "CRZ" if "CRZ" in () else "ENG"


def _build_memos(bus: AircraftBus) -> list[EcamMemo]:
    memos: list[EcamMemo] = []
    if bus.adirs.ir_in_align:
        memos.append(EcamMemo("IRS IN ALIGN", "AMBER" if (bus.engines.eng1.avail or bus.engines.eng2.avail) else "GREEN"))
    if bus.flight.park_brk:
        memos.append(EcamMemo("PARK BRK", "AMBER" if not bus.flight.on_ground else "GREEN"))
    if bus.apu.avail:
        memos.append(EcamMemo("APU BLEED" if bus.bleed.apu_bleed_valve_open else "APU AVAIL", "GREEN"))
    if bus.engines.mode_selector == "IGN_START":
        memos.append(EcamMemo("IGNITION", "GREEN"))
    if bus.ovhd.seat_belts_on:
        memos.append(EcamMemo("SEAT BELTS", "GREEN"))
    if bus.ovhd.no_smoking_on:
        memos.append(EcamMemo("NO SMOKING", "GREEN"))
    if bus.flight.gnd_spoilers_armed:
        memos.append(EcamMemo("GND SPLRS ARMED", "GREEN"))
    if bus.ovhd.land_l_on or bus.ovhd.land_r_on:
        memos.append(EcamMemo("LDG LT", "GREEN"))

    # T.O. Memo when engines running on ground before takeoff thrust
    if (
        bus.flight.on_ground
        and bus.engines.eng1.avail
        and bus.engines.eng2.avail
        and bus.engines.eng1.detent not in ("FLX", "TOGA")
    ):
        to_ready = (
            bus.flight.flaps_idx in (1, 2, 3)
            and bus.flight.gnd_spoilers_armed
            and bus.flight.autobrake == "MAX"
            and not bus.flight.park_brk
        )
        if to_ready or bus.flight.to_config_tested:
            memos.append(EcamMemo("T.O CONFIG NORMAL" if to_ready else "T.O CONFIG ... TEST", "GREEN" if to_ready else "CYAN"))

    return memos
