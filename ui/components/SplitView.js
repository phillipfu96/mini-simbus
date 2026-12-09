/**
 * SplitView — 100vw x calc(100vh - 36px) Dual-Pane Cockpit View (Main Panel + Pedestal/MCDU).
 *
 * Zero CSS flex/grid: uses fixed absolute percentage panes, each scaled cleanly by FitBox
 * with zero scrollbars and zero overlaps.
 */

import { FitBox } from "./FitBox.js";
import { MainPanelView } from "../mainpanel/MainPanelView.js";
import { PedestalPanel } from "../pedestal/PedestalPanel.js";

export class SplitView {
  constructor(hostEl, { onDispatch, onQueryNearby, onOpenSimbrief, onZoomChange = null }) {
    this.hostEl = hostEl;

    this.root = document.createElement("div");
    this.root.style.position = "relative";
    this.root.style.width = "100%";
    this.root.style.height = "100%";
    this.root.style.overflow = "hidden";
    this.root.style.background = "#11151a";

    // Left 65%: Glareshield + Captain/Center Main Instrument Deck (1680 x 980)
    const leftPane = document.createElement("div");
    leftPane.style.position = "absolute";
    leftPane.style.top = "0";
    leftPane.style.left = "0";
    leftPane.style.width = "65%";
    leftPane.style.height = "100%";
    leftPane.style.overflow = "hidden";

    // Right 35%: Center Pedestal & Dual MCDU (1120 x 1500)
    const rightPane = document.createElement("div");
    rightPane.style.position = "absolute";
    rightPane.style.top = "0";
    rightPane.style.left = "65%";
    rightPane.style.width = "35%";
    rightPane.style.height = "100%";
    rightPane.style.overflow = "hidden";
    rightPane.style.borderLeft = "1px solid #2a333d";

    this.root.appendChild(leftPane);
    this.root.appendChild(rightPane);
    this.hostEl.innerHTML = "";
    this.hostEl.appendChild(this.root);

    this.leftFit = new FitBox(leftPane, 1680, 980, { onZoomChange });
    this.rightFit = new FitBox(rightPane, 1120, 1500, { onZoomChange });

    this.mainPanel = new MainPanelView(this.leftFit.canvasEl, {
      onDispatch,
      onQueryNearby,
    });
    this.pedestal = new PedestalPanel(this.rightFit.canvasEl, {
      onDispatch,
      onOpenSimbrief,
    });
  }

  zoomIn() {
    this.leftFit.zoomIn();
    this.rightFit.zoomIn();
  }

  zoomOut() {
    this.leftFit.zoomOut();
    this.rightFit.zoomOut();
  }

  resetZoom() {
    this.leftFit.resetZoom();
    this.rightFit.resetZoom();
  }

  update(snapshot) {
    this.mainPanel.update(snapshot);
    this.pedestal.update(snapshot);
  }

  destroy() {
    this.mainPanel.destroy();
    this.leftFit.destroy();
    this.rightFit.destroy();
  }
}
