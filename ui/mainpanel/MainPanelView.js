/**
 * MainPanelView — Exact Airbus A320 Glareshield (WARN/CAUT + EFIS + FCU) & Captain/Center MIP
 * inside a fixed-coordinate 1680 x 980 blueprint (0 CSS flex/grid).
 *
 * Matches:
 * - docs/references/glareshield-left.jpg (sloped MASTER WARN/CAUT + CHRONO + SIDE STICK PRIORITY)
 * - docs/references/efis.jpg (QNH/STD + PULL STD + FD/LS + CSTR/WPT/VOR.D/NDB/ARPT + MODE + RANGE + ADF/VOR 1/2)
 * - docs/references/glareshield-center.jpg (Dual LCD + SPD/HDG/ALT/VS push-pull knobs + AP1/AP2/ATHR/LOC/EXPED/APPR)
 * - docs/references/glareshield-right.jpg (sloped right glareshield cap)
 * - docs/references/mainpanel.jpg Captain + Center sections (60 FPS PFD, 60 FPS ND, ISIS, DDRMI,
 *   60 FPS E/WD, 60 FPS SD, LDG GEAR triangles + lever, AUTOBRAKE LO/MED/MAX, Digital Clock, Brake Pressure).
 */

import { svgEl, drawPanelScrew, drawPanelLabel } from "../components/svg.js";
import { KorryButton } from "../components/KorryButton.js";
import { RotarySelector } from "../components/RotarySelector.js";
import { ToggleSwitch } from "../components/ToggleSwitch.js";
import { PfdCanvas } from "./PfdCanvas.js";
import { NdCanvas } from "./NdCanvas.js";
import { EwdCanvas } from "./EwdCanvas.js";
import { SdCanvas } from "./SdCanvas.js";

const VIEW_W = 1680;
const VIEW_H = 980;

export class MainPanelView {
  constructor(hostEl, { onDispatch, onQueryNearby }) {
    this.hostEl = hostEl;
    this.onDispatch = onDispatch;
    this.onQueryNearby = onQueryNearby;
    this.snapshot = null;

    // Chrono state (0 = stopped/hidden, running toggles on click)
    this._chronoRunning = false;
    this._chronoElapsed = 0;
    this._chronoVisible = false;
    this._terrOnNd = false;

    this.container = document.createElement("div");
    this.container.style.position = "relative";
    this.container.style.width = `${VIEW_W}px`;
    this.container.style.height = `${VIEW_H}px`;
    this.container.style.background = "#11151a";
    this.container.style.overflow = "hidden";

    this.svg = svgEl("svg", {
      viewBox: `0 0 ${VIEW_W} ${VIEW_H}`,
      width: String(VIEW_W),
      height: String(VIEW_H),
      style: "position:absolute; top:0; left:0; display:block;",
    });
    this.container.appendChild(this.svg);

    this._buildGlareshield();
    this._buildMipDeck();
    this._mountDisplayCanvases();

    this.hostEl.innerHTML = "";
    this.hostEl.appendChild(this.container);

    // Start 60 FPS display loop
    this._rafId = null;
    this._lastTs = performance.now();
    const loop = (ts) => {
      const dt = Math.min(0.1, Math.max(0.001, (ts - this._lastTs) / 1000));
      this._lastTs = ts;
      if (this._chronoRunning && !this.snapshot?.bus?.paused) {
        this._chronoElapsed += dt;
        this.nd.setChronoSeconds(this._chronoElapsed);
      }
      this.pfd.renderFrame(dt);
      this.nd.renderFrame(dt);
      this.ewd.renderFrame(dt);
      this.sd.renderFrame(dt);
      this._rafId = requestAnimationFrame(loop);
    };
    this._rafId = requestAnimationFrame(loop);
  }

  destroy() {
    if (this._rafId !== null) {
      cancelAnimationFrame(this._rafId);
      this._rafId = null;
    }
  }

  // ===========================================================================
  // GLARESHIELD: LEFT WING | CAPTAIN EFIS | CENTER FCU | RIGHT CAP
  // ===========================================================================
  _buildGlareshield() {
    // Dark glareshield overhang brow
    this.svg.appendChild(svgEl("polygon", {
      points: "10,78 380,10 1506,10 1670,56 1670,226 10,226",
      fill: "#1b2128",
      stroke: "#0c0f13",
      "stroke-width": 2,
    }));

    // 1. LEFT WING (x=16..382, sloped top matching glareshield-left.jpg)
    const leftWing = svgEl("g");
    leftWing.appendChild(svgEl("polygon", {
      points: "16,84 380,20 380,218 16,218",
      fill: "#485460",
      stroke: "#232a32",
      "stroke-width": 1.6,
    }));
    drawPanelScrew(leftWing, 34, 184);
    drawPanelScrew(leftWing, 184, 118);
    drawPanelScrew(leftWing, 296, 198);
    drawPanelScrew(leftWing, 368, 114);

    // AUTOLAND Korry
    this._kAutoland = new KorryButton(leftWing, {
      x: 82,
      y: 146,
      w: 44,
      h: 42,
      bottomBoxed: false,
    });

    // MASTER WARN & MASTER CAUT Korrys
    this._kMasterWarn = new KorryButton(leftWing, {
      x: 222,
      y: 92,
      w: 46,
      h: 42,
      bottomBoxed: false,
      onPress: () => this.onDispatch("ecam.master_warn_ack", {}),
    });
    this._kMasterCaut = new KorryButton(leftWing, {
      x: 222,
      y: 148,
      w: 46,
      h: 42,
      bottomBoxed: false,
      onPress: () => this.onDispatch("ecam.master_caut_ack", {}),
    });

    // 131 VU + CHRONO button + SIDE STICK PRIORITY
    drawPanelLabel(leftWing, 348, 44, "131 VU", { size: 7.5, color: "#cfd8e2" });
    drawPanelLabel(leftWing, 330, 62, "CHRONO", { size: 8 });
    const chronoBtn = svgEl("g", { class: "svg-control", transform: "translate(330, 86)" });
    chronoBtn.appendChild(svgEl("circle", { cx: 0, cy: 0, r: 14, fill: "#11151a", stroke: "#6c7c8c", "stroke-width": 1.4 }));
    chronoBtn.appendChild(svgEl("circle", { cx: 0, cy: 0, r: 9, fill: "#1c232b", stroke: "#384450", "stroke-width": 1 }));
    chronoBtn.addEventListener("click", () => this._toggleChrono());
    leftWing.appendChild(chronoBtn);

    drawPanelLabel(leftWing, 330, 136, "SIDE STICK PRIORITY", { size: 7.2 });
    this._kStickPrio = new KorryButton(leftWing, {
      x: 308,
      y: 148,
      w: 44,
      h: 42,
      bottomBoxed: true,
    });
    this.svg.appendChild(leftWing);

    // 2. CAPTAIN EFIS PANEL (x=386, y=20, w=410, h=198 — matching efis.jpg)
    this._buildEfisPanel(386, 20, 410, 198);

    // 3. CENTER FCU PANEL (x=800, y=20, w=702, h=198 — matching glareshield-center.jpg)
    this._buildFcuPanel(800, 20, 702, 198);

    // 4. RIGHT WING CAP (x=1506..1664, sloped down matching glareshield-right.jpg)
    const rightWing = svgEl("g");
    rightWing.appendChild(svgEl("polygon", {
      points: "1506,20 1664,62 1664,218 1506,218",
      fill: "#485460",
      stroke: "#232a32",
      "stroke-width": 1.6,
    }));
    drawPanelScrew(rightWing, 1518, 34);
    drawPanelScrew(rightWing, 1518, 204);
    drawPanelScrew(rightWing, 1652, 74);
    drawPanelScrew(rightWing, 1652, 204);

    drawPanelLabel(rightWing, 1554, 62, "CHRONO", { size: 8 });
    const foChrono = svgEl("g", { class: "svg-control", transform: "translate(1554, 86)" });
    foChrono.appendChild(svgEl("circle", { cx: 0, cy: 0, r: 14, fill: "#11151a", stroke: "#6c7c8c", "stroke-width": 1.4 }));
    foChrono.appendChild(svgEl("circle", { cx: 0, cy: 0, r: 9, fill: "#1c232b", stroke: "#384450", "stroke-width": 1 }));
    foChrono.addEventListener("click", () => this._toggleChrono());
    rightWing.appendChild(foChrono);

    drawPanelLabel(rightWing, 1554, 136, "SIDE STICK PRIORITY", { size: 7 });
    this._kFoStickPrio = new KorryButton(rightWing, {
      x: 1532,
      y: 148,
      w: 44,
      h: 42,
      bottomBoxed: true,
    });
    this.svg.appendChild(rightWing);
  }

