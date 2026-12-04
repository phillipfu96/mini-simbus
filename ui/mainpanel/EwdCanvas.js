/**
 * EwdCanvas — 60 FPS HTML5 Canvas 2D Airbus A320 Engine / Warning Display (312 x 312).
 *
 * Matches docs/references/mainpanel.jpg upper ECAM screen:
 * - Upper engine gauges: Dual N1 circular dials + cyan command bugs, Dual EGT dials, N2 %, FF KG/H
 * - Thrust rating readout top-right (TOGA / FLX / CLB / IDLE / MREV)
 * - FOB: XXXXX KG + SLATS/FLAPS vector schematic (0, 1+F, 2, 3, FULL)
 * - White T-divider separating Left Warning/Checklist area & Right Memo area
 */

const W = 312;
const H = 312;

export class EwdCanvas {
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
    const e1 = bus.engines.eng1;
    const e2 = bus.engines.eng2;

    ctx.textBaseline = "middle";
    ctx.font = "bold 9.5px 'JetBrains Mono', Consolas, monospace";

    // Thrust mode limit top-right
    const det = e1.detent === "REV" || e2.detent === "REV" ? "MREV" : (e1.detent === "IDLE" ? "CLB" : e1.detent);
    const limPct = det === "TOGA" ? "95.0%" : (det === "FLX" ? "88.5%" : "86.5%");
    ctx.textAlign = "right";
    ctx.fillStyle = "#00e5ff";
    ctx.fillText(det, W - 10, 16);
    ctx.fillStyle = "#00ff41";
    ctx.fillText(limPct, W - 10, 29);

    // N1 Dials (Left x=78, Right x=204, y=46, r=30)
    ctx.textAlign = "center";
    ctx.fillStyle = "#f0f4f8";
    ctx.fillText("N1", 141, 34);
    ctx.fillStyle = "#00e5ff";
    ctx.font = "bold 8px 'JetBrains Mono', Consolas, monospace";
    ctx.fillText("%", 141, 46);

    this._drawDial(ctx, 78, 46, 29, e1.n1_pct, 0, 105, 96, e1.avail, this._cmdN1(bus, e1), 1);
    this._drawDial(ctx, 204, 46, 29, e2.n1_pct, 0, 105, 96, e2.avail, this._cmdN1(bus, e2), 1);

    // EGT Dials (Left x=78, Right x=204, y=106, r=25)
    ctx.font = "bold 9.5px 'JetBrains Mono', Consolas, monospace";
    ctx.fillStyle = "#f0f4f8";
    ctx.fillText("EGT", 141, 96);
    ctx.fillStyle = "#00e5ff";
    ctx.font = "bold 8px 'JetBrains Mono', Consolas, monospace";
    ctx.fillText("°C", 141, 107);

    this._drawDial(ctx, 78, 106, 24, e1.egt_c, 0, 950, 850, e1.avail || e1.starting || e1.n2_pct > 5, null, 0);
    this._drawDial(ctx, 204, 106, 24, e2.egt_c, 0, 950, 850, e2.avail || e2.starting || e2.n2_pct > 5, null, 0);

    // N2 & FF Digital Rows
    ctx.font = "bold 9.5px 'JetBrains Mono', Consolas, monospace";
    ctx.textAlign = "center";
    ctx.fillStyle = "#f0f4f8";
    ctx.fillText("N2", 141, 144);
    ctx.fillStyle = "#00e5ff";
    ctx.font = "bold 7.5px 'JetBrains Mono', Consolas, monospace";
    ctx.fillText("%", 141, 154);

    ctx.font = "bold 10.5px 'JetBrains Mono', Consolas, monospace";
    ctx.fillStyle = e1.n2_pct > 2 ? "#00ff41" : "#ffaa00";
    ctx.fillText(e1.n2_pct.toFixed(1), 78, 147);
    ctx.fillStyle = e2.n2_pct > 2 ? "#00ff41" : "#ffaa00";
    ctx.fillText(e2.n2_pct.toFixed(1), 204, 147);

