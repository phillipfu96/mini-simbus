/**
 * SdCanvas — 60 FPS HTML5 Canvas 2D Airbus A320 System Display (312 x 312).
 *
 * Renders full vector synoptic pages:
 * - Core 7: ENG, BLEED, PRESS, ELEC, HYD, FUEL, APU
 * - Additional ECP pages: WHEEL, DOOR, COND, FCTL, STS
 * - Persistent bottom status bar: TAT / SAT | UTC | GW KG
 */

const W = 312;
const H = 312;

export class SdCanvas {
  constructor(hostEl) {
    this.canvas = document.createElement("canvas");
    this.canvas.width = W;
    this.canvas.height = H;
    this.canvas.style.display = "block";
    this.canvas.style.width = `${W}px`;
    this.canvas.style.height = `${H}px`;
    hostEl.appendChild(this.canvas);
    this.ctx = this.canvas.getContext("2d");
    this.snapshot = null;
  }

  setSnapshot(snapshot) {
    this.snapshot = snapshot;
  }

  renderFrame() {
    const ctx = this.ctx;
    ctx.fillStyle = "#05070a";
    ctx.fillRect(0, 0, W, H);

    const snap = this.snapshot;
    if (!snap || !snap.bus || !snap.bus.elec.du_powered) {
      return;
    }

    const { bus } = snap;
    const page = bus.ecam.sd_page || "DOOR";

    ctx.textBaseline = "middle";
    ctx.font = "bold 11px 'JetBrains Mono', Consolas, monospace";

    switch (page) {
      case "ELEC":
        this._drawElec(ctx, bus);
        break;
      case "HYD":
        this._drawHyd(ctx, bus);
        break;
      case "FUEL":
        this._drawFuel(ctx, bus);
        break;
      case "APU":
        this._drawApu(ctx, bus);
        break;
      case "BLEED":
        this._drawBleed(ctx, bus);
        break;
      case "PRESS":
        this._drawPress(ctx, bus);
        break;
      case "WHEEL":
        this._drawWheel(ctx, bus);
        break;
      case "DOOR":
        this._drawDoor(ctx, bus);
        break;
      case "STS":
        this._drawSts(ctx, bus);
        break;
      case "COND":
      case "FCTL":
      case "ENG":
      default:
        this._drawEng(ctx, bus, page);
        break;
    }

    this._drawFooter(ctx, bus);
  }

  _drawPageTitle(ctx, title) {
    ctx.fillStyle = "#f0f4f8";
    ctx.font = "bold 11px 'JetBrains Mono', Consolas, monospace";
    ctx.textAlign = "left";
    ctx.fillText(title, 10, 16);
    ctx.strokeStyle = "#f0f4f8";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(10, 24);
    ctx.lineTo(10 + title.length * 6.8, 24);
    ctx.stroke();
  }