  _toggleChrono() {
    if (!this._chronoVisible) {
      this._chronoVisible = true;
      this._chronoRunning = true;
      this._chronoElapsed = 0;
      this.nd.setChronoSeconds(0);
    } else if (this._chronoRunning) {
      this._chronoRunning = false;
    } else {
      this._chronoVisible = false;
      this._chronoElapsed = 0;
      this.nd.setChronoSeconds(null);
    }
  }

  _buildEfisPanel(x, y, w, h) {
    const g = svgEl("g", { transform: `translate(${x}, ${y})` });
    g.appendChild(svgEl("rect", { x: 0, y: 0, width: w, height: h, fill: "#3c4854", stroke: "#1f262e", "stroke-width": 1.6 }));
    drawPanelScrew(g, 12, 12);
    drawPanelScrew(g, w - 12, 12);
    drawPanelScrew(g, 12, h - 12);
    drawPanelScrew(g, w - 12, h - 12);

    // Vertical white separator between Baro/FD/LS and ND controls (exact match to efis.jpg)
    g.appendChild(svgEl("line", { x1: 136, y1: 64, x2: 136, y2: h - 12, stroke: "#f0f4f8", "stroke-width": 1.8 }));

    // QNH / STD LCD Window
    g.appendChild(svgEl("rect", { x: 20, y: 24, width: 96, height: 42, rx: 3, fill: "#0a0c08", stroke: "#26303a", "stroke-width": 1.4 }));
    this._efisQnhLbl = svgEl("text", { x: 86, y: 35, fill: "#ffd166", "font-size": 9.5, "font-weight": "700", "text-anchor": "middle" }, "QNH");
    this._efisBaroTxt = svgEl("text", { x: 68, y: 58, fill: "#ffd166", "font-size": 20, "font-weight": "700", "text-anchor": "middle", "letter-spacing": "1.5" }, "1013");
    g.appendChild(this._efisQnhLbl);
    g.appendChild(this._efisBaroTxt);

    // Baro PULL STD Knob (click center = toggle STD, wheel / left-right ring = +/- 1 hPa)
    drawPanelLabel(g, 32, 86, "in Hg", { size: 7.5 });
    drawPanelLabel(g, 106, 86, "hPa", { size: 7.5 });
    g.appendChild(svgEl("path", { d: "M 46,90 A 28,28 0 0 1 90,90", fill: "none", stroke: "#ffd166", "stroke-width": 1.6 }));

    const baroG = svgEl("g", { class: "svg-control", transform: "translate(68, 116)" });
    baroG.appendChild(svgEl("circle", { cx: 0, cy: 0, r: 24, fill: "#181e24", stroke: "#485563", "stroke-width": 1.4 }));
    baroG.appendChild(svgEl("circle", { cx: 0, cy: 0, r: 16, fill: "#cfd8e2", stroke: "#2b3540", "stroke-width": 1.4 }));
    baroG.appendChild(svgEl("text", { x: 0, y: -2, fill: "#232b34", "font-size": 6.8, "font-weight": "700", "text-anchor": "middle" }, "PULL"));
    baroG.appendChild(svgEl("text", { x: 0, y: 7, fill: "#232b34", "font-size": 7.2, "font-weight": "700", "text-anchor": "middle" }, "STD"));
    baroG.addEventListener("click", (ev) => {
      ev.stopPropagation();
      const pt = this.svg.createSVGPoint();
      pt.x = ev.clientX;
      pt.y = ev.clientY;
      const loc = pt.matrixTransform(baroG.getScreenCTM().inverse());
      const dist = Math.hypot(loc.x, loc.y);
      const efis = this.snapshot?.bus?.efis;
      if (!efis) return;
      if (dist <= 15) {
        this.onDispatch("efis.baro", { std: !efis.baro_std });
      } else {
        this.onDispatch("efis.baro", { std: false, hpa: efis.baro_hpa + (loc.x < 0 ? -1 : 1) });
      }
    });
    baroG.addEventListener("wheel", (ev) => {
      ev.preventDefault();
      const efis = this.snapshot?.bus?.efis;
      if (!efis) return;
      this.onDispatch("efis.baro", { std: false, hpa: efis.baro_hpa + (ev.deltaY < 0 ? 1 : -1) });
    }, { passive: false });
    g.appendChild(baroG);

    // FD & LS Pushbuttons
    this._kFd = new KorryButton(g, {
      x: 20,
      y: 152,
      w: 44,
      h: 34,
      fcuBars: true,
      bottomBoxed: false,
      onPress: () => this.onDispatch("fcu.fd1", {}),
    });
    this._kLs = new KorryButton(g, {
      x: 74,
      y: 152,
      w: 44,
      h: 34,
      fcuBars: true,
      bottomBoxed: false,
      onPress: () => this.onDispatch("fcu.ls1", {}),
    });

    // Top 5 Overlay Pushbuttons: CSTR, WPT, VOR D, NDB, ARPT
    const ovDefs = [
      { key: "cstr", cmd: "efis.cstr", label: "CSTR" },
      { key: "wpt", cmd: "efis.wpt", label: "WPT" },
      { key: "vor_d", cmd: "efis.vor_d", label: "VOR D" },
      { key: "ndb", cmd: "efis.ndb", label: "NDB" },
      { key: "arpt", cmd: "efis.arpt", label: "ARPT" },
    ];
    this._efisOvBtns = new Map();
    ovDefs.forEach((od, idx) => {
      const btn = new KorryButton(g, {
        x: 146 + idx * 51,
        y: 18,
        w: 46,
        h: 34,
        fcuBars: true,
        bottomBoxed: false,
        onPress: () => this.onDispatch(od.cmd, {}),
      });
      this._efisOvBtns.set(od.key, { btn, label: od.label });
    });

    // ND Mode Rotary (LS / VOR / NAV / ARC / PLAN) + ROSE label
    drawPanelLabel(g, 168, 68, "ROSE", { size: 7.8, color: "#f0f4f8" });
    this._efisModeRot = new RotarySelector(g, {
      x: 214,
      y: 112,
      radius: 21,
      labelRadius: 35,
      labelFontSize: 7.8,
      knobStyle: "fcu",
      positions: [
        { value: "ILS", label: "LS", angleDeg: -82 },
        { value: "VOR", label: "VOR", angleDeg: -42 },
        { value: "NAV", label: "NAV", angleDeg: 0 },
        { value: "ARC", label: "ARC", angleDeg: 42 },
        { value: "PLAN", label: "PLAN", angleDeg: 82 },
      ],
      initialIndex: 3,
      onChange: (mode) => this.onDispatch("efis.nd_mode", { mode }),
    });

    // ND Range Rotary (10 / 20 / 40 / 80 / 160 / 320)
    this._efisRangeRot = new RotarySelector(g, {
      x: 338,
      y: 112,
      radius: 21,
      labelRadius: 34,
      labelFontSize: 7.8,
      knobStyle: "fcu",
      positions: [
        { value: 10, label: "10", angleDeg: -88 },
        { value: 20, label: "20", angleDeg: -46 },
        { value: 40, label: "40", angleDeg: 0 },
        { value: 80, label: "80", angleDeg: 44 },
        { value: 160, label: "160", angleDeg: 88 },
        { value: 320, label: "320", angleDeg: 130 },
      ],
      initialIndex: 3,
      onChange: (range_nm) => this.onDispatch("efis.nd_range", { range_nm }),
    });

    // ADF / OFF / VOR 1 & 2 switches at bottom
    this._vorSw1 = this._createHorizVorSwitch(g, 214, 172, "1", 1);
    this._vorSw2 = this._createHorizVorSwitch(g, 338, 172, "2", 2);

    this.svg.appendChild(g);
  }

