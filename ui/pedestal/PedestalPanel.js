/**
 * PedestalPanel — Exact Airbus A320 Center Pedestal at fixed SVG coordinates (viewBox 0 0 1120 1500).
 *
 * Faithfully reproduces the stepped A320 pedestal silhouette and subpanel geometry from
 * `docs/references/pedestal.jpg`:
 * - Left & Right MCDUs (wired to `fms.py` + keyboard input when focused/active)
 * - Center SWITCHING (ATT HDG, AIR DATA, EIS DMC, ECAM/ND XFR) + ECP (ECAM Control Panel)
 * - Left & Right RMP (ACTIVE <-> STBY/CRS) + ACP + FLOOD/INTEG LT + WX RADAR + ATC Transponder
 * - Center Thrust Quadrant (Pitch Trim Wheels + REV/IDLE/CL/FLX/TOGA levers + A/THR disconnect)
 * - ENG Master 1 & 2 switches + ENG MODE (CRANK / NORM / IGN START) + FIRE/FAULT lights
 * - Aft stepped section: SPEED BRAKE (GND SPLRS ARMED / RET / 1/2 / FULL), RUD TRIM, FLAPS (0..FULL),
 *   PARKING BRK handle, and cockpit printer bay.
 */

import { svgEl, drawSubpanelPlate, drawPanelScrew, drawPanelLabel } from "../components/svg.js";
import { RotarySelector } from "../components/RotarySelector.js";
import { McduUnit } from "./McduUnit.js";

const SD_KEYS_ROW1 = [
  { code: "ENG", label: "ENG" },
  { code: "BLEED", label: "BLEED" },
  { code: "PRESS", label: "PRESS" },
  { code: "ELEC", label: "ELEC" },
  { code: "HYD", label: "HYD" },
  { code: "FUEL", label: "FUEL" },
];

const SD_KEYS_ROW2 = [
  { code: "APU", label: "APU" },
  { code: "COND", label: "COND" },
  { code: "DOOR", label: "DOOR" },
  { code: "WHEEL", label: "WHEEL" },
  { code: "FCTL", label: "F/CTL" },
  { code: "ALL", label: "ALL" },
];

const ALL_CYCLE = ["ENG", "BLEED", "PRESS", "ELEC", "HYD", "FUEL", "APU", "COND", "DOOR", "WHEEL", "FCTL", "STS"];

const DETENT_Y_MAP = {
  TOGA: 52,
  FLX: 102,
  CL: 162,
  IDLE: 244,
  REV: 304,
};

export class PedestalPanel {
  constructor(hostEl, { onDispatch, onOpenSimbrief = null }) {
    this.hostEl = hostEl;
    this.onDispatch = onDispatch;
    this.onOpenSimbrief = onOpenSimbrief;
    this._allIdx = 0;

    // Local radio & transponder UI state (interactive on pedestal)
    this._rmp1 = { active: "118.10", stby: "129.30" };
    this._rmp2 = { active: "126.15", stby: "118.02" };
    this._sqwk = "4526";
    this._identLit = false;

    this.svg = svgEl("svg", {
      viewBox: "0 0 1120 1500",
      width: "1120",
      height: "1500",
      style: "display:block; background:#11151a;",
    });

    this._buildSilhouette();
    this._buildUpperRow();
    this._buildMidStacksAndQuadrant();
    this._buildAftSection();

    this.hostEl.innerHTML = "";
    this.hostEl.appendChild(this.svg);
  }

  _buildSilhouette() {
    // Stepped A320 pedestal outer metallic housing matching docs/references/pedestal.jpg
    const outerPath = [
      "M 22,12",
      "L 1098,12",
      "Q 1110,12 1110,24",
      "L 1110,1066",
      "Q 1110,1082 1094,1082",
      "L 972,1082",
      "L 972,1478",
      "Q 972,1492 958,1492",
      "L 162,1492",
      "Q 148,1492 148,1478",
      "L 148,1082",
      "L 26,1082",
      "Q 10,1082 10,1066",
      "L 10,24",
      "Q 10,12 22,12 Z",
    ].join(" ");

    this.svg.appendChild(svgEl("path", {
      d: outerPath,
      fill: "#5b6a79",
      stroke: "#1f262e",
      "stroke-width": 4,
    }));

    // Inner recessed chassis bed
    const innerPath = [
      "M 30,20",
      "L 1090,20",
      "L 1090,1072",
      "L 960,1072",
      "L 960,1482",
      "L 160,1482",
      "L 160,1072",
      "L 30,1072 Z",
    ].join(" ");
    this.svg.appendChild(svgEl("path", {
      d: innerPath,
      fill: "#333e49",
      stroke: "#20272f",
      "stroke-width": 2,
    }));
  }

