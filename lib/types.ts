import type { Text } from "./i18n/langs";

export type FieldKey =
  | "name"
  | "month"
  | "bp"
  | "weight"
  | "symptoms"
  | "ifa"
  | "nextVisit";

export const FIELD_KEYS: FieldKey[] = [
  "name",
  "month",
  "bp",
  "weight",
  "symptoms",
  "ifa",
  "nextVisit",
];

/** Fields the antenatal register cannot be filed without. */
export const REQUIRED_FIELDS: FieldKey[] = ["name", "month", "bp", "nextVisit"];

export type SymptomCode =
  | "swelling"
  | "headache"
  | "blurred_vision"
  | "bleeding"
  | "fever"
  | "dizziness"
  | "vomiting"
  | "abdominal_pain";

export const SYMPTOM_CODES: SymptomCode[] = [
  "swelling",
  "headache",
  "blurred_vision",
  "bleeding",
  "fever",
  "dizziness",
  "vomiting",
  "abdominal_pain",
];

export interface BloodPressure {
  sys: number;
  dia: number;
}

export interface VisitValues {
  /** As spoken, or as the register spells it when she matched a known woman. */
  name?: string;
  /** Latin spelling, when known. Used to show the name in non-Devanagari languages. */
  nameEn?: string;
  /** Set when the name matched a woman already in the register. */
  patientId?: string;
  month?: number;
  bp?: BloodPressure;
  weight?: number;
  symptoms?: SymptomCode[];
  ifa?: boolean;
  /** ISO date, yyyy-mm-dd */
  nextVisit?: string;
}

/** What one utterance contributed. Absent keys were not mentioned. */
export interface Extraction extends VisitValues {
  /** Symptoms the speaker explicitly denied ("sujan nahi hai"). */
  notSymptoms?: SymptomCode[];
  /** 0 to 1 per field that is present. */
  confidence: Partial<Record<FieldKey, number>>;
  /** Two or more women in the register answer to the name she said: their ids. */
  nameChoices?: string[];
}

export type Intent =
  | "yes"
  | "no"
  | "skip"
  | "cancel"
  | "question"
  | "unclear";

export interface Heard {
  text: string;
  intent: Intent;
  extraction: Extraction;
  /** Which reader produced the fields. */
  source: "rules" | "llm+rules";
}

export type FieldStatus = "empty" | "heard" | "unsure" | "confirmed" | "pending";

export interface Patient {
  id: string;
  /** Devanagari, as the register shows it. */
  name: string;
  /** Latin spelling, used to match Hinglish transcripts. */
  nameEn: string;
  village: string;
  /** Latin spelling of the village, for non-Devanagari languages. */
  villageEn?: string;
  month?: number;
  /** ISO date of the next visit already on the books. */
  nextDue?: string;
  /** Her husband's name, used to tell two women of the same name apart. */
  husband?: string;
  husbandEn?: string;
}

export type AlertLevel = "urgent" | "refer" | "advise";

export type AlertCode = "bp_severe" | "bp_high_with_signs" | "bp_high" | "bleeding" | "fever" | "ifa_missed";

/** A danger rule that fired. The words are rendered per language from the code. */
export interface Alert {
  code: AlertCode;
  level: AlertLevel;
  bp?: BloodPressure;
  /** The danger signs that made a high BP urgent. */
  signs?: SymptomCode[];
}

export interface Visit extends VisitValues {
  id: string;
  patientId: string;
  name: string;
  nameEn?: string;
  /** ISO date the visit was recorded. */
  date: string;
  createdAt: number;
  alerts: Alert[];
  /** Required fields she chose to fill in later. */
  pendingFields: FieldKey[];
  transcript: string[];
  /** Set when the ASHA confirmed a referred woman reached the facility. */
  referralClosed?: { date: string; how: "voice" | "tap" };
}

/** One thing the app says, in every language: spoken in hers, shown in the screen's. */
export interface Line {
  text: Text;
  tone?: "alert" | "advise" | "plain";
}
