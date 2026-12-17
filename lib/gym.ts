// Youth gym schedule: which team has which gym and time, which spots are open, and the coaches' password.
// Stored with the rest of the site data (Redis when configured, otherwise a local file).
// The schedule is only sent to a browser after the server has checked the coaches' password.

import fs from "fs";
import path from "path";
import { timingSafeEqual } from "crypto";

const FILE   = path.join(process.cwd(), "data", "gym.json");
const KV_KEY = "hilhi_gym";

const getRedisUrl   = () => process.env.KV_REST_API_URL   || process.env.UPSTASH_REDIS_REST_URL   || "";
const getRedisToken = () => process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || "";
const hasKV         = () => !!(getRedisUrl() && getRedisToken());

async function getRedis() {
  const { Redis } = await import("@upstash/redis");
  return new Redis({ url: getRedisUrl(), token: getRedisToken() });
}

export interface GymTeam { name: string; color: string; text: string }

/** One date. cells has 10 entries: gym 0 slot 0, gym 0 slot 1, gym 1 slot 0 ...
 *  "#" = not available (blacked out), "" = open, anything else = the team that has it. */
export interface GymDay { date: string; slots: string[]; cells: string[]; event?: string; events?: string[]; evTeams?: Record<string, string[]> }

export interface GymCoach { name: string; email: string }

export interface GymData {
  enabled:  boolean;
  notify:   boolean;                  // email the coaches when the schedule changes
  coaches:  GymCoach[];               // who gets the change emails (never sent to the browser)
  coachEdit: boolean;                 // coaches can change any spot from its menu (not only take open ones)
  password: string;                   // empty = page is closed until the admin sets one
  title:    string;
  intro:    string;
  teams:    GymTeam[];
  gyms:     string[];
  days:     GymDay[];
  claims:   Record<string, string>;   // "YYYY-MM-DD|<cell index>" -> team a coach took from an open spot
}

export const UNAVAILABLE = "#";
export const CELLS = 10;

export const GYMS = ["South Meadows Main", "South Meadows Back", "Rosedale", "Tamarack", "WL Henry"];

export const TEAMS: GymTeam[] = [
  { name: "3/4 Boys",       color: "#bf9000", text: "#ffffff" },
  { name: "5th Grade Boys", color: "#6aa84f", text: "#ffffff" },
  { name: "6th Boys",       color: "#6d9eeb", text: "#0b1220" },
  { name: "7th Boys",       color: "#00e5ff", text: "#06222a" },
  { name: "8th-A Boys",     color: "#e60000", text: "#ffffff" },
  { name: "8th-B Boys",     color: "#ff9900", text: "#1a1000" },
];

/** Time slots: the second slot starts at 7:20 on Mondays and Tuesdays and 7:25 on the other days. */
export function slotsFor(date: string): string[] {
  const dow = new Date(date + "T12:00:00Z").getUTCDay();
  return ["6:00pm-7:25pm", dow === 1 || dow === 2 ? "7:20pm-8:55pm" : "7:25pm-8:55pm"];
}

