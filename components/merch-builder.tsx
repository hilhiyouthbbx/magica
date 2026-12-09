"use client";

import { useMemo, useState } from "react";
import { ShoppingCart } from "lucide-react";
import { GarmentPreview } from "@/components/garment-preview";
import { BUILD_TYPES, buildPrice, colorHex, rowColor, rowType, type BuildLogo, type BuildSettings, type BuildType } from "@/lib/merch-build";

export interface BuilderRow { id: string; label: string; counts: Record<string, number> }
export interface BuilderAdd { logo: BuildLogo; type: BuildType; typeLabel: string; rowId: string; colorLabel: string; size: string; price: number }

const SIZE_ORDER = ["YS", "YM", "YL", "AXS", "AS", "AM", "AL", "AXL", "A2XL", "A3XL"];

export function MerchBuilder({ build, rows, inCart, eff, onSale, onAdd }: {
  build: BuildSettings; rows: BuilderRow[];
  inCart: (rowId: string, size: string) => number;
  eff: (n: number) => number; onSale: boolean;
  onAdd: (a: BuilderAdd) => void;
}) {
  const logos = useMemo(() => build.logos.filter(l => !l.hidden && l.imageUrl), [build.logos]);
  const [logoId, setLogoId] = useState("");
  const [type, setType] = useState<BuildType>("hoodie");
  const [rowId, setRowId] = useState("");
  const [size, setSize] = useState("");
  const [msg, setMsg] = useState("");

  const left = (r: BuilderRow, sz: string) => Math.max(0, (r.counts[sz] || 0) - inCart(r.id, sz));
  const typeRows = rows.filter(r => rowType(r.label) === type);
  const colorRows = typeRows.map(r => ({ r, name: rowColor(r.label), any: SIZE_ORDER.some(sz => left(r, sz) > 0) }));
  const row = typeRows.find(r => r.id === rowId);
  const logo = logos.find(l => l.id === logoId);
  const price = buildPrice(build, type);
  const typeLabel = BUILD_TYPES.find(t => t.key === type)!.label;
  const colorName = row ? rowColor(row.label) : "";
  const hex = row ? colorHex(colorName) : "#9aa0a8";
  // Every size is listed so the buyer sees the whole range; sizes with none left are crossed out.
  const sizes = row ? SIZE_ORDER : [];
  const inStock = row ? SIZE_ORDER.filter(sz => left(row, sz) > 0) : [];

  if (logos.length === 0) return null;

  function pickType(t: BuildType) { setType(t); setRowId(""); setSize(""); setMsg(""); }
  function add() {
    if (!logo) { setMsg("Choose a logo first."); return; }
    if (!row) { setMsg("Choose a garment color."); return; }
    if (!size) { setMsg("Choose a size."); return; }
    if (left(row, size) <= 0) { setMsg("That size is not available."); return; }
    onAdd({ logo, type, typeLabel, rowId: row.id, colorLabel: colorName, size, price });
    setMsg(`Added to your cart: ${logo.name} ${typeLabel}, ${colorName}, ${size}.`);
    setSize("");
  }

  const btn = (on: boolean, gone = false) =>
    `px-3 py-1.5 rounded-lg text-xs font-bold border transition-all ${gone ? "border-white/10 text-gray-600 line-through cursor-not-allowed" : on ? "bg-blue-600 border-blue-500 text-white" : "border-white/20 text-gray-300 hover:border-blue-400 hover:text-white"}`;

  return (
    <section className="mb-10 glass rounded-3xl border border-blue-500/30 p-5 sm:p-6" aria-label="Design your own">
      <h2 className="text-white font-black text-xl">Design Your Own</h2>
      <p className="text-gray-400 text-sm mb-5">Pick a logo, a garment and a color. The picture shows how it will look.</p>
      <div className="grid md:grid-cols-[minmax(0,320px)_1fr] gap-6">
        <div className="rounded-2xl bg-white/95 p-4 aspect-square flex items-center justify-center">
          <GarmentPreview type={type} color={hex} logoUrl={logo?.imageUrl} logoName={logo?.name} logoScale={logo?.scale} />
        </div>
        <div className="space-y-4 min-w-0">
          <div>
            <div className="text-gray-500 text-[10px] uppercase tracking-wider font-semibold mb-1.5">1. Logo</div>
            <div className="grid grid-cols-3 sm:grid-cols-4 gap-2 max-h-56 overflow-y-auto pr-1">
              {logos.map(l => (
                <button key={l.id} type="button" onClick={() => { setLogoId(l.id); setMsg(""); }} aria-pressed={logoId === l.id} title={l.name}
                  className={`rounded-xl p-1.5 bg-white/90 border-2 transition-all ${logoId === l.id ? "border-blue-500 shadow-lg shadow-blue-500/30" : "border-transparent hover:border-blue-300"}`}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={l.imageUrl} alt={l.name} className="w-full aspect-square object-contain" />
                  <div className="text-[10px] text-gray-700 font-semibold leading-tight mt-1 line-clamp-2">{l.name}</div>
                </button>
              ))}
            </div>
          </div>
          <div>
            <div className="text-gray-500 text-[10px] uppercase tracking-wider font-semibold mb-1.5">2. Garment</div>
            <div className="flex flex-wrap gap-2">
              {BUILD_TYPES.map(t => {
                const p = buildPrice(build, t.key);
                return (
                  <button key={t.key} type="button" onClick={() => pickType(t.key)} className={btn(type === t.key)}>
                    {t.label} &middot; ${eff(p).toFixed(2)}{onSale ? <span className="line-through text-gray-400 ml-1">${p}</span> : null}
                  </button>
                );
              })}
            </div>
          </div>
          <div>
            <div className="text-gray-500 text-[10px] uppercase tracking-wider font-semibold mb-1.5">3. Color</div>
            {colorRows.length === 0 ? <p className="text-gray-500 text-xs">No {typeLabel.toLowerCase()} colors in stock right now.</p> : (
              <div className="flex flex-wrap gap-2">
                {colorRows.map(({ r, name, any }) => (
                  <button key={r.id} type="button" disabled={!any} onClick={() => { setRowId(r.id); setSize(""); setMsg(""); }} title={any ? name : "Not available"}
                    className={`${btn(rowId === r.id, !any)} flex items-center gap-2`}>
                    <span className="w-4 h-4 rounded-full border border-white/50 inline-block" style={{ background: colorHex(name) }} />
                    {name}{!any ? " (not available)" : ""}
                  </button>
                ))}
              </div>
            )}
          </div>
          <div>
            <div className="text-gray-500 text-[10px] uppercase tracking-wider font-semibold mb-1.5">4. Size</div>
            {!row ? <p className="text-gray-500 text-xs">Choose a color to see the sizes.</p> : (
              <>
              <div className="flex flex-wrap gap-1.5">
                {sizes.map(sz => {
                  const gone = left(row, sz) <= 0;
                  return <button key={sz} type="button" disabled={gone} onClick={() => { setSize(sz); setMsg(""); }} className={btn(size === sz, gone)}>{sz}</button>;
                })}
              </div>
              <p className="text-gray-500 text-[11px] mt-1.5">{inStock.length > 0 ? `In stock in ${colorName}: ${inStock.join(", ")}. Crossed-out sizes are sold out.` : `All ${colorName} ${typeLabel.toLowerCase()} sizes are sold out.`}</p>
              </>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button type="button" onClick={add}
              className="px-6 py-3 bg-blue-600 hover:bg-blue-500 text-white font-bold text-sm rounded-xl transition-all flex items-center gap-2">
              <ShoppingCart className="w-4 h-4" /> Add to Cart &middot; ${eff(price).toFixed(2)}
            </button>
            {msg && <span className={`text-xs font-semibold ${msg.startsWith("Added") ? "text-emerald-300" : "text-amber-300"}`}>{msg}</span>}
          </div>
        </div>
      </div>
    </section>
  );
}