  _createHorizVorSwitch(parent, cx, cy, numLbl, unitIdx) {
    const g = svgEl("g", { class: "svg-control", transform: `translate(${cx}, ${cy})` });
    drawPanelLabel(g, 0, -14, numLbl, { size: 8 });
    drawPanelLabel(g, -20, 3, "ADF", { size: 7.5, anchor: "end" });
    drawPanelLabel(g, 0, 21, "OFF", { size: 7.5 });
    drawPanelLabel(g, 20, 3, "VOR", { size: 7.5, anchor: "start" });

    g.appendChild(svgEl("circle", { cx: 0, cy: 0, r: 12, fill: "#181e24", stroke: "#ffd166", "stroke-width": 1.3 }));
    const lever = svgEl("circle", { cx: 0, cy: 0, r: 5.5, fill: "#cfd8e2", stroke: "#2b3540", "stroke-width": 1.1 });
    g.appendChild(lever);

    const modes = ["ADF", "OFF", "VOR"];
    g.addEventListener("click", (ev) => {
      ev.stopPropagation();
      const cur = this.snapshot?.bus?.efis?.[`vor_adf_${unitIdx}`] || "OFF";
      const next = modes[(modes.indexOf(cur) + 1) % modes.length];
      this.onDispatch("efis.vor_adf", { unit: unitIdx, mode: next });
    });

    parent.appendChild(g);
    return lever;
  }

