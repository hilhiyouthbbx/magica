// Shared by the gym schedule page and its admin screen (no server code here).

export interface Run { text: string; start: string; end: string; teams: string[] }

const nextDay = (a: string) => new Date(Date.parse(a + "T12:00:00Z") + 86400000).toISOString().slice(0, 10);

/** Every tournament or game on the schedule as one entry with its first and last date.
 *  The same text on back-to-back dates is one tournament (for example Friday to Sunday). */
export function tournamentRuns(days: { date: string; event?: string; events?: string[]; evTeams?: Record<string, string[]> }[]): Run[] {
  // The same name with different teams is a different entry, so each group is keyed by name and teams.
  const by = new Map<string, { text: string; teams: string[]; dates: string[] }>();
  for (const d of days) {
    for (const t of [...(d.event ? [d.event] : []), ...(d.events || [])]) {
      const teams = d.evTeams?.[t] || [];
      const k = `${t}\u0000${teams.join(",")}`;
      const g = by.get(k) || { text: t, teams, dates: [] };
      g.dates.push(d.date);
      by.set(k, g);
    }
  }
  const out: Run[] = [];
  for (const { text, teams, dates } of by.values()) {
    const s = [...new Set(dates)].sort();
    let start = s[0], prev = s[0];
    for (const x of s.slice(1)) {
      if (x === nextDay(prev)) { prev = x; continue; }
      out.push({ text, start, end: prev, teams });
      start = x; prev = x;
    }
    out.push({ text, start, end: prev, teams });
  }
  return out.sort((a, b) => a.start.localeCompare(b.start) || a.text.localeCompare(b.text));
}
