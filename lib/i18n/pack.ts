import type { FieldKey, SymptomCode } from "../types";

// Everything Bol Didi shows or says, for one language. Each language is one
// file in ./packs, and TypeScript refuses to build if a string is missing.
//
// Two kinds of text live here:
//  - speech: what the app says aloud in the language she speaks. Calm, short
//    sentences (under fifteen words), never "error" or "invalid".
//  - ui: what the screen shows in the language she reads.

/** What the app says when a value it heard cannot be right. */
export interface Rejections {
  pastDate: string;
  farDate: string;
  bp(sys: number, dia: number): string;
  month: string;
  weight(kg: number): string;
}

export interface SpokenLines {
  /** "I could not hear clearly. Hold the phone closer and say it again." */
  unclear: string;
  /** After two failed attempts: "No problem. I will ask one thing at a time." */
  guided: string;
  /** After a bare "no": "What should I change?" */
  whatChange: string;
  /** "Any symptoms?" answered "yes": "What is the problem?" */
  whichSymptom: string;
  /** "Is that right? Say yes or no." */
  yesNo: string;
  /** She said "don't know": "All right, we will fill that in later." */
  later: string;
  /** The visit can't be filed without a name: "I need her name to save this visit." */
  needName: string;
  /** A new woman's visit replaced one that was never confirmed. */
  notSaved: string;
  cancelAsk: string;
  cancelled: string;
  keptGoing: string;
}

export interface Alerts {
  bpSevere(sys: number, dia: number): string;
  /** `signs` is already joined, e.g. "swelling and headache". */
  bpHighSigns(signs: string): string;
  bpHigh(sys: number, dia: number): string;
  bleeding: string;
  /** Fits, leaking water or the baby not moving. `signs` is already joined. */
  dangerSign(signs: string): string;
  fever: string;
  ifaMissed: string;
}

/** Example utterances in this language, for the "try without a mic" panel and the tests. */
export interface Samples {
  /**
   * Sunita Devi's visit: 7th month, BP 150 over 95, swelling in the feet, not
   * taking iron tablets. Weight and next visit are left out on purpose.
   */
  visit: string;
  /**
   * Rekha Kumari's visit with every field: 5th month, BP 110 over 70, weight
   * 52 kg, no problems, taking iron tablets, next check-up next Tuesday.
   */
  complete: string;
  /** "Whose home do I have to visit tomorrow?" */
  question: string;
  /** Asking for today's work: "aaj ka kaam batao". */
  briefing: string;
  /** Closing Pooja Yadav's referral: "Pooja Yadav went to the PHC." */
  closeReferral: string;
  /** A first name two women share, with a BP: "Sunita, BP 120 over 80." */
  which: string;
  /** The answer to "Which Sunita?": "Tola 1." */
  whichAnswer: string;
  /** "Yes, that is right." */
  yes: string;
  /** A bare "No." */
  no: string;
  /** "No, BP 140 over 90." */
  fixBp: string;
  /** "Discard this visit." */
  cancel: string;
  /** "I don't know." */
  dontKnow: string;
  /** A bare answer to each gap question. */
  answer: {
    name: string; // "Sunita Devi"
    month: string; // "seventh month"
    bp: string; // "120 over 80"
    weight: string; // "58 kilo"
    symptoms: string; // "no problems"
    ifa: string; // "yes, she is taking them"
    nextVisit: string; // "next Tuesday"
  };
}

export interface Ui {
  brand: string;
  tagline: string;
  changeLanguage: string;

  // Language sheet
  languageApp: string;
  languageAppNote: string;
  languageVoice: string;
  languageVoiceNote: string;
  close: string;

  // Voice mode
  modeBrowser: string;
  modeHosted: string;
  modeLocal: string;

  // The visit card
  visitTitle: string;
  filled(n: number, total: number): string;
  unsure: string;
  later: string;
  askingNow: string;
  recorded: string;
  tapToHear: string;
  emptyField: string;

  // The conversation
  youSaid: string;
  appSaid: string;
  hint: string;

  // The mic dock
  speakIn: string;
  listening: string;
  thinking: string;
  speaking: string;
  sayVisit: string;
  sayYesNo: string;
  sayAnswer: string;
  replay: string;
  holdToSpeak: string;
  stopListening: string;
  typeLabel: string;
  typePlaceholder: string;
  send: string;