  _buildFcuPanel(x, y, w, h) {
    const g = svgEl("g", { transform: `translate(${x}, ${y})` });
    g.appendChild(svgEl("rect", { x: 0, y: 0, width: w, height: h, fill: "#3c4854", stroke: "#1f262e", "stroke-width": 1.6 }));
    drawPanelScrew(g, 12, 12);
    drawPanelScrew(g, w - 12, 12);
    drawPanelScrew(g, 152, h - 10);
    drawPanelScrew(g, w - 128, h - 10);

    // Left LCD Window (SPD & HDG/LAT) + Right LCD Window (ALT & V/S) matching glareshield-center.jpg
    g.appendChild(svgEl("rect", { x: 46, y: 16, width: 298, height: 44, rx: 3, fill: "#0a0c08", stroke: "#1e242b", "stroke-width": 1.5 }));
    g.appendChild(svgEl("rect", { x: 348, y: 16, width: 310, height: 44, rx: 3, fill: "#0a0c08", stroke: "#1e242b", "stroke-width": 1.5 }));

    this._fcuLcdGroup = svgEl("g", { display: "none" });
    // SPD header + value + managed dot
    this._fcuLcdGroup.appendChild(svgEl("text", { x: 68, y: 29, fill: "#ffd166", "font-size": 9, "font-weight": "700" }, "SPD"));
    this._fcuSpdTxt = svgEl("text", { x: 90, y: 51, fill: "#ffd166", "font-size": 20, "font-weight": "700", "text-anchor": "middle", "letter-spacing": "2" }, "---");
    this._fcuSpdDot = svgEl("circle", { cx: 128, cy: 45, r: 4.5, fill: "#ffd166" });
    this._fcuLcdGroup.appendChild(this._fcuSpdTxt);
    this._fcuLcdGroup.appendChild(this._fcuSpdDot);

    // HDG / LAT header + value + managed dot + HDG V/S center annunciators
    this._fcuLcdGroup.appendChild(svgEl("text", { x: 184, y: 29, fill: "#ffd166", "font-size": 9, "font-weight": "700" }, "HDG"));
    this._fcuLcdGroup.appendChild(svgEl("text", { x: 244, y: 29, fill: "#ffd166", "font-size": 9, "font-weight": "700" }, "LAT"));
    this._fcuHdgTxt = svgEl("text", { x: 210, y: 51, fill: "#ffd166", "font-size": 20, "font-weight": "700", "text-anchor": "middle", "letter-spacing": "2" }, "---");
    this._fcuHdgDot = svgEl("circle", { cx: 252, cy: 45, r: 4.5, fill: "#ffd166" });
    this._fcuLcdGroup.appendChild(this._fcuHdgTxt);
    this._fcuLcdGroup.appendChild(this._fcuHdgDot);

    this._fcuLcdGroup.appendChild(svgEl("text", { x: 318, y: 40, fill: "#ffd166", "font-size": 9.5, "font-weight": "700", "text-anchor": "middle" }, "HDG"));
    this._fcuLcdGroup.appendChild(svgEl("text", { x: 372, y: 40, fill: "#ffd166", "font-size": 9.5, "font-weight": "700", "text-anchor": "middle" }, "V/S"));

    // ALT — LVL/CH — V/S headers & digits
    this._fcuLcdGroup.appendChild(svgEl("text", { x: 468, y: 29, fill: "#ffd166", "font-size": 9, "font-weight": "700", "text-anchor": "middle" }, "ALT"));
    this._fcuLcdGroup.appendChild(svgEl("text", { x: 534, y: 29, fill: "#ffd166", "font-size": 9, "font-weight": "700", "text-anchor": "middle" }, "LVL/CH"));
    this._fcuLcdGroup.appendChild(svgEl("text", { x: 604, y: 29, fill: "#ffd166", "font-size": 9, "font-weight": "700", "text-anchor": "middle" }, "V/S"));
    this._fcuAltTxt = svgEl("text", { x: 468, y: 51, fill: "#ffd166", "font-size": 20, "font-weight": "700", "text-anchor": "middle", "letter-spacing": "1.5" }, "10000");
    this._fcuAltDot = svgEl("circle", { cx: 526, cy: 45, r: 4.5, fill: "#ffd166" });
    this._fcuVsTxt = svgEl("text", { x: 596, y: 51, fill: "#ffd166", "font-size": 20, "font-weight": "700", "text-anchor": "middle", "letter-spacing": "1.5" }, "-----");
    this._fcuLcdGroup.appendChild(this._fcuAltTxt);
    this._fcuLcdGroup.appendChild(this._fcuAltDot);
    this._fcuLcdGroup.appendChild(this._fcuVsTxt);
    g.appendChild(this._fcuLcdGroup);

    // Two Vertical White Dividers flanking AP1/AP2/ATHR block (exact glareshield-center.jpg)
    g.appendChild(svgEl("line", { x1: 274, y1: 76, x2: 274, y2: 188, stroke: "#f0f4f8", "stroke-width": 1.8 }));
    g.appendChild(svgEl("line", { x1: 422, y1: 76, x2: 422, y2: 188, stroke: "#f0f4f8", "stroke-width": 1.8 }));

    // SPD/MACH button + SPD push/pull knob
    this._drawRoundFcuBtn(g, 34, 92, ["SPD", "MACH"], null);
    this._buildPushPullKnob(g, {
      cx: 98,
      cy: 122,
      triangle: false,
      onPush: () => this.onDispatch("fcu.spd", { managed: true }),
      onPull: () => this.onDispatch("fcu.spd", { managed: false }),
      onStep: (dir) => {
        const cur = this.snapshot?.bus?.fcu?.spd_kt || 250;
        this.onDispatch("fcu.spd", { managed: false, value: cur + dir * 5 });
      },
    });

    // HDG push/pull knob (with blue triangle) + LOC Korry
    this._buildPushPullKnob(g, {
      cx: 210,
      cy: 122,
      triangle: true,
      onPush: () => this.onDispatch("fcu.hdg", { managed: true }),
      onPull: () => this.onDispatch("fcu.hdg", { managed: false }),
      onStep: (dir) => {
        const cur = this.snapshot?.bus?.fcu?.hdg_deg || 360;
        const next = ((cur + dir * 5 - 1 + 360) % 360) + 1;
        this.onDispatch("fcu.hdg", { managed: false, value: next });
      },
    });
    this._kLoc = new KorryButton(g, {
      x: 188,
      y: 158,
      w: 44,
      h: 32,
      fcuBars: true,
      bottomBoxed: false,
      onPress: () => this.onDispatch("fcu.loc", {}),
    });

    // Center AP block: HDG TRK / V/S FPA button + AP 1 + AP 2 + A/THR
    drawPanelLabel(g, 314, 84, "HDG", { size: 7.5 });
    drawPanelLabel(g, 314, 94, "TRK", { size: 7.5 });
    g.appendChild(svgEl("circle", { cx: 348, cy: 88, r: 12, fill: "#0e1217", stroke: "#ffd166", "stroke-width": 1.3 }));
    drawPanelLabel(g, 384, 84, "V/S", { size: 7.5 });
    drawPanelLabel(g, 384, 94, "FPA", { size: 7.5 });

    this._kAp1 = new KorryButton(g, {
      x: 296,
      y: 110,
      w: 44,
      h: 36,
      fcuBars: true,
      bottomBoxed: false,
      onPress: () => this.onDispatch("fcu.ap1", {}),
    });
    this._kAp2 = new KorryButton(g, {
      x: 356,
      y: 110,
      w: 44,
      h: 36,
      fcuBars: true,
      bottomBoxed: false,
      onPress: () => this.onDispatch("fcu.ap2", {}),
    });
    this._kAthr = new KorryButton(g, {
      x: 326,
      y: 156,
      w: 44,
      h: 34,
      fcuBars: true,
      bottomBoxed: false,
      onPress: () => this.onDispatch("fcu.athr", {}),
    });

    // ALT push/pull knob + 100/1000 step toggle + EXPED Korry
    const step100Hit = svgEl("text", { x: 454, y: 90, fill: "#f0f4f8", "font-size": 7.8, "font-weight": "700", "text-anchor": "middle", class: "svg-control" }, "100");
    step100Hit.addEventListener("click", () => this.onDispatch("fcu.alt_step", { step1000: false }));
    g.appendChild(step100Hit);
    const step1000Hit = svgEl("text", { x: 504, y: 90, fill: "#f0f4f8", "font-size": 7.8, "font-weight": "700", "text-anchor": "middle", class: "svg-control" }, "1000");
    step1000Hit.addEventListener("click", () => this.onDispatch("fcu.alt_step", { step1000: true }));
    g.appendChild(step1000Hit);

    this._buildPushPullKnob(g, {
      cx: 478,
      cy: 122,
      triangle: false,
      onPush: () => this.onDispatch("fcu.alt", { managed: true }),
      onPull: () => this.onDispatch("fcu.alt", { managed: false }),
      onStep: (dir) => {
        const fcu = this.snapshot?.bus?.fcu;
        const step = fcu?.alt_step_1000 === false ? 100 : 1000;
        const cur = fcu?.alt_ft || 10000;
        this.onDispatch("fcu.alt", { value: cur + dir * step });
      },
    });
    this._kExped = new KorryButton(g, {
      x: 456,
      y: 158,
      w: 44,
      h: 32,
      fcuBars: true,
      bottomBoxed: false,
      onPress: () => this.onDispatch("fcu.exped", {}),
    });

    // METRIC ALT button + V/S push/pull knob + APPR Korry
    this._drawRoundFcuBtn(g, 548, 88, ["METRIC", "ALT"], null);
    drawPanelLabel(g, 622, 86, "UP", { size: 7.8 });
    drawPanelLabel(g, 622, 156, "DN", { size: 7.8 });
    drawPanelLabel(g, 674, 110, "PUSH", { size: 7 });
    drawPanelLabel(g, 674, 120, "TO", { size: 7 });
    drawPanelLabel(g, 674, 130, "LEVEL", { size: 7 });
    drawPanelLabel(g, 674, 140, "OFF", { size: 7 });

    this._buildPushPullKnob(g, {
      cx: 622,
      cy: 122,
      triangle: false,
      onPush: () => this.onDispatch("fcu.vs", { active: true, value: 0 }),
      onPull: () => {
        const curVs = Math.round((this.snapshot?.bus?.flight?.vs_fpm || 0) / 100) * 100;
        this.onDispatch("fcu.vs", { active: true, value: curVs });
      },
      onStep: (dir) => {
        const cur = this.snapshot?.bus?.fcu?.vs_fpm || 0;
        this.onDispatch("fcu.vs", { active: true, value: cur + dir * 100 });
      },
    });
    this._kAppr = new KorryButton(g, {
      x: 600,
      y: 158,
      w: 44,
      h: 32,
      fcuBars: true,
      bottomBoxed: false,
      onPress: () => this.onDispatch("fcu.appr", {}),
    });

    this.svg.appendChild(g);
  }

  _drawRoundFcuBtn(parent, cx, cy, labelLines, onClick) {
    const g = svgEl("g", { class: "svg-control", transform: `translate(${cx}, ${cy})` });
    g.appendChild(svgEl("circle", { cx: 0, cy: 0, r: 12.5, fill: "#0e1217", stroke: "#ffd166", "stroke-width": 1.3 }));
    labelLines.forEach((ln, idx) => {
      g.appendChild(svgEl("text", { x: 0, y: 24 + idx * 10.5, fill: "#f0f4f8", "font-size": 7.5, "font-weight": "700", "text-anchor": "middle" }, ln));
    });
    if (onClick) g.addEventListener("click", onClick);
    parent.appendChild(g);
  }

