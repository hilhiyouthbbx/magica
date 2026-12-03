import { NextRequest, NextResponse } from "next/server";
import { getContacts, saveContact } from "@/lib/contacts";
import { reserveTicketNumbers } from "@/lib/raffle";
import { ticketEmailHtml, sendEmail, ADMIN_COPY_EMAIL } from "@/lib/raffle-email";

export const dynamic = "force-dynamic";

const TICKET_PRICE = 20;
const isAdmin = (r: NextRequest) => r.nextUrl.searchParams.get("key") === (process.env.ADMIN_PASSWORD ?? "hilhi-admin");
const clean = (v: unknown, n = 120) => String(v ?? "").replace(/[<>]/g, "").replace(/\s+/g, " ").trim().slice(0, n);

// Admin: turn a PayPal / Venmo payment that arrived without a raffle registration into real tickets.
// Tickets = amount paid / $20. Sends the ticket numbers to the buyer and a copy to the club inbox.
export async function POST(req: NextRequest) {
  if (!isAdmin(req)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const b = await req.json().catch(() => ({}));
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

  const buyerNote = `Thank you! Your $${total.toFixed(2)} ${method} payment was received.${athlete ? "" : " Please reply to this email and tell us which athlete you are supporting."}`;
  const adminNote = `Added by hand from a ${method} payment. ${athlete ? "" : "Athlete not known yet - ask the buyer."}`;
  let emailed = true;
  try {
    await Promise.all([
      sendEmail(email, `Your Hilhi Raffle Ticket${qty > 1 ? "s" : ""} - ${ticketNumbers[0]}`, ticketEmailHtml({ buyerName, athleteFirstName: athlete, athleteGrade: grade, ticketNumbers, total, isAdminCopy: false, payNote: buyerNote })),
      sendEmail(ADMIN_COPY_EMAIL, `Raffle entry added - ${buyerName} ($${total.toFixed(2)})`, ticketEmailHtml({ buyerName, athleteFirstName: athlete, athleteGrade: grade, ticketNumbers, total, isAdminCopy: true, payNote: adminNote })),
    ]);
  } catch { emailed = false; }
  return NextResponse.json({ ok: true, ticketNumbers, qty, total, emailed });
}
