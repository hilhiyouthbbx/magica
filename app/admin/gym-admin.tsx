"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Tournaments } from "@/components/gym-tournaments";
import { tournamentRuns } from "@/lib/gym-runs";

interface Team { name: string; color: string; text: string }
interface Day { date: string; slots: string[]; cells: string[]; event?: string; events?: string[]; evTeams?: Record<string, string[]> }
interface Data { enabled: boolean; coachEdit?: boolean; notify?: boolean; coaches?: { name: string; email: string }[]; password: string; title: string; intro: string; teams: Team[]; gyms: string[]; days: Day[]; claims: Record<string, string> }

const UNAVAILABLE = "#";
const input = "w-full px-3 py-2 rounded-xl bg-white/5 border border-white/15 text-white text-sm focus:outline-none focus:border-blue-500 placeholder:text-gray-600";
const parse = (d: string) => new Date(d + "T12:00:00");
const label = (d: string) => parse(d).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", year: "numeric" });

export function GymAdmin({ adminKey }: { adminKey: string }) {
  const [d, setD] = useState<Data | null>(null);
  const [pw, setPw] = useState("");
  const [enabled, setEnabled] = useState(true);
  const [coachEdit, setCoachEdit] = useState(true);
  const [notify, setNotify] = useState(true);
  const [coaches, setCoaches] = useState<{ name: string; email: string }[]>([]);
  const [testMsg, setTestMsg] = useState<{ t: string; bad?: boolean } | null>(null);
  const [title, setTitle] = useState("");
  const [intro, setIntro] = useState("");
  const [show, setShow] = useState(false);
  const [note, setNote] = useState<{ t: string; bad?: boolean } | null>(null);
  const [date, setDate] = useState("");
  const [draft, setDraft] = useState<string[]>([]);
  const [newDate, setNewDate] = useState("");
  const [newEvent, setNewEvent] = useState("");
  const [evText, setEvText] = useState("");
  const eventsOf = (x: Day) => [...(x.event ? [x.event] : []), ...(x.events || [])];
  const url = `/api/admin/gym?key=${encodeURIComponent(adminKey)}`;

  const apply = (x: Data, keepForm = false) => {
    setD(x);
    if (!keepForm) { setPw(x.password); setEnabled(x.enabled); setCoachEdit(x.coachEdit !== false); setNotify(x.notify !== false); setTitle(x.title); setIntro(x.intro); }
  };
  const load = useCallback(async () => {
    const r = await fetch(url, { cache: "no-store" });
    if (r.ok) apply(await r.json());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url]);
  useEffect(() => { load(); }, [load]);
  const coachesKey = JSON.stringify(d?.coaches || []);
  useEffect(() => { setCoaches(JSON.parse(coachesKey)); }, [coachesKey]);

  const scheduleDays = useMemo(() => (d?.days || []).filter(x => x.cells.length === 10), [d]);
  useEffect(() => {
    if (!scheduleDays.length) return;
    if (!date || !scheduleDays.some(x => x.date === date)) {
      const today = new Date().toLocaleDateString("en-CA", { timeZone: "America/Los_Angeles" });
      setDate((scheduleDays.find(x => x.date >= today) || scheduleDays[0]).date);
    }
  }, [scheduleDays, date]);
  const day = scheduleDays.find(x => x.date === date);
  useEffect(() => { if (day) setDraft([...day.cells]); }, [day?.date, d]); // eslint-disable-line react-hooks/exhaustive-deps

  async function post(body: Record<string, unknown>, ok?: string) {
    setNote(null);
    const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { setNote({ t: j.error || "Could not save. Please try again.", bad: true }); return false; }
    apply(j, body.action !== "settings");
    if (ok) setNote({ t: ok });
    return true;
  }

  function makePassword() {
    const words = ["spartan", "hoops", "court", "huddle", "tipoff", "dunk", "bucket", "blue"];
    setPw(`${words[Math.floor(Math.random() * words.length)]}${words[Math.floor(Math.random() * words.length)]}${Math.floor(10 + Math.random() * 89)}`);
    setShow(true);
  }

  if (!d) return <div className="text-gray-500 text-sm">Loading...</div>;
  const dirty = pw !== d.password || enabled !== d.enabled || coachEdit !== (d.coachEdit !== false) || notify !== (d.notify !== false) || title !== d.title || intro !== d.intro;
  const dayDirty = !!day && draft.length === day.cells.length && draft.some((c, i) => c !== day.cells[i]);
  const claims = Object.entries(d.claims).map(([k, team]) => { const [date, i] = k.split("|"); return { k, date, idx: Number(i), team }; }).sort((a, b) => a.date.localeCompare(b.date) || a.idx - b.idx);
  const months = [...new Set(scheduleDays.map(x => x.date.slice(0, 7)))];

  return (
    <div className="space-y-5">
      <div className="rounded-xl bg-white/5 border border-white/10 p-4 space-y-3">
        <label className="flex items-center gap-2 text-sm text-gray-200 cursor-pointer w-fit">
          <input type="checkbox" checked={enabled} onChange={e => setEnabled(e.target.checked)} /> Page is open to coaches
        </label>
        <label className="flex items-start gap-2 text-sm text-gray-200 cursor-pointer w-fit">
          <input type="checkbox" className="mt-1" checked={coachEdit} onChange={e => setCoachEdit(e.target.checked)} /> <span>Every spot has a menu for coaches (they can change team-assigned and Not available spots too, with an Undo button).<br /><span className="text-gray-500 text-xs">Turn this off so coaches can only take open spots and give back their own.</span></span>
        </label>
        <div>
          <label className="block text-gray-400 text-xs font-semibold mb-1">Password for coaches</label>
          <div className="flex flex-wrap gap-2">
            <input className={`${input} flex-1 min-w-[200px]`} type={show ? "text" : "password"} value={pw} onChange={e => setPw(e.target.value)} placeholder="Type a password" autoComplete="off" />
            <button type="button" onClick={() => setShow(s => !s)} className="px-3 py-2 rounded-xl bg-white/10 text-gray-200 text-xs font-semibold">{show ? "Hide" : "Show"}</button>
            <button type="button" onClick={makePassword} className="px-3 py-2 rounded-xl bg-white/10 text-gray-200 text-xs font-semibold">Make one for me</button>
          </div>
          <p className="text-gray-500 text-xs mt-1">Capital letters don&apos;t matter. With no password, the page stays closed. This password only opens the gym schedule.</p>
        </div>
        <label className="flex items-start gap-2 text-sm text-gray-200 cursor-pointer w-fit">
          <input type="checkbox" className="mt-1" checked={notify} onChange={e => setNotify(e.target.checked)} /> <span>Email the coaches whenever the schedule changes<br /><span className="text-gray-500 text-xs">Any change (a coach&apos;s menu, your edits, tournaments) sends one email listing what changed. The coaches are listed below.</span></span>
        </label>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div><label className="block text-gray-400 text-xs font-semibold mb-1">Page title</label><input className={input} value={title} onChange={e => setTitle(e.target.value)} /></div>
          <div><label className="block text-gray-400 text-xs font-semibold mb-1">Notice shown above the schedule</label><input className={input} value={intro} onChange={e => setIntro(e.target.value)} /></div>
        </div>
        <div className="flex items-center gap-3">
          <button type="button" disabled={!dirty} onClick={() => post({ action: "settings", enabled, coachEdit, notify, password: pw, title, intro }, "Saved.")}
            className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-40 text-white text-sm font-bold">Save settings</button>
          {note && <span className={`text-sm ${note.bad ? "text-red-400" : "text-emerald-400"}`}>{note.t}</span>}
          <button type="button" disabled={!d.password}
            onClick={() => {
              // The new tab gets a copy of this tab's session storage, so it opens already signed in with edit mode on.
              try { sessionStorage.setItem("hilhi-gym-pw", d.password); sessionStorage.setItem("hilhi-gym-admin", adminKey); } catch { /* ignore */ }
              window.open("/gym-schedule?edit=1", "_blank");
              try { sessionStorage.removeItem("hilhi-gym-admin"); } catch { /* ignore */ }
            }}
            className="ml-auto px-3 py-1.5 rounded-lg bg-amber-400 disabled:opacity-40 text-black text-xs font-bold">Open the schedule to edit any spot</button>
          <a href="/gym-schedule" target="_blank" rel="noreferrer" className="text-blue-300 text-xs underline">Open the page</a>
        </div>
      </div>

      <div className="rounded-xl bg-white/5 border border-white/10 p-4 space-y-2">
        <h4 className="text-white font-bold text-sm">Coaches who get the change emails ({coaches.filter(c => c.email.trim()).length})</h4>
        <p className="text-gray-500 text-xs">The emails go out with everyone on Bcc, so coaches don&apos;t see each other&apos;s addresses. A copy also goes to info@hilhiyouthbbx.com.</p>
        {coaches.map((c, i) => (
          <div key={i} className="flex flex-wrap gap-2">
            <input className={`${input} sm:w-56`} value={c.name} placeholder="Name" aria-label="Coach name" onChange={e => setCoaches(p => p.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} />
            <input className={`${input} flex-1 min-w-[220px]`} value={c.email} placeholder="Email" aria-label="Coach email" onChange={e => setCoaches(p => p.map((x, j) => (j === i ? { ...x, email: e.target.value } : x)))} />
            <button type="button" onClick={() => setCoaches(p => p.filter((_, j) => j !== i))} className="px-3 rounded-xl bg-red-500/20 text-red-300 text-xs font-bold">Remove</button>
          </div>
        ))}
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => setCoaches(p => [...p, { name: "", email: "" }])} className="px-3 py-2 rounded-xl bg-white/10 text-gray-200 text-xs font-semibold">+ Add a coach</button>
          <button type="button" disabled={JSON.stringify(coaches) === coachesKey} onClick={() => post({ action: "coaches", coaches }, "Coaches saved.")} className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-40 text-white text-sm font-bold">Save coaches</button>
          <button type="button" onClick={async () => {
            setTestMsg(null);
            const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "notifyTest" }) });
            const j = await r.json().catch(() => ({}));
            setTestMsg(!r.ok ? { t: "Could not send the test.", bad: true } : !j.test?.configured ? { t: "Email is not set up on the site yet.", bad: true } : j.test.sent ? { t: "Test sent to info@hilhiyouthbbx.com (only to that inbox). Check it, including spam." } : { t: "The test email failed to send.", bad: true });
          }} className="px-3 py-2 rounded-xl bg-white/10 text-gray-200 text-xs font-semibold">Send me a test email</button>
          {testMsg && <span className={`text-xs ${testMsg.bad ? "text-red-400" : "text-emerald-400"}`}>{testMsg.t}</span>}
        </div>
      </div>

      <Tournaments runs={tournamentRuns(d.days)} teamNames={d.teams.map(t => t.name)}
        onSave={(r, old) => post({ action: "tournament", op: old ? "edit" : "add", text: r.text, start: r.start, end: r.end, teams: r.teams, old: old || undefined }, "Saved.")}
        onRemove={r => post({ action: "tournament", op: "remove", text: r.text, start: r.start, end: r.end, teams: r.teams }, "Removed.")} />

      <div className="rounded-xl bg-white/5 border border-white/10 p-4 space-y-3">
        <h4 className="text-white font-bold text-sm">Change a day</h4>
        <p className="text-gray-500 text-xs">Pick a date, then set each gym and time to <strong>Not available</strong> (black), <strong>Open</strong> (coaches can take it) or a team. Click <strong>Save day</strong>.</p>
        <select value={date} onChange={e => setDate(e.target.value)} className={`${input} sm:w-72`} aria-label="Choose a date">
          {months.map(m => (
            <optgroup key={m} label={parse(m + "-01").toLocaleDateString("en-US", { month: "long", year: "numeric" })}>
              {scheduleDays.filter(x => x.date.startsWith(m)).map(x => <option key={x.date} value={x.date}>{label(x.date)}</option>)}
            </optgroup>
          ))}
        </select>
        {day && (
          <>
            <div className="grid grid-cols-[130px_1fr_1fr] gap-2 items-center">
              <div />
              {day.slots.map(s => <div key={s} className="text-gray-400 text-xs font-semibold text-center">{s}</div>)}
              {d.gyms.map((g, gi) => (
                <div key={g} className="contents">
                  <div className="text-gray-300 text-xs">{g}</div>
                  {[0, 1].map(s => {
                    const i = gi * 2 + s; const claim = draft[i] === "" ? d.claims[`${day.date}|${i}`] : "";
                    return (
                      <div key={i}>
                        <select value={draft[i] ?? UNAVAILABLE} onChange={e => setDraft(p => p.map((c, j) => (j === i ? e.target.value : c)))} aria-label={`${g} ${day.slots[s]}`}
                          className={`${input} !py-1.5 ${draft[i] === UNAVAILABLE ? "!bg-black" : ""}`}>
                          <option value={UNAVAILABLE}>Not available</option>
                          <option value="">Open</option>
                          {d.teams.map(t => <option key={t.name} value={t.name}>{t.name}</option>)}
                        </select>
                        {claim && <div className="text-amber-300 text-[10px] mt-0.5">Coach took it: {claim}</div>}
                      </div>
                    );
                  })}
                </div>
              ))}
            </div>
            <div className="rounded-lg border border-amber-300/40 p-3 space-y-2">
              <div className="text-amber-300 text-xs font-bold">Tournaments / games on this day (yellow banners)</div>
              {eventsOf(day).length === 0 && <p className="text-gray-500 text-xs">None yet.</p>}
              {eventsOf(day).map((e, i) => (
                <div key={`${i}-${e}`} className="flex gap-2">
                  <input defaultValue={e} aria-label="Tournament or game" onBlur={ev => { const v = ev.target.value.trim(); if (v && v !== e) post({ action: "event", op: "edit", date: day.date, index: i, text: v }, "Saved."); }} className={input} />
                  <button type="button" onClick={() => post({ action: "event", op: "remove", date: day.date, index: i }, "Removed.")} className="px-3 rounded-xl bg-red-500/20 text-red-300 text-xs font-bold">Remove</button>
                </div>
              ))}
              <div className="flex gap-2">
                <input value={evText} onChange={e => setEvText(e.target.value)} placeholder="Add a tournament or game" aria-label="Add a tournament or game" className={input} />
                <button type="button" disabled={!evText.trim()} onClick={async () => { if (await post({ action: "event", op: "add", date: day.date, text: evText }, "Added.")) setEvText(""); }} className="px-4 rounded-xl bg-blue-600 disabled:opacity-40 text-white text-sm font-bold">Add</button>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" disabled={!dayDirty} onClick={() => post({ action: "setDay", date: day.date, cells: draft }, "Day saved.")} className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-40 text-white text-sm font-bold">Save day</button>
              <button type="button" onClick={() => setDraft(draft.map(() => ""))} className="px-3 py-2 rounded-xl bg-white/10 text-gray-200 text-xs font-semibold">Set all open</button>
              <button type="button" onClick={() => setDraft(draft.map(() => UNAVAILABLE))} className="px-3 py-2 rounded-xl bg-white/10 text-gray-200 text-xs font-semibold">Set all not available</button>
              <button type="button" onClick={() => setDraft([...day.cells])} disabled={!dayDirty} className="px-3 py-2 rounded-xl bg-white/10 text-gray-200 text-xs font-semibold disabled:opacity-40">Undo changes</button>
              <button type="button" onClick={() => { if (confirm(`Remove ${label(day.date)} from the schedule? Any spots coaches took that day are removed too.`)) post({ action: "removeDay", date: day.date }, "Day removed."); }}
                className="ml-auto px-3 py-2 rounded-xl bg-red-500/20 text-red-300 text-xs font-bold">Remove this day</button>
            </div>
          </>
        )}
      </div>

      <div className="rounded-xl bg-white/5 border border-white/10 p-4 space-y-2">
        <h4 className="text-white font-bold text-sm">Add a gym day or a one-day game note</h4>
        <p className="text-gray-500 text-xs">Leave the event name empty to add a gym day (every spot starts Not available). Type an event, for example &quot;Spring Classic @ Hilhi&quot; or &quot;Game vs. Aloha 6:00&quot;, to add a yellow banner on that date, even a date that already has gym spots.</p>
        <div className="flex flex-wrap gap-2">
          <input type="date" className={`${input} sm:w-48`} value={newDate} onChange={e => setNewDate(e.target.value)} aria-label="New date" />
          <input className={`${input} sm:w-72`} value={newEvent} onChange={e => setNewEvent(e.target.value)} placeholder="Tournament or game (leave empty for a gym day)" />
          <button type="button" disabled={!newDate} onClick={async () => { if (await post({ action: "addDay", date: newDate, event: newEvent }, newEvent.trim() ? "Event added." : "Day added.")) { if (!newEvent.trim()) setDate(newDate); setNewDate(""); setNewEvent(""); } }}
            className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-40 text-white text-sm font-bold">Add</button>
        </div>
      </div>

      <div className="rounded-xl bg-white/5 border border-white/10 p-4 space-y-2">
        <div className="flex items-center gap-3">
          <h4 className="text-white font-bold text-sm">Spots coaches took ({claims.length})</h4>
          <button type="button" onClick={load} className="px-3 py-1 rounded-lg bg-white/10 text-gray-300 text-xs font-semibold">Refresh</button>
          <button type="button" disabled={claims.length === 0} onClick={() => { if (confirm(`Give back all ${claims.length} spots coaches took?`)) post({ action: "clearClaims" }, "Cleared."); }}
            className="px-3 py-1 rounded-lg bg-red-500/20 text-red-300 text-xs font-bold disabled:opacity-30">Clear all</button>
        </div>
        {claims.length === 0 && <p className="text-gray-500 text-sm">No open spots have been taken yet.</p>}
        <ul className="space-y-1">
          {claims.map(c => {
            const dd = d.days.find(x => x.date === c.date);
            return (
              <li key={c.k} className="flex flex-wrap items-center gap-2 text-xs text-gray-300">
                <span className="text-white font-semibold">{label(c.date)}</span>
                <span>{d.gyms[Math.floor(c.idx / 2)]}</span>
                <span>{dd?.slots[c.idx % 2]}</span>
                <strong className="text-amber-300">{c.team}</strong>
                <button type="button" onClick={() => post({ action: "releaseClaim", date: c.date, idx: c.idx }, "Spot given back.")} className="ml-auto px-2 py-0.5 rounded bg-white/10 hover:bg-white/20 text-gray-200">Give back</button>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
