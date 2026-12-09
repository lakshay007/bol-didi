import { key, wordSet } from "./normalize";
import { nextNum, ORDINAL_TAILS, tokenize, type Tok } from "./numbers";
import { parseDate } from "./dates";
import { isQuestion } from "./intent";
import { isOtherIndic, soundKey } from "./script";
import type { BloodPressure, Extraction, FieldKey, Patient, SymptomCode } from "../types";

export interface RuleContext {
  /** ISO date, used to resolve "agle mangalvar". */
  today: string;
  patients: Patient[];
  /** Set when she is answering a direct question about one field. */
  hint?: FieldKey;
  /** The visit in progress already has a name, so do not guess another. */
  nameKnown?: boolean;
}

// The glossary: every way a field gets named across Hindi, Hinglish and the
// scripts speech engines hand back. Mixed-language sentences are normal input.
const NEGATION = wordSet("nahi", "nahin", "nai", "no", "not", "mat", "band", "bina", "नहीं", "नही", "मत", "बंद", "बिना");
/** English puts the negation first: "no swelling", "not taking". */
const NEGATION_BEFORE = wordSet("no", "not", "without", "isnt", "doesnt", "never");
const COPULA = wordSet("hai", "he", "hain", "है", "हैं", "bhi", "भी");
const BP_KEY = wordSet("bp", "bipi", "beepee", "बीपी", "pressure", "presar", "प्रेशर");
/** "B P" said as two letters, in each script a speech engine may use. */
const BP_SPELLED: [string, string][] = [
  ["b", "p"], ["बी", "पी"], ["বি", "পি"], ["বী", "পী"], ["ਬੀ", "ਪੀ"], ["બી", "પી"], ["பி", "பி"], ["బీ", "పీ"], ["బి", "పి"],
  ["ಬಿ", "ಪಿ"], ["ബി", "പി"],
].map(([b, p]) => [key(b), key(p)]);
const BP_SEPARATOR = wordSet("by", "bai", "bata", "bate", "upon", "over", "slash", "par", "/", "बाय", "बाई", "बटा", "बटे", "अपॉन", "पर", "स्लैश");
const MONTH_KEY = wordSet("mahina", "mahine", "maheena", "month", "months", "महीना", "महीने", "माह", "मास");
const AFTER = wordSet("baad", "bad", "बाद", "later", "after");
const WEIGHT_KEY = wordSet("vajan", "wajan", "vazan", "weight", "weighs", "वजन", "वेट");
const KILO = wordSet("kilo", "kilos", "kg", "kilogram", "किलो", "केजी", "किलोग्राम");
const IRON = wordSet("iron", "ayran", "ifa", "folic", "आयरन", "आईएफए", "फोलिक");
const TAKING = wordSet("le", "leti", "leta", "kha", "khati", "taking", "takes", "take", "eating", "ले", "लेती", "खा", "खाती");
const SHORTAGE = wordSet("kami", "कमी");
const TROUBLE = wordSet(
  "takleef", "taklif", "dikkat", "pareshani", "problem", "problems", "shikayat", "symptom", "symptoms", "complaint", "complaints", "issues",
  "तकलीफ़", "दिक्कत", "परेशानी", "प्रॉब्लम", "शिकायत",
);
const NAME_CUE = wordSet("naam", "nam", "नाम", "name");

interface SymptomDef {
  code: SymptomCode;
  single: Set<string>;
  /** Two words that mean the symptom when they sit close together: "sir ... dard". */
  pair?: [Set<string>, Set<string>];
}

const PAIN = wordSet("dard", "pain", "dukh", "दर्द", "दुख");
const SYMPTOMS: SymptomDef[] = [
  // "susan" is how speech engines tend to mishear "sujan".
  { code: "swelling", single: wordSet("sujan", "soojan", "sojan", "susan", "swelling", "सूजन", "सुजन", "सोजन", "सूसन", "स्वेलिंग") },
  {
    code: "headache",
    single: wordSet("headache", "sirdard", "sardard", "सिरदर्द", "सरदर्द", "हेडेक"),
    pair: [wordSet("sir", "sar", "head", "सिर", "सर"), PAIN],
  },
  { code: "blurred_vision", single: wordSet("dhundhla", "dhundla", "dhundhlapan", "blurred", "blur", "धुंधला", "धुंधलापन") },
  { code: "bleeding", single: wordSet("bleeding", "khoon", "khun", "raktasrav", "ब्लीडिंग", "खून", "रक्तस्राव") },
  { code: "fever", single: wordSet("bukhar", "bukhaar", "fever", "बुखार", "फीवर") },
  { code: "dizziness", single: wordSet("chakkar", "chakar", "dizzy", "dizziness", "चक्कर") },
  { code: "vomiting", single: wordSet("ulti", "ultiyan", "vomit", "vomiting", "उल्टी", "उलटी", "उल्टियां") },
  { code: "abdominal_pain", single: new Set(), pair: [wordSet("pet", "stomach", "पेट"), PAIN] },
];

