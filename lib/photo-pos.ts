import type { CSSProperties } from "react";

// How a coach photo sits inside its frame. x / y are percentages (0 = left/top, 100 = right/bottom),
// zoom 1 = fill the frame. Defaults match how the photos have always been shown (centered, top-aligned).
export function photoStyle(x?: number, y?: number, zoom?: number): CSSProperties {
  const px = typeof x === "number" ? x : 50;
  const py = typeof y === "number" ? y : 0;
  const z  = typeof zoom === "number" && zoom > 1 ? zoom : 1;
  const pos = `${px}% ${py}%`;
  return z > 1 ? { objectPosition: pos, transform: `scale(${z})`, transformOrigin: pos } : { objectPosition: pos };
}