  _buildPushPullKnob(parent, { cx, cy, triangle, onPush, onPull, onStep }) {
    const g = svgEl("g", { class: "svg-control", transform: `translate(${cx}, ${cy})` });
    // Outer cream/gold ring + dark step collar (click left/right half of outer collar steps -/+)
    g.appendChild(svgEl("circle", { cx: 0, cy: 0, r: 24, fill: "#232b34", stroke: "#ffd166", "stroke-width": 1.5 }));
    // Fluted light-grey Airbus knob cap (click center = PUSH managed, right-click = PULL selected)
    g.appendChild(svgEl("circle", { cx: 0, cy: 0, r: 15, fill: "#cfd8e2", stroke: "#586776", "stroke-width": 1.3 }));
    if (triangle) {
      g.appendChild(svgEl("polygon", {
        points: "0,-7 6.5,5 -6.5,5",
        fill: "none",
        stroke: "#244c7a",
        "stroke-width": 1.6,
      }));
    } else {
      g.appendChild(svgEl("circle", { cx: 0, cy: 0, r: 10, fill: "#dce4ec", stroke: "#9aa6b2", "stroke-width": 0.9 }));
    }

    g.addEventListener("click", (ev) => {
      ev.stopPropagation();
      const pt = this.svg.createSVGPoint();
      pt.x = ev.clientX;
      pt.y = ev.clientY;
      const loc = pt.matrixTransform(g.getScreenCTM().inverse());
      const dist = Math.hypot(loc.x, loc.y);
      if (dist <= 15) {
        if (onPush) onPush();
      } else if (onStep) {
        onStep(loc.x < 0 ? -1 : 1);
      }
    });
    g.addEventListener("contextmenu", (ev) => {
      ev.preventDefault();
      if (onPull) onPull();
    });
    g.addEventListener("wheel", (ev) => {
      ev.preventDefault();
      if (onStep) onStep(ev.deltaY < 0 ? 1 : -1);
    }, { passive: false });

    parent.appendChild(g);
  }

  // ===========================================================================
  // CAPTAIN & CENTER MAIN INSTRUMENT PANEL (MIP)
  // ===========================================================================
  _buildMipDeck() {
    // Main Captain + Center MIP panel plate (#4d5b68 / #586878 matching mainpanel.jpg)
    this.svg.appendChild(svgEl("rect", {
      x: 10,
      y: 232,
      width: 1660,
      height: 738,
      fill: "#556474",
      stroke: "#1b2128",
      "stroke-width": 2,
    }));

    // 1. Far-Left Captain Lighting / Speaker / GPWS Subpanel (x=18..184, y=242..616)
    const leftSide = svgEl("g", { transform: "translate(18, 242)" });
    leftSide.appendChild(svgEl("rect", { x: 0, y: 0, width: 166, height: 374, fill: "#4d5b68", stroke: "#2b3540", "stroke-width": 1.4 }));
    drawPanelLabel(leftSide, 42, 62, "LOUDSPEAKER", { size: 7 });
    leftSide.appendChild(svgEl("circle", { cx: 42, cy: 84, r: 13, fill: "#cfd8e2", stroke: "#2b3540", "stroke-width": 1.2 }));
    drawPanelLabel(leftSide, 124, 62, "PFD / ND", { size: 7 });
    leftSide.appendChild(svgEl("circle", { cx: 124, cy: 84, r: 13, fill: "#cfd8e2", stroke: "#2b3540", "stroke-width": 1.2 }));
    this._kGpws = new KorryButton(leftSide, {
      x: 108,
      y: 12,
      w: 40,
      h: 34,
      bottomBoxed: false,
    });
    leftSide.appendChild(svgEl("line", { x1: 12, y1: 132, x2: 154, y2: 132, stroke: "#2c3640", "stroke-width": 1.2 }));
    drawPanelLabel(leftSide, 83, 156, "CONSOLE / FLOOR", { size: 7.2 });
    new ToggleSwitch(leftSide, {
      x: 83,
      y: 192,
      positions: [
        { value: "BRT", label: "BRT" },
        { value: "DIM", label: "DIM" },
        { value: "OFF", label: "OFF" },
      ],
      initialIndex: 1,
      labelSide: "right",
    });
    this.svg.appendChild(leftSide);

    // 2. Captain PFD & ND Heavy Bezels (x=194 & x=572, y=242, 368x368)
    this._drawDuBezel(194, 242, 368, 368, "PFD 1");
    this._drawDuBezel(572, 242, 368, 368, "ND 1");

    // Sculpted Captain Knee / Sliding Table Recess below PFD & ND (matching mainpanel.jpg)
    const kneeG = svgEl("g", { transform: "translate(18, 626)" });
    kneeG.appendChild(svgEl("rect", { x: 0, y: 0, width: 922, height: 332, fill: "#485664", stroke: "#26303a", "stroke-width": 1.5 }));
    kneeG.appendChild(svgEl("rect", { x: 140, y: 58, width: 680, height: 30, rx: 4, fill: "#14191f", stroke: "#0b0e12", "stroke-width": 2 }));
    kneeG.appendChild(svgEl("polygon", {
      points: "180,92 780,92 750,318 210,318",
      fill: "#181e25",
      stroke: "#0d1116",
      "stroke-width": 2,
    }));
    this.svg.appendChild(kneeG);

    // 3. Standby Column between ND & E/WD (x=948..1118, y=242..958)
    this._buildStandbyColumn(948, 242, 170, 716);

    // 4. Center ECAM Bezels: Upper E/WD (x=1126, y=242, 340x340) & Lower SD (x=1126, y=596, 340x340)
    this._drawDuBezel(1126, 242, 340, 340, "E/WD");
    this._drawDuBezel(1126, 596, 340, 340, "SD");

    // 5. Right Center Gear, Autobrake, Clock & Brake Pressure Column (x=1474..1662, y=242..958)
    this._buildGearAndClockColumn(1474, 242, 188, 716);
  }

  _drawDuBezel(x, y, w, h, tag) {
    const g = svgEl("g", { transform: `translate(${x}, ${y})` });
    g.appendChild(svgEl("rect", { x: 0, y: 0, width: w, height: h, rx: 4, fill: "#1e242b", stroke: "#0e1217", "stroke-width": 2 }));
    g.appendChild(svgEl("rect", { x: 8, y: 8, width: w - 16, height: h - 16, fill: "#12171d", stroke: "#313c48", "stroke-width": 1.2 }));
    drawPanelScrew(g, 12, h - 6, 3.5);
    drawPanelScrew(g, w - 12, h - 6, 3.5);
    g.appendChild(svgEl("title", {}, tag));
    this.svg.appendChild(g);
  }