/** Words that cannot be part of a person's name. */
const NAME_FILLER = wordSet(
  "naam", "nam", "ka", "ki", "ke", "hai", "hain", "ye", "yeh", "didi", "ji", "aaj", "visit", "se", "ko",
  "mein", "me", "mahila", "patient", "ghar", "gaye", "gayi", "the", "thi",
  "this", "is", "her", "she", "a", "for", "of", "name", "named", "called", "mrs", "smt", "today", "was", "went", "to", "i",
  "नाम", "का", "की", "के", "है", "हैं", "यह", "ये", "दीदी", "जी", "आज", "विजिट", "से", "को", "में", "महिला", "घर",
);
const LEADING_NOISE = wordSet(
  "haan", "han", "ha", "ji", "nahi", "nahin", "galat", "sahi", "theek", "ok", "yes", "no", "aur", "to", "accha", "acha",
  "हां", "हा", "जी", "नहीं", "नही", "गलत", "सही", "ठीक", "और", "तो", "अच्छा",
);

const KEYWORDS = new Set<string>([
  ...BP_KEY, ...BP_SEPARATOR, ...MONTH_KEY, ...WEIGHT_KEY, ...KILO, ...IRON, ...NEGATION,
  ...SYMPTOMS.flatMap((s) => [...s.single, ...(s.pair ? [...s.pair[0], ...s.pair[1]] : [])]),
  key("b"), key("बी"), key("pairon"), key("pair"), key("पैरों"), key("पैर"), key("pregnant"), key("garbhvati"), key("गर्भवती"),
  // Date words, so "agle hafte jaanch" is never taken for a name.
  ...wordSet(
    "agle", "agla", "agli", "hafte", "hafta", "din", "baad", "kal", "aaj", "parson", "jaanch", "dobara", "tareekh",
    "ravivar", "somvar", "mangalvar", "budhvar", "guruvar", "shukravar", "shanivar",
    "अगले", "अगला", "अगली", "हफ्ते", "दिन", "बाद", "कल", "आज", "परसों", "जांच", "दोबारा", "तारीख",
    "रविवार", "सोमवार", "मंगलवार", "बुधवार", "गुरुवार", "शुक्रवार", "शनिवार",
    "next", "week", "tomorrow", "today", "checkup", "check", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday",
  ),
]);

export function hasAnyField(ex: Extraction): boolean {
  return (
    ex.name !== undefined ||
    ex.month !== undefined ||
    ex.bp !== undefined ||
    ex.weight !== undefined ||
    ex.ifa !== undefined ||
    ex.nextVisit !== undefined ||
    ex.symptoms !== undefined ||
    (ex.notSymptoms?.length ?? 0) > 0
  );
}

function findBp(toks: Tok[], used: Set<number>, hint?: FieldKey): { bp: BloodPressure; conf: number } | null {
  const take = (a: number, b: number, conf: number) => {
    used.add(a);
    used.add(b);
    return { bp: { sys: Math.round(toks[a].num!), dia: Math.round(toks[b].num!) }, conf };
  };
  const pairAfter = (from: number, reach: number) => {
    const a = nextNum(toks, from, reach, used);
    if (a < 0) return null;
    let j = a + 1;
    const sep = BP_SEPARATOR.has(toks[j]?.sq ?? "");
    if (sep) j += 1;
    return toks[j]?.num !== undefined ? { a, b: j, sep } : null;
  };

  let keyAt = toks.findIndex((t) => BP_KEY.has(t.sq));
  if (keyAt < 0) {
    keyAt = toks.findIndex((t, i) => BP_SPELLED.some(([b, p]) => t.sq === b && toks[i + 1]?.sq === p));
    if (keyAt >= 0) keyAt += 1;
  }
  if (keyAt >= 0) {
    const hit = pairAfter(keyAt + 1, 5);
    if (hit) return take(hit.a, hit.b, 0.9);
  }

  // No keyword, but "150 by 95" is unmistakable.
  for (let i = 0; i < toks.length - 2; i++) {
    if (toks[i].num !== undefined && BP_SEPARATOR.has(toks[i + 1].sq) && toks[i + 2].num !== undefined) {
      const sys = toks[i].num!;
      if (sys >= 60 && sys <= 300) return take(i, i + 2, 0.8);
    }
  }

  if (hint === "bp") {
    const hit = pairAfter(0, toks.length);
    if (hit) return take(hit.a, hit.b, 0.85);
  }

  // Two bare numbers in the shape of a blood pressure. Plausible, not certain.
  for (let i = 0; i < toks.length - 1; i++) {
    const a = toks[i].num;
    const b = toks[i + 1].num;
    if (a !== undefined && b !== undefined && a >= 80 && a <= 260 && b >= 40 && b <= 150 && a > b) {
      return take(i, i + 1, 0.6);
    }
  }
  return null;
}

