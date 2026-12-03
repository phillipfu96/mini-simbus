/**
 * FitBox — Aspect-ratio preserving fixed-coordinate blueprint scaler.
 * Scales an exact (viewWidth x viewHeight) cockpit blueprint into its parent container
 * with zero scrollbars and zero CSS flex/grid layout deformation.
 */

export class FitBox {
  constructor(hostEl, viewWidth, viewHeight) {
    this.hostEl = hostEl;
    this.viewWidth = viewWidth;
    this.viewHeight = viewHeight;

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
    window.addEventListener("resize", this._onResize);
    this.fit();
  }

  setDimensions(viewWidth, viewHeight) {
    this.viewWidth = viewWidth;
    this.viewHeight = viewHeight;
    this.canvasEl.style.width = `${viewWidth}px`;
    this.canvasEl.style.height = `${viewHeight}px`;
    this.fit();
  }

  fit() {
    const availW = this.viewportEl.clientWidth || window.innerWidth;
    const availH = this.viewportEl.clientHeight || (window.innerHeight - 36);
    const scale = Math.min(availW / this.viewWidth, availH / this.viewHeight);
    const offsetX = Math.floor((availW - this.viewWidth * scale) * 0.5);
    const offsetY = Math.floor((availH - this.viewHeight * scale) * 0.5);
    this.canvasEl.style.transform = `translate(${offsetX}px, ${offsetY}px) scale(${scale})`;
  }

  destroy() {
    window.removeEventListener("resize", this._onResize);
  }
}