  _buildStandbyColumn(x, y, w, h) {
    const g = svgEl("g", { transform: `translate(${x}, ${y})` });
    g.appendChild(svgEl("rect", { x: 0, y: 0, width: w, height: h, fill: "#4d5b68", stroke: "#2b3540", "stroke-width": 1.4 }));

    // Speed Placard Table at top (exact match to mainpanel.jpg)
    g.appendChild(svgEl("rect", { x: 34, y: 12, width: 124, height: 96, fill: "#3c4854", stroke: "#6c7c8c", "stroke-width": 1 }));
    const placards = [
      "MAX FLAP SPEEDS",
      "FULL    177 KT",
      "3       185 KT",
      "2       200 KT",
      "1+F     215 KT",
      "1       230 KT",
      "VLE 280KT / M.67",
    ];
    placards.forEach((ln, idx) => {
      g.appendChild(svgEl("text", {
        x: 96,
        y: 25 + idx * 12.5,
        fill: idx === 0 ? "#00e5ff" : "#dce5ee",
        "font-size": 7.4,
        "font-weight": "700",
        "text-anchor": "middle",
      }, ln));
    });

    // TERR ON ND Korry on left side
    this._kTerrNd = new KorryButton(g, {
      x: 8,
      y: 186,
      w: 40,
      h: 40,
      labelLines: ["TERR", "ON ND"],
      bottomBoxed: false,
      onPress: () => {
        this._terrOnNd = !this._terrOnNd;
      },
    });

    // ISIS Standby Horizon Instrument (x=56, y=132, w=106, h=114)
    const isis = svgEl("g", { transform: "translate(56, 132)" });
    isis.appendChild(svgEl("rect", { x: 0, y: 0, width: 106, height: 114, rx: 4, fill: "#1b222a", stroke: "#0d1116", "stroke-width": 1.6 }));
    isis.appendChild(svgEl("rect", { x: 14, y: 16, width: 78, height: 78, fill: "#05070a", stroke: "#384450", "stroke-width": 1 }));
    this._isisScreen = svgEl("g", { display: "none" });
    this._isisScreen.appendChild(svgEl("rect", { x: 15, y: 17, width: 76, height: 38, fill: "#0074c8" }));
    this._isisScreen.appendChild(svgEl("rect", { x: 15, y: 55, width: 76, height: 38, fill: "#7a4922" }));
    this._isisScreen.appendChild(svgEl("line", { x1: 15, y1: 55, x2: 91, y2: 55, stroke: "#f0f4f8", "stroke-width": 1.4 }));
    this._isisScreen.appendChild(svgEl("line", { x1: 34, y1: 55, x2: 72, y2: 55, stroke: "#ffdd00", "stroke-width": 2.2 }));
    this._isisAltTxt = svgEl("text", { x: 53, y: 27, fill: "#00e5ff", "font-size": 8.5, "font-weight": "700", "text-anchor": "middle" }, "1013");
    this._isisIasTxt = svgEl("text", { x: 53, y: 88, fill: "#00ff41", "font-size": 8.5, "font-weight": "700", "text-anchor": "middle" }, "0 KT");
    this._isisScreen.appendChild(this._isisAltTxt);
    this._isisScreen.appendChild(this._isisIasTxt);
    isis.appendChild(this._isisScreen);
    isis.appendChild(svgEl("circle", { cx: 96, cy: 104, r: 7, fill: "#cfd8e2", stroke: "#2b3540", "stroke-width": 1 }));
    g.appendChild(isis);

    // DDRMI (Digital Distance & Radio Magnetic Indicator, x=48, y=268, w=114, h=144)
    const ddrmi = svgEl("g", { transform: "translate(48, 268)" });
    ddrmi.appendChild(svgEl("rect", { x: 0, y: 0, width: 114, height: 144, rx: 5, fill: "#171d24", stroke: "#0c0f13", "stroke-width": 1.6 }));
    // Dual DME digital windows at top
    ddrmi.appendChild(svgEl("rect", { x: 10, y: 10, width: 42, height: 18, fill: "#05070a", stroke: "#384450", "stroke-width": 1 }));
    ddrmi.appendChild(svgEl("rect", { x: 62, y: 10, width: 42, height: 18, fill: "#05070a", stroke: "#384450", "stroke-width": 1 }));
    this._dme1Txt = svgEl("text", { x: 31, y: 23, fill: "#ffd166", "font-size": 9.5, "font-weight": "700", "text-anchor": "middle" }, "---");
    this._dme2Txt = svgEl("text", { x: 83, y: 23, fill: "#ffd166", "font-size": 9.5, "font-weight": "700", "text-anchor": "middle" }, "---");
    ddrmi.appendChild(this._dme1Txt);
    ddrmi.appendChild(this._dme2Txt);

    // Compass Rose Dial
    ddrmi.appendChild(svgEl("circle", { cx: 57, cy: 86, r: 44, fill: "#0b0e12", stroke: "#586776", "stroke-width": 1.4 }));
    this._ddrmiRose = svgEl("g", { transform: "translate(57, 86)" });
    for (let deg = 0; deg < 360; deg += 30) {
      const rad = ((deg - 90) * Math.PI) / 180;
      this._ddrmiRose.appendChild(svgEl("line", {
        x1: (Math.cos(rad) * 36).toFixed(1),
        y1: (Math.sin(rad) * 36).toFixed(1),
        x2: (Math.cos(rad) * 42).toFixed(1),
        y2: (Math.sin(rad) * 42).toFixed(1),
        stroke: "#f0f4f8",
        "stroke-width": 1.2,
      }));
      const lbl = deg === 0 ? "N" : (deg === 90 ? "E" : (deg === 180 ? "S" : (deg === 270 ? "W" : String(deg / 10))));
      this._ddrmiRose.appendChild(svgEl("text", {
        x: (Math.cos(rad) * 28).toFixed(1),
        y: (Math.sin(rad) * 28 + 3).toFixed(1),
        fill: "#f0f4f8",
        "font-size": 7.5,
        "font-weight": "700",
        "text-anchor": "middle",
      }, lbl));
    }
    ddrmi.appendChild(this._ddrmiRose);
    // Fixed VOR needle
    ddrmi.appendChild(svgEl("line", { x1: 57, y1: 52, x2: 57, y2: 120, stroke: "#ffd166", "stroke-width": 1.6 }));
    g.appendChild(ddrmi);

    this.svg.appendChild(g);
  }

