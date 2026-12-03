/**
 * ToggleSwitch — Authentic Airbus 2- or 3-Position Metallic Bat-Handle Switch at fixed (x, y).
 *
 * Matches EXT LT / INT LT / SIGNS switches on docs/references/overhead.jpg.
 * `positions`: ordered top-to-bottom array of [{ value, label }], length 2 or 3.
 */

import { svgEl } from "./svg.js";

export class ToggleSwitch {
  constructor(parentSvg, opts) {
    const {
      x,
      y,
      title = "",
      positions = [
        { value: true, label: "ON" },
        { value: false, label: "OFF" },
      ],
      initialIndex = positions.length - 1,
      labelSide = "bottom-top", // "bottom-top" | "right"
      onChange = null,
    } = opts;

    this.x = x;
    this.y = y;
    this.positions = positions;
    this.index = initialIndex;
    this.onChange = onChange;

    this.root = svgEl("g", {
      class: "svg-control toggle-sw",
      transform: `translate(${x}, ${y})`,
    });

    if (title) {
      this.root.appendChild(svgEl("text", {
        x: 0,
        y: -34,
        fill: "#f0f4f8",
        "font-size": 8.8,
        "font-weight": "700",
        "text-anchor": "middle",
      }, title));
    }

    // Position labels
    if (positions.length === 2 && labelSide === "bottom-top") {
      this.root.appendChild(svgEl("text", {
        x: 0,
        y: -22,
        fill: "#dce5ee",
        "font-size": 8,
        "font-weight": "700",
        "text-anchor": "middle",
      }, positions[0].label));
      this.root.appendChild(svgEl("text", {
        x: 0,
        y: 26,
        fill: "#dce5ee",
        "font-size": 8,
        "font-weight": "700",
        "text-anchor": "middle",
      }, positions[1].label));
    } else {
      // Right-aligned stacked labels for 3-pos switches (e.g. T.O / TAXI / OFF, ON / ARM / OFF)
      positions.forEach((p, idx) => {
        const py = (idx - (positions.length - 1) / 2) * 13 + 3;
        this.root.appendChild(svgEl("text", {
          x: 16,
          y: py,
          fill: "#dce5ee",
          "font-size": 7.8,
          "font-weight": "700",
          "text-anchor": "start",
        }, p.label));
      });
    }

    // Outer hex/circular bushing + inner dark socket
    this.root.appendChild(svgEl("circle", {
      cx: 0,
      cy: 0,
      r: 11,
      fill: "#26303a",
      stroke: "#7c8c9c",
      "stroke-width": 1.3,
    }));
    this.root.appendChild(svgEl("circle", {
      cx: 0,
      cy: 0,
      r: 6.5,
      fill: "#0f1419",
      stroke: "#485563",
      "stroke-width": 1,
    }));

    // Dynamic metallic bat-handle group
    this.batGroup = svgEl("g");
    this.batShaft = svgEl("polygon", {
      points: "-2.5,0 2.5,0 4.2,-13 -4.2,-13",
      fill: "#bcc7d2",
      stroke: "#232b33",
      "stroke-width": 1,
    });
    this.batTip = svgEl("circle", {
      cx: 0,
      cy: -13,
      r: 4.4,
      fill: "#dce4ec",
      stroke: "#3b4652",
      "stroke-width": 1,
    });
    this.batGroup.appendChild(this.batShaft);
    this.batGroup.appendChild(this.batTip);
    this.root.appendChild(this.batGroup);

    this.root.addEventListener("click", (ev) => {
      ev.stopPropagation();
      const pt = this.root.ownerSVGElement.createSVGPoint();
      pt.x = ev.clientX;
      pt.y = ev.clientY;
      const local = pt.matrixTransform(this.root.getScreenCTM().inverse());
      if (this.positions.length === 2) {
        this.selectIndex(this.index === 0 ? 1 : 0, true);
      } else {
        const next = local.y < 0 ? Math.max(0, this.index - 1) : Math.min(this.positions.length - 1, this.index + 1);
        if (next === this.index) {
          this.selectIndex((this.index + 1) % this.positions.length, true);
        } else {
          this.selectIndex(next, true);
        }
      }
    });

    this._renderPosition();
    parentSvg.appendChild(this.root);
  }

  selectIndex(idx, emit = false) {
    if (idx < 0 || idx >= this.positions.length) return;
    this.index = idx;
    this._renderPosition();
    if (emit && this.onChange) {
      this.onChange(this.positions[idx].value, idx);
    }
  }

  setValue(value) {
    const idx = this.positions.findIndex((p) => p.value === value);
    if (idx !== -1 && idx !== this.index) {
      this.index = idx;
      this._renderPosition();
    }
  }

  _renderPosition() {
    const count = this.positions.length;
    if (count === 2) {
      const up = this.index === 0;
      const yEnd = up ? -13 : 13;
      this.batShaft.setAttribute("points", `-2.5,0 2.5,0 4.2,${yEnd} -4.2,${yEnd}`);
      this.batTip.setAttribute("cy", String(yEnd));
      this.batTip.setAttribute("r", "4.4");
    } else {
      // 3-position: index 0 = UP (-13), index 1 = CENTER (0), index 2 = DOWN (+13)
      if (this.index === 1) {
        this.batShaft.setAttribute("points", "-3.5,-2 3.5,-2 3.5,2 -3.5,2");
        this.batTip.setAttribute("cy", "0");
        this.batTip.setAttribute("r", "5.0");
      } else {
        const yEnd = this.index === 0 ? -13 : 13;
        this.batShaft.setAttribute("points", `-2.5,0 2.5,0 4.2,${yEnd} -4.2,${yEnd}`);
        this.batTip.setAttribute("cy", String(yEnd));
        this.batTip.setAttribute("r", "4.4");
      }
    }
  }
}