function findWeight(toks: Tok[], used: Set<number>, hint?: FieldKey): { weight: number; conf: number } | null {
  const keyAt = toks.findIndex((t) => WEIGHT_KEY.has(t.sq));
  if (keyAt >= 0) {
    const a = nextNum(toks, keyAt + 1, 4, used);
    if (a >= 0) {
      used.add(a);
      return { weight: toks[a].num!, conf: 0.9 };
    }
  }
  for (let i = 0; i < toks.length - 1; i++) {
    if (toks[i].num !== undefined && !used.has(i) && KILO.has(toks[i + 1].sq)) {
      used.add(i);
      return { weight: toks[i].num!, conf: 0.85 };
    }
  }
  if (hint === "weight") {
    const a = nextNum(toks, 0, toks.length, used);
    if (a >= 0) {
      used.add(a);
      return { weight: toks[a].num!, conf: 0.8 };
    }
  }
  return null;
}

function findMonth(toks: Tok[], used: Set<number>, hint?: FieldKey): { month: number; conf: number } | null {
  const valueAt = (j: number): number | undefined => {
    const t = toks[j];
    if (!t) return undefined;
    if (t.ord !== undefined) return t.ord;
    if (t.num !== undefined && !used.has(j) && Number.isInteger(t.num)) return t.num;
    return undefined;
  };

  for (let k = 0; k < toks.length; k++) {
    if (!MONTH_KEY.has(toks[k].sq)) continue;
    // "do mahine baad" is a date, not the month of pregnancy.
    if (AFTER.has(toks[k + 1]?.sq ?? "") || AFTER.has(toks[k + 2]?.sq ?? "")) continue;
    for (let j = k - 1; j >= 0 && j >= k - 3; j--) {
      if (ORDINAL_TAILS.has(toks[j].sq)) continue;
      const v = valueAt(j);
      if (v !== undefined) {
        used.add(j);
        return { month: v, conf: 0.9 };
      }
      break;
    }
    const after = valueAt(k + 1);
    if (after !== undefined) {
      used.add(k + 1);
      return { month: after, conf: 0.8 };
    }
  }

  if (hint === "month") {
    for (let j = 0; j < toks.length; j++) {
      const v = valueAt(j);
      if (v !== undefined) {
        used.add(j);
        return { month: v, conf: 0.85 };
      }
    }
  }
  return null;
}

function findSymptoms(toks: Tok[]): { said: SymptomCode[]; denied: SymptomCode[]; none: boolean } {
  const said = new Set<SymptomCode>();
  const denied = new Set<SymptomCode>();
  const sq = toks.map((t) => t.sq);

  const record = (code: SymptomCode, at: number) => {
    if (code === "bleeding" && (SHORTAGE.has(sq[at + 1] ?? "") || SHORTAGE.has(sq[at + 2] ?? ""))) return; // "khoon ki kami" is anaemia
    // "No, sujan hai" is a Hinglish correction that adds swelling, not a denial.
    const affirmed = COPULA.has(sq[at + 1] ?? "");
    const negated =
      NEGATION.has(sq[at + 1] ?? "") ||
      NEGATION.has(sq[at + 2] ?? "") ||
      (!affirmed && (NEGATION_BEFORE.has(sq[at - 1] ?? "") || NEGATION_BEFORE.has(sq[at - 2] ?? "")));
    (negated ? denied : said).add(code);
  };

  for (const def of SYMPTOMS) {
    sq.forEach((w, i) => {
      if (def.single.has(w)) record(def.code, i);
      if (def.pair && def.pair[0].has(w)) {
        for (let j = i + 1; j <= i + 3 && j < sq.length; j++) {
          if (def.pair[1].has(sq[j])) {
            record(def.code, j);
            break;
          }
        }
      }
    });
  }
  // A symptom both said and denied in one breath: the denial is the correction.
  denied.forEach((c) => said.delete(c));
  // "koi takleef nahi hai": she is reporting that there are no symptoms.
  const none = sq.some(
    (w, i) =>
      TROUBLE.has(w) && ([1, 2, 3].some((d) => NEGATION.has(sq[i + d] ?? "")) || [1, 2].some((d) => NEGATION_BEFORE.has(sq[i - d] ?? ""))),
  );
  return { said: [...said], denied: [...denied], none: none && said.size === 0 };
}

