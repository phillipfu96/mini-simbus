"""Central A320 AircraftBus state dataclasses, command dispatcher, and JSON serializer.

Zero UI imports — pure Python stdlib so all systems run deterministically headless.
"""

from __future__ import annotations

import dataclasses
import json
from dataclasses import dataclass, field
from typing import Any, Optional


@dataclass
class ElecState:
    # Overhead switches
    bat1_on: bool = False
    bat2_on: bool = False
    ext_pwr_on: bool = False
    ext_pwr_avail: bool = True
    gen1_on: bool = True
    gen2_on: bool = True
    apu_gen_on: bool = True
    bus_tie_auto: bool = True
    ac_ess_feed_altn: bool = False
    galley_on: bool = True
    idg1_connected: bool = True
    idg2_connected: bool = True
    emer_gen_man_on: bool = False

    # Measurements
    bat1_v: float = 28.0
    bat2_v: float = 28.0
    tr1_v: float = 0.0
    tr2_v: float = 0.0
    ess_tr_v: float = 0.0
    gen1_load_pct: float = 0.0
    gen2_load_pct: float = 0.0
    apu_gen_load_pct: float = 0.0

    # Powered bus flags
    dc_bat_bus: bool = False
    dc1: bool = False
    dc2: bool = False
    dc_ess: bool = False
    ac1: bool = False
    ac2: bool = False
    ac_ess: bool = False
    emer_gen_running: bool = False
    gen1_fault_light: bool = False
    gen2_fault_light: bool = False

    # Master display unit power flag (SPEC §4)
    du_powered: bool = False


@dataclass
class ApuState:
    master_sw: bool = False
    start_pb: bool = False
    starting: bool = False
    flap_open_pct: float = 0.0
    n_pct: float = 0.0
    egt_c: float = 15.0
    avail: bool = False
    fault: bool = False
    fire_pb_pulled: bool = False
    agent_disch: bool = False


@dataclass
class FuelState:
    # Masses (kg)
    left_kg: float = 3000.0
    center_kg: float = 2500.0
    right_kg: float = 3000.0

    # Overhead Korry switches
    ltkp1_on: bool = False
    ltkp2_on: bool = False
    rtkp1_on: bool = False
    rtkp2_on: bool = False
    ctr1_on: bool = False
    ctr2_on: bool = False
    xfeed_open: bool = False
    mode_sel_man: bool = False

    # Computed status
    left_press_ok: bool = False
    center_press_ok: bool = False
    right_press_ok: bool = False
    eng1_fuel_avail: bool = False
    eng2_fuel_avail: bool = False
    apu_fuel_avail: bool = False
    fob_kg: float = 8500.0
    fu_eng1_kg: float = 0.0
    fu_eng2_kg: float = 0.0


@dataclass
class BleedState:
    eng1_bleed_on: bool = True
    eng2_bleed_on: bool = True
    apu_bleed_on: bool = False
    xbleed_mode: str = "AUTO"  # SHUT | AUTO | OPEN
    pack1_on: bool = True
    pack2_on: bool = True
    ram_air_on: bool = False
    hot_air_on: bool = True

    # Computed pneumatic state
    apu_bleed_valve_open: bool = False
    xbleed_valve_open: bool = False
    left_duct_psi: float = 0.0
    right_duct_psi: float = 0.0
    pack1_flow: bool = False
    pack2_flow: bool = False
    bleed1_fault_light: bool = False
    bleed2_fault_light: bool = False


@dataclass
class EngineChannel:
    master_on: bool = False
    fire_pb_pulled: bool = False
    agent1_disch: bool = False
    agent2_disch: bool = False
    detent: str = "IDLE"  # REV | IDLE | CL | FLX | TOGA
    thrust_lever_pct: float = 0.0  # -20.0 (REV) .. 100.0 (TOGA)

    n1_pct: float = 0.0
    n2_pct: float = 0.0
    egt_c: float = 15.0
    ff_kg_h: float = 0.0
    oil_psi: float = 0.0
    oil_temp_c: float = 20.0

    starter_valve_open: bool = False
    igniter_on: bool = False
    starting: bool = False
    avail: bool = False


