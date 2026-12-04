/**
 * RotarySelector — Authentic Airbus Detented Rotary Knob at fixed (x, y).
 *
 * Supports arbitrary detent angles & labels (e.g. ADIRS OFF/NAV/ATT, X-BLEED SHUT/AUTO/OPEN,
 * ENG MODE CRANK/NORM/IGN START, EFIS ND MODE & RANGE).
 * Click left half / wheel down to step CCW, right half / wheel up to step CW, or click label.
 */

import { svgEl } from "./svg.js";

export class RotarySelector {
  constructor(parentSvg, opts) {
    const {
      x,
      y,
      radius = 18,
      labelRadius = null,
      labelFontSize = 8.4,
      centerLabels = false,
      title = "",
      positions = [], // [{ value, label, angleDeg }]
      initialIndex = 0,
      knobStyle = "pointer", // "pointer" | "fcu"
      onChange = null,
    } = opts;

    this.x = x;
    this.y = y;
    this.radius = radius;
    this.positions = positions;
    this.index = initialIndex;
    this.onChange = onChange;

    this.root = svgEl("g", {
      class: "svg-control rotary-sel",
      transform: `translate(${x}, ${y})`,
    });

    if (title) {
      this.root.appendChild(svgEl("text", {
        x: 0,
        y: -radius - 26,
        fill: "#f0f4f8",
        "font-size": 9.2,
        "font-weight": "700",
        "text-anchor": "middle",
      }, title));
    }

    // Outer engraved arc joining first & last detent angles
    if (positions.length >= 2) {
      const a0 = positions[0].angleDeg;
      const a1 = positions[positions.length - 1].angleDeg;
      const arcR = radius + 5;
      const p0 = polarToXY(arcR, a0);
      const p1 = polarToXY(arcR, a1);
      const largeArc = Math.abs(a1 - a0) > 180 ? 1 : 0;
      const sweep = a1 >= a0 ? 1 : 0;
      this.root.appendChild(svgEl("path", {
        d: `M ${p0.x.toFixed(1)} ${p0.y.toFixed(1)} A ${arcR} ${arcR} 0 ${largeArc} ${sweep} ${p1.x.toFixed(1)} ${p1.y.toFixed(1)}`,
        fill: "none",
        stroke: "#dce5ee",
        "stroke-width": 1.2,
      }));
    }

    // Radial tick marks & detent labels
    const effLblR = labelRadius !== null ? labelRadius : radius + 17;
    positions.forEach((pos, idx) => {
      const inner = polarToXY(radius + 4, pos.angleDeg);
      const outer = polarToXY(radius + 9, pos.angleDeg);
      const lblPt = polarToXY(effLblR, pos.angleDeg);

      this.root.appendChild(svgEl("line", {
        x1: inner.x.toFixed(1),
        y1: inner.y.toFixed(1),
        x2: outer.x.toFixed(1),
        y2: outer.y.toFixed(1),
        stroke: "#f0f4f8",
        "stroke-width": 1.3,
      }));

      if (pos.label) {
        const anchor = centerLabels ? "middle" : (lblPt.x < -5 ? "end" : (lblPt.x > 5 ? "start" : "middle"));
        const hitLbl = svgEl("text", {
          x: lblPt.x.toFixed(1),
          y: (lblPt.y + 3).toFixed(1),
          fill: "#f0f4f8",
          "font-size": labelFontSize,
          "font-weight": "700",
          "text-anchor": anchor,
        }, pos.label);
        hitLbl.style.pointerEvents = "all";
        hitLbl.addEventListener("click", (ev) => {
          ev.stopPropagation();
          this.selectIndex(idx, true);
        });
        this.root.appendChild(hitLbl);
      }
    });

    // Base collar ring
    this.root.appendChild(svgEl("circle", {
      cx: 0,
      cy: 0,
      r: radius + 1.5,
      fill: "#171d24",
      stroke: "#2d3742",
      "stroke-width": 1.2,
    }));

    // Rotating knob group
    this.knobGroup = svgEl("g");
    this.knobGroup.appendChild(svgEl("circle", {
      cx: 0,
      cy: 0,
      r: radius - 2,
      fill: knobStyle === "fcu" ? "#9aa6b2" : "#2c3642",
      stroke: knobStyle === "fcu" ? "#cfd8e2" : "#5a6978",
      "stroke-width": 1.4,
    }));

    // Teardrop / tapered Airbus pointer ridge
    const pr = radius - 2;
    this.knobGroup.appendChild(svgEl("polygon", {
      points: `-4,${(pr * 0.55).toFixed(1)} 4,${(pr * 0.55).toFixed(1)} 2.4,${(-pr).toFixed(1)} -2.4,${(-pr).toFixed(1)}`,
      fill: knobStyle === "fcu" ? "#d5dde5" : "#627384",
      stroke: "#181e24",
      "stroke-width": 0.9,
    }));
    // Crisp white index stripe
    this.knobGroup.appendChild(svgEl("line", {
      x1: 0,
      y1: -pr + 1,
      x2: 0,
      y2: -pr * 0.25,
      stroke: "#f0f4f8",
      "stroke-width": 2.1,
    }));

    this.root.appendChild(this.knobGroup);

    // Click left/right side of knob to step CCW/CW
    this.root.addEventListener("click", (ev) => {
      ev.stopPropagation();
      const pt = this.root.ownerSVGElement.createSVGPoint();
      pt.x = ev.clientX;
      pt.y = ev.clientY;
      const local = pt.matrixTransform(this.root.getScreenCTM().inverse());
      if (local.x < 0) {
        this.step(-1);
      } else {
        this.step(1);
      }
    });

    this.root.addEventListener("wheel", (ev) => {
      ev.preventDefault();
      this.step(ev.deltaY < 0 ? 1 : -1);
    }, { passive: false });

    this._renderAngle();
    parentSvg.appendChild(this.root);
  }

  step(delta) {
    const next = Math.max(0, Math.min(this.positions.length - 1, this.index + delta));
    if (next !== this.index) {
      this.selectIndex(next, true);
    }
  }

  selectIndex(idx, emit = false) {
    if (idx < 0 || idx >= this.positions.length) return;
    this.index = idx;
    this._renderAngle();
    if (emit && this.onChange) {
      this.onChange(this.positions[idx].value, idx);
    }
  }

  setValue(value) {
    const idx = this.positions.findIndex((p) => p.value === value);
    if (idx !== -1 && idx !== this.index) {
      this.index = idx;
      this._renderAngle();
    }
  }

  _renderAngle() {
    const pos = this.positions[this.index];
    const deg = pos ? pos.angleDeg : 0;
    this.knobGroup.setAttribute("transform", `rotate(${deg})`);
  }
}

function polarToXY(r, angleDeg) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return {
    x: r * Math.cos(rad),
    y: r * Math.sin(rad),
  };
}
