// Emails the coaches when the gym schedule changes. Compares the schedule before and after a save and
// sends one email listing what changed (to the club inbox, with the coaches on Bcc so their addresses stay private).

import { cellTeam, eventsOf, isGymDay, UNAVAILABLE, type GymData, type GymDay } from "@/lib/gym";
import { sendEmail, escapeHtml, ADMIN_COPY_EMAIL } from "@/lib/raffle-email";

export const snap = <T,>(d: T): T => JSON.parse(JSON.stringify(d));

const label = (date: string) => new Date(date + "T12:00:00").toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
const name = (v: string) => (v === UNAVAILABLE ? "Not available" : v === "" ? "Open" : v);
const MAX_LINES = 40;
/** Event names with the teams that go, e.g. Spring Classic (6th Boys, 7th Boys). */
const labelsOf = (day: GymDay) => eventsOf(day).map(e => { const t = day.evTeams?.[e]; return t && t.length ? `${e} (${t.join(", ")})` : e; });

/** Plain-language lines describing every difference between two versions of the schedule. */
export function diffSchedule(before: GymData, after: GymData): string[] {
  const out: string[] = [];
  const dates = [...new Set([...before.days.map(d => d.date), ...after.days.map(d => d.date)])].sort();
  for (const date of dates) {
    const b = before.days.find(x => x.date === date);
    const a = after.days.find(x => x.date === date);
    if (!b && a) {
      if (isGymDay(a)) out.push(`${label(date)}: gym day added`);
      for (const e of labelsOf(a)) out.push(`${label(date)}: added "${e}"`);
      continue;
    }
    if (b && !a) {
      if (isGymDay(b)) out.push(`${label(date)}: gym day removed`);
      for (const e of labelsOf(b)) out.push(`${label(date)}: removed "${e}"`);
      continue;
    }
    if (!a || !b) continue;
    const bg = isGymDay(b), ag = isGymDay(a);
    if (bg && ag) {
      for (let i = 0; i < 10; i++) {
        const x = cellTeam(before, b as GymDay, i), y = cellTeam(after, a as GymDay, i);
        if (x !== y) out.push(`${label(date)} · ${after.gyms[Math.floor(i / 2)]} · ${a.slots[i % 2]}: ${name(x)} → ${name(y)}`);
      }
    } else if (bg !== ag) {
      out.push(`${label(date)}: gym spots ${ag ? "added" : "removed"}`);
    }
    const be = labelsOf(b), ae = labelsOf(a);
    for (const e of ae) if (!be.includes(e)) out.push(`${label(date)}: added "${e}"`);
    for (const e of be) if (!ae.includes(e)) out.push(`${label(date)}: removed "${e}"`);
  }
  return out;
}

export function changeEmailHtml(lines: string[], by: string, intro?: string): string {
  const shown = lines.slice(0, MAX_LINES);
  const more = lines.length - shown.length;
  return `<!doctype html><html><body style="margin:0;background:#f3f5f9;font-family:Arial,Helvetica,sans-serif;color:#1b2333">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background:#fff;border-radius:12px;overflow:hidden">
<tr><td style="background:#102c59;color:#fff;padding:18px 24px"><div style="font-size:12px;letter-spacing:2px;color:#8fb4ff;font-weight:bold">HILHI YOUTH BASKETBALL</div><div style="font-size:20px;font-weight:bold;margin-top:4px">Gym schedule updated</div></td></tr>
<tr><td style="padding:20px 24px;font-size:15px;line-height:1.5">
<p style="margin:0 0 12px">${intro ? escapeHtml(intro) : `The youth gym schedule was changed by <strong>${escapeHtml(by)}</strong>. Here is what changed:`}</p>
<ul style="margin:0 0 14px;padding-left:20px">${shown.map(l => `<li style="margin:4px 0">${escapeHtml(l)}</li>`).join("")}${more > 0 ? `<li style="margin:4px 0">...and ${more} more</li>` : ""}</ul>
<p style="margin:0 0 16px"><a href="https://www.hilhiyouthbbx.com/gym-schedule" style="background:#006aff;color:#fff;text-decoration:none;padding:10px 18px;border-radius:8px;font-weight:bold;display:inline-block">Open the gym schedule</a></p>
<p style="margin:0;font-size:12px;color:#6b7690">You get this because you coach a Hilhi youth team. If a change looks wrong, reply to this email.</p>
</td></tr></table></td></tr></table></body></html>`;
}

/** Sends the change email if anything changed and notifications are on. Never throws: the schedule is already saved. */
export async function notifyChange(before: GymData, after: GymData, by: string): Promise<void> {
  try {
    if (after.notify === false) return;
    const lines = diffSchedule(before, after);
    if (!lines.length) return;
    const bcc = (after.coaches || []).map(c => c.email).filter(Boolean);
    const subject = `Gym schedule updated (${lines.length} change${lines.length > 1 ? "s" : ""})`;
    await sendEmail(ADMIN_COPY_EMAIL, subject, changeEmailHtml(lines, by), bcc);
  } catch { /* the change is saved; a failed email must not undo it */ }
}
