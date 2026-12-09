/**
 * TopBar — Fixed 36px (#11151a) Cockpit Control Bar (SPEC §5).
 *
 * Groups:
 * - Views: [ OVERHEAD ] [ MAIN PANEL ] [ PEDESTAL & MCDU ] [ SPLIT VIEW ]
 * - Presets: [ COLD & DARK ] [ APU RUNNING ] [ READY FOR TAXI ]
 * - Failures (red LED when active): [ ENG 1 FIRE ] [ GEN 1 FAULT ] [ HYD G LO PR ] [ BLEED 1 FAULT ]
 * - Sim Controls: SIM 10Hz badge, [ PAUSE / RUN ], [ RESET ], [ SIMBRIEF ]
 */

const VIEWS = [
  { id: "OVERHEAD", label: "OVERHEAD" },
  { id: "MAIN_PANEL", label: "MAIN PANEL" },
  { id: "PEDESTAL", label: "PEDESTAL & MCDU" },
  { id: "SPLIT", label: "SPLIT VIEW" },
];

const PRESETS = [
  { cmd: "preset.cold_and_dark", key: "cold_and_dark", label: "COLD & DARK" },
  { cmd: "preset.apu_running", key: "apu_running", label: "APU RUNNING" },
  { cmd: "preset.ready_for_taxi", key: "ready_for_taxi", label: "READY FOR TAXI" },
];

const FAILURES = [
  { cmd: "failures.eng1_fire", field: "eng1_fire", label: "ENG 1 FIRE" },
  { cmd: "failures.gen1_fault", field: "gen1_fault", label: "GEN 1 FAULT" },
  { cmd: "failures.hyd_g_lo_pr", field: "hyd_g_lo_pr", label: "HYD G LO PR" },
  { cmd: "failures.bleed1_fault", field: "bleed1_fault", label: "BLEED 1 FAULT" },
];

export class TopBar {
  constructor(hostEl, { activeView = "MAIN_PANEL", onSelectView, onDispatch, onOpenSimbrief, onZoomIn, onZoomOut, onZoomReset }) {
    this.hostEl = hostEl;
    this.activeView = activeView;
    this.onSelectView = onSelectView;
    this.onDispatch = onDispatch;
    this.onOpenSimbrief = onOpenSimbrief;
    this.onZoomIn = onZoomIn;
    this.onZoomOut = onZoomOut;
    this.onZoomReset = onZoomReset;

    this.viewBtns = new Map();
    this.presetBtns = new Map();
    this.failBtns = new Map();
    this._paused = false;

    this._build();
  }

