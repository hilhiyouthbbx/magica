import { NextRequest, NextResponse } from "next/server";
import { notifyChange, snap } from "@/lib/gym-notify";
import { getGym, saveGym, passwordOk, publicView, claimKey, cellTeam, todayPT, editEvents, applyTournament, isGymDay, CELLS, UNAVAILABLE } from "@/lib/gym";

export const dynamic = "force-dynamic";

// Coaches: the password goes in the "x-gym-password" header (GET) or the body (POST).
const closed = () => NextResponse.json({ error: "closed" }, { status: 403 });
const wrong  = () => NextResponse.json({ error: "Incorrect password." }, { status: 401 });

export async function GET(req: NextRequest) {
  const d = await getGym();
  if (!d.enabled || !d.password.trim()) return closed();
  if (!passwordOk(d.password, req.headers.get("x-gym-password") || "")) return wrong();
  return NextResponse.json(publicView(d), { headers: { "Cache-Control": "no-store" } });
}

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const d = await getGym();
  if (!d.enabled || !d.password.trim()) return closed();
  if (!passwordOk(d.password, String(body.password || ""))) return wrong();

  const date = String(body.date || "");
  // Admin: add, change or remove a tournament that runs from a first day to a last day.
  if (body.action === "adminTournament") {
    if (String(body.adminKey || "") !== (process.env.ADMIN_PASSWORD ?? "hilhi-admin")) return NextResponse.json({ error: "The admin password is not right." }, { status: 401 });
    const cur = await getGym();
    const before = snap(cur);
    const pick = (o: Record<string, unknown> | undefined) => ({ text: String(o?.text ?? ""), start: String(o?.start ?? ""), end: String(o?.end ?? ""), teams: Array.isArray(o?.teams) ? (o!.teams as unknown[]).map(String) : [] });
    const op = body.op === "edit" ? "edit" : body.op === "remove" ? "remove" : "add";
    const err = applyTournament(cur, op, pick(body), body.old ? pick(body.old) : null);
    if (err) return NextResponse.json({ error: err, ...publicView(cur) }, { status: 400 });
    await saveGym(cur);
    await notifyChange(before, cur, "the admin");
    return NextResponse.json(publicView(cur), { headers: { "Cache-Control": "no-store" } });
  }

  // Admin: add, edit or remove a tournament or game on any date.
  if (body.action === "adminEvent") {
    if (String(body.adminKey || "") !== (process.env.ADMIN_PASSWORD ?? "hilhi-admin")) return NextResponse.json({ error: "The admin password is not right." }, { status: 401 });
    const cur = await getGym();
    const before = snap(cur);
    const op = body.op === "edit" ? "edit" : body.op === "remove" ? "remove" : "add";
    const err = editEvents(cur, date, op, Number(body.index), String(body.text ?? ""));
    if (err) return NextResponse.json({ error: err, ...publicView(cur) }, { status: 400 });
    await saveGym(cur);
    await notifyChange(before, cur, "the admin");
    return NextResponse.json(publicView(cur), { headers: { "Cache-Control": "no-store" } });
  }

  const idx = Number(body.idx);
  if (!Number.isInteger(idx) || idx < 0 || idx >= CELLS) return NextResponse.json({ error: "Unknown spot." }, { status: 400 });

  // Admin: change any spot, including ones assigned to a team or blacked out (past dates too).
  if (body.action === "adminSet") {
    if (String(body.adminKey || "") !== (process.env.ADMIN_PASSWORD ?? "hilhi-admin")) return NextResponse.json({ error: "The admin password is not right." }, { status: 401 });
    const cur = await getGym();
    const before = snap(cur);
    const target = cur.days.find(x => x.date === date && isGymDay(x));
    const value = String(body.team ?? "");
    if (!target) return NextResponse.json({ error: "Unknown date.", ...publicView(cur) }, { status: 400 });
    if (!(value === "" || value === UNAVAILABLE || cur.teams.some(t => t.name === value))) return NextResponse.json({ error: "Unknown team.", ...publicView(cur) }, { status: 400 });
    target.cells[idx] = value;
    const rest = { ...cur.claims }; delete rest[claimKey(date, idx)];
    cur.claims = rest;
    await saveGym(cur);
    await notifyChange(before, cur, "the admin");
    return NextResponse.json(publicView(cur), { headers: { "Cache-Control": "no-store" } });
  }

  // Always re-read just before writing so two coaches choosing at once keep each other's spots.
  const fresh = await getGym();
  const beforeFresh = snap(fresh);
  const day = fresh.days.find(x => x.date === date && isGymDay(x));
  if (!day) return NextResponse.json({ error: "Unknown date.", ...publicView(fresh) }, { status: 400 });
  if (date < todayPT()) return NextResponse.json({ error: "That date has already passed.", ...publicView(fresh) }, { status: 400 });
  const key = claimKey(date, idx);
  const fail = (msg: string, status: number) => NextResponse.json({ error: msg, ...publicView(fresh) }, { status });

  if (body.action === "coachSet") {
    // A coach changes any spot from its menu: Open, Not available or a team. The admin can turn this off.
    if (fresh.coachEdit === false) return fail("Changing spots is turned off. Ask the admin.", 403);
    const value = String(body.team ?? "");
    if (!(value === "" || value === UNAVAILABLE || fresh.teams.some(t => t.name === value))) return fail("Please choose a team.", 400);
    if (value !== "" && value !== UNAVAILABLE) {
      const slot = idx % 2;
      for (let g = 0; g < fresh.gyms.length; g++) {
        const other = g * 2 + slot;
        if (other !== idx && cellTeam(fresh, day, other) === value) return fail(`${value} already has ${fresh.gyms[g]} at that time.`, 409);
      }
    }
    day.cells[idx] = value;
    const rest = { ...fresh.claims }; delete rest[key];
    fresh.claims = rest;
  } else if (body.action === "claim") {
    const team = String(body.team || "");
    if (!fresh.teams.some(t => t.name === team)) return fail("Please choose a team.", 400);
    const base = day.cells[idx] ?? UNAVAILABLE;
    if (base === UNAVAILABLE) return fail("That spot is not available.", 409);
    if (cellTeam(fresh, day, idx)) return fail("That spot was just taken. Please pick another.", 409);
    // A team can only be in one gym at a time.
    const slot = idx % 2;
    for (let g = 0; g < fresh.gyms.length; g++) {
      const other = g * 2 + slot;
      if (other !== idx && cellTeam(fresh, day, other) === team) {
        return fail(`${team} already has ${fresh.gyms[g]} at that time.`, 409);
      }
    }
    fresh.claims = { ...fresh.claims, [key]: team };
  } else if (body.action === "release") {
    // Only a spot a coach took can be given back here; the original schedule is changed by the admin.
    if (!fresh.claims[key]) return fail("That spot was not taken from the open list.", 409);
    const rest = { ...fresh.claims }; delete rest[key];
    fresh.claims = rest;
  } else {
    return fail("Unknown action.", 400);
  }

  await saveGym(fresh);
  await notifyChange(beforeFresh, fresh, "a coach (from the schedule page)");
  return NextResponse.json(publicView(fresh), { headers: { "Cache-Control": "no-store" } });
}
