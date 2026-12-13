import { describe, expect, it } from "vitest";
import { detectIntent } from "../extract/intent";
import { extractRules } from "../extract/rules";
import { seed } from "../data/store";
import { initialState, step, type FlowContext, type FlowState, type Outcome } from "./machine";
import { navCommand } from "./navigate";
import type { Heard } from "../types";

const TODAY = "2026-11-27";

function harness() {
  const db = seed(TODAY);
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
    return out;
  };
  return { say, state: () => state };
}

const spoken = (out: Outcome) => out.say.map((l) => l.text.en).join(" ");

describe("spoken navigation", () => {
  it("hears 'go back' in every language", () => {
    for (const s of [
      "go back", "Go back.", "back", "home", "take me home please", "close", "वापस जाओ", "पीछे जाओ", "होम पे चलो", "गो बैक",
      "wapas jao", "peeche chalo", "बंद करो", "मागे जा", "ফিরে যাও", "వెనక్కి వెళ్ళు", "பின்னால் போ", "પાછા જાઓ", "ಹಿಂದೆ ಹೋಗು",
      "തിരികെ പോകൂ", "ਵਾਪਸ ਜਾਓ",
    ]) {
      expect(navCommand(s), s).toEqual({ to: "back" });
    }
  });

  it("opens the registers, a tab by name, and the page for the ANM", () => {
    expect(navCommand("open register")).toEqual({ to: "registers" });
    expect(navCommand("रजिस्टर खोलो")).toEqual({ to: "registers" });
    expect(navCommand("show me the due list")).toEqual({ to: "registers", tab: "due" });
    expect(navCommand("आने वाली विजिट दिखाओ")).toEqual({ to: "registers", tab: "due" });
    expect(navCommand("मासिक रिपोर्ट दिखाओ")).toEqual({ to: "registers", tab: "month" });
    expect(navCommand("monthly report")).toEqual({ to: "registers", tab: "month" });
    expect(navCommand("ANC register")).toEqual({ to: "registers", tab: "anc" });
    expect(navCommand("மாத அறிக்கை")).toEqual({ to: "registers", tab: "month" });
    expect(navCommand("रजिस्टर का पन्ना खोलो")).toEqual({ to: "page" });
    expect(navCommand("register page")).toEqual({ to: "page" });
  });

  it("changes the language, or opens the picker", () => {
    expect(navCommand("change language")).toEqual({ to: "language" });
    expect(navCommand("भाषा बदलो")).toEqual({ to: "language" });
    expect(navCommand("settings")).toEqual({ to: "language" });
    expect(navCommand("हिंदी में बात करो")).toEqual({ to: "language", lang: "hi" });
    expect(navCommand("Hindi mein bolo")).toEqual({ to: "language", lang: "hi" });
    expect(navCommand("switch to Tamil")).toEqual({ to: "language", lang: "ta" });
    expect(navCommand("English please")).toEqual({ to: "language", lang: "en" });
    expect(navCommand("தமிழ்")).toEqual({ to: "language", lang: "ta" });
    expect(navCommand("বাংলা")).toEqual({ to: "language", lang: "bn" });
  });

  it("opens her details, the keyboard, and turns the voice back on", () => {
    expect(navCommand("my details")).toEqual({ to: "me" });
    expect(navCommand("मेरी जानकारी")).toEqual({ to: "me" });
    expect(navCommand("I will type")).toEqual({ to: "type" });
    expect(navCommand("टाइप करो")).toEqual({ to: "type" });
    expect(navCommand("awaaz chalu karo")).toEqual({ to: "sound" });
    expect(navCommand("chup mode band karo")).toEqual({ to: "sound" });
    expect(navCommand("unmute")).toEqual({ to: "sound" });
  });

  it("never takes a visit, a question or an answer for a command", () => {
    for (const s of [
      "Sunita ghar par nahi mili, kal wapas jana hai",
      "सुनीता वापस नहीं आई",
      "Sunita ka register",
      "BP 120 by 80",
      "back pain hai",
      "वापस 2 दिन बाद",
      "aaj ka kaam batao",
      "phir se bolo",
      "haan",
      "nahi",
      "cancel",
      "chup",
      "mute",
      "do",
      "Tamil Selvi seventh month",
      "रिपोर्ट एएनएम को भेज दो",
      "आज का हिसाब",
      "please",
    ]) {
      expect(navCommand(s), s).toBeNull();
    }
  });
});

