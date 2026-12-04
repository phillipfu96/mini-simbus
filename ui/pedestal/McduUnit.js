/**
 * McduUnit — Authentic Airbus A320 MCDU at fixed (x, y) coordinates.
 *
 * Wired directly to `fms.py` via `mcdu.*` commands:
 * - L1-L6 / R1-R6 Line Select Keys
 * - Page keys: DIR, PROG, PERF, INIT, DATA, F-PLN, RAD NAV, AIRPORT, NEXT PAGE
 * - Scroll arrows (UP/DOWN), alphanumeric keypad (A-Z, 0-9, ., /, +, -), OVFY (Δ), CLR
 * - Power Rule (SPEC §4): Screen is #05070a and keys are unresponsive when `du_powered === false`
 */

import { svgEl } from "../components/svg.js";

const MCDU_W = 350;
const MCDU_H = 510;

const PAGE_MAP = {
  DIR: "DIR",
  PROG: "PROG",
  PERF: "PERF",
  INIT: "INIT_A",
  DATA: "DATA",
  "F-PLN": "F-PLN",
  "RAD NAV": "RAD_NAV",
  "FUEL PRED": "PROG",
  "SEC F-PLN": "F-PLN",
  "MCDU MENU": "DATA",
};

export class McduUnit {
  constructor(parentSvg, { x, y, onDispatch, onInitRequest = null }) {
    this.x = x;
    this.y = y;
    this.onDispatch = onDispatch;
    this.onInitRequest = onInitRequest;
    this.powered = false;
    this.currentPage = "INIT_A";

    this.root = svgEl("g", {
      transform: `translate(${x}, ${y})`,
    });

    this._buildBezel();
    this._buildScreen();
    this._buildLsks();
    this._buildFunctionKeys();
    this._buildKeypad();

    parentSvg.appendChild(this.root);
  }

  _buildBezel() {
    // Outer MCDU housing
    this.root.appendChild(svgEl("rect", {
      x: 0,
      y: 0,
      width: MCDU_W,
      height: MCDU_H,
      fill: "#4d5b68",
      stroke: "#11151a",
      "stroke-width": 2,
    }));
    // Inner face plate
    this.root.appendChild(svgEl("rect", {
      x: 4,
      y: 4,
      width: MCDU_W - 8,
      height: MCDU_H - 8,
      fill: "#3c4854",
      stroke: "#667788",
      "stroke-width": 1,
    }));

    // CRT Bezel frame
    this.root.appendChild(svgEl("rect", {
      x: 34,
      y: 12,
      width: 282,
      height: 204,
      rx: 4,
      fill: "#181e24",
      stroke: "#0e1217",
      "stroke-width": 1.5,
    }));
    // CRT Screen (#05070a)
    this.root.appendChild(svgEl("rect", {
      x: 42,
      y: 20,
      width: 266,
      height: 188,
      fill: "#05070a",
      stroke: "#26303a",
      "stroke-width": 1,
    }));

    // Annunciator strips on left & right of keypad (FAIL / FMGC / MCDU MENU)
    this.root.appendChild(svgEl("rect", { x: 8, y: 316, width: 14, height: 112, fill: "#181e24", stroke: "#2b3540", "stroke-width": 1 }));
    this.root.appendChild(svgEl("rect", { x: 328, y: 316, width: 14, height: 112, fill: "#181e24", stroke: "#2b3540", "stroke-width": 1 }));
    ["F", "M", "G", "C"].forEach((ch, i) => {
      this.root.appendChild(svgEl("text", { x: 15, y: 342 + i * 16, fill: "#8a99a8", "font-size": 8, "font-weight": "700", "text-anchor": "middle" }, ch));
    });
    ["M", "C", "D", "U"].forEach((ch, i) => {
      this.root.appendChild(svgEl("text", { x: 335, y: 342 + i * 16, fill: "#8a99a8", "font-size": 8, "font-weight": "700", "text-anchor": "middle" }, ch));
    });

    // BRT / DIM rocker on top-right
    this.root.appendChild(svgEl("text", { x: 333, y: 230, fill: "#f0f4f8", "font-size": 7, "font-weight": "700", "text-anchor": "middle" }, "BRT"));
    this.root.appendChild(svgEl("rect", { x: 322, y: 234, width: 22, height: 14, fill: "#181e24", stroke: "#566575", "stroke-width": 1 }));
  }

