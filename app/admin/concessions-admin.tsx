"use client";

// Admin controls for the Concession Sign-Up page (/concessions): set the parent password, open or close
// the page, and see or fix who signed up. Saves on its own (does not use the Pages tab Save buttons).

import { useCallback, useEffect, useMemo, useState } from "react";

interface Game { date: string; opp: string; games: Record<string, string> }
interface Data { enabled: boolean; password: string; title: string; intro: string; games: Game[]; prep?: { date: string; time: string; note: string }[]; bookings: Record<string, string[]>; athletes?: Record<string, { athlete: string; teams: string }[]> }

const TEAMS: Record<string, string> = { bf: "Boys JV2", bj: "Boys JV", bv: "Boys Varsity", gj: "Girls JV", gv: "Girls Varsity" };
const mins = (t: string) => (t === "TBD" ? null : Number(t.slice(0, 2)) * 60 + Number(t.slice(3)));
const fmt = (m: number | null) => (m === null ? "TBD" : `${Math.floor(m / 60) % 12 || 12}:${String(m % 60).padStart(2, "0")} ${m >= 720 ? "PM" : "AM"}`);
const input = "w-full px-3 py-2 rounded-xl bg-white/5 border border-white/15 text-white text-sm focus:outline-none focus:border-blue-500 placeholder:text-gray-600";

