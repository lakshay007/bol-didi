import { describe, expect, it } from "vitest";
import { addVisit, closeReferral, seed } from "../data/store";
import { detectIntent } from "../extract/intent";
import { extractRules } from "../extract/rules";
import { initialState, step, type FlowContext, type FlowState, type Outcome } from "../flow/machine";
import { FIELD_KEYS, type FieldKey, type Heard } from "../types";
import { LANGS, PACKS, personName, type Lang } from ".";

// Every language runs the same visit, with no keys: its own sample lines go
// through the rule parser and the conversation exactly as speech would.

const TODAY = "2026-11-27"; // a Friday, so "next Tuesday" is 1 December
const NEXT_TUESDAY = "2026-12-01";

/** Characters of each language's own script, to catch an untranslated pack. */
const SCRIPT: Record<Lang, RegExp> = {
  en: /[a-z]/i,
  hi: /[ऀ-ॿ]/,
  mr: /[ऀ-ॿ]/,
  bn: /[ঀ-৿]/,
  pa: /[਀-੿]/,
  gu: /[઀-૿]/,
  ta: /[஀-௿]/,
  te: /[ఀ-౿]/,
  kn: /[ಀ-೿]/,
  ml: /[ഀ-ൿ]/,
};

function harness() {
  let db = seed(TODAY);
  let state: FlowState = initialState();
  let n = 0;
  const ctx = (): FlowContext => ({ today: TODAY, patients: db.patients, visits: db.visits, now: 1_800_000_000_000 + n, newId: () => `id${++n}` });
  const say = (text: string): Outcome => {
    const hint = state.phase === "asking" ? (state.pending ?? undefined) : undefined;
    const heard: Heard = {
      text,
      intent: detectIntent(text),
      extraction: extractRules(text, { today: TODAY, patients: db.patients, hint, nameKnown: !!state.draft?.values.name && state.phase !== "saved" }),
      source: "rules",
    };
    const out = step(state, heard, ctx());
    state = out.state;
    if (out.saved) db = addVisit(db, out.saved, out.newPatient);
    if (out.closed) db = closeReferral(db, out.closed.visitId, TODAY);
    return out;
  };
  return { say, state: () => state, db: () => db };
}

