import { describe, expect, it } from "vitest";
import { parseDate } from "./dates";
import { detectIntent } from "./intent";
import { NUMBER_COLLISIONS, tokenize } from "./numbers";
import { extractRules } from "./rules";
import { seed } from "../data/store";

// Friday 27 Nov 2026
const TODAY = "2026-11-27";
const patients = seed(TODAY).patients;
const read = (text: string, hint?: Parameters<typeof extractRules>[1]["hint"]) =>
  extractRules(text, { today: TODAY, patients, hint });
const nums = (text: string) => tokenize(text).filter((t) => t.num !== undefined).map((t) => t.num);

describe("spoken numbers", () => {
  it("has no word that means two different numbers", () => {
    expect(NUMBER_COLLISIONS).toEqual([]);
  });

  it.each([
    ["ek sau pachas", [150]],
    ["dedh sau", [150]],
    ["डेढ़ सौ", [150]],
    ["एक सौ पचास बटा पंचानवे", [150, 95]],
    ["one fifty by ninety five", [150, 95]],
    ["one forty by ninety", [140, 90]],
    ["one hundred forty five", [145]],
    ["१५० बटा ९५", [150, 95]],
    ["150/95", [150, 95]],
    ["sava sau", [125]],
    ["saadhe pachas kilo", [50.5]],
    ["paune do sau", [175]],
    ["dhai kilo", [2.5]],
    ["pachpan", [55]],
    ["saat", [7]],
    ["saath", [60]],
  ])("%s", (text, expected) => {
    expect(nums(text)).toEqual(expected);
  });

  it("reads ordinals in both scripts", () => {
    expect(tokenize("saatva")[0].ord).toBe(7);
    expect(tokenize("सातवां")[0].ord).toBe(7);
    expect(tokenize("पाँचवाँ")[0].ord).toBe(5);
    expect(tokenize("doosra")[0].ord).toBe(2);
    expect(tokenize("देवी")[0].ord).toBeUndefined();
  });
});

