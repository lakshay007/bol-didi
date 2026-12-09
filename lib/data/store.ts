import { addDays } from "../extract/dates";
import { evaluateAlerts } from "../rules/alerts";
import type { Patient, Visit, VisitValues } from "../types";
import { vault } from "../secure/vault";

// Demo data lives in the browser's local storage, encrypted with her PIN when
// she has set one (lib/secure/vault.ts). The server keeps nothing, so no
// patient detail ever leaves the phone unless a hosted voice provider is on.

export interface Db {
  patients: Patient[];
  visits: Visit[];
  seededOn: string;
}

// v3 adds husbands' names and closed referrals. A v2 register loads as is: the
// new fields are optional.
const STORAGE_KEY = "boldidi.v3";
const OLDER_KEYS = ["boldidi.v2"];

/** Six fictional women, with next visits set relative to the day of seeding. Two are called Sunita. */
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

  return { patients, visits, seededOn: today };
}

export function loadDb(today: string): Db {
  if (typeof window === "undefined") return seed(today);
  try {
    for (const k of [STORAGE_KEY, ...OLDER_KEYS]) {
      const raw = vault.getItem(k);
      if (!raw) continue;
      const db = JSON.parse(raw) as Db;
      if (Array.isArray(db.patients) && Array.isArray(db.visits)) {
        if (k !== STORAGE_KEY) saveDb(db);
        return db;
      }
    }
  } catch {
    // Unreadable storage: fall through to a fresh register.
  }
  const fresh = seed(today);
  saveDb(fresh);
  return fresh;
}

export function saveDb(db: Db): void {
  if (typeof window === "undefined") return;
  try {
    vault.setItem(STORAGE_KEY, JSON.stringify(db));
  } catch {
    // Storage full or blocked: the visit stays on screen for this session.
  }
}

export function resetDb(today: string): Db {
  const fresh = seed(today);
  saveDb(fresh);
  return fresh;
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