  _buildScreen() {
    this.screenGroup = svgEl("g", { display: "none" });

    // Title line (y=34)
    this.titleLeft = svgEl("text", { x: 48, y: 34, fill: "#f0f4f8", "font-size": 11, "font-weight": "700" }, "");
    this.titleCenter = svgEl("text", { x: 175, y: 34, fill: "#f0f4f8", "font-size": 11, "font-weight": "700", "text-anchor": "middle" }, "");
    this.titleRight = svgEl("text", { x: 302, y: 34, fill: "#f0f4f8", "font-size": 11, "font-weight": "700", "text-anchor": "end" }, "");
    this.screenGroup.appendChild(this.titleLeft);
    this.screenGroup.appendChild(this.titleCenter);
    this.screenGroup.appendChild(this.titleRight);

    // 6 rows of (label, value) pairs
    this.rowEls = [];
    for (let i = 0; i < 6; i++) {
      const lblY = 48 + i * 24;
      const valY = 60 + i * 24;
      const lblL = svgEl("text", { x: 48, y: lblY, fill: "#8a99a8", "font-size": 8.5, "font-weight": "700" }, "");
      const lblR = svgEl("text", { x: 302, y: lblY, fill: "#8a99a8", "font-size": 8.5, "font-weight": "700", "text-anchor": "end" }, "");
      const valL = svgEl("text", { x: 48, y: valY, fill: "#f0f4f8", "font-size": 11, "font-weight": "700" }, "");
      const valC = svgEl("text", { x: 175, y: valY, fill: "#f0f4f8", "font-size": 10.5, "font-weight": "700", "text-anchor": "middle" }, "");
      const valR = svgEl("text", { x: 302, y: valY, fill: "#f0f4f8", "font-size": 11, "font-weight": "700", "text-anchor": "end" }, "");

      this.screenGroup.appendChild(lblL);
      this.screenGroup.appendChild(lblR);
      this.screenGroup.appendChild(valL);
      this.screenGroup.appendChild(valC);
      this.screenGroup.appendChild(valR);
      this.rowEls.push({ lblL, lblR, valL, valC, valR });
    }

    // Scratchpad line (y=200)
    this.scratchEl = svgEl("text", { x: 48, y: 201, fill: "#f0f4f8", "font-size": 11, "font-weight": "700" }, "");
    this.screenGroup.appendChild(this.scratchEl);

    this.root.appendChild(this.screenGroup);
  }

  _buildLsks() {
    for (let row = 1; row <= 6; row++) {
      const y = 49 + (row - 1) * 24;
      this._makeKey({
        x: 8,
        y,
        w: 22,
        h: 14,
        label: "—",
        fontSize: 9,
        onClick: () => this._send("mcdu.lsk", { side: "L", row }),
      });
      this._makeKey({
        x: 320,
        y,
        w: 22,
        h: 14,
        label: "—",
        fontSize: 9,
        onClick: () => {
          if (row === 2 && this.currentPage === "INIT_A" && this.onInitRequest) {
            this.onInitRequest();
            return;
          }
          this._send("mcdu.lsk", { side: "R", row });
        },
      });
    }
  }

