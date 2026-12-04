/**
 * OverheadView — Exact 3-Column Airbus A320 Overhead Panel (viewBox 0 0 1500 1540).
 *
 * Matches `docs/references/overhead.jpg` silhouettes, asymmetric spacing, beveled subpanels,
 * corner fasteners, vertical side stencils, and white schematic flow lines:
 * - Left Column (x=24..372, angled bottom wing): ADIRS (LCD + DATA/SYS rotaries + 3x4 keypad +
 *   IR1 | IR3 | IR2 rotaries + ADR1 | ADR3 | ADR2), FLT CTL 1, EVAC, EMER ELEC PWR, GPWS,
 *   RCDR, OXYGEN, CALLS, WIPER/RAIN RPLNT.
 * - Center Column (x=376..1124): OBS AUDIO, ENG 1 / APU / ENG 2 FIRE, HYD + FUEL schematics,
 *   ELEC schematic + dual BAT voltmeters, AIR COND + BLEED schematic, ANTI ICE + PROBE/WINDOW HEAT +
 *   CABIN PRESS, EXT LT + APU MASTER/START + INT LT & SIGNS.
 * - Right Column (x=1128..1476, angled bottom wing): ACP 3, RMP 3, Avionics Bay Blank, FLT CTL 2,
 *   CARGO HEAT & CARGO SMOKE, VENTILATION, ENG MAN START / N1 MODE, WIPER/RAIN RPLNT.
 */

import { svgEl, drawSubpanelPlate, drawPanelScrew, drawFlowLine, drawPanelLabel } from "../components/svg.js";
import { KorryButton } from "../components/KorryButton.js";
import { RotarySelector } from "../components/RotarySelector.js";
import { FireHandle } from "../components/FireHandle.js";
import { ToggleSwitch } from "../components/ToggleSwitch.js";

export class OverheadView {
  constructor(hostEl, { onDispatch }) {
    this.hostEl = hostEl;
    this.onDispatch = onDispatch;
    this.snapshot = null;
    this._adirsDataMode = "PPOS";
    this._adirsSys = "1";
    this._rmp3 = { active: "121.50", stby: "118.75" };

    this.svg = svgEl("svg", {
      viewBox: "0 0 1500 1540",
      width: "1500",
      height: "1540",
      style: "display:block; background:#11151a;",
    });

    this._buildOuterChassis();
    this._buildLeftColumn();
    this._buildCenterColumn();
    this._buildRightColumn();

    this.hostEl.innerHTML = "";
    this.hostEl.appendChild(this.svg);
  }

  _buildOuterChassis() {
    // Authentic A320 Overhead 3-column polygon with angled bottom outer wings (matching overhead.jpg)
    const poly = [
      "18,12",
      "1482,12",
      "1482,1392",
      "1128,1530",
      "372,1530",
      "18,1392",
    ].join(" ");
    this.svg.appendChild(svgEl("polygon", {
      points: poly,
      fill: "#26303a",
      stroke: "#0e1217",
      "stroke-width": 4,
    }));
  }

  _drawVertStencil(parent, x, yStart, text) {
    text.split("").forEach((ch, idx) => {
      parent.appendChild(svgEl("text", {
        x,
        y: yStart + idx * 12,
        fill: "#dce5ee",
        "font-size": 9,
        "font-weight": "700",
        "text-anchor": "middle",
      }, ch));
    });
  }

