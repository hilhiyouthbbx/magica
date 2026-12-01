"use client";

import { useRef } from "react";

// Drop inside a photo frame (position: relative; overflow: hidden) that holds one <img>.
// Drag to move the picture; the + / - buttons zoom. Used only while an admin is adjusting photos.
export function PhotoEditOverlay({ x, y, zoom, onChange }: {
  x: number; y: number; zoom: number;
  onChange: (v: { x: number; y: number; zoom: number }) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const drag = useRef<{ sx: number; sy: number; x: number; y: number } | null>(null);
  const clamp = (n: number) => Math.max(0, Math.min(100, n));

  function overflow() {
    const frame = ref.current?.parentElement;
    const img = frame?.querySelector("img");
    if (!frame || !img || !img.naturalWidth) return { ox: 100, oy: 100 };
    const fw = frame.clientWidth, fh = frame.clientHeight;
    const s = Math.max(fw / img.naturalWidth, fh / img.naturalHeight);
    return { ox: Math.max(fw * 0.5, img.naturalWidth * s * zoom - fw), oy: Math.max(fh * 0.5, img.naturalHeight * s * zoom - fh) };
  }
  function down(e: React.PointerEvent<HTMLDivElement>) {
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { sx: e.clientX, sy: e.clientY, x, y };
  }
  function move(e: React.PointerEvent<HTMLDivElement>) {
    const d = drag.current; if (!d) return;
    const { ox, oy } = overflow();
    onChange({ x: clamp(d.x - ((e.clientX - d.sx) / ox) * 100), y: clamp(d.y - ((e.clientY - d.sy) / oy) * 100), zoom });
  }
  const stop = () => { drag.current = null; };
  const z = (d: number) => onChange({ x, y, zoom: Math.max(1, Math.min(3, Math.round((zoom + d) * 100) / 100)) });
  const btn = "w-8 h-8 rounded-full bg-black/70 hover:bg-black text-white text-lg font-black leading-none border border-white/40";

  return (
    <div ref={ref} onPointerDown={down} onPointerMove={move} onPointerUp={stop} onPointerCancel={stop}
      className="absolute inset-0 z-30 cursor-grab active:cursor-grabbing touch-none select-none ring-2 ring-inset ring-amber-400">
      <div className="absolute top-2 left-2 px-2 py-1 rounded-md bg-black/70 text-amber-300 text-[11px] font-bold pointer-events-none">Drag to move</div>
      <div className="absolute top-2 right-2 flex gap-1" onPointerDown={e => e.stopPropagation()}>
        <button type="button" aria-label="Zoom out" onClick={() => z(-0.1)} className={btn}>&minus;</button>
        <button type="button" aria-label="Zoom in" onClick={() => z(0.1)} className={btn}>+</button>
      </div>
    </div>
  );
}
