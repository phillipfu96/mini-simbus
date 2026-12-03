/**
 * Mini-Simbus v2 — Main Browser / pywebview Entry Module.
 */

import { CockpitBridgeClient } from "./bridgeClient.js";
import { TopBar } from "./components/TopBar.js";
import { FitBox } from "./components/FitBox.js";
import { BaseControlsDeck } from "./components/BaseControlsDeck.js";

const topBarEl = document.getElementById("top-bar");
const stageEl = document.getElementById("cockpit-stage");
const sbModalEl = document.getElementById("simbrief-modal");
const sbTextareaEl = document.getElementById("sb-textarea");
const sbStatusEl = document.getElementById("sb-status");
const sbImportBtn = document.getElementById("sb-import-btn");
const sbCloseBtn = document.getElementById("sb-close-btn");

let currentView = "MAIN_PANEL";

const fitBox = new FitBox(stageEl, 1440, 860);

const client = new CockpitBridgeClient({
  onState: (snapshot) => {
    topBar.updateFromBus(snapshot.bus);
    controlsDeck.update(snapshot);
  },
});

const controlsDeck = new BaseControlsDeck(fitBox.canvasEl, {
  viewName: currentView,
  onDispatch: (cmd, payload) => client.dispatch(cmd, payload),
});

const topBar = new TopBar(topBarEl, {
  activeView: currentView,
  onSelectView: (viewId) => {
    currentView = viewId;
    controlsDeck.setViewName(viewId);
    fitBox.fit();
  },
  onDispatch: (cmd, payload) => client.dispatch(cmd, payload),
  onOpenSimbrief: () => {
    const powered = Boolean(client.latestState?.bus?.elec?.du_powered);
    sbStatusEl.textContent = powered
      ? "PASTE SIMBRIEF OFP NAVLOG BLOCK AND PRESS UPLINK TO FMS"
      : "MCDU UNPOWERED — ENABLE EXT PWR OR APU GEN BEFORE UPLINK";
    sbModalEl.classList.add("open");
    sbTextareaEl.focus();
  },
});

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

window.addEventListener("keydown", (ev) => {
  if (ev.key === "Escape" && sbModalEl.classList.contains("open")) {
    sbModalEl.classList.remove("open");
  }
});

client.start();