  _build() {
    this.hostEl.innerHTML = "";

    // Group 1: Views
    const viewGrp = document.createElement("div");
    viewGrp.className = "tb-group";
    for (const v of VIEWS) {
      const btn = document.createElement("button");
      btn.className = `tb-btn${v.id === this.activeView ? " active" : ""}`;
      btn.textContent = v.label;
      btn.dataset.view = v.id;
      btn.addEventListener("click", () => this.setActiveView(v.id, true));
      this.viewBtns.set(v.id, btn);
      viewGrp.appendChild(btn);
    }
    this.hostEl.appendChild(viewGrp);

    // Group 2: Presets
    const presetGrp = document.createElement("div");
    presetGrp.className = "tb-group";
    for (const p of PRESETS) {
      const btn = document.createElement("button");
      btn.className = "tb-btn tb-btn-preset";
      btn.textContent = p.label;
      btn.dataset.preset = p.key;
      btn.addEventListener("click", () => {
        if (this.onDispatch) this.onDispatch(p.cmd, {});
      });
      this.presetBtns.set(p.key, btn);
      presetGrp.appendChild(btn);
    }
    this.hostEl.appendChild(presetGrp);

    // Group 3: Failures
    const failGrp = document.createElement("div");
    failGrp.className = "tb-group";
    for (const f of FAILURES) {
      const btn = document.createElement("button");
      btn.className = "tb-btn tb-btn-fail";
      btn.dataset.failure = f.field;
      const led = document.createElement("span");
      led.className = "tb-fail-led";
      btn.appendChild(led);
      btn.appendChild(document.createTextNode(f.label));
      btn.addEventListener("click", () => {
        if (this.onDispatch) this.onDispatch(f.cmd, {});
      });
      this.failBtns.set(f.field, btn);
      failGrp.appendChild(btn);
    }
    this.hostEl.appendChild(failGrp);

    // Group 4 (Right): Zoom + Sim Controls
    const simGrp = document.createElement("div");
    simGrp.className = "tb-group tb-group-right";

    const zoomOutBtn = document.createElement("button");
    zoomOutBtn.className = "tb-btn";
    zoomOutBtn.textContent = "-";
    zoomOutBtn.title = "Zoom Out (Ctrl+-)";
    zoomOutBtn.addEventListener("click", () => {
      if (this.onZoomOut) this.onZoomOut();
    });
    simGrp.appendChild(zoomOutBtn);

    this.zoomResetBtn = document.createElement("button");
    this.zoomResetBtn.className = "tb-btn";
    this.zoomResetBtn.textContent = "100%";
    this.zoomResetBtn.title = "Reset Zoom (Ctrl+0)";
    this.zoomResetBtn.addEventListener("click", () => {
      if (this.onZoomReset) this.onZoomReset();
    });
    simGrp.appendChild(this.zoomResetBtn);

    const zoomInBtn = document.createElement("button");
    zoomInBtn.className = "tb-btn";
    zoomInBtn.textContent = "+";
    zoomInBtn.title = "Zoom In (Ctrl++)";
    zoomInBtn.addEventListener("click", () => {
      if (this.onZoomIn) this.onZoomIn();
    });
    simGrp.appendChild(zoomInBtn);

    this.simBadge = document.createElement("span");
    this.simBadge.className = "tb-badge";
    this.simBadge.textContent = "SIM 10Hz 00:00";
    simGrp.appendChild(this.simBadge);

    this.pauseBtn = document.createElement("button");
    this.pauseBtn.className = "tb-btn";
    this.pauseBtn.textContent = "PAUSE";
    this.pauseBtn.addEventListener("click", () => {
      if (this.onDispatch) this.onDispatch("sim.pause", { paused: !this._paused });
    });
    simGrp.appendChild(this.pauseBtn);

    const resetBtn = document.createElement("button");
    resetBtn.className = "tb-btn";
    resetBtn.textContent = "RESET";
    resetBtn.addEventListener("click", () => {
      if (this.onDispatch) this.onDispatch("sim.reset", {});
    });
    simGrp.appendChild(resetBtn);

    const sbBtn = document.createElement("button");
    sbBtn.className = "tb-btn";
    sbBtn.textContent = "SIMBRIEF";
    sbBtn.addEventListener("click", () => {
      if (this.onOpenSimbrief) this.onOpenSimbrief();
    });
    simGrp.appendChild(sbBtn);

    this.hostEl.appendChild(simGrp);
  }

  setActiveView(viewId, emit = false) {
    this.activeView = viewId;
    for (const [id, btn] of this.viewBtns.entries()) {
      btn.classList.toggle("active", id === viewId);
    }
    if (emit && this.onSelectView) {
      this.onSelectView(viewId);
    }
  }

  setZoomDisplay(zoomFactor) {
    if (!this.zoomResetBtn) return;
    const pct = Math.round((zoomFactor || 1.0) * 100);
    this.zoomResetBtn.textContent = `${pct}%`;
    this.zoomResetBtn.classList.toggle("active", pct > 100);
  }

  updateFromBus(bus) {
    if (!bus) return;
    this._paused = Boolean(bus.paused);
    const totalSec = Math.floor(bus.sim_time_s || 0);
    const mm = String(Math.floor(totalSec / 60)).padStart(2, "0");
    const ss = String(totalSec % 60).padStart(2, "0");

    this.simBadge.textContent = this._paused ? `PAUSED ${mm}:${ss}` : `SIM 10Hz ${mm}:${ss}`;
    this.simBadge.classList.toggle("paused", this._paused);
    this.pauseBtn.textContent = this._paused ? "RUN" : "PAUSE";
    this.pauseBtn.classList.toggle("active", this._paused);

    const fails = bus.failures || {};
    for (const [field, btn] of this.failBtns.entries()) {
      btn.classList.toggle("active", Boolean(fails[field]));
    }

    // Highlight matching preset state
    const isCold = !bus.elec.bat1_on && !bus.elec.bat2_on && !bus.elec.ext_pwr_on && !bus.apu.avail && !bus.engines.eng1.avail;
    const isApu = bus.apu.avail && !bus.engines.eng1.avail && !bus.engines.eng2.avail;
    const isTaxi = bus.engines.eng1.avail && bus.engines.eng2.avail && bus.flight.on_ground;
    this.presetBtns.get("cold_and_dark")?.classList.toggle("active", isCold);
    this.presetBtns.get("apu_running")?.classList.toggle("active", isApu);
    this.presetBtns.get("ready_for_taxi")?.classList.toggle("active", isTaxi);
  }
}
