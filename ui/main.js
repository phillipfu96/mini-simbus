/**
 * Mini-Simbus v2 — Main Browser / pywebview Entry Module.
 */

import { CockpitBridgeClient } from "./bridgeClient.js";
import { TopBar } from "./components/TopBar.js";
import { FitBox } from "./components/FitBox.js";
import { SplitView } from "./components/SplitView.js";
import { PedestalPanel } from "./pedestal/PedestalPanel.js";
import { MainPanelView } from "./mainpanel/MainPanelView.js";
import { OverheadView } from "./overhead/OverheadView.js";

const topBarEl = document.getElementById("top-bar");
const stageEl = document.getElementById("cockpit-stage");
const sbModalEl = document.getElementById("simbrief-modal");
const sbUsernameEl = document.getElementById("sb-username");
const sbStatusEl = document.getElementById("sb-status");
const sbImportBtn = document.getElementById("sb-import-btn");
const sbCloseBtn = document.getElementById("sb-close-btn");

const savedSbUser = localStorage.getItem("mini_simbus_simbrief_user");
if (savedSbUser) {
  sbUsernameEl.value = savedSbUser;
}

let currentView = "MAIN_PANEL";
let activePanelInstance = null;
let activeFitBox = null;

function openSimbriefModal() {
  const powered = Boolean(client.latestState?.bus?.elec?.du_powered);
  sbStatusEl.textContent = powered
    ? "ENTER SIMBRIEF USERNAME TO FETCH LATEST OFP"
    : "MCDU UNPOWERED — ENABLE EXT PWR OR APU GEN FIRST";
  sbModalEl.classList.add("open");
  sbUsernameEl.focus();
  sbUsernameEl.select();
}

function handleZoomChange(z) {
  topBar.setZoomDisplay(z);
}

function zoomIn() {
  if (currentView === "SPLIT" && activePanelInstance) {
    activePanelInstance.zoomIn();
  } else if (activeFitBox) {
    activeFitBox.zoomIn();
  }
}

function zoomOut() {
  if (currentView === "SPLIT" && activePanelInstance) {
    activePanelInstance.zoomOut();
  } else if (activeFitBox) {
    activeFitBox.zoomOut();
  }
}

function zoomReset() {
  if (currentView === "SPLIT" && activePanelInstance) {
    activePanelInstance.resetZoom();
  } else if (activeFitBox) {
    activeFitBox.resetZoom();
  }
}

function mountActiveView(viewId) {
  if (activePanelInstance && typeof activePanelInstance.destroy === "function") {
    activePanelInstance.destroy();
    activePanelInstance = null;
  }
  if (activeFitBox) {
    activeFitBox.destroy();
    activeFitBox = null;
  }
  currentView = viewId;
  topBar.setZoomDisplay(1.0);

  if (viewId === "SPLIT") {
    activePanelInstance = new SplitView(stageEl, {
      onDispatch: (cmd, payload) => client.dispatch(cmd, payload),
      onQueryNearby: (lat, lon, r) => client.getNearby(lat, lon, r),
      onOpenSimbrief: openSimbriefModal,
      onZoomChange: handleZoomChange,
    });
  } else if (viewId === "OVERHEAD") {
    activeFitBox = new FitBox(stageEl, 1500, 1540, { onZoomChange: handleZoomChange });
    activePanelInstance = new OverheadView(activeFitBox.canvasEl, {
      onDispatch: (cmd, payload) => client.dispatch(cmd, payload),
    });
  } else if (viewId === "MAIN_PANEL") {
    activeFitBox = new FitBox(stageEl, 1680, 980, { onZoomChange: handleZoomChange });
    activePanelInstance = new MainPanelView(activeFitBox.canvasEl, {
      onDispatch: (cmd, payload) => client.dispatch(cmd, payload),
      onQueryNearby: (lat, lon, r) => client.getNearby(lat, lon, r),
    });
  } else {
    activeFitBox = new FitBox(stageEl, 1120, 1500, { onZoomChange: handleZoomChange });
    activePanelInstance = new PedestalPanel(activeFitBox.canvasEl, {
      onDispatch: (cmd, payload) => client.dispatch(cmd, payload),
      onOpenSimbrief: openSimbriefModal,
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
  onZoomIn: zoomIn,
  onZoomOut: zoomOut,
  onZoomReset: zoomReset,
});

mountActiveView(currentView);

sbCloseBtn.addEventListener("click", () => {
  sbModalEl.classList.remove("open");
});

async function submitSimbriefFetch() {
  const username = (sbUsernameEl.value || "").trim();
  if (!username) {
    sbStatusEl.textContent = "ENTER A SIMBRIEF USERNAME";
    return;
  }
  localStorage.setItem("mini_simbus_simbrief_user", username);
  sbStatusEl.textContent = "FETCHING SIMBRIEF OFP...";
  const ok = await client.dispatch("mcdu.simbrief", { username });
  if (!ok) {
    sbStatusEl.textContent = "UPLINK REJECTED — CHECK AC POWER (DU POWERED)";
    return;
  }
  const scratch = client.latestState?.mcdu?.scratchpad?.left || "";
  if (scratch === "AOC ACT F-PLN UPLINK") {
    sbModalEl.classList.remove("open");
  } else {
    sbStatusEl.textContent = scratch || "SIMBRIEF FETCH FAILED";
  }
}

sbImportBtn.addEventListener("click", submitSimbriefFetch);
sbUsernameEl.addEventListener("keydown", (ev) => {
  if (ev.key === "Enter") {
    ev.preventDefault();
    submitSimbriefFetch();
  }
});

// Physical keyboard shortcut support for MCDU scratchpad in PEDESTAL and SPLIT views
window.addEventListener("keydown", (ev) => {
  if (sbModalEl.classList.contains("open")) {
    if (ev.key === "Escape") {
      sbModalEl.classList.remove("open");
    }
    return;
  }

  if (ev.ctrlKey && !ev.altKey && !ev.metaKey) {
    if (ev.key === "=" || ev.key === "+") {
      ev.preventDefault();
      zoomIn();
      return;
    }
    if (ev.key === "-") {
      ev.preventDefault();
      zoomOut();
      return;
    }
    if (ev.key === "0") {
      ev.preventDefault();
      zoomReset();
      return;
    }
  }

  if (currentView !== "PEDESTAL" && currentView !== "SPLIT") return;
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