  _buildFunctionKeys() {
    // Row 1 (y=224): DIR, PROG, PERF, INIT, DATA
    const r1 = ["DIR", "PROG", "PERF", "INIT", "DATA"];
    r1.forEach((lbl, idx) => {
      this._makeKey({
        x: 36 + idx * 54,
        y: 224,
        w: 48,
        h: 22,
        label: lbl,
        fontSize: 8.5,
        onClick: () => this._send("mcdu.key_page", { page: PAGE_MAP[lbl] }),
      });
    });

    // Row 2 (y=250): F-PLN, RAD NAV, FUEL PRED, SEC F-PLN, MCDU MENU
    const r2 = ["F-PLN", "RAD NAV", "FUEL PRED", "SEC F-PLN", "MCDU MENU"];
    r2.forEach((lbl, idx) => {
      this._makeKey({
        x: 36 + idx * 54,
        y: 250,
        w: 48,
        h: 22,
        label: lbl,
        fontSize: 7.2,
        onClick: () => this._send("mcdu.key_page", { page: PAGE_MAP[lbl] }),
      });
    });

    // Left-side nav block: AIRPORT, NEXT PAGE, <-, ->, UP, DOWN
    this._makeKey({
      x: 36,
      y: 278,
      w: 48,
      h: 22,
      label: "AIRPORT",
      fontSize: 7.4,
      onClick: () => this._send("mcdu.key_page", { page: "DATA_PLANS" }),
    });
    this._makeKey({
      x: 36,
      y: 304,
      w: 48,
      h: 22,
      label: "NEXT PAGE",
      fontSize: 6.8,
      onClick: () => this._send("mcdu.key_page", { page: "INIT_B" }),
    });
    this._makeKey({
      x: 90,
      y: 278,
      w: 22,
      h: 22,
      label: "←",
      fontSize: 10,
      onClick: () => this._send("mcdu.key_page", { page: "INIT_A" }),
    });
    this._makeKey({
      x: 116,
      y: 278,
      w: 22,
      h: 22,
      label: "↑",
      fontSize: 10,
      onClick: () => this._send("mcdu.key_scroll", { delta: -1 }),
    });
    this._makeKey({
      x: 90,
      y: 304,
      w: 22,
      h: 22,
      label: "→",
      fontSize: 10,
      onClick: () => this._send("mcdu.key_page", { page: "INIT_B" }),
    });
    this._makeKey({
      x: 116,
      y: 304,
      w: 22,
      h: 22,
      label: "↓",
      fontSize: 10,
      onClick: () => this._send("mcdu.key_scroll", { delta: 1 }),
    });
  }

  _buildKeypad() {
    // 5x6 Alpha-numeric + special keys on right (x=148..318, y=278..496)
    const alphaRows = [
      ["A", "B", "C", "D", "E"],
      ["F", "G", "H", "I", "J"],
      ["K", "L", "M", "N", "O"],
      ["P", "Q", "R", "S", "T"],
      ["U", "V", "W", "X", "Y"],
    ];
    alphaRows.forEach((row, rIdx) => {
      row.forEach((ch, cIdx) => {
        this._makeKey({
          x: 148 + cIdx * 34,
          y: 278 + rIdx * 34,
          w: 29,
          h: 28,
          label: ch,
          fontSize: 11,
          onClick: () => this._send("mcdu.key_char", { ch }),
        });
      });
    });

    // Bottom alpha row (y=448): Z, SP, OVFY (Δ), CLR
    this._makeKey({ x: 148, y: 448, w: 29, h: 28, label: "Z", fontSize: 11, onClick: () => this._send("mcdu.key_char", { ch: "Z" }) });
    this._makeKey({ x: 182, y: 448, w: 29, h: 28, label: "/", fontSize: 11, onClick: () => this._send("mcdu.key_char", { ch: "/" }) });
    this._makeKey({ x: 216, y: 448, w: 29, h: 28, label: "SP", fontSize: 8.5, onClick: () => this._send("mcdu.key_char", { ch: " " }) });
    this._makeKey({ x: 250, y: 448, w: 29, h: 28, label: "OVFY", fontSize: 7.2, onClick: () => this._send("mcdu.key_char", { ch: "Δ" }) });
    this._makeKey({ x: 284, y: 448, w: 29, h: 28, label: "CLR", fontSize: 8.5, onClick: () => this._send("mcdu.key_clr", {}) });

    // Numeric circular keypad on lower-left (matching docs/references/pedestal.jpg)
    const numRows = [
      ["1", "2", "3"],
      ["4", "5", "6"],
      ["7", "8", "9"],
      [".", "0", "+/-"],
    ];
    numRows.forEach((row, rIdx) => {
      row.forEach((ch, cIdx) => {
        this._makeRoundKey({
          cx: 51 + cIdx * 35,
          cy: 354 + rIdx * 34,
          r: 13.5,
          label: ch,
          fontSize: ch === "+/-" ? 8.2 : 10.5,
          onClick: () => this._send("mcdu.key_char", { ch: ch === "+/-" ? "-" : ch }),
        });
      });
    });
  }