  _buildGearAndClockColumn(x, y, w, h) {
    const g = svgEl("g", { transform: `translate(${x}, ${y})` });
    g.appendChild(svgEl("rect", { x: 0, y: 0, width: w, height: h, fill: "#4d5b68", stroke: "#2b3540", "stroke-width": 1.4 }));

    // 1. LDG GEAR Indicator Lights (L, N, R UNLK / Green Triangles)
    drawPanelLabel(g, 64, 16, "LDG GEAR", { size: 8.5 });
    this._gearLights = [];
    for (let i = 0; i < 3; i++) {
      const lx = 14 + i * 34;
      const ly = 24;
      g.appendChild(svgEl("rect", { x: lx, y: ly, width: 30, height: 34, fill: "#0d1014", stroke: "#2c3640", "stroke-width": 1.1 }));
      const unlk = svgEl("text", { x: lx + 15, y: ly + 11, fill: "#281618", "font-size": 7, "font-weight": "700", "text-anchor": "middle" }, "UNLK");
      const tri = svgEl("polygon", {
        points: `${lx + 7},${ly + 17} ${lx + 23},${ly + 17} ${lx + 15},${ly + 30}`,
        fill: "none",
        stroke: "#1d2e24",
        "stroke-width": 2,
      });
      g.appendChild(unlk);
      g.appendChild(tri);
      this._gearLights.push({ unlk, tri });
    }

    // 2. AUTO / BRK Korrys (LO, MED, MAX) + A/SKID & N/W STRG switch
    drawPanelLabel(g, 64, 70, "AUTO / BRK", { size: 8.2 });
    this._abBtns = new Map();
    ["LO", "MED", "MAX"].forEach((mode, idx) => {
      const btn = new KorryButton(g, {
        x: 12 + idx * 36,
        y: 92,
        w: 32,
        h: 34,
        label: mode,
        bottomBoxed: false,
        onPress: () => {
          const cur = this.snapshot?.bus?.flight?.autobrake || "OFF";
          this.onDispatch("flight.autobrake", { mode: cur === mode ? "OFF" : mode });
        },
      });
      this._abBtns.set(mode, btn);
    });

    drawPanelLabel(g, 156, 48, "A/SKID &", { size: 6.8 });
    drawPanelLabel(g, 156, 58, "N/W STRG", { size: 6.8 });
    new ToggleSwitch(g, {
      x: 156,
      y: 92,
      positions: [
        { value: true, label: "ON" },
        { value: false, label: "OFF" },
      ],
      initialIndex: 0,
    });

    // 3. Digital Cockpit Clock (CHR / UTC / ET)
    const clk = svgEl("g", { transform: "translate(14, 154)" });
    clk.appendChild(svgEl("rect", { x: 0, y: 0, width: 112, height: 122, rx: 4, fill: "#28323c", stroke: "#14191f", "stroke-width": 1.5 }));
    clk.appendChild(svgEl("rect", { x: 16, y: 10, width: 80, height: 102, fill: "#05070a", stroke: "#485563", "stroke-width": 1 }));
    drawPanelLabel(clk, 56, 22, "CHR", { size: 7.4, color: "#dce5ee" });
    this._clkChrTxt = svgEl("text", { x: 56, y: 38, fill: "#ffd166", "font-size": 12, "font-weight": "700", "text-anchor": "middle" }, "00:00");
    drawPanelLabel(clk, 56, 55, "UTC", { size: 7.4, color: "#dce5ee" });
    this._clkUtcTxt = svgEl("text", { x: 56, y: 71, fill: "#ffd166", "font-size": 12, "font-weight": "700", "text-anchor": "middle" }, "12:00:00");
    drawPanelLabel(clk, 56, 88, "ET", { size: 7.4, color: "#dce5ee" });
    this._clkEtTxt = svgEl("text", { x: 56, y: 104, fill: "#ffd166", "font-size": 12, "font-weight": "700", "text-anchor": "middle" }, "00:00");
    clk.appendChild(this._clkChrTxt);
    clk.appendChild(this._clkUtcTxt);
    clk.appendChild(this._clkEtTxt);
    g.appendChild(clk);

    // 4. Landing Gear Lever (UP / DOWN wheeled handle)
    const gearSlot = svgEl("g", { class: "svg-control", transform: "translate(24, 304)" });
    drawPanelLabel(gearSlot, 24, 0, "UP", { size: 8.5 });
    drawPanelLabel(gearSlot, 24, 154, "DOWN", { size: 8.5 });
    gearSlot.appendChild(svgEl("rect", { x: 14, y: 12, width: 20, height: 126, rx: 5, fill: "#0d1116", stroke: "#2c3640", "stroke-width": 1.4 }));

    this._gearLeverKnob = svgEl("g", { transform: "translate(24, 118)" });
    this._gearLeverKnob.appendChild(svgEl("rect", { x: -5, y: -22, width: 10, height: 26, fill: "#b91c1c", stroke: "#222", "stroke-width": 1 }));
    // Tire-shaped ridged wheel knob
    this._gearLeverKnob.appendChild(svgEl("circle", { cx: 0, cy: 0, r: 17, fill: "#cfd8e2", stroke: "#181e24", "stroke-width": 2 }));
    this._gearLeverKnob.appendChild(svgEl("circle", { cx: 0, cy: 0, r: 9, fill: "#485563", stroke: "#181e24", "stroke-width": 1.2 }));
    gearSlot.appendChild(this._gearLeverKnob);
    gearSlot.addEventListener("click", () => {
      const curDown = Boolean(this.snapshot?.bus?.flight?.gear_down);
      this.onDispatch("flight.gear", { down: !curDown });
    });
    g.appendChild(gearSlot);

    // 5. Triple Brake / Accumulator Pressure Gauge (BRAKES & ACCU PRESS)
    const brkG = svgEl("g", { transform: "translate(134, 392)" });
    drawPanelLabel(brkG, 0, -46, "BRAKES & ACCU PRESS", { size: 6.8 });
    brkG.appendChild(svgEl("circle", { cx: 0, cy: 0, r: 40, fill: "#0e1217", stroke: "#28323c", "stroke-width": 2 }));
    brkG.appendChild(svgEl("text", { x: 0, y: 28, fill: "#dce5ee", "font-size": 6.8, "font-weight": "700", "text-anchor": "middle" }, "PSI x1000"));
    // Green normal accumulator band + needles
    brkG.appendChild(svgEl("path", { d: "M -24,-14 A 28,28 0 0 1 24,-14", fill: "none", stroke: "#00ff41", "stroke-width": 2.2 }));
    brkG.appendChild(svgEl("line", { x1: 0, y1: -4, x2: 18, y2: -18, stroke: "#f0f4f8", "stroke-width": 1.6 }));
    brkG.appendChild(svgEl("line", { x1: -12, y1: 6, x2: -24, y2: -4, stroke: "#f0f4f8", "stroke-width": 1.4 }));
    brkG.appendChild(svgEl("line", { x1: 12, y1: 6, x2: 24, y2: -4, stroke: "#f0f4f8", "stroke-width": 1.4 }));
    g.appendChild(brkG);

    this.svg.appendChild(g);
  }

  _mountDisplayCanvases() {
    const mkHost = (x, y, w, h) => {
      const el = document.createElement("div");
      el.style.position = "absolute";
      el.style.left = `${x}px`;
      el.style.top = `${y}px`;
      el.style.width = `${w}px`;
      el.style.height = `${h}px`;
      this.container.appendChild(el);
      return el;
    };

    this.pfd = new PfdCanvas(mkHost(208, 256, 340, 340));
    this.nd = new NdCanvas(mkHost(586, 256, 340, 340), { onQueryNearby: this.onQueryNearby });
    this.ewd = new EwdCanvas(mkHost(1140, 256, 312, 312));
    this.sd = new SdCanvas(mkHost(1140, 610, 312, 312));
  }

