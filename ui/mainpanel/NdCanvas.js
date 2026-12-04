/**
 * NdCanvas — 60 FPS HTML5 Canvas 2D Airbus A320 Navigation Display (340 x 340).
 *
 * Connected directly to `fms.py` (`snapshot.nav`) + `navdb.py` (`/api/nearby` cache):
 * - Modes: ARC (120° forward), NAV (360° rose), PLAN (North-up synced to MCDU F-PLN scroll), VOR, ILS
 * - Ranges: 10, 20, 40, 80, 160, 320 NM
 * - Active flight plan in solid green (#00ff41), TMPY F-PLN in dashed amber (#ffaa00)
 * - Overlays: CSTR (magenta speed/alt constraints), WPT, VOR.D, ARPT
 * - Chrono box when EFIS/Glareshield CHRONO button is active
 */

const W = 340;
const H = 340;

function latlonToEnNm(refLat, refLon, lat, lon) {
  const dNorth = (lat - refLat) * 60.0;
  const dLon = (((lon - refLon + 180.0) % 360.0) + 360.0) % 360.0 - 180.0;
  const dEast = dLon * 60.0 * Math.cos((refLat * Math.PI) / 180.0);
  return { east: dEast, north: dNorth };
}

function rotateEnForHeading(eastNm, northNm, headingDeg) {
  const rad = (headingDeg * Math.PI) / 180.0;
  const cosH = Math.cos(rad);
  const sinH = Math.sin(rad);
  return {
    xRight: eastNm * cosH - northNm * sinH,
    yUp: eastNm * sinH + northNm * cosH,
  };
}

export class NdCanvas {
  constructor(hostEl, { onQueryNearby = null } = {}) {
    this.canvas = document.createElement("canvas");
    this.canvas.width = W;
    this.canvas.height = H;
    this.canvas.style.display = "block";
    this.canvas.style.width = `${W}px`;
    this.canvas.style.height = `${H}px`;
    hostEl.appendChild(this.canvas);
    this.ctx = this.canvas.getContext("2d");

    this.onQueryNearby = onQueryNearby;
    this.snapshot = null;
    this.nearbyCache = { key: "", airports: [], vors: [], pending: false };
    this.chronoSec = null; // null = hidden, number = seconds
    this.smoothHdg = 360;
  }

  setChronoSeconds(secOrNull) {
    this.chronoSec = secOrNull;
  }

