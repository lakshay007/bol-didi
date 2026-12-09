import { monthYear, PACKS, personName, shortDate, type Lang } from "../i18n";
import { placeName } from "../flow/speech";
import { needsReferral } from "../rules/alerts";
import type { Patient, Visit } from "../types";
import type { Db } from "./store";

/*
  The register page for the ANM. The same saved visits, laid out the way her
  paper ANC register is (one row a visit: date, woman, husband, village,
  month, BP, weight, danger signs, iron, referred, next visit), to print or
  to send on WhatsApp. Columns follow the paper register she already fills;
  check them against the state's own register before a pilot.
*/

export interface SheetRow {
  visit: Visit;
  patient?: Patient;
  referred: boolean;
}

/** The month's visits, oldest first, as the paper register runs. */
export function sheetRows(db: Db, month: string): SheetRow[] {
  return db.visits
    .filter((v) => v.date.startsWith(month))
    .sort((a, b) => a.createdAt - b.createdAt)
    .map((visit) => ({ visit, patient: db.patients.find((p) => p.id === visit.patientId), referred: needsReferral(visit.alerts) }));
}

/** Visits recorded after the last time she sent the page. */
export function unsentCount(db: Db, sentAt: number | undefined): number {
  return db.visits.filter((v) => v.createdAt > (sentAt ?? 0)).length;
}

/** One cell's text, the same on paper and in the message. */
export function cells(row: SheetRow, lang: Lang): string[] {
  const p = PACKS[lang];
  const v = row.visit;
  const dash = "–";
  return [
    shortDate(v.date, lang),
    personName(lang, v),
    row.patient ? (lang === "hi" || lang === "mr" ? row.patient.husband : row.patient.husbandEn) ?? dash : dash,
    row.patient ? placeName(lang, row.patient) : dash,
    v.month !== undefined ? p.ordinal(v.month) : dash,
    v.bp ? `${v.bp.sys}/${v.bp.dia}` : dash,
    v.weight !== undefined ? p.kg(v.weight) : dash,
    v.symptoms ? (v.symptoms.length ? v.symptoms.map((s) => p.symptom[s]).join(", ") : p.noSymptoms) : dash,
    v.ifa === undefined ? dash : v.ifa ? p.ui.yes : p.ui.no,
    row.referred ? (v.referralClosed ? `${p.ui.colReferred} ✓` : p.ui.colReferred) : dash,
    v.nextVisit ? shortDate(v.nextVisit, lang) : dash,
  ];
}

export function headers(lang: Lang): string[] {
  const p = PACKS[lang];
  return [p.ui.colDate, p.field.name, p.ui.colHusband, p.ui.colVillage, p.field.month, p.field.bp, p.field.weight, p.field.symptoms, p.field.ifa, p.ui.colReferred, p.field.nextVisit];
}

/** The page as a WhatsApp message: a title, then one numbered line per visit. */
export function shareText(db: Db, today: string, lang: Lang): string {
  const p = PACKS[lang];
  const rows = sheetRows(db, today.slice(0, 7));
  const h = headers(lang);
  const lines = rows.map((r, i) => {
    const c = cells(r, lang);
    const flag = r.referred && !r.visit.referralClosed ? "⚠ " : "";
    // Name, husband, village; then the readings with their labels.
    const who = [c[1], c[2] !== "–" ? `(${c[2]})` : "", c[3]].filter(Boolean).join(" ");
    const facts = [4, 5, 6, 7, 8, 9, 10].filter((k) => c[k] !== "–").map((k) => `${h[k]}: ${c[k]}`);
    return `${i + 1}. ${flag}${c[0]} · ${who}\n   ${facts.join(" · ")}`;
  });
  return [`*${p.ui.exportTitle}* · ${monthYear(today, lang)}`, `${p.ui.sheetAsha}: ____`, "", ...lines].join("\n");
}
