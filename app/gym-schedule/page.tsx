"use client";

export const dynamic = "force-dynamic";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Navbar } from "@/components/navbar";
import { Footer } from "@/components/footer";
import { Tournaments } from "@/components/gym-tournaments";
import { tournamentRuns, type Run } from "@/lib/gym-runs";

interface Team { name: string; color: string; text: string }
interface Day { date: string; slots: string[]; cells: string[]; event?: string; events?: string[]; evTeams?: Record<string, string[]> }
interface View { title: string; intro: string; teams: Team[]; gyms: string[]; days: Day[]; claims: Record<string, string>; coachEdit?: boolean }

const PW_KEY = "hilhi-gym-pw";
const UNAVAILABLE = "#";

const todayPT = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Los_Angeles" });
const parse = (d: string) => new Date(d + "T12:00:00");
const dayLabel = (d: string) => parse(d).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
const monthLabel = (m: string) => parse(m + "-01").toLocaleDateString("en-US", { month: "long", year: "numeric" });
const evKey = (d: Day) => [...(d.event ? [d.event] : []), ...(d.events || [])].map(e => `${e}#${(d.evTeams?.[e] || []).join(",")}`).join("|");
const daysApart = (a: string, b: string) => Math.round((parse(b).getTime() - parse(a).getTime()) / 86400000);

/** The same tournament on back-to-back days (a Saturday and Sunday) is one card with the date range.
 *  While the admin is editing, every date keeps its own card so each can be changed. */
function groupDays(days: Day[], editing: boolean) {
  const out: { day: Day; endDate?: string }[] = [];
  for (const day of days) {
    const prev = out[out.length - 1];
    const only = day.cells.length !== 10;
    if (!editing && only && prev && prev.day.cells.length !== 10 && evKey(day) !== "" && evKey(prev.day) === evKey(day) && daysApart(prev.endDate || prev.day.date, day.date) === 1) {
      prev.endDate = day.date;
      continue;
    }
    out.push({ day });
  }
  return out;
}

