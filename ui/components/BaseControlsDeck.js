/**
 * BaseControlsDeck — Fixed-coordinate (1440 x 860 SVG viewBox) Airbus 2D Subpanel Assembly
 * for Milestone 2 shell & component verification.
 *
 * Zero CSS flex/grid inside panels: every Korry, guarded Korry, FireHandle, RotarySelector,
 * ToggleSwitch, LED window, schematic flow line, and DU bezel is placed at exact (x, y) coordinates.
 */

import { svgEl, drawSubpanelPlate, drawFlowLine, drawPanelLabel } from "./svg.js";
import { KorryButton } from "./KorryButton.js";
import { RotarySelector } from "./RotarySelector.js";
import { FireHandle } from "./FireHandle.js";
import { ToggleSwitch } from "./ToggleSwitch.js";

export class BaseControlsDeck {
  constructor(hostEl, { viewName = "MAIN_PANEL", onDispatch }) {
    this.hostEl = hostEl;
    this.viewName = viewName;
    this.onDispatch = onDispatch;

    this.svg = svgEl("svg", {
      viewBox: "0 0 1440 860",
      width: "1440",
      height: "860",
      style: "display:block; background:#1e242b;",
    });

    this._buildDeck();
    this.hostEl.innerHTML = "";
    this.hostEl.appendChild(this.svg);
  }

  setViewName(viewName) {
    this.viewName = viewName;
    if (this.viewTagText) {
      this.viewTagText.textContent = `ACTIVE VIEWPORT: ${viewName}`;
    }
  }