    ctx.font = "bold 9.5px 'JetBrains Mono', Consolas, monospace";
    ctx.fillStyle = "#f0f4f8";
    ctx.fillText("FF", 141, 166);
    ctx.fillStyle = "#00e5ff";
    ctx.font = "bold 7.5px 'JetBrains Mono', Consolas, monospace";
    ctx.fillText("KG/H", 141, 176);

    ctx.font = "bold 10.5px 'JetBrains Mono', Consolas, monospace";
    ctx.fillStyle = e1.avail ? "#00ff41" : "#ffaa00";
    ctx.fillText(String(Math.round(e1.ff_kg_h)), 78, 168);
    ctx.fillStyle = e2.avail ? "#00ff41" : "#ffaa00";
    ctx.fillText(String(Math.round(e2.ff_kg_h)), 204, 168);

    // FOB bottom-left above divider & SLATS/FLAPS schematic bottom-right
    ctx.textAlign = "left";
    ctx.fillStyle = "#f0f4f8";
    ctx.font = "bold 9.5px 'JetBrains Mono', Consolas, monospace";
    ctx.fillText("FOB:", 8, 194);
    ctx.fillStyle = "#00ff41";
    ctx.font = "bold 11px 'JetBrains Mono', Consolas, monospace";
    ctx.fillText(String(Math.round(bus.fuel.fob_kg)).padStart(5, " "), 36, 194);
    ctx.fillStyle = "#00e5ff";
    ctx.font = "bold 8px 'JetBrains Mono', Consolas, monospace";
    ctx.fillText("KG", 80, 194);

    this._drawFlapSchematic(ctx, bus.flight.flaps_idx, 224, 190);

    // Crisp White Airbus E/WD T-Divider (y=206)
    ctx.strokeStyle = "#dce5ee";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(6, 206);
    ctx.lineTo(W - 6, 206);
    ctx.moveTo(194, 206);
    ctx.lineTo(194, H - 6);
    ctx.stroke();