  // ===========================================================================
  // LEFT COLUMN (x=24, w=348)
  // ===========================================================================
  _buildLeftColumn() {
    const x = 24;
    const w = 348;

    // 1. ADIRS (y=18, h=552 — matching overhead.jpg top-left)
    const adirs = drawSubpanelPlate(this.svg, { x, y: 18, w, h: 552, title: "ADIRS", fill: "#4d5b68" });

    // Wide black LED display strip at top
    adirs.appendChild(svgEl("rect", { x: 42, y: 34, width: 264, height: 34, fill: "#05070a", stroke: "#28323c", "stroke-width": 1.5 }));
    this._adirsLcdTxt = svgEl("text", { x: 174, y: 56, fill: "#00ff41", "font-size": 13, "font-weight": "700", "text-anchor": "middle", "letter-spacing": "1.2" }, "");
    adirs.appendChild(this._adirsLcdTxt);

    // DISPLAY bracket over DATA & SYS rotaries
    drawFlowLine(adirs, "54,96 54,88 188,88 188,96");
    drawPanelLabel(adirs, 121, 86, "DISPLAY", { size: 7.8 });

    // DATA rotary (TEST / TK/GS / PPOS / WIND / HDG / STS)
    drawPanelLabel(adirs, 74, 108, "DATA", { size: 7.8 });
    new RotarySelector(adirs, {
      x: 74,
      y: 168,
      radius: 20,
      labelRadius: 34,
      labelFontSize: 6.8,
      positions: [
        { value: "TEST", label: "TEST", angleDeg: -95 },
        { value: "TKGS", label: "TK/GS", angleDeg: -58 },
        { value: "PPOS", label: "PPOS", angleDeg: -20 },
        { value: "WIND", label: "WIND", angleDeg: 18 },
        { value: "HDG", label: "HDG", angleDeg: 56 },
        { value: "STS", label: "STS", angleDeg: 92 },
      ],
      initialIndex: 2,
      onChange: (v) => {
        this._adirsDataMode = v;
      },
    });

    // SYS rotary (OFF / 1 / 2 / 3)
    drawPanelLabel(adirs, 168, 108, "SYS", { size: 7.8 });
    new RotarySelector(adirs, {
      x: 168,
      y: 168,
      radius: 16,
      labelRadius: 28,
      labelFontSize: 7.2,
      positions: [
        { value: "OFF", label: "OFF", angleDeg: -60 },
        { value: "1", label: "1", angleDeg: -20 },
        { value: "2", label: "2", angleDeg: 20 },
        { value: "3", label: "3", angleDeg: 60 },
      ],
      initialIndex: 1,
      onChange: (v) => {
        this._adirsSys = v;
      },
    });

    // ON BAT small amber window
    adirs.appendChild(svgEl("rect", { x: 102, y: 224, width: 42, height: 22, fill: "#0d1116", stroke: "#2b3540", "stroke-width": 1.1 }));
    this._onBatTxt = svgEl("text", { x: 123, y: 238, fill: "#283038", "font-size": 7.5, "font-weight": "700", "text-anchor": "middle" }, "ON BAT");
    adirs.appendChild(this._onBatTxt);

    // 3x4 ADIRS Keypad on right (x=222..326, y=106..244)
    const kpKeys = [
      ["1", "2", "3"],
      ["4", "5", "6"],
      ["7", "8", "9"],
      ["ENT", "0", "CLR"],
    ];
    kpKeys.forEach((row, rIdx) => {
      row.forEach((lbl, cIdx) => {
        const kx = 222 + cIdx * 34;
        const ky = 106 + rIdx * 34;
        adirs.appendChild(svgEl("rect", { x: kx, y: ky, width: 28, height: 28, rx: 2, fill: "#1b222a", stroke: "#586776", "stroke-width": 1 }));
        adirs.appendChild(svgEl("text", { x: kx + 14, y: ky + 17, fill: "#dce5ee", "font-size": lbl.length > 1 ? 7.2 : 9.5, "font-weight": "700", "text-anchor": "middle" }, lbl));
      });
    });

    // Asymmetric Airbus IR 1 | IR 3 | IR 2 & ADR 1 | ADR 3 | ADR 2 (exact match to overhead.jpg!)
    const irUnits = [
      { idx: 1, x: 64 },
      { idx: 3, x: 174 },
      { idx: 2, x: 284 },
    ];
    this._irKorrys = {};
    this._irRotaries = {};
    this._adrKorrys = {};

    for (const u of irUnits) {
      // Top FAULT / ALIGN light block
      this._irKorrys[u.idx] = new KorryButton(adirs, {
        x: u.x - 21,
        y: 282,
        label: `IR ${u.idx}`,
        bottomBoxed: false,
      });

      // Middle OFF / NAV / ATT rotary
      this._irRotaries[u.idx] = new RotarySelector(adirs, {
        x: u.x,
        y: 392,
        radius: 17,
        labelRadius: 30,
        labelFontSize: 7.8,
        positions: [
          { value: "OFF", label: "OFF", angleDeg: -48 },
          { value: "NAV", label: "NAV", angleDeg: 0 },
          { value: "ATT", label: "ATT", angleDeg: 48 },
        ],
        initialIndex: 0,
        onChange: (mode) => this.onDispatch(`adirs.ir${u.idx}`, { mode }),
      });

      // Bottom ADR 1 / ADR 3 / ADR 2 Korry
      this._adrKorrys[u.idx] = new KorryButton(adirs, {
        x: u.x - 21,
        y: 472,
        label: `ADR ${u.idx}`,
        onPress: () => this.onDispatch(`adirs.adr${u.idx}`, {}),
      });
    }

    // 2. FLT CTL (Left: ELAC 1, SEC 1, FAC 1) (y=574, h=106)
    const fltCtlL = drawSubpanelPlate(this.svg, { x, y: 574, w, h: 106, title: "FLT CTL", fill: "#4d5b68" });
    this._fltCtlLeftBtns = ["ELAC 1", "SEC 1", "FAC 1"].map((lbl, i) =>
      new KorryButton(fltCtlL, { x: 86 + i * 68, y: 46, label: lbl }),
    );

    // 3. EVAC (y=684, h=102)
    const evac = drawSubpanelPlate(this.svg, { x, y: 684, w, h: 102, title: "EVAC", fill: "#4d5b68" });
    this._kEvacCmd = new KorryButton(evac, { x: 78, y: 46, label: "COMMAND", guarded: true, guardColor: "red" });
    drawPanelLabel(evac, 182, 40, "HORN SHUT OFF", { size: 7.2 });
    evac.appendChild(svgEl("circle", { cx: 182, cy: 64, r: 10, fill: "#181e24", stroke: "#6c7c8c", "stroke-width": 1.2 }));
    new ToggleSwitch(evac, {
      x: 278,
      y: 64,
      title: "CAPT & PURS",
      positions: [
        { value: "BOTH", label: "" },
        { value: "CAPT", label: "CAPT" },
      ],
      initialIndex: 0,
    });

    // 4. EMER ELEC PWR (y=790, h=116)
    const emerEl = drawSubpanelPlate(this.svg, { x, y: 790, w, h: 116, title: "EMER ELEC PWR", fill: "#4d5b68" });
    this._kGen1Line = new KorryButton(emerEl, { x: 94, y: 56, label: "GEN 1 LINE" });
    drawPanelLabel(emerEl, 184, 48, "EMER GEN", { size: 7.5 });
    emerEl.appendChild(svgEl("rect", { x: 162, y: 56, width: 44, height: 42, fill: "#0e1217", stroke: "#2c3640", "stroke-width": 1.2 }));
    this._emerGenFaultTxt = svgEl("text", { x: 184, y: 79, fill: "#28181a", "font-size": 8.5, "font-weight": "700", "text-anchor": "middle" }, "FAULT");
    emerEl.appendChild(this._emerGenFaultTxt);

    this._kRatMan1 = new KorryButton(emerEl, {
      x: 244,
      y: 56,
      label: "MAN ON",
      guarded: true,
      guardColor: "red",
      bottomBoxed: false,
      onPress: () => this.onDispatch("hyd.rat_man", {}),
    });

    // 5. GPWS (y=910, h=104)
    const gpws = drawSubpanelPlate(this.svg, { x, y: 910, w, h: 104, title: "GPWS", fill: "#4d5b68" });
    this._gpwsBtns = [
      { lbl: ["TERR"], x: 24 },
      { lbl: ["SYS"], x: 88 },
      { lbl: ["G/S", "MODE"], x: 152 },
      { lbl: ["FLAP", "MODE"], x: 216 },
      { lbl: ["LDG", "FLAP 3"], x: 280 },
    ].map((it) => new KorryButton(gpws, { x: it.x, y: 48, labelLines: it.lbl }));

    // 6. RCDR (y=1018, h=98)
    const rcdr = drawSubpanelPlate(this.svg, { x, y: 1018, w, h: 98, title: "RCDR", fill: "#4d5b68" });
    this._kGndCtl = new KorryButton(rcdr, { x: 86, y: 44, label: "GND CTL", bottomBoxed: false });
    drawPanelLabel(rcdr, 186, 40, "CVR ERASE", { size: 7.5 });
    rcdr.appendChild(svgEl("circle", { cx: 186, cy: 64, r: 10, fill: "#181e24", stroke: "#6c7c8c", "stroke-width": 1.2 }));
    drawPanelLabel(rcdr, 268, 40, "CVR TEST", { size: 7.5 });
    rcdr.appendChild(svgEl("circle", { cx: 268, cy: 64, r: 10, fill: "#181e24", stroke: "#6c7c8c", "stroke-width": 1.2 }));

    // 7. OXYGEN (y=1120, h=108)
    const oxy = drawSubpanelPlate(this.svg, { x, y: 1120, w, h: 108, title: "OXYGEN", fill: "#4d5b68" });
    this._kMaskMan = new KorryButton(oxy, { x: 66, y: 52, label: "MASK MAN ON", guarded: true, guardColor: "red" });
    this._kPaxOxy = new KorryButton(oxy, { x: 152, y: 52, label: "PASSENGER", bottomBoxed: false });
    this._kCrewOxy = new KorryButton(oxy, {
      x: 248,
      y: 52,
      label: "CREW SUPPLY",
      onPress: () => this.onDispatch("ovhd.crew_oxy", {}),
    });

    // 8. CALLS (y=1232, h=94)
    const calls = drawSubpanelPlate(this.svg, { x, y: 1232, w, h: 94, title: "CALLS", fill: "#4d5b68" });
    ["MECH", "ALL", "FWD", "AFT"].forEach((lbl, idx) => {
      const cx = 52 + idx * 56;
      drawPanelLabel(calls, cx, 40, lbl, { size: 7.5 });
      calls.appendChild(svgEl("circle", { cx, cy: 60, r: 10, fill: "#181e24", stroke: "#6c7c8c", "stroke-width": 1.2 }));
    });
    this._kEmerCall = new KorryButton(calls, { x: 276, y: 42, w: 40, h: 38, label: "EMER", guarded: true, guardColor: "red" });

    // 9. WIPER / RAIN RPLNT (Left Angled Wing Trapezium, y=1330..1524)
    const wiperL = svgEl("g", { transform: `translate(${x}, 1330)` });
    wiperL.appendChild(svgEl("polygon", {
      points: `2,2 ${w - 2},2 ${w - 2},192 2,60`,
      fill: "#4d5b68",
      stroke: "#6a7b8c",
      "stroke-width": 1,
    }));
    drawPanelLabel(wiperL, 108, 22, "RAIN RPLNT", { size: 8.5 });
    wiperL.appendChild(svgEl("circle", { cx: 108, cy: 44, r: 11, fill: "#181e24", stroke: "#6c7c8c", "stroke-width": 1.2 }));
    new RotarySelector(wiperL, {
      x: 236,
      y: 78,
      radius: 17,
      labelRadius: 30,
      labelFontSize: 7.5,
      title: "WIPER",
      positions: [
        { value: "OFF", label: "OFF", angleDeg: -35 },
        { value: "SLOW", label: "SLOW", angleDeg: 25 },
        { value: "FAST", label: "FAST", angleDeg: 80 },
      ],
      initialIndex: 0,
    });
    this.svg.appendChild(wiperL);
  }