  _buildDeck() {
    // Outer chassis frame
    this.svg.appendChild(svgEl("rect", {
      x: 8,
      y: 8,
      width: 1424,
      height: 844,
      fill: "#3c4854",
      stroke: "#11151a",
      "stroke-width": 3,
    }));

    // =========================================================================
    // SUBPANEL 1: ELEC & APU (x=24, y=22, w=452, h=392)
    // =========================================================================
    const elecPlate = drawSubpanelPlate(this.svg, {
      x: 24,
      y: 22,
      w: 452,
      h: 392,
      title: "ELEC / APU",
      fill: "#4d5b68",
    });

    // Battery digital voltage cutout windows (#05070a) matching overhead.jpg
    drawPanelLabel(elecPlate, 188, 50, "1", { size: 9.5 });
    drawPanelLabel(elecPlate, 226, 50, "BAT", { size: 9.5 });
    drawPanelLabel(elecPlate, 264, 50, "2", { size: 9.5 });
    elecPlate.appendChild(svgEl("rect", { x: 156, y: 56, width: 64, height: 30, fill: "#05070a", stroke: "#28323c", "stroke-width": 1.4 }));
    elecPlate.appendChild(svgEl("rect", { x: 232, y: 56, width: 64, height: 30, fill: "#05070a", stroke: "#28323c", "stroke-width": 1.4 }));
    this.bat1VoltTxt = svgEl("text", { x: 188, y: 76, fill: "#00ff41", "font-size": 13, "font-weight": "700", "text-anchor": "middle" }, "");
    this.bat2VoltTxt = svgEl("text", { x: 264, y: 76, fill: "#00ff41", "font-size": 13, "font-weight": "700", "text-anchor": "middle" }, "");
    elecPlate.appendChild(this.bat1VoltTxt);
    elecPlate.appendChild(this.bat2VoltTxt);

    // Schematic white flow lines terminating cleanly above switch labels
    drawFlowLine(elecPlate, "115,98 115,138 337,138 337,98");
    drawFlowLine(elecPlate, "226,138 226,162");
    drawFlowLine(elecPlate, "115,248 115,226 337,226 337,248");
    drawFlowLine(elecPlate, "188,248 188,226");
    drawFlowLine(elecPlate, "264,248 264,226", { dashed: true });

    // BAT 1 & BAT 2 Korrys
    this.kBat1 = new KorryButton(elecPlate, {
      x: 94,
      y: 54,
      label: "BAT 1",
      onPress: () => this.onDispatch("elec.bat1", {}),
    });
    this.kBat2 = new KorryButton(elecPlate, {
      x: 316,
      y: 54,
      label: "BAT 2",
      onPress: () => this.onDispatch("elec.bat2", {}),
    });

    // BUS TIE Korry with vertical AUTO side legend
    this.kBusTie = new KorryButton(elecPlate, {
      x: 205,
      y: 176,
      label: "BUS TIE",
      sideAuto: true,
      onPress: () => this.onDispatch("elec.bus_tie", {}),
    });

    // Guarded IDG 1, GEN 1, APU GEN, EXT PWR, GEN 2
    this.kIdg1 = new KorryButton(elecPlate, {
      x: 30,
      y: 264,
      label: "IDG 1",
      guarded: true,
      guardColor: "red",
      onPress: () => this.onDispatch("elec.idg1_disc", {}),
    });
    this.kGen1 = new KorryButton(elecPlate, {
      x: 94,
      y: 264,
      label: "GEN 1",
      onPress: () => this.onDispatch("elec.gen1", {}),
    });
    this.kApuGen = new KorryButton(elecPlate, {
      x: 167,
      y: 264,
      label: "APU GEN",
      onPress: () => this.onDispatch("elec.apu_gen", {}),
    });
    this.kExtPwr = new KorryButton(elecPlate, {
      x: 243,
      y: 264,
      label: "EXT PWR",
      bottomBoxed: false,
      onPress: () => this.onDispatch("elec.ext_pwr", {}),
    });
    this.kGen2 = new KorryButton(elecPlate, {
      x: 316,
      y: 264,
      label: "GEN 2",
      onPress: () => this.onDispatch("elec.gen2", {}),
    });

    // APU MASTER SW & START on right column of Subpanel 1
    drawFlowLine(elecPlate, "378,124 378,368");
    drawPanelLabel(elecPlate, 412, 134, "APU", { size: 10.5 });
    this.kApuMaster = new KorryButton(elecPlate, {
      x: 391,
      y: 164,
      label: "MASTER SW",
      bottomBoxed: false,
      onPress: () => this.onDispatch("apu.master", {}),
    });
    this.kApuStart = new KorryButton(elecPlate, {
      x: 391,
      y: 264,
      label: "START",
      bottomBoxed: false,
      onPress: () => this.onDispatch("apu.start", {}),
    });

    // =========================================================================
    // SUBPANEL 2: FIRE, HYD & PNEUMATIC BLEED (x=494, y=22, w=452, h=392)
    // =========================================================================
    const fireHydPlate = drawSubpanelPlate(this.svg, {
      x: 494,
      y: 22,
      w: 452,
      h: 392,
      title: "FIRE / HYD / BLEED",
      fill: "#4d5b68",
    });

    // ENG 1 FIRE handle + AGENT 1 & AGENT 2 squib Korrys
    this.kAgent1 = new KorryButton(fireHydPlate, {
      x: 72,
      y: 62,
      label: "AGENT 1",
      bottomBoxed: false,
      onPress: () => this.onDispatch("engines.fire1_agent1", {}),
    });
    this.fireEng1 = new FireHandle(fireHydPlate, {
      x: 174,
      y: 52,
      w: 104,
      h: 68,
      title: "ENG 1",
      onPullToggle: (pulled) => this.onDispatch("engines.fire1_pull", { pulled }),
    });
    this.kAgent2 = new KorryButton(fireHydPlate, {
      x: 338,
      y: 62,
      label: "AGENT 2",
      bottomBoxed: false,
      onPress: () => this.onDispatch("engines.fire1_agent2", {}),
    });

    // Divider line between FIRE and HYD/BLEED
    drawFlowLine(fireHydPlate, "18,136 434,136");

    // HYD & BLEED flow schematic + controls
    drawPanelLabel(fireHydPlate, 84, 156, "GREEN HYD", { size: 9 });
    drawFlowLine(fireHydPlate, "84,162 84,178");
    drawFlowLine(fireHydPlate, "108,213 160,213");

    this.kHydEng1 = new KorryButton(fireHydPlate, {
      x: 63,
      y: 192,
      label: "ENG 1 PUMP",
      onPress: () => this.onDispatch("hyd.eng1_pump", {}),
    });
    this.kPtu = new KorryButton(fireHydPlate, {
      x: 164,
      y: 192,
      label: "PTU",
      sideAuto: true,
      onPress: () => this.onDispatch("hyd.ptu", {}),
    });

    // BLEED controls + X BLEED rotary
    drawFlowLine(fireHydPlate, "84,298 84,268 302,268");
    this.kBleed1 = new KorryButton(fireHydPlate, {
      x: 63,
      y: 314,
      label: "ENG 1 BLEED",
      onPress: () => this.onDispatch("bleed.eng1", {}),
    });
    this.kApuBleed = new KorryButton(fireHydPlate, {
      x: 164,
      y: 314,
      label: "APU BLEED",
      onPress: () => this.onDispatch("bleed.apu", {}),
    });

    this.rotXBleed = new RotarySelector(fireHydPlate, {
      x: 344,
      y: 320,
      radius: 19,
      title: "X BLEED",
      positions: [
        { value: "SHUT", label: "SHUT", angleDeg: -55 },
        { value: "AUTO", label: "AUTO", angleDeg: 0 },
        { value: "OPEN", label: "OPEN", angleDeg: 55 },
      ],
      initialIndex: 1,
      onChange: (mode) => this.onDispatch("bleed.xbleed", { mode }),
    });

    // =========================================================================
    // SUBPANEL 3: ADIRS, FCU, ENG & EXT LT (x=964, y=22, w=452, h=392)
    // =========================================================================
    const navLtPlate = drawSubpanelPlate(this.svg, {
      x: 964,
      y: 22,
      w: 452,
      h: 392,
      title: "ADIRS / FCU / EXT LT",
      fill: "#4d5b68",
    });

    // ADIRS IR1 rotary + ADR1 Korry
    this.rotIr1 = new RotarySelector(navLtPlate, {
      x: 96,
      y: 102,
      radius: 19,
      title: "IR 1",
      positions: [
        { value: "OFF", label: "OFF", angleDeg: -50 },
        { value: "NAV", label: "NAV", angleDeg: 0 },
        { value: "ATT", label: "ATT", angleDeg: 50 },
      ],
      initialIndex: 0,
      onChange: (mode) => this.onDispatch("adirs.ir1", { mode }),
    });

    this.kAdr1 = new KorryButton(navLtPlate, {
      x: 75,
      y: 166,
      label: "ADR 1",
      onPress: () => this.onDispatch("adirs.adr1", {}),
    });

    // ENG MODE rotary (CRANK / NORM / IGN START)
    this.rotEngMode = new RotarySelector(navLtPlate, {
      x: 238,
      y: 102,
      radius: 20,
      title: "ENG MODE",
      positions: [
        { value: "CRANK", label: "CRANK", angleDeg: -48 },
        { value: "NORM", label: "NORM", angleDeg: 0 },
        { value: "IGN_START", label: "IGN/START", angleDeg: 48 },
      ],
      initialIndex: 1,
      onChange: (mode) => this.onDispatch("engines.mode", { mode }),
    });

    // FCU triple-green-bar pushbuttons (AP 1 & A/THR matching glareshield-center.jpg)
    this.kAp1 = new KorryButton(navLtPlate, {
      x: 332,
      y: 78,
      label: "AP 1",
      fcuBars: true,
      bottomBoxed: false,
      onPress: () => this.onDispatch("fcu.ap1", {}),
    });
    this.kAthr = new KorryButton(navLtPlate, {
      x: 332,
      y: 166,
      label: "A/THR",
      fcuBars: true,
      bottomBoxed: false,
      onPress: () => this.onDispatch("fcu.athr", {}),
    });

    // Divider above EXT LT toggle switches
    drawFlowLine(navLtPlate, "18,242 434,242");
    drawPanelLabel(navLtPlate, 226, 260, "EXT LT / ENG MASTER", { size: 9.5 });

    // Metallic bat-handle ToggleSwitches (3-pos STROBE, 2-pos BEACON, 3-pos NOSE, 2-pos ENG 1 & 2 MASTER)
    this.swStrobe = new ToggleSwitch(navLtPlate, {
      x: 68,
      y: 326,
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

    this.swBeacon = new ToggleSwitch(navLtPlate, {
      x: 168,
      y: 326,
      title: "BEACON",
      positions: [
        { value: true, label: "ON" },
        { value: false, label: "OFF" },
      ],
      initialIndex: 1,
      onChange: (on) => this.onDispatch("ovhd.beacon", { on }),
    });

    this.swNose = new ToggleSwitch(navLtPlate, {
      x: 252,
      y: 326,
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

    this.swMaster1 = new ToggleSwitch(navLtPlate, {
      x: 348,
      y: 326,
      title: "ENG 1",
      positions: [
        { value: true, label: "ON" },
        { value: false, label: "OFF" },
      ],
      initialIndex: 1,
      onChange: (on) => this.onDispatch("engines.master1", { on }),
    });

    this.swMaster2 = new ToggleSwitch(navLtPlate, {
      x: 404,
      y: 326,
      title: "ENG 2",
      positions: [
        { value: true, label: "ON" },
        { value: false, label: "OFF" },
      ],
      initialIndex: 1,
      onChange: (on) => this.onDispatch("engines.master2", { on }),
    });

    // =========================================================================
    // LOWER DISPLAY UNIT BEZEL: LIVE ARINC 429 SYSTEM & ECAM MONITOR (x=24, y=430, w=1392, h=406)
    // =========================================================================
    const duFrame = svgEl("g", { transform: "translate(24, 430)" });
    duFrame.appendChild(svgEl("rect", {
      x: 0,
      y: 0,
      width: 1392,
      height: 406,
      fill: "#1e242b",
      stroke: "#11151a",
      "stroke-width": 2,
    }));
    // CRT screen (#05070a) — strictly blank when bus.elec.du_powered === false (SPEC §4)
    duFrame.appendChild(svgEl("rect", {
      x: 16,
      y: 16,
      width: 1360,
      height: 374,
      fill: "#05070a",
      stroke: "#2d3742",
      "stroke-width": 1.5,
    }));

    this.duContent = svgEl("g", { display: "none" });

    // DU Header & dividers
    this.viewTagText = svgEl("text", {
      x: 34,
      y: 44,
      fill: "#00e5ff",
      "font-size": 13,
      "font-weight": "700",
    }, `ACTIVE VIEWPORT: ${this.viewName}`);
    this.duContent.appendChild(this.viewTagText);

    this.duTopRightText = svgEl("text", {
      x: 1354,
      y: 44,
      fill: "#00ff41",
      "font-size": 13,
      "font-weight": "700",
      "text-anchor": "end",
    }, "");
    this.duContent.appendChild(this.duTopRightText);

    drawFlowLine(this.duContent, "28,56 1364,56", { color: "#3c4854", width: 1.2 });
    drawFlowLine(this.duContent, "470,66 470,378", { color: "#3c4854", width: 1.2 });
    drawFlowLine(this.duContent, "930,66 930,378", { color: "#3c4854", width: 1.2 });

    // Column 1: Propulsion / APU / Fuel / Hyd
    this.col1Lines = [];
    for (let i = 0; i < 11; i++) {
      const t = svgEl("text", { x: 38, y: 84 + i * 26, fill: "#f0f4f8", "font-size": 12.5, "font-weight": "700" }, "");
      this.col1Lines.push(t);
      this.duContent.appendChild(t);
    }

    // Column 2: ECAM E/WD Alerts & Dynamic Checklists + Memos
    this.col2Lines = [];
    for (let i = 0; i < 11; i++) {
      const t = svgEl("text", { x: 490, y: 84 + i * 26, fill: "#00ff41", "font-size": 12.5, "font-weight": "700" }, "");
      this.col2Lines.push(t);
      this.duContent.appendChild(t);
    }

    // Column 3: FMS / NavSnapshot / Flight Kinematics
    this.col3Lines = [];
    for (let i = 0; i < 11; i++) {
      const t = svgEl("text", { x: 950, y: 84 + i * 26, fill: "#00e5ff", "font-size": 12.5, "font-weight": "700" }, "");
      this.col3Lines.push(t);
      this.duContent.appendChild(t);
    }

    duFrame.appendChild(this.duContent);
    this.svg.appendChild(duFrame);
  }

  update(snapshot) {
    if (!snapshot || !snapshot.bus) return;
    const { bus, nav, mcdu } = snapshot;
    const el = bus.elec;
    const dcLit = el.dc_bat_bus || el.dc_ess || el.ac1 || el.ac2;

    // Battery digital displays
    this.bat1VoltTxt.textContent = dcLit ? `${el.bat1_v.toFixed(1)}V` : "";
    this.bat2VoltTxt.textContent = dcLit ? `${el.bat2_v.toFixed(1)}V` : "";

    // Subpanel 1 Korrys
    this.kBat1.setState({
      topText: "FAULT",
      topColor: "AMBER",
      topOn: false,
      botText: "OFF",
      botColor: "WHITE",
      botOn: !el.bat1_on,
      latched: el.bat1_on,
      powered: true,
    });
    this.kBat2.setState({
      topText: "FAULT",
      topColor: "AMBER",
      topOn: false,
      botText: "OFF",
      botColor: "WHITE",
      botOn: !el.bat2_on,
      latched: el.bat2_on,
      powered: true,
    });
    this.kBusTie.setState({
      botText: "OFF",
      botColor: "WHITE",
      botOn: !el.bus_tie_auto,
      latched: el.bus_tie_auto,
      powered: dcLit,
    });
    this.kIdg1.setState({
      topText: "FAULT",
      topColor: "AMBER",
      topOn: !el.idg1_connected,
      latched: !el.idg1_connected,
      powered: dcLit,
    });
    this.kGen1.setState({
      topText: "FAULT",
      topColor: "AMBER",
      topOn: el.gen1_fault_light,
      botText: "OFF",
      botColor: "WHITE",
      botOn: !el.gen1_on,
      latched: el.gen1_on,
      powered: dcLit,
    });
    this.kGen2.setState({
      topText: "FAULT",
      topColor: "AMBER",
      topOn: el.gen2_fault_light,
      botText: "OFF",
      botColor: "WHITE",
      botOn: !el.gen2_on,
      latched: el.gen2_on,
      powered: dcLit,
    });
    this.kApuGen.setState({
      topText: "FAULT",
      topColor: "AMBER",
      topOn: el.apu_gen_on && bus.apu.fault,
      botText: "OFF",
      botColor: "WHITE",
      botOn: !el.apu_gen_on,
      latched: el.apu_gen_on,
      powered: dcLit,
    });
    this.kExtPwr.setState({
      topText: "AVAIL",
      topColor: "GREEN",
      topOn: el.ext_pwr_avail && !el.ext_pwr_on,
      botText: "ON",
      botColor: "CYAN",
      botOn: el.ext_pwr_on,
      latched: el.ext_pwr_on,
      powered: true,
    });
    this.kApuMaster.setState({
      topText: "FAULT",
      topColor: "AMBER",
      topOn: bus.apu.fault,
      botText: "ON",
      botColor: "CYAN",
      botOn: bus.apu.master_sw,
      latched: bus.apu.master_sw,
      powered: dcLit,
    });
    this.kApuStart.setState({
      topText: "AVAIL",
      topColor: "GREEN",
      topOn: bus.apu.avail,
      botText: "ON",
      botColor: "CYAN",
      botOn: bus.apu.starting && !bus.apu.avail,
      latched: bus.apu.starting,
      powered: dcLit,
    });

    // Subpanel 2: Fire, Hyd, Bleed
    this.fireEng1.setState({
      fire: bus.failures.eng1_fire,
      pulled: bus.engines.eng1.fire_pb_pulled,
      powered: dcLit,
    });
    this.kAgent1.setState({
      topText: "SQUIB",
      topColor: "WHITE",
      topOn: bus.engines.eng1.fire_pb_pulled && !bus.engines.eng1.agent1_disch,
      botText: "DISCH",
      botColor: "AMBER",
      botOn: bus.engines.eng1.agent1_disch,
      powered: dcLit,
    });
    this.kAgent2.setState({
      topText: "SQUIB",
      topColor: "WHITE",
      topOn: bus.engines.eng1.fire_pb_pulled && !bus.engines.eng1.agent2_disch,
      botText: "DISCH",
      botColor: "AMBER",
      botOn: bus.engines.eng1.agent2_disch,
      powered: dcLit,
    });
    this.kHydEng1.setState({
      topText: "FAULT",
      topColor: "AMBER",
      topOn: bus.hyd.eng1_pump_on && bus.failures.hyd_g_lo_pr,
      botText: "OFF",
      botColor: "WHITE",
      botOn: !bus.hyd.eng1_pump_on,
      latched: bus.hyd.eng1_pump_on,
      powered: dcLit,
    });
    this.kPtu.setState({
      topText: "FAULT",
      topColor: "AMBER",
      topOn: bus.hyd.ptu_auto && bus.failures.hyd_g_lo_pr,
      botText: "OFF",
      botColor: "WHITE",
      botOn: !bus.hyd.ptu_auto,
      latched: bus.hyd.ptu_auto,
      powered: dcLit,
    });
    this.kBleed1.setState({
      topText: "FAULT",
      topColor: "AMBER",
      topOn: bus.bleed.bleed1_fault_light,
      botText: "OFF",
      botColor: "WHITE",
      botOn: !bus.bleed.eng1_bleed_on,
      latched: bus.bleed.eng1_bleed_on,
      powered: dcLit,
    });
    this.kApuBleed.setState({
      topText: "FAULT",
      topColor: "AMBER",
      topOn: false,
      botText: "ON",
      botColor: "CYAN",
      botOn: bus.bleed.apu_bleed_on,
      latched: bus.bleed.apu_bleed_on,
      powered: dcLit,
    });
    this.rotXBleed.setValue(bus.bleed.xbleed_mode);

    // Subpanel 3: ADIRS, FCU, ENG, EXT LT
    this.rotIr1.setValue(bus.adirs.ir1_mode);
    this.kAdr1.setState({
      topText: "FAULT",
      topColor: "AMBER",
      topOn: false,
      botText: "OFF",
      botColor: "WHITE",
      botOn: !bus.adirs.adr1_on,
      latched: bus.adirs.adr1_on,
      powered: dcLit,
    });
    this.rotEngMode.setValue(bus.engines.mode_selector);
    this.kAp1.setState({
      topColor: "GREEN",
      topOn: bus.fcu.ap1,
      botText: "AP 1",
      botColor: "WHITE",
      botOn: el.du_powered,
      powered: el.du_powered,
    });
    this.kAthr.setState({
      topColor: "GREEN",
      topOn: bus.fcu.athr,
      botText: "A/THR",
      botColor: "WHITE",
      botOn: el.du_powered,
      powered: el.du_powered,
    });
    this.swStrobe.setValue(bus.ovhd.strobe_mode);
    this.swBeacon.setValue(bus.ovhd.beacon_on);
    this.swNose.setValue(bus.ovhd.nose_mode);
    this.swMaster1.setValue(bus.engines.eng1.master_on);
    this.swMaster2.setValue(bus.engines.eng2.master_on);

    // Lower DU Power Rule (SPEC §4: completely black #05070a when du_powered === false)
    if (!el.du_powered) {
      this.duContent.setAttribute("display", "none");
      return;
    }
    this.duContent.setAttribute("display", "inline");

    this.duTopRightText.textContent = `AC1:${el.ac1 ? "ON" : "OFF"}  AC2:${el.ac2 ? "ON" : "OFF"}  AC ESS:${el.ac_ess ? "ON" : "OFF"}  SD:${bus.ecam.sd_page}`;

    // Column 1 lines
    const e1 = bus.engines.eng1;
    const e2 = bus.engines.eng2;
    const c1 = [
      ["ENGINES / APU / SYSTEMS", "#f0f4f8"],
      [`ENG 1: N1 ${e1.n1_pct.toFixed(1)}%  N2 ${e1.n2_pct.toFixed(1)}%  EGT ${e1.egt_c.toFixed(0)}C`, e1.avail ? "#00ff41" : "#8a99a8"],
      [`ENG 2: N1 ${e2.n1_pct.toFixed(1)}%  N2 ${e2.n2_pct.toFixed(1)}%  EGT ${e2.egt_c.toFixed(0)}C`, e2.avail ? "#00ff41" : "#8a99a8"],
      [`FF 1/2: ${e1.ff_kg_h.toFixed(0)} / ${e2.ff_kg_h.toFixed(0)} KG/H   FOB: ${bus.fuel.fob_kg.toFixed(0)} KG`, "#00e5ff"],
      [`APU: N ${bus.apu.n_pct.toFixed(0)}%  EGT ${bus.apu.egt_c.toFixed(0)}C  FLAP ${bus.apu.flap_open_pct.toFixed(0)}%`, bus.apu.avail ? "#00ff41" : "#00e5ff"],
      [`HYD PSI: G ${bus.hyd.green_psi.toFixed(0)}   B ${bus.hyd.blue_psi.toFixed(0)}   Y ${bus.hyd.yellow_psi.toFixed(0)}`, bus.hyd.green_psi < 1500 && e1.avail ? "#ffaa00" : "#00ff41"],
      [`BLEED PSI: L ${bus.bleed.left_duct_psi.toFixed(1)}   R ${bus.bleed.right_duct_psi.toFixed(1)}   XB:${bus.bleed.xbleed_mode}`, "#00ff41"],
      [`PACK 1: ${bus.bleed.pack1_flow ? "FLOW" : "OFF"}   PACK 2: ${bus.bleed.pack2_flow ? "FLOW" : "OFF"}`, "#00e5ff"],
      [`ADIRS: IR1 ${bus.adirs.ir1_align_pct.toFixed(0)}% (${bus.adirs.ir1_mode})  ATT:${bus.adirs.att_valid ? "OK" : "--"}`, bus.adirs.att_valid ? "#00ff41" : "#ffaa00"],
      [`ELEC LOAD: GEN1 ${el.gen1_load_pct.toFixed(0)}%  GEN2 ${el.gen2_load_pct.toFixed(0)}%  APU ${el.apu_gen_load_pct.toFixed(0)}%`, "#00ff41"],
      [`DETENT: ${e1.detent} / ${e2.detent}   PARK BRK: ${bus.flight.park_brk ? "ON" : "OFF"}`, "#f0f4f8"],
    ];
    c1.forEach(([txt, col], idx) => {
      this.col1Lines[idx].textContent = txt;
      this.col1Lines[idx].setAttribute("fill", col);
    });

    // Column 2: ECAM Warnings / Actions / Memos
    const c2 = [["ECAM E/WD & CHECKLISTS", "#f0f4f8"]];
    if (bus.ecam.warnings.length > 0) {
      for (const w of bus.ecam.warnings) {
        const wCol = w.level === "RED" ? "#ff2a2a" : "#ffaa00";
        c2.push([w.title, wCol]);
        for (const act of w.actions) {
          c2.push([`  ${act.done ? "[DONE]" : "-"} ${act.text}`, act.done ? "#00ff41" : "#00e5ff"]);
        }
      }
    } else {
      c2.push(["NO ACTIVE WARNINGS / CAUTIONS", "#00ff41"]);
    }
    c2.push(["--- MEMOS ---", "#8a99a8"]);
    for (const m of bus.ecam.memos) {
      const mc = m.color === "AMBER" ? "#ffaa00" : (m.color === "CYAN" ? "#00e5ff" : "#00ff41");
      c2.push([m.text, mc]);
    }
    while (c2.length < 11) c2.push(["", "#00ff41"]);
    c2.slice(0, 11).forEach(([txt, col], idx) => {
      this.col2Lines[idx].textContent = txt;
      this.col2Lines[idx].setAttribute("fill", col);
    });

    // Column 3: Flight & FMS Coupling
    const fl = bus.flight;
    const routePair = nav.origin && nav.destination ? `${nav.origin}/${nav.destination}` : "----/----";
    const c3 = [
      ["FMS / FCU / KINEMATICS", "#f0f4f8"],
      [`FMA: ${fl.fma_thr || "---"} | ${fl.fma_vert || "---"} | ${fl.fma_lat || "---"} | ${fl.fma_ap || "---"}`, "#00ff41"],
      [`IAS ${fl.ias_kt.toFixed(0)} KT   GS ${fl.gs_kt.toFixed(0)} KT   M ${fl.mach.toFixed(2)}`, "#00ff41"],
      [`ALT ${fl.alt_ft.toFixed(0)} FT   VS ${fl.vs_fpm >= 0 ? "+" : ""}${fl.vs_fpm.toFixed(0)} FPM   HDG ${fl.hdg_deg.toFixed(0)}`, "#00e5ff"],
      [`POS ${fl.lat.toFixed(4)} / ${fl.lon.toFixed(4)}   ${fl.on_ground ? "GND" : "AIR"}`, "#f0f4f8"],
      [`RTE: ${routePair}   FLT: ${nav.flt_nbr}   CRZ: FL${nav.cruise_fl}`, "#00e5ff"],
      [`ACT WPT: ${fl.active_wpt_ident || "-----"}   BRG ${fl.brg_to_active_deg.toFixed(0)}   DIST ${fl.dist_to_active_nm.toFixed(1)} NM`, "#ff44ff"],
      [`TOTAL DIST: ${nav.total_distance_nm.toFixed(1)} NM   LEGS: ${nav.active_legs.length}${nav.tmpy_legs ? " (TMPY)" : ""}`, nav.tmpy_legs ? "#ffaa00" : "#00ff41"],
      [`MCDU PAGE: ${mcdu.page}   SCRATCH: ${mcdu.scratchpad.left || "(EMPTY)"}`, "#f0f4f8"],
      [`FCU TGT: SPD ${bus.fcu.spd_managed ? fl.fms_target_spd_kt + "*" : bus.fcu.spd_kt}  ALT ${bus.fcu.alt_managed ? fl.fms_target_alt_ft + "*" : bus.fcu.alt_ft}`, "#ff44ff"],
      [`VOR1 ${nav.vor1}   VOR2 ${nav.vor2}   ILS ${nav.ils}`, "#00e5ff"],
    ];
    c3.forEach(([txt, col], idx) => {
      this.col3Lines[idx].textContent = txt;
      this.col3Lines[idx].setAttribute("fill", col);
    });
  }
}
