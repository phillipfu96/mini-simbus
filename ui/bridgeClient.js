/**
 * CockpitBridgeClient — Connects the 2D SVG/Canvas UI to Python `bridge/server.py`
 * via 10Hz SSE (`/api/stream`) and dispatches commands via `pywebview.api` or `/api/cmd`.
 */

export class CockpitBridgeClient {
  constructor({ onState }) {
    this.onState = onState;
    this.eventSource = null;
    this.latestState = null;
    this._closing = false;

    const cleanup = () => this.close();
    window.addEventListener("beforeunload", cleanup);
    window.addEventListener("pagehide", cleanup);
  }

  close() {
    this._closing = true;
    if (this.eventSource) {
      this.eventSource.close();
      this.eventSource = null;
    }
  }

  async start() {
    // Initial snapshot fetch
    try {
      const res = await fetch("/api/state", { cache: "no-store" });
      if (res.ok) {
        const snap = await res.json();
        this._accept(snap);
      }
    } catch (_err) {
      // Fallback to pywebview.api if needed
      if (window.pywebview?.api?.get_state) {
        const snap = await window.pywebview.api.get_state();
        this._accept(snap);
      }
    }

    // Subscribe to 10Hz SSE state stream after window load so navigation/reload never blocks on open stream
    if (document.readyState === "complete") {
      setTimeout(() => this._connectStream(), 20);
    } else {
      window.addEventListener("load", () => setTimeout(() => this._connectStream(), 20), { once: true });
    }
  }

  _connectStream() {
    if (this.eventSource) {
      this.eventSource.close();
    }
    const es = new EventSource("/api/stream");
    es.onmessage = (ev) => {
      try {
        const snap = JSON.parse(ev.data);
        this._accept(snap);
      } catch (_err) {
        // Ignore malformed frame
      }
    };
    es.onerror = () => {
      es.close();
      if (!this._closing) {
        setTimeout(() => this._connectStream(), 600);
      }
    };
    this.eventSource = es;
  }

  _accept(snap) {
    if (!snap || !snap.bus) return;
    this.latestState = snap;
    if (this.onState) {
      this.onState(snap);
    }
  }

  async dispatch(cmd, payload = {}) {
    if (window.pywebview?.api?.dispatch) {
      try {
        const res = await window.pywebview.api.dispatch(cmd, payload);
        if (res?.state) this._accept(res.state);
        return Boolean(res?.ok);
      } catch (_err) {
        // Fallback to HTTP POST
      }
    }

    const res = await fetch("/api/cmd", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ cmd, payload }),
    });
    if (!res.ok) return false;
    const data = await res.json();
    if (data?.state) this._accept(data.state);
    return Boolean(data?.ok);
  }

  async getNearby(lat, lon, radiusNm = 80) {
    if (window.pywebview?.api?.get_nearby) {
      return window.pywebview.api.get_nearby(lat, lon, radiusNm);
    }
    const q = new URLSearchParams({
      lat: String(lat),
      lon: String(lon),
      radius: String(radiusNm),
    });
    const res = await fetch(`/api/nearby?${q.toString()}`, { cache: "no-store" });
    return res.ok ? res.json() : { airports: [], vors: [] };
  }
}
