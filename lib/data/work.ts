import type { Newborn } from "./newborn";
import { PACKS, each, shortDate, type Lang } from "../i18n";
import { addDays } from "../extract/dates";
import { evaluateAlerts, needsReferral } from "../rules/alerts";
import type { FieldKey, Line, Visit, VisitValues } from "../types";
import { flaggedCheckins, type Checkin } from "./checkins";
import { dueList } from "./registers";
import type { Attempt, Db } from "./store";

export type Day = Pick<Db, "patients" | "visits" | "attempts"> & { today: string; checkins?: Checkin[] };
export function openReferral(v: Visit) {
  return needsReferral(v.alerts) && !v.referralClosed;
}

export function worklist(day: Day) {
  const flags = flaggedCheckins(day.checkins ?? [], day.visits, day.today);
  return dueList(day.patients, day.visits, day.today, day.attempts)
    .map((row) => {
      const mine = day.visits.filter((v) => v.patientId === row.patient.id);
      const referrals = mine.filter(openReferral);
      const pending = mine.filter((v) => v.pendingFields.length);
      const flag = flags.find((f) => f.checkin.patientId === row.patient.id);
      const rank = flag
        ? flag.level === "call"
          ? 0
          : 1
        : referrals.length
          ? 2
          : (row.inDays ?? Infinity) < 0
            ? 3
            : row.inDays === 0
              ? 4
              : pending.length || (!row.due && !row.patient.newborn)
                ? 5
                : 6;
      return { ...row, flag, referrals, pending, rank };
    })
    .filter((row) => row.rank < 6)
    .sort((a, b) => a.rank - b.rank || a.patient.village.localeCompare(b.patient.village) || (a.inDays ?? 0) - (b.inDays ?? 0));
}

