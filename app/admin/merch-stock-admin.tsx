"use client";

// Admin: how many blank garments are left, by color and size. Edit the numbers and press Save.

import { useCallback, useEffect, useState } from "react";

const SIZES = ["YS", "YM", "YL", "AXS", "AS", "AM", "AL", "AXL", "A2XL", "A3XL"];
interface Row { id: string; label: string; counts: Record<string, number>; productId?: string; variant?: string }
interface Prod { id: string; name: string; isNew?: boolean; variants?: { color: string; label: string }[] }
interface Stock { rows: Row[]; updatedAt: string }
const newId = () => Math.random().toString(36).slice(2, 10);
const cell = "w-full px-2 py-1.5 rounded-lg bg-white/5 border border-white/15 text-white text-sm text-center focus:outline-none focus:border-blue-500";

export function MerchStockAdmin({ adminKey }: { adminKey: string }) {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [saved, setSaved] = useState("");
  const [updatedAt, setUpdatedAt] = useState("");
  const [note, setNote] = useState<{ t: string; bad?: boolean } | null>(null);
  const [prods, setProds] = useState<Prod[]>([]);
  useEffect(() => { fetch("/api/content", { cache: "no-store" }).then(r => r.json()).then(d => setProds(d?.merch?.products ?? [])).catch(() => {}); }, []);
  const url = `/api/admin/merch-stock?key=${encodeURIComponent(adminKey)}`;

  const load = useCallback(async () => {
    const r = await fetch(url, { cache: "no-store" });
    if (!r.ok) return;
    const d: Stock = await r.json();
    setRows(d.rows); setSaved(JSON.stringify(d.rows)); setUpdatedAt(d.updatedAt || "");
  }, [url]);
  useEffect(() => { load(); }, [load]);

  async function save() {
    if (!rows) return;
    setNote(null);
    const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ rows }) });
    if (!r.ok) { setNote({ t: "Could not save. Please try again.", bad: true }); return; }
    const d: Stock = await r.json();
    setRows(d.rows); setSaved(JSON.stringify(d.rows)); setUpdatedAt(d.updatedAt); setNote({ t: "Saved." });
  }

  if (!rows) return <div className="text-gray-500 text-sm">Loading...</div>;
  const set = (i: number, patch: Partial<Row>) => setRows(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const setCount = (i: number, sz: string, v: string) => {
    const n = Math.max(0, Math.min(9999, Math.floor(Number(v) || 0)));
    const counts = { ...rows[i].counts };
    if (n > 0) counts[sz] = n; else delete counts[sz];
    set(i, { counts });
  };
  const rowTotal = (r: Row) => SIZES.reduce((n, s) => n + (r.counts[s] || 0), 0);
  const colTotal = (s: string, logo: boolean) => rows.filter(r => !!r.productId === logo).reduce((n, r) => n + (r.counts[s] || 0), 0);
  const grandBlank = rows.filter(r => !r.productId).reduce((n, r) => n + rowTotal(r), 0);
  const grandLogo = rows.filter(r => !!r.productId).reduce((n, r) => n + rowTotal(r), 0);
  const prodById = (id?: string) => prods.find(p => p.id === id);
  const logoLabel = (pid: string, variant: string) => { const p = prodById(pid); const v = p?.variants?.find(x => x.color === variant); return `${p?.name || "Logo item"}${v ? " - " + v.label : ""}`; };
  const setProduct = (i: number, pid: string) => { const p = prodById(pid); const v = p?.variants?.[0]?.color || ""; set(i, { productId: pid, variant: v, label: logoLabel(pid, v) }); };
  const setVariant = (i: number, v: string) => set(i, { variant: v, label: logoLabel(rows[i].productId || "", v) });
  const addNewItems = () => {
    const have = new Set(rows.filter(r => r.productId).map(r => `${r.productId}|${r.variant || ""}`));
    const add: Row[] = [];
    prods.filter(p => p.isNew).forEach(p => (p.variants?.length ? p.variants.map(v => v.color) : [""]).forEach(v => { if (!have.has(`${p.id}|${v}`)) add.push({ id: newId(), productId: p.id, variant: v, label: logoLabel(p.id, v), counts: {} }); }));
    if (add.length) setRows([...rows, ...add]); else setNote({ t: "Every NEW item is already listed." });
  };
  const dirty = JSON.stringify(rows) !== saved;

  return (
    <div className="space-y-4">
      <p className="text-gray-400 text-sm">Blank garments left, by color and size. This table counts blank hoodies for the older designs, where any design can go on any garment. Logo items with their own numbers are in the By logo table below. On the merch page, a hoodie color or size that reaches zero shows "Not available," and each hoodie order lowers these counts automatically.</p>
      <div className="overflow-x-auto">
        <table className="w-full text-sm min-w-[820px]">
          <thead>
            <tr className="text-gray-400 text-xs">
              <th className="text-left px-2 py-2 w-48">Garment</th>
              {SIZES.map(s => <th key={s} className="px-1 py-2 w-16">{s}</th>)}
              <th className="px-2 py-2 w-16">Total</th>
              <th className="w-16" />
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => r.productId ? null : (
              <tr key={r.id} className="border-t border-white/5">
                <td className="px-2 py-1.5"><input className={`${cell} text-left`} value={r.label} onChange={e => set(i, { label: e.target.value })} placeholder="e.g. Black Hoodies" aria-label={`Garment ${i + 1} name`} /></td>
                {SIZES.map(s => (
                  <td key={s} className="px-1 py-1.5">
                    <input className={cell} type="number" min="0" inputMode="numeric" value={r.counts[s] ?? ""} placeholder="-" aria-label={`${r.label || "Garment"} ${s}`} onChange={e => setCount(i, s, e.target.value)} />
                  </td>
                ))}
                <td className="px-2 py-1.5 text-center font-bold text-white">{rowTotal(r)}</td>
                <td className="px-1 py-1.5"><button type="button" onClick={() => { if (confirm(`Remove "${r.label || "this row"}"?`)) setRows(rows.filter((_, j) => j !== i)); }} className="px-2 py-1 rounded-lg bg-red-500/20 text-red-300 text-xs hover:bg-red-500/30">Remove</button></td>
              </tr>
            ))}
            <tr className="border-t border-white/15">
              <td className="px-2 py-2 text-gray-300 font-bold">Total left</td>
              {SIZES.map(s => <td key={s} className="px-1 py-2 text-center text-gray-300 font-semibold">{colTotal(s, false)}</td>)}
              <td className="px-2 py-2 text-center font-black text-emerald-300">{grandBlank}</td>
              <td />
            </tr>
          </tbody>
        </table>
      </div>
      <div className="pt-2 border-t border-white/10 space-y-3">
        <div>
          <h4 className="text-white font-bold text-sm">By logo</h4>
          <p className="text-gray-400 text-xs">List the logo items you have made and how many of each color and size are left. Once an item is listed here, customers can only buy the colors and sizes that have a number. Items not listed here are not limited.</p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm min-w-[980px]">
            <thead>
              <tr className="text-gray-400 text-xs">
                <th className="text-left px-2 py-2 w-56">Logo item</th>
                <th className="text-left px-2 py-2 w-32">Color</th>
                {SIZES.map(s => <th key={s} className="px-1 py-2 w-14">{s}</th>)}
                <th className="px-2 py-2 w-14">Total</th>
                <th className="w-16" />
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => !r.productId ? null : (
                <tr key={r.id} className="border-t border-white/5">
                  <td className="px-2 py-1.5">
                    <select className={`${cell} text-left bg-gray-800`} value={r.productId} onChange={e => setProduct(i, e.target.value)} aria-label={`Logo item ${i + 1}`}>
                      {!prodById(r.productId) && <option value={r.productId}>{r.label || "Removed item"}</option>}
                      {prods.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                    </select>
                  </td>
                  <td className="px-2 py-1.5">
                    {prodById(r.productId)?.variants?.length ? (
                      <select className={`${cell} text-left bg-gray-800`} value={r.variant || ""} onChange={e => setVariant(i, e.target.value)} aria-label={`Color for ${r.label}`}>
                        {prodById(r.productId)!.variants!.map(v => <option key={v.color} value={v.color}>{v.label}</option>)}
                      </select>
                    ) : <span className="text-gray-600 text-xs px-2">-</span>}
                  </td>
                  {SIZES.map(sz => (
                    <td key={sz} className="px-1 py-1.5">
                      <input className={cell} type="number" min="0" inputMode="numeric" value={r.counts[sz] ?? ""} placeholder="-" aria-label={`${r.label || "Logo item"} ${sz}`} onChange={e => setCount(i, sz, e.target.value)} />
                    </td>
                  ))}
                  <td className="px-2 py-1.5 text-center font-bold text-white">{rowTotal(r)}</td>
                  <td className="px-1 py-1.5"><button type="button" onClick={() => { if (confirm(`Remove "${r.label || "this row"}"?`)) setRows(rows.filter((_, j) => j !== i)); }} className="px-2 py-1 rounded-lg bg-red-500/15 text-red-300 text-xs hover:bg-red-500/25">Remove</button></td>
                </tr>
              ))}
              {rows.every(r => !r.productId) && <tr><td colSpan={SIZES.length + 4} className="px-2 py-4 text-gray-500 text-xs text-center">No logo items listed yet.</td></tr>}
              <tr className="border-t border-white/15">
                <td className="px-2 py-2 text-gray-300 font-bold" colSpan={2}>Total left</td>
                {SIZES.map(sz => <td key={sz} className="px-1 py-2 text-center text-gray-300 font-semibold">{colTotal(sz, true)}</td>)}
                <td className="px-2 py-2 text-center font-black text-emerald-300">{grandLogo}</td>
                <td />
              </tr>
            </tbody>
          </table>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => setRows([...rows, { id: newId(), productId: prods[0]?.id || "", variant: prods[0]?.variants?.[0]?.color || "", label: prods[0] ? logoLabel(prods[0].id, prods[0].variants?.[0]?.color || "") : "", counts: {} }])} disabled={prods.length === 0} className="px-3 py-1.5 rounded-lg bg-blue-600/30 border border-blue-500/40 text-blue-200 text-xs font-bold hover:bg-blue-600/40 disabled:opacity-40">+ Add logo item</button>
          <button type="button" onClick={addNewItems} disabled={prods.length === 0} className="px-3 py-1.5 rounded-lg bg-white/10 border border-white/20 text-gray-200 text-xs font-bold hover:bg-white/20 disabled:opacity-40">+ Add every NEW item (all colors)</button>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" onClick={() => setRows([...rows, { id: newId(), label: "", counts: {} }])} className="px-3 py-1.5 rounded-lg bg-blue-600/30 border border-blue-500/40 text-blue-200 text-xs font-bold hover:bg-blue-600/40">+ Add a garment or color</button>
        <button type="button" disabled={!dirty} onClick={save} className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-40 text-white text-sm font-bold">Save inventory</button>
        {dirty && <span className="text-amber-300 text-xs">Unsaved changes</span>}
        {note && <span className={`text-sm ${note.bad ? "text-red-400" : "text-emerald-400"}`}>{note.t}</span>}
        {updatedAt && !dirty && <span className="text-gray-500 text-xs">Last saved {new Date(updatedAt).toLocaleString("en-US")}</span>}
      </div>
      <p className="text-gray-500 text-xs">A blank box means none left. Counts go down when a hoodie is bought, and you can change them here any time.</p>
    </div>
  );
}
