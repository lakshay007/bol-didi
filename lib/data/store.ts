import { addDays } from "../extract/dates";
import { evaluateAlerts } from "../rules/alerts";
import type { Patient, Visit, VisitValues } from "../types";
import { vault } from "../secure/vault";

// Demo data lives in the browser's local storage, encrypted with her PIN when
// she has set one (lib/secure/vault.ts). The server keeps nothing, so no
// patient detail ever leaves the phone unless a hosted voice provider is on.

export interface Attempt {
  id: string;
  patientId: string;
  at: number;
  date: string;
  reason: "absent" | "declined" | "unreachable" | "reschedule";
  revisit?: string;
}

export interface Db {
  attempts?: Attempt[];
  demo?: boolean;
  revision?: string;
  patients: Patient[];
  visits: Visit[];
  seededOn: string;
}

// v3 adds husbands' names and closed referrals. A v2 register loads as is: the
// new fields are optional.
const STORAGE_KEY = "boldidi.v3";
const OLDER_KEYS = ["boldidi.v2"];

/** Six sample women, with next visits set relative to the day of seeding. Two are called Sunita. */
export function seed(today: string): Db {
  const patients: Patient[] = [
    { id: "p1", name: "सुनीता देवी", nameEn: "Sunita Devi", village: "टोला 2", villageEn: "Tola 2", month: 7, nextDue: today, husband: "रमेश", husbandEn: "Ramesh" },
    { id: "p2", name: "रेखा कुमारी", nameEn: "Rekha Kumari", village: "टोला 1", villageEn: "Tola 1", month: 5, nextDue: addDays(today, 1) },
    { id: "p3", name: "पूजा यादव", nameEn: "Pooja Yadav", village: "टोला 3", villageEn: "Tola 3", month: 8, nextDue: addDays(today, 1) },
    { id: "p4", name: "अनीता सिंह", nameEn: "Anita Singh", village: "टोला 2", villageEn: "Tola 2", month: 3, nextDue: addDays(today, 3) },
    { id: "p5", name: "गीता पासवान", nameEn: "Geeta Paswan", village: "टोला 4", villageEn: "Tola 4", month: 9, nextDue: addDays(today, 6) },
    { id: "p6", name: "सुनीता कुमारी", nameEn: "Sunita Kumari", village: "टोला 1", villageEn: "Tola 1", month: 4, nextDue: addDays(today, 10), husband: "सुरेश", husbandEn: "Suresh" },
  ];

  const past = (id: string, patient: Patient, daysAgo: number, v: VisitValues): Visit => ({
    ...v,
    id,
    patientId: patient.id,
    name: patient.name,
    nameEn: patient.nameEn,
    date: addDays(today, -daysAgo),
    createdAt: Date.parse(addDays(today, -daysAgo)) + 10 * 3600_000,
    alerts: evaluateAlerts(v),
    pendingFields: [],
    transcript: [],
  });

  const visits: Visit[] = [
    past("s1", patients[4], 8, { month: 9, bp: { sys: 118, dia: 76 }, weight: 61, symptoms: [], ifa: true, nextVisit: addDays(today, 6) }),
    past("s2", patients[2], 6, { month: 8, bp: { sys: 142, dia: 92 }, weight: 58, symptoms: [], ifa: true, nextVisit: addDays(today, 1) }),
    past("s3", patients[3], 4, { month: 3, bp: { sys: 108, dia: 70 }, weight: 49, symptoms: ["vomiting"], ifa: false, nextVisit: addDays(today, 3) }),
  ];

  return { patients, visits, seededOn: today, demo: true };
}

/** null is a first run. Never seed over an unreadable register. */
export function loadDb(): Db | null {
  for (const key of [STORAGE_KEY, ...OLDER_KEYS]) {
    const raw = vault.getItem(key);
    if (raw === null) continue;
    const db = JSON.parse(raw) as Db;
    if (!Array.isArray(db.patients) || !Array.isArray(db.visits) ||
        db.visits.some(v => !v.id || !Array.isArray(v.pendingFields) || !Array.isArray(v.alerts)) ||
        db.patients.some(p => !p.id || !p.name || !p.nameEn || typeof p.village !== "string" || (p.newborn && (!Array.isArray(p.newborn.completed) || !p.newborn.birth))) ||
        (db.attempts !== undefined && !Array.isArray(db.attempts))) throw new Error("Invalid register");
    return db;
  }
  return null;
}

export async function saveDb(db: Db): Promise<void> {
  await vault.commit(STORAGE_KEY, JSON.stringify(db));
}

/** Add a saved visit, and the woman herself if she was not in the register. */
export function addVisit(db: Db, visit: Visit, newPatient?: Patient): Db {
  const patients = newPatient ? [...db.patients, newPatient] : db.patients;
  return {
    ...db,
    patients: patients.map((p) =>
      p.id === visit.patientId ? { ...p, month: visit.month ?? p.month, nextDue: visit.nextVisit ?? p.nextDue } : p,
    ),
    visits: [...db.visits, visit],
  };
}

/** Mark a referral as followed up: she confirmed the woman reached the facility. */
export function closeReferral(db: Db, visitId: string, date: string, how: "voice" | "tap" = "voice"): Db {
  return { ...db, visits: db.visits.map((v) => (v.id === visitId ? { ...v, referralClosed: { date, how } } : v)) };
}
