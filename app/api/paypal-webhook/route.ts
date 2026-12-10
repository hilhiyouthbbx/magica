import { NextRequest, NextResponse } from "next/server";
import { getContacts, saveContact, updateContact } from "@/lib/contacts";
import { reserveTicketNumbers } from "@/lib/raffle";
import { ticketEmailHtml, sendEmail, ADMIN_COPY_EMAIL } from "@/lib/raffle-email";

export const dynamic = "force-dynamic";

// PayPal tells the site about every completed payment. A $20 "RAFFLE TICKETS" payment becomes raffle
// tickets and an email to the buyer, even if the buyer never filled in the raffle form.
// Needs three settings in Vercel: PAYPAL_CLIENT_ID, PAYPAL_CLIENT_SECRET, PAYPAL_WEBHOOK_ID.

const TICKET_PRICE = 20;
const API = (process.env.PAYPAL_API_BASE || "https://api-m.paypal.com").replace(/\/$/, "");
const clean = (v: unknown, n = 120) => String(v ?? "").replace(/[<>]/g, "").replace(/\s+/g, " ").trim().slice(0, n);

async function accessToken(): Promise<string> {
  const id = process.env.PAYPAL_CLIENT_ID!, secret = process.env.PAYPAL_CLIENT_SECRET!;
  const r = await fetch(`${API}/v1/oauth2/token`, {
    method: "POST",
    headers: { Authorization: `Basic ${Buffer.from(`${id}:${secret}`).toString("base64")}`, "Content-Type": "application/x-www-form-urlencoded" },
    body: "grant_type=client_credentials",
  });
  if (!r.ok) throw new Error(`token ${r.status}`);
  return (await r.json()).access_token as string;
}

/** Asks PayPal to confirm the message really came from PayPal. */
async function verified(req: NextRequest, event: unknown, token: string): Promise<boolean> {
  const h = (n: string) => req.headers.get(n) || "";
  const r = await fetch(`${API}/v1/notifications/verify-webhook-signature`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      auth_algo: h("paypal-auth-algo"), cert_url: h("paypal-cert-url"), transmission_id: h("paypal-transmission-id"),
      transmission_sig: h("paypal-transmission-sig"), transmission_time: h("paypal-transmission-time"),
      webhook_id: process.env.PAYPAL_WEBHOOK_ID, webhook_event: event,
    }),
  });
  if (!r.ok) return false;
  return (await r.json()).verification_status === "SUCCESS";
}

const askAthlete = " If you are receiving this email and do not see the athlete you are supporting listed, please reply to this email with the athlete's full name and current grade level so we can update our records. Thank you for your patience, and I apologize for any inconvenience.";