  // ===========================================================================
  // UPPER ROW: MCDU 1 | SWITCHING + ECP + BLANK | MCDU 2
  // ===========================================================================
  _buildUpperRow() {
    this.mcdu1 = new McduUnit(this.svg, {
      x: 36,
      y: 24,
      onDispatch: this.onDispatch,
      onInitRequest: this.onOpenSimbrief,
    });

    this.mcdu2 = new McduUnit(this.svg, {
      x: 734,
      y: 24,
      onDispatch: this.onDispatch,
      onInitRequest: this.onOpenSimbrief,
    });

    // SWITCHING Panel (x=394, y=24, w=332, h=140)
    const swPlate = drawSubpanelPlate(this.svg, {
      x: 394,
      y: 24,
      w: 332,
      h: 140,
      title: "SWITCHING",
      fill: "#5b6b7a",
    });

    const swSpecs = [
      { title: "ATT HDG", left: "CAPT 3", right: "F/O 3", x: 48 },
      { title: "AIR DATA", left: "CAPT 3", right: "F/O 3", x: 127 },
      { title: "EIS DMC", left: "CAPT 3", right: "F/O 3", x: 205 },
      { title: "ECAM / ND XFR", left: "CAPT", right: "F/O", x: 284 },
    ];
    for (const sp of swSpecs) {
      drawPanelLabel(swPlate, sp.x, 42, sp.title, { size: 7.4 });
      new RotarySelector(swPlate, {
        x: sp.x,
        y: 98,
        radius: 14.5,
        labelRadius: 29,
        labelFontSize: 5.8,
        centerLabels: true,
        knobStyle: "fcu",
        positions: [
          { value: "CAPT", label: sp.left, angleDeg: -46 },
          { value: "NORM", label: "NORM", angleDeg: 0 },
          { value: "FO", label: sp.right, angleDeg: 46 },
        ],
        initialIndex: 1,
      });
    }

    // ECAM Control Panel (ECP) (x=394, y=168, w=332, h=188)
    const ecpPlate = drawSubpanelPlate(this.svg, {
      x: 394,
      y: 168,
      w: 332,
      h: 188,
      title: "",
      fill: "#5b6b7a",
    });

    // Vertical divider separating Display Brightness knobs from ECP keys
    ecpPlate.appendChild(svgEl("line", { x1: 86, y1: 12, x2: 86, y2: 176, stroke: "#dce5ee", "stroke-width": 1.1 }));
    drawPanelLabel(ecpPlate, 45, 22, "ECAM", { size: 9.5 });
    drawPanelLabel(ecpPlate, 45, 38, "UPPER DISPLAY", { size: 7 });
    this._drawBrightKnob(ecpPlate, 45, 68);
    drawPanelLabel(ecpPlate, 45, 112, "LOWER DISPLAY", { size: 7 });
    this._drawBrightKnob(ecpPlate, 45, 142);

    // ECP Top Row: T.O CONFIG & EMER CANC
    this._ecpBtns = new Map();
    this._makeEcpKey(ecpPlate, {
      x: 134,
      y: 20,
      w: 44,
      h: 26,
      lines: ["T.O", "CONFIG"],
      hasLed: false,
      onClick: () => this.onDispatch("flight.to_config_test", {}),
    });

    // Red-guarded EMER CANC button
    const emerG = svgEl("g", { class: "svg-control", transform: "translate(232, 20)" });
    emerG.appendChild(svgEl("rect", { x: 0, y: 0, width: 44, height: 26, fill: "#8f191d", stroke: "#ff4d4d", "stroke-width": 1.4 }));
    emerG.appendChild(svgEl("text", { x: 22, y: 11, fill: "#ffffff", "font-size": 7, "font-weight": "700", "text-anchor": "middle" }, "EMER"));
    emerG.appendChild(svgEl("text", { x: 22, y: 21, fill: "#ffffff", "font-size": 7, "font-weight": "700", "text-anchor": "middle" }, "CANC"));
    emerG.addEventListener("click", () => this.onDispatch("ecam.master_caut_ack", {}));
    ecpPlate.appendChild(emerG);

    // ECP Synoptic Rows 1 & 2
    SD_KEYS_ROW1.forEach((k, idx) => {
      const btn = this._makeEcpKey(ecpPlate, {
        x: 94 + idx * 38,
        y: 62,
        w: 34,
        h: 26,
        lines: [k.label],
        hasLed: true,
        onClick: () => this.onDispatch("ecam.sd_page", { page: k.code }),
      });
      this._ecpBtns.set(k.code, btn);
    });

    SD_KEYS_ROW2.forEach((k, idx) => {
      const btn = this._makeEcpKey(ecpPlate, {
        x: 94 + idx * 38,
        y: 98,
        w: 34,
        h: 26,
        lines: [k.label],
        hasLed: k.code !== "ALL",
        onClick: () => {
          if (k.code === "ALL") {
            this._allIdx = (this._allIdx + 1) % ALL_CYCLE.length;
            this.onDispatch("ecam.sd_page", { page: ALL_CYCLE[this._allIdx] });
          } else {
            this.onDispatch("ecam.sd_page", { page: k.code });
          }
        },
      });
      if (k.code !== "ALL") {
        this._ecpBtns.set(k.code, btn);
      }
    });

    // ECP Bottom Row: CLR | STS | RCL | CLR
    this._ecpClrLeft = this._makeEcpKey(ecpPlate, {
      x: 94,
      y: 138,
      w: 34,
      h: 26,
      lines: ["CLR"],
      hasLed: true,
      onClick: () => this.onDispatch("ecam.clr", {}),
    });
    const stsBtn = this._makeEcpKey(ecpPlate, {
      x: 170,
      y: 138,
      w: 34,
      h: 26,
      lines: ["STS"],
      hasLed: true,
      onClick: () => this.onDispatch("ecam.sd_page", { page: "STS" }),
    });
    this._ecpBtns.set("STS", stsBtn);

    this._makeEcpKey(ecpPlate, {
      x: 208,
      y: 138,
      w: 34,
      h: 26,
      lines: ["RCL"],
      hasLed: false,
      onClick: () => this.onDispatch("ecam.rcl", {}),
    });
    this._ecpClrRight = this._makeEcpKey(ecpPlate, {
      x: 284,
      y: 138,
      w: 34,
      h: 26,
      lines: ["CLR"],
      hasLed: true,
      onClick: () => this.onDispatch("ecam.clr", {}),
    });

    // Blank brushed filler plate below ECP before Thrust Levers (x=394, y=360, w=332, h=116)
    drawSubpanelPlate(this.svg, {
      x: 394,
      y: 360,
      w: 332,
      h: 116,
      fill: "#647484",
    });
  }

  _drawBrightKnob(parent, cx, cy) {
    const g = svgEl("g", { transform: `translate(${cx}, ${cy})` });
    g.appendChild(svgEl("circle", { cx: 0, cy: 0, r: 16, fill: "#d5dde5", stroke: "#2b3540", "stroke-width": 1.2 }));
    g.appendChild(svgEl("circle", { cx: 0, cy: 0, r: 10, fill: "#eef2f6", stroke: "#8a99a8", "stroke-width": 1 }));
    g.appendChild(svgEl("line", { x1: 0, y1: -10, x2: 0, y2: -2, stroke: "#232b34", "stroke-width": 2 }));
    g.appendChild(svgEl("text", { x: -16, y: 23, fill: "#f0f4f8", "font-size": 6.5, "font-weight": "700", "text-anchor": "middle" }, "OFF"));
    g.appendChild(svgEl("text", { x: 16, y: 23, fill: "#f0f4f8", "font-size": 6.5, "font-weight": "700", "text-anchor": "middle" }, "BRT"));
    parent.appendChild(g);
  }

  _makeEcpKey(parent, { x, y, w, h, lines, hasLed, onClick }) {
    const g = svgEl("g", { class: "svg-control", transform: `translate(${x}, ${y})` });
    g.appendChild(svgEl("rect", { x: 0, y: 0, width: w, height: h, rx: 1.5, fill: "#1a2027", stroke: "#0f1318", "stroke-width": 1.2 }));
    g.appendChild(svgEl("rect", { x: 1.5, y: 1.5, width: w - 3, height: h - 3, rx: 1, fill: "#28323c", stroke: "#586776", "stroke-width": 0.8 }));

    let led = null;
    if (hasLed) {
      led = svgEl("rect", { x: 6, y: 4, width: w - 12, height: 3, fill: "#161d24" });
      g.appendChild(led);
    }

    lines.forEach((ln, i) => {
      const baseY = hasLed ? 18 : (lines.length === 2 ? 11 + i * 9 : 16);
      g.appendChild(svgEl("text", {
        x: w / 2,
        y: baseY,
        fill: "#f0f4f8",
        "font-size": 7.3,
        "font-weight": "700",
        "text-anchor": "middle",
      }, ln));
    });

    g.addEventListener("click", (ev) => {
      ev.stopPropagation();
      if (onClick) onClick();
    });

    parent.appendChild(g);
    return { g, led };
  }

