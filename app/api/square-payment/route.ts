import { NextRequest, NextResponse } from "next/server";
import nodemailer from "nodemailer";
import { saveContact } from "@/lib/contacts";
import { getMerchStock, shortfall, takeStock, logoStockLines } from "@/lib/merch-stock";
import { validateVoucher, redeemVoucher } from "@/lib/vouchers";
import { getContent } from "@/lib/content";
import { saleActive, salePrice } from "@/lib/merch-sale";
import { DEFAULT_BUILD, BUILD_TYPES, buildPrice, parseBuildId, rowType } from "@/lib/merch-build";

const SQ_BASE =
  process.env.SQUARE_ENVIRONMENT === "production"
    ? "https://connect.squareup.com/v2"
    : "https://connect.squareupsandbox.com/v2";

// ── Friendly card-decline messages ────────────────────────────────────────
const ERROR_MESSAGES: Record<string, string> = {
  CARD_DECLINED:                  "Your card was declined. Please try a different card.",
  CARD_DECLINED_CALL_ISSUER:      "Your card was declined. Please contact your bank.",
  CVV_FAILURE:                    "The security code (CVV) was incorrect. Please check and try again.",
  ADDRESS_VERIFICATION_FAILURE:   "Address verification failed. Please check your billing ZIP code.",
  INSUFFICIENT_FUNDS:             "Insufficient funds on this card. Please use a different card.",
  CARD_EXPIRED:                   "This card has expired. Please use a different card.",
  INVALID_CARD:                   "The card information is invalid. Please check and try again.",
  TRANSACTION_LIMIT:              "This transaction exceeds your card limit.",
  TEMPORARY_ERROR:                "A temporary error occurred with the payment processor. Please try again.",
};

