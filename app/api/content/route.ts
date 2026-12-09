import { NextRequest, NextResponse } from "next/server";
import { getContent, saveContent } from "@/lib/content";

export const dynamic = "force-dynamic";

const pw      = () => process.env.ADMIN_PASSWORD ?? "hilhi-admin";
const isAdmin = (r: NextRequest) => r.nextUrl.searchParams.get("key") === pw();

export async function GET() {
  return NextResponse.json(await getContent());
}

export async function POST(req: NextRequest) {
  if (!isAdmin(req)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const body = await req.json() as Record<string, unknown>;
  const expect = (body._expect && typeof body._expect === "object" ? body._expect : null) as Record<string, unknown> | null;
  delete body._expect;
  // Merge into what is stored instead of replacing it: saving one section (or a partial save) must never
  // wipe the other sections back to their defaults. Object sections merge field by field; lists and
  // plain values are replaced.
  const current = await getContent() as unknown as Record<string, unknown>;
  const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
  const next: Record<string, unknown> = { ...current };
  // Stale-page guard: the admin says which version of each section it loaded. If someone saved that section since
  // (another tab, phone or computer), refuse, so old data never overwrites newer changes.
  const revs: Record<string, number> = { ...((current._rev as Record<string, number> | undefined) ?? {}) };
  const keys = Object.keys(body);
  const stale = () => NextResponse.json({ error: "stale", message: "This page is out of date: the site was changed from another window or device. Reload and try again." }, { status: 409 });
  if (!expect && (keys.includes("merch") || keys.length > 3)) return stale();
  for (const k of keys) {
    if (expect && typeof expect[k] === "number" && expect[k] !== (revs[k] ?? 0)) return stale();
  }
  for (const k of keys) revs[k] = (revs[k] ?? 0) + 1;
  for (const [k, v] of Object.entries(body)) next[k] = isObj(v) && isObj(current[k]) ? { ...current[k] as Record<string, unknown>, ...v } : v;
  next._rev = revs;
  await saveContent(next as unknown as Parameters<typeof saveContent>[0]);
  return NextResponse.json({ success: true, rev: revs });
}