  // ===========================================================================
  // 10Hz SNAPSHOT UPDATE
  // ===========================================================================
  update(snapshot) {
    if (!snapshot || !snapshot.bus) return;
    this.snapshot = snapshot;
    const { bus, nav } = snapshot;
    const el = bus.elec;
    const duLit = el.du_powered;
    const dcLit = el.dc_bat_bus || el.dc_ess || duLit;

    this.pfd.setSnapshot(snapshot);
    this.nd.setSnapshot(snapshot);
    this.ewd.setSnapshot(snapshot);
    this.sd.setSnapshot(snapshot);

    // Master Warning / Master Caution / Side Stick Priority
    this._kAutoland.setState({ topText: "AUTO", topColor: "RED", topOn: false, botText: "LAND", botColor: "RED", botOn: false, powered: dcLit });
    this._kMasterWarn.setState({
      topText: "MASTER",
      topColor: "RED",
      topOn: bus.ecam.master_warn,
      botText: "WARN",
      botColor: "RED",
      botOn: bus.ecam.master_warn,
      powered: dcLit,
    });
    this._kMasterCaut.setState({
      topText: "MASTER",
      topColor: "AMBER",
      topOn: bus.ecam.master_caut,
      botText: "CAUT",
      botColor: "AMBER",
      botOn: bus.ecam.master_caut,
      powered: dcLit,
    });
    this._kStickPrio.setState({ botText: "CAPT", botColor: "GREEN", botOn: false, powered: dcLit });
    this._kFoStickPrio.setState({ botText: "F/O", botColor: "GREEN", botOn: false, powered: dcLit });

    // EFIS Baro & Buttons
    const efis = bus.efis;
    if (duLit) {
      this._efisQnhLbl.textContent = efis.baro_std ? "" : "QNH";
      this._efisBaroTxt.textContent = efis.baro_std ? "Std" : String(efis.baro_hpa);
    } else {
      this._efisQnhLbl.textContent = "";
      this._efisBaroTxt.textContent = "";
    }

    this._kFd.setState({ topColor: "GREEN", topOn: bus.fcu.fd1, botText: "FD", botColor: "WHITE", botOn: true, powered: duLit });
    this._kLs.setState({ topColor: "GREEN", topOn: bus.fcu.ls1, botText: "LS", botColor: "WHITE", botOn: true, powered: duLit });

    for (const [key, item] of this._efisOvBtns.entries()) {
      item.btn.setState({
        topColor: "GREEN",
        topOn: Boolean(efis[key]),
        botText: item.label,
        botColor: "WHITE",
        botOn: true,
        powered: duLit,
      });
    }
    this._efisModeRot.setValue(efis.nd_mode);
    this._efisRangeRot.setValue(efis.nd_range_nm);

    const v1x = efis.vor_adf_1 === "ADF" ? -5 : (efis.vor_adf_1 === "VOR" ? 5 : 0);
    const v2x = efis.vor_adf_2 === "ADF" ? -5 : (efis.vor_adf_2 === "VOR" ? 5 : 0);
    this._vorSw1.setAttribute("cx", String(v1x));
    this._vorSw2.setAttribute("cx", String(v2x));

    // FCU LCD & Buttons
    const fcu = bus.fcu;
    this._fcuLcdGroup.setAttribute("display", duLit ? "inline" : "none");
    if (duLit) {
      this._fcuSpdTxt.textContent = fcu.spd_managed ? "---" : String(fcu.spd_kt).padStart(3, "0");
      this._fcuSpdDot.setAttribute("display", fcu.spd_managed ? "inline" : "none");

      this._fcuHdgTxt.textContent = fcu.hdg_managed ? "---" : String(fcu.hdg_deg).padStart(3, "0");
      this._fcuHdgDot.setAttribute("display", fcu.hdg_managed ? "inline" : "none");

      this._fcuAltTxt.textContent = String(fcu.alt_ft).padStart(5, "0");
      this._fcuAltDot.setAttribute("display", fcu.alt_managed ? "inline" : "none");

      if (fcu.vs_active) {
        const sign = fcu.vs_fpm >= 0 ? "+" : "-";
        const hund = String(Math.round(Math.abs(fcu.vs_fpm) / 100)).padStart(2, "0");
        this._fcuVsTxt.textContent = `${sign}${hund}oo`;
      } else {
        this._fcuVsTxt.textContent = "-----";
      }
    }

    this._kLoc.setState({ topColor: "GREEN", topOn: fcu.loc, botText: "LOC", botColor: "WHITE", botOn: true, powered: duLit });
    this._kAp1.setState({ topColor: "GREEN", topOn: fcu.ap1, botText: "AP 1", botColor: "WHITE", botOn: true, powered: duLit });
    this._kAp2.setState({ topColor: "GREEN", topOn: fcu.ap2, botText: "AP 2", botColor: "WHITE", botOn: true, powered: duLit });
    this._kAthr.setState({ topColor: "GREEN", topOn: fcu.athr, botText: "A/THR", botColor: "WHITE", botOn: true, powered: duLit });
    this._kExped.setState({ topColor: "GREEN", topOn: fcu.exped, botText: "EXPED", botColor: "WHITE", botOn: true, powered: duLit });
    this._kAppr.setState({ topColor: "GREEN", topOn: fcu.appr, botText: "APPR", botColor: "WHITE", botOn: true, powered: duLit });

    // ISIS & DDRMI Standby Instruments (powered by DC ESS / AC ESS)
    this._isisScreen.setAttribute("display", dcLit ? "inline" : "none");
    if (dcLit) {
      this._isisAltTxt.textContent = `${Math.round(bus.flight.alt_ft)} FT`;
      this._isisIasTxt.textContent = `${Math.round(bus.flight.ias_kt)} KT`;
      this._dme1Txt.textContent = nav.total_distance_nm > 0 ? nav.total_distance_nm.toFixed(0) : "---";
      this._dme2Txt.textContent = bus.flight.dist_to_active_nm > 0 ? bus.flight.dist_to_active_nm.toFixed(1) : "---";
      this._ddrmiRose.setAttribute("transform", `translate(57, 86) rotate(${-bus.flight.hdg_deg})`);
    } else {
      this._dme1Txt.textContent = "";
      this._dme2Txt.textContent = "";
    }

    this._kTerrNd.setState({ botText: "ON", botColor: "CYAN", botOn: this._terrOnNd, powered: duLit });
    this._kGpws.setState({ topText: "PULL", topColor: "RED", topOn: false, botText: "GPWS", botColor: "AMBER", botOn: false, powered: dcLit });

    // Landing Gear Lights & Lever
    const gPos = bus.flight.gear_pos_pct;
    const isDownLocked = dcLit && gPos >= 99;
    const isTransit = dcLit && gPos > 1 && gPos < 99;
    for (const gl of this._gearLights) {
      gl.unlk.setAttribute("fill", isTransit ? "#ff2a2a" : "#281618");
      gl.tri.setAttribute("stroke", isDownLocked ? "#00ff41" : "#1d2e24");
    }
    this._gearLeverKnob.setAttribute("transform", `translate(24, ${bus.flight.gear_down ? 118 : 26})`);

    // Autobrake Korrys
    for (const [mode, btn] of this._abBtns.entries()) {
      const sel = bus.flight.autobrake === mode;
      const decel = sel && bus.flight.on_ground && bus.flight.ias_kt > 45 && bus.engines.eng1.detent === "REV";
      btn.setState({
        topText: "DECEL",
        topColor: "GREEN",
        topOn: decel,
        botText: "ON",
        botColor: "CYAN",
        botOn: sel,
        latched: sel,
        powered: dcLit,
      });
    }

    // Digital Clock
    if (dcLit) {
      const simS = Math.floor(bus.sim_time_s || 0);
      const chrS = Math.floor(this._chronoElapsed);
      const utcH = String((12 + Math.floor(simS / 3600)) % 24).padStart(2, "0");
      const utcM = String(Math.floor((simS % 3600) / 60)).padStart(2, "0");
      const utcSec = String(simS % 60).padStart(2, "0");
      this._clkChrTxt.textContent = `${String(Math.floor(chrS / 60)).padStart(2, "0")}:${String(chrS % 60).padStart(2, "0")}`;
      this._clkUtcTxt.textContent = `${utcH}:${utcM}:${utcSec}`;
      this._clkEtTxt.textContent = `${String(Math.floor(simS / 60)).padStart(2, "0")}:${String(simS % 60).padStart(2, "0")}`;
    } else {
      this._clkChrTxt.textContent = "";
      this._clkUtcTxt.textContent = "";
      this._clkEtTxt.textContent = "";
    }
  }
}