describe.each(LANGS)("language %s", (lang) => {
  const pack = PACKS[lang];
  const s = pack.samples;
  const patients = seed(TODAY).patients;
  const read = (text: string, hint?: FieldKey) => extractRules(text, { today: TODAY, patients, hint });

  it("is translated into its own script", () => {
    if (lang !== "en") expect(pack).not.toBe(PACKS.en);
    for (const text of [pack.ask.bp, pack.say.yesNo, pack.ui.visitTitle, pack.ui.hint, pack.alert.bleeding, s.visit, s.question]) {
      expect(text, text).toMatch(SCRIPT[lang]);
    }
  });

  it("reads Sunita's visit, takes a spoken correction and files it", () => {
    const h = harness();
    h.say(s.visit);
    expect(h.state().phase).toBe("confirming");
    const v = h.state().draft!.values;
    expect(v.patientId).toBe("p1");
    expect(v.month).toBe(7);
    expect(v.bp).toEqual({ sys: 150, dia: 95 });
    expect(v.symptoms).toContain("swelling");
    expect(v.ifa).toBe(false);

    h.say(s.fixBp);
    expect(h.state().phase).toBe("confirming");
    expect(h.state().draft!.values.bp).toEqual({ sys: 140, dia: 90 });
    expect(h.state().draft!.values.month).toBe(7);

    h.say(s.yes);
    expect(h.state().phase).toBe("asking");
    expect(h.state().pending).toBe("weight");

    h.say(s.answer.weight);
    expect(h.state().draft!.values.weight).toBe(58);
    expect(h.state().pending).toBe("nextVisit");

    h.say(s.answer.nextVisit);
    expect(h.state().phase).toBe("confirming");
    expect(h.state().draft!.values.nextVisit).toBe(NEXT_TUESDAY);

    const out = h.say(s.yes);
    expect(h.state().phase).toBe("saved");
    expect(out.saved!.alerts.map((a) => a.code)).toEqual(["bp_high_with_signs", "ifa_missed"]);
    // The read-back and the alerts are spoken in this language.
    expect(out.say.map((l) => l.text[lang]).join(" ")).toMatch(SCRIPT[lang]);
  });

  it("reads Rekha's complete visit in one go", () => {
    const h = harness();
    h.say(s.complete);
    const v = h.state().draft!.values;
    expect(v.patientId).toBe("p2");
    expect(v.month).toBe(5);
    expect(v.bp).toEqual({ sys: 110, dia: 70 });
    expect(v.weight).toBe(52);
    expect(v.symptoms).toEqual([]);
    expect(v.ifa).toBe(true);
    expect(v.nextVisit).toBe(NEXT_TUESDAY);
    const out = h.say(s.yes);
    expect(out.saved!.pendingFields).toEqual([]);
  });

  it("reads a bare answer to each gap question", () => {
    expect(read(s.answer.name, "name").patientId).toBe("p1");
    expect(read(s.answer.month, "month").month).toBe(7);
    expect(read(s.answer.bp, "bp").bp).toEqual({ sys: 120, dia: 80 });
    expect(read(s.answer.weight, "weight").weight).toBe(58);
    expect(read(s.answer.symptoms, "symptoms").symptoms).toEqual([]);
    expect(read(s.answer.nextVisit, "nextVisit").nextVisit).toBe(NEXT_TUESDAY);
    const ifa = read(s.answer.ifa, "ifa").ifa;
    expect(ifa === true || (ifa === undefined && detectIntent(s.answer.ifa) === "yes")).toBe(true);
  });

  it("knows yes, no, don't know and discard", () => {
    expect(detectIntent(s.yes)).toBe("yes");
    expect(detectIntent(s.no)).toBe("no");
    expect(detectIntent(s.dontKnow)).toBe("skip");
    expect(detectIntent(s.cancel)).toBe("cancel");
    expect(detectIntent(s.question)).toBe("question");
  });

  it("answers whose home is due tomorrow", () => {
    const h = harness();
    const out = h.say(s.question);
    expect(h.state().phase).toBe("idle");
    const said = out.say.map((l) => l.text[lang]).join(" ");
    const db = h.db();
    for (const id of ["p2", "p3"]) expect(said).toContain(personName(lang, db.patients.find((p) => p.id === id)!));
  });

  it("closes Pooja's referral by voice", () => {
    const h = harness();
    const out = h.say(s.closeReferral);
    expect(out.closed).toBeDefined();
    expect(h.state().phase).toBe("idle");
  });

  it("asks which Sunita, and takes the tola as the answer", () => {
    const h = harness();
    h.say(s.which);
    expect(h.state().phase).toBe("choosing");
    h.say(s.whichAnswer);
    expect(h.state().draft?.values.patientId).toBe("p6");
  });

  it("speaks the morning briefing", () => {
    const h = harness();
    const out = h.say(s.briefing);
    expect(h.state().phase).toBe("idle");
    const said = out.say.map((l) => l.text[lang]).join(" ");
    const db = h.db();
    for (const id of ["p1", "p3"]) expect(said).toContain(personName(lang, db.patients.find((p) => p.id === id)!));
  });

  it("finds Sunita when her name is written in this script", () => {
    const fromName = read(s.answer.name, "name");
    expect(fromName.name).toBe("सुनीता देवी");
    expect(fromName.nameEn).toBe("Sunita Devi");
  });

  it("has every field and question", () => {
    for (const f of FIELD_KEYS) {
      expect(pack.field[f]).toBeTruthy();
      expect(pack.ask[f]).toBeTruthy();
    }
  });
});

describe("across scripts", () => {
  const patients = seed(TODAY).patients;
  const read = (text: string, hint?: FieldKey) => extractRules(text, { today: TODAY, patients, hint });

  it.each([
    ["சுனிதா தேவி", "p1"], // Tamil writes Sunita with ச
    ["సునీత దేవి", "p1"], // Telugu ends on the inherent vowel
    ["রেখা কুমারী", "p2"],
    ["ಪೂಜಾ ಯಾದವ್", "p3"],
    ["അനിത സിംഗ്", "p4"],
    ["ਗੀਤਾ ਪਾਸਵਾਨ", "p5"],
  ])("finds %s in the register", (name, id) => {
    expect(read(name, "name").patientId).toBe(id);
  });

  it("asks which Sunita when only the first name is said, in any script", () => {
    // Two women in the register are called Sunita.
    expect(read("ஸுனிதா", "name").nameChoices).toEqual(["p1", "p6"]);
  });

  it.each(["அந்த", "இந்த", "எந்த", "உண்டு", "ఉంది", "கிட்ட"])("does not take the common word %s for a name", (word) => {
    expect(read(`${word} 150/95`).patientId).toBeUndefined();
  });

  it("does not hear a Telugu yes as a name correction", () => {
    expect(detectIntent("అవును, సరిగ్గా ఉంది")).toBe("yes");
    expect(read("అవును, సరిగ్గా ఉంది").patientId).toBeUndefined();
  });

  it.each([
    ["ಊತವಿಲ್ಲ", "swelling"],
    ["പനിയില്ല", "fever"],
  ])("reads the fused denial %s", (word, symptom) => {
    const ex = read(`ಬಿಪಿ 120/80 ${word}`);
    expect(ex.notSymptoms).toContain(symptom);
    expect(ex.symptoms ?? []).not.toContain(symptom);
  });

  it.each(["ಬಿ ಪಿ 150 ಬೈ 95", "બી પી 150 બાય 95", "ਬੀ ਪੀ 150 ਬਟਾ 95"])("reads BP spelled as two letters: %s", (text) => {
    expect(read(text).bp).toEqual({ sys: 150, dia: 95 });
  });
});
