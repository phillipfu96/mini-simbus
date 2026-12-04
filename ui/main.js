/**
 * Mini-Simbus v2 — Main Browser / pywebview Entry Module.
 */

import { CockpitBridgeClient } from "./bridgeClient.js";
import { TopBar } from "./components/TopBar.js";
import { FitBox } from "./components/FitBox.js";
import { BaseControlsDeck } from "./components/BaseControlsDeck.js";
import { PedestalPanel } from "./pedestal/PedestalPanel.js";

const topBarEl = document.getElementById("top-bar");
const stageEl = document.getElementById("cockpit-stage");
const sbModalEl = document.getElementById("simbrief-modal");
const sbTextareaEl = document.getElementById("sb-textarea");
const sbStatusEl = document.getElementById("sb-status");
const sbImportBtn = document.getElementById("sb-import-btn");
const sbCloseBtn = document.getElementById("sb-close-btn");

let currentView = "PEDESTAL";
let activePanelInstance = null;

const fitBox = new FitBox(stageEl, 1120, 1500);

function openSimbriefModal() {
  const powered = Boolean(client.latestState?.bus?.elec?.du_powered);
  sbStatusEl.textContent = powered
    ? "PASTE SIMBRIEF OFP NAVLOG BLOCK AND PRESS UPLINK TO FMS"
    : "MCDU UNPOWERED — ENABLE EXT PWR OR APU GEN BEFORE UPLINK";
  sbModalEl.classList.add("open");
  sbTextareaEl.focus();
}

function mountActiveView(viewId) {
  currentView = viewId;
  if (viewId === "PEDESTAL") {
    fitBox.setDimensions(1120, 1500);
    activePanelInstance = new PedestalPanel(fitBox.canvasEl, {
      onDispatch: (cmd, payload) => client.dispatch(cmd, payload),
      onOpenSimbrief: openSimbriefModal,
    });
  } else {
    fitBox.setDimensions(1440, 860);
    activePanelInstance = new BaseControlsDeck(fitBox.canvasEl, {
      viewName: viewId,
      onDispatch: (cmd, payload) => client.dispatch(cmd, payload),
    });
  }
  if (client.latestState) {
    activePanelInstance.update(client.latestState);
  }
}

const client = new CockpitBridgeClient({
  onState: (snapshot) => {
    topBar.updateFromBus(snapshot.bus);
    if (activePanelInstance) {
      activePanelInstance.update(snapshot);
    }
  },
});

const topBar = new TopBar(topBarEl, {
  activeView: currentView,
  onSelectView: (viewId) => mountActiveView(viewId),
  onDispatch: (cmd, payload) => client.dispatch(cmd, payload),
  onOpenSimbrief: openSimbriefModal,
});

mountActiveView(currentView);

sbCloseBtn.addEventListener("click", () => {
  sbModalEl.classList.remove("open");
});

sbImportBtn.addEventListener("click", async () => {
  const text = sbTextareaEl.value || "";
  const ok = await client.dispatch("mcdu.simbrief", { text });
  if (!ok) {
    sbStatusEl.textContent = "UPLINK REJECTED — CHECK AC POWER (DU POWERED)";
    return;
  }
  const scratch = client.latestState?.mcdu?.scratchpad?.left || "";
  if (scratch === "AOC ACT F-PLN UPLINK") {
    sbModalEl.classList.remove("open");
  } else {
    sbStatusEl.textContent = scratch || "INVALID OFP FORMAT";
  }
});

// Physical keyboard shortcut support for MCDU scratchpad when PEDESTAL view is open
window.addEventListener("keydown", (ev) => {
  if (sbModalEl.classList.contains("open")) {
    if (ev.key === "Escape") {
      sbModalEl.classList.remove("open");
    }
    return;
  }

  if (currentView !== "PEDESTAL") return;
  if (ev.ctrlKey || ev.altKey || ev.metaKey) return;

  const key = ev.key;
  if (/^[a-zA-Z0-9/.+-]$/.test(key)) {
    ev.preventDefault();
    client.dispatch("mcdu.key_char", { ch: key.toUpperCase() });
  } else if (key === " ") {
    ev.preventDefault();
    client.dispatch("mcdu.key_char", { ch: " " });
  } else if (key === "Backspace" || key === "Delete") {
    ev.preventDefault();
    client.dispatch("mcdu.key_clr", {});
  } else if (key === "ArrowUp") {
    ev.preventDefault();
    client.dispatch("mcdu.key_scroll", { delta: -1 });
  } else if (key === "ArrowDown") {
    ev.preventDefault();
    client.dispatch("mcdu.key_scroll", { delta: 1 });
  }
});

client.start();