  // ===========================================================================
  // MIDDLE SECTION: LEFT STACK | THRUST QUADRANT + ENG | RIGHT STACK
  // ===========================================================================
  _buildMidStacksAndQuadrant() {
    // Left Stack (x=36, w=324)
    this._rmp1Els = this._buildRmpPanel(36, 540, 324, 156, this._rmp1);
    this._buildAcpPanel(36, 702, 324, 156);
    this._buildFloodPanelLeft(36, 864, 324, 88);
    this._buildWxRadarPanel(36, 958, 324, 108);

    // Right Stack (x=760, w=324)
    this._rmp2Els = this._buildRmpPanel(760, 540, 324, 156, this._rmp2);
    this._buildAcpPanel(760, 702, 324, 156);
    this._buildFloodPanelRight(760, 864, 324, 88);
    this._buildAtcPanel(760, 958, 324, 108);

    // Center Thrust Quadrant + Trim Wheels (x=368, y=484, w=384, h=394)
    this._buildThrustQuadrant(368, 484, 384, 394);

    // Center ENG Master 1/2 + ENG MODE Panel (x=444, y=888, w=232, h=178)
    this._buildEngStartPanel(444, 888, 232, 178);
  }

  _buildRmpPanel(x, y, w, h, stateObj) {
    const p = drawSubpanelPlate(this.svg, { x, y, w, h, fill: "#5b6b7a" });
    drawPanelLabel(p, 74, 22, "ACTIVE", { size: 8.5 });
    drawPanelLabel(p, 224, 22, "STBY/CRS", { size: 8.5 });

    // 2 Digital LCD Frequency Windows
    p.appendChild(svgEl("rect", { x: 24, y: 27, width: 100, height: 26, fill: "#05070a", stroke: "#26303a", "stroke-width": 1.4 }));
    p.appendChild(svgEl("rect", { x: 174, y: 27, width: 100, height: 26, fill: "#05070a", stroke: "#26303a", "stroke-width": 1.4 }));

    const actTxt = svgEl("text", { x: 74, y: 45, fill: "#ffaa00", "font-size": 15, "font-weight": "700", "text-anchor": "middle" }, stateObj.active);
    const stbTxt = svgEl("text", { x: 224, y: 45, fill: "#ffaa00", "font-size": 15, "font-weight": "700", "text-anchor": "middle" }, stateObj.stby);
    p.appendChild(actTxt);
    p.appendChild(stbTxt);

    // Transfer <-> key with green double arrow
    const xfr = svgEl("g", { class: "svg-control", transform: "translate(132, 28)" });
    xfr.appendChild(svgEl("rect", { x: 0, y: 0, width: 34, height: 24, rx: 2, fill: "#181e24", stroke: "#485563", "stroke-width": 1.1 }));
    xfr.appendChild(svgEl("text", { x: 17, y: 16, fill: "#00ff41", "font-size": 13, "font-weight": "700", "text-anchor": "middle" }, "↔"));
    xfr.addEventListener("click", () => {
      const tmp = stateObj.active;
      stateObj.active = stateObj.stby;
      stateObj.stby = tmp;
      actTxt.textContent = stateObj.active;
      stbTxt.textContent = stateObj.stby;
    });
    p.appendChild(xfr);

    // VHF / HF pushbuttons + Dual concentric rotary
    ["VHF1", "VHF2", "VHF3"].forEach((lbl, idx) => {
      this._makeEcpKey(p, { x: 24 + idx * 42, y: 62, w: 36, h: 20, lines: [lbl], hasLed: true, onClick: null });
    });
    ["HF1", "SEL", "HF2", "AM"].forEach((lbl, idx) => {
      this._makeEcpKey(p, { x: 24 + idx * 42, y: 86, w: 36, h: 20, lines: [lbl], hasLed: false, onClick: null });
    });

    // Dual white concentric frequency knob
    p.appendChild(svgEl("circle", { cx: 246, cy: 84, r: 21, fill: "#cfd8e2", stroke: "#2b3540", "stroke-width": 1.4 }));
    p.appendChild(svgEl("circle", { cx: 246, cy: 84, r: 12, fill: "#eef2f6", stroke: "#7a8a9a", "stroke-width": 1.1 }));

    // STBY NAV bottom row
    p.appendChild(svgEl("line", { x1: 20, y1: 114, x2: w - 20, y2: 114, stroke: "#dce5ee", "stroke-width": 1 }));
    drawPanelLabel(p, 145, 112, "STBY NAV", { size: 7 });
    ["NAV", "VOR", "ILS", "MLS", "ADF", "BFO"].forEach((lbl, idx) => {
      this._makeEcpKey(p, { x: 24 + idx * 42, y: 122, w: 36, h: 20, lines: [lbl], hasLed: idx > 0, onClick: null });
    });
    p.appendChild(svgEl("circle", { cx: 294, cy: 132, r: 6, fill: "#1f262e", stroke: "#8a99a8", "stroke-width": 1.2 }));

    return { actTxt, stbTxt, stateObj };
  }

  _buildAcpPanel(x, y, w, h) {
    const p = drawSubpanelPlate(this.svg, { x, y, w, h, fill: "#5b6b7a" });
    const chans = ["VHF1", "VHF2", "VHF3", "HF1", "HF2", "INT", "CAB"];
    chans.forEach((lbl, idx) => {
      const kx = 20 + idx * 41;
      const btn = this._makeEcpKey(p, { x: kx, y: 18, w: 36, h: 20, lines: ["CALL"], hasLed: true, onClick: null });
      if (idx === 0 && btn.led) btn.led.setAttribute("fill", "#00ff41");
      drawPanelLabel(p, kx + 18, 50, lbl, { size: 6.8 });
      p.appendChild(svgEl("circle", { cx: kx + 18, cy: 64, r: 9, fill: "#cfd8e2", stroke: "#2b3540", "stroke-width": 1.1 }));
      p.appendChild(svgEl("line", { x1: kx + 18, y1: 64, x2: kx + 18, y2: 56, stroke: "#232b34", "stroke-width": 1.5 }));
    });

    // Mid row: INT/RAD, VOICE, RESET, PA
    p.appendChild(svgEl("circle", { cx: 48, cy: 98, r: 7, fill: "#181e24", stroke: "#7a8a9a", "stroke-width": 1.2 }));
    drawPanelLabel(p, 48, 86, "INT", { size: 6.5 });
    drawPanelLabel(p, 48, 114, "RAD", { size: 6.5 });
    this._makeEcpKey(p, { x: 96, y: 88, w: 36, h: 18, lines: ["VOICE"], hasLed: false, onClick: null });
    this._makeEcpKey(p, { x: 140, y: 88, w: 36, h: 18, lines: ["RESET"], hasLed: false, onClick: null });
    p.appendChild(svgEl("circle", { cx: 222, cy: 97, r: 9, fill: "#cfd8e2", stroke: "#2b3540", "stroke-width": 1.1 }));
    this._makeEcpKey(p, { x: 256, y: 88, w: 40, h: 18, lines: ["PA"], hasLed: true, onClick: null });

    // Bottom navaid volume knobs
    ["VOR1", "VOR2", "MKR", "ILS", "MLS", "ADF1", "ADF2"].forEach((lbl, idx) => {
      const kx = 38 + idx * 41;
      drawPanelLabel(p, kx, 125, lbl, { size: 6.5 });
      p.appendChild(svgEl("circle", { cx: kx, cy: 137, r: 8, fill: "#cfd8e2", stroke: "#2b3540", "stroke-width": 1.1 }));
    });
  }

