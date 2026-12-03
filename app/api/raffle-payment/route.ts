import { NextRequest, NextResponse } from "next/server";
import { ticketEmailHtml, sendEmail, ADMIN_COPY_EMAIL } from "@/lib/raffle-email";
import { saveContact } from "@/lib/contacts";
import { reserveTicketNumbers } from "@/lib/raffle";
import { validateVoucher, redeemVoucher } from "@/lib/vouchers";
import { getRaffleSettings } from "@/lib/raffle-settings";

const TICKET_PRICE = 20;

export async function POST(req: NextRequest) {
  try {
    if (!(await getRaffleSettings()).open) {
      return NextResponse.json({ error: "Raffle ticket sales are currently closed." }, { status: 403 });
    }
    const {
      sourceId, quantity, paymentMethod, // "paypal" | "venmo" — off-site, confirmed manually by admin afterward
      buyerName, email, phone,
      athleteFirstName, athleteGrade,
      voucherCode,
    } = await req.json();

    const qty      = Math.max(1, Math.min(50, parseInt(quantity, 10) || 1)); // hard cap of 50/order as a sanity limit
    const subtotal = TICKET_PRICE * qty; // price is server-authoritative — never trust a client-sent total

    if (!sourceId || !buyerName || !email || !athleteFirstName || !athleteGrade) {
      return NextResponse.json({ error: "Missing required fields." }, { status: 400 });
    }

    // ── Server-side voucher validation ──────────────────────────────────────
    let total = subtotal;
    let voucherApplied = false;
    if (voucherCode) {
      const check = await validateVoucher(voucherCode, "raffle", subtotal);
      if (check.valid && check.finalTotal !== undefined) {
        total = check.finalTotal;
        voucherApplied = true;
      }
    }

    if (total > 0 && paymentMethod !== "paypal" && paymentMethod !== "venmo") {
      return NextResponse.json({ error: "Invalid payment method." }, { status: 400 });
    }

    const ticketNumbers = await reserveTicketNumbers(qty);
    let paymentId     = `FREE-${crypto.randomUUID().slice(0, 8)}`;
    let paymentStatus = total > 0 ? "Pending" : "Free";
    if (total > 0) {
      paymentId     = `PENDING-${paymentMethod.toUpperCase()}-${crypto.randomUUID().slice(0, 8)}`;
      paymentStatus = `Pending - ${paymentMethod === "paypal" ? "PayPal" : "Venmo"}`;
    }

    if (voucherCode && voucherApplied) {
      try { await redeemVoucher(voucherCode); } catch { /* non-fatal */ }
    }

    await saveContact({
      name:   buyerName,
      email,
      phone,
      source: "raffle" as any,
      camperName: `${athleteFirstName} (${athleteGrade})`,
      grade: athleteGrade,
      amountPaid: total.toFixed(2),
      paymentStatus,
      notes: `Raffle tickets: ${ticketNumbers.join(", ")} | Qty: ${qty} | Supporting: ${athleteFirstName} (${athleteGrade}) | Payment: ${paymentStatus} (${paymentId})`,
    } as any);

    const methodName = paymentMethod === "paypal" ? "PayPal" : "Venmo";
    const buyerNote = total > 0 ? `Your tickets are saved and count once your $${total.toFixed(2)} ${methodName} payment arrives. If you haven't paid yet, please do so now.` : undefined;
    const adminNote = total > 0 ? `Payment of $${total.toFixed(2)} via ${methodName} is NOT confirmed yet. Check ${methodName} for it, then mark it paid.` : undefined;
    const buyerHtml = ticketEmailHtml({ buyerName, athleteFirstName, athleteGrade, ticketNumbers, total, isAdminCopy: false, payNote: buyerNote });
    const adminHtml = ticketEmailHtml({ buyerName, athleteFirstName, athleteGrade, ticketNumbers, total, isAdminCopy: true, payNote: adminNote });

    await Promise.all([
      sendEmail(email, `Your Hilhi Raffle Ticket${ticketNumbers.length > 1 ? "s" : ""} — ${ticketNumbers[0]}`, buyerHtml),
      sendEmail(ADMIN_COPY_EMAIL, `New Raffle Purchase — ${buyerName} ($${total.toFixed(2)})`, adminHtml),
    ]);

    return NextResponse.json({ success: true, ticketNumbers, paymentId });
  } catch (err: any) {
    console.error("raffle-payment error:", err);
    return NextResponse.json({ error: "Server error. Please try again." }, { status: 500 });
  }
}
