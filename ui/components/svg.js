/**
 * Pure 2D SVG Vector Helpers & Airbus Panel Hardware Primitives.
 * Every element is positioned at explicit (x, y) coordinates.
 */

export const SVG_NS = "http://www.w3.org/2000/svg";

export function svgEl(tag, attrs = {}, textContent = null) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v !== undefined && v !== null) {
      el.setAttribute(k, String(v));
    }
  }
  if (textContent !== null) {
    el.textContent = String(textContent);
  }
  return el;
}

/**
 * Draw an authentic Airbus beveled metal subpanel plate with Dzus/Phillips corner fasteners.
 */
export function drawSubpanelPlate(parent, { x, y, w, h, title = "", fill = "#4d5b68", innerFill = null, screws = true }) {
  const g = svgEl("g", { transform: `translate(${x}, ${y})` });

  // Outer recessed gap + beveled Airbus blue-grey plate
  g.appendChild(svgEl("rect", {
    x: 0,
    y: 0,
    width: w,
    height: h,
    fill: "#181e24",
  }));
  g.appendChild(svgEl("rect", {
    x: 2,
    y: 2,
    width: w - 4,
    height: h - 4,
    fill,
    stroke: "#6a7b8c",
    "stroke-width": 1,
  }));
  // Bottom/right bevel shadow line
  g.appendChild(svgEl("polyline", {
    points: `2,${h - 2} ${w - 2},${h - 2} ${w - 2},2`,
    fill: "none",
    stroke: "#29323b",
    "stroke-width": 1.5,
  }));

  if (innerFill) {
    g.appendChild(svgEl("rect", {
      x: 10,
      y: 26,
      width: w - 20,
      height: h - 36,
      fill: innerFill,
      stroke: "#2d3742",
      "stroke-width": 1,
    }));
  }

  if (screws) {
    const inset = 11;
    for (const [sx, sy] of [
      [inset, inset],
      [w - inset, inset],
      [inset, h - inset],
      [w - inset, h - inset],
    ]) {
      drawPanelScrew(g, sx, sy);
    }
  }

  if (title) {
    // Flanking horizontal white division lines when title is centered at top
    const titleW = title.length * 8.2 + 18;
    const cx = w / 2;
    if (w > titleW + 60) {
      g.appendChild(svgEl("line", {
        x1: 24,
        y1: 16,
        x2: cx - titleW / 2,
        y2: 16,
        stroke: "#dce5ee",
        "stroke-width": 1.1,
      }));
      g.appendChild(svgEl("line", {
        x1: cx + titleW / 2,
        y1: 16,
        x2: w - 24,
        y2: 16,
        stroke: "#dce5ee",
        "stroke-width": 1.1,
      }));
    }
    g.appendChild(svgEl("text", {
      x: cx,
      y: 20,
      fill: "#f0f4f8",
      "font-size": 12,
      "font-weight": "700",
      "text-anchor": "middle",
      "letter-spacing": "1.1",
    }, title));
  }

  parent.appendChild(g);
  return g;
}

export function drawPanelScrew(parent, cx, cy, r = 4.5) {
  const g = svgEl("g", { transform: `translate(${cx}, ${cy})` });
  g.appendChild(svgEl("circle", {
    cx: 0,
    cy: 0,
    r,
    fill: "#2c3640",
    stroke: "#161b20",
    "stroke-width": 1,
  }));
  g.appendChild(svgEl("line", {
    x1: -r * 0.62,
    y1: -r * 0.45,
    x2: r * 0.62,
    y2: r * 0.45,
    stroke: "#788898",
    "stroke-width": 1.1,
  }));
  parent.appendChild(g);
  return g;
}

/**
 * Draw crisp Airbus white schematic flow line or polyline on panels (HYD / FUEL / ELEC / BLEED).
 */
export function drawFlowLine(parent, pointsStr, { dashed = false, color = "#e4ecf4", width = 1.5 } = {}) {
  const attrs = {
    points: pointsStr,
    fill: "none",
    stroke: color,
    "stroke-width": width,
  };
  if (dashed) {
    attrs["stroke-dasharray"] = "4 3";
  }
  const el = svgEl("polyline", attrs);
  parent.appendChild(el);
  return el;
}

export function drawPanelLabel(parent, x, y, text, { size = 9.5, anchor = "middle", color = "#f0f4f8", weight = "700" } = {}) {
  const el = svgEl("text", {
    x,
    y,
    fill: color,
    "font-size": size,
    "font-weight": weight,
    "text-anchor": anchor,
    "letter-spacing": "0.6",
  }, text);
  parent.appendChild(el);
  return el;
}
