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
  // Merge into what is stored instead of replacing it: saving one section (or a partial save) must never
  // wipe the other sections back to their defaults. Object sections merge field by field; lists and
  // plain values are replaced.
  const current = await getContent() as unknown as Record<string, unknown>;
  const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
  const next: Record<string, unknown> = { ...current };
  for (const [k, v] of Object.entries(body)) next[k] = isObj(v) && isObj(current[k]) ? { ...current[k] as Record<string, unknown>, ...v } : v;
  await saveContent(next as unknown as Parameters<typeof saveContent>[0]);
  return NextResponse.json({ success: true });
}