  _buildFloodPanelLeft(x, y, w, h) {
    const p = drawSubpanelPlate(this.svg, { x, y, w, h, fill: "#5b6b7a" });
    drawPanelLabel(p, 64, 20, "FLOOD LT", { size: 8 });
    drawPanelLabel(p, 64, 30, "MAIN PNL", { size: 6.5 });
    this._drawBrightKnob(p, 64, 54);

    drawPanelLabel(p, 158, 20, "INTEG LT", { size: 8 });
    drawPanelLabel(p, 158, 30, "MAIN PNL & PED", { size: 6.5 });
    this._drawBrightKnob(p, 158, 54);

    drawPanelLabel(p, 254, 20, "DOOR", { size: 8 });
    drawPanelLabel(p, 254, 30, "UNLOCK", { size: 6.5 });
    p.appendChild(svgEl("circle", { cx: 254, cy: 54, r: 12, fill: "#1f262e", stroke: "#7a8a9a", "stroke-width": 1.3 }));
  }

  _buildFloodPanelRight(x, y, w, h) {
    const p = drawSubpanelPlate(this.svg, { x, y, w, h, fill: "#5b6b7a" });
    drawPanelLabel(p, 68, 20, "FLOOD LT", { size: 8 });
    drawPanelLabel(p, 68, 30, "PED", { size: 6.5 });
    this._drawBrightKnob(p, 68, 54);

    drawPanelLabel(p, 168, 24, "AIDS", { size: 8 });
    drawPanelLabel(p, 168, 33, "PRINT", { size: 6.5 });
    p.appendChild(svgEl("circle", { cx: 168, cy: 54, r: 11, fill: "#1f262e", stroke: "#7a8a9a", "stroke-width": 1.2 }));

    drawPanelLabel(p, 254, 24, "DFDR", { size: 8 });
    drawPanelLabel(p, 254, 33, "EVENT", { size: 6.5 });
    p.appendChild(svgEl("circle", { cx: 254, cy: 54, r: 11, fill: "#1f262e", stroke: "#7a8a9a", "stroke-width": 1.2 }));
  }

  _buildWxRadarPanel(x, y, w, h) {
    const p = drawSubpanelPlate(this.svg, { x, y, w, h, fill: "#5b6b7a" });
    drawPanelLabel(p, 62, 18, "SYS", { size: 7.2 });
    p.appendChild(svgEl("circle", { cx: 62, cy: 30, r: 6.5, fill: "#181e24", stroke: "#8a99a8", "stroke-width": 1.2 }));
    drawPanelLabel(p, 62, 52, "GAIN", { size: 7.2 });
    this._drawBrightKnob(p, 62, 76);

    drawPanelLabel(p, 158, 22, "WX/TURB/MAP", { size: 7 });
    this._drawBrightKnob(p, 158, 50);

    drawPanelLabel(p, 250, 42, "TILT", { size: 7.5 });
    this._drawBrightKnob(p, 250, 72);
  }

  _buildAtcPanel(x, y, w, h) {
    const p = drawSubpanelPlate(this.svg, { x, y, w, h, fill: "#5b6b7a" });
    drawPanelLabel(p, 162, 20, "ATC", { size: 9 });

    // Digital Squawk LCD
    const lcd = svgEl("g", { class: "svg-control" });
    lcd.appendChild(svgEl("rect", { x: 118, y: 26, width: 88, height: 28, fill: "#05070a", stroke: "#28323c", "stroke-width": 1.4 }));
    this._atcTxt = svgEl("text", { x: 162, y: 46, fill: "#f0f4f8", "font-size": 16, "font-weight": "700", "text-anchor": "middle", "letter-spacing": "2" }, this._sqwk);
    lcd.appendChild(this._atcTxt);
    lcd.addEventListener("click", () => {
      // Cycle standard VFR / IFR squawk presets on click
      const presets = ["4526", "2000", "7000", "1200"];
      const idx = (presets.indexOf(this._sqwk) + 1) % presets.length;
      this._sqwk = presets[idx];
      this._atcTxt.textContent = this._sqwk;
    });
    p.appendChild(lcd);

    // IDENT button + ATC fail/reply LEDs
    drawPanelLabel(p, 48, 22, "ATC FAIL", { size: 6.5 });
    p.appendChild(svgEl("circle", { cx: 48, cy: 34, r: 4, fill: "#38181a", stroke: "#222", "stroke-width": 1 }));
    this._identBtn = this._makeEcpKey(p, {
      x: 132,
      y: 66,
      w: 36,
      h: 22,
      lines: ["IDENT"],
      hasLed: false,
      onClick: () => {
        this._identLit = !this._identLit;
      },
    });
    p.appendChild(svgEl("circle", { cx: 192, cy: 77, r: 14, fill: "#aab6c2", stroke: "#2b3540", "stroke-width": 1.2 }));

    // STBY / AUTO / ON & ALT RPTG knobs
    drawPanelLabel(p, 84, 34, "SYS", { size: 7 });
    p.appendChild(svgEl("circle", { cx: 84, cy: 48, r: 8, fill: "#181e24", stroke: "#8a99a8", "stroke-width": 1.2 }));
    drawPanelLabel(p, 248, 26, "ALT RPTG", { size: 6.8 });
    p.appendChild(svgEl("circle", { cx: 248, cy: 44, r: 8, fill: "#181e24", stroke: "#8a99a8", "stroke-width": 1.2 }));
    drawPanelLabel(p, 290, 26, "TCAS", { size: 6.8 });
    p.appendChild(svgEl("circle", { cx: 290, cy: 44, r: 8, fill: "#181e24", stroke: "#8a99a8", "stroke-width": 1.2 }));
  }