export async function POST(req: NextRequest) {
  if (!process.env.PAYPAL_CLIENT_ID || !process.env.PAYPAL_CLIENT_SECRET || !process.env.PAYPAL_WEBHOOK_ID) {
    return NextResponse.json({ error: "PayPal webhook is not set up yet." }, { status: 503 });
  }
  const event = await req.json().catch(() => null);
  if (!event || typeof event !== "object") return NextResponse.json({ error: "Bad request" }, { status: 400 });

  let token: string;
  try { token = await accessToken(); } catch { return NextResponse.json({ error: "PayPal sign-in failed" }, { status: 500 }); }
  let ok = false;
  try { ok = await verified(req, event, token); } catch { return NextResponse.json({ error: "Could not verify" }, { status: 500 }); }
  if (!ok) return NextResponse.json({ error: "Signature not valid" }, { status: 400 });

  const ev = event as { event_type?: string; resource?: Record<string, any> };
  if (ev.event_type !== "PAYMENT.CAPTURE.COMPLETED" || !ev.resource) return NextResponse.json({ ok: true, ignored: ev.event_type });

  const cap = ev.resource;
  const captureId = clean(cap.id, 40).toUpperCase();
  const amount = Number(cap.amount?.value);
  if (!captureId || cap.amount?.currency_code !== "USD" || !Number.isFinite(amount)) return NextResponse.json({ ok: true, ignored: "no amount" });

  // Fetch the order to see what was bought and who paid.
  const orderId = cap.supplementary_data?.related_ids?.order_id;
  let order: any = null;
  if (orderId) {
    const r = await fetch(`${API}/v2/checkout/orders/${encodeURIComponent(orderId)}`, { headers: { Authorization: `Bearer ${token}` } });
    if (!r.ok) return NextResponse.json({ error: "Could not read the order" }, { status: 500 }); // PayPal retries
    order = await r.json();
  }
  const isRaffle = JSON.stringify({ cap, order }).toUpperCase().includes("RAFFLE TICKETS");
  if (!isRaffle) return NextResponse.json({ ok: true, ignored: "not a raffle payment" });
  if (amount < TICKET_PRICE) return NextResponse.json({ ok: true, ignored: "under $20" });

  const payer = order?.payer || {};
  const email = clean(payer.email_address, 120).toLowerCase();
  const buyerName = clean(`${payer.name?.given_name || ""} ${payer.name?.surname || ""}`) || email;
  const phone = clean(payer.phone?.phone_number?.national_number, 40);

  const all = await getContacts();
  const dup = all.find(c => (c.notes || "").toUpperCase().includes(`TXN ${captureId}`));
  if (dup) return NextResponse.json({ ok: true, duplicate: dup.name });

  // The buyer already filled in the form and it is waiting on payment: mark it paid, do not make new tickets.
  const waiting = email && all.filter(c => c.source === "raffle" && (c.email || "").toLowerCase() === email && /^Pending - PayPal/.test(c.paymentStatus || "") && Number(c.amountPaid) === amount).pop();
  if (waiting) {
    await updateContact(waiting.id, { paymentStatus: "Paid - PayPal", notes: `${waiting.notes || ""} | Paid - PayPal confirmed automatically (TXN ${captureId})` });
    try { await sendEmail(ADMIN_COPY_EMAIL, `Raffle payment received - ${waiting.name} ($${amount.toFixed(2)})`, `<p>${clean(waiting.name)} paid $${amount.toFixed(2)} by PayPal. Their earlier entry is now marked Paid. Transaction ${captureId}.</p>`); } catch { /* not fatal */ }
    return NextResponse.json({ ok: true, markedPaid: waiting.name });
  }

  // No usable email means we cannot reach the buyer; still record it so the payment is not lost.
  const qty = Math.min(50, Math.floor(amount / TICKET_PRICE));
  const total = qty * TICKET_PRICE;
  const tickets = await reserveTicketNumbers(qty);
  await saveContact({
    name: buyerName, email: email.includes("@") ? email : "", phone, source: "raffle",
    camperName: "", grade: "", amountPaid: total.toFixed(2), paymentStatus: "Paid - PayPal",
    notes: `Raffle tickets: ${tickets.join(", ")} | Qty: ${qty} | Supporting: athlete not given yet | Payment: Paid - PayPal (TXN ${captureId}) | Added automatically from PayPal`,
  } as never);

  let emailed = false;
  if (email.includes("@")) {
    try {
      await Promise.all([
        sendEmail(email, `Your Hilhi Raffle Ticket${qty > 1 ? "s" : ""} - ${tickets[0]}`, ticketEmailHtml({ buyerName, athleteFirstName: "", athleteGrade: "", ticketNumbers: tickets, total, isAdminCopy: false, payNote: `Thank you! Your $${total.toFixed(2)} PayPal payment was received.${askAthlete}` })),
        sendEmail(ADMIN_COPY_EMAIL, `Raffle tickets created automatically - ${buyerName} ($${total.toFixed(2)})`, ticketEmailHtml({ buyerName, athleteFirstName: "", athleteGrade: "", ticketNumbers: tickets, total, isAdminCopy: true, payNote: "Created automatically from a PayPal payment. Athlete not known yet - the buyer was asked to reply." })),
      ]);
      emailed = true;
      const saved = (await getContacts()).filter(c => (c.notes || "").toUpperCase().includes(`TXN ${captureId}`)).pop();
      if (saved) await updateContact(saved.id, { notes: `${saved.notes || ""} | Ticket email sent ${new Date().toISOString().slice(0, 16).replace("T", " ")}` });
    } catch { /* ticket exists; admin can press Send email */ }
  }
  return NextResponse.json({ ok: true, tickets, emailed });
}