  _makeRoundKey({ cx, cy, r, label, fontSize = 10, onClick }) {
    const g = svgEl("g", {
      class: "svg-control",
      transform: `translate(${cx}, ${cy})`,
    });
    g.appendChild(svgEl("circle", {
      cx: 0,
      cy: 0,
      r,
      fill: "#1a2027",
      stroke: "#0e1217",
      "stroke-width": 1.2,
    }));
    g.appendChild(svgEl("circle", {
      cx: 0,
      cy: 0,
      r: r - 1.6,
      fill: "#232b34",
      stroke: "#485563",
      "stroke-width": 0.8,
    }));
    g.appendChild(svgEl("text", {
      x: 0,
      y: fontSize * 0.35,
      fill: "#f0f4f8",
      "font-size": fontSize,
      "font-weight": "700",
      "text-anchor": "middle",
    }, label));

    g.addEventListener("click", (ev) => {
      ev.stopPropagation();
      if (!this.powered) return;
      if (onClick) onClick();
    });

    this.root.appendChild(g);
  }

  _makeKey({ x, y, w, h, label, fontSize = 9, onClick }) {
    const g = svgEl("g", {
      class: "svg-control",
      transform: `translate(${x}, ${y})`,
    });
    g.appendChild(svgEl("rect", {
      x: 0,
      y: 0,
      width: w,
      height: h,
      rx: 2,
      fill: "#1a2027",
      stroke: "#0e1217",
      "stroke-width": 1.2,
    }));
    g.appendChild(svgEl("rect", {
      x: 1.5,
      y: 1.5,
      width: w - 3,
      height: h - 3,
      rx: 1.5,
      fill: "#232b34",
      stroke: "#485563",
      "stroke-width": 0.8,
    }));
    g.appendChild(svgEl("text", {
      x: w / 2,
      y: h / 2 + fontSize * 0.35,
      fill: "#f0f4f8",
      "font-size": fontSize,
      "font-weight": "700",
      "text-anchor": "middle",
    }, label));

    g.addEventListener("click", (ev) => {
      ev.stopPropagation();
      if (!this.powered) return;
      if (onClick) onClick();
    });

    this.root.appendChild(g);
  }

  _send(cmd, payload) {
    if (this.onDispatch) {
      this.onDispatch(cmd, payload);
    }
  }

  update(snapshot) {
    if (!snapshot || !snapshot.bus || !snapshot.mcdu) return;
    this.powered = Boolean(snapshot.bus.elec.du_powered);

    if (!this.powered) {
      this.screenGroup.setAttribute("display", "none");
      return;
    }
    this.screenGroup.setAttribute("display", "inline");

    const { page, title, rows, scratchpad } = snapshot.mcdu;
    this.currentPage = page || "INIT_A";
    this.titleLeft.textContent = title.left || "";
    this.titleLeft.setAttribute("fill", title.left_color || "#f0f4f8");
    this.titleCenter.textContent = title.center || "";
    this.titleCenter.setAttribute("fill", title.center_color || "#f0f4f8");
    this.titleRight.textContent = title.right || "";
    this.titleRight.setAttribute("fill", title.right_color || "#f0f4f8");

    for (let i = 0; i < 6; i++) {
      const [lbl, val] = rows[i] || [{}, {}];
      const r = this.rowEls[i];
      r.lblL.textContent = lbl.left || "";
      r.lblL.setAttribute("fill", lbl.left_color || "#8a99a8");
      r.lblR.textContent = lbl.right || "";
      r.lblR.setAttribute("fill", lbl.right_color || "#8a99a8");
      r.valL.textContent = val.left || "";
      r.valL.setAttribute("fill", val.left_color || "#f0f4f8");
      r.valC.textContent = val.center || "";
      r.valC.setAttribute("fill", val.center_color || "#f0f4f8");
      r.valR.textContent = val.right || "";
      r.valR.setAttribute("fill", val.right_color || "#f0f4f8");
    }

    this.scratchEl.textContent = scratchpad.left || "";
    this.scratchEl.setAttribute("fill", scratchpad.left_color || "#f0f4f8");
  }
}