  setSnapshot(snapshot) {
    this.snapshot = snapshot;
    if (!snapshot?.bus) return;
    const efis = snapshot.bus.efis;
    if ((efis.arpt || efis.vor_d) && this.onQueryNearby && !this.nearbyCache.pending) {
      const fl = snapshot.bus.flight;
      const key = `${fl.lat.toFixed(1)}:${fl.lon.toFixed(1)}:${efis.nd_range_nm}`;
      if (key !== this.nearbyCache.key) {
        this.nearbyCache.pending = true;
        this.onQueryNearby(fl.lat, fl.lon, Math.min(320, efis.nd_range_nm * 1.25))
          .then((res) => {
            this.nearbyCache = {
              key,
              airports: res?.airports || [],
              vors: res?.vors || [],
              pending: false,
            };
          })
          .catch(() => {
            this.nearbyCache.pending = false;
          });
      }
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
    const efis = bus.efis;
    const ad = bus.adirs;
    const mode = efis.nd_mode || "ARC";
    const rangeNm = efis.nd_range_nm || 80;

    const diff = ((fl.hdg_deg - this.smoothHdg + 540) % 360) - 180;
    this.smoothHdg = (this.smoothHdg + diff * Math.min(1, dtSec * 12) + 360) % 360;

    ctx.textBaseline = "middle";
    this._drawTopHud(ctx, fl, nav, mode);

    if (!ad.hdg_valid && mode !== "PLAN") {
      ctx.strokeStyle = "#ff2a2a";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(W / 2, 184, 108, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = "#ff2a2a";
      ctx.font = "bold 13px 'JetBrains Mono', Consolas, monospace";
      ctx.textAlign = "center";
      ctx.fillText("HDG", W / 2, 168);
      ctx.fillText("MAP NOT AVAIL", W / 2, 192);
      this._drawBottomNavaids(ctx, efis, nav);
      return;
    }

    const isArc = mode === "ARC";
    const cx = W / 2;
    const cy = isArc ? 268 : 178;
    const maxR = isArc ? 210 : 118;

    // Reference center: aircraft position in ARC/NAV/VOR/ILS; scrolled leg waypoint in PLAN mode
    let refLat = fl.lat;
    let refLon = fl.lon;
    let upHdg = mode === "PLAN" ? 0.0 : this.smoothHdg;

    const dispLegs = nav.tmpy_legs || nav.active_legs || [];
    if (mode === "PLAN" && dispLegs.length > 0) {
      const idx = Math.max(0, Math.min(dispLegs.length - 1, nav.scroll_offset || 0));
      for (let i = idx; i >= 0; i--) {
        if (dispLegs[i].lat !== null && dispLegs[i].lon !== null) {
          refLat = dispLegs[i].lat;
          refLon = dispLegs[i].lon;
          break;
        }
      }
    }

    const project = (lat, lon) => {
      const { east, north } = latlonToEnNm(refLat, refLon, lat, lon);
      const { xRight, yUp } = rotateEnForHeading(east, north, upHdg);
      const scale = maxR / rangeNm;
      return {
        x: cx + xRight * scale,
        y: cy - yUp * scale,
      };
    };

    // Clip map area inside compass circle / arc sector
    ctx.save();
    ctx.beginPath();
    ctx.rect(6, 36, W - 12, H - 74);
    ctx.clip();

    this._drawCompassAndRings(ctx, cx, cy, maxR, rangeNm, mode, upHdg);

    if (mode === "ARC" || mode === "NAV" || mode === "PLAN") {
      this._drawOverlays(ctx, efis, project);
      this._drawRouteLegs(ctx, nav.active_legs || [], project, {
        color: "#00ff41",
        dashed: false,
        showCstr: efis.cstr,
        showWpt: efis.wpt,
        activeIdx: nav.active_leg_idx,
      });
      if (nav.tmpy_legs && nav.tmpy_legs.length > 0) {
        this._drawRouteLegs(ctx, nav.tmpy_legs, project, {
          color: "#ffaa00",
          dashed: true,
          showCstr: false,
          showWpt: true,
          activeIdx: -1,
        });
      }
    } else {
      // VOR / ILS course deviation needle
      this._drawVorIlsCourse(ctx, cx, cy, maxR, mode, nav, fl);
    }

    // Aircraft yellow symbol
    if (mode === "PLAN") {
      const acPt = project(fl.lat, fl.lon);
      this._drawAircraftSymbol(ctx, acPt.x, acPt.y, (this.smoothHdg * Math.PI) / 180);
    } else {
      this._drawAircraftSymbol(ctx, cx, cy, 0);
    }

    ctx.restore();

    // Chrono box bottom-left when active
    if (this.chronoSec !== null) {
      const mm = String(Math.floor(this.chronoSec / 60) % 100).padStart(2, "0");
      const ss = String(Math.floor(this.chronoSec % 60)).padStart(2, "0");
      ctx.fillStyle = "#141a22";
      ctx.fillRect(8, 274, 58, 18);
      ctx.strokeStyle = "#566575";
      ctx.strokeRect(8, 274, 58, 18);
      ctx.fillStyle = "#00ff41";
      ctx.font = "bold 9.5px 'JetBrains Mono', Consolas, monospace";
      ctx.textAlign = "center";
      ctx.fillText(`${mm}'${ss}"`, 37, 283);
    }

    this._drawBottomNavaids(ctx, efis, nav);
  }

  _drawTopHud(ctx, fl, nav, mode) {
    // Top-left: GS / TAS
    ctx.font = "bold 10px 'JetBrains Mono', Consolas, monospace";
    ctx.textAlign = "left";
    ctx.fillStyle = "#f0f4f8";
    ctx.fillText("GS", 8, 13);
    ctx.fillStyle = "#00ff41";
    ctx.fillText(String(Math.round(fl.gs_kt)).padStart(3, " "), 26, 13);
    ctx.fillStyle = "#f0f4f8";
    ctx.fillText("TAS", 56, 13);
    ctx.fillStyle = "#00ff41";
    ctx.fillText(String(Math.round(fl.tas_kt)).padStart(3, " "), 80, 13);

    ctx.fillStyle = "#00ff41";
    ctx.fillText("280/14", 8, 26);

    // Top-center mode tag if VOR / ILS / PLAN
    if (mode !== "ARC" && mode !== "NAV") {
      ctx.textAlign = "center";
      ctx.fillStyle = mode === "ILS" ? "#ff44ff" : "#00ff41";
      ctx.fillText(mode === "ILS" ? "ROSE LS" : (mode === "VOR" ? "ROSE VOR" : "PLAN"), W / 2, 13);
    }

    // Top-right: Active Waypoint / BRG / DIST
    ctx.textAlign = "right";
    if (fl.active_wpt_ident) {
      ctx.fillStyle = "#f0f4f8";
      ctx.fillText(fl.active_wpt_ident, W - 46, 13);
      ctx.fillStyle = "#00ff41";
      ctx.fillText(`${Math.round(fl.brg_to_active_deg).toString().padStart(3, "0")}°`, W - 8, 13);
      ctx.fillText(`${fl.dist_to_active_nm.toFixed(1)} NM`, W - 8, 26);
    } else if (nav.destination) {
      ctx.fillStyle = "#f0f4f8";
      ctx.fillText(nav.destination, W - 8, 13);
      ctx.fillStyle = "#00ff41";
      ctx.fillText(`${nav.total_distance_nm.toFixed(0)} NM`, W - 8, 26);
    }
  }

  _drawCompassAndRings(ctx, cx, cy, maxR, rangeNm, mode, upHdg) {
    ctx.strokeStyle = "#dce5ee";
    ctx.lineWidth = 1.2;

    if (mode === "ARC") {
      // Outer 120° arc + dashed inner 1/2 range ring
      const aStart = (-155 * Math.PI) / 180;
      const aEnd = (-25 * Math.PI) / 180;
      ctx.beginPath();
      ctx.arc(cx, cy, maxR, aStart, aEnd);
      ctx.stroke();

      ctx.save();
      ctx.setLineDash([4, 4]);
      ctx.strokeStyle = "#6c7c8c";
      ctx.beginPath();
      ctx.arc(cx, cy, maxR * 0.5, aStart, aEnd);
      ctx.stroke();
      ctx.restore();

      // Ticks & labels around arc
      ctx.font = "bold 9px 'JetBrains Mono', Consolas, monospace";
      ctx.fillStyle = "#f0f4f8";
      ctx.textAlign = "center";
      for (let deg = 0; deg < 360; deg += 5) {
        const rel = (((deg - upHdg + 540) % 360) - 180);
        if (Math.abs(rel) > 62) continue;
        const rad = ((rel - 90) * Math.PI) / 180;
        const major = deg % 10 === 0;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(rad) * maxR, cy + Math.sin(rad) * maxR);
        ctx.lineTo(cx + Math.cos(rad) * (maxR + (major ? 7 : 4)), cy + Math.sin(rad) * (maxR + (major ? 7 : 4)));
        ctx.stroke();
        if (deg % 30 === 0) {
          const lbl = deg === 0 ? "36" : String(deg / 10);
          ctx.fillText(lbl, cx + Math.cos(rad) * (maxR + 15), cy + Math.sin(rad) * (maxR + 15));
        }
      }

      // Range numbers
      ctx.fillStyle = "#00e5ff";
      ctx.font = "bold 9px 'JetBrains Mono', Consolas, monospace";
      ctx.fillText(String(rangeNm / 2), cx - maxR * 0.42, cy - maxR * 0.28);
      ctx.fillText(String(rangeNm), cx - maxR * 0.84, cy - maxR * 0.54);
    } else if (mode === "PLAN") {
      ctx.strokeStyle = "#566575";
      ctx.beginPath();
      ctx.arc(cx, cy, maxR, 0, Math.PI * 2);
      ctx.stroke();
      ctx.save();
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.arc(cx, cy, maxR * 0.5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      ctx.fillStyle = "#f0f4f8";
      ctx.font = "bold 10px 'JetBrains Mono', Consolas, monospace";
      ctx.textAlign = "center";
      ctx.fillText("N", cx, cy - maxR - 9);
      ctx.fillText("S", cx, cy + maxR + 10);
      ctx.fillText("E", cx + maxR + 9, cy);
      ctx.fillText("W", cx - maxR - 9, cy);
    } else {
      // Full 360° ROSE (NAV / VOR / ILS)
      ctx.beginPath();
      ctx.arc(cx, cy, maxR, 0, Math.PI * 2);
      ctx.stroke();
      ctx.save();
      ctx.setLineDash([4, 4]);
      ctx.strokeStyle = "#6c7c8c";
      ctx.beginPath();
      ctx.arc(cx, cy, maxR * 0.5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      ctx.font = "bold 8.5px 'JetBrains Mono', Consolas, monospace";
      ctx.fillStyle = "#f0f4f8";
      ctx.textAlign = "center";
      for (let deg = 0; deg < 360; deg += 10) {
        const rel = deg - upHdg;
        const rad = ((rel - 90) * Math.PI) / 180;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(rad) * maxR, cy + Math.sin(rad) * maxR);
        ctx.lineTo(cx + Math.cos(rad) * (maxR + 6), cy + Math.sin(rad) * (maxR + 6));
        ctx.stroke();
        if (deg % 30 === 0) {
          const lbl = deg === 0 ? "36" : String(deg / 10);
          ctx.fillText(lbl, cx + Math.cos(rad) * (maxR + 14), cy + Math.sin(rad) * (maxR + 14));
        }
      }
    }
  }

  _drawOverlays(ctx, efis, project) {
    ctx.font = "bold 8px 'JetBrains Mono', Consolas, monospace";
    ctx.textAlign = "left";

    if (efis.arpt) {
      ctx.strokeStyle = "#ff44ff";
      ctx.fillStyle = "#ff44ff";
      ctx.lineWidth = 1.1;
      for (const a of this.nearbyCache.airports) {
        const pt = project(a.lat, a.lon);
        if (pt.x < 10 || pt.x > W - 10 || pt.y < 38 || pt.y > H - 40) continue;
        // Star/asterisk airport symbol
        for (const ang of [0, 45, 90, 135]) {
          const r = (ang * Math.PI) / 180;
          ctx.beginPath();
          ctx.moveTo(pt.x - Math.cos(r) * 4, pt.y - Math.sin(r) * 4);
          ctx.lineTo(pt.x + Math.cos(r) * 4, pt.y + Math.sin(r) * 4);
          ctx.stroke();
        }
        ctx.fillText(a.icao, pt.x + 6, pt.y - 4);
      }
    }

    if (efis.vor_d) {
      ctx.strokeStyle = "#00e5ff";
      ctx.fillStyle = "#00e5ff";
      ctx.lineWidth = 1.1;
      for (const v of this.nearbyCache.vors) {
        const pt = project(v.lat, v.lon);
        if (pt.x < 10 || pt.x > W - 10 || pt.y < 38 || pt.y > H - 40) continue;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, 4, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillText(v.ident, pt.x + 6, pt.y + 5);
      }
    }
  }

  _drawRouteLegs(ctx, legs, project, { color, dashed, showCstr, showWpt, activeIdx }) {
    if (!legs || legs.length === 0) return;

    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.8;
    if (dashed) {
      ctx.setLineDash([6, 4]);
    }

    // Draw leg polylines (breaking cleanly across F-PLN DISCONTINUITY)
    let prevPt = null;
    for (let i = 0; i < legs.length; i++) {
      const leg = legs[i];
      if (leg.is_discontinuity || leg.lat === null || leg.lon === null) {
        prevPt = null;
        continue;
      }
      const pt = project(leg.lat, leg.lon);
      if (prevPt !== null) {
        ctx.beginPath();
        ctx.moveTo(prevPt.x, prevPt.y);
        ctx.lineTo(pt.x, pt.y);
        ctx.stroke();
      }
      prevPt = pt;
    }
    ctx.restore();

    // Draw waypoint diamonds & constraint rings
    ctx.font = "bold 8.5px 'JetBrains Mono', Consolas, monospace";
    ctx.textAlign = "left";
    for (let i = 0; i < legs.length; i++) {
      const leg = legs[i];
      if (leg.is_discontinuity || leg.lat === null || leg.lon === null) continue;
      const pt = project(leg.lat, leg.lon);
      if (pt.x < 4 || pt.x > W - 4 || pt.y < 34 || pt.y > H - 36) continue;

      const isActive = i === activeIdx;
      const wCol = dashed ? "#ffaa00" : (isActive ? "#f0f4f8" : "#00ff41");

      // Constraint magenta circle
      if (showCstr && (leg.alt_ft || leg.spd_kt) && i > 0 && i < legs.length - 1) {
        ctx.strokeStyle = "#ff44ff";
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, 7.5, 0, Math.PI * 2);
        ctx.stroke();

        ctx.fillStyle = "#ff44ff";
        const altLbl = leg.alt_ft >= 10000 ? `FL${Math.round(leg.alt_ft / 100)}` : (leg.alt_ft ? `+${leg.alt_ft}` : "");
        if (altLbl) ctx.fillText(altLbl, pt.x + 9, pt.y + 8);
      }

      // 4-point Airbus waypoint diamond
      ctx.strokeStyle = wCol;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(pt.x, pt.y - 4.5);
      ctx.lineTo(pt.x + 4.5, pt.y);
      ctx.lineTo(pt.x, pt.y + 4.5);
      ctx.lineTo(pt.x - 4.5, pt.y);
      ctx.closePath();
      ctx.stroke();

      if (showWpt || isActive || i === 0 || i === legs.length - 1) {
        ctx.fillStyle = wCol;
        ctx.fillText(leg.ident, pt.x + 7, pt.y - 3);
      }
    }
  }

  _drawVorIlsCourse(ctx, cx, cy, maxR, mode, nav, fl) {
    const col = mode === "ILS" ? "#ff44ff" : "#00e5ff";
    ctx.strokeStyle = col;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx, cy - maxR + 10);
    ctx.lineTo(cx, cy - 36);
    ctx.moveTo(cx, cy + 36);
    ctx.lineTo(cx, cy + maxR - 10);
    ctx.stroke();

    // CDI dots
    ctx.fillStyle = "#f0f4f8";
    for (const dx of [-36, -18, 18, 36]) {
      ctx.beginPath();
      ctx.arc(cx + dx, cy, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
    // Center deviation bar
    ctx.strokeStyle = col;
    ctx.beginPath();
    ctx.moveTo(cx, cy - 28);
    ctx.lineTo(cx, cy + 28);
    ctx.stroke();
  }

  _drawAircraftSymbol(ctx, x, y, rotRad) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rotRad);
    ctx.strokeStyle = "#ffdd00";
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    // Fuselage
    ctx.moveTo(0, -10);
    ctx.lineTo(0, 14);
    // Wings
    ctx.moveTo(-12, 0);
    ctx.lineTo(12, 0);
    // Tailplane
    ctx.moveTo(-5, 11);
    ctx.lineTo(5, 11);
    ctx.stroke();
    ctx.restore();
  }

  _drawBottomNavaids(ctx, efis, nav) {
    ctx.font = "bold 9.5px 'JetBrains Mono', Consolas, monospace";
    if (efis.vor_adf_1 !== "OFF") {
      ctx.textAlign = "left";
      ctx.fillStyle = efis.vor_adf_1 === "ADF" ? "#00ff41" : "#f0f4f8";
      ctx.fillText(`${efis.vor_adf_1} 1`, 8, H - 22);
      ctx.fillText(efis.vor_adf_1 === "ADF" ? nav.adf1 : nav.vor1, 8, H - 10);
    }
    if (efis.vor_adf_2 !== "OFF") {
      ctx.textAlign = "right";
      ctx.fillStyle = efis.vor_adf_2 === "ADF" ? "#00ff41" : "#f0f4f8";
      ctx.fillText(`${efis.vor_adf_2} 2`, W - 8, H - 22);
      ctx.fillText(efis.vor_adf_2 === "ADF" ? nav.adf1 : nav.vor2, W - 8, H - 10);
    }
  }
}