  // Try without a mic
  tryTitle: string;
  tryNote: string;
  tryVisit: string;
  tryComplete: string;
  tryQuestion: string;
  tryBriefing: string;
  tryClose: string;
  tryWhich: string;
  tryWhichAnswer: string;
  /** Header switch: replies shown on screen, not spoken. */
  quiet: string;
  quietHint: string;
  /** The referral was followed up: on the due list and the register. */
  referDone: string;
  /** The woman's BP at her last visit, under today's on the card: "was 142/92". */
  wasBp(bp: string): string;
  /** Above the large answer buttons shown after two unclear replies. */
  tapInstead: string;
  tryYes: string;
  tryFixBp: string;
  tryCancel: string;
  tryDiscard: string;
  tryKeep: string;
  tryAnswer: string;
  tryDontKnow: string;

  // Problems with the mic or the speech service
  problemBlocked: string;
  problemNoMic: string;
  problemNetwork: string;
  problemUnsupported: string;
  problemProvider: string;
  problemLanguage(language: string): string;

  // Registers
  refer: string;
  registersTitle: string;
  tabAnc: string;
  tabDue: string;
  tabMonth: string;
  colDate: string;
  pending: string;
  yes: string;
  no: string;
  noDate: string;
  overdue(days: number): string;
  dueToday: string;
  dueTomorrow: string;
  reportVisits: string;
  reportWomen: string;
  reportHighBp: string;
  reportReferred: string;
  reportSymptoms: string;
  reportNoIron: string;
  reportIncomplete: string;
  reportClosed: string;
  /** The setting that makes every letter on the screen bigger. */
  textSize: string;
  /** Two letters of the script, drawn at each size on the buttons. */
  textSizeSample: string;
  /** Light or dark screen, or follow the phone's own setting. */
  theme: string;
  themeLight: string;
  themeDark: string;
  themeAuto: string;
  /** Shown while the phone has no network. */
  offline: string;
  /** "Didi learns your words": the weekly count, the note when one is learned, the list. */
  learnedWeek(n: number): string;
  learnedJust(from: string, to: string): string;
  learnedTitle: string;
  learnedNone: string;
  forget: string;
  /** The register page for the ANM: print, or share on WhatsApp. */
  exportOpen: string;
  exportTitle: string;
  shareAnm: string;
  printSheet: string;
  unsent(n: number): string;
  allSent: string;
  colVillage: string;
  colHusband: string;
  colReferred: string;
  sheetAsha: string;
  sheetPlace: string;
  sheetSign: string;
  /** The woman's check-in between visits (pilot: an automatic call; demo: a web page). */
  checkinTag(symptoms: string): string;
  checkinLink: string;
  checkinDemo: string;
  checkinHello(name: string): string;
  /** One yes/no question per danger sign, from the MCP card's list. */
  checkinQ: Record<"bleeding" | "headache" | "blurred_vision" | "swelling" | "fever" | "abdominal_pain", string>;
  checkinKeys: string;
  checkinYes: string;
  checkinNo: string;
  checkinStart: string;
  checkinThanksFlag: string;
  checkinThanksOk: string;
  checkinEmergency: string;
  checkinUnknown: string;
  /** The weekly "How are you, Didi?". Answers are never stored. */
  wbAsk: string;
  wbGood: string;
  wbTired: string;
  wbHard: string;
  wbGoodReply: string;
  wbTiredReply: string;
  wbHardReply: string;
  wbHelpline: string;
  wbHelplineNote: string;
  wbNever: string;
  wbPrivate: string;
  wbSetting: string;
  /** First run, the PIN lock, "My details", backups, and the keyboard hints on a PC. */
  onbWelcome: string;
  onbLangTitle: string;
  onbNameTitle: string;
  onbName: string;
  onbPlace: string;
  next: string;
  back: string;
  onbPinTitle: string;
  onbPinWhy: string;
  pinAgain: string;
  pinNew: string;
  pinMismatch: string;
  skipForNow: string;
  hello(name: string): string;
  enterPin: string;
  pinWrong: string;
  pinWait(s: number): string;
  forgotPin: string;
  resetWarn: string;
  resetConfirm: string;
  me: string;
  pinLock: string;
  pinOn: string;
  pinOff: string;
  setPin: string;
  changePin: string;
  removePin: string;
  lockNow: string;
  autoLockNote: string;
  backupTitle: string;
  backupSave: string;
  backupRestore: string;
  backupNote: string;
  backupNotePlain: string;
  backupDone: string;
  restoreDone: string;
  restoreFailed: string;
  restorePin: string;
  install: string;
  /** iPhones have no install button: how to add it from the Share menu. */
  installIos: string;
  /** Logging out of this phone: the button, what it removes, and the button that does it. */
  logOut: string;
  logOutWarn: string;
  logOutConfirm: string;
  kbdTalk: string;
  kbdType: string;
  searchName: string;
  saved: string;
  decidedOpen: string;
  decidedHeard: string;
  decidedRead: string;
  decidedChecks: string;
  decidedDanger: string;
  engTyped: string;
  engCloud: string;
  engChrome: string;
  engPhone: string;
  readRules: string;
  readBoth: string;
  readFailed: string;
  srcAgree: string;
  srcAi: string;
  srcRules: string;
  srcDisagree: string;
  rejectedValue: string;
  lvlUrgent: string;
  lvlRefer: string;
  lvlAdvise: string;
  noFields: string;
  offlineTitle: string;
  offlineNote: string;
  offlineGet: string;
  offlineGetting(percent: number): string;
  offlineReady: string;
  offlineRemove: string;
  offlineFailed: string;
  /** Shown when a visit cut off by a call or a closed tab is brought back. */
  resumed: string;

