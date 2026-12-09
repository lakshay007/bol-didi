import { answerQuestion, briefing, isBriefing } from "../data/registers";
import { wordSet } from "../extract/normalize";
import { tokenize } from "../extract/numbers";
import { needsReferral } from "../rules/alerts";
import type { Heard, Patient } from "../types";
import type { FlowContext, FlowState, Outcome } from "./machine";
import { noReferralLine, QUIET_ON, referralDoneLine, WHOSE_REFERRAL, whichLine } from "./speech";

// Sentences that ask the app to do something rather than record a visit: the
// morning briefing, closing a referral, quiet mode, questions about the
// register. Each is tried in order; a sentence that carries visit fields never
// reaches here (see fromRest in machine.ts).

const WENT = wordSet("gayi", "gai", "gaye", "gaya", "pahunchi", "pahuchi", "went", "gone", "reached", "गई", "गयी", "गए", "गया", "पहुंची", "पहुँची");
const QUIET = wordSet("chup", "quiet", "silent", "mute", "चुप");

export function hasWord(text: string, words: Set<string>): boolean {
  return tokenize(text).some((t) => words.has(t.sq));
}

/** Close the referral raised at her latest visit, if it is still open. */
export function closeReferralFor(patient: Patient, ctx: FlowContext, rest: FlowState): Outcome {
  const latest = ctx.visits.filter((v) => v.patientId === patient.id).sort((a, b) => b.createdAt - a.createdAt)[0];
  if (!latest || !needsReferral(latest.alerts) || latest.referralClosed) {
    return { state: rest, say: [noReferralLine(patient)], listen: false };
  }
  return { state: rest, say: [referralDoneLine(patient)], listen: false, closed: { visitId: latest.id } };
}

/**
 * The outcome for a command, or null when the sentence isn't one.
 * `onlyNameOrDay`: nothing in it but a name and perhaps a day.
 */
export function runCommand(heard: Heard, ctx: FlowContext, rest: FlowState, onlyNameOrDay: boolean): Outcome | null {
  const ex = heard.extraction;
  const idle = { ...rest, misses: 0 };

  // "Chup": replies go to the screen. Short, and nothing else in it.
  if (onlyNameOrDay && !ex.name && tokenize(heard.text).length <= 4 && hasWord(heard.text, QUIET)) {
    return { state: idle, say: [QUIET_ON], listen: false, quiet: true };
  }

  // "Pooja PHC gayi thi": the referred woman reached the facility.
  if (onlyNameOrDay && heard.intent !== "question" && hasWord(heard.text, WENT)) {
    if (ex.nameChoices && ex.nameChoices.length > 1) {
      const candidates = ex.nameChoices.map((id) => ctx.patients.find((p) => p.id === id)!).filter(Boolean);
      return {
        state: { ...idle, phase: "choosing", choices: candidates.map((c) => c.id), choiceFor: "close" },
        say: [whichLine(candidates)],
        listen: true,
      };
    }
    const patient = ex.patientId ? ctx.patients.find((p) => p.id === ex.patientId) : undefined;
    if (!patient) return { state: idle, say: [WHOSE_REFERRAL], listen: false };
    return closeReferralFor(patient, ctx, idle);
  }

  // "Aaj ka kaam batao": her plan for the day, read from the saved visits.
  if (onlyNameOrDay && !ex.name && isBriefing(heard.text)) {
    return { state: idle, say: [briefing(ctx)], listen: false };
  }

  return null;
}

/** A question about the register: "Kal kiske ghar jaana hai?" */
export function answer(heard: Heard, ctx: FlowContext, rest: FlowState): Outcome {
  return { state: { ...rest, misses: 0 }, say: [answerQuestion(heard.text, ctx)], listen: false };
}
