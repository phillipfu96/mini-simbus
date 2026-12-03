/**
 * KorryButton — Authentic Airbus Illuminated Square Pushbutton (Korry) at fixed (x, y).
 *
 * Features:
 * - Recessed housing + tactile inner lens cap
 * - Top & bottom independent ARINC 429 legends (FAULT, OFF, ON, AVAIL, ALTN, OPEN, SQUIB, DISCH, or FCU green bars)
 * - Optional boxed bottom legend (like Airbus white [OFF] legend)
 * - Optional vertical side inscription (e.g. "AUTO" alongside BUS TIE / ELEC PUMP / PTU)
 * - Optional hinged safety flip guard (red or black; right-click or guard tab toggles open/closed)
 */

import { svgEl } from "./svg.js";

const COLOR_MAP = {
  AMBER: "#ffaa00",
  RED: "#ff2a2a",
  GREEN: "#00ff41",
  CYAN: "#00e5ff",
  WHITE: "#f0f4f8",
  DIM: "#252d36",
};

export class KorryButton {
  constructor(parentSvg, opts) {
    const {
      x,
      y,
      w = 42,
      h = 42,
      label = "",
      labelLines = null,
      sideAuto = false,
      guarded = false,
      guardColor = "red", // "red" | "black"
      fcuBars = false,
      bottomBoxed = true,
      onPress = null,
    } = opts;

    this.x = x;
    this.y = y;
    this.w = w;
    this.h = h;
    this.guarded = guarded;
    this.guardOpen = false;
    this.onPress = onPress;
    this.fcuBars = fcuBars;
    this.bottomBoxed = bottomBoxed;

    this.root = svgEl("g", {
      class: "svg-control korry-btn",
      transform: `translate(${x}, ${y})`,
    });

    // Engraved label above Korry (extra clearance above hinge when guarded)
    const baseLabelY = guarded ? -21 : -7;
    if (labelLines && labelLines.length) {
      labelLines.forEach((ln, i) => {
        const ly = baseLabelY - (labelLines.length - 1 - i) * 10;
        this.root.appendChild(svgEl("text", {
          x: w / 2,
          y: ly,
          fill: "#f0f4f8",
          "font-size": 8.8,
          "font-weight": "700",
          "text-anchor": "middle",
        }, ln));
      });
    } else if (label) {
      this.root.appendChild(svgEl("text", {
        x: w / 2,
        y: baseLabelY,
        fill: "#f0f4f8",
        "font-size": 9,
        "font-weight": "700",
        "text-anchor": "middle",
      }, label));
    }

    // Optional vertical "A U T O" legend on the right side (exact Overhead convention)
    if (sideAuto) {
      ["A", "U", "T", "O"].forEach((ch, idx) => {
        this.root.appendChild(svgEl("text", {
          x: w + 7,
          y: 11 + idx * 9,
          fill: "#f0f4f8",
          "font-size": 8.2,
          "font-weight": "700",
          "text-anchor": "middle",
        }, ch));
      });
    }

    // Outer recessed cutout
    this.root.appendChild(svgEl("rect", {
      x: 0,
      y: 0,
      width: w,
      height: h,
      fill: "#0d1014",
      stroke: "#2a343e",
      "stroke-width": 1.2,
    }));

    // Inner Korry cap
    this.cap = svgEl("rect", {
      x: 3,
      y: 3,
      width: w - 6,
      height: h - 6,
      fill: "#171c22",
      stroke: "#343f4b",
      "stroke-width": 1,
    });
    this.root.appendChild(this.cap);

    // Subtle horizontal lens split divider
    this.root.appendChild(svgEl("line", {
      x1: 5,
      y1: h / 2,
      x2: w - 5,
      y2: h / 2,
      stroke: "#0e1217",
      "stroke-width": 1,
    }));

    // Top half: either FCU triple-green bars or alphanumeric legend
    if (fcuBars) {
      this.barsGroup = svgEl("g");
      this.barEls = [];
      for (let i = 0; i < 3; i++) {
        const bar = svgEl("rect", {
          x: 9,
          y: 7 + i * 4,
          width: w - 18,
          height: 2.2,
          fill: COLOR_MAP.DIM,
        });
        this.barEls.push(bar);
        this.barsGroup.appendChild(bar);
      }
      this.root.appendChild(this.barsGroup);
    } else {
      this.topText = svgEl("text", {
        x: w / 2,
        y: h * 0.36,
        fill: COLOR_MAP.DIM,
        "font-size": 9.2,
        "font-weight": "700",
        "text-anchor": "middle",
      }, "");
      this.root.appendChild(this.topText);
    }

    // Bottom half: optional white/colored box + legend text
    this.botBox = svgEl("rect", {
      x: 7,
      y: h * 0.56,
      width: w - 14,
      height: h * 0.33,
      fill: "none",
      stroke: "none",
      "stroke-width": 1.1,
    });
    this.root.appendChild(this.botBox);

    this.botText = svgEl("text", {
      x: w / 2,
      y: h * 0.79,
      fill: COLOR_MAP.DIM,
      "font-size": 9.2,
      "font-weight": "700",
      "text-anchor": "middle",
    }, "");
    this.root.appendChild(this.botText);

    // Optional safety flip guard
    if (guarded) {
      const gStroke = guardColor === "red" ? "#d62828" : "#2b333c";
      const gFill = guardColor === "red" ? "rgba(214, 40, 40, 0.22)" : "rgba(35, 42, 50, 0.36)";
      this.guardGroup = svgEl("g");
      // Hinge bar at top
      this.guardHinge = svgEl("rect", {
        x: -1,
        y: -4,
        width: w + 2,
        height: 5,
        fill: guardColor === "red" ? "#b91c1c" : "#262e36",
        stroke: "#0e1217",
        "stroke-width": 0.8,
      });
      this.guardCover = svgEl("rect", {
        x: -1,
        y: 0,
        width: w + 2,
        height: h + 1,
        fill: gFill,
        stroke: gStroke,
        "stroke-width": 1.8,
      });
      this.guardOpenFlap = svgEl("rect", {
        x: -1,
        y: -16,
        width: w + 2,
        height: 12,
        fill: guardColor === "red" ? "rgba(185, 28, 28, 0.35)" : "rgba(48, 57, 68, 0.45)",
        stroke: gStroke,
        "stroke-width": 1.4,
        display: "none",
      });
      this.guardGroup.appendChild(this.guardCover);
      this.guardGroup.appendChild(this.guardOpenFlap);
      this.guardGroup.appendChild(this.guardHinge);
      this.root.appendChild(this.guardGroup);

      this.guardHinge.addEventListener("click", (ev) => {
        ev.stopPropagation();
        this.setGuardOpen(!this.guardOpen);
      });
    }

    this.root.addEventListener("contextmenu", (ev) => {
      if (this.guarded) {
        ev.preventDefault();
        this.setGuardOpen(!this.guardOpen);
      }
    });

    this.root.addEventListener("click", (ev) => {
      ev.stopPropagation();
      if (this.guarded && !this.guardOpen) {
        this.setGuardOpen(true);
        return;
      }
      if (this.onPress) {
        this.onPress();
      }
    });

    parentSvg.appendChild(this.root);
  }