  // ===========================================================================
  // CENTER COLUMN (x=376, w=748)
  // ===========================================================================
  _buildCenterColumn() {
    const x = 376;
    const w = 748;

    // 1. Upper Blank / OBS AUDIO Plate (y=18, h=164)
    const topBlank = drawSubpanelPlate(this.svg, { x, y: 18, w, h: 164, fill: "#4d5b68" });
    new ToggleSwitch(topBlank, {
      x: 78,
      y: 86,
      title: "OBS AUDIO ENT",
      positions: [
        { value: "OFF", label: "OFF" },
        { value: "ON", label: "ON" },
      ],
      initialIndex: 0,
    });

    // 2. FIRE Panel: ENG 1 | APU | ENG 2 (y=186, h=168)
    const fire = drawSubpanelPlate(this.svg, { x, y: 186, w, h: 168, fill: "#4d5b68" });
    this._drawVertStencil(fire, 14, 58, "FIRE");
    this._drawVertStencil(fire, w - 14, 58, "FIRE");

    // APU center divider lines
    drawFlowLine(fire, "288,12 288,156");
    drawFlowLine(fire, "460,12 460,156");

    // ENG 1 Fire section
    this._kFire1Ag1 = new KorryButton(fire, {
      x: 34,
      y: 48,
      label: "AGENT 1",
      bottomBoxed: false,
      onPress: () => this.onDispatch("engines.fire1_agent1", {}),
    });
    this._fhEng1 = new FireHandle(fire, {
      x: 102,
      y: 38,
      w: 104,
      h: 68,
      title: "ENG 1",
      onPullToggle: (pulled) => this.onDispatch("engines.fire1_pull", { pulled }),
    });
    this._kFire1Ag2 = new KorryButton(fire, {
      x: 226,
      y: 48,
      label: "AGENT 2",
      bottomBoxed: false,
      onPress: () => this.onDispatch("engines.fire1_agent2", {}),
    });

    // APU Fire section
    this._fhApu = new FireHandle(fire, {
      x: 322,
      y: 28,
      w: 104,
      h: 64,
      title: "APU",
      onPullToggle: (pulled) => this.onDispatch("apu.fire_pull", { pulled }),
    });
    this._kFireApuAg = new KorryButton(fire, {
      x: 304,
      y: 112,
      w: 40,
      h: 38,
      label: "AGENT",
      bottomBoxed: false,
      onPress: () => this.onDispatch("apu.agent_disch", {}),
    });

    // ENG 2 Fire section
    this._kFire2Ag1 = new KorryButton(fire, {
      x: 480,
      y: 48,
      label: "AGENT 1",
      bottomBoxed: false,
      onPress: () => this.onDispatch("engines.fire2_agent1", {}),
    });
    this._fhEng2 = new FireHandle(fire, {
      x: 548,
      y: 38,
      w: 104,
      h: 68,
      title: "ENG 2",
      onPullToggle: (pulled) => this.onDispatch("engines.fire2_pull", { pulled }),
    });
    this._kFire2Ag2 = new KorryButton(fire, {
      x: 672,
      y: 48,
      label: "AGENT 2",
      bottomBoxed: false,
      onPress: () => this.onDispatch("engines.fire2_agent2", {}),
    });

    // 3. HYD & FUEL Integrated Schematic Panel (y=358, h=332)
    const hydFuel = drawSubpanelPlate(this.svg, { x, y: 358, w, h: 332, fill: "#4d5b68" });
    this._drawVertStencil(hydFuel, 14, 54, "HYD");
    this._drawVertStencil(hydFuel, w - 14, 54, "HYD");
    this._drawVertStencil(hydFuel, 14, 210, "FUEL");
    this._drawVertStencil(hydFuel, w - 14, 210, "FUEL");

    // HYD Headers & Flow Lines
    for (const [hx, htxt] of [[150, "GREEN"], [374, "BLUE"], [590, "YELLOW"]]) {
      hydFuel.appendChild(svgEl("rect", { x: hx - 28, y: 14, width: 56, height: 15, fill: "none", stroke: "#dce5ee", "stroke-width": 1 }));
      drawPanelLabel(hydFuel, hx, 25, htxt, { size: 8.2 });
    }
    drawFlowLine(hydFuel, "150,29 150,68");
    drawFlowLine(hydFuel, "374,29 374,64");
    drawFlowLine(hydFuel, "590,29 590,68");
    drawFlowLine(hydFuel, "150,46 456,46");
    drawFlowLine(hydFuel, "520,46 590,46");
    drawFlowLine(hydFuel, "264,46 264,62");
    drawFlowLine(hydFuel, "590,56 672,56 672,68");

    this._kHydG = new KorryButton(hydFuel, {
      x: 129,
      y: 88,
      label: "ENG 1 PUMP",
      onPress: () => this.onDispatch("hyd.eng1_pump", {}),
    });
    this._kHydRat = new KorryButton(hydFuel, {
      x: 243,
      y: 92,
      label: "RAT MAN ON",
      guarded: true,
      guardColor: "red",
      bottomBoxed: false,
      onPress: () => this.onDispatch("hyd.rat_man", {}),
    });
    this._kHydBlue = new KorryButton(hydFuel, {
      x: 353,
      y: 84,
      label: "ELEC PUMP",
      sideAuto: true,
      onPress: () => this.onDispatch("hyd.blue_elec", {}),
    });
    this._kHydPtu = new KorryButton(hydFuel, {
      x: 462,
      y: 72,
      label: "PTU",
      sideAuto: true,
      onPress: () => this.onDispatch("hyd.ptu", {}),
    });
    this._kHydYEng = new KorryButton(hydFuel, {
      x: 569,
      y: 88,
      label: "ENG 2 PUMP",
      onPress: () => this.onDispatch("hyd.eng2_pump", {}),
    });
    this._kHydYElec = new KorryButton(hydFuel, {
      x: 651,
      y: 88,
      label: "ELEC PUMP",
      bottomBoxed: false,
      onPress: () => this.onDispatch("hyd.yellow_elec", {}),
    });

    // Horizontal separator between HYD and FUEL
    drawFlowLine(hydFuel, "28,154 720,154", { color: "#6c7c8c", width: 1 });

    // FUEL Headers, X-FEED & 7 Pump Korrys
    for (const [fx, ftxt] of [[150, "ENG 1"], [286, "APU"], [590, "ENG 2"]]) {
      hydFuel.appendChild(svgEl("rect", { x: fx - 24, y: 164, width: 48, height: 15, fill: "none", stroke: "#dce5ee", "stroke-width": 1 }));
      drawPanelLabel(hydFuel, fx, 175, ftxt, { size: 8.2 });
    }
    drawFlowLine(hydFuel, "150,179 150,236");
    drawFlowLine(hydFuel, "286,179 286,204");
    drawFlowLine(hydFuel, "590,179 590,236");
    drawFlowLine(hydFuel, "150,204 348,204");
    drawFlowLine(hydFuel, "400,204 590,204");
    drawFlowLine(hydFuel, "118,248 118,236 182,236 182,248");
    drawFlowLine(hydFuel, "558,248 558,236 622,236 622,248");

    this._kFuelXfeed = new KorryButton(hydFuel, {
      x: 353,
      y: 184,
      label: "X FEED",
      bottomBoxed: false,
      onPress: () => this.onDispatch("fuel.xfeed", {}),
    });

    drawPanelLabel(hydFuel, 150, 246, "L TK PUMPS", { size: 8 });
    this._kLtk1 = new KorryButton(hydFuel, { x: 97, y: 266, label: "1", onPress: () => this.onDispatch("fuel.ltkp1", {}) });
    this._kLtk2 = new KorryButton(hydFuel, { x: 161, y: 266, label: "2", onPress: () => this.onDispatch("fuel.ltkp2", {}) });

    drawPanelLabel(hydFuel, 374, 246, "CTR TK", { size: 8 });
    this._kCtr1 = new KorryButton(hydFuel, { x: 282, y: 266, label: "PUMP 1", onPress: () => this.onDispatch("fuel.ctr1", {}) });
    this._kFuelMode = new KorryButton(hydFuel, { x: 353, y: 266, label: "MODE SEL", sideAuto: true, onPress: () => this.onDispatch("fuel.mode_sel", {}) });
    this._kCtr2 = new KorryButton(hydFuel, { x: 428, y: 266, label: "PUMP 2", onPress: () => this.onDispatch("fuel.ctr2", {}) });

    drawPanelLabel(hydFuel, 590, 246, "R TK PUMPS", { size: 8 });
    this._kRtk1 = new KorryButton(hydFuel, { x: 537, y: 266, label: "1", onPress: () => this.onDispatch("fuel.rtkp1", {}) });
    this._kRtk2 = new KorryButton(hydFuel, { x: 601, y: 266, label: "2", onPress: () => this.onDispatch("fuel.rtkp2", {}) });

    // 4. ELEC Panel (y=694, h=240)
    const elec = drawSubpanelPlate(this.svg, { x, y: 694, w, h: 240, fill: "#4d5b68" });
    this._drawVertStencil(elec, 14, 96, "ELEC");
    this._drawVertStencil(elec, w - 14, 96, "ELEC");

    // BAT 1 | Dual Voltmeters | BAT 2 | AC ESS FEED
    this._kBat1 = new KorryButton(elec, { x: 214, y: 36, label: "BAT 1", onPress: () => this.onDispatch("elec.bat1", {}) });
    drawPanelLabel(elec, 314, 28, "1", { size: 9 });
    drawPanelLabel(elec, 348, 28, "BAT", { size: 9 });
    drawPanelLabel(elec, 382, 28, "2", { size: 9 });
    elec.appendChild(svgEl("rect", { x: 282, y: 34, width: 62, height: 34, fill: "#05070a", stroke: "#28323c", "stroke-width": 1.4 }));
    elec.appendChild(svgEl("rect", { x: 352, y: 34, width: 62, height: 34, fill: "#05070a", stroke: "#28323c", "stroke-width": 1.4 }));
    this._bat1V = svgEl("text", { x: 313, y: 56, fill: "#00ff41", "font-size": 13, "font-weight": "700", "text-anchor": "middle" }, "");
    this._bat2V = svgEl("text", { x: 383, y: 56, fill: "#00ff41", "font-size": 13, "font-weight": "700", "text-anchor": "middle" }, "");
    elec.appendChild(this._bat1V);
    elec.appendChild(this._bat2V);

    this._kBat2 = new KorryButton(elec, { x: 438, y: 36, label: "BAT 2", onPress: () => this.onDispatch("elec.bat2", {}) });
    this._kAcEssFeed = new KorryButton(elec, {
      x: 522,
      y: 64,
      label: "AC ESS FEED",
      onPress: () => this.onDispatch("elec.ac_ess_feed", {}),
    });

    // Bus Labels & Schematic Lines
    for (const [bx, by, btxt] of [
      [152, 42, "DC BUS 1"],
      [152, 108, "AC BUS 1"],
      [374, 108, "AC ESS BUS"],
      [602, 42, "DC BUS 2"],
      [602, 108, "AC BUS 2"],
    ]) {
      elec.appendChild(svgEl("rect", { x: bx - 32, y: by - 11, width: 64, height: 15, fill: "#3c4854", stroke: "#dce5ee", "stroke-width": 1 }));
      drawPanelLabel(elec, bx, by, btxt, { size: 7.5 });
    }
    drawFlowLine(elec, "152,46 152,96");
    drawFlowLine(elec, "602,46 602,96");
    drawFlowLine(elec, "184,104 342,104");
    drawFlowLine(elec, "406,104 570,104");
    drawFlowLine(elec, "152,114 152,162");
    drawFlowLine(elec, "602,114 602,162");
    drawFlowLine(elec, "288,162 288,144 460,144 460,162", { dashed: true });

    this._kGalley = new KorryButton(elec, { x: 48, y: 88, label: "GALLEY" });
    this._kBusTie = new KorryButton(elec, {
      x: 353,
      y: 126,
      label: "BUS TIE",
      sideAuto: true,
      onPress: () => this.onDispatch("elec.bus_tie", {}),
    });

    // Bottom Generator Row: IDG 1, GEN 1, APU GEN, EXT PWR, GEN 2, IDG 2
    this._kIdg1 = new KorryButton(elec, {
      x: 48,
      y: 180,
      label: "IDG 1",
      guarded: true,
      guardColor: "red",
      onPress: () => this.onDispatch("elec.idg1_disc", {}),
    });
    this._kGen1 = new KorryButton(elec, { x: 131, y: 180, label: "GEN 1", onPress: () => this.onDispatch("elec.gen1", {}) });
    this._kApuGen = new KorryButton(elec, { x: 267, y: 180, label: "APU GEN", onPress: () => this.onDispatch("elec.apu_gen", {}) });
    this._kExtPwr = new KorryButton(elec, {
      x: 439,
      y: 180,
      label: "EXT PWR",
      bottomBoxed: false,
      onPress: () => this.onDispatch("elec.ext_pwr", {}),
    });
    this._kGen2 = new KorryButton(elec, { x: 581, y: 180, label: "GEN 2", onPress: () => this.onDispatch("elec.gen2", {}) });
    this._kIdg2 = new KorryButton(elec, {
      x: 662,
      y: 180,
      label: "IDG 2",
      guarded: true,
      guardColor: "red",
      onPress: () => this.onDispatch("elec.idg2_disc", {}),
    });

    // 5. AIR COND & Pneumatic Bleed Panel (y=938, h=274)
    const airCond = drawSubpanelPlate(this.svg, { x, y: 938, w, h: 274, fill: "#4d5b68" });
    this._drawVertStencil(airCond, 14, 72, "AIR");
    this._drawVertStencil(airCond, 14, 132, "COND");
    this._drawVertStencil(airCond, w - 14, 72, "AIR");
    this._drawVertStencil(airCond, w - 14, 132, "COND");

    // PACK FLOW + COCKPIT + FWD CABIN + AFT CABIN rotaries + HOT AIR Korry
    new RotarySelector(airCond, {
      x: 92,
      y: 68,
      radius: 16,
      labelRadius: 28,
      labelFontSize: 7,
      title: "PACK FLOW",
      positions: [
        { value: "LO", label: "LO", angleDeg: -45 },
        { value: "NORM", label: "NORM", angleDeg: 0 },
        { value: "HI", label: "HI", angleDeg: 45 },
      ],
      initialIndex: 1,
    });

    for (const [zx, zlbl] of [[256, "COCKPIT"], [374, "FWD CABIN"], [492, "AFT CABIN"]]) {
      new RotarySelector(airCond, {
        x: zx,
        y: 68,
        radius: 17,
        labelRadius: 29,
        labelFontSize: 6.8,
        title: zlbl,
        positions: [
          { value: "COLD", label: "COLD", angleDeg: -55 },
          { value: "MID", label: "", angleDeg: 0 },
          { value: "HOT", label: "HOT", angleDeg: 55 },
        ],
        initialIndex: 1,
      });
    }
    this._kHotAir = new KorryButton(airCond, { x: 632, y: 46, label: "HOT AIR" });

    // Pneumatic Schematic & PACK 1/2 + ENG 1/2 BLEED + RAM AIR + APU BLEED + X BLEED
    drawFlowLine(airCond, "90,180 90,152 652,152 652,180");
    drawFlowLine(airCond, "152,196 152,152");
    drawFlowLine(airCond, "358,196 358,152");

    this._kPack1 = new KorryButton(airCond, { x: 69, y: 140, label: "PACK 1", onPress: () => this.onDispatch("bleed.pack1", {}) });
    this._kBleed1 = new KorryButton(airCond, { x: 131, y: 214, label: "ENG 1 BLEED", onPress: () => this.onDispatch("bleed.eng1", {}) });
    this._kRamAir = new KorryButton(airCond, { x: 248, y: 214, label: "RAM AIR", guarded: true, guardColor: "black" });
    this._kApuBleed = new KorryButton(airCond, { x: 337, y: 214, label: "APU BLEED", bottomBoxed: false, onPress: () => this.onDispatch("bleed.apu", {}) });

    this._rotXbleed = new RotarySelector(airCond, {
      x: 484,
      y: 224,
      radius: 17,
      labelRadius: 30,
      labelFontSize: 7.5,
      title: "X BLEED",
      positions: [
        { value: "SHUT", label: "SHUT", angleDeg: -52 },
        { value: "AUTO", label: "AUTO", angleDeg: 0 },
        { value: "OPEN", label: "OPEN", angleDeg: 52 },
      ],
      initialIndex: 1,
      onChange: (mode) => this.onDispatch("bleed.xbleed", { mode }),
    });

    this._kBleed2 = new KorryButton(airCond, { x: 572, y: 214, label: "ENG 2 BLEED", onPress: () => this.onDispatch("bleed.eng2", {}) });
    this._kPack2 = new KorryButton(airCond, { x: 632, y: 140, label: "PACK 2", onPress: () => this.onDispatch("bleed.pack2", {}) });

    // 6. Row 6: ANTI ICE | PROBE/WINDOW HEAT | CABIN PRESS (y=1216, h=124)
    const antiPress = drawSubpanelPlate(this.svg, { x, y: 1216, w, h: 124, fill: "#4d5b68" });
    drawFlowLine(antiPress, "304,10 304,114");
    drawFlowLine(antiPress, "424,10 424,114");

    drawPanelLabel(antiPress, 152, 20, "ANTI ICE", { size: 10 });
    this._kWingAi = new KorryButton(antiPress, { x: 34, y: 58, label: "WING", bottomBoxed: false, onPress: () => this.onDispatch("ovhd.wing_anti_ice", {}) });
    this._kEng1Ai = new KorryButton(antiPress, { x: 168, y: 58, label: "ENG 1", bottomBoxed: false, onPress: () => this.onDispatch("ovhd.eng1_anti_ice", {}) });
    this._kEng2Ai = new KorryButton(antiPress, { x: 234, y: 58, label: "ENG 2", bottomBoxed: false, onPress: () => this.onDispatch("ovhd.eng2_anti_ice", {}) });

    drawPanelLabel(antiPress, 364, 20, "PROBE/WINDOW", { size: 8.2 });
    drawPanelLabel(antiPress, 364, 31, "HEAT", { size: 8.2 });
    this._kProbeHeat = new KorryButton(antiPress, {
      x: 338,
      y: 58,
      sideAuto: true,
      bottomBoxed: false,
      onPress: () => this.onDispatch("ovhd.probe_heat", {}),
    });

    drawPanelLabel(antiPress, 584, 20, "CABIN PRESS", { size: 10 });
    new ToggleSwitch(antiPress, {
      x: 468,
      y: 78,
      title: "MAN V/S CTL",
      positions: [
        { value: "UP", label: "UP" },
        { value: "MID", label: "" },
        { value: "DN", label: "DN" },
      ],
      initialIndex: 1,
      labelSide: "right",
    });
    this._kPressMode = new KorryButton(antiPress, { x: 526, y: 58, label: "MODE SEL", sideAuto: true });
    new RotarySelector(antiPress, {
      x: 618,
      y: 78,
      radius: 15,
      labelRadius: 25,
      labelFontSize: 6.5,
      title: "LDG ELEV",
      positions: [
        { value: "AUTO", label: "AUTO", angleDeg: -45 },
        { value: "0", label: "0", angleDeg: 0 },
        { value: "8", label: "8", angleDeg: 45 },
      ],
      initialIndex: 0,
    });
    this._kDitching = new KorryButton(antiPress, { x: 676, y: 58, label: "DITCHING", guarded: true, guardColor: "red", bottomBoxed: false });

    // 7. Bottom Row: EXT LT | APU | INT LT & SIGNS (y=1344, h=180)
    const bot = drawSubpanelPlate(this.svg, { x, y: 1344, w, h: 180, fill: "#4d5b68" });
    drawFlowLine(bot, "324,10 324,170");
    drawFlowLine(bot, "428,10 428,170");

    // EXT LT (x=0..324)
    drawPanelLabel(bot, 162, 18, "EXT LT", { size: 10 });
    this._swStrobe = new ToggleSwitch(bot, {
      x: 42,
      y: 66,
      title: "STROBE",
      positions: [
        { value: "ON", label: "ON" },
        { value: "AUTO", label: "AUTO" },
        { value: "OFF", label: "OFF" },
      ],
      initialIndex: 2,
      labelSide: "right",
      onChange: (mode) => this.onDispatch("ovhd.strobe", { mode }),
    });
    this._swBeacon = new ToggleSwitch(bot, {
      x: 118,
      y: 66,
      title: "BEACON",
      positions: [{ value: true, label: "ON" }, { value: false, label: "OFF" }],
      initialIndex: 1,
      onChange: (on) => this.onDispatch("ovhd.beacon", { on }),
    });
    this._swWing = new ToggleSwitch(bot, {
      x: 184,
      y: 66,
      title: "WING",
      positions: [{ value: true, label: "ON" }, { value: false, label: "OFF" }],
      initialIndex: 1,
      onChange: (on) => this.onDispatch("ovhd.wing", { on }),
    });
    this._swNavLogo = new ToggleSwitch(bot, {
      x: 262,
      y: 66,
      title: "NAV & LOGO",
      positions: [{ value: true, label: "ON" }, { value: false, label: "OFF" }],
      initialIndex: 1,
      onChange: (on) => this.onDispatch("ovhd.nav_logo", { on }),
    });

    this._swRwyTurn = new ToggleSwitch(bot, {
      x: 52,
      y: 140,
      title: "RWY TURN OFF",
      positions: [{ value: true, label: "ON" }, { value: false, label: "OFF" }],
      initialIndex: 1,
      onChange: (on) => this.onDispatch("ovhd.rwy_turnoff", { on }),
    });
    this._swLand = new ToggleSwitch(bot, {
      x: 158,
      y: 140,
      title: "LAND L/R",
      positions: [{ value: true, label: "ON" }, { value: false, label: "RETR" }],
      initialIndex: 1,
      onChange: (on) => this.onDispatch("ovhd.land_lt", { on }),
    });
    this._swNose = new ToggleSwitch(bot, {
      x: 254,
      y: 140,
      title: "NOSE",
      positions: [
        { value: "TO", label: "T.O" },
        { value: "TAXI", label: "TAXI" },
        { value: "OFF", label: "OFF" },
      ],
      initialIndex: 2,
      labelSide: "right",
      onChange: (mode) => this.onDispatch("ovhd.nose", { mode }),
    });

    // APU MASTER SW & START (x=324..428)
    drawPanelLabel(bot, 376, 20, "APU", { size: 10.5 });
    this._kApuMaster = new KorryButton(bot, {
      x: 355,
      y: 48,
      label: "MASTER SW",
      bottomBoxed: false,
      onPress: () => this.onDispatch("apu.master", {}),
    });
    this._kApuStart = new KorryButton(bot, {
      x: 355,
      y: 118,
      label: "START",
      bottomBoxed: false,
      onPress: () => this.onDispatch("apu.start", {}),
    });

    // INT LT & SIGNS (x=428..748)
    drawPanelLabel(bot, 588, 18, "INT LT", { size: 10 });
    drawPanelLabel(bot, 476, 36, "OVHD INTEG", { size: 7 });
    bot.appendChild(svgEl("circle", { cx: 476, cy: 58, r: 13, fill: "#cfd8e2", stroke: "#2b3540", "stroke-width": 1.2 }));
    new ToggleSwitch(bot, {
      x: 562,
      y: 62,
      title: "DOME",
      positions: [
        { value: "BRT", label: "BRT" },
        { value: "DIM", label: "DIM" },
        { value: "OFF", label: "OFF" },
      ],
      initialIndex: 1,
      labelSide: "right",
    });
    new ToggleSwitch(bot, {
      x: 668,
      y: 62,
      title: "ANN LT",
      positions: [
        { value: "TEST", label: "TEST" },
        { value: "BRT", label: "BRT" },
        { value: "DIM", label: "DIM" },
      ],
      initialIndex: 1,
      labelSide: "right",
    });

    drawFlowLine(bot, "436,92 738,92", { color: "#6c7c8c", width: 1 });
    drawPanelLabel(bot, 588, 104, "SIGNS", { size: 9.5 });

    this._swSeatBelts = new ToggleSwitch(bot, {
      x: 476,
      y: 142,
      title: "SEAT BELTS",
      positions: [{ value: true, label: "ON" }, { value: false, label: "OFF" }],
      initialIndex: 1,
      onChange: (on) => this.onDispatch("ovhd.seat_belts", { on }),
    });
    this._swNoSmoking = new ToggleSwitch(bot, {
      x: 568,
      y: 142,
      title: "NO SMOKING",
      positions: [{ value: true, label: "ON" }, { value: false, label: "OFF" }],
      initialIndex: 1,
      onChange: (on) => this.onDispatch("ovhd.no_smoking", { on }),
    });
    this._swEmerExit = new ToggleSwitch(bot, {
      x: 668,
      y: 142,
      title: "EMER EXIT LT",
      positions: [
        { value: "ON", label: "ON" },
        { value: "ARM", label: "ARM" },
        { value: "OFF", label: "OFF" },
      ],
      initialIndex: 2,
      labelSide: "right",
      onChange: (mode) => this.onDispatch("ovhd.emer_exit", { mode }),
    });
  }

