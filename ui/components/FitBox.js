/**
 * FitBox — Aspect-ratio preserving fixed-coordinate blueprint scaler with smooth Zoom & Pan.
 *
 * - Base scale fits (viewWidth x viewHeight) cleanly into its viewport with zero scrollbars.
 * - Ctrl + Wheel zooms toward the cursor (1.0x .. 3.0x) without conflicting with rotary knob wheel.
 * - Left-drag (>5px threshold when zoomed > 1x) or Middle-mouse drag pans smoothly within bounds.
 * - Exposes zoomIn(), zoomOut(), setZoom(z), resetZoom(), and onZoomChange callback.
 */

const MIN_ZOOM = 1.0;
const MAX_ZOOM = 3.0;
const ZOOM_STEP = 0.25;

export class FitBox {
  constructor(hostEl, viewWidth, viewHeight, { onZoomChange = null } = {}) {
    this.hostEl = hostEl;
    this.viewWidth = viewWidth;
    this.viewHeight = viewHeight;
    this.onZoomChange = onZoomChange;

    this.userZoom = 1.0;
    this.panX = 0;
    this.panY = 0;

    this._dragging = false;
    this._dragMoved = false;
    this._dragStartX = 0;
    this._dragStartY = 0;
    this._panStartX = 0;
    this._panStartY = 0;

    this.viewportEl = document.createElement("div");
    this.viewportEl.className = "fitbox-viewport";

    this.canvasEl = document.createElement("div");
    this.canvasEl.className = "fitbox-canvas";
    this.canvasEl.style.width = `${viewWidth}px`;
    this.canvasEl.style.height = `${viewHeight}px`;

    this.viewportEl.appendChild(this.canvasEl);
    this.hostEl.innerHTML = "";
    this.hostEl.appendChild(this.viewportEl);

    this._onResize = () => this.fit();
    this._onWheel = (ev) => this._handleWheel(ev);
    this._onMouseDown = (ev) => this._handleMouseDown(ev);
    this._onMouseMove = (ev) => this._handleMouseMove(ev);
    this._onMouseUp = () => this._handleMouseUp();
    this._onClickCapture = (ev) => {
      if (this._dragMoved) {
        ev.stopPropagation();
        ev.preventDefault();
        this._dragMoved = false;
      }
    };

    window.addEventListener("resize", this._onResize);
    this.viewportEl.addEventListener("wheel", this._onWheel, { passive: false });
    this.viewportEl.addEventListener("mousedown", this._onMouseDown);
    window.addEventListener("mousemove", this._onMouseMove);
    window.addEventListener("mouseup", this._onMouseUp);
    this.viewportEl.addEventListener("click", this._onClickCapture, true);

    this.fit();
  }

  setDimensions(viewWidth, viewHeight) {
    this.viewWidth = viewWidth;
    this.viewHeight = viewHeight;
    this.canvasEl.style.width = `${viewWidth}px`;
    this.canvasEl.style.height = `${viewHeight}px`;
    this.userZoom = 1.0;
    this.panX = 0;
    this.panY = 0;
    this.fit();
    this._emitZoom();
  }

  _baseMetrics() {
    const availW = this.viewportEl.clientWidth || window.innerWidth;
    const availH = this.viewportEl.clientHeight || (window.innerHeight - 36);
    const baseScale = Math.min(availW / this.viewWidth, availH / this.viewHeight);
    return { availW, availH, baseScale };
  }

  _clampPan(availW, availH, effScale) {
    const scaledW = this.viewWidth * effScale;
    const scaledH = this.viewHeight * effScale;
    const maxPanX = Math.max(0, (scaledW - availW) * 0.5 + 40);
    const maxPanY = Math.max(0, (scaledH - availH) * 0.5 + 40);
    this.panX = Math.max(-maxPanX, Math.min(maxPanX, this.panX));
    this.panY = Math.max(-maxPanY, Math.min(maxPanY, this.panY));
  }

  fit() {
    const { availW, availH, baseScale } = this._baseMetrics();
    const effScale = baseScale * this.userZoom;
    if (this.userZoom <= 1.001) {
      this.panX = 0;
      this.panY = 0;
    } else {
      this._clampPan(availW, availH, effScale);
    }
    const offsetX = Math.floor((availW - this.viewWidth * effScale) * 0.5 + this.panX);
    const offsetY = Math.floor((availH - this.viewHeight * effScale) * 0.5 + this.panY);
    this.canvasEl.style.transform = `translate(${offsetX}px, ${offsetY}px) scale(${effScale})`;
    this.viewportEl.style.cursor = this._dragging ? "grabbing" : (this.userZoom > 1.0 ? "grab" : "");
  }

  setZoom(nextZoom, pivotClientX = null, pivotClientY = null) {
    const clamped = Math.round(Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, nextZoom)) * 100) / 100;
    if (clamped === this.userZoom) return;

    if (pivotClientX !== null && pivotClientY !== null && clamped > 1.0) {
      const rect = this.viewportEl.getBoundingClientRect();
      const cx = pivotClientX - rect.left - rect.width * 0.5;
      const cy = pivotClientY - rect.top - rect.height * 0.5;
      const ratio = clamped / this.userZoom;
      this.panX = cx - (cx - this.panX) * ratio;
      this.panY = cy - (cy - this.panY) * ratio;
    }

    this.userZoom = clamped;
    this.fit();
    this._emitZoom();
  }

  zoomIn() {
    this.setZoom(this.userZoom + ZOOM_STEP);
  }

  zoomOut() {
    this.setZoom(this.userZoom - ZOOM_STEP);
  }

  resetZoom() {
    this.panX = 0;
    this.panY = 0;
    this.userZoom = 1.0;
    this.fit();
    this._emitZoom();
  }

  _emitZoom() {
    if (this.onZoomChange) {
      this.onZoomChange(this.userZoom);
    }
  }

  _handleWheel(ev) {
    if (!ev.ctrlKey) return;
    ev.preventDefault();
    const delta = ev.deltaY < 0 ? ZOOM_STEP : -ZOOM_STEP;
    this.setZoom(this.userZoom + delta, ev.clientX, ev.clientY);
  }

  _handleMouseDown(ev) {
    const isMiddle = ev.button === 1;
    const isLeftZoomed = ev.button === 0 && this.userZoom > 1.0;
    if (!isMiddle && !isLeftZoomed) return;
    if (isMiddle) ev.preventDefault();
    this._dragging = true;
    this._dragMoved = false;
    this._dragStartX = ev.clientX;
    this._dragStartY = ev.clientY;
    this._panStartX = this.panX;
    this._panStartY = this.panY;
  }

  _handleMouseMove(ev) {
    if (!this._dragging) return;
    const dx = ev.clientX - this._dragStartX;
    const dy = ev.clientY - this._dragStartY;
    if (Math.hypot(dx, dy) > 5) {
      this._dragMoved = true;
    }
    if (this._dragMoved) {
      this.panX = this._panStartX + dx;
      this.panY = this._panStartY + dy;
      this.fit();
    }
  }

  _handleMouseUp() {
    if (!this._dragging) return;
    this._dragging = false;
    this.fit();
  }

  destroy() {
    window.removeEventListener("resize", this._onResize);
    this.viewportEl.removeEventListener("wheel", this._onWheel);
    this.viewportEl.removeEventListener("mousedown", this._onMouseDown);
    window.removeEventListener("mousemove", this._onMouseMove);
    window.removeEventListener("mouseup", this._onMouseUp);
    this.viewportEl.removeEventListener("click", this._onClickCapture, true);
  }
}
