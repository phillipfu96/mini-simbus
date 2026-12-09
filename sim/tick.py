"""Deterministic 10Hz simulation loop (dt = 0.1s) syncing sim/ <-> fms.py."""

from __future__ import annotations

from typing import TYPE_CHECKING, Any, Optional

from sim.bus import AircraftBus
from sim.presets import (
    apply_apu_running,
    apply_cold_and_dark,
    apply_ready_for_taxi,
    refresh_static_systems,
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

DEFAULT_DT = 0.1  # 10 Hz deterministic step


class SimLoop:
    """Coordinates deterministic 10Hz AircraftBus updates and FMS coupling."""

    def __init__(self, bus: Optional[AircraftBus] = None, fms: Optional["FmsState"] = None) -> None:
        self.bus: AircraftBus = bus if bus is not None else AircraftBus()
        self.fms: Optional["FmsState"] = fms
        self._last_origin: str = ""
        self._last_rwy: str = ""
        self._sync_origin_if_needed()
        refresh_static_systems(self.bus, self.fms)

    def _sync_origin_if_needed(self) -> None:
        if self.fms is not None:
            self._last_origin, self._last_rwy = sync_ground_origin_from_fms(
                self.bus,
                self.fms,
                self._last_origin,
                self._last_rwy,
            )

    def step(self, dt: float = DEFAULT_DT) -> AircraftBus:
        """Advance simulation by `dt` seconds (no-op on physics when paused, still refreshes static state)."""
        self._sync_origin_if_needed()
        if self.bus.paused or dt <= 0.0:
            refresh_static_systems(self.bus, self.fms)
            return self.bus

        update_elec(self.bus, dt)
        update_fuel(self.bus, dt)
        update_apu(self.bus, dt)
        update_bleed(self.bus, dt)
        update_engines(self.bus, dt)
        # Re-evaluate electrical buses without battery drain so online/offline generators transfer on same tick
        update_elec(self.bus, 0.0)
        update_hyd(self.bus, dt)
        update_adirs(self.bus, dt)
        update_flight(self.bus, dt, self.fms)
        update_ecam(self.bus, dt)

        self.bus.sim_time_s = round(self.bus.sim_time_s + dt, 3)
        self.bus.tick_count += 1
        return self.bus

    def run_seconds(self, seconds: float, dt: float = DEFAULT_DT) -> AircraftBus:
        """Deterministically advance the simulation for `seconds` at step `dt`."""
        steps = max(0, int(round(seconds / dt)))
        for _ in range(steps):
            self.step(dt)
        return self.bus

    def apply_preset(self, name: str) -> bool:
        key = name.strip().lower().replace("-", "_").replace(" ", "_")
        if key in ("cold_and_dark", "cold_&_dark", "cold_dark"):
            apply_cold_and_dark(self.bus, self.fms)
        elif key == "apu_running":
            apply_apu_running(self.bus, self.fms)
        elif key == "ready_for_taxi":
            apply_ready_for_taxi(self.bus, self.fms)
        else:
            return False
        self._last_origin = self.fms.origin if self.fms is not None else ""
        self._last_rwy = self.fms.dep_runway if self.fms is not None else ""
        return True

    def dispatch(self, cmd: str, payload: Optional[dict[str, Any]] = None) -> bool:
        """Unified command entry point for Presets, power-gated MCDU actions, and AircraftBus."""
        data = payload or {}

        if cmd == "sim.reset" or cmd == "preset.cold_and_dark":
            return self.apply_preset("cold_and_dark")
        if cmd == "preset.apu_running":
            return self.apply_preset("apu_running")
        if cmd == "preset.ready_for_taxi":
            return self.apply_preset("ready_for_taxi")
        if cmd == "preset.apply":
            return self.apply_preset(str(data.get("preset", "")))

        # Power-gated MCDU commands (SPEC §4: unresponsive when du_powered is False)
        if cmd.startswith("mcdu."):
            if self.fms is None or not self.bus.elec.du_powered:
                return False
            if cmd == "mcdu.key_char":
                self.fms.key_char(str(data.get("ch", "")))
            elif cmd == "mcdu.key_clr":
                self.fms.key_clr()
            elif cmd == "mcdu.key_clear_scratchpad":
                self.fms.key_clear_scratchpad()
            elif cmd == "mcdu.key_page":
                self.fms.key_page(str(data.get("page", "INIT_A")))
            elif cmd == "mcdu.key_scroll":
                self.fms.key_scroll(int(data.get("delta", 0)))
            elif cmd == "mcdu.lsk":
                self.fms.press_lsk(str(data.get("side", "L")), int(data.get("row", 1)))
            elif cmd == "mcdu.simbrief":
                username = str(data.get("username", "")).strip()
                if username:
                    self.fms.import_simbrief_username(username)
                else:
                    self.fms.import_simbrief_text(str(data.get("text", "")))
            else:
                return False
            self._sync_origin_if_needed()
            refresh_static_systems(self.bus, self.fms)
            return True

        ok = self.bus.dispatch(cmd, data)
        if ok:
            refresh_static_systems(self.bus, self.fms)
        return ok
