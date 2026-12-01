"use client";

import { useRef, useState } from "react";
import { photoStyle } from "@/lib/photo-pos";

// Drag the picture inside its frame (or use the sliders) to choose which part shows on the website.
export function PhotoPositioner({ src, x, y, zoom, aspect = "4 / 3", onChange }: {
  src: string; x?: number; y?: number; zoom?: number; aspect?: string;
  onChange: (v: { x: number; y: number; zoom: number }) => void;
}) {
  const px = typeof x === "number" ? x : 50;
  const py = typeof y === "number" ? y : 0;
  const pz = typeof zoom === "number" && zoom > 1 ? zoom : 1;
  const frame = useRef<HTMLDivElement>(null);
  const [nat, setNat] = useState<{ w: number; h: number } | null>(null);
  const drag = useRef<{ sx: number; sy: number; x: number; y: number } | null>(null);
  const clamp = (n: number) => Math.max(0, Math.min(100, n));

  if (!src) return null;

  function overflow() {
    const el = frame.current;
    if (!el || !nat) return { ox: 100, oy: 100 };
    const fw = el.clientWidth, fh = el.clientHeight;
    const s = Math.max(fw / nat.w, fh / nat.h);          // object-fit: cover scale
    return { ox: Math.max(fw * 0.5, nat.w * s * pz - fw), oy: Math.max(fh * 0.5, nat.h * s * pz - fh) };
  }

  function down(e: React.PointerEvent<HTMLDivElement>) {
    (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId);
    drag.current = { sx: e.clientX, sy: e.clientY, x: px, y: py };
  }
  function move(e: React.PointerEvent<HTMLDivElement>) {
    const d = drag.current; if (!d) return;
    const { ox, oy } = overflow();
    onChange({ x: clamp(d.x - ((e.clientX - d.sx) / ox) * 100), y: clamp(d.y - ((e.clientY - d.sy) / oy) * 100), zoom: pz });
  }
  function up() { drag.current = null; }

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <label className="block text-gray-400 text-xs font-semibold">Move the picture</label>
        <button type="button" onClick={() => onChange({ x: 50, y: 0, zoom: 1 })} className="text-[11px] text-gray-500 hover:text-white underline">Reset</button>
      </div>
      <div ref={frame} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
        className="relative overflow-hidden rounded-xl border border-white/20 bg-black/40 cursor-grab active:cursor-grabbing select-none touch-none max-w-sm"
        style={{ aspectRatio: aspect }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={src} alt="" draggable={false} onLoad={e => setNat({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })}
          className="w-full h-full object-cover pointer-events-none" style={photoStyle(px, py, pz)} />
      </div>
      <p className="text-gray-500 text-[11px]">Drag the picture to move it. This box is the shape shown on the website.</p>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 max-w-sm">
        {([["Left / right", px, (v: number) => onChange({ x: v, y: py, zoom: pz }), 0, 100, 1],
           ["Up / down", py, (v: number) => onChange({ x: px, y: v, zoom: pz }), 0, 100, 1],
           ["Zoom", pz, (v: number) => onChange({ x: px, y: py, zoom: v }), 1, 3, 0.05]] as [string, number, (v: number) => void, number, number, number][]).map(([label, val, fn, min, max, step]) => (
          <label key={label} className="text-[11px] text-gray-400">{label}
            <input type="range" min={min} max={max} step={step} value={val} onChange={e => fn(Number(e.target.value))} className="w-full" />
          </label>
        ))}
      </div>
    </div>
  );
}
