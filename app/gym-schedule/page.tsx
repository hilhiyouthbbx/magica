"use client";

export const dynamic = "force-dynamic";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Navbar } from "@/components/navbar";
import { Footer } from "@/components/footer";

interface Team { name: string; color: string; text: string }
interface Day { date: string; slots: string[]; cells: string[]; event?: string }
interface View { title: string; intro: string; teams: Team[]; gyms: string[]; days: Day[]; claims: Record<string, string> }

const PW_KEY = "hilhi-gym-pw";
const UNAVAILABLE = "#";

const todayPT = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Los_Angeles" });
const parse = (d: string) => new Date(d + "T12:00:00");
const dayLabel = (d: string) => parse(d).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
const monthLabel = (m: string) => parse(m + "-01").toLocaleDateString("en-US", { month: "long", year: "numeric" });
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

  async function act(action: "claim" | "release", date: string, idx: number, team?: string) {
    setMsg("");
    const r = await fetch("/api/gym", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, date, idx, team, password: pw }) });
    const d = await r.json().catch(() => ({}));
    if (d.days) setView(d);
    if (!r.ok) setMsg(d.error || "Something went wrong. Please try again.");
  }

  const months = useMemo(() => [...new Set((view?.days || []).map(d => d.date.slice(0, 7)))].sort(), [view]);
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
            To take an <strong className="text-white">open</strong> (white) spot, choose your team from the menu in that spot and confirm.
            You can give back a spot you took with the <strong className="text-white">&times;</strong>. Black spots are not available.
            Spots in color were assigned and can&apos;t be changed here.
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
              {days.map(day => {
                const past = day.date < today;
                if (day.event) {
                  return (
                    <div key={day.date} className="rounded-2xl border border-yellow-300/40 bg-yellow-300 p-4 text-center self-start">
                      <div className="text-black/70 text-xs font-bold">{dayLabel(day.date)}</div>
                      <div className="text-black font-black">{day.event}</div>
                    </div>
                  );
                }
                return (
                  <div key={day.date} className={`glass rounded-2xl border border-white/10 p-3 ${past ? "opacity-60" : ""}`}>
                    <h3 className="text-white font-black text-sm mb-2">{dayLabel(day.date)}{past && <span className="ml-2 text-xs font-semibold text-gray-400">past</span>}</h3>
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
                                      onClick={() => { if (confirm(`Give back ${gym}, ${dayLabel(day.date)}, ${day.slots[s]} (${team})?`)) act("release", day.date, idx); }}
                                      className="ml-0.5 px-1 rounded bg-black/30 hover:bg-black/50 text-white text-xs leading-none">&times;</button>
                                  )}
                                </div>
                              );
                            }
                            return (
                              <select key={idx} value="" disabled={past} aria-label={`${gym} ${day.slots[s]}: open, choose your team`}
                                onChange={e => {
                                  const t = e.target.value; e.target.value = "";
                                  if (t && confirm(`Take ${gym} on ${dayLabel(day.date)}, ${day.slots[s]}, for ${t}?`)) act("claim", day.date, idx, t);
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
    </>
  );
}