function mondayOf(d: string) {
  const x = parse(d); x.setDate(x.getDate() - ((x.getDay() + 6) % 7));
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`;
}

export default function GymSchedulePage() {
  const [pw, setPw] = useState("");
  const [typed, setTyped] = useState("");
  const [view, setView] = useState<View | null>(null);
  const [msg, setMsg] = useState("");
  const [closed, setClosed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [month, setMonth] = useState("");
  const [mark, setMark] = useState("");
  const [admin, setAdmin] = useState("");           // admin password, kept only while edit mode is on
  const [askAdmin, setAskAdmin] = useState(false);
  const [adminTyped, setAdminTyped] = useState("");
  const [toast, setToast] = useState<{ t: string; bad?: boolean; undo?: () => void } | null>(null);
  const editing = admin !== "";
  const flash = useCallback((t: string, bad = false, undo?: () => void) => { setToast({ t, bad, undo }); setTimeout(() => setToast(null), bad ? 6000 : undo ? 9000 : 3500); }, []);
  const today = todayPT();

  const load = useCallback(async (password: string, quiet = false) => {
    try {
      const r = await fetch("/api/gym", { headers: { "x-gym-password": password }, cache: "no-store" });
      if (r.status === 403) { setClosed(true); setView(null); return false; }
      if (r.status === 401) { if (!quiet) setMsg("That password is not right. Please try again."); sessionStorage.removeItem(PW_KEY); setView(null); return false; }
      const d = await r.json();
      setView(d); setPw(password); setMsg(""); setClosed(false);
      sessionStorage.setItem(PW_KEY, password);
      return true;
    } catch { if (!quiet) setMsg("Could not reach the server. Please try again."); return false; }
  }, []);

  useEffect(() => {
    const saved = sessionStorage.getItem(PW_KEY);
    if (saved) load(saved, true); else fetch("/api/gym").then(r => { if (r.status === 403) setClosed(true); }).catch(() => {});
  }, [load]);

  // Opened from the admin screen with ?edit=1: go straight into edit mode (the admin screen passes its key to this tab only).
  useEffect(() => {
    let key = "";
    try { key = sessionStorage.getItem("hilhi-gym-admin") || ""; } catch { /* ignore */ }
    if (!key || new URLSearchParams(window.location.search).get("edit") !== "1") return;
    fetch(`/api/admin/gym?key=${encodeURIComponent(key)}`, { cache: "no-store" }).then(r => { if (r.ok) setAdmin(key); }).catch(() => {});
  }, []);

  // keep the spots fresh while the page stays open
  useEffect(() => {
    if (!view || !pw) return;
    const t = setInterval(() => load(pw, true), 30000);
    return () => clearInterval(t);
  }, [view, pw, load]);

  async function unlock(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setMsg("");
    await load(typed.trim());
    setBusy(false);
  }

  async function tAct(op: "add" | "edit" | "remove", run: Run, old?: Run | null) {
    await act("adminTournament", run.start, 0, undefined, op === "remove" ? "Removed." : "Saved.", { op, text: run.text, start: run.start, end: run.end, teams: run.teams, old: old || undefined });
  }

  const evsOf = (day: Day) => [...(day.event ? [day.event] : []), ...(day.events || [])];

  async function evAct(op: "add" | "edit" | "remove", date: string, index: number, text: string) {
    await act("adminEvent", date, 0, undefined, op === "add" ? "Added." : op === "edit" ? "Saved." : "Removed.", { op, index, text });
  }

  async function act(action: "claim" | "release" | "coachSet" | "adminSet" | "adminEvent" | "adminTournament", date: string, idx: number, team?: string, done?: string, extra?: Record<string, unknown>): Promise<boolean> {
    setMsg("");
    try {
      const r = await fetch("/api/gym", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, date, idx, team, password: pw, adminKey: action === "adminSet" || action === "adminEvent" || action === "adminTournament" ? admin : undefined, ...extra }) });
      const d = await r.json().catch(() => ({}));
      if (d.days) setView(d);
      if (!r.ok) { flash(d.error || "Something went wrong. Please try again.", true); return false; }
      if (done) flash(done);
      return true;
    } catch { flash("Could not reach the server. Please try again.", true); return false; }
  }

  const spotName = (v: string) => (v === UNAVAILABLE ? "Not available" : v === "" ? "Open" : v);
  async function changeSpot(who: "admin" | "coach", date: string, idx: number, next: string, prev: string, where: string) {
    const action = who === "admin" ? "adminSet" : "coachSet";
    if (await act(action, date, idx, next)) {
      flash(`${where}: ${spotName(prev)} \u2192 ${spotName(next)}`, false, () => { void act(action, date, idx, prev, "Change undone."); });
    }
  }

  async function unlockAdmin(e: React.FormEvent) {
    e.preventDefault();
    const key = adminTyped.trim();
    try {
      const r = await fetch(`/api/admin/gym?key=${encodeURIComponent(key)}`, { cache: "no-store" });
      if (!r.ok) { flash("That admin password is not right.", true); return; }
      setAdmin(key); setAskAdmin(false); setAdminTyped("");
    } catch { flash("Could not reach the server. Please try again.", true); }
  }

  const months = useMemo(() => [...new Set((view?.days || []).map(d => d.date.slice(0, 7)))].sort(), [view]);
  const runs = useMemo(() => tournamentRuns(view?.days || []), [view]);
  useEffect(() => {
    if (!months.length || months.includes(month)) return;
    setMonth(months.includes(today.slice(0, 7)) ? today.slice(0, 7) : months[0]);
  }, [months, month, today]);

  const weeks = useMemo(() => {
    const map = new Map<string, Day[]>();
    (view?.days || []).filter(d => d.date.startsWith(month)).forEach(d => {
      const k = mondayOf(d.date); map.set(k, [...(map.get(k) || []), d]);
    });
    return [...map.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [view, month]);

  const teamStyle = (name: string) => {
    const t = view?.teams.find(x => x.name === name);
    return t ? { backgroundColor: t.color, color: t.text } : { backgroundColor: "#666", color: "#fff" };
  };

  const shell = (children: React.ReactNode) => (
    <main className="min-h-screen bg-[#080D1A]">
      <Navbar />
      {children}
      <Footer />
    </main>
  );

  if (!view) {
    return shell(
      <section className="max-w-md mx-auto px-4 pt-36 pb-24">
        <div className="glass rounded-2xl border border-white/15 p-8">
          <h1 className="text-2xl font-black text-white mb-2">Youth Gym Schedule</h1>
          {closed ? (
            <p className="text-gray-400 text-sm">The gym schedule is not open right now. Please check back soon.</p>
          ) : (
            <form onSubmit={unlock} className="space-y-4">
              <p className="text-gray-400 text-sm">This page is for Hilhi youth coaches. Enter the password you were given.</p>
              <input type="password" value={typed} onChange={e => setTyped(e.target.value)} placeholder="Password" autoFocus aria-label="Password"
                className="w-full px-4 py-3 rounded-xl bg-white/5 border border-white/15 text-white placeholder-gray-600 focus:outline-none focus:border-blue-500" />
              {msg && <p className="text-red-400 text-sm">{msg}</p>}
              <button disabled={busy || !typed.trim()} className="w-full py-3 rounded-xl bg-gradient-to-r from-[#006aff] to-[#00aaff] text-white font-black disabled:opacity-50">
                {busy ? "Checking..." : "Open schedule"}
              </button>
            </form>
          )}
        </div>
      </section>
    );
  }

  return shell(
    <>
      <section className="pt-32 pb-6 bg-[#102c59]/60">
        <div className="max-w-7xl mx-auto px-4">
          <p className="text-blue-300 text-xs font-bold tracking-[0.25em] uppercase mb-2">Hilhi Youth Basketball &middot; 2026&ndash;2027</p>
          <h1 className="text-3xl sm:text-4xl font-black text-white">{view.title}</h1>
        </div>
      </section>

      <div className="max-w-7xl mx-auto px-4 py-6 space-y-5">
        <div className="glass rounded-2xl border border-white/10 p-5 space-y-3">
          {view.intro && <p className="text-amber-300 text-sm font-semibold">{view.intro}</p>}
          <p className="text-gray-400 text-sm">
            {view.coachEdit !== false
              ? <>Every spot has a menu. Choose <strong className="text-white">Open</strong>, <strong className="text-white">Not available</strong> or a team, and it saves right away. An <strong className="text-white">Undo</strong> button shows at the bottom after each change. Black spots are not available.</>
              : <>To take an <strong className="text-white">open</strong> (white) spot, choose your team from the menu in that spot. You can give back a spot you took with the <strong className="text-white">&times;</strong>. Black spots are not available. Spots in color were assigned and can&apos;t be changed here.</>}
          </p>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            {view.teams.map(t => (
              <span key={t.name} className="flex items-center gap-1.5 text-xs text-gray-300">
                <span className="inline-block w-3.5 h-3.5 rounded" style={{ backgroundColor: t.color }} /> {t.name}
              </span>
            ))}
            <span className="flex items-center gap-1.5 text-xs text-gray-300"><span className="inline-block w-3.5 h-3.5 rounded bg-white" /> Open</span>
            <span className="flex items-center gap-1.5 text-xs text-gray-300"><span className="inline-block w-3.5 h-3.5 rounded bg-black border border-white/30" /> Not available</span>
          </div>
          <div className="border-t border-white/10 pt-3">
            {editing ? (
              <div className="flex flex-wrap items-center gap-3">
                <span className="text-amber-300 text-sm font-bold">Admin edit mode: every spot has a menu (Not available, Open or a team). Changes save right away.</span>
                <button type="button" onClick={() => { setAdmin(""); try { sessionStorage.removeItem("hilhi-gym-admin"); } catch { /* ignore */ } }} className="px-4 py-1.5 rounded-lg bg-amber-400 text-black text-sm font-bold">Done</button>
              </div>
            ) : askAdmin ? (
              <form onSubmit={unlockAdmin} className="flex flex-wrap items-center gap-2">
                <input type="password" autoFocus value={adminTyped} onChange={e => setAdminTyped(e.target.value)} placeholder="Admin password" aria-label="Admin password"
                  className="px-3 py-2 rounded-lg bg-white/5 border border-white/15 text-white text-sm placeholder-gray-600 focus:outline-none focus:border-blue-500" />
                <button disabled={!adminTyped.trim()} className="px-4 py-2 rounded-lg bg-blue-600 text-white text-sm font-bold disabled:opacity-40">Unlock</button>
                <button type="button" onClick={() => { setAskAdmin(false); setAdminTyped(""); }} className="px-3 py-2 rounded-lg bg-white/10 text-gray-300 text-sm">Cancel</button>
              </form>
            ) : (
              <button type="button" onClick={() => setAskAdmin(true)} className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-gray-200 text-xs font-bold">Admin: edit spots and add tournaments / games</button>
            )}
          </div>
          {editing && <Tournaments runs={runs} teamNames={view.teams.map(t => t.name)} onSave={async (r, old) => { await tAct(old ? "edit" : "add", r, old); }} onRemove={r => tAct("remove", r)} />}
          <label className="text-sm text-gray-300 flex flex-wrap items-center gap-2">Highlight my team
            <select value={mark} onChange={e => setMark(e.target.value)} className="px-2 py-1.5 rounded-lg bg-gray-800 border border-white/15 text-white text-sm">
              <option value="">Show everything</option>
              {view.teams.map(t => <option key={t.name} value={t.name}>{t.name}</option>)}
            </select>
          </label>
        </div>

        <div className="flex flex-wrap gap-2">
          {months.map(m => (
            <button key={m} type="button" onClick={() => setMonth(m)}
              className={`px-5 py-2 rounded-full text-sm font-bold ${month === m ? "bg-blue-600 text-white" : "bg-white/10 text-gray-300 hover:bg-white/20"}`}>{monthLabel(m)}</button>
          ))}
        </div>

        {msg && <div className="rounded-xl bg-red-500/10 border border-red-500/20 px-4 py-3 text-sm text-red-300">{msg}</div>}

        {weeks.map(([monday, days]) => (
          <section key={monday} className="space-y-2">
            <h2 className="text-gray-400 text-xs font-bold tracking-widest uppercase">Week of {parse(monday).toLocaleDateString("en-US", { month: "long", day: "numeric" })}</h2>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {groupDays(days, editing).map(({ day, endDate }) => {
                const past = day.date < today;
                const evs = evsOf(day);
                if (day.cells.length !== 10) {
                  return (
                    <div key={day.date} className={`rounded-2xl border border-yellow-300/40 bg-yellow-300 p-4 text-center self-start ${endDate ? "sm:col-span-2" : ""}`}>
                      <div className="text-black/70 text-xs font-bold">{dayLabel(day.date)}{endDate ? ` \u2013 ${dayLabel(endDate)}` : ""}</div>
                      {evs.map((e, i) => { const tm = day.evTeams?.[e] || []; return <div key={i} className={mark && tm.length > 0 && !tm.includes(mark) ? "opacity-30" : ""}><div className="text-black font-black">{e}</div>{tm.length > 0 && <div className="text-black/70 text-xs font-bold">{tm.join(" \u00b7 ")}</div>}</div>; })}
                      {editing && (
                        <div className="mt-3 text-left rounded-lg bg-[#0b1224] p-2">
                          <EventEditor events={evs} onAdd={t => evAct("add", day.date, -1, t)} onEdit={(i, t) => evAct("edit", day.date, i, t)} onRemove={i => evAct("remove", day.date, i, "")} />
                        </div>
                      )}
                    </div>
                  );
                }
                return (
                  <div key={day.date} className={`glass rounded-2xl border border-white/10 p-3 ${past ? "opacity-60" : ""}`}>
                    <h3 className="text-white font-black text-sm mb-2">{dayLabel(day.date)}{past && <span className="ml-2 text-xs font-semibold text-gray-400">past</span>}</h3>
                    {evs.map((e, i) => { const tm = day.evTeams?.[e] || []; return <div key={i} className={`mb-2 rounded-lg bg-yellow-300 text-black text-xs font-black px-2 py-1.5 text-center ${mark && tm.length > 0 && !tm.includes(mark) ? "opacity-30" : ""}`}>{e}{tm.length > 0 && <span className="block text-[10px] font-bold text-black/70">{tm.join(" \u00b7 ")}</span>}</div>; })}
                    {editing && <EventEditor events={evs} onAdd={t => evAct("add", day.date, -1, t)} onEdit={(i, t) => evAct("edit", day.date, i, t)} onRemove={i => evAct("remove", day.date, i, "")} />}
                    <div className="grid grid-cols-[84px_1fr_1fr] gap-1 items-stretch">
                      <div />
                      {day.slots.map(s => <div key={s} className="text-[10px] text-gray-300 text-center font-semibold bg-white/10 rounded py-1 leading-tight">{s}</div>)}
                      {view.gyms.map((gym, g) => (
                        <div key={gym} className="contents">
                          <div className="text-[11px] text-gray-300 leading-tight flex items-center pr-1">{gym}</div>
                          {[0, 1].map(s => {
                            const idx = g * 2 + s;
                            const base = day.cells[idx] ?? UNAVAILABLE;
                            const claimed = base === "" ? view.claims[`${day.date}|${idx}`] || "" : "";
                            const team = base === "" ? claimed : base;
                            if (editing || (view.coachEdit !== false && !past)) {
                              const val = base === UNAVAILABLE ? UNAVAILABLE : base === "" ? claimed : base;
                              const look = val === UNAVAILABLE ? { backgroundColor: "#000", color: "#fff" } : val === "" ? { backgroundColor: "#fff", color: "#1f2937" } : teamStyle(val);
                              return (
                                <select key={idx} value={val} style={look} aria-label={`${gym} ${day.slots[s]}: change this spot`}
                                  onChange={e => changeSpot(editing ? "admin" : "coach", day.date, idx, e.target.value, val, `${gym}, ${dayLabel(day.date)}, ${day.slots[s]}`)}
                                  className={`h-9 w-full rounded text-[11px] font-bold px-1 cursor-pointer ${editing ? "border-2 border-amber-300" : "border border-white/40"}`}>
                                  <option value={UNAVAILABLE}>Not available</option>
                                  <option value="">Open</option>
                                  {view.teams.map(t => <option key={t.name} value={t.name}>{t.name}</option>)}
                                </select>
                              );
                            }
                            if (base === UNAVAILABLE) {
                              return <div key={idx} className="h-9 rounded bg-black border border-white/15" role="img" aria-label={`${gym} ${day.slots[s]}: not available`} title="Not available" />;
                            }
                            if (team) {
                              const dim = mark && mark !== team;
                              return (
                                <div key={idx} className={`h-9 rounded flex items-center justify-center gap-1 px-1 text-[11px] font-bold text-center leading-tight ${dim ? "opacity-25" : ""} ${claimed ? "ring-2 ring-white/70" : ""}`}
                                  style={teamStyle(team)} title={claimed ? "Taken by a coach" : "Assigned"}>
                                  <span>{team}</span>
                                  {claimed && !past && (
                                    <button type="button" aria-label={`Give back ${gym} ${day.slots[s]}`} title="Give back this spot"
                                      onClick={() => act("release", day.date, idx, undefined, "Spot given back")}
                                      className="ml-0.5 px-1 rounded bg-black/30 hover:bg-black/50 text-white text-xs leading-none">&times;</button>
                                  )}
                                </div>
                              );
                            }
                            if (past) {
                              return <div key={idx} className="h-9 rounded bg-white/15 text-gray-300 text-[11px] font-semibold flex items-center justify-center" title="This date has passed, so the spot can't be taken">Open (date passed)</div>;
                            }
                            return (
                              <select key={idx} value="" disabled={false} aria-label={`${gym} ${day.slots[s]}: open, choose your team`}
                                onChange={e => {
                                  const t = e.target.value; e.target.value = "";
                                  if (t) act("claim", day.date, idx, t, `Taken for ${t}: ${gym}, ${dayLabel(day.date)}, ${day.slots[s]}. Tap the × to give it back.`);
                                }}
                                className="h-9 w-full rounded bg-white text-gray-800 text-[11px] font-semibold px-1 disabled:opacity-60 cursor-pointer">
                                <option value="">Open</option>
                                {view.teams.map(t => <option key={t.name} value={t.name}>{t.name}</option>)}
                              </select>
                            );
                          })}
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        ))}
        {weeks.length === 0 && <p className="text-gray-400 py-8 text-center">No schedule has been posted for this month yet.</p>}
      </div>
      {toast && (
        <div role="status" aria-live="polite" className={`fixed bottom-5 left-1/2 -translate-x-1/2 z-50 max-w-[92vw] px-5 py-3 rounded-xl text-sm font-semibold shadow-2xl ${toast.bad ? "bg-red-600 text-white" : "bg-emerald-600 text-white"}`}><span>{toast.t}</span>{toast.undo && <button type="button" onClick={() => { const u = toast.undo; setToast(null); u?.(); }} className="ml-3 px-3 py-1 rounded-lg bg-white text-emerald-800 font-black">Undo</button>}</div>
      )}
    </>
  );
}

function EventEditor({ events, onAdd, onEdit, onRemove }: { events: string[]; onAdd: (t: string) => void; onEdit: (i: number, t: string) => void; onRemove: (i: number) => void }) {
  const [t, setT] = useState("");
  return (
    <div className="mb-2 rounded-lg border border-amber-300/50 p-2 space-y-1">
      <div className="text-amber-300 text-[10px] font-bold uppercase tracking-wide">Tournaments / games on this day</div>
      {events.map((e, i) => (
        <div key={`${i}-${e}`} className="flex gap-1">
          <input defaultValue={e} aria-label="Tournament or game" onBlur={ev => { const v = ev.target.value.trim(); if (v && v !== e) onEdit(i, v); }}
            className="min-w-0 flex-1 px-2 py-1 rounded bg-yellow-300 text-black text-xs font-bold" />
          <button type="button" aria-label="Remove this tournament or game" onClick={() => onRemove(i)} className="px-2 rounded bg-red-600 text-white text-xs font-bold">&times;</button>
        </div>
      ))}
      <form onSubmit={ev => { ev.preventDefault(); if (t.trim()) { onAdd(t.trim()); setT(""); } }} className="flex gap-1">
        <input value={t} onChange={ev => setT(ev.target.value)} placeholder="Add a tournament or game" aria-label="Add a tournament or game"
          className="min-w-0 flex-1 px-2 py-1 rounded bg-white/10 border border-white/20 text-white text-xs placeholder-gray-500" />
        <button disabled={!t.trim()} className="px-3 rounded bg-blue-600 text-white text-xs font-bold disabled:opacity-40">Add</button>
      </form>
    </div>
  );
}