// Short action labels for the worklist, including the non-voice fallback.
const labels: Record<Lang, string[]> = {
  en: [
    "Today's work",
    "History",
    "Not home",
    "Daily summary",
    "Attempts",
    "New visit",
    "Confirm shared",
    "Retry",
    "Cancelled",
    "No answer",
    "Declined",
    "Reschedule",
    "Live view",
    "My register",
  ],
  hi: [
    "आज का काम",
    "पिछली जानकारी",
    "घर पर नहीं मिलीं",
    "आज का हिसाब",
    "प्रयास",
    "नई मुलाकात",
    "भेजने की पुष्टि",
    "फिर कोशिश करें",
    "रद्द किया",
    "फ़ोन नहीं उठाया",
    "मना किया",
    "तारीख बदलें",
    "लाइव व्यू",
    "मेरा रजिस्टर",
  ],
  mr: [
    "आजचे काम",
    "मागील नोंद",
    "घरी नाही",
    "आजचा अहवाल",
    "प्रयत्न",
    "नवीन भेट",
    "पाठवले",
    "पुन्हा प्रयत्न",
    "रद्द",
    "उत्तर नाही",
    "नकार",
    "तारीख बदला",
    "थेट दृश्य",
    "माझी नोंदवही",
  ],
  bn: [
    "আজকের কাজ",
    "ইতিহাস",
    "বাড়িতে নেই",
    "আজকের হিসাব",
    "চেষ্টা",
    "নতুন ভিজিট",
    "পাঠানো হয়েছে",
    "আবার চেষ্টা",
    "বাতিল",
    "উত্তর নেই",
    "প্রত্যাখ্যান",
    "তারিখ বদলান",
    "সরাসরি দেখা",
    "আমার রেজিস্টার",
  ],
  ta: [
    "இன்றைய வேலை",
    "முந்தைய பதிவு",
    "வீட்டில் இல்லை",
    "இன்றைய சுருக்கம்",
    "முயற்சிகள்",
    "புதிய வருகை",
    "அனுப்பப்பட்டது",
    "மீண்டும் முயலவும்",
    "ரத்து",
    "பதில் இல்லை",
    "மறுப்பு",
    "தேதி மாற்று",
    "நேரலைக் காட்சி",
    "என் பதிவேடு",
  ],
  te: [
    "నేటి పని",
    "చరిత్ర",
    "ఇంట్లో లేరు",
    "రోజువారీ సారాంశం",
    "ప్రయత్నాలు",
    "కొత్త సందర్శన",
    "పంపినట్లు నిర్ధారణ",
    "మళ్లీ ప్రయత్నించండి",
    "రద్దు",
    "స్పందన లేదు",
    "నిరాకరణ",
    "తేదీ మార్చు",
    "ప్రత్యక్ష వీక్షణ",
    "నా రిజిస్టర్",
  ],
  gu: [
    "આજનું કામ",
    "ઇતિહાસ",
    "ઘરે નથી",
    "આજનો હિસાબ",
    "પ્રયાસો",
    "નવી મુલાકાત",
    "મોકલ્યું",
    "ફરી પ્રયત્ન",
    "રદ",
    "જવાબ નથી",
    "નકાર",
    "તારીખ બદલો",
    "લાઇવ વ્યૂ",
    "મારું રજિસ્ટર",
  ],
  kn: [
    "ಇಂದಿನ ಕೆಲಸ",
    "ಹಿಂದಿನ ದಾಖಲೆ",
    "ಮನೆಯಲ್ಲಿಲ್ಲ",
    "ದಿನದ ಸಾರಾಂಶ",
    "ಪ್ರಯತ್ನಗಳು",
    "ಹೊಸ ಭೇಟಿ",
    "ಕಳುಹಿಸಲಾಗಿದೆ",
    "ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ",
    "ರದ್ದು",
    "ಉತ್ತರವಿಲ್ಲ",
    "ನಿರಾಕರಣೆ",
    "ದಿನ ಬದಲಿಸಿ",
    "ನೇರ ವೀಕ್ಷಣೆ",
    "ನನ್ನ ನೋಂದಣಿ",
  ],
  ml: [
    "ഇന്നത്തെ ജോലി",
    "ചരിത്രം",
    "വീട്ടിലില്ല",
    "ഇന്നത്തെ സംഗ്രഹം",
    "ശ്രമങ്ങൾ",
    "പുതിയ സന്ദർശനം",
    "അയച്ചു",
    "വീണ്ടും ശ്രമിക്കുക",
    "റദ്ദാക്കി",
    "മറുപടിയില്ല",
    "നിരസിച്ചു",
    "തീയതി മാറ്റുക",
    "തത്സമയ കാഴ്ച",
    "എന്റെ രജിസ്റ്റർ",
  ],
  pa: [
    "ਅੱਜ ਦਾ ਕੰਮ",
    "ਪਿਛਲਾ ਰਿਕਾਰਡ",
    "ਘਰ ਨਹੀਂ ਮਿਲੀ",
    "ਅੱਜ ਦਾ ਹਿਸਾਬ",
    "ਕੋਸ਼ਿਸ਼ਾਂ",
    "ਨਵੀਂ ਮੁਲਾਕਾਤ",
    "ਭੇਜਿਆ",
    "ਫਿਰ ਕੋਸ਼ਿਸ਼",
    "ਰੱਦ",
    "ਜਵਾਬ ਨਹੀਂ",
    "ਇਨਕਾਰ",
    "ਤਾਰੀਖ ਬਦਲੋ",
    "ਲਾਈਵ ਵਿਊ",
    "ਮੇਰਾ ਰਜਿਸਟਰ",
  ],
};
export function words(l: Lang) {
  const [work, history, absent, summary, attempts, start, shared, retry, cancel, unreachable, declined, reschedule, demo, own] =
    labels[l];
  return { work, history, absent, summary, attempts, start, shared, retry, cancel, unreachable, declined, reschedule, demo, own };
}