  // ===========================================================================
  // THRUST LEVER QUADRANT & PITCH TRIM WHEELS
  // ===========================================================================
  _buildThrustQuadrant(x, y, w, h) {
    const g = svgEl("g", { transform: `translate(${x}, ${y})` });

    // Left & Right Pitch Trim Wheels (matching docs/references/pedestal.jpg)
    this._drawTrimWheel(g, 8, 12, 34, 370);
    this._drawTrimWheel(g, w - 42, 12, 34, 370);

    // Central Quadrant Housing (x=48..w-48, y=38..376)
    g.appendChild(svgEl("rect", {
      x: 48,
      y: 38,
      width: w - 96,
      height: 338,
      rx: 6,
      fill: "#4a5765",
      stroke: "#1d242c",
      "stroke-width": 2.2,
    }));

    // Green trim band stripes on outer quadrant cheeks
    g.appendChild(svgEl("rect", { x: 54, y: 150, width: 6, height: 155, fill: "#00c838" }));
    g.appendChild(svgEl("rect", { x: w - 60, y: 150, width: 6, height: 155, fill: "#00c838" }));

    // Left & Right Throttle Tracks
    g.appendChild(svgEl("rect", { x: 112, y: 48, width: 32, height: 296, rx: 3, fill: "#12171d", stroke: "#2c3640", "stroke-width": 1.4 }));
    g.appendChild(svgEl("rect", { x: 240, y: 48, width: 32, height: 296, rx: 3, fill: "#12171d", stroke: "#2c3640", "stroke-width": 1.4 }));

    // Center Graduated Scale (`0..45` deg TLA)
    g.appendChild(svgEl("rect", { x: 178, y: 66, width: 28, height: 262, fill: "#384450", stroke: "#242c34", "stroke-width": 1 }));
    for (let tick = 0; tick <= 24; tick++) {
      const ty = 74 + tick * 10;
      const major = tick % 5 === 0;
      g.appendChild(svgEl("line", { x1: 181, y1: ty, x2: major ? 189 : 185, y2: ty, stroke: "#f0f4f8", "stroke-width": 1 }));
      g.appendChild(svgEl("line", { x1: major ? 195 : 199, y1: ty, x2: 203, y2: ty, stroke: "#f0f4f8", "stroke-width": 1 }));
    }

    // Interactive Detent Gates & Labels (TOGA, FLX/MCT, CL, IDLE, REV)
    const detents = [
      { key: "TOGA", label: "TO GA", y: DETENT_Y_MAP.TOGA },
      { key: "FLX", label: "FLX MCT", y: DETENT_Y_MAP.FLX },
      { key: "CL", label: "CL", y: DETENT_Y_MAP.CL },
      { key: "IDLE", label: "0", y: DETENT_Y_MAP.IDLE },
      { key: "REV", label: "REV", y: DETENT_Y_MAP.REV },
    ];

    for (const d of detents) {
      // Left & right gate notches + clickable hit boxes
      const hitL = svgEl("g", { class: "svg-control" });
      hitL.appendChild(svgEl("rect", { x: 64, y: d.y - 12, width: 92, height: 24, fill: "transparent" }));
      hitL.appendChild(svgEl("line", { x1: 96, y1: d.y, x2: 112, y2: d.y, stroke: d.key === "REV" ? "#ffaa00" : "#f0f4f8", "stroke-width": 1.6 }));
      hitL.appendChild(svgEl("text", { x: 92, y: d.y + 3, fill: d.key === "REV" ? "#ffaa00" : "#f0f4f8", "font-size": 8, "font-weight": "700", "text-anchor": "end" }, d.label));
      hitL.addEventListener("click", (ev) => {
        ev.stopPropagation();
        if (ev.shiftKey) {
          this.onDispatch("engines.detent1", { detent: d.key });
        } else {
          this.onDispatch("engines.detent", { detent: d.key });
        }
      });
      g.appendChild(hitL);

      const hitR = svgEl("g", { class: "svg-control" });
      hitR.appendChild(svgEl("rect", { x: 228, y: d.y - 12, width: 92, height: 24, fill: "transparent" }));
      hitR.appendChild(svgEl("line", { x1: 272, y1: d.y, x2: 288, y2: d.y, stroke: d.key === "REV" ? "#ffaa00" : "#f0f4f8", "stroke-width": 1.6 }));
      hitR.appendChild(svgEl("text", { x: 292, y: d.y + 3, fill: d.key === "REV" ? "#ffaa00" : "#f0f4f8", "font-size": 8, "font-weight": "700", "text-anchor": "start" }, d.label));
      hitR.addEventListener("click", (ev) => {
        ev.stopPropagation();
        if (ev.shiftKey) {
          this.onDispatch("engines.detent2", { detent: d.key });
        } else {
          this.onDispatch("engines.detent", { detent: d.key });
        }
      });
      g.appendChild(hitR);
    }

    // Vertical A/THR inscription along side cheeks
    ["A", "/", "T", "H", "R"].forEach((ch, idx) => {
      g.appendChild(svgEl("text", { x: 80, y: 186 + idx * 14, fill: "#dce5ee", "font-size": 9, "font-weight": "700", "text-anchor": "middle" }, ch));
      g.appendChild(svgEl("text", { x: 304, y: 186 + idx * 14, fill: "#dce5ee", "font-size": 9, "font-weight": "700", "text-anchor": "middle" }, ch));
    });

    // Dynamic Thrust Lever Grips (ENG 1 & ENG 2, compact inner span 108..184 & 200..276 so detent labels stay 100% clear)
    this._thrGrip1 = this._createThrottleGrip(g, 108, DETENT_Y_MAP.IDLE, "1", true);
    this._thrGrip2 = this._createThrottleGrip(g, 200, DETENT_Y_MAP.IDLE, "2", false);

    this.svg.appendChild(g);
  }

  _drawTrimWheel(parent, x, y, w, h) {
    const g = svgEl("g", { transform: `translate(${x}, ${y})` });
    g.appendChild(svgEl("rect", { x: 0, y: 0, width: w, height: h, rx: 12, fill: "#232a32", stroke: "#0f1318", "stroke-width": 2 }));
    // Alternating silver/white rim segments along trim wheel circumference
    for (let i = 0; i < 9; i++) {
      const sy = 16 + i * 40;
      g.appendChild(svgEl("rect", {
        x: 5,
        y: sy,
        width: w - 10,
        height: 22,
        rx: 2,
        fill: i % 2 === 0 ? "#d5dde5" : "#44505c",
      }));
    }
    parent.appendChild(g);
  }

  _createThrottleGrip(parent, x, y, numStr, isLeft) {
    const g = svgEl("g", { class: "svg-control", transform: `translate(${x}, ${y})` });
    // Vertical lever arm stem
    g.appendChild(svgEl("rect", {
      x: isLeft ? 12 : 48,
      y: 0,
      width: 16,
      height: 44,
      fill: "#7c8b99",
      stroke: "#232b34",
      "stroke-width": 1.2,
    }));
    // Cylindrical brushed aluminum throttle barrel (76px wide)
    g.appendChild(svgEl("rect", {
      x: 0,
      y: -21,
      width: 76,
      height: 42,
      rx: 6,
      fill: "#b8c4d0",
      stroke: "#2b3540",
      "stroke-width": 1.6,
    }));
    g.appendChild(svgEl("rect", {
      x: 4,
      y: -13,
      width: 68,
      height: 11,
      fill: "#dce4ec",
    }));
    g.appendChild(svgEl("text", {
      x: 38,
      y: 8,
      fill: "#1f262e",
      "font-size": 12,
      "font-weight": "700",
      "text-anchor": "middle",
    }, numStr));

    // Red A/THR instinctive disconnect pushbutton on outer end of barrel
    const redBtn = svgEl("rect", {
      x: isLeft ? -5 : 76,
      y: -8,
      width: 5,
      height: 16,
      rx: 2,
      fill: "#dc2626",
      stroke: "#5c1111",
      "stroke-width": 1,
    });
    redBtn.addEventListener("click", (ev) => {
      ev.stopPropagation();
      this.onDispatch("fcu.athr", { on: false });
    });
    g.appendChild(redBtn);

    // Clicking barrel cycles forward through IDLE -> CL -> FLX -> TOGA (or right-click steps back)
    const order = ["REV", "IDLE", "CL", "FLX", "TOGA"];
    g.addEventListener("click", (ev) => {
      ev.stopPropagation();
      const cur = g.dataset.detent || "IDLE";
      const next = order[Math.min(order.length - 1, order.indexOf(cur) + 1)];
      this.onDispatch("engines.detent", { detent: next });
    });
    g.addEventListener("contextmenu", (ev) => {
      ev.preventDefault();
      const cur = g.dataset.detent || "IDLE";
      const prev = order[Math.max(0, order.indexOf(cur) - 1)];
      this.onDispatch("engines.detent", { detent: prev });
    });

    parent.appendChild(g);
    return g;
  }