  setGuardOpen(open) {
    if (!this.guarded) return;
    this.guardOpen = Boolean(open);
    this.guardCover.setAttribute("display", this.guardOpen ? "none" : "inline");
    this.guardOpenFlap.setAttribute("display", this.guardOpen ? "inline" : "none");
  }

  /**
   * Update Korry illumination state.
   * @param {object} state
   * @param {string} [state.topText]
   * @param {string} [state.topColor] - AMBER | RED | GREEN | CYAN | WHITE
   * @param {boolean} [state.topOn]
   * @param {string} [state.botText]
   * @param {string} [state.botColor]
   * @param {boolean} [state.botOn]
   * @param {boolean} [state.latched] - Slightly depresses cap border
   * @param {boolean} [state.powered] - When false, extinguishes illuminated filaments
   */
  setState({
    topText = "",
    topColor = "AMBER",
    topOn = false,
    botText = "",
    botColor = "WHITE",
    botOn = false,
    latched = false,
    powered = true,
  } = {}) {
    this.cap.setAttribute("fill", latched ? "#13181e" : "#181e25");
    this.cap.setAttribute("stroke", latched ? "#28313b" : "#384451");

    const effTopOn = powered && topOn;
    const effBotOn = powered && botOn;

    if (this.fcuBars) {
      const c = effTopOn ? (COLOR_MAP[topColor] || COLOR_MAP.GREEN) : COLOR_MAP.DIM;
      for (const bar of this.barEls) {
        bar.setAttribute("fill", c);
      }
    } else if (this.topText) {
      this.topText.textContent = topText;
      this.topText.setAttribute("fill", effTopOn ? (COLOR_MAP[topColor] || COLOR_MAP.AMBER) : (topText ? "#27303a" : "none"));
    }

    this.botText.textContent = botText;
    const bc = effBotOn ? (COLOR_MAP[botColor] || COLOR_MAP.WHITE) : (botText ? "#27303a" : "none");
    this.botText.setAttribute("fill", bc);

    if (this.bottomBoxed && botText) {
      this.botBox.setAttribute("stroke", effBotOn ? bc : "#232b34");
    } else {
      this.botBox.setAttribute("stroke", "none");
    }
  }
}