// Seed schedule, December to February. Each day is 10 letters: for each gym (in order) the 6:00 slot then the second slot.
// X = not available, . = open, 3 = 3/4 Boys, 5 = 5th Grade Boys, 6 = 6th Boys, 7 = 7th Boys, A = 8th-A Boys, B = 8th-B Boys.
const CODE: Record<string, string> = { X: UNAVAILABLE, ".": "", "3": "3/4 Boys", "5": "5th Grade Boys", "6": "6th Boys", "7": "7th Boys", A: "8th-A Boys", B: "8th-B Boys" };
const SEED: [string, string][] = [
  ["2026-12-01", "XXXXXXXX3A"], ["2026-12-02", "5A67XXXXXX"], ["2026-12-03", "XXXXXX5BAA"], ["2026-12-04", "X.X.6B.A37"],
  ["2026-12-07", "XXXX6B3AXX"], ["2026-12-08", "XXXXXXXXXX"], ["2026-12-09", "675BXX.AXX"], ["2026-12-10", "XXXXXX3AXX"], ["2026-12-11", "XXXX5XAA6."],
  ["2026-12-14", "675BXXAAXX"], ["2026-12-15", "XXXX3AXXXX"], ["2026-12-16", "XXXXXXA7XX"], ["2026-12-17", "XXXX5BXXXX"], ["2026-12-18", "X.X...673."],
  ["2027-01-01", "XXXXXXXXXX"],
  ["2027-01-04", "XXXXXX.BAA"], ["2027-01-05", "XXXXXX3..A"], ["2027-01-06", "AA..XX..5."], ["2027-01-07", "XXXXXXBB5."], ["2027-01-08", "AA....3.5."],
  ["2027-01-11", "XXXXXX5BXX"], ["2027-01-12", "XXXX3AXXXX"], ["2027-01-13", "AA.5XX..XX"], ["2027-01-14", "XXXXXXBBXX"], ["2027-01-15", "AA3......."],
  ["2027-01-18", "XXXXXXXXXX"], ["2027-01-19", "XXXXXXXXXX"], ["2027-01-20", "AA.BXXXXXX"], ["2027-01-21", "XXXXXXXXXX"], ["2027-01-22", "XX3.BBAA5."],
  ["2027-01-25", "XXXXXX5BXX"], ["2027-01-26", "XXXXXXXXXX"], ["2027-01-27", "3.5.XXAAXX"], ["2027-01-28", "XXXXXX.AXX"], ["2027-01-29", "AA.B......"],
  ["2027-02-01", "XXXX.B..AA"], ["2027-02-02", "XXXXXXXXXX"], ["2027-02-03", "AA..XX.BXX"], ["2027-02-04", "XXXXXXBAXX"], ["2027-02-05", "AA........"],
  ["2027-02-08", "XXXXXX..XX"], ["2027-02-09", "XXXXXXXXXX"], ["2027-02-10", "AA..XX..XX"], ["2027-02-11", "XXXXXX.AXX"], ["2027-02-12", "AA........"],
  ["2027-02-15", "XXXXXXXXXX"], ["2027-02-16", "XXXXXXXXXX"], ["2027-02-17", "XXXXXX.AXX"], ["2027-02-18", "XXXXXX.AXX"], ["2027-02-19", "AA........"],
  ["2027-02-22", "XXXXXXXXXX"], ["2027-02-23", "XXXXXXXXXX"], ["2027-02-24", "AA..XXXXXX"], ["2027-02-25", "XXXXXXXXXX"], ["2027-02-26", "......XX.."],
];
const EVENTS: [string, string][] = [
  ["2026-12-05", "Winter Tip-Off @ Hilhi"], ["2026-12-06", "Winter Tip-Off @ Hilhi"],
  ["2027-01-16", "MLK Classic @ Hilhi"],    ["2027-01-17", "MLK Classic @ Hilhi"],
  ["2027-02-06", "Winter Final @ Hilhi"],   ["2027-02-07", "Winter Final @ Hilhi"],
];

export function seedDays(): GymDay[] {
  const days: GymDay[] = SEED.map(([date, s]) => ({ date, slots: slotsFor(date), cells: s.split("").map(c => CODE[c]) }));
  EVENTS.forEach(([date, event]) => days.push({ date, slots: [], cells: [], events: [event] }));
  return days.sort((a, b) => a.date.localeCompare(b.date));
}

export const DEFAULT_COACHES: GymCoach[] = [
  { name: "Dustin DeGroot", email: "dustin.degroot@gmail.com" },
  { name: "Mandy Eischen",  email: "eischens@gmail.com" },
  { name: "Damian Acosta",  email: "damianbarber503@gmail.com" },
  { name: "Dylan Kem",      email: "kem.dylan@gmail.com" },
  { name: "Alijah Castillo", email: "castilloalijah47@gmail.com" },
  { name: "Andrew Castillo", email: "ajking402@gmail.com" },
];