function findIfa(toks: Tok[], hint?: FieldKey): boolean | undefined {
  const at = toks.findIndex((t) => IRON.has(t.sq));
  // Asked directly, "le rahi hai" is an answer even without the word "iron".
  if (at < 0 && hint !== "ifa") return undefined;
  const window = toks.slice(at + 1, at + 8).map((t) => t.sq);
  if (window.some((w) => NEGATION.has(w))) return false;
  if (window.some((w) => TAKING.has(w))) return true;
  // English puts the verb first: "taking iron tablets", "not taking iron", "isn't taking iron".
  for (let j = at - 1; j >= 0 && j >= at - 3; j--) {
    if (!TAKING.has(toks[j].sq)) continue;
    const p1 = toks[j - 1]?.sq ?? "";
    const p2 = toks[j - 2]?.sq ?? "";
    return !(NEGATION_BEFORE.has(p1) || (p1 === "t" && /n$/.test(p2)) || (NEGATION_BEFORE.has(p2) && p1 === "be"));
  }
  return undefined;
}

function titleCase(words: string[]): string {
  return words.map((w) => (/^[a-z]/.test(w) ? w[0].toUpperCase() + w.slice(1) : w)).join(" ");
}

/**
 * Every woman in her register the spoken name could mean, best matches first.
 * A full name beats a first name, which beats a match by sound across scripts.
 */
export function matchPatients(text: string, patients: Patient[]): { patient: Patient; conf: number }[] {
  const toks = tokenize(text);
  const sq = toks.map((t) => t.sq);
  const contains = (name: string[], words: string[]) =>
    name.length > 0 && words.some((_, i) => name.every((w, j) => words[i + j] === w));

  const full: Patient[] = [];
  const firstNameHits: Patient[] = [];
  for (const p of patients) {
    const hi = p.name.split(/\s+/).map(key);
    const en = p.nameEn.split(/\s+/).map(key);
    if (contains(hi, sq) || contains(en, sq)) full.push(p);
    else if (sq.includes(hi[0]) || sq.includes(en[0])) firstNameHits.push(p);
  }
  if (full.length) return full.map((patient) => ({ patient, conf: 0.95 }));
  if (firstNameHits.length) return firstNameHits.map((patient) => ({ patient, conf: firstNameHits.length === 1 ? 0.8 : 0.5 }));

  // A name written in another script ("சுனிதா தேவி") is compared by sound.
  const sounds = toks.map((t) => (isOtherIndic(t.raw) ? soundKey(t.raw) : ""));
  if (!sounds.some((k) => k.length >= 2)) return [];
  const soundFull: Patient[] = [];
  const soundHits: Patient[] = [];
  for (const p of patients) {
    // The register's own Devanagari spelling carries the vowels; Latin is the fallback.
    const name = (/[\u0900-\u0D7F]/.test(p.name) ? p.name : p.nameEn).split(/\s+/).map(soundKey);
    if (contains(name, sounds)) soundFull.push(p);
    else if (name[0].length >= 3 && sounds.includes(name[0])) soundHits.push(p);
  }
  if (soundFull.length) return soundFull.map((patient) => ({ patient, conf: 0.85 }));
  return soundHits.map((patient) => ({ patient, conf: soundHits.length === 1 ? 0.75 : 0.5 }));
}

/** Match a spoken name against the women already in her register: one woman, or none. */
export function matchPatient(text: string, patients: Patient[]): { patient: Patient; conf: number } | null {
  const hits = matchPatients(text, patients);
  return hits.length === 1 ? hits[0] : null;
}