  // 1. ELEC SYNOPTIC
  _drawElec(ctx, bus) {
    this._drawPageTitle(ctx, "ELEC");
    const el = bus.elec;

    // BAT 1 & BAT 2 boxes at top
    this._box(ctx, 24, 34, 68, 32, "BAT 1", `${el.bat1_v.toFixed(1)}V`, el.bat1_on ? "#00ff41" : "#ffaa00");
    this._box(ctx, 220, 34, 68, 32, "BAT 2", `${el.bat2_v.toFixed(1)}V`, el.bat2_on ? "#00ff41" : "#ffaa00");

    // DC 1 | DC BAT | DC ESS | DC 2 bars
    this._busBar(ctx, 20, 82, 72, "DC 1", el.dc1);
    this._busBar(ctx, 118, 52, 76, "DC BAT", el.dc_bat_bus);
    this._busBar(ctx, 118, 96, 76, "DC ESS", el.dc_ess);
    this._busBar(ctx, 220, 82, 72, "DC 2", el.dc2);

    // AC 1 | AC ESS | AC 2 bars
    this._busBar(ctx, 20, 152, 76, "AC 1", el.ac1);
    this._busBar(ctx, 118, 152, 76, "AC ESS", el.ac_ess);
    this._busBar(ctx, 216, 152, 76, "AC 2", el.ac2);

    // Connecting lines
    ctx.strokeStyle = el.ac1 || el.ac2 ? "#00ff41" : "#566575";
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(56, 98);
    ctx.lineTo(56, 152);
    ctx.moveTo(256, 98);
    ctx.lineTo(256, 152);
    if (el.ac1 && !el.ac_ess_feed_altn) {
      ctx.moveTo(96, 160);
      ctx.lineTo(118, 160);
    } else if (el.ac2 && el.ac_ess_feed_altn) {
      ctx.moveTo(216, 160);
      ctx.lineTo(194, 160);
    }
    ctx.stroke();

    // Bottom generator boxes: GEN 1, APU GEN, EXT PWR, GEN 2
    this._box(ctx, 12, 206, 66, 48, "GEN 1", el.gen1_fault_light ? "FAULT" : `${el.gen1_load_pct.toFixed(0)}%`, el.gen1_fault_light ? "#ffaa00" : "#00ff41");
    this._box(ctx, 86, 206, 66, 48, "APU GEN", bus.apu.avail ? `${el.apu_gen_load_pct.toFixed(0)}%` : "OFF", bus.apu.avail ? "#00ff41" : "#8a99a8");
    this._box(ctx, 160, 206, 66, 48, "EXT PWR", el.ext_pwr_on ? "ON" : (el.ext_pwr_avail ? "AVAIL" : "OFF"), el.ext_pwr_on || el.ext_pwr_avail ? "#00ff41" : "#8a99a8");
    this._box(ctx, 234, 206, 66, 48, "GEN 2", el.gen2_fault_light ? "FAULT" : `${el.gen2_load_pct.toFixed(0)}%`, el.gen2_fault_light ? "#ffaa00" : "#00ff41");
  }

  // 2. HYD SYNOPTIC
  _drawHyd(ctx, bus) {
    this._drawPageTitle(ctx, "HYD");
    const hy = bus.hyd;
    const cols = [
      { x: 64, name: "GREEN", psi: hy.green_psi, pumpOn: hy.eng1_pump_on, src: "ENG 1" },
      { x: 156, name: "BLUE", psi: hy.blue_psi, pumpOn: hy.blue_elec_pump_on, src: "ELEC" },
      { x: 248, name: "YELLOW", psi: hy.yellow_psi, pumpOn: hy.eng2_pump_on, src: "ENG 2" },
    ];

    for (const c of cols) {
      const ok = c.psi >= 1450;
      const col = ok ? "#00ff41" : "#ffaa00";
      ctx.textAlign = "center";
      ctx.font = "bold 10px 'JetBrains Mono', Consolas, monospace";
      ctx.fillStyle = ok ? "#f0f4f8" : "#ffaa00";
      ctx.fillText(c.name, c.x, 42);
      ctx.fillStyle = col;
      ctx.font = "bold 12px 'JetBrains Mono', Consolas, monospace";
      ctx.fillText(String(Math.round(c.psi)), c.x, 62);
      ctx.fillStyle = "#00e5ff";
      ctx.font = "bold 8px 'JetBrains Mono', Consolas, monospace";
      ctx.fillText("PSI", c.x, 75);

      // Vertical pressure line + pump square + reservoir bar
      ctx.strokeStyle = col;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(c.x, 84);
      ctx.lineTo(c.x, 142);
      ctx.moveTo(c.x, 174);
      ctx.lineTo(c.x, 222);
      ctx.stroke();

      ctx.strokeRect(c.x - 14, 142, 28, 32);
      ctx.fillStyle = c.pumpOn ? col : "#ffaa00";
      ctx.font = "bold 9px 'JetBrains Mono', Consolas, monospace";
      ctx.fillText(c.pumpOn ? "I" : "LO", c.x, 158);

      ctx.fillStyle = "#f0f4f8";
      ctx.fillText(c.src, c.x, 236);
    }

    // PTU link between GREEN & YELLOW
    ctx.strokeStyle = hy.ptu_active ? "#00ff41" : (hy.ptu_auto ? "#dce5ee" : "#ffaa00");
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(78, 112);
    ctx.lineTo(234, 112);
    ctx.stroke();
    ctx.fillStyle = "#05070a";
    ctx.fillRect(136, 103, 40, 18);
    ctx.fillStyle = hy.ptu_active ? "#00ff41" : "#f0f4f8";
    ctx.font = "bold 9px 'JetBrains Mono', Consolas, monospace";
    ctx.textAlign = "center";
    ctx.fillText("PTU", 156, 112);
  }