export const DEFAULTS: GymData = {
  enabled:  true,
  notify:   true,
  coaches:  DEFAULT_COACHES,
  password: "",
  title:    "Youth Gym Schedule",
  intro:    "Black spots are not available. Coaches can take an open spot by choosing their team in that spot.",
  teams:    TEAMS,
  gyms:     GYMS,
  days:     seedDays(),
  claims:   {},
  coachEdit: true,
};

export async function getGym(): Promise<GymData> {
  let saved: Partial<GymData> | null = null;
  try {
    if (hasKV()) saved = await (await getRedis()).get<Partial<GymData>>(KV_KEY);
    else if (fs.existsSync(FILE)) saved = JSON.parse(fs.readFileSync(FILE, "utf-8") || "null");
  } catch { saved = null; }
  return {
    ...DEFAULTS,
    ...(saved ?? {}),
    teams:  saved?.teams?.length ? saved.teams : DEFAULTS.teams,
    gyms:   saved?.gyms?.length  ? saved.gyms  : DEFAULTS.gyms,
    days:   Array.isArray(saved?.days) ? saved!.days! : DEFAULTS.days,
    claims: saved?.claims ?? {},
    coachEdit: saved?.coachEdit !== false,
    notify:    saved?.notify !== false,
    coaches:   Array.isArray(saved?.coaches) ? saved!.coaches! : DEFAULT_COACHES,
  };
}

export async function saveGym(d: GymData): Promise<void> {
  if (hasKV()) { await (await getRedis()).set(KV_KEY, d); return; }
  fs.mkdirSync(path.dirname(FILE), { recursive: true });
  fs.writeFileSync(FILE, JSON.stringify(d, null, 2));
}

