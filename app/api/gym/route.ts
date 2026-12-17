import { NextRequest, NextResponse } from "next/server";
import { getGym, saveGym, passwordOk, publicView, claimKey, cellTeam, todayPT, CELLS, UNAVAILABLE } from "@/lib/gym";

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
  const idx = Number(body.idx);
  if (!Number.isInteger(idx) || idx < 0 || idx >= CELLS) return NextResponse.json({ error: "Unknown spot." }, { status: 400 });

  // Always re-read just before writing so two coaches choosing at once keep each other's spots.
  const fresh = await getGym();
  const day = fresh.days.find(x => x.date === date && !x.event);
  if (!day) return NextResponse.json({ error: "Unknown date.", ...publicView(fresh) }, { status: 400 });
  if (date < todayPT()) return NextResponse.json({ error: "That date has already passed.", ...publicView(fresh) }, { status: 400 });
  const key = claimKey(date, idx);
  const fail = (msg: string, status: number) => NextResponse.json({ error: msg, ...publicView(fresh) }, { status });

  if (body.action === "claim") {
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
  return NextResponse.json(publicView(fresh), { headers: { "Cache-Control": "no-store" } });
}
