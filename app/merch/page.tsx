"use client";

export const dynamic = "force-dynamic";
import { useState, useMemo, useRef, useEffect } from "react";
import Script from "next/script";
import { motion, AnimatePresence } from "framer-motion";
import {
  ShoppingCart, Plus, Minus, Trash2, CreditCard, Loader2, Tag,
  ChevronRight, Lock, CheckCircle, ArrowLeft,
} from "lucide-react";
import { Navbar }  from "@/components/navbar";
import { Footer }  from "@/components/footer";
import type { SiteContent, MerchProduct } from "@/lib/content";
import { MerchBuilder, type BuilderAdd } from "@/components/merch-builder";
import { DEFAULT_BUILD, buildProductId, type BuildSettings } from "@/lib/merch-build";
import { DynamicTitle } from "@/components/dynamic-title";
import { VoucherInput, type AppliedVoucher } from "@/components/voucher-input";
import { saleActive, salePrice } from "@/lib/merch-sale";

// ── Square config ─────────────────────────────────────────────────────────────
const SQ_APP_ID = process.env.NEXT_PUBLIC_SQUARE_APP_ID ?? "";
const SQ_LOC_ID = process.env.NEXT_PUBLIC_SQUARE_LOCATION_ID ?? "";
const SQ_SCRIPT = SQ_APP_ID.startsWith("sandbox-")
  ? "https://sandbox.web.squarecdn.com/v1/square.js"
  : "https://web.squarecdn.com/v1/square.js";

// ── Product catalogue (loaded from CMS) ─────────────────────────────────────
const W  = "https://static.wixstatic.com/media/";
const Q  = "/v1/fill/w_400,h_400,al_c,q_85,usm_0.66_1.00_0.01,enc_auto/img.png";
const px = (h: string) => `${W}${h}~mv2.png${Q}`;


const SIZES = ["YS","YM","YL","AS","AM","AL","AXL","AXXL"];
const CATS  = [
  { key:"all",          label:"All Items" },
  { key:"new",          label:"New" },
  { key:"hoodie",       label:"Hoodies" },
  { key:"long-sleeve",  label:"Long Sleeves" },
  { key:"short-sleeve", label:"Short Sleeves" },
];

interface CartItem { productId:string; name:string; price:number; size:string; qty:number; imageUrl:string; color?:string; colorLabel?:string; variant?:string; variantLabel?:string; }
interface StockRow { id:string; label:string; counts:Record<string,number>; logo?:boolean; qty?:number }
// Hoodies are sold from blank-garment inventory (color + size). Other items are not tracked.
const HOODIE_SIZES = ["YS","YM","YL","AXS","AS","AM","AL","AXL","A2XL","A3XL"];
const colorName = (label:string) => label.replace(/\s*hoodies?\s*$/i, "").trim() || label;
type Step = "browse" | "contact" | "pay" | "done";

// ── Square card style ─────────────────────────────────────────────────────────────────────
const SQ_STYLE = {
  ".input-container":          { borderColor: "#e5e7eb", borderRadius: "10px" },
  ".input-container.is-focus": { borderColor: "#3b82f6" },
  ".input-container.is-error": { borderColor: "#ef4444" },
  "input":                     { color: "#111827", fontFamily: "inherit" },
  "input::placeholder":        { color: "#9ca3af" },
  ".message-text":             { color: "#ef4444" },
  ".message-icon":             { color: "#ef4444" },
};

// Teams the athlete made this season - printed on every merch order so gear can be sorted by team.
const MERCH_TEAMS = ["3rd/4th Grade", "5th Grade", "6th Grade", "7th Grade", "8th Grade - A", "8th Grade - B"];
const NO_TEAM = "Not on a team (parent / fan)";

