import { describe, expect, it } from "vitest";
import { detectIntent } from "../extract/intent";
import { extractRules } from "../extract/rules";
import { seed } from "../data/store";
import { initialState, step, type FlowState } from "../flow/machine";
import type { Heard } from "../types";
import { applyLearned, learnedThisWeek, learnFromNameFix, learnFromTurn, mergeLearned, type LearnedWord, type Missed } from "./words";

const TODAY = "2026-11-27";
const NOW = 1_800_000_000_000;

/** Runs the real flow with the learned words applied, as App.tsx does. */
function harness(start: LearnedWord[] = []) {
  const db = seed(TODAY);
  let state: FlowState = initialState();
  let missed: Missed | null = null;
  let learned = start;
  let n = 0;
  const say = (raw: string) => {
    const { text } = applyLearned(raw, learned);
    const hint = state.phase === "asking" ? state.pending ?? undefined : undefined;
    const heard: Heard = {
      text,
      intent: detectIntent(text),
      extraction: extractRules(text, { today: TODAY, patients: db.patients, hint, nameKnown: !!state.draft?.values.name && state.phase !== "saved" }),
      source: "rules",
    };
    const before = state;
    const out = step(state, heard, { today: TODAY, patients: db.patients, visits: db.visits, now: NOW + n, newId: () => `id${++n}` });
    state = out.state;
    const got = learnFromTurn(before, state, raw, missed, db.patients, NOW);
    missed = got.missed;
    learned = mergeLearned(learned, got.learned);
    return got.learned;
  };
  return { say, state: () => state, learned: () => learned, patients: db.patients };
}

describe("Didi learns your words", () => {
  it("learns a misheard name from her correction, and knows it next time", () => {
    const h = harness();
    h.say("Sunitha Devi, saatva mahina, BP 150 by 95");
    expect(h.state().draft?.values.patientId).toBeUndefined();
    const got = h.say("nahi, Sunita Devi");
    expect(h.state().draft?.values.patientId).toBe("p1");
    expect(got).toEqual([expect.objectContaining({ from: "sunitha", to: "sunita", kind: "name" })]);

    // A new visit: the same mishearing now finds her straight away.
    const next = harness(h.learned());
    next.say("Sunitha Devi, saatva mahina, BP 150 by 95");
    expect(next.state().draft?.values.patientId).toBe("p1");
  });

  it("does not learn when the correction is a different woman", () => {
    const p = seed(TODAY).patients.find((x) => x.id === "p2")!;
    expect(learnFromNameFix("Sunitha Devi", p, NOW)).toEqual([]);
  });

  it("learns a short phrase it missed from her second answer", () => {
    const missed: Missed = { text: "marod", field: "symptoms" };
    const before: FlowState = { ...initialState(), phase: "asking", pending: "symptoms", retries: 1, draft: { values: {}, status: { name: "heard", month: "heard", bp: "heard", weight: "empty", symptoms: "empty", ifa: "empty", nextVisit: "empty" }, transcript: [] } };
    const after: FlowState = { ...before, phase: "asking", pending: "ifa", retries: 0, draft: { ...before.draft!, status: { ...before.draft!.status, symptoms: "heard" } } };
    const got = learnFromTurn(before, after, "pet dard", missed, [], NOW);
    expect(got.learned).toEqual([expect.objectContaining({ from: "marod", to: "pet dard", kind: "answer" })]);
    expect(applyLearned("haan marod hai", got.learned).text).toBe("haan pet dard hai");
  });

  it("ignores long sentences and identical retries", () => {
    const before: FlowState = { ...initialState(), phase: "asking", pending: "symptoms", retries: 1, draft: { values: {}, status: { name: "heard", month: "empty", bp: "empty", weight: "empty", symptoms: "empty", ifa: "empty", nextVisit: "empty" }, transcript: [] } };
    const after: FlowState = { ...before, pending: "month", retries: 0, draft: { ...before.draft!, status: { ...before.draft!.status, symptoms: "heard" } } };
    expect(learnFromTurn(before, after, "sar dard", { text: "usko bahut zyada kuch ho raha tha kal", field: "symptoms" }, [], NOW).learned).toEqual([]);
    expect(learnFromTurn(before, after, "sar dard", { text: "sar dard", field: "symptoms" }, [], NOW).learned).toEqual([]);
  });

  it("replaces whole words only, longest phrase first", () => {
    const learned: LearnedWord[] = [
      { from: "pet", to: "X", at: NOW, kind: "answer", uses: 0 },
      { from: "pet mein marod", to: "pet dard", at: NOW, kind: "answer", uses: 0 },
    ];
    expect(applyLearned("Pet mein marod hai", learned)).toEqual({ text: "pet dard hai", used: ["pet mein marod"] });
    expect(applyLearned("petrol", learned).used).toEqual([]);
  });

  it("counts this week's words and keeps the newest meaning", () => {
    const a: LearnedWord = { from: "x", to: "a", at: NOW - 8 * 86400_000, kind: "answer", uses: 0 };
    const b: LearnedWord = { from: "x", to: "b", at: NOW, kind: "answer", uses: 0 };
    const merged = mergeLearned([a], [b]);
    expect(merged).toEqual([b]);
    expect(learnedThisWeek([a, b], NOW)).toBe(1);
  });
});
