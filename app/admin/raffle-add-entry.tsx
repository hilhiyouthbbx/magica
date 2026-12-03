"use client";

import { useCallback, useEffect, useState } from "react";

const GRADES = ["", "4th Grade", "5th Grade", "6th Grade", "7th Grade", "8th Grade", "9th Grade", "10th Grade", "11th Grade", "12th Grade", "N/A"];
const box = "w-full px-3 py-2.5 rounded-xl bg-white/5 border border-white/15 text-white text-sm placeholder-gray-600 focus:outline-none focus:border-blue-500";

// Admin: someone paid $20 per ticket on PayPal or Venmo but never finished the raffle form. Enter what the
// PayPal receipt shows and the site creates their ticket numbers and emails them.
export function RaffleAddEntry({ adminKey }: { adminKey: string }) {
  const [f, setF] = useState({ buyerName: "", email: "", amount: "20", athleteFirstName: "", athleteGrade: "", transactionId: "", method: "PayPal", sendEmail: false });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ t: string; bad?: boolean } | null>(null);
  const set = (k: keyof typeof f) => (v: string) => setF(p => ({ ...p, [k]: v }));
  const [list, setList] = useState<Entry[] | null>(null);
  const url = `/api/admin/raffle-entry?key=${encodeURIComponent(adminKey)}`;
  const loadList = useCallback(async () => { try { const r = await fetch(url, { cache: "no-store" }); if (r.ok) setList((await r.json()).entries); } catch { /* ignore */ } }, [url]);
  useEffect(() => { loadList(); }, [loadList]);
  const tickets = Math.floor((Number(f.amount) || 0) / 20);

  async function submit(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setMsg(null);
    try {
      const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(f) });
      const d = await r.json();
      if (d.ok) {
        setMsg({ t: `Done. ${d.qty} ticket${d.qty > 1 ? "s" : ""}: ${d.ticketNumbers.join(", ")}.${f.sendEmail ? (d.emailed ? " Emailed to the buyer." : " The email could not be sent - send it from the list below.") : " Not emailed yet: add the athlete below, then press Send email."}` });
        setF(p => ({ ...p, buyerName: "", email: "", amount: "20", athleteFirstName: "", athleteGrade: "", transactionId: "" }));
        loadList();
      } else setMsg({ t: d.error || "Could not save.", bad: true });
    } catch { setMsg({ t: "Network error. Please try again.", bad: true }); }
    setBusy(false);
  }

  return (
    <div className="space-y-4">
    <form onSubmit={submit} className="rounded-2xl border border-white/10 p-4 space-y-3">
      <div>
        <div className="text-white font-bold text-sm">Add a payment that has no registration</div>
        <p className="text-gray-400 text-xs">Copy these from the PayPal (or Venmo) receipt. Every $20 is one raffle ticket. The buyer is emailed their ticket numbers when you tick the box below, or later from the list.</p>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <input className={box} placeholder="Buyer name (from PayPal)" value={f.buyerName} onChange={e => set("buyerName")(e.target.value)} required aria-label="Buyer name" />
        <input className={box} type="email" placeholder="Buyer email (from PayPal)" value={f.email} onChange={e => set("email")(e.target.value)} required aria-label="Buyer email" />
        <div>
          <input className={box} type="number" min="20" step="20" placeholder="Amount paid" value={f.amount} onChange={e => set("amount")(e.target.value)} required aria-label="Amount paid in dollars" />
          <p className="text-gray-500 text-[11px] mt-1">{tickets} ticket{tickets === 1 ? "" : "s"}</p>
        </div>
        <select className={`${box} bg-gray-800`} value={f.method} onChange={e => set("method")(e.target.value)} aria-label="Paid with">
          <option>PayPal</option><option>Venmo</option>
        </select>
        <input className={box} placeholder="Athlete first name (if you know it)" value={f.athleteFirstName} onChange={e => set("athleteFirstName")(e.target.value)} aria-label="Athlete first name" />
        <select className={`${box} bg-gray-800`} value={f.athleteGrade} onChange={e => set("athleteGrade")(e.target.value)} aria-label="Athlete grade">
          {GRADES.map(g => <option key={g} value={g}>{g || "Grade (if you know it)"}</option>)}
        </select>
        <input className={`${box} sm:col-span-2`} placeholder="PayPal transaction ID (stops the same payment being entered twice)" value={f.transactionId} onChange={e => set("transactionId")(e.target.value)} aria-label="Transaction ID" />
      </div>
      <label className="flex items-center gap-2 text-sm text-gray-300 cursor-pointer">
        <input type="checkbox" checked={f.sendEmail} onChange={e => setF(p => ({ ...p, sendEmail: e.target.checked }))} /> Email the buyer now (leave unchecked to add the athlete first)
      </label>
      <button disabled={busy} className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-sm font-bold">{busy ? "Saving..." : f.sendEmail ? "Create tickets and email the buyer" : "Create tickets"}</button>
      {msg && <p className={`text-sm ${msg.bad ? "text-red-400" : "text-emerald-400"}`}>{msg.t}</p>}
    </form>
    {list && list.length > 0 && (
      <div className="rounded-2xl border border-white/10 p-4 space-y-3">
        <div>
          <div className="text-white font-bold text-sm">Entries you added</div>
          <p className="text-gray-400 text-xs">Type the athlete, press Save, then Send email. The buyer gets their ticket numbers and you get a copy.</p>
        </div>
        {list.map(e => <EntryRow key={e.id} e={e} url={url} onDone={loadList} />)}
      </div>
    )}
    </div>
  );
}