  // ===========================================================================
  // ENG MASTER 1/2 & ENG MODE SELECTOR PANEL
  // ===========================================================================
  _buildEngStartPanel(x, y, w, h) {
    const p = drawSubpanelPlate(this.svg, {
      x,
      y,
      w,
      h,
      title: "ENG",
      fill: "#5b6b7a",
    });

    // ENG 1 & ENG 2 Heavy Master Switches
    this._masterSw1 = this._createMasterLever(p, 48, 56, "1", () => this.onDispatch("engines.master1", {}));
    this._masterSw2 = this._createMasterLever(p, 184, 56, "2", () => this.onDispatch("engines.master2", {}));

    // Center ENG MODE Rotary (CRANK / NORM / IGN START)
    this._engModeRotary = new RotarySelector(p, {
      x: 116,
      y: 132,
      radius: 20,
      title: "MODE",
      knobStyle: "fcu",
      positions: [
        { value: "CRANK", label: "CRANK", angleDeg: -45 },
        { value: "NORM", label: "NORM", angleDeg: 0 },
        { value: "IGN_START", label: "IGN/START", angleDeg: 45 },
      ],
      initialIndex: 1,
      onChange: (mode) => this.onDispatch("engines.mode", { mode }),
    });

    // ENG 1 & ENG 2 FIRE / FAULT square annunciator lights at bottom-left / bottom-right
    this._eng1FaultBox = this._createFaultFireLight(p, 26, 118, "1");
    this._eng2FaultBox = this._createFaultFireLight(p, 174, 118, "2");
  }

  _createMasterLever(parent, cx, cy, num, onToggle) {
    const g = svgEl("g", { class: "svg-control", transform: `translate(${cx}, ${cy})` });
    g.appendChild(svgEl("text", { x: -24, y: -14, fill: "#f0f4f8", "font-size": 7.5, "font-weight": "700", "text-anchor": "end" }, "ON"));
    g.appendChild(svgEl("text", { x: -24, y: 22, fill: "#f0f4f8", "font-size": 7.5, "font-weight": "700", "text-anchor": "end" }, "OFF"));

    // Circular collar + slot
    g.appendChild(svgEl("circle", { cx: 0, cy: 0, r: 21, fill: "#28323c", stroke: "#dce5ee", "stroke-width": 1.3 }));
    g.appendChild(svgEl("rect", { x: -13, y: -22, width: 26, height: 44, rx: 3, fill: "#11151a", stroke: "#485563", "stroke-width": 1.1 }));

    const cap = svgEl("g");
    cap.appendChild(svgEl("rect", { x: -15, y: -6, width: 30, height: 30, rx: 3, fill: "#222a33", stroke: "#8a99a8", "stroke-width": 1.4 }));
    cap.appendChild(svgEl("text", { x: 0, y: 8, fill: "#f0f4f8", "font-size": 8.5, "font-weight": "700", "text-anchor": "middle" }, "ENG"));
    cap.appendChild(svgEl("text", { x: 0, y: 19, fill: "#f0f4f8", "font-size": 10, "font-weight": "700", "text-anchor": "middle" }, num));
    g.appendChild(cap);

    g.addEventListener("click", (ev) => {
      ev.stopPropagation();
      if (onToggle) onToggle();
    });

    parent.appendChild(g);
    return { g, cap };
  }

  _createFaultFireLight(parent, x, y, numLabel) {
    const g = svgEl("g", { transform: `translate(${x}, ${y})` });
    g.appendChild(svgEl("rect", { x: 0, y: 0, width: 32, height: 32, fill: "#0e1217", stroke: "#384450", "stroke-width": 1.2 }));
    const faultTxt = svgEl("text", { x: 16, y: 13, fill: "#242c34", "font-size": 7.5, "font-weight": "700", "text-anchor": "middle" }, "FAULT");
    const fireTxt = svgEl("text", { x: 16, y: 25, fill: "#242c34", "font-size": 8, "font-weight": "700", "text-anchor": "middle" }, "FIRE");
    g.appendChild(faultTxt);
    g.appendChild(fireTxt);
    g.appendChild(svgEl("text", { x: 16, y: 44, fill: "#f0f4f8", "font-size": 8, "font-weight": "700", "text-anchor": "middle" }, numLabel));
    parent.appendChild(g);
    return { faultTxt, fireTxt };
  }