const ORDINAL_WORDS: Record<string, number> = Object.fromEntries(Object.entries({
  pehli: 1, pehla: 1, pahli: 1, pahla: 1, first: 1, "पहली": 1, "पहला": 1,
  doosri: 2, dusri: 2, doosra: 2, dusra: 2, second: 2, "दूसरी": 2, "दूसरा": 2,
  teesri: 3, tisri: 3, third: 3, "तीसरी": 3,
}).map(([w, n]) => [key(w), n]));

/**
 * Her answer to "Which Sunita?": the tola, the husband's name, the full name,
 * or "the first / second one". Undefined when it still doesn't settle it.
 */
export function pickChoice(text: string, candidates: Patient[]): Patient | undefined {
  const byName = matchPatients(text, candidates);
  if (byName.length === 1) return byName[0].patient;

  const toks = tokenize(text);
  const sq = toks.map((t) => t.sq);
  const byHusband = candidates.filter((p) =>
    [p.husband, p.husbandEn].some((h) => h && h.split(/\s+/).map(key).every((w) => sq.includes(w))),
  );
  if (byHusband.length === 1) return byHusband[0];

  const nums = toks.map((t) => t.num).filter((n): n is number => n !== undefined);
  const tola = (p: Patient) => Number((p.villageEn ?? p.village).match(/\d+/)?.[0] ?? NaN);
  const byTola = candidates.filter((p) => nums.includes(tola(p)));
  if (byTola.length === 1) return byTola[0];

  const ord = toks.find((t) => t.ord !== undefined)?.ord ?? sq.map((w) => ORDINAL_WORDS[w]).find((n) => n !== undefined);
  const index = ord ?? (byTola.length === 0 && nums.length === 1 ? nums[0] : undefined);
  if (index !== undefined && index >= 1 && index <= candidates.length) return candidates[index - 1];
  return undefined;
}

/** A name not in the register: the words before the first clinical term. */
function leadingName(toks: Tok[], wholeUtterance: boolean): string | undefined {
  const words: string[] = [];
  let started = false;
  for (const t of toks) {
    const stop = t.num !== undefined || t.ord !== undefined || KEYWORDS.has(t.sq);
    if (!started && (LEADING_NOISE.has(t.sq) || NAME_FILLER.has(t.sq))) continue;
    if (stop || NAME_FILLER.has(t.sq)) {
      if (wholeUtterance && !stop) continue;
      break;
    }
    if (t.raw.length < 2 || !/^[\p{L}\p{M}]+$/u.test(t.raw)) break;
    started = true;
    words.push(t.raw);
    if (words.length === 3) break;
  }
  return words.length ? titleCase(words) : undefined;
}

type NumericField = "bp" | "weight" | "month" | "nextVisit";
const NUMERIC_FIELDS: NumericField[] = ["bp", "weight", "month", "nextVisit"];
/** Below CONFIDENT in lib/flow/machine.ts, so a corrected value is shown amber and read back. */
const CORRECTED = 0.6;

/** Words that take back what was just said: "matlab", "sorry", "I mean". */
const CORRECTION = wordSet("matlab", "matalab", "sorry", "sori", "wait", "actually", "galat", "मतलब", "सॉरी", "सोरी", "गलत", "रुको");
const I_MEAN: [string, string] = [key("i"), key("mean")];

/**
 * Where the speech after her last self-correction starts, or -1. A doubled
 * negation counts ("nahi nahi", "no no"), and since every language's "no" is
 * read as "nahi" before parsing, so does "இல்ல இல்ல" or "না না".
 */
function correctionEnd(toks: Tok[]): number {
  let end = -1;
  toks.forEach((t, i) => {
    if (CORRECTION.has(t.sq)) end = i + 1;
    else if (t.sq === I_MEAN[0] && toks[i + 1]?.sq === I_MEAN[1]) end = i + 2;
    else if (NEGATION.has(t.sq) && NEGATION.has(toks[i + 1]?.sq ?? "")) end = i + 2;
  });
  return end;
}