  // How this is running
  runningTitle: string;
  stepListen: string;
  stepUnderstand: string;
  stepSpeak: string;
  engineBrowserStt: string;
  engineNoStt: string;
  engineRules: string;
  engineBrowserVoice: string;
  engineTextOnly: string;
  keyNotSet(provider: string): string;
  noteHostedStt: string;
  noteClaude: string;
  noteHostedVoice: string;
  noteUseChrome: string;
  noteNoVoice(language: string): string;
  fineprint: string;
  reset: string;
}

export interface Pack {
  /** Field names, as the card and the register columns show them. */
  field: Record<FieldKey, string>;
  /** Symptom names, written so they can sit inside a sentence. */
  symptom: Record<SymptomCode, string>;

  /** Card value for the month of pregnancy: "7th". */
  ordinal(n: number): string;
  /** The month as said aloud: "7th month". */
  monthOf(n: number): string;
  /** "58 kg" */
  kg(n: number): string;
  ifaTaking: string;
  ifaNotTaking: string;
  /** Card value for "no symptoms". */
  noSymptoms: string;
  /** "swelling and headache" */
  and(items: string[]): string;

  // Read-back parts, said aloud.
  sayBp(sys: number, dia: number): string;
  sayWeight(kg: number): string;
  sayIfa(taking: boolean): string;
  /** `date` is already formatted, e.g. "Tuesday, 1 December". */
  sayNextVisit(date: string): string;
  sayNoSymptoms: string;
  /** Read back the parts, then ask for a yes or no. */
  readback(parts: string[]): string;
  /** Acknowledge an answer in passing, before the next question. */
  echo(parts: string[]): string;

  /** The gap questions. */
  ask: Record<FieldKey, string>;
  /** "I did not catch that." Said before a question that is asked again. */
  notCaught: string;
  reject: Rejections;
  say: SpokenLines;
  saved(name?: string): string;
  /** Said once before the first serious alert: "Please note." */
  attention: string;
  alert: Alerts;

  /** Answers to "whose home is due tomorrow?" */
  dayWord: { today: string; tomorrow: string; dayAfter: string };
  dueNone(day: string): string;
  dueSome(day: string, names: string[]): string;
  visitsToday(n: number): string;
  /** "Who are you?", "help", "hello": what she can say. */
  help: string;
  noReferrals: string;
  lastVisit(name: string, date: string): string;
  noVisitYet(name: string): string;
  /**
   * The morning briefing ("aaj ka kaam batao") is dueSome/dueNone for today,
   * then these two, each said only when the list is not empty. Names are
   * already in this language's script.
   */
  /** Women whose visit date has passed. */
  overdue(names: string[]): string;
  /** Women referred at their last visit: check she actually went. */
  checkReferred(names: string[]): string;
  /** A woman's phone check-in reported a danger sign: see her first today, or call her now. Symptoms already joined. */
  checkinSee(name: string, symptoms: string): string;
  checkinCall(name: string, symptoms: string): string;
  /** Said at save time when her BP moved since the last visit. Date already in this language. */
  bpUp(sys: number, dia: number, date: string): string;
  bpDown(sys: number, dia: number, date: string): string;
  /** "Which Sunita: Ramesh's wife in Tola 2, or Suresh's wife in Tola 1?" */
  whichOne(name: string, options: string[]): string;
  wifeOf(husband: string, place: string): string;
  inPlace(place: string): string;
  /** "Pooja PHC gayi thi" was understood: her referral is closed. */
  referralDone(name: string): string;
  noReferral(name: string): string;
  whoseReferral: string;
  /** Said once when quiet mode is switched on by voice. */
  quietOn: string;

  /** Optional fixed date formats. Without them, dates come from Intl for the language's locale. */
  date?: {
    long(iso: string): string;
    short(iso: string): string;
    monthYear(iso: string): string;
  };

  ui: Ui;
  samples: Samples;
}