export function ConcessionsAdmin({ adminKey }: { adminKey: string }) {
  const [d, setD] = useState<Data | null>(null);
  const [pw, setPw] = useState("");
  const [enabled, setEnabled] = useState(true);
  const [title, setTitle] = useState("");
  const [intro, setIntro] = useState("");
  const [show, setShow] = useState(false);
  const [view, setView] = useState<"game" | "parent">("game");
  const [q, setQ] = useState("");
  const [note, setNote] = useState<{ t: string; bad?: boolean } | null>(null);
  const url = `/api/admin/concessions?key=${encodeURIComponent(adminKey)}`;

  const apply = (x: Data, keepForm = false) => {
    setD(x);
    if (!keepForm) { setPw(x.password); setEnabled(x.enabled); setTitle(x.title); setIntro(x.intro); }
  };
  const load = useCallback(async () => {
    const r = await fetch(url, { cache: "no-store" });
    if (r.ok) apply(await r.json());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url]);
  useEffect(() => { load(); }, [load]);

  const now = new Date();
  const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;

  // Everyone who signed up, grouped by name (capitals and extra spaces ignored), most shifts first.
  const parents = useMemo(() => {
    if (!d) return [];
    const map = new Map<string, { name: string; shifts: { date: string; opp: string; time: string; teams: string; athlete: string }[] }>();
    Object.entries(d.bookings).forEach(([id, arr]) => {
      const isPrep = id.startsWith("prep-");
      const date = isPrep ? id.slice(5, 15) : id.slice(0, 10);
      const tRaw = id.slice(11);
      const g = isPrep ? undefined : d.games.find(x => x.date === date);
      if (!g && !isPrep) return;
      const m = tRaw === "null" ? null : Number(tRaw);
      const teams = g ? Object.entries(g.games).filter(([, t]) => mins(t) === m).map(([k]) => TEAMS[k]).join(" / ") : "before Friday's game";
      arr.forEach((n, si) => {
        const a = d.athletes?.[id]?.[si];
        const athlete = a && a.athlete ? `${a.athlete}${a.teams ? ` (${a.teams})` : ""}` : "";
        const name = (n || "").trim();
        if (!name) return;
        const key = name.toLowerCase().replace(/\s+/g, " ");
        const e = map.get(key) || { name, shifts: [] };
        e.shifts.push({ date, opp: g ? g.opp : "Thursday prep", time: g ? fmt(m) : (d.prep?.find(x => x.date === date)?.time || "Thursday"), teams, athlete });
        map.set(key, e);
      });
    });
    return [...map.values()]
      .map(e => ({ ...e, shifts: e.shifts.sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time)) }))
      .sort((a, b) => b.shifts.length - a.shifts.length || a.name.localeCompare(b.name));
  }, [d]);

  function exportParents() {
    const esc = (v: string) => `"${v.replace(/"/g, '""')}"`;
    const lines = [["Volunteer", "Shifts signed up", "Past shifts", "Coming up", "Games"].map(esc).join(",")];
    parents.forEach(p => {
      const past = p.shifts.filter(x => x.date < todayStr).length;
      const games = p.shifts.map(x => `${x.date} ${x.opp} ${x.time}${x.athlete ? ` [athlete: ${x.athlete}]` : ""}`).join("; ");
      lines.push([p.name, String(p.shifts.length), String(past), String(p.shifts.length - past), games].map(esc).join(","));
    });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([String.fromCharCode(0xFEFF) + lines.join("\r\n")], { type: "text/csv;charset=utf-8" }));
    a.download = "concession-volunteers-by-parent.csv";
    document.body.appendChild(a); a.click(); a.remove();
  }

  async function post(body: Record<string, unknown>, ok?: string) {
    setNote(null);
    const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    if (!r.ok) { setNote({ t: "Could not save. Please try again.", bad: true }); return; }
    apply(await r.json(), body.action !== "settings");
    if (ok) setNote({ t: ok });
  }

  function makePassword() {
    const words = ["spartan", "hoops", "court", "huddle", "tipoff", "dunk", "bucket", "blue"];
    setPw(`${words[Math.floor(Math.random() * words.length)]}${words[Math.floor(Math.random() * words.length)]}${Math.floor(10 + Math.random() * 89)}`);
    setShow(true);
  }

  function exportCsv() {
    if (!d) return;
    const esc = (v: string) => `"${v.replace(/"/g, '""')}"`;
    const lines = [["Date", "Opponent", "Time", "Teams", "Volunteer 1", "Athlete 1", "Volunteer 2", "Athlete 2", "Volunteer 3", "Athlete 3", "Volunteer 4", "Athlete 4"].map(esc).join(",")];
    (d.prep || []).forEach(pp => {
      const id = `prep-${pp.date}`; const b = d.bookings[id] || [];
      const at = (i: number) => d.athletes?.[id]?.[i]?.athlete || "";
      lines.push([pp.date, "Thursday prep", pp.time || "time not set", "before Friday's game", b[0] || "", at(0), b[1] || "", at(1), b[2] || "", at(2), b[3] || "", at(3)].map(esc).join(","));
    });
    d.games.forEach(g => {
      [...new Set(Object.values(g.games))].forEach(t => {
        const m = mins(t); const id = `${g.date}-${m}`;
        const teams = Object.entries(g.games).filter(([, x]) => x === t).map(([k]) => TEAMS[k]).join(" / ");
        const b = d.bookings[id] || [];
        const at = (i: number) => { const a = d.athletes?.[id]?.[i]; return a && a.athlete ? `${a.athlete}${a.teams ? ` (${a.teams})` : ""}` : ""; };
        lines.push([g.date, g.opp, fmt(m), teams, b[0] || "", at(0), b[1] || "", at(1), b[2] || "", at(2), b[3] || "", at(3)].map(esc).join(","));
      });
    });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob(["﻿" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" }));
    a.download = "concession-signups.csv";
    document.body.appendChild(a); a.click(); a.remove();
  }

  if (!d) return <div className="text-gray-500 text-sm">Loading...</div>;
  const total = Object.values(d.bookings).reduce((n, a) => n + a.filter(Boolean).length, 0);
  const dirty = pw !== d.password || enabled !== d.enabled || title !== d.title || intro !== d.intro;

  return (
    <div className="space-y-5">
      <div className="rounded-xl bg-white/5 border border-white/10 p-4 space-y-3">
        <label className="flex items-center gap-2 text-sm text-gray-200 cursor-pointer w-fit">
          <input type="checkbox" checked={enabled} onChange={e => setEnabled(e.target.checked)} /> Page is open to families
        </label>
        <div>
          <label className="block text-gray-400 text-xs font-semibold mb-1">Password for parents</label>
          <div className="flex flex-wrap gap-2">
            <input className={`${input} flex-1 min-w-[200px]`} type={show ? "text" : "password"} value={pw} onChange={e => setPw(e.target.value)} placeholder="Type a password" autoComplete="off" />
            <button type="button" onClick={() => setShow(s => !s)} className="px-3 py-2 rounded-xl bg-white/10 text-gray-200 text-xs font-semibold">{show ? "Hide" : "Show"}</button>
            <button type="button" onClick={makePassword} className="px-3 py-2 rounded-xl bg-white/10 text-gray-200 text-xs font-semibold">Make one for me</button>
          </div>
          <p className="text-gray-500 text-xs mt-1">Capital letters don&apos;t matter. With no password, the page stays closed. Changing it signs everyone out the next time their page refreshes.</p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div><label className="block text-gray-400 text-xs font-semibold mb-1">Page title</label><input className={input} value={title} onChange={e => setTitle(e.target.value)} /></div>
          <div><label className="block text-gray-400 text-xs font-semibold mb-1">Notice shown above the schedule</label><input className={input} value={intro} onChange={e => setIntro(e.target.value)} /></div>
        </div>
        <div className="flex items-center gap-3">
          <button type="button" disabled={!dirty} onClick={() => post({ action: "settings", enabled, password: pw, title, intro }, "Saved.")}
            className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-40 text-white text-sm font-bold">Save settings</button>
          {note && <span className={`text-sm ${note.bad ? "text-red-400" : "text-emerald-400"}`}>{note.t}</span>}
          <a href="/concessions" target="_blank" rel="noreferrer" className="ml-auto text-blue-300 text-xs underline">Open the page</a>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <span className="text-gray-300 text-sm"><strong className="text-white">{total}</strong> volunteer spots filled</span>
        <button type="button" onClick={exportCsv} className="px-3 py-1.5 rounded-lg bg-emerald-600/30 border border-emerald-500/40 text-emerald-200 text-xs font-bold">Download (Excel)</button>
        <button type="button" disabled={total === 0} onClick={() => { if (confirm(`Clear all ${total} sign-ups for every game? This cannot be undone.`)) post({ action: "clearAll" }, "All sign-ups cleared."); }}
          className="px-3 py-1.5 rounded-lg bg-red-500/20 text-red-300 text-xs font-bold disabled:opacity-30">Clear all</button>
        <button type="button" onClick={load} className="px-3 py-1.5 rounded-lg bg-white/10 text-gray-300 text-xs font-semibold">Refresh</button>
      </div>

      <div className="flex gap-2">
        {([["game", "By game"], ["parent", "By parent"]] as const).map(([v, l]) => (
          <button key={v} type="button" onClick={() => setView(v)}
            className={`px-4 py-1.5 rounded-full text-xs font-semibold ${view === v ? "bg-blue-600 text-white" : "bg-white/10 text-gray-300 hover:bg-white/20"}`}>{l}</button>
        ))}
      </div>

      {view === "game" && <div className="space-y-3">
        {(d.prep || []).map(pp => {
          const id = `prep-${pp.date}`; const b = d.bookings[id] || []; const aths = d.athletes?.[id] || [];
          return (
            <div key={id} className="rounded-xl border border-amber-400/30 p-3">
              <div className="flex flex-wrap items-center gap-2 mb-2">
                <span className="text-white font-bold text-sm">{new Date(pp.date + "T12:00:00").toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })} &middot; Thursday prep</span>
                <PrepTime key={`${id}-${pp.time}`} value={pp.time} onSave={time => post({ action: "prep", prep: [{ date: pp.date, time, note: pp.note }] }, "Time saved.")} />
              </div>
              <div className="grid grid-cols-1 lg:grid-cols-4 gap-2">
                {[0, 1, 2, 3].map(i => (
                  <div key={`${id}-${i}`} className="space-y-1">
                    <SlotEdit key={`${id}-${i}-${b[i] || ""}`} value={b[i] || ""} label={`Thursday prep ${pp.date} volunteer ${i + 1}`} onSave={name => post({ action: "setSlot", id, slot: i, name })} />
                    {b[i] && <AthleteEdit key={`${id}-${i}-${aths[i]?.athlete || ""}`} value={aths[i]?.athlete || ""} teams={aths[i]?.teams || ""} label={`Thursday prep ${pp.date} athlete ${i + 1}`} onSave={athlete => post({ action: "setAthlete", id, slot: i, athlete })} />}
                  </div>
                ))}
              </div>
            </div>
          );
        })}
        {d.games.map(g => (
          <div key={g.date} className="rounded-xl border border-white/10 p-3">
            <div className="text-white font-bold text-sm mb-2">{new Date(g.date + "T12:00:00").toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })} &middot; {g.opp}</div>
            {[...new Set(Object.values(g.games))].map(t => {
              const m = mins(t); const id = `${g.date}-${m}`; const b = d.bookings[id] || [];
              const aths = d.athletes?.[id] || [];
              const teams = Object.entries(g.games).filter(([, x]) => x === t).map(([k]) => TEAMS[k]).join(" / ");
              return (
                <div key={id} className="grid grid-cols-1 lg:grid-cols-[200px_repeat(4,minmax(0,1fr))] gap-2 py-2 border-t border-white/5 items-center">
                  <div className="text-gray-300 text-xs"><strong className="text-white">{fmt(m)}</strong> &middot; {teams}</div>
                  {[0, 1, 2, 3].map(i => (
                    <div key={`${id}-${i}`} className="space-y-1">
                      <SlotEdit key={`${id}-${i}-${b[i] || ""}`} value={b[i] || ""} label={`${g.opp} ${fmt(m)} volunteer ${i + 1}`} onSave={name => post({ action: "setSlot", id, slot: i, name })} />
                      {b[i] && <AthleteEdit key={`${id}-${i}-${aths[i]?.athlete || ""}`} value={aths[i]?.athlete || ""} teams={aths[i]?.teams || ""} label={`${g.opp} ${fmt(m)} athlete ${i + 1}`} onSave={athlete => post({ action: "setAthlete", id, slot: i, athlete })} />}
                    </div>
                  ))}
                </div>
              );
            })}
          </div>
        ))}
      </div>}
      {view === "game" && <p className="text-gray-500 text-xs">Type in a box and click away to change a name. Empty a box to free that spot.</p>}

      {view === "parent" && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <input className={`${input} max-w-xs`} value={q} onChange={e => setQ(e.target.value)} placeholder="Search a parent's name" aria-label="Search a parent's name" />
            <button type="button" onClick={exportParents} disabled={parents.length === 0}
              className="px-3 py-1.5 rounded-lg bg-emerald-600/30 border border-emerald-500/40 text-emerald-200 text-xs font-bold disabled:opacity-30">Download by parent (Excel)</button>
            <span className="text-gray-500 text-xs">{parents.length} {parents.length === 1 ? "person" : "people"} signed up. &quot;Past&quot; means the game date has gone by.</span>
          </div>
          {parents.filter(p => p.name.toLowerCase().includes(q.trim().toLowerCase())).map(p => {
            const past = p.shifts.filter(x => x.date < todayStr).length;
            return (
              <div key={p.name.toLowerCase()} className="rounded-xl border border-white/10 p-3">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <strong className="text-white text-sm">{p.name}</strong>
                  <span className="text-gray-400 text-xs">{p.shifts.length} {p.shifts.length === 1 ? "shift" : "shifts"} &middot; {past} past &middot; {p.shifts.length - past} coming up</span>
                </div>
                <ul className="mt-2 space-y-0.5">
                  {p.shifts.map((x, i) => (
                    <li key={i} className={`text-xs ${x.date < todayStr ? "text-gray-500" : "text-gray-300"}`}>
                      {new Date(x.date + "T12:00:00").toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })} &middot; {x.opp} &middot; {x.time} &middot; {x.teams}{x.athlete && <> &middot; <strong className="text-blue-300">Athlete: {x.athlete}</strong></>}
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
          {parents.length === 0 && <p className="text-gray-500 text-sm py-4">Nobody has signed up yet.</p>}
        </div>
      )}
    </div>
  );
}

function AthleteEdit({ value, teams, label, onSave }: { value: string; teams: string; label: string; onSave: (n: string) => void }) {
  const [v, setV] = useState(value);
  return (
    <div>
      <input className={`${input} text-xs`} value={v} placeholder="athlete name" aria-label={label} onChange={e => setV(e.target.value)} onBlur={() => { if (v.trim() !== value) onSave(v); }} />
      {teams && <div className="text-[10px] text-gray-500 mt-0.5">{teams}</div>}
    </div>
  );
}

function SlotEdit({ value, label, onSave }: { value: string; label: string; onSave: (n: string) => void }) {
  const [v, setV] = useState(value);
  return <input className={input} value={v} placeholder="open" aria-label={label} onChange={e => setV(e.target.value)} onBlur={() => { if (v.trim() !== value) onSave(v); }} />;
}

function PrepTime({ value, onSave }: { value: string; onSave: (t: string) => void }) {
  const [v, setV] = useState(value);
  return (
    <input value={v} onChange={e => setV(e.target.value)} onBlur={() => { if (v !== value) onSave(v.trim()); }} placeholder="Time, e.g. 4:00 PM - 6:00 PM" aria-label="Thursday prep time"
      className="px-3 py-1.5 rounded-lg bg-white/5 border border-white/15 text-white text-xs w-56 placeholder:text-gray-600 focus:outline-none focus:border-blue-500" />
  );
}