/** The four number fields, and which field each token was read as. */
function readNumbers(
  toks: Tok[],
  today: string,
  hint?: FieldKey,
): { values: Partial<Pick<Extraction, NumericField>>; confidence: Extraction["confidence"]; owner: Map<number, NumericField> } {
  const used = new Set<number>();
  const owner = new Map<number, NumericField>();
  const values: Partial<Pick<Extraction, NumericField>> = {};
  const confidence: Extraction["confidence"] = {};
  const claim = (field: NumericField) => used.forEach((i) => owner.has(i) || owner.set(i, field));

  const bp = findBp(toks, used, hint);
  if (bp) {
    values.bp = bp.bp;
    confidence.bp = bp.conf;
    claim("bp");
  }
  const weight = findWeight(toks, used, hint);
  if (weight) {
    values.weight = weight.weight;
    confidence.weight = weight.conf;
    claim("weight");
  }
  const month = findMonth(toks, used, hint);
  if (month) {
    values.month = month.month;
    confidence.month = month.conf;
    claim("month");
  }
  const date = parseDate(toks, today, { permissive: hint === "nextVisit", used });
  if (date) {
    values.nextVisit = date.iso;
    confidence.nextVisit = date.conf;
    date.used.forEach((i) => used.add(i));
    claim("nextVisit");
  }
  return { values, confidence, owner };
}

/**
 * Read the register fields out of one utterance with fixed rules. This is the
 * reader that works with no network and no keys, and the cross-check for the
 * language model when one is available.
 */
export function extractRules(text: string, ctx: RuleContext): Extraction {
  const toks = tokenize(text);
  const ex: Extraction = { confidence: {} };
  if (!toks.length) return ex;

  const whole = readNumbers(toks, ctx.today, ctx.hint);
  Object.assign(ex, whole.values);
  Object.assign(ex.confidence, whole.confidence);

  // "BP 150 by 95, nahi nahi, 140 by 90": she corrected herself mid-sentence.
  // Read what follows the last correction on its own; a number found there
  // wins. A bare "140 90" or "aathva" is read as the field she said just
  // before correcting herself.
  const from = correctionEnd(toks);
  if (from > 0 && from < toks.length) {
    // Relative dates ("agle hafte", "kal") hold no number tokens, so they own none.
    const before =
      [...whole.owner].filter(([i]) => i < from).sort((a, b) => b[0] - a[0])[0]?.[1] ??
      (whole.values.nextVisit !== undefined ? "nextVisit" : undefined);
    const tail = readNumbers(toks.slice(from), ctx.today, ctx.hint ?? before);
    for (const field of NUMERIC_FIELDS) {
      const value = tail.values[field];
      if (value === undefined) continue;
      const changed = JSON.stringify(value) !== JSON.stringify(ex[field]);
      if (!changed) continue;
      (ex as Record<NumericField, unknown>)[field] = value;
      // Two values in one breath: show it amber so the read-back settles it.
      ex.confidence[field] = Math.min(tail.confidence[field] ?? CORRECTED, CORRECTED);
    }
  }

  const symptoms = findSymptoms(toks);
  if (symptoms.said.length || symptoms.none) ex.symptoms = symptoms.said;
  if (symptoms.denied.length) ex.notSymptoms = symptoms.denied;
  if (symptoms.said.length || symptoms.denied.length || symptoms.none) ex.confidence.symptoms = 0.9;

  const ifa = findIfa(toks, ctx.hint);
  if (ifa !== undefined) {
    ex.ifa = ifa;
    ex.confidence.ifa = 0.9;
  }

  const hits = matchPatients(text, ctx.patients);
  const known = hits.length === 1 ? hits[0] : null;
  if (hits.length > 1) {
    // "Sunita" with two Sunitas in the register: the conversation asks which.
    ex.nameChoices = hits.map((h) => h.patient.id);
  } else if (known) {
    ex.name = known.patient.name;
    ex.nameEn = known.patient.nameEn;
    ex.patientId = known.patient.id;
    ex.confidence.name = known.conf;
  } else if (ctx.hint === "name") {
    const name = leadingName(toks, true);
    if (name) {
      ex.name = name;
      ex.confidence.name = 0.8;
    }
  } else if (toks.some((t) => NAME_CUE.has(t.sq))) {
    // "naam Kavita Kumari hai": she is telling us the name outright.
    const cueAt = toks.findIndex((t) => NAME_CUE.has(t.sq));
    const name = leadingName(toks.slice(cueAt + 1), true);
    if (name) {
      ex.name = name;
      ex.confidence.name = 0.8;
    }
  } else if (!ctx.hint && !ctx.nameKnown && hasAnyField(ex) && !isQuestion(text)) {
    // Only trust an unknown name at the start of a sentence that is clearly a
    // new visit record.
    const name = leadingName(toks, false);
    if (name) {
      ex.name = name;
      ex.confidence.name = 0.6;
    }
  }

  return ex;
}