@dataclass
class EnginesState:
    mode_selector: str = "NORM"  # NORM | IGN_START | CRANK
    man_start_1: bool = False
    man_start_2: bool = False
    eng1: EngineChannel = field(default_factory=EngineChannel)
    eng2: EngineChannel = field(default_factory=EngineChannel)


@dataclass
class HydState:
    eng1_pump_on: bool = True
    eng2_pump_on: bool = True
    blue_elec_pump_on: bool = True
    blue_elec_ovrd: bool = False
    yellow_elec_pump_on: bool = False
    ptu_auto: bool = True
    rat_man_on: bool = False

    green_psi: float = 0.0
    blue_psi: float = 0.0
    yellow_psi: float = 0.0
    ptu_active: bool = False
    rat_deployed: bool = False


@dataclass
class AdirsState:
    ir1_mode: str = "OFF"  # OFF | NAV | ATT
    ir2_mode: str = "OFF"
    ir3_mode: str = "OFF"
    adr1_on: bool = True
    adr2_on: bool = True
    adr3_on: bool = True

    ir1_align_pct: float = 0.0
    ir2_align_pct: float = 0.0
    ir3_align_pct: float = 0.0
    align_duration_s: float = 8.0

    ir_in_align: bool = False
    att_valid: bool = False
    hdg_valid: bool = False
    ias_valid: bool = False


@dataclass
class FcuState:
    spd_kt: int = 250
    spd_managed: bool = True
    hdg_deg: int = 360
    hdg_managed: bool = True
    alt_ft: int = 10000
    alt_managed: bool = True
    alt_step_1000: bool = True
    vs_fpm: int = 0
    vs_active: bool = False

    ap1: bool = False
    ap2: bool = False
    athr: bool = False
    loc: bool = False
    appr: bool = False
    exped: bool = False
    fd1: bool = True
    fd2: bool = True
    ls1: bool = False


@dataclass
class EfisState:
    nd_mode: str = "ARC"  # ILS | VOR | NAV | ARC | PLAN
    nd_range_nm: int = 80  # 10 | 20 | 40 | 80 | 160 | 320
    cstr: bool = True
    wpt: bool = True
    vor_d: bool = False
    ndb: bool = False
    arpt: bool = False
    baro_hpa: int = 1013
    baro_std: bool = False
    vor_adf_1: str = "OFF"  # OFF | VOR | ADF
    vor_adf_2: str = "OFF"


@dataclass
class FlightState:
    lat: float = 40.4983
    lon: float = -3.5676
    alt_ft: float = 2000.0
    ground_elev_ft: float = 2000.0
    agl_ft: float = 0.0

    ias_kt: float = 0.0
    tas_kt: float = 0.0
    gs_kt: float = 0.0
    mach: float = 0.0
    vs_fpm: float = 0.0
    pitch_deg: float = 0.0
    roll_deg: float = 0.0
    hdg_deg: float = 360.0
    trk_deg: float = 360.0
    on_ground: bool = True

    # Controls & surfaces
    gear_down: bool = True
    gear_pos_pct: float = 100.0
    flaps_idx: int = 0  # 0, 1, 2, 3, 4 (FULL)
    spd_brk_pct: float = 0.0
    gnd_spoilers_armed: bool = False
    park_brk: bool = True
    autobrake: str = "OFF"  # OFF | LO | MED | MAX
    rud_trim_deg: float = 0.0
    to_config_tested: bool = False

    # FMA 5 columns
    fma_thr: str = ""
    fma_vert: str = ""
    fma_lat: str = ""
    fma_appr: str = ""
    fma_ap: str = ""

    # FMS coupled navigation readouts
    active_wpt_ident: str = ""
    dist_to_active_nm: float = 0.0
    brg_to_active_deg: float = 0.0
    fms_target_spd_kt: int = 250
    fms_target_alt_ft: int = 10000
    athr_cmd_n1_pct: float = 19.5


@dataclass
class FailureState:
    eng1_fire: bool = False
    gen1_fault: bool = False
    hyd_g_lo_pr: bool = False
    bleed1_fault: bool = False


@dataclass
class EcamAction:
    text: str
    done: bool = False


@dataclass
class EcamAlert:
    code: str
    level: str  # "RED" | "AMBER"
    system: str
    title: str
    sd_page: str
    actions: list[EcamAction] = field(default_factory=list)