  // ===========================================================================
  // LOWER AFT STEPPED SECTION: SPEED BRAKE | RUD TRIM + PARK BRK | FLAPS + PRINTER
  // ===========================================================================
  _buildAftSection() {
    // 1. SPEED BRAKE (x=168, y=1084, w=280, h=226)
    const sbPlate = drawSubpanelPlate(this.svg, { x: 168, y: 1084, w: 280, h: 226, fill: "#647484" });
    drawPanelLabel(sbPlate, 72, 110, "SPEED", { size: 10 });
    drawPanelLabel(sbPlate, 72, 124, "BRAKE", { size: 10 });

    // GND SPLRS ARMED click collar at top of track
    const armHit = svgEl("g", { class: "svg-control" });
    this._gndSplrRect = svgEl("rect", { x: 150, y: 16, width: 96, height: 20, fill: "#232b34", stroke: "#dce5ee", "stroke-width": 1.1 });
    this._gndSplrTxt = svgEl("text", { x: 198, y: 29, fill: "#dce5ee", "font-size": 7.5, "font-weight": "700", "text-anchor": "middle" }, "GND SPLRS ARMED");
    armHit.appendChild(this._gndSplrRect);
    armHit.appendChild(this._gndSplrTxt);
    armHit.addEventListener("click", () => {
      const next = !this._lastArmed;
      this.onDispatch("flight.spd_brk", { armed: next });
    });
    sbPlate.appendChild(armHit);

    // Track slot
    sbPlate.appendChild(svgEl("rect", { x: 184, y: 42, width: 28, height: 162, rx: 5, fill: "#11151a", stroke: "#2d3742", "stroke-width": 1.4 }));
    const sbStops = [
      { pct: 0, label: "RET", y: 56 },
      { pct: 50, label: "1/2", y: 122 },
      { pct: 100, label: "FULL", y: 188 },
    ];
    for (const st of sbStops) {
      const hit = svgEl("g", { class: "svg-control" });
      hit.appendChild(svgEl("rect", { x: 140, y: st.y - 12, width: 116, height: 24, fill: "transparent" }));
      hit.appendChild(svgEl("line", { x1: 168, y1: st.y, x2: 182, y2: st.y, stroke: "#f0f4f8", "stroke-width": 1.4 }));
      hit.appendChild(svgEl("line", { x1: 214, y1: st.y, x2: 228, y2: st.y, stroke: "#f0f4f8", "stroke-width": 1.4 }));
      hit.appendChild(svgEl("text", { x: 164, y: st.y + 3, fill: "#f0f4f8", "font-size": 8.5, "font-weight": "700", "text-anchor": "end" }, st.label));
      hit.appendChild(svgEl("text", { x: 232, y: st.y + 3, fill: "#f0f4f8", "font-size": 8.5, "font-weight": "700", "text-anchor": "start" }, st.label));
      hit.addEventListener("click", () => this.onDispatch("flight.spd_brk", { pct: st.pct, armed: false }));
      sbPlate.appendChild(hit);
    }

    this._spdBrkHandle = svgEl("g", { class: "svg-control", transform: "translate(198, 56)" });
    this._spdBrkHandle.appendChild(svgEl("rect", { x: -28, y: -12, width: 56, height: 24, rx: 4, fill: "#1d242c", stroke: "#cfd8e2", "stroke-width": 1.4 }));
    this._spdBrkHandle.addEventListener("click", () => {
      const nextPct = this._lastSpdBrkPct >= 100 ? 0 : this._lastSpdBrkPct + 50;
      this.onDispatch("flight.spd_brk", { pct: nextPct });
    });
    sbPlate.appendChild(this._spdBrkHandle);

    // Fill plate below Speedbrake (x=168, y=1316, w=280, h=158)
    drawSubpanelPlate(this.svg, { x: 168, y: 1316, w: 280, h: 158, fill: "#647484" });

    // 2. RUDDER TRIM (x=454, y=1084, w=212, h=242)
    const rudPlate = drawSubpanelPlate(this.svg, { x: 454, y: 1084, w: 212, h: 242, fill: "#647484" });
    // Digital L/R Rudder Trim Display
    rudPlate.appendChild(svgEl("rect", { x: 24, y: 92, width: 78, height: 32, fill: "#05070a", stroke: "#28323c", "stroke-width": 1.4 }));
    this._rudTrimTxt = svgEl("text", { x: 63, y: 114, fill: "#00e5ff", "font-size": 15, "font-weight": "700", "text-anchor": "middle" }, "L  0.0");
    rudPlate.appendChild(this._rudTrimTxt);

    // RESET Pushbutton
    drawPanelLabel(rudPlate, 63, 146, "RESET", { size: 8 });
    const rstG = svgEl("g", { class: "svg-control", transform: "translate(63, 168)" });
    rstG.appendChild(svgEl("circle", { cx: 0, cy: 0, r: 14, fill: "#28323c", stroke: "#8a99a8", "stroke-width": 1.4 }));
    rstG.appendChild(svgEl("circle", { cx: 0, cy: 0, r: 8, fill: "#181e24", stroke: "#586776", "stroke-width": 1 }));
    rstG.addEventListener("click", () => this.onDispatch("flight.rud_trim", { reset: true }));
    rudPlate.appendChild(rstG);

    // RUD TRIM NOSE L / NOSE R Rotary Switch
    drawPanelLabel(rudPlate, 150, 96, "RUD TRIM", { size: 8.5 });
    drawPanelLabel(rudPlate, 122, 112, "NOSE L", { size: 7 });
    drawPanelLabel(rudPlate, 178, 112, "NOSE R", { size: 7 });
    const rudKnob = svgEl("g", { class: "svg-control", transform: "translate(150, 154)" });
    rudKnob.appendChild(svgEl("circle", { cx: 0, cy: 0, r: 28, fill: "#bcc7d2", stroke: "#2b3540", "stroke-width": 1.5 }));
    rudKnob.appendChild(svgEl("polygon", { points: "-7,20 7,20 4,-24 -4,-24", fill: "#eef2f6", stroke: "#2b3540", "stroke-width": 1.1 }));
    rudKnob.addEventListener("click", (ev) => {
      const pt = this.svg.createSVGPoint();
      pt.x = ev.clientX;
      pt.y = ev.clientY;
      const loc = pt.matrixTransform(rudKnob.getScreenCTM().inverse());
      this.onDispatch("flight.rud_trim", { delta: loc.x < 0 ? -0.5 : 0.5 });
    });
    rudPlate.appendChild(rudKnob);

    // 3. PARKING BRAKE (x=454, y=1332, w=212, h=142)
    const pbPlate = drawSubpanelPlate(this.svg, { x: 454, y: 1332, w: 212, h: 142, fill: "#647484" });
    drawPanelLabel(pbPlate, 52, 24, "PARKING BRK", { size: 8.5 });
    drawPanelLabel(pbPlate, 52, 36, "PULL & TURN", { size: 7 });
    drawPanelLabel(pbPlate, 118, 28, "OFF", { size: 8.5 });
    drawPanelLabel(pbPlate, 184, 96, "ON", { size: 8.5 });

    // Curved guide arc
    pbPlate.appendChild(svgEl("path", {
      d: "M 118,40 A 48,48 0 0 1 166,88",
      fill: "none",
      stroke: "#dce5ee",
      "stroke-width": 1.3,
    }));

    this._parkBrkHandle = svgEl("g", { class: "svg-control", transform: "translate(118, 92)" });
    this._parkBrkHandle.appendChild(svgEl("circle", { cx: 0, cy: 0, r: 22, fill: "#28323c", stroke: "#11151a", "stroke-width": 1.5 }));
    this._parkBrkBar = svgEl("g");
    this._parkBrkBar.appendChild(svgEl("rect", { x: -52, y: -14, width: 104, height: 28, rx: 3, fill: "#232a32", stroke: "#dce5ee", "stroke-width": 1.5 }));
    this._parkBrkBar.appendChild(svgEl("text", { x: 0, y: 5, fill: "#f0f4f8", "font-size": 12, "font-weight": "700", "text-anchor": "middle", "letter-spacing": "1.2" }, "PARK BRK"));
    this._parkBrkHandle.appendChild(this._parkBrkBar);
    this._parkBrkHandle.addEventListener("click", () => this.onDispatch("flight.park_brk", {}));
    pbPlate.appendChild(this._parkBrkHandle);

    // 4. FLAPS (x=672, y=1084, w=280, h=226)
    const flPlate = drawSubpanelPlate(this.svg, { x: 672, y: 1084, w: 280, h: 226, fill: "#647484" });
    drawPanelLabel(flPlate, 196, 114, "FLAPS", { size: 10.5 });

    flPlate.appendChild(svgEl("rect", { x: 68, y: 34, width: 32, height: 168, rx: 5, fill: "#11151a", stroke: "#2d3742", "stroke-width": 1.4 }));
    const flapGates = [
      { idx: 0, label: "0", y: 46 },
      { idx: 1, label: "1", y: 82 },
      { idx: 2, label: "2", y: 118 },
      { idx: 3, label: "3", y: 154 },
      { idx: 4, label: "FULL", y: 190 },
    ];
    for (const fg of flapGates) {
      const hit = svgEl("g", { class: "svg-control" });
      hit.appendChild(svgEl("rect", { x: 26, y: fg.y - 12, width: 116, height: 24, fill: "transparent" }));
      hit.appendChild(svgEl("line", { x1: 52, y1: fg.y, x2: 66, y2: fg.y, stroke: "#f0f4f8", "stroke-width": 1.4 }));
      hit.appendChild(svgEl("line", { x1: 102, y1: fg.y, x2: 116, y2: fg.y, stroke: "#f0f4f8", "stroke-width": 1.4 }));
      hit.appendChild(svgEl("text", { x: 48, y: fg.y + 3, fill: "#f0f4f8", "font-size": 8.5, "font-weight": "700", "text-anchor": "end" }, fg.label));
      hit.appendChild(svgEl("text", { x: 120, y: fg.y + 3, fill: "#f0f4f8", "font-size": 8.5, "font-weight": "700", "text-anchor": "start" }, fg.label));
      hit.addEventListener("click", () => this.onDispatch("flight.flaps", { idx: fg.idx }));
      flPlate.appendChild(hit);
    }

    this._flapHandle = svgEl("g", { class: "svg-control", transform: "translate(84, 46)" });
    this._flapHandle.appendChild(svgEl("rect", { x: -30, y: -13, width: 60, height: 26, rx: 5, fill: "#cfd8e2", stroke: "#232b34", "stroke-width": 1.5 }));
    this._flapHandle.appendChild(svgEl("rect", { x: -24, y: -5, width: 48, height: 10, fill: "#485563" }));
    this._flapHandle.addEventListener("click", () => {
      const nextIdx = ((this._lastFlapsIdx || 0) + 1) % 5;
      this.onDispatch("flight.flaps", { idx: nextIdx });
    });
    flPlate.appendChild(this._flapHandle);

    // 5. Cockpit Printer Slot Panel below FLAPS (x=672, y=1316, w=280, h=158)
    const prPlate = drawSubpanelPlate(this.svg, { x: 672, y: 1316, w: 280, h: 158, fill: "#647484" });
    prPlate.appendChild(svgEl("rect", { x: 20, y: 18, width: 240, height: 74, fill: "#52606e", stroke: "#2d3742", "stroke-width": 1.2 }));
    prPlate.appendChild(svgEl("rect", { x: 20, y: 102, width: 240, height: 34, fill: "#cfd8e2", stroke: "#2d3742", "stroke-width": 1.2 }));
    prPlate.appendChild(svgEl("rect", { x: 34, y: 114, width: 212, height: 6, rx: 2, fill: "#11151a" }));
    drawPanelScrew(prPlate, 90, 128, 3.2);
    drawPanelScrew(prPlate, 190, 128, 3.2);
  }

