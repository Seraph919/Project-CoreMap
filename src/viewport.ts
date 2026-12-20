/** Orthographic map state. y is the world Z coordinate; zoom is CSS pixels per world unit. */
export interface Viewport {
  x: number;
  y: number;
  zoom: number;
}

export interface ViewSize {
  width: number;
  height: number;
}

export function fitViewport(
  points: readonly { x: number; z: number }[],
  size: ViewSize,
): Viewport {
  if (!points.length) return { x: 0, y: 0, zoom: 1 };
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const point of points) {
    minX = Math.min(minX, point.x); maxX = Math.max(maxX, point.x);
    minY = Math.min(minY, point.z); maxY = Math.max(maxY, point.z);
  }
  // Include the rim, socket outlines, and a little screen-space label clearance.
  const zoom = Math.min(
    size.width * .90 / Math.max(maxX - minX + 2, 4),
    size.height * .88 / Math.max(maxY - minY + 2, 4),
  );
  return { x: (minX + maxX) / 2, y: (minY + maxY) / 2, zoom: Math.max(.001, zoom) };
}

export function panViewport(view: Viewport, dx: number, dy: number): Viewport {
  return { ...view, x: view.x - dx / view.zoom, y: view.y - dy / view.zoom };
}

/** Keep the world coordinate below the pointer fixed when the scale changes. */
export function zoomViewport(view: Viewport, zoom: number, x: number, y: number): Viewport {
  return {
    x: view.x + x / view.zoom - x / zoom,
    y: view.y + y / view.zoom - y / zoom,
    zoom,
  };
}

export function focusViewport(
  view: Viewport,
  node: { x: number; z: number },
  size: ViewSize,
  overviewZoom: number,
  maxZoom: number,
): Viewport {
  const usableWidth = Math.max(1, size.width);
  const usableHeight = Math.max(1, size.height);
  const desired = Math.min(usableWidth / 14, usableHeight / 11);
  const fitSocket = Math.min(usableWidth / 5, usableHeight / 5);
  const zoom = Math.max(overviewZoom, Math.min(maxZoom, fitSocket, Math.max(desired, view.zoom * 1.18)));
  return {
    x: node.x,
    y: node.z,
    zoom,
  };
}

/** Smoothly interpolate the pan and scale without changing the camera's orientation. */
export function interpolateViewport(from: Viewport, to: Viewport, t: number): Viewport {
  return {
    x: from.x + (to.x - from.x) * t,
    y: from.y + (to.y - from.y) * t,
    zoom: from.zoom * Math.pow(to.zoom / from.zoom, t),
  };
}

/** Reserved edge of the viewport for the floating project description. */
export interface ViewInsets { left: number; right: number; bottom: number }

export function insetViewSize(size: ViewSize, insets: ViewInsets): ViewSize {
  return { width: Math.max(1, size.width - insets.left - insets.right), height: Math.max(1, size.height - insets.bottom) };
}

/** Shift a fitted viewport into the visible region opposite the description. */
export function offsetViewport(view: Viewport, insets: ViewInsets): Viewport {
  return { ...view, x: view.x + (insets.right - insets.left) / (2 * view.zoom), y: view.y + insets.bottom / (2 * view.zoom) };
}