  // ===========================================================================
  // RIGHT COLUMN (x=1128, w=348)
  // ===========================================================================
  _buildRightColumn() {
    const x = 1128;
    const w = 348;

    // 1. ACP 3 (y=18, h=188)
    const acp3 = drawSubpanelPlate(this.svg, { x, y: 18, w, h: 188, fill: "#4d5b68" });
    ["VHF1", "VHF2", "VHF3", "HF1", "HF2", "INT", "CAB"].forEach((lbl, idx) => {
      const kx = 18 + idx * 45;
      acp3.appendChild(svgEl("rect", { x: kx, y: 18, width: 38, height: 22, rx: 1.5, fill: "#232b34", stroke: "#586776", "stroke-width": 1 }));
      drawPanelLabel(acp3, kx + 19, 54, lbl, { size: 7.2 });
      acp3.appendChild(svgEl("circle", { cx: kx + 19, cy: 70, r: 9.5, fill: "#cfd8e2", stroke: "#2b3540", "stroke-width": 1.1 }));
    });
    ["VOR1", "VOR2", "MKR", "ILS", "MLS", "ADF1", "ADF2"].forEach((lbl, idx) => {
      const kx = 36 + idx * 45;
      drawPanelLabel(acp3, kx, 134, lbl, { size: 7 });
      acp3.appendChild(svgEl("circle", { cx: kx, cy: 152, r: 9, fill: "#cfd8e2", stroke: "#2b3540", "stroke-width": 1.1 }));
    });

    // 2. RMP 3 (y=210, h=204)
    const rmp3 = drawSubpanelPlate(this.svg, { x, y: 210, w, h: 204, fill: "#4d5b68" });
    drawPanelLabel(rmp3, 84, 24, "ACTIVE", { size: 8.5 });
    drawPanelLabel(rmp3, 254, 24, "STBY/CRS", { size: 8.5 });
    rmp3.appendChild(svgEl("rect", { x: 28, y: 32, width: 112, height: 30, fill: "#05070a", stroke: "#28323c", "stroke-width": 1.4 }));
    rmp3.appendChild(svgEl("rect", { x: 198, y: 32, width: 112, height: 30, fill: "#05070a", stroke: "#28323c", "stroke-width": 1.4 }));
    this._rmp3ActTxt = svgEl("text", { x: 84, y: 53, fill: "#ffaa00", "font-size": 15, "font-weight": "700", "text-anchor": "middle" }, this._rmp3.active);
    this._rmp3StbTxt = svgEl("text", { x: 254, y: 53, fill: "#ffaa00", "font-size": 15, "font-weight": "700", "text-anchor": "middle" }, this._rmp3.stby);
    rmp3.appendChild(this._rmp3ActTxt);
    rmp3.appendChild(this._rmp3StbTxt);

    const xfr3 = svgEl("g", { class: "svg-control", transform: "translate(150, 34)" });
    xfr3.appendChild(svgEl("rect", { x: 0, y: 0, width: 38, height: 26, rx: 2, fill: "#181e24", stroke: "#586776", "stroke-width": 1.1 }));
    xfr3.appendChild(svgEl("text", { x: 19, y: 17, fill: "#00ff41", "font-size": 14, "font-weight": "700", "text-anchor": "middle" }, "↔"));
    xfr3.addEventListener("click", () => {
      const t = this._rmp3.active;
      this._rmp3.active = this._rmp3.stby;
      this._rmp3.stby = t;
    });
    rmp3.appendChild(xfr3);
    rmp3.appendChild(svgEl("circle", { cx: 268, cy: 112, r: 22, fill: "#cfd8e2", stroke: "#2b3540", "stroke-width": 1.3 }));
    rmp3.appendChild(svgEl("circle", { cx: 268, cy: 112, r: 12, fill: "#eef2f6", stroke: "#7a8a9a", "stroke-width": 1.1 }));

    // 3. Smooth Blank Avionics Plate (y=418, h=262 — matching overhead.jpg)
    drawSubpanelPlate(this.svg, { x, y: 418, w, h: 262, fill: "#4d5b68" });

    // 4. FLT CTL 2 (ELAC 2, SEC 2, SEC 3, FAC 2) (y=684, h=108)
    const fltCtlR = drawSubpanelPlate(this.svg, { x, y: 684, w, h: 108, title: "FLT CTL", fill: "#4d5b68" });
    this._fltCtlRightBtns = ["ELAC 2", "SEC 2", "SEC 3", "FAC 2"].map((lbl, idx) =>
      new KorryButton(fltCtlR, { x: 38 + idx * 74, y: 48, label: lbl }),
    );

    // 5. CARGO HEAT & CARGO SMOKE (y=796, h=286)
    const cargo = drawSubpanelPlate(this.svg, { x, y: 796, w, h: 286, title: "CARGO HEAT", fill: "#4d5b68" });
    this._kCargoFwdIsol = new KorryButton(cargo, { x: 42, y: 52, labelLines: ["FWD", "ISOL VALVE"] });
    this._kCargoHotAir = new KorryButton(cargo, { x: 152, y: 52, label: "HOT AIR" });
    this._kCargoAftIsol = new KorryButton(cargo, { x: 262, y: 52, labelLines: ["AFT", "ISOL VALVE"] });

    for (const [cx, clbl] of [[98, "FWD"], [248, "AFT"]]) {
      new RotarySelector(cargo, {
        x: cx,
        y: 148,
        radius: 17,
        labelRadius: 29,
        labelFontSize: 7,
        title: clbl,
        positions: [
          { value: "COLD", label: "COLD", angleDeg: -50 },
          { value: "MID", label: "", angleDeg: 0 },
          { value: "HOT", label: "HOT", angleDeg: 50 },
        ],
        initialIndex: 1,
      });
    }

    drawFlowLine(cargo, "20,192 328,192");
    drawPanelLabel(cargo, 174, 206, "CARGO SMOKE", { size: 9.5 });
    this._kCargoDisch1 = new KorryButton(cargo, { x: 24, y: 232, w: 38, h: 38, label: "DISCH", guarded: true, guardColor: "red" });
    this._kCargoFwdSmk = new KorryButton(cargo, { x: 84, y: 232, w: 42, h: 38, label: "FWD", bottomBoxed: false });
    drawPanelLabel(cargo, 174, 232, "TEST", { size: 7.5 });
    cargo.appendChild(svgEl("circle", { cx: 174, cy: 252, r: 9, fill: "#181e24", stroke: "#6c7c8c", "stroke-width": 1.2 }));
    this._kCargoAftSmk = new KorryButton(cargo, { x: 222, y: 232, w: 42, h: 38, label: "AFT", bottomBoxed: false });
    this._kCargoDisch2 = new KorryButton(cargo, { x: 286, y: 232, w: 38, h: 38, label: "DISCH", guarded: true, guardColor: "red" });

    // 6. VENTILATION (y=1086, h=116)
    const vent = drawSubpanelPlate(this.svg, { x, y: 1086, w, h: 116, title: "VENTILATION", fill: "#4d5b68" });
    this._kBlower = new KorryButton(vent, { x: 42, y: 54, label: "BLOWER", sideAuto: true });
    this._kExtract = new KorryButton(vent, { x: 146, y: 54, label: "EXTRACT", sideAuto: true });
    this._kCabFans = new KorryButton(vent, { x: 262, y: 54, label: "CAB FANS" });

    // 7. ENG MAN START 1/2 & N1 MODE 1/2 (y=1206, h=120)
    const engMan = drawSubpanelPlate(this.svg, { x, y: 1206, w, h: 120, title: "ENG", fill: "#4d5b68" });
    drawPanelLabel(engMan, 92, 34, "MAN START", { size: 8 });
    this._kManStart1 = new KorryButton(engMan, {
      x: 36,
      y: 62,
      label: "1",
      guarded: true,
      guardColor: "black",
      bottomBoxed: false,
      onPress: () => this.onDispatch("engines.man_start1", {}),
    });
    this._kManStart2 = new KorryButton(engMan, {
      x: 106,
      y: 62,
      label: "2",
      guarded: true,
      guardColor: "black",
      bottomBoxed: false,
      onPress: () => this.onDispatch("engines.man_start2", {}),
    });

    drawPanelLabel(engMan, 256, 34, "N1 MODE", { size: 8 });
    this._kN1Mode1 = new KorryButton(engMan, { x: 200, y: 62, label: "1", guarded: true, guardColor: "black" });
    this._kN1Mode2 = new KorryButton(engMan, { x: 270, y: 62, label: "2", guarded: true, guardColor: "black" });

    // 8. WIPER / RAIN RPLNT (Right Angled Wing Trapezium, y=1330..1524)
    const wiperR = svgEl("g", { transform: `translate(${x}, 1330)` });
    wiperR.appendChild(svgEl("polygon", {
      points: `2,2 ${w - 2},2 ${w - 2},60 2,192`,
      fill: "#4d5b68",
      stroke: "#6a7b8c",
      "stroke-width": 1,
    }));
    new RotarySelector(wiperR, {
      x: 98,
      y: 78,
      radius: 17,
      labelRadius: 30,
      labelFontSize: 7.5,
      title: "WIPER",
      positions: [
        { value: "OFF", label: "OFF", angleDeg: -35 },
        { value: "SLOW", label: "SLOW", angleDeg: 25 },
        { value: "FAST", label: "FAST", angleDeg: 80 },
      ],
      initialIndex: 0,
    });
    drawPanelLabel(wiperR, 240, 22, "RAIN RPLNT", { size: 8.5 });
    wiperR.appendChild(svgEl("circle", { cx: 240, cy: 44, r: 11, fill: "#181e24", stroke: "#6c7c8c", "stroke-width": 1.2 }));
    this.svg.appendChild(wiperR);
  }