/** Constant-time password check (capitals ignored). An empty saved password never matches. */
export function passwordOk(saved: string, given: string): boolean {
  const a = Buffer.from((saved || "").trim().toLowerCase());
  const b = Buffer.from((given || "").trim().toLowerCase());
  if (a.length === 0 || a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

/** What a coach may see: never the password. */
export function publicView(d: GymData) {
  return { title: d.title, intro: d.intro, teams: d.teams, gyms: d.gyms, days: d.days, claims: d.claims, coachEdit: d.coachEdit !== false };
}

export const claimKey = (date: string, idx: number) => `${date}|${idx}`;

/** The team in a spot: what the schedule says, else what a coach took. "" = open, "#" = not available. */
export function cellTeam(d: GymData, day: GymDay, idx: number): string {
  const base = day.cells[idx] ?? UNAVAILABLE;
  if (base !== "") return base;
  return d.claims[claimKey(day.date, idx)] || "";
}

export const isDate = (s: unknown): s is string => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(Date.parse(s + "T12:00:00Z"));

/** Today's date in Oregon (YYYY-MM-DD). */
export const todayPT = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Los_Angeles" });

/** A day with gym spots has all 10 cells; a day with only events has none. */
export const isGymDay = (day: GymDay) => day.cells.length === CELLS;

/** Tournaments and games shown on a date (older saved data kept one text in "event"). */
export const eventsOf = (day: GymDay): string[] => [...(day.event ? [day.event] : []), ...(day.events || [])];

export const cleanEv = (text: string) => String(text ?? "").replace(/[<>]/g, "").replace(/\s+/g, " ").trim().slice(0, 80);

/** Every date from start to end, inclusive (at most 21 days). */
export function datesBetween(start: string, end: string): string[] | null {
  if (!isDate(start) || !isDate(end) || end < start) return null;
  const out: string[] = [];
  for (let t = Date.parse(start + "T12:00:00Z"); out.length <= 21; t += 86400000) {
    const x = new Date(t).toISOString().slice(0, 10);
    out.push(x);
    if (x >= end) return out.length <= 21 ? out : null;
  }
  return null;
}

type RunInput = { text: string; start: string; end: string; teams?: string[] };

/** Only team names that exist, each once. An empty list means the tournament is for every team. */
export const cleanTeams = (d: GymData, arr: unknown): string[] =>
  [...new Set((Array.isArray(arr) ? arr : []).map(x => String(x)))].filter(n => d.teams.some(t => t.name === n));

function setTeams(day: GymDay, text: string, teams: string[]) {
  const cur = { ...(day.evTeams || {}) };
  if (teams.length) cur[text] = teams; else delete cur[text];
  if (Object.keys(cur).length) day.evTeams = cur; else delete day.evTeams;
}

function addTournament(d: GymData, r: RunInput): string | null {
  const text = cleanEv(r.text);
  if (!text) return "Please type the tournament name.";
  if (!isDate(r.start)) return "Please pick the first day.";
  const dates = datesBetween(r.start, isDate(r.end) ? r.end : r.start);
  if (!dates) return "The last day can't be before the first day, and a tournament can be at most 21 days.";
  const teams = cleanTeams(d, r.teams);
  for (const date of dates) {
    const day = d.days.find(x => x.date === date);
    if (day && eventsOf(day).includes(text)) { setTeams(day, text, teams); continue; }
    const err = editEvents(d, date, "add", -1, text, teams);
    if (err) return err;
  }
  return null;
}

function removeTournament(d: GymData, r: RunInput) {
  const text = cleanEv(r.text);
  for (const date of datesBetween(r.start, isDate(r.end) ? r.end : r.start) || []) {
    for (;;) {
      const day = d.days.find(x => x.date === date);
      const i = day ? eventsOf(day).indexOf(text) : -1;
      if (i < 0) break;
      editEvents(d, date, "remove", i, "");
    }
  }
}

/** Add, change or remove a tournament that runs from a first day to a last day. Dates that are not on the gym
 *  schedule (weekends) become event-only days. Returns an error message, or null when it worked. */
export function applyTournament(d: GymData, op: string, run: RunInput, old?: RunInput | null): string | null {
  const backup = JSON.parse(JSON.stringify(d.days)) as GymDay[];
  let err: string | null = null;
  if (op === "remove") removeTournament(d, run);
  else {
    if (op === "edit") { if (!old) return "Unknown tournament."; removeTournament(d, old); }
    err = addTournament(d, run);
  }
  if (err) d.days = backup;
  return err;
}

/** Add, edit or remove one tournament/game on a date. Adding to a date that is not on the schedule makes an events-only day.
 *  Returns an error message, or null when it worked. */
export function editEvents(d: GymData, date: string, op: "add" | "edit" | "remove", index: number, text: string, teams?: string[]): string | null {
  const t = cleanEv(text);
  let day = d.days.find(x => x.date === date);
  if (!day) {
    if (op !== "add" || !isDate(date)) return "Unknown date.";
    if (!t) return "Please type the tournament or game.";
    day = { date, slots: [], cells: [], events: [] };
    d.days.push(day);
    d.days.sort((a, b) => a.date.localeCompare(b.date));
  }
  const list = eventsOf(day);
  if (op === "add") {
    if (!t) return "Please type the tournament or game.";
    list.push(t);
    if (teams && teams.length) setTeams(day, t, teams);
  } else {
    if (!Number.isInteger(index) || index < 0 || index >= list.length) return "Unknown event.";
    const was = list[index];
    if (op === "edit") {
      if (!t) return "Please type the tournament or game.";
      list[index] = t;
      // renaming keeps the teams that were chosen
      const tm = day.evTeams?.[was];
      if (tm && was !== t) { setTeams(day, was, []); setTeams(day, t, tm); }
    } else {
      list.splice(index, 1);
      if (!list.includes(was)) setTeams(day, was, []);
    }
  }
  delete day.event;
  list.sort((a, b) => a.localeCompare(b)); // same order on every day
  day.events = list;
  if (!isGymDay(day) && list.length === 0) d.days = d.days.filter(x => x !== day);
  return null;
}