export default function MerchPage() {
  const [products, setProducts] = useState<MerchProduct[]>([]);
  const [cat,   setCat]   = useState("all");
  const [sortNew, setSortNew] = useState(false);
  const [sizes, setSizes] = useState<Record<string,string>>({});
  const [cart,  setCart]  = useState<CartItem[]>([]);

  const [name,  setName]  = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [notes, setNotes] = useState("");
  const [athlete, setAthlete] = useState("");
  const [team, setTeam] = useState("");

  const [step,         setStep]         = useState<Step>("browse");
  const [cardLoading,  setCardLoading]  = useState(false);
  const [squareError,  setSquareError]  = useState("");
  const [paying,       setPaying]       = useState(false);
  const [paymentError, setPaymentError] = useState("");
  const [paymentId,    setPaymentId]    = useState("");
  const [retryCount,   setRetryCount]   = useState(0);
  const [appliedVoucher, setAppliedVoucher] = useState<AppliedVoucher | null>(null);
  const [stock, setStock] = useState<StockRow[] | null>(null);
  const [sale, setSale] = useState<{ saleOn?: boolean; salePercent?: number; saleEnds?: string; saleLabel?: string }>({});
  const [colors, setColors] = useState<Record<string,string>>({});
  const [vsel, setVsel] = useState<Record<string,string>>({});
  const [build, setBuild] = useState<BuildSettings>(DEFAULT_BUILD);

  // Load products and sale settings from the CMS
  async function loadCatalog() {
    try {
      const data: SiteContent = await (await fetch("/api/content", { cache: "no-store" })).json();
      if (data?.merch?.products?.length) setProducts(data.merch.products);
      if (data?.merch?.build) setBuild({ ...DEFAULT_BUILD, ...data.merch.build });
      if (data?.merch) setSale({ saleOn: data.merch.saleOn, salePercent: data.merch.salePercent, saleEnds: data.merch.saleEnds, saleLabel: data.merch.saleLabel });
    } catch { /* keep what we have */ }
  }
  useEffect(() => { loadCatalog(); }, []);

  async function loadStock() {
    try {
      const r = await fetch("/api/merch-stock", { cache: "no-store" });
      const d = await r.json();
      setStock(Array.isArray(d?.rows) ? d.rows : null);
    } catch { /* keep going without stock tracking */ }
  }
  useEffect(() => { loadStock(); }, []);

  const hoodieRows = (stock ?? []).filter(r => !r.logo && /hood/i.test(r.label));
  const stockRows = (stock ?? []).filter(r => !r.logo);
  const logoRows = (stock ?? []).filter(r => r.logo);
  // A product is limited by its logo's quantity when the admin picked a logo for it and that logo is listed.
  const logoIdOf = (productId: string) => { const lid = products.find(p => p.id === productId)?.logoId; return lid && logoRows.some(r => r.id === lid) ? lid : undefined; };
  const isLogoTracked = (pid: string) => !!logoIdOf(pid);
  // How many of this logo are left after what is already in the cart (all items that use the same logo share the number).
  const logoLeft = (pid: string, _variant?: string | undefined, _size?: string) => {
    const lid = logoIdOf(pid); if (!lid) return 99999;
    const row = logoRows.find(r => r.id === lid);
    const inCart = cart.filter(i => logoIdOf(i.productId) === lid).reduce((n, i) => n + i.qty, 0);
    return Math.max(0, (row?.qty || 0) - inCart);
  };
  const logoVariantLeft = (pid: string, variant: string | undefined) => logoLeft(pid, variant);
  const isTracked = (p: MerchProduct) => p.cat === "hoodie" && !(p.variants && p.variants.length) && !isLogoTracked(p.id) && hoodieRows.length > 0;
  // Colors of a merged item can point at a blank-hoodie inventory row (variant.stockId): that row's counts then limit the sale.
  const hasStockVar = (p: MerchProduct) => hoodieRows.length > 0 && !!p.variants?.some(v => v.stockId && hoodieRows.some(r => r.id === v.stockId));
  const stockOfVar = (p: MerchProduct, vcolor?: string) => { const sid = p.variants?.find(v => v.color === vcolor)?.stockId; return sid && hoodieRows.some(r => r.id === sid) ? sid : undefined; };
  // How many of this color + size are still free after what is already in the cart.
  const leftOf = (rowId:string, size:string) => {
    const row = stockRows.find(r => r.id === rowId);
    const inCart = cart.filter(i => i.color === rowId && i.size === size).reduce((n,i) => n + i.qty, 0);
    return Math.max(0, (row?.counts[size] || 0) - inCart);
  };
  const colorLeft = (rowId:string) => HOODIE_SIZES.reduce((n, sz) => n + leftOf(rowId, sz), 0);
  const sizeLeftAny = (size:string) => hoodieRows.reduce((n, r) => n + leftOf(r.id, size), 0);

  const cardRef = useRef<any>(null);

  const filtered  = useMemo(() => {
    let list = cat === "all" ? products : cat === "new" ? products.filter(p => p.isNew) : products.filter(p => p.cat === cat);
    if (!sortNew) {
      // Default order: products marked NEW come first (most recently added first), then everything else as listed.
      list = list.map((p, i) => ({ p, i })).sort((a, b) => {
        if (!!a.p.isNew !== !!b.p.isNew) return a.p.isNew ? -1 : 1;
        if (a.p.isNew && b.p.isNew) return (b.p.addedAt || "").localeCompare(a.p.addedAt || "") || a.i - b.i;
        return a.i - b.i;
      }).map(x => x.p);
    } else {
      // Newest first by date added; products without a date keep their order after the dated ones.
      list = list.map((p, i) => ({ p, i })).sort((a, b) => {
        const da = a.p.addedAt || "", db = b.p.addedAt || "";
        if (da && db) return db.localeCompare(da) || a.i - b.i;
        if (da) return -1;
        if (db) return 1;
        return a.i - b.i;
      }).map(x => x.p);
    }
    return list;
  }, [cat, products, sortNew]);
  const onSale    = saleActive(sale);
  const eff       = (n:number) => (onSale ? salePrice(n, Number(sale.salePercent)) : n);
  const subtotal  = Math.round(cart.reduce((s,i) => s + eff(i.price) * i.qty, 0) * 100) / 100;
  // A voucher discounts the subtotal and waives the service fee (same treatment as camp/tournament/tryout
  // registrations) — the discounted total below is what actually gets charged and shown at checkout.
  const fee       = appliedVoucher ? 0 : Math.round(subtotal * 0.03 * 100) / 100;
  const total     = appliedVoucher ? appliedVoucher.finalTotal : subtotal + fee;
  const cartCount = cart.reduce((s,i) => s + i.qty, 0);

  // ── Init Square card whenever step becomes "pay" ─────────────────────────
  useEffect(() => {
    if (step !== "pay") return;

    let destroyed = false;
    setCardLoading(true);
    setSquareError("");

    const init = async () => {
      // Poll until window.Square is available (max 8 s)
      let waited = 0;
      while (!(window as any).Square && waited < 8000) {
        await new Promise(r => setTimeout(r, 150));
        waited += 150;
      }

      if (destroyed) return;

      if (!(window as any).Square) {
        setSquareError("Payment system unavailable. Please refresh the page and try again.");
        setCardLoading(false);
        return;
      }

      if (!SQ_APP_ID || !SQ_LOC_ID) {
        setSquareError("Payment configuration error — please contact info@hilhiyouthbbx.com.");
        setCardLoading(false);
        return;
      }

      try {
        const payments = (window as any).Square.payments(SQ_APP_ID, SQ_LOC_ID);
        const card     = await payments.card({ style: SQ_STYLE });

        if (destroyed) { card.destroy().catch(() => {}); return; }

        await card.attach("#sq-card-container");
        if (!destroyed) {
          cardRef.current = card;
          setCardLoading(false);
        } else {
          card.destroy().catch(() => {});
        }
      } catch (err: any) {
        console.error("[Square] card init failed:", err);
        if (!destroyed) {
          setSquareError(
            err?.message
              ? `Card form error: ${err.message}`
              : "Failed to load the card form. Please refresh and try again."
          );
          setCardLoading(false);
        }
      }
    };

    init();

    return () => {
      destroyed = true;
      setCardLoading(false);
      if (cardRef.current) {
        cardRef.current.destroy().catch(() => {});
        cardRef.current = null;
      }
      // Hard-clear container so Square can re-mount cleanly next time
      const el = document.getElementById("sq-card-container");
      if (el) el.innerHTML = "";
    };
  }, [step, retryCount]); // retryCount lets the retry button re-trigger the effect

  // ── Cart helpers ─────────────────────────────────────────────────
  function addToCart(p: MerchProduct) {
    const size = sizes[p.id];
    const tracked = isTracked(p);
    const hasVar = !!(p.variants && p.variants.length);
    const vchosen = hasVar ? p.variants!.find(v => v.color === vsel[p.id]) : undefined;
    if (hasVar && !vchosen) { setVsel(v => ({ ...v, [p.id]: "__REQUIRED__" })); if (!size) setSizes(s => ({ ...s, [p.id]: "__REQUIRED__" })); return; }
    const variant = vchosen?.color;
    const logoT = isLogoTracked(p.id);
    if (logoT && logoLeft(p.id, variant) <= 0) return;
    const color = tracked ? colors[p.id] : (hasStockVar(p) ? stockOfVar(p, variant) : undefined);
    if (tracked && (!color || color === "__REQUIRED__")) { setColors(c => ({ ...c, [p.id]: "__REQUIRED__" })); if (!size) setSizes(s => ({ ...s, [p.id]: "__REQUIRED__" })); return; }
    if (!size || size === "__REQUIRED__") { setSizes(s => ({ ...s, [p.id]: "__REQUIRED__" })); return; }
    if ((tracked || hasStockVar(p)) && color && leftOf(color, size) <= 0) return;
    const colorLabel = tracked && color ? colorName(hoodieRows.find(r => r.id === color)?.label || "") : undefined;
    setCart(prev => {
      const ex = prev.find(i => i.productId === p.id && i.size === size && i.color === color && i.variant === variant);
      if (ex) return prev.map(i => (i.productId===p.id && i.size===size && i.color===color && i.variant===variant) ? {...i, qty:i.qty+1} : i);
      return [...prev, { productId:p.id, name:p.name, price:p.price, size, qty:1, imageUrl:vchosen?.imageUrl || p.imageUrl, color, colorLabel, variant, variantLabel:vchosen?.label }];
    });
  }

  // "Design your own": one logo on one garment color + size. Stock comes from the blank-garment rows.
  function addBuild(a: BuilderAdd) {
    if (leftOf(a.rowId, a.size) <= 0) return;
    const productId = buildProductId(a.logo.id, a.type);
    setCart(prev => {
      const ex = prev.find(i => i.productId === productId && i.size === a.size && i.color === a.rowId);
      if (ex) return prev.map(i => (i.productId === productId && i.size === a.size && i.color === a.rowId) ? { ...i, qty: i.qty + 1 } : i);
      return [...prev, { productId, name: `${a.logo.name} ${a.typeLabel}`, price: a.price, size: a.size, qty: 1, imageUrl: a.logo.imageUrl, color: a.rowId, colorLabel: a.colorLabel }];
    });
  }

  function updateQty(productId:string, size:string, color:string|undefined, delta:number, variant?:string) {
    if (delta > 0 && color && leftOf(color, size) <= 0) return;
    if (delta > 0 && !color && isLogoTracked(productId) && logoLeft(productId, variant) <= 0) return;
    setCart(prev => prev.map(i => i.productId===productId && i.size===size && i.color===color && i.variant===variant ? {...i, qty:i.qty+delta} : i).filter(i=>i.qty>0));
  }

  function handleContactNext(e: React.FormEvent) {
    e.preventDefault();
    setPaymentError(""); setSquareError("");
    setStep("pay");
  }

  async function handlePay() {
    // A voucher covering the full order skips Square entirely — no card needed.
    if (total > 0 && !cardRef.current) { setPaymentError("Card form not ready — please wait a moment."); return; }
    setPaying(true); setPaymentError("");
    try {
      let sourceId = "FREE";
      if (total > 0) {
        const result = await cardRef.current.tokenize();
        if (result.status !== "OK") {
          setPaymentError(result.errors?.map((e:any) => e.message).join(" ") || "Card validation failed. Please check your details.");
          setPaying(false); return;
        }
        sourceId = result.token;
      }
      const res  = await fetch("/api/square-payment", {
        method:"POST", headers:{"Content-Type":"application/json"},
        body: JSON.stringify({
          sourceId, total,
          cart: cart.map(i => ({ name: (i.colorLabel || i.variantLabel) ? `${i.name} (${i.colorLabel || i.variantLabel})` : i.name, size:i.size, qty:i.qty, price:eff(i.price), productId:i.productId, color:i.color, variant:i.variant })),
          contact: { name, email, phone, notes, athlete, team },
          voucherCode: appliedVoucher?.code ?? null,
        }),
      });
      const data = await res.json();
      if (data.success) { setPaymentId(data.paymentId ?? ""); setStep("done"); }
      else { setPaymentError(data.error || "Payment failed. Please try again."); loadStock(); if (data.refresh) { setAppliedVoucher(null); loadCatalog(); } }
    } catch { setPaymentError("Network error. Please check your connection and try again."); }
    setPaying(false);
  }

  function resetAll() {
    setCart([]); setSizes({}); setName(""); setEmail(""); setPhone(""); setNotes(""); setAthlete(""); setTeam("");
    setStep("browse"); setPaymentError(""); setSquareError(""); setPaymentId(""); setAppliedVoucher(null);
  }

  // ─────────────────────────────────────────────────────────────
  return (
    <main className="min-h-screen bg-[#080D1A]">

      {/* Square Web Payments SDK — load as early as possible */}
      <Script src={SQ_SCRIPT} strategy="afterInteractive" />

      <DynamicTitle pageKey="merch" fallback="Merch | Hilhi Youth Basketball" />
      <Navbar />

      {/* Hero */}
      <section className="relative pt-32 pb-12 overflow-hidden">
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top_left,rgba(220,38,38,0.12),transparent_55%)]" />
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_bottom_right,rgba(37,99,235,0.1),transparent_55%)]" />
        <div className="relative max-w-7xl mx-auto px-4">
          <motion.div initial={{opacity:0,y:24}} animate={{opacity:1,y:0}} transition={{duration:0.6}}>
            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-red-500/15 border border-red-500/30 text-red-400 text-xs font-semibold uppercase tracking-widest mb-4">
              <Tag className="w-3.5 h-3.5" /> Official Hilhi Gear
            </div>
            <h1 className="text-5xl sm:text-6xl font-black text-white leading-tight mb-3">
              Rep Your <span className="text-gradient-red">Team</span>
            </h1>
            <p className="text-gray-400 text-lg max-w-xl">
              Pick your items and sizes, then pay securely with your card — all right here.
            </p>
          </motion.div>
        </div>
      </section>

      <section className="max-w-7xl mx-auto px-4 pb-24">

        {/* ── ORDER COMPLETE ── */}
        {step === "done" ? (
          <motion.div initial={{opacity:0,scale:0.95}} animate={{opacity:1,scale:1}}
            className="max-w-lg mx-auto glass rounded-3xl border border-green-500/30 text-center p-10">
            <div className="w-20 h-20 rounded-full bg-green-500/20 flex items-center justify-center mx-auto mb-6">
              <CheckCircle className="w-10 h-10 text-green-400" />
            </div>
            <h2 className="text-3xl font-black text-white mb-3">Payment Successful!</h2>
            <p className="text-gray-400 mb-2">Your order is confirmed. A receipt has been sent to:</p>
            <p className="text-blue-400 font-bold text-lg mb-6">{email}</p>
            {paymentId && <p className="text-gray-600 text-xs mb-6">Reference: {paymentId}</p>}
            <div className="bg-white/5 border border-white/10 rounded-xl p-4 mb-6 text-left">
              <p className="text-gray-500 text-xs font-semibold uppercase tracking-wider mb-2">What&apos;s next</p>
              <ul className="text-gray-400 text-sm space-y-1">
                <li>📧 Receipt emailed to you</li>
                <li>🏀 Admin notified — your gear will be ready for pickup</li>
                <li>📞 Questions? Call 971-563-0552</li>
              </ul>
            </div>
            <button onClick={resetAll}
              className="px-8 py-3 bg-blue-600 hover:bg-blue-500 text-white font-bold rounded-xl transition-all shadow-lg shadow-blue-500/20">
              Shop More Gear
            </button>
          </motion.div>
        ) : (

          <div className="flex flex-col lg:flex-row gap-8">

            {/* ── Product grid ── */}
            <div className="flex-1 min-w-0">
              {onSale && (
                <div className="mb-5 rounded-2xl border border-emerald-500/40 bg-emerald-500/10 px-5 py-4">
                  <div className="text-emerald-300 font-black text-lg">{sale.saleLabel || "SALE"}: {sale.salePercent}% off all merchandise</div>
                  {sale.saleEnds && <div className="text-emerald-200/80 text-sm">Sale runs through {new Date(sale.saleEnds + "T12:00:00").toLocaleDateString("en-US", { month: "long", day: "numeric" })}. Prices shown already include the discount.</div>}
                </div>
              )}
              {build.enabled !== false && stock && (
                <MerchBuilder build={build} rows={stockRows} eff={eff} onSale={onSale} onAdd={addBuild}
                  inCart={(rowId, size) => cart.filter(i => i.color === rowId && i.size === size).reduce((n, i) => n + i.qty, 0)} />
              )}
              <div className="flex flex-wrap gap-2 mb-8">
                {CATS.map(c => (
                  <button key={c.key} onClick={() => setCat(c.key)}
                    className={`px-4 py-2 rounded-xl text-sm font-semibold transition-all ${
                      cat === c.key
                        ? "bg-blue-600 text-white shadow-lg shadow-blue-500/30"
                        : "glass border border-white/15 text-gray-400 hover:text-white hover:border-white/30"
                    }`}>
                    {c.label}
                  </button>
                ))}
                <button onClick={() => setSortNew(v => !v)} aria-pressed={sortNew}
                  className={`ml-auto px-4 py-2 rounded-xl text-sm font-semibold transition-all ${
                    sortNew
                      ? "bg-emerald-600 text-white shadow-lg shadow-emerald-500/30"
                      : "glass border border-white/15 text-gray-400 hover:text-white hover:border-white/30"
                  }`}>
                  Sort: {sortNew ? "Newest first" : "Featured"}
                </button>
              </div>
              {cat === "new" && filtered.length === 0 && <p className="text-gray-400 text-sm mb-6">No new items right now. Check back soon!</p>}

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
                <AnimatePresence mode="popLayout">
                  {filtered.map((p, i) => {
                    const sel = sizes[p.id];
                    const req = sel === "__REQUIRED__";
                    const tracked = isTracked(p);
                    const selColor = tracked ? colors[p.id] : undefined;
                    const colorReq = selColor === "__REQUIRED__";
                    const logoT = isLogoTracked(p.id);
                    const sv = hasStockVar(p);
                    const allGone = (sv && p.variants!.every(v => { const sid = stockOfVar(p, v.color); return !!sid && colorLeft(sid) <= 0; })) || (tracked && hoodieRows.every(r => colorLeft(r.id) <= 0)) || (logoT && (p.variants && p.variants.length ? p.variants.map(v => v.color) : [""]).every(v => logoVariantLeft(p.id, v) <= 0));
                    const hasVar = !!(p.variants && p.variants.length);
                    const selVar = hasVar ? p.variants!.find(v => v.color === vsel[p.id]) : undefined;
                    const varReq = vsel[p.id] === "__REQUIRED__";
                    const chosenVar = vsel[p.id] && vsel[p.id] !== "__REQUIRED__" ? vsel[p.id] : undefined;
                    const selStock = sv ? stockOfVar(p, chosenVar) : undefined;
                    const comboGone = (sv && !!selStock && !!sel && sel !== "__REQUIRED__" && leftOf(selStock, sel) <= 0) || (tracked && !!selColor && !colorReq && !!sel && sel !== "__REQUIRED__" && leftOf(selColor, sel) <= 0) || (logoT && (!hasVar || !!chosenVar) && logoLeft(p.id, chosenVar) <= 0);
                    return (
                      <motion.div key={p.id} layout
                        initial={{opacity:0,scale:0.95}} animate={{opacity:1,scale:1}} exit={{opacity:0,scale:0.95}}
                        transition={{duration:0.3, delay:i*0.04}}
                        className="glass rounded-2xl overflow-hidden border border-white/10 hover:border-blue-500/40 transition-all duration-300 flex flex-col">
                        <div className="relative bg-white/95 aspect-square p-3 flex items-center justify-center">
                          {p.isNew && <span className="absolute top-2 left-2 z-10 px-2 py-0.5 rounded-md bg-emerald-600 text-white text-[10px] font-black tracking-wider">NEW</span>}
                          <img src={selVar?.imageUrl || p.imageUrl} alt={selVar ? `${p.name} - ${selVar.label}` : p.name} className="w-full h-full object-contain" />
                        </div>
                        <div className="p-3 flex flex-col gap-2 flex-1">
                          <div className="text-white font-bold text-xs leading-snug line-clamp-2">{p.name}</div>
                          {onSale ? (
                            <div className="flex flex-wrap items-baseline gap-2">
                              <span className="text-emerald-400 font-black text-base">${eff(p.price).toFixed(2)}</span>
                              <span className="text-gray-500 text-xs line-through">${p.price}</span>
                              <span className="text-[10px] font-black text-emerald-300 bg-emerald-500/15 px-1.5 py-0.5 rounded">{sale.salePercent}% OFF</span>
                            </div>
                          ) : (
                            <div className="text-blue-400 font-black text-base">${p.price}</div>
                          )}
                          {hasVar && (
                            <div>
                              <div className={`text-[10px] font-semibold mb-1.5 ${varReq ? "text-red-400" : "text-gray-500 uppercase tracking-wider"}`}>
                                {varReq ? "\u26A0 Please select a color" : "Color"}
                              </div>
                              <div className="flex flex-wrap gap-1">
                                {p.variants!.map(v => {
                                  const vsid = sv ? stockOfVar(p, v.color) : undefined;
                                  const vgone = !!vsid && colorLeft(vsid) <= 0;
                                  return (
                                    <button key={v.color} disabled={vgone} title={vgone ? "Not available" : v.label}
                                      onClick={() => { setVsel(x => ({ ...x, [p.id]: v.color })); if (vsid && sel && sel !== "__REQUIRED__" && leftOf(vsid, sel) <= 0) setSizes(s => { const n = {...s}; delete n[p.id]; return n; }); }}
                                      className={`px-2 py-0.5 rounded-md text-[10px] font-bold border transition-all ${
                                        vgone ? "border-white/10 text-gray-600 line-through cursor-not-allowed"
                                          : vsel[p.id] === v.color ? "bg-blue-600 border-blue-500 text-white" : "border-white/20 text-gray-400 hover:border-blue-400 hover:text-white"
                                      }`}>{v.label}{vgone ? " (not available)" : ""}</button>
                                  );
                                })}
                              </div>
                            </div>
                          )}
                          {tracked && (
                            <div>
                              <div className={`text-[10px] font-semibold mb-1.5 ${colorReq ? "text-red-400" : "text-gray-500 uppercase tracking-wider"}`}>
                                {colorReq ? "⚠ Please select a hoodie color" : "Hoodie color"}
                              </div>
                              <div className="flex flex-wrap gap-1">
                                {hoodieRows.map(r => {
                                  const gone = colorLeft(r.id) <= 0;
                                  return (
                                    <button key={r.id} disabled={gone} title={gone ? "Not available" : colorName(r.label)}
                                      onClick={() => {
                                        setColors(c => ({...c,[p.id]:r.id}));
                                        if (sel && sel !== "__REQUIRED__" && leftOf(r.id, sel) <= 0) setSizes(s => { const n = {...s}; delete n[p.id]; return n; });
                                      }}
                                      className={`px-2 py-0.5 rounded-md text-[10px] font-bold border transition-all ${
                                        gone ? "border-white/10 text-gray-600 line-through cursor-not-allowed"
                                          : selColor === r.id ? "bg-blue-600 border-blue-500 text-white"
                                          : "border-white/20 text-gray-400 hover:border-blue-400 hover:text-white"
                                      }`}>{colorName(r.label)}{gone ? " (not available)" : ""}</button>
                                  );
                                })}
                              </div>
                            </div>
                          )}
                          <div>
                            <div className={`text-[10px] font-semibold mb-1.5 ${req ? "text-red-400" : "text-gray-500 uppercase tracking-wider"}`}>
                              {req ? "⚠ Please select a size" : "Size"}
                            </div>
                            <div className="flex flex-wrap gap-1">
                              {((tracked || sv) ? HOODIE_SIZES : SIZES).map(sz => {
                                const gone = (tracked && (selColor && selColor !== "__REQUIRED__" ? leftOf(selColor, sz) <= 0 : sizeLeftAny(sz) <= 0))
                                  || (sv && (selStock ? leftOf(selStock, sz) <= 0 : p.variants!.every(v => { const sid = stockOfVar(p, v.color); return !sid || leftOf(sid, sz) <= 0; })));
                                return (
                                  <button key={sz} disabled={gone} title={gone ? "Not available" : sz} onClick={() => setSizes(s => ({...s,[p.id]:sz}))}
                                    className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold border transition-all ${
                                      gone ? "border-white/10 text-gray-600 line-through cursor-not-allowed"
                                        : sel === sz && sz !== "__REQUIRED__"
                                        ? "bg-blue-600 border-blue-500 text-white"
                                        : "border-white/20 text-gray-400 hover:border-blue-400 hover:text-white"
                                    }`}>{sz}</button>
                                );
                              })}
                            </div>
                            {(allGone || comboGone) && <div className="text-red-400 text-[11px] font-bold mt-1.5">Not available</div>}
                          </div>
                          <button onClick={() => addToCart(p)} disabled={allGone || comboGone}
                            className="mt-auto w-full py-2 bg-blue-600 hover:bg-blue-500 disabled:bg-gray-700 disabled:text-gray-400 disabled:cursor-not-allowed text-white font-bold text-xs rounded-xl transition-all hover:shadow-lg hover:shadow-blue-500/30 flex items-center justify-center gap-1.5">
                            <ShoppingCart className="w-3.5 h-3.5" /> {allGone || comboGone ? "Not available" : "Add to Cart"}
                          </button>
                        </div>
                      </motion.div>
                    );
                  })}
                </AnimatePresence>
              </div>
            </div>

            {/* ── Right sidebar ── */}
            <div className="lg:w-96 flex-shrink-0">
              <div className="lg:sticky lg:top-24 space-y-4">

                {/* Cart */}
                <div className="glass rounded-2xl border border-white/15 overflow-hidden">
                  <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <ShoppingCart className="w-4 h-4 text-blue-400" />
                      <span className="font-bold text-white text-sm">Your Cart</span>
                    </div>
                    {cartCount > 0 && <span className="bg-blue-600 text-white text-xs font-black px-2 py-0.5 rounded-full">{cartCount}</span>}
                  </div>
                  {cart.length === 0 ? (
                    <div className="px-5 py-8 text-center text-gray-500 text-sm">No items yet — add gear from the left!</div>
                  ) : (
                    <div className="divide-y divide-white/5">
                      {cart.map(item => (
                        <div key={`${item.productId}__${item.size}__${item.color || ""}__${item.variant || ""}`} className="px-4 py-3 flex items-start gap-3">
                          <div className="w-12 h-12 rounded-lg bg-white/90 flex-shrink-0 overflow-hidden">
                            <img src={item.imageUrl} alt={item.name} className="w-full h-full object-contain p-1" />
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="text-white text-xs font-semibold leading-tight line-clamp-2">{item.name}</div>
                            <div className="text-gray-500 text-[10px] mt-0.5">{(item.colorLabel || item.variantLabel) ? <>Color: <span className="text-blue-400 font-bold">{item.colorLabel || item.variantLabel}</span> &middot; </> : null}Size: <span className="text-blue-400 font-bold">{item.size}</span></div>
                            <div className="flex items-center gap-2 mt-1.5">
                              <button onClick={() => updateQty(item.productId,item.size,item.color,-1,item.variant)}
                                className="w-6 h-6 rounded-lg bg-white/10 hover:bg-white/20 flex items-center justify-center transition-colors">
                                {item.qty===1 ? <Trash2 className="w-3 h-3 text-red-400"/> : <Minus className="w-3 h-3 text-gray-400"/>}
                              </button>
                              <span className="text-white font-bold text-sm w-4 text-center">{item.qty}</span>
                              <button onClick={() => updateQty(item.productId,item.size,item.color,1,item.variant)}
                                className="w-6 h-6 rounded-lg bg-white/10 hover:bg-white/20 flex items-center justify-center transition-colors">
                                <Plus className="w-3 h-3 text-gray-400"/>
                              </button>
                            </div>
                          </div>
                          <div className="text-blue-400 font-black text-sm flex-shrink-0">${(eff(item.price)*item.qty).toFixed(2)}</div>
                        </div>
                      ))}
                      <div className="px-5 pt-3 pb-1 flex items-center justify-between">
                        <span className="text-gray-500 text-xs font-semibold">Subtotal</span>
                        <span className="text-gray-400 text-xs">${subtotal.toFixed(2)}</span>
                      </div>
                      <div className="px-5 pb-3 flex items-center justify-between">
                        <span className="text-gray-500 text-xs font-semibold">Service fee (3%)</span>
                        <span className="text-gray-400 text-xs">${fee.toFixed(2)}</span>
                      </div>
                      <div className="px-5 py-4 bg-white/5 border-t border-white/10 flex items-center justify-between">
                        <span className="text-gray-400 text-sm font-semibold">Order Total</span>
                        <span className="text-white font-black text-2xl">${total.toFixed(2)}</span>
                      </div>
                    </div>
                  )}
                </div>

                {/* Checkout panels */}
                {cart.length > 0 && (
                  <AnimatePresence mode="wait">

                    {step === "browse" && (
                      <motion.button key="go" initial={{opacity:0,y:8}} animate={{opacity:1,y:0}} exit={{opacity:0,y:-8}}
                        onClick={() => setStep("contact")}
                        className="w-full py-4 bg-gradient-to-r from-[#006aff] to-[#00aaff] hover:brightness-110 text-white font-black rounded-2xl transition-all shadow-lg shadow-blue-500/30 flex items-center justify-center gap-2 text-base">
                        <CreditCard className="w-5 h-5" /> Proceed to Checkout <ChevronRight className="w-5 h-5" />
                      </motion.button>
                    )}

                    {step === "contact" && (
                      <motion.form key="contact" initial={{opacity:0,y:8}} animate={{opacity:1,y:0}} exit={{opacity:0,y:-8}}
                        onSubmit={handleContactNext}
                        className="glass rounded-2xl border border-white/15 overflow-hidden">
                        <div className="px-5 py-4 border-b border-white/10">
                          <h3 className="text-white font-bold text-sm flex items-center gap-2">
                            <CreditCard className="w-4 h-4 text-blue-400" /> Your Contact Info
                          </h3>
                          <p className="text-gray-500 text-xs mt-0.5">Step 1 of 2 — for your receipt.</p>
                        </div>
                        <div className="px-5 py-4 space-y-3">
                          {[
                            { label:"Full Name", value:name, set:setName, type:"text",  required:true,  ph:"Jane Smith" },
                            { label:"Email",     value:email,set:setEmail,type:"email", required:true,  ph:"jane@example.com" },
                            { label:"Phone",     value:phone,set:setPhone,type:"tel",   required:false, ph:"503-555-0100" },
                          ].map(f => (
                            <div key={f.label}>
                              <label className="block text-gray-400 text-xs font-semibold mb-1">
                                {f.label}{f.required && <span className="text-red-400"> *</span>}
                              </label>
                              <input required={f.required} type={f.type} value={f.value}
                                onChange={e => f.set(e.target.value)} placeholder={f.ph}
                                className="w-full px-3 py-2.5 rounded-xl bg-white/5 border border-white/15 text-white placeholder-gray-600 text-sm focus:outline-none focus:border-blue-500 transition-colors" />
                            </div>
                          ))}
                          <div>
                            <label className="block text-gray-400 text-xs font-semibold mb-1">
                              Athlete Name{team !== NO_TEAM && <span className="text-red-400"> *</span>}
                            </label>
                            <input required={team !== NO_TEAM} type="text" value={athlete} onChange={e => setAthlete(e.target.value)}
                              placeholder="First and last name of the player"
                              className="w-full px-3 py-2.5 rounded-xl bg-white/5 border border-white/15 text-white placeholder-gray-600 text-sm focus:outline-none focus:border-blue-500 transition-colors" />
                          </div>
                          <div>
                            <label className="block text-gray-400 text-xs font-semibold mb-1">
                              Team <span className="text-red-400">*</span>
                            </label>
                            <select required value={team} onChange={e => setTeam(e.target.value)}
                              className="w-full px-3 py-2.5 rounded-xl bg-gray-900 border border-white/15 text-white text-sm focus:outline-none focus:border-blue-500 transition-colors">
                              <option value="">Select the athlete&apos;s team…</option>
                              {MERCH_TEAMS.map(t => <option key={t} value={t}>{t}</option>)}
                              <option value={NO_TEAM}>{NO_TEAM}</option>
                            </select>
                          </div>
                          <div>
                            <label className="block text-gray-400 text-xs font-semibold mb-1">Notes</label>
                            <textarea rows={2} value={notes} onChange={e => setNotes(e.target.value)}
                              placeholder="Questions, pickup preference…"
                              className="w-full px-3 py-2.5 rounded-xl bg-white/5 border border-white/15 text-white placeholder-gray-600 text-sm focus:outline-none focus:border-blue-500 transition-colors resize-none" />
                          </div>
                          <button type="submit"
                            className="w-full py-3.5 bg-gradient-to-r from-[#006aff] to-[#00aaff] hover:brightness-110 text-white font-black rounded-xl transition-all shadow-lg shadow-blue-500/20 flex items-center justify-center gap-2">
                            Continue to Payment <ChevronRight className="w-4 h-4" />
                          </button>
                          <button type="button" onClick={() => setStep("browse")}
                            className="w-full text-gray-500 hover:text-gray-300 text-xs transition-colors flex items-center justify-center gap-1">
                            <ArrowLeft className="w-3 h-3" /> Back to cart
                          </button>
                        </div>
                      </motion.form>
                    )}

                    {step === "pay" && (
                      <motion.div key="pay" initial={{opacity:0,y:8}} animate={{opacity:1,y:0}} exit={{opacity:0,y:-8}}
                        className="glass rounded-2xl border border-white/15 overflow-hidden">
                        <div className="px-5 py-4 border-b border-white/10">
                          <h3 className="text-white font-bold text-sm flex items-center gap-2">
                            <Lock className="w-4 h-4 text-green-400" /> Secure Card Payment
                          </h3>
                          <p className="text-gray-500 text-xs mt-0.5">Step 2 of 2 — card details are encrypted by Square.</p>
                        </div>
                        <div className="px-5 py-4 space-y-4">

                          {/* Amount */}
                          <div className="bg-blue-600/10 border border-blue-500/20 rounded-xl px-4 py-3 space-y-1.5">
                            <div className="flex items-center justify-between text-xs">
                              <span className="text-blue-300/70">Subtotal</span>
                              <span className="text-gray-300">${subtotal.toFixed(2)}</span>
                            </div>
                            {appliedVoucher ? (
                              <div className="flex items-center justify-between text-xs">
                                <span className="text-green-400/80">Promo ({appliedVoucher.code})</span>
                                <span className="text-green-400">-${appliedVoucher.discountAmount.toFixed(2)}</span>
                              </div>
                            ) : (
                              <div className="flex items-center justify-between text-xs">
                                <span className="text-blue-300/70">Service fee (3%)</span>
                                <span className="text-gray-300">${fee.toFixed(2)}</span>
                              </div>
                            )}
                            <div className="flex items-center justify-between pt-1 border-t border-blue-500/20">
                              <span className="text-blue-300 text-sm font-semibold">Total due</span>
                              <span className="text-white font-black text-2xl">${total.toFixed(2)}</span>
                            </div>
                          </div>

                          {/* Promo / voucher code */}
                          <VoucherInput
                            event="merch"
                            subtotal={subtotal}
                            onApply={setAppliedVoucher}
                            applied={appliedVoucher}
                          />

                          {/* Card form — hidden entirely when a voucher covers the full order */}
                          {total > 0 && (
                          <>
                          {squareError ? (
                            <div className="space-y-3">
                              <div className="bg-red-500/10 border border-red-500/20 rounded-xl px-4 py-3">
                                <p className="text-red-400 text-sm">{squareError}</p>
                              </div>
                              <button onClick={() => { setSquareError(""); setRetryCount(c => c + 1); }}
                                className="w-full py-2.5 border border-white/20 text-gray-300 hover:text-white hover:border-white/40 text-sm font-semibold rounded-xl transition-all">
                                ↻ Retry Payment Form
                              </button>
                            </div>
                          ) : (
                            <div className="relative rounded-xl overflow-hidden">
                              {cardLoading && (
                                <div className="absolute inset-0 bg-white flex items-center justify-center rounded-xl z-10 min-h-[120px]">
                                  <Loader2 className="w-5 h-5 animate-spin text-blue-500 mr-2" />
                                  <span className="text-gray-500 text-sm">Loading card form…</span>
                                </div>
                              )}
                              {/* Square injects its iframe card form into this div */}
                              <div id="sq-card-container" className="bg-white rounded-xl p-4 min-h-[120px]" />
                            </div>
                          )}
                          </>
                          )}

                          {paymentError && (
                            <div className="bg-red-500/10 border border-red-500/20 rounded-xl px-4 py-3">
                              <p className="text-red-400 text-sm">{paymentError}</p>
                            </div>
                          )}

                          <button onClick={handlePay}
                            disabled={paying || (total > 0 && (cardLoading || !!squareError))}
                            className="w-full py-3.5 bg-gradient-to-r from-[#006aff] to-[#00aaff] hover:brightness-110 disabled:opacity-50 disabled:cursor-not-allowed text-white font-black rounded-xl transition-all shadow-lg shadow-blue-500/20 flex items-center justify-center gap-2">
                            {paying
                              ? <><Loader2 className="w-4 h-4 animate-spin" /> Processing…</>
                              : total === 0
                                ? <><CheckCircle className="w-4 h-4" /> Complete Free Order</>
                                : <><Lock className="w-4 h-4" /> Pay ${total.toFixed(2)} Securely</>
                            }
                          </button>

                          {total > 0 && (
                          <p className="text-gray-600 text-[11px] text-center flex items-center justify-center gap-1">
                            <Lock className="w-3 h-3" /> 256-bit encrypted · Powered by Square
                          </p>
                          )}

                          <button type="button" onClick={() => setStep("contact")}
                            className="w-full text-gray-500 hover:text-gray-300 text-xs transition-colors flex items-center justify-center gap-1">
                            <ArrowLeft className="w-3 h-3" /> Back
                          </button>
                        </div>
                      </motion.div>
                    )}

                  </AnimatePresence>
                )}

                {/* Trust badges */}
                {(step === "browse" || step === "contact") && cart.length > 0 && (
                  <div className="glass rounded-2xl border border-white/10 px-5 py-4">
                    <div className="grid grid-cols-3 gap-3 text-center">
                      {[
                        { icon:"🔒", label:"Encrypted",  sub:"Card secured" },
                        { icon:"📧", label:"Receipt",    sub:"Emailed to you" },
                        { icon:"🏀", label:"Official",   sub:"Hilhi gear" },
                      ].map(b => (
                        <div key={b.label}>
                          <div className="text-2xl mb-1">{b.icon}</div>
                          <div className="text-white text-xs font-bold">{b.label}</div>
                          <div className="text-gray-500 text-[10px]">{b.sub}</div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

              </div>
            </div>
          </div>
        )}
      </section>

      <Footer />
    </main>
  );
}
