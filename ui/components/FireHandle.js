/**
 * FireHandle — Authentic Airbus Guarded Engine / APU Fire Pushbutton + Test Button at fixed (x, y).
 *
 * Matches docs/references/overhead.jpg:
 * - Guarded wide red-lens fire pushbutton ("ENG 1", "APU", "ENG 2")
 * - Guard release -> click to PULL (exposes yellow/black collar & arms AGENT squibs)
 * - Perforated acoustic grille + recessed "TEST" pushbutton
 */

import { svgEl } from "./svg.js";

export class FireHandle {
  constructor(parentSvg, opts) {
    const {
      x,
      y,
      w = 92,
      h = 68,
      title = "ENG 1",
      onPullToggle = null,
      onTest = null,
    } = opts;

    this.x = x;
    this.y = y;
    this.w = w;
    this.h = h;
    this.guardOpen = false;
    this.pulled = false;
    this.fireActive = false;
    this.testActive = false;
    this.onPullToggle = onPullToggle;
    this.onTest = onTest;

    this.root = svgEl("g", {
      class: "svg-control fire-handle",
      transform: `translate(${x}, ${y})`,
    });

    // Title above
    this.root.appendChild(svgEl("text", {
      x: w / 2,
      y: -7,
      fill: "#f0f4f8",
      "font-size": 10.5,
      "font-weight": "700",
      "text-anchor": "middle",
    }, title));

    // Recessed fire switch well
    const btnH = 38;
    this.root.appendChild(svgEl("rect", {
      x: 0,
      y: 0,
      width: w,
      height: btnH,
      fill: "#0d1014",
      stroke: "#29323c",
      "stroke-width": 1.3,
    }));

    // Pulled caution collar (visible when pulled out)
    this.pullCollar = svgEl("rect", {
      x: 3,
      y: 3,
      width: w - 6,
      height: btnH - 6,
      fill: "none",
      stroke: "#ffaa00",
      "stroke-width": 2.2,
      "stroke-dasharray": "5 3",
      display: "none",
    });
    this.root.appendChild(this.pullCollar);

    // Main red translucent fire lens
    this.lens = svgEl("rect", {
      x: 5,
      y: 5,
      width: w - 10,
      height: btnH - 10,
      fill: "#3a1215",
      stroke: "#6b2025",
      "stroke-width": 1.3,
    });
    this.root.appendChild(this.lens);

    this.lensTitle = svgEl("text", {
      x: w / 2,
      y: 19,
      fill: "#8f3b40",
      "font-size": 9.5,
      "font-weight": "700",
      "text-anchor": "middle",
    }, `${title} FIRE`);
    this.root.appendChild(this.lensTitle);

    this.pullBadge = svgEl("text", {
      x: w / 2,
      y: 30,
      fill: "#b89090",
      "font-size": 8,
      "font-weight": "700",
      "text-anchor": "middle",
    }, "PUSH / PULL");
    this.root.appendChild(this.pullBadge);

    // Clear/red hinged wire guard frame
    this.guardRect = svgEl("rect", {
      x: 1,
      y: 1,
      width: w - 2,
      height: btnH - 2,
      fill: "rgba(185, 28, 28, 0.14)",
      stroke: "#dc2626",
      "stroke-width": 1.6,
    });
    this.root.appendChild(this.guardRect);

    // Perforated sensor/warning holes below lens (2x5 grid as on overhead.jpg)
    const grilleY = btnH + 9;
    for (let row = 0; row < 2; row++) {
      for (let col = 0; col < 5; col++) {
        this.root.appendChild(svgEl("circle", {
          cx: 16 + col * 11,
          cy: grilleY + row * 9,
          r: 2.3,
          fill: "#12171d",
          stroke: "#2d3742",
          "stroke-width": 0.7,
        }));
      }
    }

    // Small circular TEST button at bottom-right
    const testX = w - 12;
    const testY = btnH + 15;
    this.root.appendChild(svgEl("text", {
      x: testX,
      y: btnH + 7,
      fill: "#f0f4f8",
      "font-size": 7.5,
      "font-weight": "700",
      "text-anchor": "middle",
    }, "TEST"));
    this.testBtn = svgEl("circle", {
      cx: testX,
      cy: testY,
      r: 5.5,
      fill: "#1a2027",
      stroke: "#566575",
      "stroke-width": 1.2,
    });
    this.root.appendChild(this.testBtn);

    this.testBtn.addEventListener("click", (ev) => {
      ev.stopPropagation();
      this.testActive = !this.testActive;
      this._renderVisual();
      if (this.onTest) this.onTest(this.testActive);
    });

    this.lens.addEventListener("click", (ev) => {
      ev.stopPropagation();
      this._handleLensClick();
    });
    this.guardRect.addEventListener("click", (ev) => {
      ev.stopPropagation();
      this.guardOpen = true;
      this._renderVisual();
    });
    this.root.addEventListener("contextmenu", (ev) => {
      ev.preventDefault();
      if (!this.pulled) {
        this.guardOpen = !this.guardOpen;
        this._renderVisual();
      }
    });

    this._renderVisual();
    parentSvg.appendChild(this.root);
  }

  _handleLensClick() {
    if (!this.guardOpen && !this.pulled) {
      this.guardOpen = true;
      this._renderVisual();
      return;
    }
    const nextPulled = !this.pulled;
    this.pulled = nextPulled;
    if (this.onPullToggle) {
      this.onPullToggle(nextPulled);
    }
    this._renderVisual();
  }

  setState({ fire = false, pulled = false, powered = true } = {}) {
    this.fireActive = Boolean(fire);
    this.pulled = Boolean(pulled);
    if (this.pulled) {
      this.guardOpen = true;
    }
    this._powered = powered;
    this._renderVisual();
  }

  _renderVisual() {
    const lit = (this.fireActive || this.testActive) && (this._powered !== false);
    this.guardRect.setAttribute("display", this.guardOpen ? "none" : "inline");
    this.pullCollar.setAttribute("display", this.pulled ? "inline" : "none");

    this.lens.setAttribute("fill", lit ? "#d91e24" : (this.pulled ? "#54191d" : "#341114"));
    this.lens.setAttribute("stroke", lit ? "#ff7b7b" : (this.pulled ? "#ffaa00" : "#6b2025"));
    this.lens.setAttribute("transform", this.pulled ? "translate(0, -2)" : "translate(0, 0)");

    this.lensTitle.setAttribute("fill", lit ? "#ffffff" : "#9c474c");
    this.pullBadge.textContent = this.pulled ? "PULLED" : (this.guardOpen ? "CLICK TO PULL" : "GUARDED");
    this.pullBadge.setAttribute("fill", this.pulled ? "#ffaa00" : (lit ? "#ffd8d8" : "#8b6366"));
  }
}