@dataclass
class EcamMemo:
    text: str
    color: str = "GREEN"  # "GREEN" | "AMBER" | "CYAN"


@dataclass
class EcamState:
    master_warn: bool = False
    master_caut: bool = False
    warnings: list[EcamAlert] = field(default_factory=list)
    memos: list[EcamMemo] = field(default_factory=list)
    sd_page: str = "DOOR"
    sd_manual_page: Optional[str] = None
    sts_normal: bool = True
    inop_systems: list[str] = field(default_factory=list)

    # Internal tracking (serialized as sorted lists in JSON)
    acked_warn_codes: list[str] = field(default_factory=list)
    acked_caut_codes: list[str] = field(default_factory=list)
    cleared_codes: list[str] = field(default_factory=list)
    auto_triggered_codes: list[str] = field(default_factory=list)


@dataclass
class OverheadLightsSignsState:
    strobe_mode: str = "OFF"  # OFF | AUTO | ON
    beacon_on: bool = False
    wing_on: bool = False
    nav_logo_on: bool = False
    rwy_turnoff_on: bool = False
    land_l_on: bool = False
    land_r_on: bool = False
    nose_mode: str = "OFF"  # OFF | TAXI | TO
    seat_belts_on: bool = False
    no_smoking_on: bool = False
    emer_exit_lt: str = "OFF"  # OFF | ARM | ON
    wing_anti_ice: bool = False
    eng1_anti_ice: bool = False
    eng2_anti_ice: bool = False
    probe_window_heat_auto: bool = True
    crew_supply_oxy: bool = False


DETENT_DEFAULT_PCT: dict[str, float] = {
    "REV": -20.0,
    "IDLE": 0.0,
    "CL": 70.0,
    "FLX": 85.0,
    "TOGA": 100.0,
}

SD_PAGES = ("ENG", "BLEED", "PRESS", "ELEC", "HYD", "FUEL", "APU", "COND", "DOOR", "WHEEL", "FCTL", "STS")


