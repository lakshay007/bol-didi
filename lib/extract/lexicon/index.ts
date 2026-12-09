import { normalize } from "../normalize";
import bn from "./bn";
import gu from "./gu";
import kn from "./kn";
import ml from "./ml";
import mr from "./mr";
import pa from "./pa";
import ta from "./ta";
import te from "./te";

// The rule parser was written for Hindi and Hinglish. Other languages reach it
// through this lexicon: before parsing, every word that means one of the
// concepts below is replaced by the parser's own word for it. "மாதம்",
// "মাস" and "నెల" all become "mahina", so one set of tested rules reads every
// language.
//
// The concepts and the word each one becomes. Every value is a word the
// parser's glossaries already contain.
export const CANON = {
  // replies
  yes: "haan",
  no: "nahi", // also the negation after a symptom: "sujan nahi"
  know: "pata", // "pata nahi" = "I don't know", so "know" + "no" means skip
  skip: "skip", // a single word that means "I don't know" or "leave it"
  cancel: "radd",
  // questions about her records
  whose: "kiske",
  who: "kaun",
  howMany: "kitne",
  when: "kab",
  work: "kaam",
  went: "gayi", // she went (to the PHC): closes a referral
  quiet: "chup", // switch replies to the screen
  // register fields
  bp: "bp",
  by: "by", // the separator in "150 by 95"
  month: "mahina", // a month of pregnancy, and "months" in "two months later"
  weight: "vajan",
  kilo: "kilo",
  iron: "iron", // the iron (IFA) tablet
  taking: "le", // she takes / is taking / eats the tablet
  trouble: "takleef", // problem, complaint, symptom: "no problems" = trouble + no
  name: "naam",
  feet: "pair",
  pregnant: "garbhvati",
  // symptoms
  swelling: "sujan",
  headache: "sirdard",
  head: "sir", // with "pain" close by, a headache
  pain: "dard",
  stomach: "pet", // with "pain" close by, abdominal pain
  blurred: "dhundhla",
  bleeding: "khoon",
  shortage: "kami", // "khoon ki kami" is anaemia, not bleeding
  fever: "bukhar",
  dizzy: "chakkar",
  vomiting: "ulti",
  // dates
  today: "aaj",
  tomorrow: "kal",
  dayAfter: "parson",
  next: "agle",
  after: "baad",
  day: "din",
  week: "hafte",
  date: "tareekh",
  checkup: "jaanch",
  again: "dobara",
  on: "ko", // the ending that turns a weekday into an appointment
  sunday: "ravivar",
  monday: "somvar",
  tuesday: "mangalvar",
  wednesday: "budhvar",
  thursday: "guruvar",
  friday: "shukravar",
  saturday: "shanivar",
  january: "january",
  february: "february",
  march: "march",
  april: "april",
  may: "may",
  june: "june",
  july: "july",
  august: "august",
  september: "september",
  october: "october",
  november: "november",
  december: "december",
  // numbers
  one: "ek",
  two: "do",
  three: "teen",
  four: "char",
  five: "paanch",
  six: "chhe",
  seven: "saat",
  eight: "aath",
  nine: "nau",
  ten: "das",
  eleven: "gyarah",
  twelve: "barah",
  hundred: "sau",
  // ordinals, for the month of pregnancy
  first: "pehla",
  second: "doosra",
  third: "teesra",
  fourth: "chautha",
  fifth: "paanchva",
  sixth: "chhatha",
  seventh: "saatva",
  eighth: "aathva",
  ninth: "nauva",
  /** The ending left after a digit, as in "7வது" or "7ನೇ": it marks an ordinal. */
  ordTail: "va",
} as const;

export type Concept = keyof typeof CANON;

/**
 * One language's words for each concept, as speech recognition writes them.
 * A word ending in "*" is a stem: it matches any word that starts with it,
 * for languages that add case endings ("மாதம்", "மாதத்தில்"). Stems apply
 * only to scripts other than Devanagari and Latin, and the longest stem wins.
 */
export type Lexicon = Partial<Record<Concept, string[]>>;

const LEXICONS: Lexicon[] = [bn, mr, te, ta, gu, kn, ml, pa];

const EXACT = new Map<string, string>();
const STEMS: [string, string][] = [];

for (const lexicon of LEXICONS) {
  for (const [concept, words] of Object.entries(lexicon) as [Concept, string[]][]) {
    for (const word of words) {
      const stem = word.endsWith("*");
      const form = normalize(stem ? word.slice(0, -1) : word);
      if (!form || form.includes(" ")) continue;
      if (stem) STEMS.push([form, CANON[concept]]);
      else EXACT.set(form, CANON[concept]);
    }
  }
}
STEMS.sort((a, b) => b[0].length - a[0].length);

/** Bengali through Malayalam: the scripts where stems are allowed. */
const STEM_SCRIPTS = /^[ঀ-ൿ]/;

function stemmed(token: string): string | null {
  for (const [stem, word] of STEMS) if (token.startsWith(stem)) return word;
  return null;
}

/**
 * Dravidian languages fuse "not" onto the word before it: "ಊತವಿಲ್ಲ" is
 * "swelling, not", "പനിയില്ല" is "fever, not". These endings are split off
 * so the parser sees the word and the denial, in the order Hindi uses.
 */
const FUSED_NOT: RegExp[] = [
  /^(.{2,})\u0BBF\u0BB2\u0BCD\u0BB2\u0BC8$/, // Tamil -ில்லை
  /^(.{2,})\u0C32\u0C47\u0C26\u0C41$/, // Telugu -లేదు
  /^(.{2,})\u0CBF\u0CB2\u0CCD\u0CB2$/, // Kannada -ಿಲ್ಲ
  /^(.{2,})\u0D3F\u0D32\u0D4D\u0D32$/, // Malayalam -ില്ല
];

/**
 * The parser's word for a normalised token, or the token itself. A fused
 * denial comes back as two words: "sujan nahi".
 */
export function canonical(token: string): string {
  const hit = EXACT.get(token);
  if (hit) return hit;
  if (!STEM_SCRIPTS.test(token)) return token;
  for (const re of FUSED_NOT) {
    const m = re.exec(token);
    if (!m) continue;
    // Only when the part before the ending is a word the parser knows: as it
    // stands, without the glide that joins it on (ಊತ-ವ-ಿಲ್ಲ, പനി-യ-ില്ല),
    // or closed with a virama (வீக்கம-ில்லை).
    const base = m[1].codePointAt(0)! & ~0x7f;
    const glide = new Set([base + 0x2f, base + 0x35]);
    const last = m[1].codePointAt(m[1].length - 1)!;
    const forms = [m[1], m[1] + String.fromCodePoint(base + 0x4d)];
    if (glide.has(last)) forms.push(m[1].slice(0, -1));
    for (const form of forms) {
      const word = EXACT.get(form) ?? stemmed(form);
      if (word && word !== CANON.no) return `${word} ${CANON.no}`;
    }
  }
  return stemmed(token) ?? token;
}
