import { addDays, daysBetween } from "../extract/dates";
import { wordSet } from "../extract/normalize";
import { tokenize } from "../extract/numbers";
import { each, personName, type Pack } from "../i18n";
import { LIMITS, needsReferral } from "../rules/alerts";
import type { Line, Patient, Visit } from "../types";
import { flaggedCheckins, type Checkin } from "./checkins";

// One spoken visit, three registers. Each view below is derived from the same
// saved visits, which is the point: she records once.

export interface DueRow {
  patient: Patient;
  /** ISO date of the next visit, from her last visit or the seeded schedule. */
  due?: string;
  /** Negative when overdue. */
  inDays?: number;
  lastVisit?: Visit;
}

/** Who to see next, soonest first. */
export function dueList(patients: Patient[], visits: Visit[], today: string): DueRow[] {
  const rows = patients.map((patient) => {
    const mine = visits.filter((v) => v.patientId === patient.id).sort((a, b) => b.createdAt - a.createdAt);
    const lastVisit = mine[0];
    const due = lastVisit?.nextVisit ?? (lastVisit ? undefined : patient.nextDue);
    return { patient, due, lastVisit, inDays: due ? daysBetween(today, due) : undefined };
  });
  return rows.sort((a, b) => (a.inDays ?? 9999) - (b.inDays ?? 9999));
}

export interface MonthlyReport {
  /** yyyy-mm */
  month: string;
  visits: number;
  women: number;
  highBp: number;
  referrals: number;
  /** Referrals she confirmed were followed up. */
  referralsClosed: number;
  ifaNotTaken: number;
  withDangerSigns: number;
  incomplete: number;
}

/** The counts the monthly report asks for, for the month containing `today`. */
export function monthlyReport(visits: Visit[], today: string): MonthlyReport {
  const month = today.slice(0, 7);
  const mine = visits.filter((v) => v.date.startsWith(month));
  const isHigh = (v: Visit) => !!v.bp && (v.bp.sys >= LIMITS.highBp.sys || v.bp.dia >= LIMITS.highBp.dia);
  return {
    month,
    visits: mine.length,
    women: new Set(mine.map((v) => v.patientId)).size,
    highBp: mine.filter(isHigh).length,
    referrals: mine.filter((v) => needsReferral(v.alerts)).length,
    referralsClosed: mine.filter((v) => needsReferral(v.alerts) && v.referralClosed).length,
    ifaNotTaken: mine.filter((v) => v.ifa === false).length,
    withDangerSigns: mine.filter((v) => (v.symptoms?.length ?? 0) > 0).length,
    incomplete: mine.filter((v) => v.pendingFields.length > 0).length,
  };
}

const TODAY_WORDS = wordSet("aaj", "आज", "today");
const DAY_AFTER_WORDS = wordSet("parson", "parso", "परसों", "परसो");
const COUNT_WORDS = wordSet("kitne", "kitni", "kitna", "कितने", "कितनी", "कितना", "many");
const DAY = wordSet("day", "din", "दिन");
const AFTER = wordSet("after", "baad", "बाद");

/**
 * Answer a spoken question from the saved visits: "Kal kiske ghar jaana hai?"
 * Handles whose home is due on a given day and how many visits are recorded.
 */
export function answerQuestion(text: string, ctx: { today: string; patients: Patient[]; visits: Visit[] }): Line {
  const sq = tokenize(text).map((t) => t.sq);
  const aboutToday = sq.some((w) => TODAY_WORDS.has(w));
  // "parson", or the English "day after tomorrow"
  const aboutDayAfter = sq.some((w, i) => DAY_AFTER_WORDS.has(w) || (DAY.has(w) && AFTER.has(sq[i + 1] ?? "")));

  if (aboutToday && sq.some((w) => COUNT_WORDS.has(w))) {
    const n = ctx.visits.filter((v) => v.date === ctx.today).length;
    return { text: each((p) => p.visitsToday(n)) };
  }

  const offset = aboutDayAfter ? 2 : aboutToday ? 0 : 1;
  const day = addDays(ctx.today, offset);
  const label = (p: Pack) => [p.dayWord.today, p.dayWord.tomorrow, p.dayWord.dayAfter][offset];
  const due = dueList(ctx.patients, ctx.visits, ctx.today).filter((r) => r.due === day);

  if (!due.length) return { text: each((p) => p.dueNone(label(p))) };
  return { text: each((p, l) => p.dueSome(label(p), due.map((r) => personName(l, r.patient)))) };
}

const WORK = wordSet("kaam", "work", "plan", "briefing", "schedule", "agenda", "काम", "प्लान");

/** "Aaj ka kaam batao": she is asking for her day, not recording a visit. */
export function isBriefing(text: string): boolean {
  return tokenize(text).some((t) => WORK.has(t.sq));
}

/**
 * Her morning briefing, spoken: whose home is due today, who is overdue, and
 * who was referred at her last visit, so she checks the woman actually went.
 */
export function briefing(ctx: { today: string; patients: Patient[]; visits: Visit[]; checkins?: Checkin[] }): Line {
  const rows = dueList(ctx.patients, ctx.visits, ctx.today);
  // A woman whose phone check-in reported a danger sign comes before everything else.
  const flags = flaggedCheckins(ctx.checkins ?? [], ctx.visits, ctx.today)
    .map((f) => ({ ...f, patient: ctx.patients.find((p) => p.id === f.checkin.patientId) }))
    .filter((f): f is typeof f & { patient: Patient } => !!f.patient);
  const due = rows.filter((r) => r.inDays === 0);
  const overdue = rows.filter((r) => r.inDays !== undefined && r.inDays < 0);
  const referred = rows.filter((r) => r.lastVisit && needsReferral(r.lastVisit.alerts) && !r.lastVisit.referralClosed);
  return {
    text: each((p, l) => {
      const names = (list: DueRow[]) => list.map((r) => personName(l, r.patient));
      const parts = flags.map((f) => {
        const said = f.checkin.said.map((c) => p.symptom[c]).join(", ");
        return f.level === "call" ? p.checkinCall(personName(l, f.patient), said) : p.checkinSee(personName(l, f.patient), said);
      });
      parts.push(due.length ? p.dueSome(p.dayWord.today, names(due)) : p.dueNone(p.dayWord.today));
      if (overdue.length) parts.push(p.overdue(names(overdue)));
      if (referred.length) parts.push(p.checkReferred(names(referred)));
      return parts.join(" ");
    }),
  };
}