@dataclass
class AircraftBus:
    """Single source of truth for the entire A320 aircraft state."""

    sim_time_s: float = 0.0
    tick_count: int = 0
    paused: bool = False

    elec: ElecState = field(default_factory=ElecState)
    apu: ApuState = field(default_factory=ApuState)
    fuel: FuelState = field(default_factory=FuelState)
    bleed: BleedState = field(default_factory=BleedState)
    engines: EnginesState = field(default_factory=EnginesState)
    hyd: HydState = field(default_factory=HydState)
    adirs: AdirsState = field(default_factory=AdirsState)
    fcu: FcuState = field(default_factory=FcuState)
    efis: EfisState = field(default_factory=EfisState)
    flight: FlightState = field(default_factory=FlightState)
    failures: FailureState = field(default_factory=FailureState)
    ecam: EcamState = field(default_factory=EcamState)
    ovhd: OverheadLightsSignsState = field(default_factory=OverheadLightsSignsState)

    # ------------------------------------------------------------------
    # Serialization
    # ------------------------------------------------------------------
    def to_dict(self) -> dict[str, Any]:
        return dataclasses.asdict(self)

    def to_json(self) -> str:
        return json.dumps(self.to_dict())

    # ------------------------------------------------------------------
    # Command Dispatcher
    # ------------------------------------------------------------------
    def dispatch(self, cmd: str, payload: Optional[dict[str, Any]] = None) -> bool:
        """Apply a cockpit switch/rotary/failure command onto the bus.

        Returns True if recognized and applied, False otherwise.
        """
        data = payload or {}

        # Sim controls
        if cmd == "sim.pause":
            self.paused = bool(data.get("paused", not self.paused))
            return True

        # Electrical panel
        if cmd == "elec.bat1":
            self.elec.bat1_on = bool(data.get("on", not self.elec.bat1_on))
            return True
        if cmd == "elec.bat2":
            self.elec.bat2_on = bool(data.get("on", not self.elec.bat2_on))
            return True
        if cmd == "elec.ext_pwr":
            if "on" in data:
                self.elec.ext_pwr_on = bool(data["on"]) and self.elec.ext_pwr_avail
            elif self.elec.ext_pwr_avail or self.elec.ext_pwr_on:
                self.elec.ext_pwr_on = not self.elec.ext_pwr_on
            return True
        if cmd == "elec.gen1":
            self.elec.gen1_on = bool(data.get("on", not self.elec.gen1_on))
            return True
        if cmd == "elec.gen2":
            self.elec.gen2_on = bool(data.get("on", not self.elec.gen2_on))
            return True
        if cmd == "elec.apu_gen":
            self.elec.apu_gen_on = bool(data.get("on", not self.elec.apu_gen_on))
            return True
        if cmd == "elec.bus_tie":
            self.elec.bus_tie_auto = bool(data.get("auto", not self.elec.bus_tie_auto))
            return True
        if cmd == "elec.ac_ess_feed":
            self.elec.ac_ess_feed_altn = bool(data.get("altn", not self.elec.ac_ess_feed_altn))
            return True
        if cmd == "elec.idg1_disc":
            self.elec.idg1_connected = False
            return True
        if cmd == "elec.idg2_disc":
            self.elec.idg2_connected = False
            return True

        # APU
        if cmd == "apu.master":
            on = bool(data.get("on", not self.apu.master_sw))
            self.apu.master_sw = on
            if not on:
                self.apu.start_pb = False
                self.apu.starting = False
            return True
        if cmd == "apu.start":
            if self.apu.master_sw and not self.apu.fire_pb_pulled:
                self.apu.start_pb = True
                self.apu.starting = True
            return True
        if cmd == "apu.fire_pull":
            self.apu.fire_pb_pulled = bool(data.get("pulled", True))
            if self.apu.fire_pb_pulled:
                self.apu.master_sw = False
                self.apu.start_pb = False
                self.apu.starting = False
            return True
        if cmd == "apu.agent_disch":
            if self.apu.fire_pb_pulled:
                self.apu.agent_disch = True
            return True

        # Fuel
        fuel_toggles = {
            "fuel.ltkp1": "ltkp1_on",
            "fuel.ltkp2": "ltkp2_on",
            "fuel.rtkp1": "rtkp1_on",
            "fuel.rtkp2": "rtkp2_on",
            "fuel.ctr1": "ctr1_on",
            "fuel.ctr2": "ctr2_on",
            "fuel.xfeed": "xfeed_open",
            "fuel.mode_sel": "mode_sel_man",
        }
        if cmd in fuel_toggles:
            attr = fuel_toggles[cmd]
            cur = getattr(self.fuel, attr)
            setattr(self.fuel, attr, bool(data.get("on", not cur)))
            return True

        # Bleed & Packs
        if cmd == "bleed.eng1":
            self.bleed.eng1_bleed_on = bool(data.get("on", not self.bleed.eng1_bleed_on))
            return True
        if cmd == "bleed.eng2":
            self.bleed.eng2_bleed_on = bool(data.get("on", not self.bleed.eng2_bleed_on))
            return True
        if cmd == "bleed.apu":
            self.bleed.apu_bleed_on = bool(data.get("on", not self.bleed.apu_bleed_on))
            return True
        if cmd == "bleed.xbleed":
            mode = str(data.get("mode", "")).upper()
            if mode in ("SHUT", "AUTO", "OPEN"):
                self.bleed.xbleed_mode = mode
                return True
            return False
        if cmd == "bleed.pack1":
            self.bleed.pack1_on = bool(data.get("on", not self.bleed.pack1_on))
            return True
        if cmd == "bleed.pack2":
            self.bleed.pack2_on = bool(data.get("on", not self.bleed.pack2_on))
            return True

        # Engines & Fire
        if cmd == "engines.mode":
            mode = str(data.get("mode", "")).upper()
            if mode in ("NORM", "IGN_START", "CRANK"):
                self.engines.mode_selector = mode
                return True
            return False
        if cmd in ("engines.master1", "engines.master2"):
            eng = self.engines.eng1 if cmd.endswith("1") else self.engines.eng2
            eng.master_on = bool(data.get("on", not eng.master_on))
            return True
        if cmd in ("engines.detent", "engines.detent1", "engines.detent2"):
            detent = str(data.get("detent", "IDLE")).upper()
            if detent not in DETENT_DEFAULT_PCT:
                return False
            targets = (
                [self.engines.eng1]
                if cmd.endswith("1")
                else ([self.engines.eng2] if cmd.endswith("2") else [self.engines.eng1, self.engines.eng2])
            )
            for eng in targets:
                eng.detent = detent
                eng.thrust_lever_pct = float(data.get("pct", DETENT_DEFAULT_PCT[detent]))
                if detent in ("FLX", "TOGA") and self.flight.on_ground:
                    # Advancing levers to FLX/TOGA arms A/THR per Airbus logic
                    self.fcu.athr = True
            return True
        if cmd in ("engines.fire1_pull", "engines.fire2_pull"):
            is_eng1 = "1" in cmd
            eng = self.engines.eng1 if is_eng1 else self.engines.eng2
            eng.fire_pb_pulled = bool(data.get("pulled", True))
            return True
        if cmd in ("engines.fire1_agent1", "engines.fire1_agent2", "engines.fire2_agent1", "engines.fire2_agent2"):
            eng = self.engines.eng1 if "fire1" in cmd else self.engines.eng2
            if eng.fire_pb_pulled:
                if cmd.endswith("agent1"):
                    eng.agent1_disch = True
                else:
                    eng.agent2_disch = True
                if eng is self.engines.eng1 and self.failures.eng1_fire:
                    self.failures.eng1_fire = False
            return True

        # Hydraulics
        hyd_toggles = {
            "hyd.eng1_pump": "eng1_pump_on",
            "hyd.eng2_pump": "eng2_pump_on",
            "hyd.blue_elec": "blue_elec_pump_on",
            "hyd.blue_ovrd": "blue_elec_ovrd",
            "hyd.yellow_elec": "yellow_elec_pump_on",
            "hyd.ptu": "ptu_auto",
            "hyd.rat_man": "rat_man_on",
        }
        if cmd in hyd_toggles:
            attr = hyd_toggles[cmd]
            cur = getattr(self.hyd, attr)
            setattr(self.hyd, attr, bool(data.get("on", not cur)))
            return True

        # ADIRS
        if cmd in ("adirs.ir1", "adirs.ir2", "adirs.ir3"):
            mode = str(data.get("mode", "")).upper()
            if mode not in ("OFF", "NAV", "ATT"):
                return False
            idx = cmd[-1]
            setattr(self.adirs, f"ir{idx}_mode", mode)
            if mode == "OFF":
                setattr(self.adirs, f"ir{idx}_align_pct", 0.0)
            return True
        if cmd in ("adirs.adr1", "adirs.adr2", "adirs.adr3"):
            idx = cmd[-1]
            attr = f"adr{idx}_on"
            setattr(self.adirs, attr, bool(data.get("on", not getattr(self.adirs, attr))))
            return True

        # FCU & EFIS
        if cmd == "fcu.ap1":
            want = bool(data.get("on", not self.fcu.ap1))
            self.fcu.ap1 = want and self.adirs.att_valid and not self.flight.on_ground
            return True
        if cmd == "fcu.ap2":
            want = bool(data.get("on", not self.fcu.ap2))
            self.fcu.ap2 = want and self.adirs.att_valid and not self.flight.on_ground
            return True
        if cmd == "fcu.athr":
            self.fcu.athr = bool(data.get("on", not self.fcu.athr))
            return True
        if cmd == "fcu.spd":
            if "value" in data:
                self.fcu.spd_kt = max(100, min(350, int(data["value"])))
            if "managed" in data:
                self.fcu.spd_managed = bool(data["managed"])
            return True
        if cmd == "fcu.hdg":
            if "value" in data:
                val = int(data["value"]) % 360
                self.fcu.hdg_deg = 360 if val == 0 else val
            if "managed" in data:
                self.fcu.hdg_managed = bool(data["managed"])
            return True
        if cmd == "fcu.alt":
            if "value" in data:
                self.fcu.alt_ft = max(100, min(45000, int(data["value"])))
            if "managed" in data:
                self.fcu.alt_managed = bool(data["managed"])
                if self.fcu.alt_managed:
                    self.fcu.vs_active = False
            return True
        if cmd == "fcu.vs":
            if "value" in data:
                self.fcu.vs_fpm = max(-6000, min(6000, int(data["value"])))
            if "active" in data:
                self.fcu.vs_active = bool(data["active"])
                if self.fcu.vs_active:
                    self.fcu.alt_managed = False
            return True
        if cmd == "fcu.fd1":
            self.fcu.fd1 = bool(data.get("on", not self.fcu.fd1))
            return True
        if cmd == "fcu.ls1":
            self.fcu.ls1 = bool(data.get("on", not self.fcu.ls1))
            return True
        if cmd == "fcu.loc":
            self.fcu.loc = bool(data.get("on", not self.fcu.loc))
            return True
        if cmd == "fcu.appr":
            self.fcu.appr = bool(data.get("on", not self.fcu.appr))
            return True
        if cmd == "fcu.exped":
            self.fcu.exped = bool(data.get("on", not self.fcu.exped))
            return True
        if cmd == "fcu.alt_step":
            self.fcu.alt_step_1000 = bool(data.get("step1000", not self.fcu.alt_step_1000))
            return True
        if cmd == "efis.vor_adf":
            side = int(data.get("unit", 1))
            mode = str(data.get("mode", "OFF")).upper()
            if side in (1, 2) and mode in ("ADF", "OFF", "VOR"):
                setattr(self.efis, f"vor_adf_{side}", mode)
                return True
            return False
        if cmd == "efis.nd_mode":
            mode = str(data.get("mode", "")).upper()
            if mode in ("ILS", "VOR", "NAV", "ARC", "PLAN"):
                self.efis.nd_mode = mode
                return True
            return False
        if cmd == "efis.nd_range":
            rng = int(data.get("range_nm", 80))
            if rng in (10, 20, 40, 80, 160, 320):
                self.efis.nd_range_nm = rng
                return True
            return False
        if cmd in ("efis.cstr", "efis.wpt", "efis.vor_d", "efis.ndb", "efis.arpt"):
            attr = cmd.split(".", 1)[1]
            setattr(self.efis, attr, bool(data.get("on", not getattr(self.efis, attr))))
            return True
        if cmd == "efis.baro":
            if "std" in data:
                self.efis.baro_std = bool(data["std"])
            if "hpa" in data:
                self.efis.baro_hpa = max(940, min(1060, int(data["hpa"])))
            return True

        # Flight controls & pedestal/gear
        if cmd == "flight.park_brk":
            self.flight.park_brk = bool(data.get("on", not self.flight.park_brk))
            return True
        if cmd == "flight.gear":
            self.flight.gear_down = bool(data.get("down", not self.flight.gear_down))
            return True
        if cmd == "flight.flaps":
            idx = int(data.get("idx", self.flight.flaps_idx))
            if 0 <= idx <= 4:
                self.flight.flaps_idx = idx
                return True
            return False
        if cmd == "flight.spd_brk":
            if "armed" in data:
                self.flight.gnd_spoilers_armed = bool(data["armed"])
            if "pct" in data:
                self.flight.spd_brk_pct = max(0.0, min(100.0, float(data["pct"])))
                if self.flight.spd_brk_pct > 0.0:
                    self.flight.gnd_spoilers_armed = False
            return True
        if cmd == "flight.autobrake":
            mode = str(data.get("mode", "OFF")).upper()
            if mode in ("OFF", "LO", "MED", "MAX"):
                self.flight.autobrake = mode
                return True
            return False
        if cmd == "flight.rud_trim":
            if data.get("reset"):
                self.flight.rud_trim_deg = 0.0
            else:
                delta = float(data.get("delta", 0.0))
                self.flight.rud_trim_deg = max(-20.0, min(20.0, round(self.flight.rud_trim_deg + delta, 1)))
            return True
        if cmd == "flight.to_config_test":
            self.flight.to_config_tested = True
            return True

        # Overhead lights & signs
        if cmd == "ovhd.seat_belts":
            self.ovhd.seat_belts_on = bool(data.get("on", not self.ovhd.seat_belts_on))
            return True
        if cmd == "ovhd.no_smoking":
            self.ovhd.no_smoking_on = bool(data.get("on", not self.ovhd.no_smoking_on))
            return True
        if cmd == "ovhd.beacon":
            self.ovhd.beacon_on = bool(data.get("on", not self.ovhd.beacon_on))
            return True
        if cmd == "ovhd.nav_logo":
            self.ovhd.nav_logo_on = bool(data.get("on", not self.ovhd.nav_logo_on))
            return True
        if cmd == "ovhd.strobe":
            mode = str(data.get("mode", "")).upper()
            if mode in ("OFF", "AUTO", "ON"):
                self.ovhd.strobe_mode = mode
                return True
            return False
        if cmd == "ovhd.nose":
            mode = str(data.get("mode", "")).upper()
            if mode in ("OFF", "TAXI", "TO"):
                self.ovhd.nose_mode = mode
                return True
            return False
        if cmd == "ovhd.land_lt":
            on = bool(data.get("on", not self.ovhd.land_l_on))
            self.ovhd.land_l_on = on
            self.ovhd.land_r_on = on
            return True
        if cmd == "ovhd.wing":
            self.ovhd.wing_on = bool(data.get("on", not self.ovhd.wing_on))
            return True
        if cmd == "ovhd.rwy_turnoff":
            self.ovhd.rwy_turnoff_on = bool(data.get("on", not self.ovhd.rwy_turnoff_on))
            return True
        if cmd == "ovhd.emer_exit":
            mode = str(data.get("mode", "")).upper()
            if mode in ("OFF", "ARM", "ON"):
                self.ovhd.emer_exit_lt = mode
                return True
            return False
        if cmd in ("ovhd.wing_anti_ice", "ovhd.eng1_anti_ice", "ovhd.eng2_anti_ice", "ovhd.probe_heat", "ovhd.crew_oxy"):
            attr_map = {
                "ovhd.wing_anti_ice": "wing_anti_ice",
                "ovhd.eng1_anti_ice": "eng1_anti_ice",
                "ovhd.eng2_anti_ice": "eng2_anti_ice",
                "ovhd.probe_heat": "probe_window_heat_auto",
                "ovhd.crew_oxy": "crew_supply_oxy",
            }
            attr = attr_map[cmd]
            setattr(self.ovhd, attr, bool(data.get("on", not getattr(self.ovhd, attr))))
            return True
        if cmd in ("engines.man_start1", "engines.man_start2"):
            attr = "man_start_1" if cmd.endswith("1") else "man_start_2"
            setattr(self.engines, attr, bool(data.get("on", not getattr(self.engines, attr))))
            return True

        # ECAM & ECP
        if cmd == "ecam.master_warn_ack":
            for w in self.ecam.warnings:
                if w.level == "RED" and w.code not in self.ecam.acked_warn_codes:
                    self.ecam.acked_warn_codes.append(w.code)
            self.ecam.master_warn = False
            return True
        if cmd == "ecam.master_caut_ack":
            for w in self.ecam.warnings:
                if w.level == "AMBER" and w.code not in self.ecam.acked_caut_codes:
                    self.ecam.acked_caut_codes.append(w.code)
            self.ecam.master_caut = False
            return True
        if cmd == "ecam.sd_page":
            page = str(data.get("page", "")).upper()
            if page in SD_PAGES:
                if self.ecam.sd_manual_page == page:
                    self.ecam.sd_manual_page = None
                else:
                    self.ecam.sd_manual_page = page
                    self.ecam.sd_page = page
                return True
            return False
        if cmd == "ecam.clr":
            if self.ecam.warnings:
                top_code = self.ecam.warnings[0].code
                if top_code not in self.ecam.cleared_codes:
                    self.ecam.cleared_codes.append(top_code)
                if len(self.ecam.warnings) == 1 and not self.ecam.sts_normal:
                    self.ecam.sd_manual_page = "STS"
                    self.ecam.sd_page = "STS"
            elif self.ecam.sd_manual_page == "STS":
                self.ecam.sd_manual_page = None
            return True
        if cmd == "ecam.rcl":
            self.ecam.cleared_codes.clear()
            return True

        # Failures (TopBar injection / toggle)
        failure_map = {
            "failures.eng1_fire": "eng1_fire",
            "failures.gen1_fault": "gen1_fault",
            "failures.hyd_g_lo_pr": "hyd_g_lo_pr",
            "failures.bleed1_fault": "bleed1_fault",
        }
        if cmd in failure_map:
            attr = failure_map[cmd]
            new_val = bool(data.get("active", not getattr(self.failures, attr)))
            setattr(self.failures, attr, new_val)
            return True

        return False
