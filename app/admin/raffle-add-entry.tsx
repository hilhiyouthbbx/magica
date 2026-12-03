"use client";

import { useState } from "react";

const GRADES = ["", "4th Grade", "5th Grade", "6th Grade", "7th Grade", "8th Grade", "9th Grade", "10th Grade", "11th Grade", "12th Grade", "N/A"];
const box = "w-full px-3 py-2.5 rounded-xl bg-white/5 border border-white/15 text-white text-sm placeholder-gray-600 focus:outline-none focus:border-blue-500";

// Admin: someone paid $20 per ticket on PayPal or Venmo but never finished the raffle form. Enter what the
// PayPal receipt shows and the site creates their ticket numbers and emails them.
export function RaffleAddEntry({ adminKey }: { adminKey: string }) {
  const [f, setF] = useState({ buyerName: "", email: "", amount: "20", athleteFirstName: "", athleteGrade: "", transactionId: "", method: "PayPal" });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ t: string; bad?: boolean } | null>(null);
  const set = (k: keyof typeof f) => (v: string) => setF(p => ({ ...p, [k]: v }));
  const tickets = Math.floor((Number(f.amount) || 0) / 20);

  async function submit(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setMsg(null);
    try {
      const r = await fetch(`/api/admin/raffle-entry?key=${encodeURIComponent(adminKey)}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(f) });
      const d = await r.json();
      if (d.ok) {
        setMsg({ t: `Done. ${d.qty} ticket${d.qty > 1 ? "s" : ""}: ${d.ticketNumbers.join(", ")}.${d.emailed ? " Emailed to the buyer." : " The email could not be sent - tell the buyer their numbers."}` });
        setF(p => ({ ...p, buyerName: "", email: "", amount: "20", athleteFirstName: "", athleteGrade: "", transactionId: "" }));
      } else setMsg({ t: d.error || "Could not save.", bad: true });
    } catch { setMsg({ t: "Network error. Please try again.", bad: true }); }
    setBusy(false);
  }

  return (
    <form onSubmit={submit} className="rounded-2xl border border-white/10 p-4 space-y-3">
      <div>
        <div className="text-white font-bold text-sm">Add a payment that has no registration</div>
        <p className="text-gray-400 text-xs">Copy these from the PayPal (or Venmo) receipt. Every $20 is one raffle ticket. The buyer gets their ticket numbers by email.</p>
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
      <button disabled={busy} className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-sm font-bold">{busy ? "Saving..." : "Create tickets and email the buyer"}</button>
      {msg && <p className={`text-sm ${msg.bad ? "text-red-400" : "text-emerald-400"}`}>{msg.t}</p>}
    </form>
  );
}
