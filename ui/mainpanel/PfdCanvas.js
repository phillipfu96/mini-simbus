/**
 * PfdCanvas — 60 FPS HTML5 Canvas 2D Airbus A320 Primary Flight Display (340 x 340).
 *
 * Renders:
 * - 5-column Flight Mode Annunciator (FMA)
 * - Smooth 60 FPS interpolated Attitude Director Indicator (sky/ground, pitch ladder, bank arc, FD bars)
 * - Scrolling Airspeed Tape (IAS, Mach, target speed bug, V1/VR/V2 markers, overspeed barber pole)
 * - Scrolling Altitude Tape + V/S analog/digital indicator + QNH/STD baro readout
 * - Scrolling Heading Tape + target heading bug + track diamond
 * - Authentic A320 ATT / SPD / HDG red flags when ADIRS not aligned, and full #05070a blanking when !du_powered.
 */

const W = 340;
const H = 340;

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function lerpAngle(a, b, t) {
  const diff = ((b - a + 540) % 360) - 180;
  return (a + diff * t + 360) % 360;
}

export class PfdCanvas {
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
    this.smooth = {
      pitch: 0,
      roll: 0,
      ias: 0,
      alt: 0,
      vs: 0,
      hdg: 360,
      init: false,
    };
  }

  setSnapshot(snapshot) {
    this.snapshot = snapshot;
    if (snapshot?.bus && !this.smooth.init) {
      const fl = snapshot.bus.flight;
      this.smooth.pitch = fl.pitch_deg;
      this.smooth.roll = fl.roll_deg;
      this.smooth.ias = fl.ias_kt;
      this.smooth.alt = fl.alt_ft;
      this.smooth.vs = fl.vs_fpm;
      this.smooth.hdg = fl.hdg_deg;
      this.smooth.init = true;
    }
  }

  renderFrame(dtSec = 1 / 60) {
    const ctx = this.ctx;
    ctx.fillStyle = "#05070a";
    ctx.fillRect(0, 0, W, H);

    const snap = this.snapshot;
    if (!snap || !snap.bus || !snap.bus.elec.du_powered) {
      return;
    }

    const { bus, nav } = snap;
    const fl = bus.flight;
    const fcu = bus.fcu;
    const ad = bus.adirs;
    const efis = bus.efis;

    // 60 FPS exponential smoothing over 10Hz bus updates
    const k = Math.min(1, dtSec * 12);
    this.smooth.pitch = lerp(this.smooth.pitch, fl.pitch_deg, k);
    this.smooth.roll = lerp(this.smooth.roll, fl.roll_deg, k);
    this.smooth.ias = lerp(this.smooth.ias, fl.ias_kt, k);
    this.smooth.alt = lerp(this.smooth.alt, fl.alt_ft, k);
    this.smooth.vs = lerp(this.smooth.vs, fl.vs_fpm, k);
    this.smooth.hdg = lerpAngle(this.smooth.hdg, fl.hdg_deg, k);

    ctx.font = "bold 10px 'JetBrains Mono', Consolas, monospace";
    ctx.textBaseline = "middle";

    this._drawFma(ctx, fl);
    this._drawAttitude(ctx, ad, fcu, fl);
    this._drawSpeedTape(ctx, ad, fcu, fl, nav);
    this._drawAltAndVs(ctx, ad, fcu, fl, efis);
    this._drawHeadingTape(ctx, ad, fcu, fl);
  }

  _drawFma(ctx, fl) {
    // 5 FMA columns across top (y=4..42)
    ctx.strokeStyle = "#566575";
    ctx.lineWidth = 1;
    const cols = [0, 72, 138, 204, 272, 340];
    for (let i = 1; i < cols.length - 1; i++) {
      ctx.beginPath();
      ctx.moveTo(cols[i], 4);
      ctx.lineTo(cols[i], 40);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(4, 42);
    ctx.lineTo(W - 4, 42);
    ctx.stroke();

    ctx.font = "bold 9.5px 'JetBrains Mono', Consolas, monospace";
    ctx.textAlign = "center";

    // Col 1: Thrust
    if (fl.fma_thr) {
      const boxed = fl.fma_thr.startsWith("MAN");
      if (boxed) {
        ctx.strokeStyle = fl.fma_thr.includes("TOGA") ? "#f0f4f8" : "#ffaa00";
        ctx.strokeRect(4, 6, 64, 28);
      }
      ctx.fillStyle = boxed ? "#f0f4f8" : "#00ff41";
      const parts = fl.fma_thr.split(" ");
      if (parts.length >= 2 && boxed) {
        ctx.fillText(parts[0], 36, 14);
        ctx.fillStyle = parts[1] === "FLX" ? "#00e5ff" : "#f0f4f8";
        ctx.fillText(parts.slice(1).join(" "), 36, 26);
      } else {
        ctx.fillText(fl.fma_thr, 36, 18);
      }
    }

    // Col 2: Vertical
    if (fl.fma_vert) {
      ctx.fillStyle = fl.fma_vert.includes("CSTR") ? "#ff44ff" : "#00ff41";
      ctx.fillText(fl.fma_vert, 105, 18);
    }

    // Col 3: Lateral
    if (fl.fma_lat) {
      ctx.fillStyle = "#00ff41";
      ctx.fillText(fl.fma_lat, 171, 18);
    }

    // Col 4: Approach
    if (fl.fma_appr) {
      ctx.fillStyle = "#f0f4f8";
      ctx.fillText(fl.fma_appr, 238, 18);
    }

    // Col 5: AP / FD / ATHR
    if (fl.fma_ap) {
      const tokens = fl.fma_ap.split(" ");
      ctx.fillStyle = "#f0f4f8";
      ctx.fillText(tokens.slice(0, 2).join(" "), 306, 13);
      if (tokens.includes("A/THR")) {
        ctx.fillStyle = this.snapshot.bus.engines.eng1.detent === "CL" ? "#f0f4f8" : "#00e5ff";
        ctx.fillText("A/THR", 306, 27);
      }
    }
  }

  _drawAttitude(ctx, ad, fcu, fl) {
    const cx = 158;
    const cy = 174;
    const r = 88;

    ctx.save();
    // Rounded ADI aperture
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.clip();

    if (!ad.att_valid) {
      ctx.fillStyle = "#0d1117";
      ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
      ctx.fillStyle = "#ff2a2a";
      ctx.font = "bold 18px 'JetBrains Mono', Consolas, monospace";
      ctx.textAlign = "center";
      ctx.fillText("ATT", cx, cy);
      ctx.restore();
      return;
    }

    // Translate + rotate for Roll & Pitch (4.2 px per degree pitch)
    ctx.translate(cx, cy);
    ctx.rotate((-this.smooth.roll * Math.PI) / 180);
    const pitchPx = this.smooth.pitch * 4.2;

    // Sky & Ground
    ctx.fillStyle = "#0074c8";
    ctx.fillRect(-160, -260 + pitchPx, 320, 260);
    ctx.fillStyle = "#7a4922";
    ctx.fillRect(-160, pitchPx, 320, 260);

    // Horizon line
    ctx.strokeStyle = "#f0f4f8";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-140, pitchPx);
    ctx.lineTo(140, pitchPx);
    ctx.stroke();

    // Pitch ladder (-20..+25 deg)
    ctx.font = "bold 8.5px 'JetBrains Mono', Consolas, monospace";
    ctx.fillStyle = "#f0f4f8";
    ctx.strokeStyle = "#f0f4f8";
    ctx.lineWidth = 1.3;
    for (let deg = -20; deg <= 25; deg += 2.5) {
      if (deg === 0) continue;
      const py = pitchPx - deg * 4.2;
      if (py < -r + 10 || py > r - 10) continue;
      const isTen = deg % 10 === 0;
      const isFive = deg % 5 === 0;
      const halfW = isTen ? 26 : (isFive ? 16 : 8);
      ctx.beginPath();
      ctx.moveTo(-halfW, py);
      ctx.lineTo(halfW, py);
      ctx.stroke();
      if (isTen) {
        const lbl = String(Math.abs(deg));
        ctx.textAlign = "right";
        ctx.fillText(lbl, -halfW - 4, py);
        ctx.textAlign = "left";
        ctx.fillText(lbl, halfW + 4, py);
      }
    }

    // Radio Altimeter readout at bottom of sphere when < 2500 ft AGL
    ctx.restore();

    // Sphere outer border + Bank scale ticks (-60, -45, -30, -20, -10, 0, +10, +20, +30, +45, +60)
    ctx.strokeStyle = "#f0f4f8";
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();

    for (const bDeg of [-60, -45, -30, -20, -10, 0, 10, 20, 30, 45, 60]) {
      const rad = ((bDeg - 90) * Math.PI) / 180;
      const len = Math.abs(bDeg) % 30 === 0 ? 8 : 5;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(rad) * r, cy + Math.sin(rad) * r);
      ctx.lineTo(cx + Math.cos(rad) * (r + len), cy + Math.sin(rad) * (r + len));
      ctx.stroke();
    }
    // Fixed yellow sky-pointer triangle at top
    ctx.fillStyle = "#ffdd00";
    ctx.beginPath();
    ctx.moveTo(cx, cy - r + 1);
    ctx.lineTo(cx - 5, cy - r - 7);
    ctx.lineTo(cx + 5, cy - r - 7);
    ctx.closePath();
    ctx.fill();

    // Flight Director (FD) green crossbars when FD1 enabled
    if (fcu.fd1) {
      const tgtAlt = fcu.alt_managed ? fl.fms_target_alt_ft : fcu.alt_ft;
      const cmdPitch = fl.on_ground ? (fl.fma_vert === "SRS" ? 12.5 : 0) : Math.max(-5, Math.min(15, 2.5 + (tgtAlt - fl.alt_ft) * 0.01));
      const desiredHdg = fcu.hdg_managed && fl.active_wpt_ident ? fl.brg_to_active_deg : fcu.hdg_deg;
      const hdgDiff = ((desiredHdg - this.smooth.hdg + 540) % 360) - 180;
      const cmdRoll = fl.on_ground ? 0 : Math.max(-25, Math.min(25, hdgDiff * 1.1));

      const fdX = cx + Math.max(-42, Math.min(42, (cmdRoll - this.smooth.roll) * 1.8));
      const fdY = cy - Math.max(-42, Math.min(42, (cmdPitch - this.smooth.pitch) * 3.5));

      ctx.strokeStyle = "#00ff41";
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(fdX, cy - 46);
      ctx.lineTo(fdX, cy + 46);
      ctx.moveTo(cx - 46, fdY);
      ctx.lineTo(cx + 46, fdY);
      ctx.stroke();
    }

    // Fixed Airbus yellow-outlined black aircraft wings & center square
    ctx.fillStyle = "#05070a";
    ctx.strokeStyle = "#ffdd00";
    ctx.lineWidth = 2;
    // Left L-wing
    ctx.beginPath();
    ctx.rect(cx - 58, cy - 3, 30, 6);
    ctx.fill();
    ctx.stroke();
    // Right L-wing
    ctx.beginPath();
    ctx.rect(cx + 28, cy - 3, 30, 6);
    ctx.fill();
    ctx.stroke();
    // Center pip
    ctx.beginPath();
    ctx.rect(cx - 4, cy - 4, 8, 8);
    ctx.fill();
    ctx.stroke();

    // Radio altitude digital readout in amber/green at bottom of sphere
    if (fl.agl_ft < 2500) {
      ctx.fillStyle = fl.agl_ft < 400 ? "#ffaa00" : "#00ff41";
      ctx.font = "bold 12px 'JetBrains Mono', Consolas, monospace";
      ctx.textAlign = "center";
      ctx.fillText(String(Math.max(0, Math.round(fl.agl_ft))), cx, cy + r - 16);
    }
  }

  _drawSpeedTape(ctx, ad, fcu, fl, nav) {
    const x = 8;
    const y = 64;
    const w = 48;
    const h = 216;
    const cy = y + h / 2;

    ctx.fillStyle = "#141a22";
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = "#dce5ee";
    ctx.lineWidth = 1.2;
    ctx.strokeRect(x, y, w, h);

    const tgtSpd = fcu.spd_managed ? fl.fms_target_spd_kt : fcu.spd_kt;
    ctx.font = "bold 11px 'JetBrains Mono', Consolas, monospace";
    ctx.textAlign = "center";
    ctx.fillStyle = fcu.spd_managed ? "#ff44ff" : "#00e5ff";
    ctx.fillText(String(tgtSpd), x + w / 2, y - 10);

    if (!ad.ias_valid) {
      ctx.fillStyle = "#ff2a2a";
      ctx.fillText("SPD", x + w / 2, cy);
      return;
    }

    const curSpd = Math.max(30, this.smooth.ias);
    const pxPerKt = 2.4;

    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, w, h);
    ctx.clip();

    const minKt = Math.max(30, Math.floor((curSpd - 55) / 10) * 10);
    const maxKt = Math.ceil((curSpd + 55) / 10) * 10;

    ctx.font = "bold 9.5px 'JetBrains Mono', Consolas, monospace";
    ctx.fillStyle = "#f0f4f8";
    ctx.strokeStyle = "#f0f4f8";
    ctx.lineWidth = 1.1;

    for (let s = minKt; s <= maxKt; s += 10) {
      const sy = cy - (s - curSpd) * pxPerKt;
      ctx.beginPath();
      ctx.moveTo(x + w - 8, sy);
      ctx.lineTo(x + w, sy);
      ctx.stroke();
      if (s % 20 === 0) {
        ctx.textAlign = "right";
        ctx.fillText(String(s).padStart(3, "0"), x + w - 11, sy);
      }
    }

    // Overspeed red strip (> 350 kt clean or flap limit)
    const vMax = fl.flaps_idx === 0 ? 350 : [350, 230, 200, 185, 177][fl.flaps_idx];
    const vmaxY = cy - (vMax - curSpd) * pxPerKt;
    if (vmaxY > y) {
      ctx.fillStyle = "#ff2a2a";
      ctx.fillRect(x + w - 5, y, 5, Math.min(h, vmaxY - y));
    }

    // V1 / VR / V2 bugs
    if (nav && fl.agl_ft < 800) {
      const vBugs = [
        [nav.v1, "1", "#00e5ff"],
        [nav.vr, "R", "#00e5ff"],
        [nav.v2, "2", "#ff44ff"],
      ];
      for (const [vk, lbl, col] of vBugs) {
        const vy = cy - (vk - curSpd) * pxPerKt;
        if (vy >= y + 6 && vy <= y + h - 6) {
          ctx.fillStyle = col;
          ctx.textAlign = "left";
          ctx.font = "bold 8.5px 'JetBrains Mono', Consolas, monospace";
          ctx.fillText(lbl, x + 3, vy);
        }
      }
    }

    // Target speed triangle bug on right edge of speed tape
    const bugY = Math.max(y + 5, Math.min(y + h - 5, cy - (tgtSpd - curSpd) * pxPerKt));
    ctx.strokeStyle = fcu.spd_managed ? "#ff44ff" : "#00e5ff";
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(x + w, bugY);
    ctx.lineTo(x + w + 7, bugY - 5);
    ctx.lineTo(x + w + 7, bugY + 5);
    ctx.closePath();
    ctx.stroke();

    ctx.restore();

    // Fixed yellow reference index line + current IAS box
    ctx.fillStyle = "#05070a";
    ctx.fillRect(x + 2, cy - 10, w - 6, 20);
    ctx.strokeStyle = "#ffdd00";
    ctx.lineWidth = 1.8;
    ctx.strokeRect(x + 2, cy - 10, w - 6, 20);
    ctx.fillStyle = "#00ff41";
    ctx.font = "bold 11.5px 'JetBrains Mono', Consolas, monospace";
    ctx.textAlign = "center";
    ctx.fillText(String(Math.round(this.smooth.ias)).padStart(3, "0"), x + w / 2 - 1, cy);

    // Mach number below tape when >= 0.45
    if (fl.mach >= 0.45) {
      ctx.fillStyle = "#00ff41";
      ctx.font = "bold 10.5px 'JetBrains Mono', Consolas, monospace";
      ctx.fillText(`.${Math.round(fl.mach * 1000).toString().padStart(3, "0").slice(0, 2)}`, x + w / 2, y + h + 13);
    }
  }

  _drawAltAndVs(ctx, ad, fcu, fl, efis) {
    const x = 262;
    const y = 64;
    const w = 48;
    const h = 216;
    const cy = y + h / 2;

    ctx.fillStyle = "#141a22";
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = "#dce5ee";
    ctx.lineWidth = 1.2;
    ctx.strokeRect(x, y, w, h);

    // Target altitude above tape (FL or feet)
    const tgtAlt = fcu.alt_managed ? fl.fms_target_alt_ft : fcu.alt_ft;
    ctx.font = "bold 10.5px 'JetBrains Mono', Consolas, monospace";
    ctx.textAlign = "center";
    ctx.fillStyle = fcu.alt_managed && fl.fms_target_alt_ft !== fcu.alt_ft ? "#ff44ff" : "#00e5ff";
    const tgtStr = efis.baro_std ? `FL${Math.round(tgtAlt / 100).toString().padStart(3, "0")}` : String(tgtAlt);
    ctx.fillText(tgtStr, x + w / 2, y - 10);

    if (!ad.ias_valid) {
      ctx.fillStyle = "#ff2a2a";
      ctx.fillText("ALT", x + w / 2, cy);
      return;
    }

    const curAlt = this.smooth.alt;
    const pxPerFt = 0.14;

    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, w, h);
    ctx.clip();

    const minAlt = Math.floor((curAlt - 800) / 100) * 100;
    const maxAlt = Math.ceil((curAlt + 800) / 100) * 100;

    ctx.font = "bold 9px 'JetBrains Mono', Consolas, monospace";
    ctx.fillStyle = "#f0f4f8";
    ctx.strokeStyle = "#f0f4f8";
    ctx.lineWidth = 1.1;

    for (let a = minAlt; a <= maxAlt; a += 100) {
      const ay = cy - (a - curAlt) * pxPerFt;
      ctx.beginPath();
      ctx.moveTo(x, ay);
      ctx.lineTo(x + 7, ay);
      ctx.stroke();
      if (a % 500 === 0) {
        ctx.textAlign = "left";
        ctx.fillText(String(Math.round(a / 100)).padStart(3, "0"), x + 10, ay);
      }
    }

    // Ground hatching brick strip
    const gndY = cy - (fl.ground_elev_ft - curAlt) * pxPerFt;
    if (gndY < y + h) {
      ctx.fillStyle = "rgba(180, 95, 30, 0.55)";
      ctx.fillRect(x + 1, Math.max(y, gndY), w - 2, y + h - Math.max(y, gndY));
    }

    ctx.restore();

    // Current altitude drum window
    ctx.fillStyle = "#05070a";
    ctx.fillRect(x + 2, cy - 11, w - 4, 22);
    ctx.strokeStyle = "#ffdd00";
    ctx.lineWidth = 1.8;
    ctx.strokeRect(x + 2, cy - 11, w - 4, 22);
    ctx.fillStyle = "#00ff41";
    ctx.font = "bold 10.5px 'JetBrains Mono', Consolas, monospace";
    ctx.textAlign = "center";
    ctx.fillText(String(Math.round(curAlt / 10) * 10).padStart(5, " "), x + w / 2, cy);

    // QNH / STD baro setting below altitude tape
    ctx.font = "bold 9.5px 'JetBrains Mono', Consolas, monospace";
    if (efis.baro_std) {
      ctx.strokeStyle = "#ffaa00";
      ctx.lineWidth = 1;
      ctx.strokeRect(x + 6, y + h + 4, 36, 15);
      ctx.fillStyle = "#00e5ff";
      ctx.fillText("STD", x + w / 2, y + h + 12);
    } else {
      ctx.fillStyle = "#00e5ff";
      ctx.fillText(`QNH ${efis.baro_hpa}`, x + w / 2 - 2, y + h + 12);
    }

    // V/S analog gauge strip on far right (x=314..336)
    const vx = 315;
    const vw = 20;
    const vh = 176;
    const vy = cy - vh / 2;
    ctx.fillStyle = "#141a22";
    ctx.fillRect(vx, vy, vw, vh);
    ctx.strokeStyle = "#7c8c9c";
    ctx.lineWidth = 1;
    ctx.strokeRect(vx, vy, vw, vh);

    // V/S graduations (±500, ±1000, ±2000)
    for (const fpm of [-2000, -1000, -500, 0, 500, 1000, 2000]) {
      const norm = Math.max(-1, Math.min(1, fpm / 2500));
      const ty = cy - norm * (vh * 0.44);
      ctx.beginPath();
      ctx.moveTo(vx, ty);
      ctx.lineTo(vx + 5, ty);
      ctx.stroke();
    }

    // Green V/S pointer needle
    const vsNorm = Math.max(-1, Math.min(1, this.smooth.vs / 2500));
    const needleY = cy - vsNorm * (vh * 0.44);
    ctx.strokeStyle = Math.abs(this.smooth.vs) > 4500 ? "#ffaa00" : "#00ff41";
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(vx + vw - 2, cy);
    ctx.lineTo(vx + 3, needleY);
    ctx.stroke();

    if (Math.abs(this.smooth.vs) >= 100) {
      ctx.fillStyle = "#00ff41";
      ctx.font = "bold 8.5px 'JetBrains Mono', Consolas, monospace";
      ctx.textAlign = "center";
      const hund = Math.round(Math.abs(this.smooth.vs) / 100)
        .toString()
        .padStart(2, "0");
      ctx.fillText(hund, vx + vw / 2, this.smooth.vs >= 0 ? vy - 8 : vy + vh + 9);
    }
  }

  _drawHeadingTape(ctx, ad, fcu, fl) {
    const x = 76;
    const y = 304;
    const w = 164;
    const h = 28;
    const cx = x + w / 2;

    ctx.fillStyle = "#141a22";
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = "#dce5ee";
    ctx.lineWidth = 1.2;
    ctx.strokeRect(x, y, w, h);

    if (!ad.hdg_valid) {
      ctx.fillStyle = "#ff2a2a";
      ctx.font = "bold 11px 'JetBrains Mono', Consolas, monospace";
      ctx.textAlign = "center";
      ctx.fillText("HDG", cx, y + h / 2);
      return;
    }

    const pxPerDeg = 2.6;
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, w, h);
    ctx.clip();

    const centerDeg = this.smooth.hdg;
    ctx.strokeStyle = "#f0f4f8";
    ctx.fillStyle = "#f0f4f8";
    ctx.font = "bold 9.5px 'JetBrains Mono', Consolas, monospace";
    ctx.textAlign = "center";

    for (let offset = -35; offset <= 35; offset++) {
      const rawDeg = Math.round(centerDeg) + offset;
      const deg = ((rawDeg % 360) + 360) % 360;
      if (deg % 5 !== 0) continue;
      const diff = rawDeg - centerDeg;
      const hx = cx + diff * pxPerDeg;
      const major = deg % 10 === 0;
      ctx.beginPath();
      ctx.moveTo(hx, y);
      ctx.lineTo(hx, y + (major ? 8 : 5));
      ctx.stroke();
      if (major) {
        const lbl = deg === 0 ? "36" : String(deg / 10).padStart(2, "0");
        ctx.fillText(lbl, hx, y + 18);
      }
    }

    // Selected / Managed Heading bug
    const tgtHdg = fcu.hdg_managed && fl.active_wpt_ident ? fl.brg_to_active_deg : fcu.hdg_deg;
    const hdgDelta = ((tgtHdg - centerDeg + 540) % 360) - 180;
    const bugX = Math.max(x + 4, Math.min(x + w - 4, cx + hdgDelta * pxPerDeg));
    ctx.strokeStyle = fcu.hdg_managed ? "#ff44ff" : "#00e5ff";
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(bugX, y);
    ctx.lineTo(bugX - 5, y - 6);
    ctx.lineTo(bugX + 5, y - 6);
    ctx.closePath();
    ctx.stroke();

    ctx.restore();

    // Fixed yellow lubber index at top center + green track diamond
    ctx.strokeStyle = "#ffdd00";
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(cx, y - 6);
    ctx.lineTo(cx, y + 5);
    ctx.stroke();
  }
}
