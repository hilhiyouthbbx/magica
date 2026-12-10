import { NextRequest, NextResponse } from "next/server";
import { getContacts, saveContact, updateContact, type Contact } from "@/lib/contacts";
import { reserveTicketNumbers } from "@/lib/raffle";
import { ticketEmailHtml, sendEmail, ADMIN_COPY_EMAIL } from "@/lib/raffle-email";

export const dynamic = "force-dynamic";

const TICKET_PRICE = 20;
const isAdmin = (r: NextRequest) => r.nextUrl.searchParams.get("key") === (process.env.ADMIN_PASSWORD ?? "hilhi-admin");
const clean = (v: unknown, n = 120) => String(v ?? "").replace(/[<>]/g, "").replace(/\s+/g, " ").trim().slice(0, n);

const ticketsOf = (c: Contact) => ((c.notes || "").match(/ON\d{4}-\d{5}/g) || []);
const emailedOf = (c: Contact) => /Ticket email sent/.test(c.notes || "") || !/Added by admin|Added automatically/.test(c.notes || "");
const methodOf = (c: Contact) => (/Venmo/.test(c.paymentStatus || "") ? "Venmo" : "PayPal");
const athleteOf = (c: Contact) => (c.camperName || "").replace(/\s*\([^)]*\)\s*$/, "").trim();

/** Sends the ticket email to the buyer and a copy to the club, and marks the entry as emailed. */
async function sendTicketEmails(c: Contact): Promise<boolean> {
  const tickets = ticketsOf(c);
  const total = Number(c.amountPaid) || tickets.length * TICKET_PRICE;
  const athlete = athleteOf(c), grade = c.grade || "";
  const paid = /^Paid/.test(c.paymentStatus || "");
  const m = methodOf(c);
  const askAthlete = " If you are receiving this email and do not see the athlete you are supporting listed, please reply to this email with the athlete's full name and current grade level so we can update our records. Thank you for your patience, and I apologize for any inconvenience.";
  const buyerNote = (paid
    ? `Thank you! Your $${total.toFixed(2)} ${m} payment was received.`
    : `Your tickets are saved and count once your $${total.toFixed(2)} ${m} payment arrives.`) + (athlete ? "" : askAthlete);
  const adminNote = `Ticket email sent by hand to ${c.email}.`;
  try {
    await Promise.all([
      sendEmail(c.email, `Your Hilhi Raffle Ticket${tickets.length > 1 ? "s" : ""} - ${tickets[0]}`, ticketEmailHtml({ buyerName: c.name, athleteFirstName: athlete, athleteGrade: grade, ticketNumbers: tickets, total, isAdminCopy: false, payNote: buyerNote })),
      sendEmail(ADMIN_COPY_EMAIL, `Raffle entry emailed - ${c.name} ($${total.toFixed(2)})`, ticketEmailHtml({ buyerName: c.name, athleteFirstName: athlete, athleteGrade: grade, ticketNumbers: tickets, total, isAdminCopy: true, payNote: adminNote })),
    ]);
  } catch { return false; }
  await updateContact(c.id, { notes: `${c.notes || ""} | Ticket email sent ${new Date().toISOString().slice(0, 16).replace("T", " ")}` });
  return true;
}

