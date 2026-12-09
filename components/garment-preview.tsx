"use client";

import type { BuildType } from "@/lib/merch-build";

// A flat drawing of a hoodie, long sleeve or short sleeve in any color, with a logo on the chest.
const BODY: Record<BuildType, string> = {
  short:  "M140 40 Q200 80 260 40 L335 70 L388 148 L335 182 L300 150 L300 395 L100 395 L100 150 L65 182 L12 148 L65 70 Z",
  long:   "M140 40 Q200 80 260 40 L335 70 L376 338 L332 350 L300 160 L300 395 L100 395 L100 160 L68 350 L24 338 L65 70 Z",
  hoodie: "M135 52 Q200 88 265 52 L338 78 L380 336 L330 350 L302 170 L304 396 L96 396 L98 170 L70 350 L20 336 L62 78 Z",
};

export function GarmentPreview({ type, color, logoUrl, logoName, logoScale }: { type: BuildType; color: string; logoUrl?: string; logoName?: string; logoScale?: number }) {
  const id = `g${type}`;
  // The logo fills most of the chest, like a full-size print: a little narrower than the body, and taller on tees.
  // On a hoodie the print stops above the pocket (the pocket starts at y=292), so it is never bigger than its box.
  const sc = Math.max(0.5, Math.min(type === "hoodie" ? 1 : 1.6, typeof logoScale === "number" ? logoScale : 1));
  const bw = type === "hoodie" ? 184 : 156, bh = type === "hoodie" ? 184 : 212;
  const cx = 200, top = type === "hoodie" ? 100 : 80;
  const lw = bw * sc, lh = bh * sc;
  const lx = cx - lw / 2;
  // Hoodie prints are centered in their box; tees and long sleeves hang from just under the collar, so a smaller logo stays high.
  const ly = type === "hoodie" ? top + (bh - lh) / 2 : top;
  return (
    <svg viewBox="0 -18 400 430" className="w-full h-full" role="img" aria-label={`${type} preview${logoName ? ` with ${logoName}` : ""}`}>
      <defs>
        <linearGradient id={`${id}-shade`} x1="0" x2="1" y1="0" y2="0">
          <stop offset="0" stopColor="#000" stopOpacity="0.16" />
          <stop offset="0.28" stopColor="#000" stopOpacity="0" />
          <stop offset="0.72" stopColor="#000" stopOpacity="0" />
          <stop offset="1" stopColor="#000" stopOpacity="0.16" />
        </linearGradient>
        <linearGradient id={`${id}-fold`} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="#fff" stopOpacity="0.10" />
          <stop offset="1" stopColor="#000" stopOpacity="0.10" />
        </linearGradient>
      </defs>
      {type === "hoodie" && (
        <>
          <path d="M112 62 Q104 -14 200 -14 Q296 -14 288 62 Q200 112 112 62 Z" fill={color} stroke="rgba(0,0,0,.35)" strokeWidth="2" />
          <path d="M112 62 Q104 -14 200 -14 Q296 -14 288 62 Q200 112 112 62 Z" fill="rgba(0,0,0,.18)" />
        </>
      )}
      <path d={BODY[type]} fill={color} stroke="rgba(0,0,0,.35)" strokeWidth="2" strokeLinejoin="round" />
      <path d={BODY[type]} fill={`url(#${id}-shade)`} />
      <path d={BODY[type]} fill={`url(#${id}-fold)`} />
      {type === "hoodie" ? (
        <>
          <path d="M140 54 Q200 102 260 54 Q200 22 140 54 Z" fill="rgba(0,0,0,.42)" />
          <path d="M120 292 L280 292 L302 352 L98 352 Z" fill="rgba(0,0,0,.07)" stroke="rgba(0,0,0,.3)" strokeWidth="2" />
          <path d="M178 92 L174 168 M222 92 L226 168" stroke="rgba(255,255,255,.75)" strokeWidth="4" strokeLinecap="round" />
          <path d="M60 346 L332 346" stroke="rgba(0,0,0,.0)" />
        </>
      ) : (
        <path d="M138 42 Q200 100 262 42 Q200 76 138 42 Z" fill="rgba(0,0,0,.22)" />
      )}
      {logoUrl && (
        // eslint-disable-next-line @next/next/no-img-element
        <image href={logoUrl} x={lx} y={ly} width={lw} height={lh} preserveAspectRatio="xMidYMid meet" />
      )}
    </svg>
  );
}