    // Lower Left (x=10..196, y=218..304): Warnings/Checklists OR Left Memos
    this._drawAlertsAndMemos(ctx, bus.ecam);
  }

  _cmdN1(bus, eng) {
    if (eng.detent === "TOGA") return 95.0;
    if (eng.detent === "FLX") return 88.5;
    if (eng.detent === "CL") return bus.fcu.athr && !bus.flight.on_ground ? bus.flight.athr_cmd_n1_pct : 82.0;
    return 19.5;
  }

  _drawDial(ctx, cx, cy, r, val, minV, maxV, redV, active, cmdVal, decimals) {
    const a0 = (135 * Math.PI) / 180;
    const span = (225 * Math.PI) / 180;
    const redStart = a0 + ((redV - minV) / (maxV - minV)) * span;

    // White normal scale arc
    ctx.strokeStyle = "#dce5ee";
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(cx, cy, r, a0, redStart);
    ctx.stroke();

    // Red limit arc
    ctx.strokeStyle = "#ff2a2a";
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(cx, cy, r, redStart, a0 + span);
    ctx.stroke();

    if (!active) {
      ctx.fillStyle = "#ffaa00";
      ctx.font = "bold 10px 'JetBrains Mono', Consolas, monospace";
      ctx.textAlign = "center";
      ctx.fillText("XX", cx, cy + 4);
      return;
    }

    // Cyan command bug on N1
    if (cmdVal !== null) {
      const cAng = a0 + Math.max(0, Math.min(1, (cmdVal - minV) / (maxV - minV))) * span;
      ctx.strokeStyle = "#00e5ff";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(cx, cy, r + 3, cAng - 0.08, cAng + 0.08);
      ctx.stroke();
    }

    // Green needle
    const norm = Math.max(0, Math.min(1, (val - minV) / (maxV - minV)));
    const ang = a0 + norm * span;
    ctx.strokeStyle = val >= redV ? "#ff2a2a" : "#00ff41";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(ang) * (r - 2), cy + Math.sin(ang) * (r - 2));
    ctx.stroke();

    // Digital readout box lower-right of dial
    ctx.fillStyle = "#05070a";
    ctx.fillRect(cx - 12, cy + 5, 34, 14);
    ctx.strokeStyle = "#566575";
    ctx.lineWidth = 1;
    ctx.strokeRect(cx - 12, cy + 5, 34, 14);
    ctx.fillStyle = val >= redV ? "#ff2a2a" : "#00ff41";
    ctx.font = "bold 9.5px 'JetBrains Mono', Consolas, monospace";
    ctx.textAlign = "right";
    ctx.fillText(val.toFixed(decimals), cx + 20, cy + 12.5);
  }

  _drawFlapSchematic(ctx, flapsIdx, cx, cy) {
    const names = ["0", "1+F", "2", "3", "FULL"];
    ctx.font = "bold 8.5px 'JetBrains Mono', Consolas, monospace";
    ctx.textAlign = "center";

    ctx.fillStyle = "#00e5ff";
    ctx.fillText("S", cx - 44, cy - 8);
    ctx.fillText("F", cx + 44, cy - 8);

    // Center wing box
    ctx.strokeStyle = "#dce5ee";
    ctx.lineWidth = 1.3;
    ctx.strokeRect(cx - 8, cy - 4, 16, 6);

    const ext = flapsIdx * 6;
    ctx.strokeStyle = "#00ff41";
    ctx.lineWidth = 1.8;
    // Left slat
    ctx.beginPath();
    ctx.moveTo(cx - 8, cy - 2);
    ctx.lineTo(cx - 18 - ext * 0.7, cy + ext * 0.35);
    // Right flap
    ctx.moveTo(cx + 8, cy - 2);
    ctx.lineTo(cx + 20 + ext * 0.9, cy + ext * 0.5);
    ctx.stroke();

    ctx.fillStyle = "#00ff41";
    ctx.font = "bold 9.5px 'JetBrains Mono', Consolas, monospace";
    ctx.fillText(names[flapsIdx] || "0", cx, cy + 11);
  }

  _drawAlertsAndMemos(ctx, ecam) {
    ctx.font = "bold 9px 'JetBrains Mono', Consolas, monospace";
    ctx.textAlign = "left";

    const leftLines = [];
    if (ecam.warnings && ecam.warnings.length > 0) {
      for (const w of ecam.warnings) {
        leftLines.push({ text: w.title, color: w.level === "RED" ? "#ff2a2a" : "#ffaa00", underline: true });
        for (const act of w.actions) {
          if (!act.done) {
            leftLines.push({ text: ` -${act.text}`, color: "#00e5ff", underline: false });
          }
        }
      }
    } else {
      for (const m of (ecam.memos || []).slice(0, 6)) {
        const c = m.color === "AMBER" ? "#ffaa00" : (m.color === "CYAN" ? "#00e5ff" : "#00ff41");
        leftLines.push({ text: m.text, color: c, underline: false });
      }
    }

    leftLines.slice(0, 6).forEach((ln, idx) => {
      const ly = 219 + idx * 15;
      ctx.fillStyle = ln.color;
      ctx.fillText(ln.text.slice(0, 26), 10, ly);
      if (ln.underline) {
        ctx.strokeStyle = ln.color;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(10, ly + 6);
        ctx.lineTo(10 + Math.min(180, ln.text.length * 5.6), ly + 6);
        ctx.stroke();
      }
    });

    // Right column: secondary status / memos when warnings occupy left column, or STS reminder
    const rightLines = [];
    if (ecam.warnings && ecam.warnings.length > 0) {
      for (const m of (ecam.memos || []).slice(0, 5)) {
        const c = m.color === "AMBER" ? "#ffaa00" : "#00ff41";
        rightLines.push({ text: m.text, color: c });
      }
    }
    if (!ecam.sts_normal) {
      rightLines.push({ text: "STS", color: "#f0f4f8", boxed: true });
    }

    ctx.font = "bold 8.5px 'JetBrains Mono', Consolas, monospace";
    rightLines.slice(0, 6).forEach((ln, idx) => {
      const ry = 219 + idx * 15;
      ctx.fillStyle = ln.color;
      ctx.fillText(ln.text.slice(0, 17), 202, ry);
      if (ln.boxed) {
        ctx.strokeStyle = "#f0f4f8";
        ctx.lineWidth = 1;
        ctx.strokeRect(200, ry - 7, 26, 13);
      }
    });
  }
}