export async function POST(req: NextRequest) {
  try {
    const { sourceId, total: clientTotal, cart, contact, voucherCode } = await req.json();

    if (!sourceId || typeof clientTotal !== "number" || !Array.isArray(cart) || !contact?.name) {
      return NextResponse.json(
        { success: false, error: "Invalid request. Please try again." },
        { status: 400 }
      );
    }

    // ── Recompute the subtotal server-side from the cart (never trust the client's total alone) ──
    // Prices come from the product catalog on the server (with any active sale), never from the browser.
    const content = await getContent();
    const catalog = new Map(content.merch.products.map(p => [p.id, p]));
    const saleOn = saleActive(content.merch);
    let subtotal = 0;
    const build = { ...DEFAULT_BUILD, ...(content.merch.build || {}) };
    let stockPre: Awaited<ReturnType<typeof getMerchStock>> | null = null;
    try { stockPre = await getMerchStock(); } catch { /* handled below */ }
    for (const i of cart as Array<{ productId?: unknown; qty?: unknown; price?: number; name?: string; color?: unknown }>) {
      // "Design your own" items: logo, garment type and price come from the server; the color row must match the garment type.
      const bid = parseBuildId(String(i.productId || ""));
      if (bid) {
        const bqty = Math.floor(Number(i.qty) || 0);
        const logo = build.enabled !== false ? build.logos.find(l => l.id === bid.logoId && !l.hidden) : undefined;
        const row = stockPre?.rows.find(r => !r.logo && r.id === String(i.color || ""));
        if (!logo || bqty < 1 || bqty > 50 || !row || rowType(row.label) !== bid.type) {
          return NextResponse.json({ success: false, error: "Your cart is out of date. Please refresh the page and try again.", refresh: true }, { status: 409 });
        }
        const base = buildPrice(build, bid.type);
        const bunit = saleOn ? salePrice(base, content.merch.salePercent) : base;
        i.price = bunit;
        i.name = `${logo.name} ${BUILD_TYPES.find(t => t.key === bid.type)!.label}`;
        subtotal += bunit * bqty;
        continue;
      }
      const prod = catalog.get(String(i.productId || ""));
      const qty = Math.floor(Number(i.qty) || 0);
      if (!prod || qty < 1 || qty > 50) {
        return NextResponse.json({ success: false, error: "Your cart is out of date. Please refresh the page and try again.", refresh: true }, { status: 409 });
      }
      const unit = saleOn ? salePrice(prod.price, content.merch.salePercent) : prod.price;
      i.price = unit; // receipts and order notes use the real price
      subtotal += unit * qty;
    }
    subtotal = Math.round(subtotal * 100) / 100;

    // ── Server-side voucher validation — a voucher discounts the subtotal and waives the 3% fee ──
    // Hoodies carry a garment color: make sure that color and size are still in stock before charging.
    let stockLines = (cart as Array<{ color?: unknown; size?: unknown; qty?: unknown }>)
      .filter(i => typeof i.color === "string" && i.color)
      .map(i => ({ color: String(i.color), size: String(i.size || ""), qty: Math.max(0, Math.floor(Number(i.qty) || 0)) }));
    {
      try {
        const stockNow = await getMerchStock();
        stockLines = [...stockLines, ...logoStockLines(stockNow, cart, pid => catalog.get(pid)?.logoId)];
        const short = shortfall(stockNow, stockLines);
        if (short) return NextResponse.json({ success: false, error: `Sorry, the ${short} is not available any more. Please remove it from your cart.` }, { status: 409 });
      } catch { /* if stock can't be read, do not block the order */ }
    }

    // The total is worked out here: subtotal plus the 3% fee, or the voucher's discounted total (fee waived).
    let total = Math.round((subtotal + Math.round(subtotal * 0.03 * 100) / 100) * 100) / 100;
    let voucherApplied = false;
    if (voucherCode && subtotal > 0) {
      const check = await validateVoucher(voucherCode, "merch", subtotal);
      if (check.valid) {
        total = Math.round(check.finalTotal! * 100) / 100;
        voucherApplied = true;
      }
    }
    // If this differs from what the customer was shown (a sale started or ended, a price changed), do not charge.
    if (Math.abs(total - clientTotal) > 0.011) {
      return NextResponse.json({ success: false, error: "Prices have just changed (for example a sale started or ended). Please refresh the page to see the current prices.", refresh: true }, { status: 409 });
    }
    if (total > 0 && sourceId === "FREE") {
      return NextResponse.json({ success: false, error: "Invalid request. Please try again." }, { status: 400 });
    }

    let paymentId: string | undefined;
    if (total > 0 && sourceId !== "FREE") {
      // ── Create payment via Square ──────────────────────────────────────────
      const sqRes = await fetch(`${SQ_BASE}/payments`, {
        method: "POST",
        headers: {
          "Content-Type":   "application/json",
          "Authorization":  `Bearer ${process.env.SQUARE_ACCESS_TOKEN}`,
          "Square-Version": "2024-10-17",
        },
        body: JSON.stringify({
          source_id:         sourceId,
          idempotency_key:   crypto.randomUUID(),
          amount_money: {
            amount:   Math.round(total * 100), // cents
            currency: "USD",
          },
          location_id:           process.env.SQUARE_LOCATION_ID,
          note:                  `Hilhi Youth BBX Merch — ${contact.name}`,
          buyer_email_address:   contact.email || undefined,
        }),
      });

      const sqData = await sqRes.json();

      if (!sqRes.ok || sqData.errors?.length) {
        const code = sqData.errors?.[0]?.code as string | undefined;
        const msg  = ERROR_MESSAGES[code ?? ""] || sqData.errors?.[0]?.detail || "Payment was declined. Please try a different card.";
        return NextResponse.json({ success: false, error: msg }, { status: 400 });
      }

      paymentId = sqData.payment?.id as string | undefined;
    } else {
      // Free order (a voucher covered the full amount) — no Square charge needed.
      paymentId = "FREE-" + crypto.randomUUID().slice(0, 8);
    }

    // ── Redeem voucher after a successful (or fully-covered) order ──────────
    if (stockLines.length) {
      try { await takeStock(stockLines); } catch (e) { console.error("Stock update failed:", e); }
    }
    if (voucherCode && voucherApplied) {
      try { await redeemVoucher(voucherCode); } catch { /* non-fatal */ }
    }

    // ── Save contact ───────────────────────────────────────────────────────
    // Athlete + team (so gear can be sorted by team). Team must be one of the known options.
    const TEAMS = ["3rd/4th Grade", "5th Grade", "6th Grade", "7th Grade", "8th Grade - A", "8th Grade - B", "Not on a team (parent / fan)"];
    contact.athlete = String(contact.athlete || "").trim().slice(0, 80);
    contact.team    = TEAMS.includes(contact.team) ? contact.team : "";
    try {
      await saveContact({
        name:   contact.name,
        email:  contact.email || "noemail@noemail.com",
        phone:  contact.phone || "",
        source: "merch-order",
        camperName: contact.athlete || undefined,
        teamName:   contact.team || undefined,
        notes:  `${contact.athlete ? `Athlete: ${contact.athlete} | ` : ""}${contact.team ? `Team: ${contact.team} | ` : ""}Items: ${(cart as Array<{ name: string; size: string; qty: number; price: number }>)
          .map(i => `${i.name} (${i.size}) ×${i.qty}`)
          .join(", ")} | Subtotal: $${subtotal.toFixed(2)}${voucherApplied ? ` | Promo: ${voucherCode}` : ""} | Total: $${total.toFixed(2)} | Square ID: ${paymentId ?? "n/a"}`,
      });
    } catch {/* non-fatal */}

    // ── Send confirmation emails ───────────────────────────────────────────
    try {
      await sendEmails(contact, cart, total, paymentId);
    } catch (e) {
      console.error("Email send failed:", e);
    }

    return NextResponse.json({ success: true, paymentId });
  } catch (err) {
    console.error("square-payment route error:", err);
    return NextResponse.json(
      { success: false, error: "An unexpected error occurred. Please try again." },
      { status: 500 }
    );
  }
}