describe("reading a visit", () => {
  it("reads the Hinglish sentence from the brief", () => {
    const ex = read("Sunita Devi, saatva mahina, BP 150 by 95, pairon mein sujan, iron ki goli nahi le rahi.");
    expect(ex.name).toBe("सुनीता देवी");
    expect(ex.patientId).toBe("p1");
    expect(ex.month).toBe(7);
    expect(ex.bp).toEqual({ sys: 150, dia: 95 });
    expect(ex.symptoms).toEqual(["swelling"]);
    expect(ex.ifa).toBe(false);
    expect(ex.nextVisit).toBeUndefined();
  });

  it("reads the same sentence as a speech engine writes it in Devanagari", () => {
    const ex = read("सुनीता देवी सातवां महीना बीपी 150/95 पैरों में सूजन आयरन की गोली नहीं ले रही");
    expect(ex.patientId).toBe("p1");
    expect(ex.month).toBe(7);
    expect(ex.bp).toEqual({ sys: 150, dia: 95 });
    expect(ex.symptoms).toEqual(["swelling"]);
    expect(ex.ifa).toBe(false);
  });

  it("reads numbers spoken as words", () => {
    const ex = read("रेखा कुमारी पांचवां महीना बी पी एक सौ दस बटा सत्तर वजन बावन किलो आयरन की गोली ले रही है");
    expect(ex.patientId).toBe("p2");
    expect(ex.month).toBe(5);
    expect(ex.bp).toEqual({ sys: 110, dia: 70 });
    expect(ex.weight).toBe(52);
    expect(ex.ifa).toBe(true);
  });

  it("reads mixed English", () => {
    const ex = read("Pooja Yadav 8 month pregnant BP one forty by ninety, headache hai, weight 58 kg, agle mangalvar ko dobara jaanch");
    expect(ex.patientId).toBe("p3");
    expect(ex.month).toBe(8);
    expect(ex.bp).toEqual({ sys: 140, dia: 90 });
    expect(ex.symptoms).toEqual(["headache"]);
    expect(ex.weight).toBe(58);
    expect(ex.nextVisit).toBe("2026-12-01");
  });

  it("reads a real ElevenLabs Scribe transcript, with its mixed scripts", () => {
    const ex = read("रेखा कुमारी, 5वां महीना, BP 110/70, वजन 52 किलो, सिर में दर्द है, iron की गोली ले रही है। अगले मंगलवार को दोबारा जांच।");
    expect(ex.patientId).toBe("p2");
    expect(ex.month).toBe(5);
    expect(ex.bp).toEqual({ sys: 110, dia: 70 });
    expect(ex.weight).toBe(52);
    expect(ex.symptoms).toEqual(["headache"]);
    expect(ex.ifa).toBe(true);
    expect(ex.nextVisit).toBe("2026-12-01");
  });

  it("hears 'Susan' as the swelling it almost certainly was", () => {
    expect(read("सुनीता देवी, 7वां महीना, BP 150/95 Susan").symptoms).toEqual(["swelling"]);
  });

  it("takes an unknown name from the start of the sentence, with low confidence", () => {
    const ex = read("Kavita Kumari chhatha mahina BP 120 by 80");
    expect(ex.name).toBe("Kavita Kumari");
    expect(ex.patientId).toBeUndefined();
    expect(ex.confidence.name).toBeLessThan(0.7);
    expect(ex.month).toBe(6);
  });

  it("does not invent a visit from small talk", () => {
    const ex = read("aaj bahut garmi hai didi");
    expect(ex.name).toBeUndefined();
    expect(ex.bp).toBeUndefined();
  });

  it("keeps a denied symptom out, and reports the denial", () => {
    const ex = read("sujan nahi hai, sir mein dard hai");
    expect(ex.symptoms).toEqual(["headache"]);
    expect(ex.notSymptoms).toEqual(["swelling"]);
  });

  it("reads 'no problems' as an explicit empty symptom list", () => {
    expect(read("koi takleef nahi hai").symptoms).toEqual([]);
    expect(read("कोई दिक्कत नहीं है").symptoms).toEqual([]);
    expect(read("BP 120 by 80").symptoms).toBeUndefined();
  });

  it("reads a direct answer about iron tablets", () => {
    expect(read("le rahi hai", "ifa").ifa).toBe(true);
    expect(read("nahi le rahi", "ifa").ifa).toBe(false);
    expect(read("le rahi hai").ifa).toBeUndefined();
  });

  it("does not read anaemia as bleeding", () => {
    expect(read("khoon ki kami hai").symptoms).toBeUndefined();
  });

  it("does not use 'two months later' as the month of pregnancy", () => {
    const ex = read("do mahine baad aana hai");
    expect(ex.month).toBeUndefined();
    expect(ex.nextVisit).toBe("2027-01-27");
  });

  it("reads a correction with only the changed field", () => {
    const ex = read("nahi, BP 140 by 90");
    expect(ex.bp).toEqual({ sys: 140, dia: 90 });
    expect(ex.name).toBeUndefined();
    expect(ex.month).toBeUndefined();
  });

  describe("a correction in the same breath", () => {
    it("takes the value after 'nahi nahi' and marks it uncertain", () => {
      const ex = read("Sunita Devi, BP 150 by 95, nahi nahi, 140 by 90");
      expect(ex.bp).toEqual({ sys: 140, dia: 90 });
      expect(ex.confidence.bp).toBeLessThan(0.7);
      expect(ex.name).toBe("सुनीता देवी");
    });

    it("takes the value after 'sorry', with numbers spoken as words", () => {
      const ex = read("Sunita Devi seventh month BP one fifty by ninety five, sorry, one forty by ninety");
      expect(ex.bp).toEqual({ sys: 140, dia: 90 });
      expect(ex.confidence.bp).toBeLessThan(0.7);
      expect(ex.month).toBe(7);
      expect(ex.confidence.month).toBe(0.9);
    });

    it("reads a bare value after the correction as the field said just before it", () => {
      expect(read("saatva mahina, matlab aathva").month).toBe(8);
      expect(read("BP 150 95, nahi nahi, 140 90").bp).toEqual({ sys: 140, dia: 90 });
      expect(read("vajan 58 kilo, sorry 56").weight).toBe(56);
      expect(read("agle hafte, nahi nahi, parson").nextVisit).toBe("2026-11-29");
    });

    it("hears a doubled 'no' in any language", () => {
      expect(read("பிபி 150 பை 95, இல்ல இல்ல, 140 பை 90").bp).toEqual({ sys: 140, dia: 90 });
    });

    it("leaves a value alone when a filler 'matlab' does not change it", () => {
      const ex = read("Sunita Devi, matlab, BP 150 by 95");
      expect(ex.bp).toEqual({ sys: 150, dia: 95 });
      expect(ex.confidence.bp).toBe(0.9);
    });

    it("does not treat a single 'nahi' as a correction", () => {
      const ex = read("BP 150 by 95, sujan nahi, iron nahi le rahi");
      expect(ex.bp).toEqual({ sys: 150, dia: 95 });
      expect(ex.confidence.bp).toBe(0.9);
    });
  });

  it("reads bare answers when a field was asked for", () => {
    expect(read("120 80", "bp").bp).toEqual({ sys: 120, dia: 80 });
    expect(read("saatva", "month").month).toBe(7);
    expect(read("सात", "month").month).toBe(7);
    expect(read("mangalvar", "nextVisit").nextVisit).toBe("2026-12-01");
    expect(read("kal", "nextVisit").nextVisit).toBe("2026-11-28");
    expect(read("pandrah din baad", "nextVisit").nextVisit).toBe("2026-12-12");
    expect(read("Kavita", "name").name).toBe("Kavita");
  });

  it("passes an impossible value through for the validator to reject", () => {
    expect(read("BP 15 by 95").bp).toEqual({ sys: 15, dia: 95 });
  });
});