  // 3. FUEL SYNOPTIC
  _drawFuel(ctx, bus) {
    this._drawPageTitle(ctx, "FUEL");
    const fu = bus.fuel;

    ctx.textAlign = "center";
    ctx.font = "bold 10px 'JetBrains Mono', Consolas, monospace";
    ctx.fillStyle = "#f0f4f8";
    ctx.fillText("F.USED 1", 72, 42);
    ctx.fillText("F.USED 2", 240, 42);
    ctx.fillStyle = "#00ff41";
    ctx.fillText(`${fu.fu_eng1_kg.toFixed(0)} KG`, 72, 56);
    ctx.fillText(`${fu.fu_eng2_kg.toFixed(0)} KG`, 240, 56);

    // Feed manifold & X-FEED valve
    ctx.strokeStyle = "#00ff41";
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(72, 70);
    ctx.lineTo(72, 150);
    ctx.moveTo(240, 70);
    ctx.lineTo(240, 150);
    if (fu.xfeed_open) {
      ctx.moveTo(72, 108);
      ctx.lineTo(240, 108);
    }
    ctx.stroke();

    ctx.strokeStyle = fu.xfeed_open ? "#00ff41" : "#dce5ee";
    ctx.beginPath();
    ctx.arc(156, 108, 11, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = fu.xfeed_open ? "#00ff41" : "#8a99a8";
    ctx.font = "bold 8px 'JetBrains Mono', Consolas, monospace";
    ctx.fillText("XFEED", 156, 90);

    // Left / Center / Right Wing Tank Polygons
    this._tankBox(ctx, 18, 156, 86, 66, "LEFT", fu.left_kg, fu.left_press_ok);
    this._tankBox(ctx, 113, 156, 86, 66, "CTR", fu.center_kg, fu.center_press_ok);
    this._tankBox(ctx, 208, 156, 86, 66, "RIGHT", fu.right_kg, fu.right_press_ok);

    ctx.textAlign = "left";
    ctx.fillStyle = "#f0f4f8";
    ctx.font = "bold 10.5px 'JetBrains Mono', Consolas, monospace";
    ctx.fillText("FOB:", 18, 248);
    ctx.fillStyle = "#00ff41";
    ctx.fillText(`${fu.fob_kg.toFixed(0)} KG`, 58, 248);
  }

  // 4. APU SYNOPTIC
  _drawApu(ctx, bus) {
    this._drawPageTitle(ctx, "APU");
    const apu = bus.apu;

    if (apu.avail) {
      ctx.fillStyle = "#00ff41";
      ctx.font = "bold 13px 'JetBrains Mono', Consolas, monospace";
      ctx.textAlign = "center";
      ctx.fillText("AVAIL", 156, 36);
    }

    // APU GEN + APU BLEED top boxes
    this._box(ctx, 36, 54, 96, 44, "APU GEN", `${bus.elec.apu_gen_load_pct.toFixed(0)}%  115V`, bus.apu.avail ? "#00ff41" : "#8a99a8");
    this._box(ctx, 180, 54, 96, 44, "BLEED", bus.bleed.apu_bleed_valve_open ? `${bus.bleed.left_duct_psi.toFixed(0)} PSI` : "OFF", bus.bleed.apu_bleed_valve_open ? "#00ff41" : "#8a99a8");

    // N % & EGT C gauges
    ctx.textAlign = "left";
    ctx.fillStyle = "#f0f4f8";
    ctx.font = "bold 11px 'JetBrains Mono', Consolas, monospace";
    ctx.fillText("N", 46, 144);
    ctx.fillStyle = apu.n_pct > 5 ? "#00ff41" : "#8a99a8";
    ctx.fillText(`${apu.n_pct.toFixed(0)} %`, 104, 144);

    ctx.fillStyle = "#f0f4f8";
    ctx.fillText("EGT", 46, 184);
    ctx.fillStyle = apu.egt_c > 650 ? "#ffaa00" : "#00ff41";
    ctx.fillText(`${apu.egt_c.toFixed(0)} °C`, 104, 184);

    // FLAP OPEN status
    ctx.fillStyle = apu.flap_open_pct >= 99 ? "#00ff41" : "#00e5ff";
    ctx.font = "bold 10px 'JetBrains Mono', Consolas, monospace";
    ctx.fillText(
      apu.flap_open_pct >= 99 ? "FLAP OPEN" : (apu.flap_open_pct > 0 ? `FLAP ${apu.flap_open_pct.toFixed(0)}%` : "FLAP CLOSED"),
      180,
      164,
    );
  }

  // 5. BLEED SYNOPTIC
  _drawBleed(ctx, bus) {
    this._drawPageTitle(ctx, "BLEED");
    const bl = bus.bleed;

    // PACK 1 & PACK 2 top boxes
    this._box(ctx, 28, 42, 86, 42, "PACK 1", bl.pack1_flow ? "FLOW ON" : "OFF", bl.pack1_flow ? "#00ff41" : "#ffaa00");
    this._box(ctx, 198, 42, 86, 42, "PACK 2", bl.pack2_flow ? "FLOW ON" : "OFF", bl.pack2_flow ? "#00ff41" : "#ffaa00");

    // Pneumatic ducts + X-BLEED
    const lCol = bl.left_duct_psi >= 20 ? "#00ff41" : "#ffaa00";
    const rCol = bl.right_duct_psi >= 20 ? "#00ff41" : "#ffaa00";

    ctx.strokeStyle = lCol;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(71, 84);
    ctx.lineTo(71, 210);
    ctx.stroke();

    ctx.strokeStyle = rCol;
    ctx.beginPath();
    ctx.moveTo(241, 84);
    ctx.lineTo(241, 210);
    ctx.stroke();

    if (bl.xbleed_valve_open) {
      ctx.strokeStyle = "#00ff41";
      ctx.beginPath();
      ctx.moveTo(71, 138);
      ctx.lineTo(241, 138);
      ctx.stroke();
    }

    ctx.fillStyle = "#05070a";
    ctx.fillRect(132, 126, 48, 24);
    ctx.strokeStyle = bl.xbleed_valve_open ? "#00ff41" : "#dce5ee";
    ctx.strokeRect(132, 126, 48, 24);
    ctx.fillStyle = bl.xbleed_valve_open ? "#00ff41" : "#dce5ee";
    ctx.font = "bold 8.5px 'JetBrains Mono', Consolas, monospace";
    ctx.textAlign = "center";
    ctx.fillText(bl.xbleed_valve_open ? "OPEN" : "SHUT", 156, 138);

    // Duct PSI readouts + APU / ENG 1 / ENG 2 bleed labels
    ctx.font = "bold 11px 'JetBrains Mono', Consolas, monospace";
    ctx.fillStyle = lCol;
    ctx.fillText(`${bl.left_duct_psi.toFixed(0)} PSI`, 71, 178);
    ctx.fillStyle = rCol;
    ctx.fillText(`${bl.right_duct_psi.toFixed(0)} PSI`, 241, 178);

    ctx.font = "bold 9.5px 'JetBrains Mono', Consolas, monospace";
    ctx.fillStyle = bl.bleed1_fault_light ? "#ffaa00" : "#f0f4f8";
    ctx.fillText("ENG 1", 71, 228);
    ctx.fillStyle = bl.apu_bleed_valve_open ? "#00ff41" : "#8a99a8";
    ctx.fillText("APU", 156, 228);
    ctx.fillStyle = "#f0f4f8";
    ctx.fillText("ENG 2", 241, 228);
  }

  // 6. CABIN PRESS SYNOPTIC
  _drawPress(ctx, bus) {
    this._drawPageTitle(ctx, "CAB PRESS");
    const fl = bus.flight;
    const cabAlt = Math.min(7800, Math.round(fl.ground_elev_ft + Math.max(0, fl.alt_ft - fl.ground_elev_ft) * 0.18));
    const deltaPsi = Math.min(8.6, Math.max(0.0, (fl.alt_ft - cabAlt) * 0.00028));
    const cabVs = Math.round(fl.vs_fpm * 0.22);

    this._box(ctx, 20, 62, 84, 58, "DELTA P", `${deltaPsi.toFixed(1)} PSI`, "#00ff41");
    this._box(ctx, 114, 62, 84, 58, "CAB V/S", `${cabVs >= 0 ? "+" : ""}${cabVs} FPM`, "#00ff41");
    this._box(ctx, 208, 62, 84, 58, "CAB ALT", `${cabAlt} FT`, "#00ff41");

    ctx.textAlign = "center";
    ctx.fillStyle = "#00ff41";
    ctx.font = "bold 10px 'JetBrains Mono', Consolas, monospace";
    ctx.fillText("SYS 1 ACTIVE   LDG ELEV AUTO", 156, 174);
    ctx.fillStyle = "#00e5ff";
    ctx.fillText(fl.on_ground ? "OUTFLOW VALVE: FULL OPEN" : "OUTFLOW VALVE: MODULATING", 156, 204);
  }

  // 7. ENG / SECONDARY ENGINE PARAMETERS (+ COND / FCTL summary)
  _drawEng(ctx, bus, page) {
    this._drawPageTitle(ctx, page === "ENG" ? "ENGINE" : page);
    const e1 = bus.engines.eng1;
    const e2 = bus.engines.eng2;

    const rows = [
      ["OIL PSI", e1.oil_psi.toFixed(0), e2.oil_psi.toFixed(0)],
      ["OIL °C", e1.oil_temp_c.toFixed(0), e2.oil_temp_c.toFixed(0)],
      ["VIB N1", (e1.avail ? 0.6 : 0.0).toFixed(1), (e2.avail ? 0.5 : 0.0).toFixed(1)],
      ["VIB N2", (e1.avail ? 0.4 : 0.0).toFixed(1), (e2.avail ? 0.4 : 0.0).toFixed(1)],
      ["F.USED KG", bus.fuel.fu_eng1_kg.toFixed(0), bus.fuel.fu_eng2_kg.toFixed(0)],
      ["START VLV", e1.starter_valve_open ? "OPEN" : "CLSD", e2.starter_valve_open ? "OPEN" : "CLSD"],
      ["IGNITER", e1.igniter_on ? "A+B" : "---", e2.igniter_on ? "A+B" : "---"],
    ];

    ctx.font = "bold 10px 'JetBrains Mono', Consolas, monospace";
    rows.forEach(([lbl, v1, v2], idx) => {
      const y = 54 + idx * 29;
      ctx.textAlign = "center";
      ctx.fillStyle = "#00ff41";
      ctx.fillText(v1, 74, y);
      ctx.fillStyle = "#f0f4f8";
      ctx.fillText(lbl, 156, y);
      ctx.fillStyle = "#00ff41";
      ctx.fillText(v2, 238, y);
    });
  }

  // WHEEL SYNOPTIC
  _drawWheel(ctx, bus) {
    this._drawPageTitle(ctx, "WHEEL");
    const fl = bus.flight;

    // 3 green gear down triangles (Nose, Left, Right)
    const gears = [
      { x: 156, y: 66, lbl: "NOSE" },
      { x: 76, y: 122, lbl: "L MAIN" },
      { x: 236, y: 122, lbl: "R MAIN" },
    ];
    for (const g of gears) {
      ctx.textAlign = "center";
      ctx.font = "bold 9px 'JetBrains Mono', Consolas, monospace";
      ctx.fillStyle = "#f0f4f8";
      ctx.fillText(g.lbl, g.x, g.y - 16);
      if (fl.gear_pos_pct >= 99) {
        ctx.strokeStyle = "#00ff41";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(g.x - 10, g.y - 6);
        ctx.lineTo(g.x + 10, g.y - 6);
        ctx.lineTo(g.x, g.y + 10);
        ctx.closePath();
        ctx.stroke();
      } else if (fl.gear_pos_pct > 1) {
        ctx.fillStyle = "#ff2a2a";
        ctx.fillText("UNLK", g.x, g.y);
      } else {
        ctx.fillStyle = "#8a99a8";
        ctx.fillText("UP", g.x, g.y);
      }
    }

    ctx.textAlign = "center";
    ctx.font = "bold 10px 'JetBrains Mono', Consolas, monospace";
    ctx.fillStyle = "#00ff41";
    ctx.fillText(`NORM BRK     AUTO BRK: ${fl.autobrake}`, 156, 192);
    ctx.fillStyle = "#00e5ff";
    ctx.fillText("BRAKE TEMP:  110°C  115°C  112°C  110°C", 156, 224);
  }

  // DOOR / OXY SYNOPTIC
  _drawDoor(ctx, bus) {
    this._drawPageTitle(ctx, "DOOR / OXY");
    ctx.strokeStyle = "#dce5ee";
    ctx.lineWidth = 1.5;
    // Fuselage outline
    ctx.strokeRect(122, 48, 68, 196);

    const doors = [
      [58, "FWD"],
      [126, "EMER"],
      [212, "AFT"],
    ];
    ctx.font = "bold 9px 'JetBrains Mono', Consolas, monospace";
    for (const [dy, name] of doors) {
      ctx.fillStyle = "#00ff41";
      ctx.fillRect(116, dy, 8, 14);
      ctx.fillRect(188, dy, 8, 14);
      ctx.textAlign = "right";
      ctx.fillText(name, 110, dy + 7);
      ctx.textAlign = "left";
      ctx.fillText(name, 202, dy + 7);
    }
    ctx.textAlign = "right";
    ctx.fillStyle = "#00ff41";
    ctx.fillText("CKPT OXY 1850 PSI", W - 12, 34);
  }

  // STS (STATUS) PAGE
  _drawSts(ctx, bus) {
    this._drawPageTitle(ctx, "STATUS");
    const ec = bus.ecam;
    ctx.textAlign = "left";
    ctx.font = "bold 11px 'JetBrains Mono', Consolas, monospace";

    if (ec.sts_normal) {
      ctx.fillStyle = "#00ff41";
      ctx.fillText("NORMAL", 24, 96);
      return;
    }

    ctx.fillStyle = "#ffaa00";
    ctx.fillText("INOP SYS", 18, 56);
    ctx.strokeStyle = "#ffaa00";
    ctx.beginPath();
    ctx.moveTo(18, 64);
    ctx.lineTo(84, 64);
    ctx.stroke();

    ec.inop_systems.slice(0, 8).forEach((sysName, idx) => {
      ctx.fillStyle = "#ffaa00";
      ctx.fillText(sysName, 22, 84 + idx * 20);
    });
  }

  _box(ctx, x, y, w, h, title, val, valCol) {
    ctx.strokeStyle = "#dce5ee";
    ctx.lineWidth = 1.2;
    ctx.strokeRect(x, y, w, h);
    ctx.textAlign = "center";
    ctx.font = "bold 8.5px 'JetBrains Mono', Consolas, monospace";
    ctx.fillStyle = "#f0f4f8";
    ctx.fillText(title, x + w / 2, y + 12);
    ctx.font = "bold 10px 'JetBrains Mono', Consolas, monospace";
    ctx.fillStyle = valCol;
    ctx.fillText(val, x + w / 2, y + h - 12);
  }

  _busBar(ctx, x, y, w, label, powered) {
    ctx.fillStyle = "#171f28";
    ctx.fillRect(x, y, w, 18);
    ctx.strokeStyle = powered ? "#00ff41" : "#ffaa00";
    ctx.lineWidth = 1.3;
    ctx.strokeRect(x, y, w, 18);
    ctx.fillStyle = powered ? "#00ff41" : "#ffaa00";
    ctx.font = "bold 9px 'JetBrains Mono', Consolas, monospace";
    ctx.textAlign = "center";
    ctx.fillText(label, x + w / 2, y + 9);
  }

  _tankBox(ctx, x, y, w, h, title, kg, pressOk) {
    ctx.strokeStyle = pressOk ? "#00ff41" : "#dce5ee";
    ctx.lineWidth = 1.4;
    ctx.strokeRect(x, y, w, h);
    ctx.textAlign = "center";
    ctx.font = "bold 9px 'JetBrains Mono', Consolas, monospace";
    ctx.fillStyle = "#f0f4f8";
    ctx.fillText(title, x + w / 2, y + 16);
    ctx.font = "bold 12px 'JetBrains Mono', Consolas, monospace";
    ctx.fillStyle = "#00ff41";
    ctx.fillText(String(Math.round(kg)), x + w / 2, y + 40);
  }

  _drawFooter(ctx, bus) {
    ctx.strokeStyle = "#dce5ee";
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(6, 274);
    ctx.lineTo(W - 6, 274);
    ctx.moveTo(106, 274);
    ctx.lineTo(106, H - 4);
    ctx.moveTo(198, 274);
    ctx.lineTo(198, H - 4);
    ctx.stroke();

    const sat = Math.round(15 - (bus.flight.alt_ft / 1000) * 1.98);
    const tat = Math.round(sat + (bus.flight.mach ** 2) * 28);
    ctx.font = "bold 9px 'JetBrains Mono', Consolas, monospace";
    ctx.textAlign = "left";
    ctx.fillStyle = "#f0f4f8";
    ctx.fillText("TAT", 10, 286);
    ctx.fillText("SAT", 10, 300);
    ctx.fillStyle = "#00ff41";
    ctx.fillText(`${tat >= 0 ? "+" : ""}${tat} °C`, 38, 286);
    ctx.fillText(`${sat >= 0 ? "+" : ""}${sat} °C`, 38, 300);

    // Sim clock HH:MM
    const s = Math.floor(bus.sim_time_s || 0);
    const hh = String((12 + Math.floor(s / 3600)) % 24).padStart(2, "0");
    const mm = String(Math.floor((s % 3600) / 60)).padStart(2, "0");
    ctx.textAlign = "center";
    ctx.fillStyle = "#00ff41";
    ctx.font = "bold 11px 'JetBrains Mono', Consolas, monospace";
    ctx.fillText(`${hh} H ${mm}`, 152, 293);

    // Gross Weight (ZFW ~54,500 kg + FOB)
    const gw = Math.round(54500 + bus.fuel.fob_kg);
    ctx.textAlign = "left";
    ctx.font = "bold 9px 'JetBrains Mono', Consolas, monospace";
    ctx.fillStyle = "#f0f4f8";
    ctx.fillText("GW", 204, 286);
    ctx.fillText("CG", 204, 300);
    ctx.fillStyle = "#00ff41";
    ctx.fillText(`${gw} KG`, 226, 286);
    ctx.fillText("28.0 %", 226, 300);
  }
}
