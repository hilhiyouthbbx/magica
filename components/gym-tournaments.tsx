"use client";

import { useState } from "react";
import type { Run } from "@/lib/gym-runs";

const fmt = (d: string) => new Date(d + "T12:00:00").toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", year: "numeric" });
const range = (r: Run) => (r.start === r.end ? fmt(r.start) : `${fmt(r.start)} – ${fmt(r.end)}`);
const box = "px-3 py-2 rounded-xl bg-white/5 border border-white/15 text-white text-sm focus:outline-none focus:border-blue-500 placeholder:text-gray-600";

/** Add a tournament or game with a first and last date (weekends included), change it, or remove it. */
export function Tournaments({ runs, teamNames, onSave, onRemove }: {
  runs: Run[];
  teamNames: string[];
  onSave: (r: Run, old: Run | null) => Promise<boolean | void> | boolean | void;
  onRemove: (r: Run) => void;
}) {
  const [text, setText] = useState("");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [old, setOld] = useState<Run | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const [sure, setSure] = useState("");

  function reset() { setText(""); setStart(""); setEnd(""); setOld(null); setPicked([]); }
  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!text.trim() || !start) return;
    const ok = await onSave({ text: text.trim(), start, end: end && end >= start ? end : start, teams: picked }, old);
    if (ok !== false) reset();
  }

  return (
    <div className="rounded-xl border border-amber-300/40 p-3 space-y-3">
      <div className="text-amber-300 text-sm font-bold">Tournaments &amp; games (any dates, weekends too)</div>
      <form onSubmit={save} className="flex flex-wrap items-end gap-2">
        <label className="text-[11px] text-gray-400 flex flex-col gap-1 flex-1 min-w-[200px]">Name
          <input value={text} onChange={e => setText(e.target.value)} placeholder="Spring Classic @ Hilhi" aria-label="Tournament name" className={box} />
        </label>
        <label className="text-[11px] text-gray-400 flex flex-col gap-1">First day
          <input type="date" value={start} onChange={e => { setStart(e.target.value); if (!end || end < e.target.value) setEnd(e.target.value); }} aria-label="First day" className={box} />
        </label>
        <label className="text-[11px] text-gray-400 flex flex-col gap-1">Last day
          <input type="date" value={end} min={start || undefined} onChange={e => setEnd(e.target.value)} aria-label="Last day" className={box} />
        </label>
        <button disabled={!text.trim() || !start} className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-40 text-white text-sm font-bold">{old ? "Save changes" : "Add tournament"}</button>
        {old && <button type="button" onClick={reset} className="px-3 py-2 rounded-xl bg-white/10 text-gray-300 text-sm">Cancel</button>}
      </form>
      <fieldset className="space-y-1">
        <legend className="text-[11px] text-gray-400">Teams going <span className="text-gray-500">(leave all unchecked if it&apos;s for every team)</span></legend>
        <div className="flex flex-wrap gap-2">
          {teamNames.map(n => (
            <label key={n} className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer border ${picked.includes(n) ? "bg-yellow-300 text-black border-yellow-300" : "bg-white/5 text-gray-300 border-white/15"}`}>
              <input type="checkbox" className="sr-only" checked={picked.includes(n)} onChange={() => setPicked(p => (p.includes(n) ? p.filter(x => x !== n) : [...p, n]))} /> {picked.includes(n) ? "\u2713 " : ""}{n}
            </label>
          ))}
        </div>
      </fieldset>
      <p className="text-gray-500 text-[11px]">For a one-day game, use the same first and last day. Dates that are not on the gym schedule (like a weekend) are added as yellow tournament cards.</p>
      {runs.length === 0 && <p className="text-gray-500 text-sm">No tournaments or games yet.</p>}
      <ul className="space-y-1.5">
        {runs.map(r => {
          const key = `${r.start}|${r.end}|${r.text}`;
          return (
            <li key={key} className="flex flex-wrap items-center gap-2 text-sm">
              <span className="text-black bg-yellow-300 font-bold px-2 py-0.5 rounded">{r.text}</span>
              <span className="text-gray-300 text-xs">{range(r)}</span>
              <span className="text-xs font-semibold text-amber-200">{r.teams.length ? r.teams.join(" \u00b7 ") : "All teams"}</span>
              <span className="ml-auto flex gap-1">
                <button type="button" onClick={() => { setOld(r); setText(r.text); setStart(r.start); setEnd(r.end); setPicked(r.teams); setSure(""); }} className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-gray-200 text-xs font-semibold">Edit</button>
                {sure === key
                  ? <button type="button" onClick={() => { setSure(""); onRemove(r); }} className="px-2.5 py-1 rounded-lg bg-red-600 text-white text-xs font-bold">Click again to remove</button>
                  : <button type="button" onClick={() => setSure(key)} className="px-2.5 py-1 rounded-lg bg-red-500/20 text-red-300 text-xs font-bold">Remove</button>}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