// ── Email helpers ──────────────────────────────────────────────────────────
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
async function sendEmails(
  contact: { name: string; email: string; phone?: string; notes?: string; athlete?: string; team?: string },
  cart:    Array<{ name: string; size: string; qty: number; price: number }>,
  total:   number,
  paymentId?: string,
) {
  const transporter = nodemailer.createTransport({
    host:   process.env.SMTP_HOST,
    port:   Number(process.env.SMTP_PORT),
    secure: false,
    auth:   { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
  });

  const rows = cart
    .map(
      i =>
        `<tr style="border-bottom:1px solid #e5e7eb">
           <td style="padding:10px 12px">${i.name}</td>
           <td style="padding:10px 12px;text-align:center;font-weight:700">${i.size}</td>
           <td style="padding:10px 12px;text-align:center">${i.qty}</td>
           <td style="padding:10px 12px;text-align:right">$${(i.price * i.qty).toFixed(2)}</td>
         </tr>`
    )
    .join("");

  const tableHtml = `
    <table border="0" cellpadding="0" cellspacing="0" width="100%"
           style="border-collapse:collapse;border:1px solid #e5e7eb;border-radius:8px;overflow:hidden;margin:16px 0">
      <tr style="background:#f1f5f9">
        <th style="padding:10px 12px;text-align:left">Item</th>
        <th style="padding:10px 12px">Size</th>
        <th style="padding:10px 12px">Qty</th>
        <th style="padding:10px 12px;text-align:right">Price</th>
      </tr>
      ${rows}
      <tr style="background:#dbeafe;font-weight:700">
        <td colspan="3" style="padding:12px">ORDER TOTAL</td>
        <td style="padding:12px;text-align:right;font-size:18px">$${total.toFixed(2)}</td>
      </tr>
    </table>`;

  await Promise.allSettled([
    // Admin notification
    transporter.sendMail({
      from:    process.env.SMTP_USER,
      to:      "order@hilhiyouthbbx.com",
      subject: `✅ New Merch Order — ${contact.name} — $${total.toFixed(2)}`,
      html: `
        <div style="font-family:sans-serif;max-width:600px">
          <h2 style="color:#1e40af">New Merch Order — Payment Received ✅</h2>
          <p><strong>Square Payment ID:</strong> ${paymentId ?? "N/A"}</p>
          <hr style="border:none;border-top:1px solid #e5e7eb;margin:16px 0"/>
          <p><strong>Customer:</strong> ${contact.name}</p>
          <p><strong>Email:</strong> ${contact.email}</p>
          <p><strong>Phone:</strong> ${contact.phone || "—"}</p>
          <p><strong>Athlete:</strong> ${esc(contact.athlete || "—")}</p>
          <p><strong>Team:</strong> ${esc(contact.team || "—")}</p>
          <p><strong>Notes:</strong> ${contact.notes || "—"}</p>
          ${tableHtml}
        </div>`,
    }),
    // Customer receipt
    transporter.sendMail({
      from:    process.env.SMTP_USER,
      to:      contact.email,
      subject: "Your Hilhi Youth BBX Order is Confirmed! 🏀",
      html: `
        <div style="font-family:sans-serif;max-width:600px">
          <h2 style="color:#1e40af">Order Confirmed! 🏀</h2>
          <p>Hi ${contact.name.split(" ")[0]},</p>
          <p>Your payment of <strong>$${total.toFixed(2)}</strong> has been received. Here's your order summary:</p>
          ${contact.athlete || contact.team ? `<p><strong>Athlete:</strong> ${esc(contact.athlete || "—")}<br><strong>Team:</strong> ${esc(contact.team || "—")}</p>` : ""}
          ${tableHtml}
          <p style="color:#6b7280;font-size:14px">
            Questions? Email <a href="mailto:info@hilhiyouthbbx.com">info@hilhiyouthbbx.com</a>
            or call <a href="tel:9715630552">971-563-0552</a>.
          </p>
          <p>— Hilhi Youth Basketball 🏀</p>
        </div>`,
    }),
  ]);
}