  // ===========================================================================
  // REAL-TIME BUS UPDATE (10Hz)
  // ===========================================================================
  update(snapshot) {
    if (!snapshot || !snapshot.bus) return;
    const { bus } = snapshot;
    const dcLit = bus.elec.dc_bat_bus || bus.elec.dc_ess || bus.elec.ac1 || bus.elec.ac2;
    const duLit = bus.elec.du_powered;

    // MCDU 1 & MCDU 2
    this.mcdu1.update(snapshot);
    this.mcdu2.update(snapshot);

    // RMP & ATC power blanking
    this._rmp1Els.actTxt.textContent = dcLit ? this._rmp1.active : "";
    this._rmp1Els.stbTxt.textContent = dcLit ? this._rmp1.stby : "";
    this._rmp2Els.actTxt.textContent = dcLit ? this._rmp2.active : "";
    this._rmp2Els.stbTxt.textContent = dcLit ? this._rmp2.stby : "";
    this._atcTxt.textContent = dcLit ? this._sqwk : "";

    // ECP LEDs
    for (const [code, btn] of this._ecpBtns.entries()) {
      const lit = duLit && bus.ecam.sd_page === code;
      if (btn.led) btn.led.setAttribute("fill", lit ? "#00ff41" : "#161d24");
    }
    const clrLit = duLit && bus.ecam.warnings.length > 0;
    if (this._ecpClrLeft?.led) this._ecpClrLeft.led.setAttribute("fill", clrLit ? "#00ff41" : "#161d24");
    if (this._ecpClrRight?.led) this._ecpClrRight.led.setAttribute("fill", clrLit ? "#00ff41" : "#161d24");

    // Thrust Levers
    const d1 = bus.engines.eng1.detent || "IDLE";
    const d2 = bus.engines.eng2.detent || "IDLE";
    this._thrGrip1.dataset.detent = d1;
    this._thrGrip2.dataset.detent = d2;
    this._thrGrip1.setAttribute("transform", `translate(108, ${DETENT_Y_MAP[d1] ?? DETENT_Y_MAP.IDLE})`);
    this._thrGrip2.setAttribute("transform", `translate(200, ${DETENT_Y_MAP[d2] ?? DETENT_Y_MAP.IDLE})`);

    // ENG Master 1/2 & Mode & Fire/Fault blocks
    this._masterSw1.cap.setAttribute("transform", bus.engines.eng1.master_on ? "translate(0, -16)" : "translate(0, 2)");
    this._masterSw2.cap.setAttribute("transform", bus.engines.eng2.master_on ? "translate(0, -16)" : "translate(0, 2)");
    this._engModeRotary.setValue(bus.engines.mode_selector);

    const e1Fire = dcLit && bus.failures.eng1_fire;
    const e1Fault = dcLit && bus.engines.eng1.starting;
    this._eng1FaultBox.fireTxt.setAttribute("fill", e1Fire ? "#ff2a2a" : "#242c34");
    this._eng1FaultBox.faultTxt.setAttribute("fill", e1Fault ? "#ffaa00" : "#242c34");

    const e2Fault = dcLit && bus.engines.eng2.starting;
    this._eng2FaultBox.fireTxt.setAttribute("fill", "#242c34");
    this._eng2FaultBox.faultTxt.setAttribute("fill", e2Fault ? "#ffaa00" : "#242c34");

    // Speedbrake & Ground Spoilers
    this._lastArmed = Boolean(bus.flight.gnd_spoilers_armed);
    this._lastSpdBrkPct = Number(bus.flight.spd_brk_pct || 0);
    this._gndSplrRect.setAttribute("fill", this._lastArmed ? "#143022" : "#232b34");
    this._gndSplrRect.setAttribute("stroke", this._lastArmed ? "#00ff41" : "#dce5ee");
    this._gndSplrTxt.setAttribute("fill", this._lastArmed ? "#00ff41" : "#dce5ee");
    const sbY = this._lastArmed ? 44 : (56 + (this._lastSpdBrkPct / 100) * 132);
    this._spdBrkHandle.setAttribute("transform", `translate(198, ${sbY.toFixed(1)})`);

    // Rudder Trim
    const rt = Number(bus.flight.rud_trim_deg || 0);
    const side = rt <= 0 ? "L" : "R";
    this._rudTrimTxt.textContent = dcLit ? `${side} ${Math.abs(rt).toFixed(1).padStart(4, " ")}` : "";

    // Flaps
    const fIdx = Number(bus.flight.flaps_idx || 0);
    this._lastFlapsIdx = fIdx;
    const flapY = 46 + fIdx * 36;
    this._flapHandle.setAttribute("transform", `translate(84, ${flapY})`);

    // Parking Brake (horizontal bar = ON, vertical bar = OFF)
    const pbOn = Boolean(bus.flight.park_brk);
    this._parkBrkBar.setAttribute("transform", pbOn ? "rotate(0)" : "rotate(-90)");
  }
}