describe("going back from each screen", () => {
  it("goes home from home, however often she says it", () => {
    const h = harness();
    for (let i = 0; i < 3; i++) {
      const out = h.say("go back");
      expect(out.nav).toEqual({ to: "back" });
      expect(out.say).toEqual([]);
      expect(h.state().phase).toBe("idle");
      expect(h.state().draft).toBeNull();
    }
  });

  it("goes home after an answer", () => {
    const h = harness();
    h.say("Pooja Yadav ki pichli report batao");
    expect(h.state().focus).toBeDefined();
    const out = h.say("वापस जाओ");
    expect(out.nav).toEqual({ to: "back" });
    expect(h.state().phase).toBe("idle");
    expect(h.state().focus).toBeUndefined();
    expect(h.state().said).toBeUndefined();
  });

  it("asks before dropping a visit she has dictated; back again keeps it", () => {
    const h = harness();
    h.say("Sunita Devi, saatva mahina, BP 150 by 95");
    expect(h.state().phase).toBe("confirming");

    let out = h.say("go back");
    expect(out.nav).toBeUndefined();
    expect(h.state().phase).toBe("cancelling");
    expect(spoken(out)).toBe("Discard this visit? Yes or no.");

    // Back on "drop it?" dismisses the question, like a phone's back on a dialog.
    out = h.say("back");
    expect(h.state().phase).toBe("confirming");
    expect(h.state().draft!.values.bp).toEqual({ sys: 150, dia: 95 });

    h.say("back");
    out = h.say("haan");
    expect(h.state().phase).toBe("idle");
    expect(h.state().draft).toBeNull();
  });

  it("drops a visit with nothing said into it yet", () => {
    const h = harness();
    h.say("Sunita Devi new visit");
    expect(h.state()).toMatchObject({ phase: "asking", pending: "month" });
    const out = h.say("go back");
    expect(out.nav).toEqual({ to: "back" });
    expect(h.state().phase).toBe("idle");
    expect(h.state().draft).toBeNull();
  });

  it("drops a pending worklist confirmation", () => {
    const h = harness();
    h.say("Sunita Devi ghar par nahi mili, kal dobara jana hai");
    expect(h.state().work?.kind).toBe("confirm");
    const out = h.say("go back");
    expect(out.nav).toEqual({ to: "back" });
    expect(h.state().work).toBeUndefined();
  });

  it("'cancel' with nothing to cancel goes home instead of 'I didn't catch that'", () => {
    const h = harness();
    const out = h.say("cancel");
    expect(out.nav).toEqual({ to: "back" });
    expect(out.say).toEqual([]);
  });
});

describe("other places, by voice", () => {
  it("keeps a dictated visit when she asks for a register, and repeats the question", () => {
    const h = harness();
    h.say("Sunita Devi, saatva mahina, BP 150 by 95");
    const out = h.say("open register");
    expect(out.nav).toBeUndefined();
    expect(spoken(out)).toMatch(/^First finish this visit, or say: cancel this visit\. .*Is that right\?$/);
    expect(h.state().phase).toBe("confirming");
  });

  it("opens a register tab from home", () => {
    const h = harness();
    expect(h.say("due list").nav).toEqual({ to: "registers", tab: "due" });
  });

  it("switches language mid-visit without touching the visit, and 'repeat' still works", () => {
    const h = harness();
    const first = h.say("Sunita Devi, saatva mahina, BP 150 by 95");
    const out = h.say("हिंदी में बात करो");
    expect(out.nav).toEqual({ to: "language", lang: "hi" });
    expect(h.state().phase).toBe("confirming");
    expect(h.say("repeat").say).toEqual(first.say);
  });

  it("turns the voice back on and asks the open question again", () => {
    const h = harness();
    h.say("Sunita Devi, saatva mahina, BP 150 by 95");
    const out = h.say("awaaz chalu karo");
    expect(out.nav).toEqual({ to: "sound" });
    expect(spoken(out)).toMatch(/^Okay, I will say my replies aloud\. .*Is that right\?$/);
    expect(out.listen).toBe(true);
  });
});

describe("putting the app on the home screen", () => {
  it("opens her details, where the install button is", () => {
    expect(navCommand("install app")).toEqual({ to: "me" });
    expect(navCommand("ऐप इंस्टॉल करो")).toEqual({ to: "me" });
    expect(navCommand("add to home screen")).toEqual({ to: "me" });
    // "Home screen" alone is still home.
    expect(navCommand("home screen")).toEqual({ to: "back" });
  });
});

describe("logging out by voice", () => {
  it("opens her details, where log out asks before removing anything", () => {
    expect(navCommand("log out")).toEqual({ to: "me" });
    expect(navCommand("लॉग आउट करो")).toEqual({ to: "me" });
    expect(navCommand("sign out")).toEqual({ to: "me" });
  });
});