interface Entry { id: string; name: string; email: string; tickets: string[]; amount: string; method: string; athlete: string; grade: string; emailed: boolean }

function EntryRow({ e, url, onDone }: { e: Entry; url: string; onDone: () => void }) {
  const [athlete, setAthlete] = useState(e.athlete);
  const [grade, setGrade] = useState(e.grade);
  const [busy, setBusy] = useState("");
  const [note, setNote] = useState<{ t: string; bad?: boolean } | null>(null);
  const dirty = athlete.trim() !== e.athlete || grade !== e.grade;
  const needGrade = athlete.trim() !== "" && grade === "";
  async function call(action: "update" | "send") {
    setBusy(action); setNote(null);
    try {
      const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, id: e.id, athleteFirstName: athlete, athleteGrade: grade }) });
      const d = await r.json();
      if (d.ok) { setNote({ t: action === "send" ? "Email sent." : "Saved." }); onDone(); } else setNote({ t: d.error || "Something went wrong.", bad: true });
    } catch { setNote({ t: "Network error. Please try again.", bad: true }); }
    setBusy("");
  }
  return (
    <div className="rounded-xl bg-white/5 p-3 space-y-2">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div className="text-white text-sm font-semibold">{e.name} <span className="text-gray-400 font-normal">&middot; {e.email}</span></div>
        <span className={`text-[11px] font-bold ${e.emailed ? "text-emerald-400" : "text-amber-300"}`}>{e.emailed ? "Emailed" : "Not emailed yet"}</span>
      </div>
      <div className="text-gray-400 text-xs">${e.amount} {e.method} &middot; {e.tickets.join(", ")}</div>
      <div className="grid grid-cols-1 sm:grid-cols-[1fr_160px_auto_auto] gap-2 items-center">
        <input className={box} placeholder="Athlete first name" value={athlete} onChange={ev => setAthlete(ev.target.value)} aria-label={`Athlete for ${e.name}`} />
        <select className={`${box} bg-gray-800`} value={grade} onChange={ev => setGrade(ev.target.value)} aria-label={`Grade for ${e.name}`}>
          {GRADES.map(g => <option key={g} value={g}>{g || "Grade"}</option>)}
        </select>
        <button type="button" disabled={!!busy || !dirty || needGrade} title={needGrade ? "Choose a grade first" : ""} onClick={() => call("update")} className="px-3 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 disabled:opacity-40 text-white text-sm font-bold">{busy === "update" ? "..." : "Save"}</button>
        <button type="button" disabled={!!busy || dirty || needGrade} onClick={() => call("send")} title={needGrade ? "Choose a grade first" : dirty ? "Press Save first" : ""} className="px-3 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-40 text-white text-sm font-bold">{busy === "send" ? "Sending..." : e.emailed ? "Send again" : "Send email"}</button>
      </div>
      {needGrade && <p className="text-amber-300 text-xs">Choose the athlete&apos;s grade before you can save or send.</p>}
      {note && <p className={`text-xs ${note.bad ? "text-red-400" : "text-emerald-400"}`}>{note.t}</p>}
    </div>
  );
}
