import { key, normalize } from "../extract/normalize";
import { soundKey } from "../extract/script";
import type { FlowState } from "../flow/machine";
import type { FieldKey, Patient } from "../types";
import { vault } from "../secure/vault";

/*
  "Didi learns your words." When she corrects the app, the word it got wrong
  is remembered on her phone, so it is understood next time. Two moments
  teach it, both ones where she has told us the answer herself:

  1. A name correction. The app heard "Sunitha Devi" (no such woman), read
     it back, she said "nahi, Sunita Devi". The word that differs and sounds
     alike, "sunitha", now means "sunita".
  2. A question answered on the second try. Asked about symptoms, she said
     "pet mein marod" and the app couldn't use it; then she said "pet dard"
     (or tapped an answer) and it could. The short phrase it missed now
     means what she said next.

  Nothing leaves the phone. She can see every learned word and forget it.
*/

export interface LearnedWord {
  /** The words as heard, normalized: "sunitha", "pet mein marod". */
  from: string;
  /** What they mean, as words the reader already knows: "sunita", "pet dard". */
  to: string;
  /** When it was learned (ms). */
  at: number;
  kind: "name" | "answer";
  /** Times it has helped since. */
  uses: number;
}

/** A failed answer waiting to be explained by the next one. */
export interface Missed {
  text: string;
  field: FieldKey;
}

const MAX_WORDS = 200;
/** A phrase longer than this is a sentence, not a word to learn. */
const MAX_PHRASE = 3;
const WEEK_MS = 7 * 24 * 3600_000;

const words = (s: string) => normalize(s).split(" ").filter(Boolean);

/**
 * Put her learned meanings into what she said before the reader sees it.
 * Longest phrases first, whole words only.
 */
export function applyLearned(text: string, learned: LearnedWord[]): { text: string; used: string[] } {
  if (!learned.length || !text.trim()) return { text, used: [] };
  const toks = words(text);
  const keys = toks.map(key);
  const used: string[] = [];
  const sorted = [...learned].sort((a, b) => b.from.split(" ").length - a.from.split(" ").length);
  const out: string[] = [];
  let i = 0;
  outer: while (i < toks.length) {
    for (const w of sorted) {
      const f = w.from.split(" ").map(key);
      if (f.every((k, j) => keys[i + j] === k)) {
        out.push(w.to);
        if (!used.includes(w.from)) used.push(w.from);
        i += f.length;
        continue outer;
      }
    }
    out.push(toks[i]);
    i += 1;
  }
  return used.length ? { text: out.join(" "), used } : { text, used };
}

function editDistance(a: string, b: string): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++)
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}

/** Two spellings of one word: same sound, or one or two letters apart in a word of 4+. */
function alike(heard: string, right: string): boolean {
  const a = key(heard);
  const b = key(right);
  if (a === b || a.length < 3 || b.length < 3) return false;
  const sa = soundKey(heard);
  if (sa.length >= 2 && sa === soundKey(right)) return true;
  const limit = Math.max(a.length, b.length) >= 7 ? 2 : 1;
  return a[0] === b[0] && Math.min(a.length, b.length) >= 4 && editDistance(a, b) <= limit;
}

/**
 * She corrected a name the app had heard as nobody in her register to a
 * woman who is. Each word of the old name that is a near-miss of the
 * matching word in hers is learned.
 */
export function learnFromNameFix(heardName: string, patient: Patient, now: number): LearnedWord[] {
  const heard = words(heardName);
  const out: LearnedWord[] = [];
  for (const spelling of [patient.nameEn, patient.name]) {
    const right = words(spelling);
    if (right.length !== heard.length) continue;
    heard.forEach((h, i) => {
      if (alike(h, right[i]) && !out.some((w) => w.from === h)) out.push({ from: h, to: right[i], at: now, kind: "name", uses: 0 });
    });
    if (out.length) break;
  }
  return out;
}

/**
 * What one turn teaches, from the flow before and after it. Returns the words
 * learned and the answer that missed, to be explained by the next turn.
 */
export function learnFromTurn(
  before: FlowState,
  after: FlowState,
  text: string,
  missed: Missed | null,
  patients: Patient[],
  now: number,
): { learned: LearnedWord[]; missed: Missed | null } {
  const learned: LearnedWord[] = [];

  // 1. A name fixed from nobody to one of her women.
  const oldName = before.draft?.values.name;
  const newId = after.draft?.values.patientId;
  if (oldName && !before.draft?.values.patientId && newId) {
    const p = patients.find((x) => x.id === newId);
    if (p) learned.push(...learnFromNameFix(oldName, p, now));
  }

  // 2. A question she had to answer twice.
  const field = before.phase === "asking" ? before.pending : null;
  const stillAsking = after.phase === "asking" && after.pending === field && after.retries > before.retries;
  const answered = field !== null && after.draft?.status[field] !== undefined && after.draft.status[field] !== "empty" && !stillAsking;
  if (missed && field === missed.field && answered) {
    const from = words(missed.text);
    const to = words(text);
    const fresh = from.join(" ") !== to.join(" ") && from.some((w) => !to.includes(w));
    if (from.length && from.length <= MAX_PHRASE && to.length && to.length <= MAX_PHRASE + 1 && fresh) {
      learned.push({ from: from.join(" "), to: to.join(" "), at: now, kind: "answer", uses: 0 });
    }
  }
  const nextMissed = field !== null && stillAsking && text.trim() ? { text, field } : null;
  return { learned, missed: nextMissed };
}

/** Add new words, newest meaning winning, oldest dropped past the cap. */
export function mergeLearned(list: LearnedWord[], add: LearnedWord[]): LearnedWord[] {
  if (!add.length) return list;
  const keyOf = (w: LearnedWord) => w.from.split(" ").map(key).join(" ");
  const fresh = new Set(add.map(keyOf));
  return [...list.filter((w) => !fresh.has(keyOf(w))), ...add].slice(-MAX_WORDS);
}

export function markUsed(list: LearnedWord[], used: string[]): LearnedWord[] {
  if (!used.length) return list;
  return list.map((w) => (used.includes(w.from) ? { ...w, uses: w.uses + 1 } : w));
}

export function learnedThisWeek(list: LearnedWord[], now: number): number {
  return list.filter((w) => now - w.at < WEEK_MS).length;
}

const STORE = "boldidi.words";

export function loadLearned(): LearnedWord[] {
  try {
    const v = JSON.parse(vault.getItem(STORE) ?? "[]") as unknown;
    return Array.isArray(v) ? (v as LearnedWord[]).filter((w) => typeof w?.from === "string" && typeof w?.to === "string") : [];
  } catch {
    return [];
  }
}

export function saveLearned(list: LearnedWord[]): void {
  try {
    vault.setItem(STORE, JSON.stringify(list));
  } catch {
    // Storage blocked: learned for this session only.
  }
}