export function reasons(row: ReturnType<typeof worklist>[number], l: Lang) {
  const p = PACKS[l];
  const follow = row.referrals.flatMap((v) => v.followups ?? []).sort((a, b) => b.at - a.at)[0]?.status;
  const label =
    l === "hi"
      ? { transport: "गाड़ी नहीं मिली", pending: "अभी नहीं पहुंचीं", planned: "जाने की योजना है", unreachable: "फ़ोन नहीं उठाया" }
      : { transport: "Transport unavailable", pending: "Has not arrived", planned: "Plans to go", unreachable: "No answer" };
  return [
    row.newbornDay && "HBNC " + row.newbornDay,
    row.flag && row.flag.checkin.said.map((s) => p.symptom[s]).join(", "),
    row.referrals.length && p.ui.reportReferred + " · " + p.ui.pending,
    follow && (l === "en" || l === "hi") && label[follow],
    row.inDays === 0 ? p.ui.dueToday : row.inDays !== undefined && row.inDays < 0 ? p.ui.overdue(-row.inDays) : "",
    row.attempt && words(l)[row.attempt.reason],
    row.pending.length && p.ui.reportIncomplete,
    !row.due && !row.patient.newborn && p.field.nextVisit + " · " + p.ui.pending,
  ]
    .filter(Boolean)
    .join(" · ");
}

export function dailySummary(day: Day): Line {
  const visits = day.visits.filter((v) => v.date === day.today).length;
  const newborns = day.patients.flatMap((p) => p.newborn?.completed ?? []).filter((c) => c.date === day.today).length;
  const attempts = (day.attempts ?? []).filter((a) => a.date === day.today && a.reason !== "reschedule");
  const tomorrow = dueList(day.patients, day.visits, day.today, day.attempts).filter(
    (r) => r.due === addDays(day.today, 1),
  ).length;
  return {
    text: each((p, l) =>
      [
        words(l).summary + " · " + shortDate(day.today, l),
        words(l).attempts + " " + (visits + newborns + attempts.filter((a) => a.reason !== "unreachable").length),
        p.ui.reportVisits + " " + visits,
        "HBNC " + newborns,
        ...(["absent", "declined", "unreachable"] as const).map(
          (k) => words(l)[k] + " " + attempts.filter((a) => a.reason === k).length,
        ),
        p.ui.reportReferred + " · " + p.ui.pending + " " + day.visits.filter(openReferral).length,
        p.ui.reportIncomplete + " " + day.visits.filter((v) => v.pendingFields.length).length,
        p.dayWord.tomorrow + " " + tomorrow,
      ].join(".\n"),
    ),
  };
}

export type Change =
  | { kind: "birth"; patientId: string; record: Newborn }
  | { kind: "newborn"; patientId: string; day: number; date: string; at: number }
  | { kind: "attempt"; attempt: Attempt }
  | { kind: "follow"; visitId: string; status: NonNullable<Visit["followups"]>[number]["status"]; at: number }
  | { kind: "amend"; visitId: string; field: FieldKey; value: VisitValues; at: number };

export function applyChange(db: Db, change: Change): Db {
  if (change.kind === "birth" || change.kind === "newborn") {
    return {
      ...db,
      patients: db.patients.map((p) => {
        if (p.id !== change.patientId) return p;
        if (change.kind === "birth") return p.newborn ? p : { ...p, newborn: change.record };
        const { day, date, at } = change;
        if (!p.newborn || p.newborn.completed.some((c) => c.day === day)) return p;
        return { ...p, newborn: { ...p.newborn, completed: [...p.newborn.completed, { day, date, at }] } };
      }),
    };
  }
  if (change.kind === "attempt") return { ...db, attempts: [...(db.attempts ?? []), change.attempt] };
  const visits = db.visits.map((v) => {
    if (change.visitId !== v.id) return v;
    if (change.kind === "follow") return { ...v, followups: [...(v.followups ?? []), { at: change.at, status: change.status }] };
    const { field, value, at } = change;
    if (!v.pendingFields.includes(field)) return v;
    const updated = {
      ...v,
      ...value,
      pendingFields: v.pendingFields.filter((f) => f !== field),
      amendments: [...(v.amendments ?? []), { at, field, value }],
    };
    return { ...updated, alerts: evaluateAlerts(updated) };
  });
  return { ...db, visits };
}