describe("dates", () => {
  const date = (text: string, permissive = false) => parseDate(tokenize(text), TODAY, { permissive })?.iso;

  it.each([
    ["agle mangalvar", "2026-12-01"],
    ["अगले मंगलवार", "2026-12-01"],
    ["agle shukravar", "2026-12-04"],
    ["agle hafte", "2026-12-04"],
    ["agle mahine", "2026-12-27"],
    ["15 din baad", "2026-12-12"],
    ["do hafte baad", "2026-12-11"],
    ["5 december", "2026-12-05"],
    ["6th December", "2026-12-06"],
    ["6th November", "2026-11-06"],
    ["10 January", "2027-01-10"],
    ["5 दिसंबर", "2026-12-05"],
    ["10 tareekh", "2026-12-10"],
    ["30 tareekh", "2026-11-30"],
    ["somvar ko", "2026-11-30"],
  ])("%s", (text, expected) => {
    expect(date(text)).toBe(expected);
  });

  it("ignores a bare 'kal' in free speech", () => {
    expect(date("kal se bukhar hai")).toBeUndefined();
    expect(date("do din se bukhar hai")).toBeUndefined();
  });
});

describe("intent", () => {
  it.each([
    ["haan", "yes"],
    ["हां सही है", "yes"],
    ["theek hai", "yes"],
    ["nahi", "no"],
    ["नहीं, बीपी 140 बटा 90", "no"],
    ["galat hai", "no"],
    ["pata nahi", "skip"],
    ["बाद में", "skip"],
    ["radd karo", "cancel"],
    ["kal kiske ghar jaana hai", "question"],
    ["कल किसके घर जाना है?", "question"],
    ["hmm", "unclear"],
  ])("%s → %s", (text, expected) => {
    expect(detectIntent(text)).toBe(expected);
  });
});
