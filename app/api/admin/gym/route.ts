import { NextRequest, NextResponse } from "next/server";
import { notifyChange, snap } from "@/lib/gym-notify";
import { emailConfigured, sendEmail, ADMIN_COPY_EMAIL } from "@/lib/raffle-email";
import { getGym, saveGym, slotsFor, isDate, editEvents, applyTournament, isGymDay, CELLS, UNAVAILABLE, type GymData } from "@/lib/gym";

export const dynamic = "force-dynamic";

const isAdmin = (r: NextRequest) => r.nextUrl.searchParams.get("key") === (process.env.ADMIN_PASSWORD ?? "hilhi-admin");
const bad = (m: string) => NextResponse.json({ error: m }, { status: 400 });

/** Coach claims only make sense on spots that are still open in the schedule. */
function dropStaleClaims(d: GymData) {
  const keep: Record<string, string> = {};
  for (const [k, team] of Object.entries(d.claims)) {
    const [date, i] = k.split("|");
    const day = d.days.find(x => x.date === date && isGymDay(x));
    if (day && day.cells[Number(i)] === "") keep[k] = team;
  }
  d.claims = keep;
}

export async function GET(req: NextRequest) {
  if (!isAdmin(req)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  return NextResponse.json(await getGym(), { headers: { "Cache-Control": "no-store" } });
}

export async function POST(req: NextRequest) {
  if (!isAdmin(req)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const body = await req.json().catch(() => ({}));
  const d = await getGym();
  const before = snap(d);
  const teamNames = new Set(d.teams.map(t => t.name));

  if (body.action === "settings") {
    d.enabled  = !!body.enabled;
    if (body.coachEdit !== undefined) d.coachEdit = !!body.coachEdit;
    if (body.notify !== undefined) d.notify = !!body.notify;
    d.password = String(body.password ?? "").trim().slice(0, 80);
    d.title    = String(body.title ?? d.title).slice(0, 120);
    d.intro    = String(body.intro ?? d.intro).slice(0, 600);
  } else if (body.action === "setDay") {
    const day = d.days.find(x => x.date === String(body.date || "") && isGymDay(x));
    if (!day) return bad("Unknown date.");
    const cells = body.cells;
    if (!Array.isArray(cells) || cells.length !== CELLS || !cells.every((c: unknown) => typeof c === "string" && (c === "" || c === UNAVAILABLE || teamNames.has(c)))) return bad("Bad schedule.");
    day.cells = cells as string[];
    dropStaleClaims(d);
  } else if (body.action === "addDay") {
    const date = body.date;
    if (!isDate(date)) return bad("Please pick a date.");
    const event = String(body.event ?? "").trim().slice(0, 80);
    if (event) {
      // A tournament or game goes on any date, including one that already has gym spots.
      const err = editEvents(d, date, "add", -1, event);
      if (err) return bad(err);
    } else {
      const ex = d.days.find(x => x.date === date);
      if (ex && isGymDay(ex)) return bad("That date is already on the schedule.");
      if (ex) { ex.slots = slotsFor(date); ex.cells = Array(CELLS).fill(UNAVAILABLE); }
      else d.days.push({ date, slots: slotsFor(date), cells: Array(CELLS).fill(UNAVAILABLE) });
      d.days.sort((a, b) => a.date.localeCompare(b.date));
    }
  } else if (body.action === "removeDay") {
    const date = String(body.date || "");
    if (!d.days.some(x => x.date === date)) return bad("Unknown date.");
    d.days = d.days.filter(x => x.date !== date);
    dropStaleClaims(d);
  } else if (body.action === "coaches") {
    const list = Array.isArray(body.coaches) ? body.coaches : null;
    if (!list || list.length > 30) return bad("Please send a list of coaches (30 at most).");
    const out: { name: string; email: string }[] = [];
    for (const c of list as { name?: unknown; email?: unknown }[]) {
      const nm = String(c?.name ?? "").replace(/[<>]/g, "").trim().slice(0, 60);
      const em = String(c?.email ?? "").trim().toLowerCase().slice(0, 120);
      if (!nm && !em) continue;
      if (!/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(em)) return bad(`"${em || nm}" is not a valid email address.`);
      if (out.some(x => x.email === em)) continue;
      out.push({ name: nm || em, email: em });
    }
    d.coaches = out;
  } else if (body.action === "notifyTest") {
    // Sends a sample change email to the club inbox only (never to the coaches).
    if (!emailConfigured()) return NextResponse.json({ ...d, test: { configured: false, sent: false } }, { headers: { "Cache-Control": "no-store" } });
    let sent = true;
    try { await sendEmail(ADMIN_COPY_EMAIL, "TEST: Gym schedule updated", (await import("@/lib/gym-notify")).changeEmailHtml(["Fri, Jan 22 \u00b7 Rosedale \u00b7 6:00pm-7:25pm: Open \u2192 8th-A Boys"], "the admin", "This is a test of the coach change email. It was sent only to this inbox, not to the coaches. A real change looks like this:")); } catch { sent = false; }
    return NextResponse.json({ ...d, test: { configured: true, sent } }, { headers: { "Cache-Control": "no-store" } });
  } else if (body.action === "tournament") {
    const pick = (o: Record<string, unknown> | undefined) => ({ text: String(o?.text ?? ""), start: String(o?.start ?? ""), end: String(o?.end ?? ""), teams: Array.isArray(o?.teams) ? (o!.teams as unknown[]).map(String) : [] });
    const op = body.op === "edit" ? "edit" : body.op === "remove" ? "remove" : "add";
    const err = applyTournament(d, op, pick(body), body.old ? pick(body.old) : null);
    if (err) return bad(err);
  } else if (body.action === "event") {
    const op = body.op === "edit" ? "edit" : body.op === "remove" ? "remove" : "add";
    const err = editEvents(d, String(body.date || ""), op, Number(body.index), String(body.text ?? ""));
    if (err) return bad(err);
  } else if (body.action === "releaseClaim") {
    const rest = { ...d.claims }; delete rest[`${String(body.date || "")}|${Number(body.idx)}`];
    d.claims = rest;
  } else if (body.action === "clearClaims") {
    d.claims = {};
  } else {
    return bad("Unknown action");
  }
  await saveGym(d);
  await notifyChange(before, d, "the admin");
  return NextResponse.json(d, { headers: { "Cache-Control": "no-store" } });
}