// GET: raffle entries that were added by hand (newest first), so the admin can fill in the athlete and send the email.
export async function GET(req: NextRequest) {
  if (!isAdmin(req)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const all = (await getContacts()).filter(c => c.source === "raffle" && /Added by admin|Added automatically/.test(c.notes || ""));
  const entries = all.reverse().slice(0, 60).map(c => ({
    id: c.id, name: c.name, email: c.email, tickets: ticketsOf(c), amount: c.amountPaid || "", method: methodOf(c),
    athlete: athleteOf(c), grade: c.grade || "", emailed: emailedOf(c),
  }));
  return NextResponse.json({ entries }, { headers: { "Cache-Control": "no-store" } });
}

// POST: create tickets for a payment with no registration (default), or update / email an existing entry.
export async function POST(req: NextRequest) {
  if (!isAdmin(req)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const b = await req.json().catch(() => ({}));

  if (b.action === "update" || b.action === "send") {
    const c = (await getContacts()).find(x => x.id === String(b.id || "") && x.source === "raffle");
    if (!c) return NextResponse.json({ error: "Entry not found." }, { status: 404 });
    let cur = c;
    if (b.action === "update") {
      const athlete = clean(b.athleteFirstName, 60), grade = clean(b.athleteGrade, 20);
      if (athlete && !grade) return NextResponse.json({ error: "Choose the athlete's grade." }, { status: 400 });
      const label = athlete ? `${athlete}${grade ? ` (${grade})` : ""}` : "";
      const supporting = label || "athlete not given yet";
      const notes = /Supporting: [^|]*/.test(c.notes || "") ? (c.notes || "").replace(/Supporting: [^|]*/, `Supporting: ${supporting} `) : `${c.notes || ""} | Supporting: ${supporting}`;
      await updateContact(c.id, { camperName: label, grade, notes });
      cur = { ...c, camperName: label, grade, notes };
    }
    if (b.action === "send") {
      if (!cur.email.includes("@")) return NextResponse.json({ error: "This entry has no valid email." }, { status: 400 });
      if (athleteOf(cur) && !(cur.grade || "").trim()) return NextResponse.json({ error: "Choose the athlete's grade before sending." }, { status: 400 });
      const ok = await sendTicketEmails(cur);
      if (!ok) return NextResponse.json({ error: "The email could not be sent. Please try again." }, { status: 502 });
    }
    return NextResponse.json({ ok: true });
  }

  const buyerName = clean(b.buyerName), email = clean(b.email).toLowerCase(), phone = clean(b.phone, 40);
  const athlete = clean(b.athleteFirstName, 60), grade = clean(b.athleteGrade, 20);
  const txn = clean(b.transactionId, 40).toUpperCase();
  const method = b.method === "Venmo" ? "Venmo" : "PayPal";
  const amount = Number(b.amount);
  if (!buyerName || !email.includes("@")) return NextResponse.json({ error: "Name and a valid email are required." }, { status: 400 });
  if (!Number.isFinite(amount) || amount < TICKET_PRICE) return NextResponse.json({ error: "Amount must be at least $20." }, { status: 400 });
  const qty = Math.min(50, Math.floor(amount / TICKET_PRICE));
  const total = qty * TICKET_PRICE;

  // The same PayPal transaction cannot be turned into tickets twice.
  if (txn) {
    const dup = (await getContacts()).find(c => (c.notes || "").toUpperCase().includes(`TXN ${txn}`));
    if (dup) return NextResponse.json({ error: `That transaction was already entered for ${dup.name}.` }, { status: 409 });
  }

  const ticketNumbers = await reserveTicketNumbers(qty);
  const supporting = athlete ? `${athlete}${grade ? ` (${grade})` : ""}` : "athlete not given yet";
  await saveContact({
    name: buyerName, email, phone, source: "raffle",
    camperName: athlete ? `${athlete}${grade ? ` (${grade})` : ""}` : "", grade,
    amountPaid: total.toFixed(2), paymentStatus: `Paid - ${method}`,
    notes: `Raffle tickets: ${ticketNumbers.join(", ")} | Qty: ${qty} | Supporting: ${supporting} | Payment: Paid - ${method}${txn ? ` (TXN ${txn})` : ""} | Added by admin from a ${method} payment`,
  } as never);

  // The email is optional here: leave it off to add the athlete first, then send it from the list below.
  let emailed = false;
  if (b.sendEmail === true) {
    const saved = (await getContacts()).filter(c => c.source === "raffle" && c.email === email).pop();
    if (saved) emailed = await sendTicketEmails(saved);
  }
  return NextResponse.json({ ok: true, ticketNumbers, qty, total, emailed, wantedEmail: b.sendEmail === true });
}