  // ===========================================================================
  // 10Hz BUS UPDATE
  // ===========================================================================
  update(snapshot) {
    if (!snapshot || !snapshot.bus) return;
    this.snapshot = snapshot;
    const { bus } = snapshot;
    const el = bus.elec;
    const dcLit = el.dc_bat_bus || el.dc_ess || el.ac1 || el.ac2;

    // ADIRS LCD & IR/ADR units
    if (!dcLit || this._adirsSys === "OFF") {
      this._adirsLcdTxt.textContent = "";
    } else if (this._adirsDataMode === "PPOS") {
      const ns = bus.flight.lat >= 0 ? "N" : "S";
      const ew = bus.flight.lon >= 0 ? "E" : "W";
      this._adirsLcdTxt.textContent = `${ns}${Math.abs(bus.flight.lat).toFixed(2)}  ${ew}${Math.abs(bus.flight.lon).toFixed(2)}`;
    } else if (this._adirsDataMode === "HDG") {
      this._adirsLcdTxt.textContent = bus.adirs.hdg_valid ? `HDG ${bus.flight.hdg_deg.toFixed(1)}` : "ALIGNING...";
    } else if (this._adirsDataMode === "STS") {
      this._adirsLcdTxt.textContent = bus.adirs.ir_in_align ? `ALIGN ${bus.adirs.ir1_align_pct.toFixed(0)}%` : "STS NORMAL";
    } else if (this._adirsDataMode === "TKGS") {
      this._adirsLcdTxt.textContent = `GS ${bus.flight.gs_kt.toFixed(0)} KT`;
    } else {
      this._adirsLcdTxt.textContent = "280° / 14 KT";
    }

    const onBat = dcLit && !el.ac1 && !el.ac2 && (bus.adirs.ir1_mode !== "OFF" || bus.adirs.ir2_mode !== "OFF" || bus.adirs.ir3_mode !== "OFF");
    this._onBatTxt.setAttribute("fill", onBat ? "#ffaa00" : "#283038");

    for (const idx of [1, 2, 3]) {
      const mode = bus.adirs[`ir${idx}_mode`];
      const pct = bus.adirs[`ir${idx}_align_pct`];
      const adrOn = bus.adirs[`adr${idx}_on`];
      this._irRotaries[idx].setValue(mode);
      this._irKorrys[idx].setState({
        topText: "FAULT",
        topColor: "AMBER",
        topOn: false,
        botText: "ALIGN",
        botColor: "WHITE",
        botOn: mode !== "OFF" && pct < 100,
        powered: dcLit,
      });
      this._adrKorrys[idx].setState({
        topText: "FAULT",
        topColor: "AMBER",
        topOn: false,
        botText: "OFF",
        botColor: "WHITE",
        botOn: !adrOn,
        latched: adrOn,
        powered: dcLit,
      });
    }

    // Left auxiliary panels
    for (const b of [...this._fltCtlLeftBtns, ...this._fltCtlRightBtns, ...this._gpwsBtns]) {
      b.setState({ powered: dcLit });
    }
    this._kGndCtl.setState({ botText: "ON", botColor: "CYAN", botOn: bus.flight.on_ground, powered: dcLit });
    this._kCrewOxy.setState({ botText: "OFF", botColor: "WHITE", botOn: !bus.ovhd.crew_supply_oxy, latched: bus.ovhd.crew_supply_oxy, powered: dcLit });
    this._kRatMan1.setState({ topText: "ON", topColor: "WHITE", topOn: bus.hyd.rat_deployed, powered: dcLit });

    // FIRE panel
    this._fhEng1.setState({ fire: bus.failures.eng1_fire, pulled: bus.engines.eng1.fire_pb_pulled, powered: dcLit });
    this._kFire1Ag1.setState({
      topText: "SQUIB",
      topColor: "WHITE",
      topOn: bus.engines.eng1.fire_pb_pulled && !bus.engines.eng1.agent1_disch,
      botText: "DISCH",
      botColor: "AMBER",
      botOn: bus.engines.eng1.agent1_disch,
      powered: dcLit,
    });
    this._kFire1Ag2.setState({
      topText: "SQUIB",
      topColor: "WHITE",
      topOn: bus.engines.eng1.fire_pb_pulled && !bus.engines.eng1.agent2_disch,
      botText: "DISCH",
      botColor: "AMBER",
      botOn: bus.engines.eng1.agent2_disch,
      powered: dcLit,
    });

    this._fhApu.setState({ fire: false, pulled: bus.apu.fire_pb_pulled, powered: dcLit });
    this._kFireApuAg.setState({
      topText: "SQUIB",
      topColor: "WHITE",
      topOn: bus.apu.fire_pb_pulled && !bus.apu.agent_disch,
      botText: "DISCH",
      botColor: "AMBER",
      botOn: bus.apu.agent_disch,
      powered: dcLit,
    });

    this._fhEng2.setState({ fire: false, pulled: bus.engines.eng2.fire_pb_pulled, powered: dcLit });
    this._kFire2Ag1.setState({
      topText: "SQUIB",
      topColor: "WHITE",
      topOn: bus.engines.eng2.fire_pb_pulled && !bus.engines.eng2.agent1_disch,
      botText: "DISCH",
      botColor: "AMBER",
      botOn: bus.engines.eng2.agent1_disch,
      powered: dcLit,
    });
    this._kFire2Ag2.setState({
      topText: "SQUIB",
      topColor: "WHITE",
      topOn: bus.engines.eng2.fire_pb_pulled && !bus.engines.eng2.agent2_disch,
      botText: "DISCH",
      botColor: "AMBER",
      botOn: bus.engines.eng2.agent2_disch,
      powered: dcLit,
    });

    // HYD
    const hy = bus.hyd;
    this._kHydG.setState({
      topText: "FAULT",
      topColor: "AMBER",
      topOn: hy.eng1_pump_on && (bus.failures.hyd_g_lo_pr || (bus.engines.eng1.avail && hy.green_psi < 1450)),
      botText: "OFF",
      botColor: "WHITE",
      botOn: !hy.eng1_pump_on,
      latched: hy.eng1_pump_on,
      powered: dcLit,
    });
    this._kHydBlue.setState({
      topText: "FAULT",
      topColor: "AMBER",
      topOn: false,
      botText: "OFF",
      botColor: "WHITE",
      botOn: !hy.blue_elec_pump_on,
      latched: hy.blue_elec_pump_on,
      powered: dcLit,
    });
    this._kHydPtu.setState({
      topText: "FAULT",
      topColor: "AMBER",
      topOn: hy.ptu_auto && bus.failures.hyd_g_lo_pr,
      botText: "OFF",
      botColor: "WHITE",
      botOn: !hy.ptu_auto,
      latched: hy.ptu_auto,
      powered: dcLit,
    });
    this._kHydYEng.setState({
      topText: "FAULT",
      topColor: "AMBER",
      topOn: false,
      botText: "OFF",
      botColor: "WHITE",
      botOn: !hy.eng2_pump_on,
      latched: hy.eng2_pump_on,
      powered: dcLit,
    });
    this._kHydYElec.setState({
      topText: "FAULT",
      topColor: "AMBER",
      topOn: false,
      botText: "ON",
      botColor: "WHITE",
      botOn: hy.yellow_elec_pump_on,
      latched: hy.yellow_elec_pump_on,
      powered: dcLit,
    });

    // FUEL
    const fu = bus.fuel;
    this._kFuelXfeed.setState({
      topText: "OPEN",
      topColor: "GREEN",
      topOn: fu.xfeed_open,
      botText: "ON",
      botColor: "WHITE",
      botOn: fu.xfeed_open,
      latched: fu.xfeed_open,
      powered: dcLit,
    });
    this._kLtk1.setState({ botText: "OFF", botColor: "WHITE", botOn: !fu.ltkp1_on, latched: fu.ltkp1_on, powered: dcLit });
    this._kLtk2.setState({ botText: "OFF", botColor: "WHITE", botOn: !fu.ltkp2_on, latched: fu.ltkp2_on, powered: dcLit });
    this._kCtr1.setState({ botText: "OFF", botColor: "WHITE", botOn: !fu.ctr1_on, latched: fu.ctr1_on, powered: dcLit });
    this._kCtr2.setState({ botText: "OFF", botColor: "WHITE", botOn: !fu.ctr2_on, latched: fu.ctr2_on, powered: dcLit });
    this._kFuelMode.setState({ botText: "MAN", botColor: "WHITE", botOn: fu.mode_sel_man, latched: !fu.mode_sel_man, powered: dcLit });
    this._kRtk1.setState({ botText: "OFF", botColor: "WHITE", botOn: !fu.rtkp1_on, latched: fu.rtkp1_on, powered: dcLit });
    this._kRtk2.setState({ botText: "OFF", botColor: "WHITE", botOn: !fu.rtkp2_on, latched: fu.rtkp2_on, powered: dcLit });

    // ELEC
    this._bat1V.textContent = dcLit ? `${el.bat1_v.toFixed(1)}V` : "";
    this._bat2V.textContent = dcLit ? `${el.bat2_v.toFixed(1)}V` : "";
    this._kBat1.setState({ botText: "OFF", botColor: "WHITE", botOn: !el.bat1_on, latched: el.bat1_on, powered: true });
    this._kBat2.setState({ botText: "OFF", botColor: "WHITE", botOn: !el.bat2_on, latched: el.bat2_on, powered: true });
    this._kAcEssFeed.setState({ botText: "ALTN", botColor: "WHITE", botOn: el.ac_ess_feed_altn, latched: el.ac_ess_feed_altn, powered: dcLit });
    this._kBusTie.setState({ botText: "OFF", botColor: "WHITE", botOn: !el.bus_tie_auto, latched: el.bus_tie_auto, powered: dcLit });
    this._kIdg1.setState({ topText: "FAULT", topColor: "AMBER", topOn: !el.idg1_connected, powered: dcLit });
    this._kIdg2.setState({ topText: "FAULT", topColor: "AMBER", topOn: !el.idg2_connected, powered: dcLit });
    this._kGen1.setState({ topText: "FAULT", topColor: "AMBER", topOn: el.gen1_fault_light, botText: "OFF", botColor: "WHITE", botOn: !el.gen1_on, latched: el.gen1_on, powered: dcLit });
    this._kGen2.setState({ topText: "FAULT", topColor: "AMBER", topOn: el.gen2_fault_light, botText: "OFF", botColor: "WHITE", botOn: !el.gen2_on, latched: el.gen2_on, powered: dcLit });
    this._kApuGen.setState({ botText: "OFF", botColor: "WHITE", botOn: !el.apu_gen_on, latched: el.apu_gen_on, powered: dcLit });
    this._kExtPwr.setState({
      topText: "AVAIL",
      topColor: "GREEN",
      topOn: el.ext_pwr_avail && !el.ext_pwr_on,
      botText: "ON",
      botColor: "CYAN",
      botOn: el.ext_pwr_on,
      latched: el.ext_pwr_on,
      powered: true,
    });

    // AIR COND & BLEED
    const bl = bus.bleed;
    this._kPack1.setState({ topText: "FAULT", topColor: "AMBER", topOn: bl.pack1_on && !bl.pack1_flow && (bus.engines.eng1.avail || bus.apu.avail), botText: "OFF", botColor: "WHITE", botOn: !bl.pack1_on, latched: bl.pack1_on, powered: dcLit });
    this._kPack2.setState({ topText: "FAULT", topColor: "AMBER", topOn: bl.pack2_on && !bl.pack2_flow && (bus.engines.eng2.avail || bus.apu.avail), botText: "OFF", botColor: "WHITE", botOn: !bl.pack2_on, latched: bl.pack2_on, powered: dcLit });
    this._kBleed1.setState({ topText: "FAULT", topColor: "AMBER", topOn: bl.bleed1_fault_light, botText: "OFF", botColor: "WHITE", botOn: !bl.eng1_bleed_on, latched: bl.eng1_bleed_on, powered: dcLit });
    this._kBleed2.setState({ botText: "OFF", botColor: "WHITE", botOn: !bl.eng2_bleed_on, latched: bl.eng2_bleed_on, powered: dcLit });
    this._kApuBleed.setState({ botText: "ON", botColor: "CYAN", botOn: bl.apu_bleed_on, latched: bl.apu_bleed_on, powered: dcLit });
    this._rotXbleed.setValue(bl.xbleed_mode);

    // ANTI ICE / PROBE HEAT / APU / LIGHTS / SIGNS
    const ov = bus.ovhd;
    this._kWingAi.setState({ botText: "ON", botColor: "CYAN", botOn: ov.wing_anti_ice, latched: ov.wing_anti_ice, powered: dcLit });
    this._kEng1Ai.setState({ botText: "ON", botColor: "CYAN", botOn: ov.eng1_anti_ice, latched: ov.eng1_anti_ice, powered: dcLit });
    this._kEng2Ai.setState({ botText: "ON", botColor: "CYAN", botOn: ov.eng2_anti_ice, latched: ov.eng2_anti_ice, powered: dcLit });
    this._kProbeHeat.setState({ botText: "ON", botColor: "CYAN", botOn: !ov.probe_window_heat_auto, latched: !ov.probe_window_heat_auto, powered: dcLit });

    this._kApuMaster.setState({ topText: "FAULT", topColor: "AMBER", topOn: bus.apu.fault, botText: "ON", botColor: "CYAN", botOn: bus.apu.master_sw, latched: bus.apu.master_sw, powered: dcLit });
    this._kApuStart.setState({ topText: "AVAIL", topColor: "GREEN", topOn: bus.apu.avail, botText: "ON", botColor: "CYAN", botOn: bus.apu.starting && !bus.apu.avail, latched: bus.apu.starting, powered: dcLit });

    this._swStrobe.setValue(ov.strobe_mode);
    this._swBeacon.setValue(ov.beacon_on);
    this._swWing.setValue(ov.wing_on);
    this._swNavLogo.setValue(ov.nav_logo_on);
    this._swRwyTurn.setValue(ov.rwy_turnoff_on);
    this._swLand.setValue(ov.land_l_on);
    this._swNose.setValue(ov.nose_mode);
    this._swSeatBelts.setValue(ov.seat_belts_on);
    this._swNoSmoking.setValue(ov.no_smoking_on);
    this._swEmerExit.setValue(ov.emer_exit_lt);

    // Right column RMP 3 & ENG MAN START
    this._rmp3ActTxt.textContent = dcLit ? this._rmp3.active : "";
    this._rmp3StbTxt.textContent = dcLit ? this._rmp3.stby : "";
    this._kManStart1.setState({ botText: "ON", botColor: "CYAN", botOn: bus.engines.man_start_1, latched: bus.engines.man_start_1, powered: dcLit });
    this._kManStart2.setState({ botText: "ON", botColor: "CYAN", botOn: bus.engines.man_start_2, latched: bus.engines.man_start_2, powered: dcLit });
  }
}
