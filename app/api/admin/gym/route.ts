import { NextRequest, NextResponse } from "next/server";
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
  const teamNames = new Set(d.teams.map(t => t.name));

  if (body.action === "settings") {
    d.enabled  = !!body.enabled;
    if (body.coachEdit !== undefined) d.coachEdit = !!body.coachEdit;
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
  } else if (body.action === "tournament") {
    const pick = (o: Record<string, unknown> | undefined) => ({ text: String(o?.text ?? ""), start: String(o?.start ?? ""), end: String(o?.end ?? "") });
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
  return NextResponse.json(d, { headers: { "Cache-Control": "no-store" } });
}
