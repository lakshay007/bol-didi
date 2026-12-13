import { key, normalize, wordSet } from "../extract/normalize";
import { LANG_INFO, LANGS, PACKS, type Lang } from "../i18n";
import { workerWords } from "../i18n/worker";
import type { Line } from "../types";

/*
  Moving around the app by voice: "go back", "रजिस्टर खोलो", "due list",
  "हिंदी में बात करो". A sentence is a command only when nothing is left once
  polite and filler words are taken out, so a visit that happens to contain
  "wapas" or "register" is never mistaken for one. No digits, at most eight words.
*/

export type RegisterTab = "anc" | "due" | "month";

export type Nav =
  /** Back to the home screen, or one step back from where she is. */
  | { to: "back" }
  | { to: "registers"; tab?: RegisterTab }
  /** The register page for the ANM: share or print. */
  | { to: "page" }
  /** The language and settings sheet, or straight to a language she named. */
  | { to: "language"; lang?: Lang }
  | { to: "me" }
  | { to: "type" }
  /** Quiet mode off: replies are spoken again. */
  | { to: "sound" };

/** Words that carry no command of their own: "please", "करो", "खोलो", "जाओ", "the". */
const FILLER = wordSet(
  // English
  "please", "the", "to", "go", "open", "show", "me", "now", "a", "take", "this", "can", "you", "let", "us", "lets",
  "change", "see", "want", "i", "turn", "on", "of", "didi", "bol", "app", "ok", "okay",
  // Hindi and Hinglish
  "करो", "कर", "करें", "करिए", "कीजिए", "करना", "दो", "दीजिए", "जाओ", "जाइए", "जाना", "चलो", "चलिए", "चले", "खोलो", "खोलिए", "खोलें", "खोल",
  "दिखाओ", "दिखाइए", "दिखाएं", "देखना", "देखो", "पर", "पे", "को", "में", "मे", "का", "की", "के", "जरा", "ज़रा", "दीदी", "बोल", "अब", "प्लीज", "प्लीज़",
  "वाला", "वाली", "वाले", "बदलो", "बदलें", "बदल", "है", "हैं", "मुझे", "ऐप",
  "karo", "kar", "karen", "kariye", "kijiye", "do", "dijiye", "jao", "jaiye", "chalo", "chaliye", "kholo", "kholiye", "khol", "dikhao",
  "dikhaiye", "dekho", "par", "pe", "ko", "mein", "ka", "ki", "ke", "zara", "jara", "ab", "badlo", "badal", "hai", "mujhe",
  // Marathi
  "करा", "जा", "उघडा", "उघड", "दाखवा", "दाखव", "वर", "ला", "मध्ये", "चे", "ची", "चा", "बदला",
  // Bengali
  "করো", "করুন", "যাও", "যান", "খোলো", "খুলুন", "দেখাও", "দেখান", "দিদি", "এ", "তে",
  // Telugu
  "చేయి", "చేయండి", "వెళ్ళు", "వెళ్ళండి", "వెళ్లు", "తెరువు", "తెరవండి", "చూపించు", "చూపించండి",
  // Tamil
  "செய்", "செய்யுங்கள்", "போ", "போங்கள்", "திற", "திறங்கள்", "காட்டு", "காட்டுங்கள்",
  // Gujarati
  "કરો", "કર", "જાઓ", "જા", "ખોલો", "બતાવો", "પર", "માં",
  // Kannada
  "ಮಾಡು", "ಮಾಡಿ", "ಹೋಗು", "ಹೋಗಿ", "ತೆರೆ", "ತೆರೆಯಿರಿ", "ತೋರಿಸು", "ತೋರಿಸಿ",
  // Malayalam
  "ചെയ്യൂ", "ചെയ്യുക", "പോകൂ", "പോവുക", "തുറക്കൂ", "തുറക്കുക", "കാണിക്കൂ", "കാണിക്കുക",
  // Punjabi
  "ਕਰੋ", "ਕਰ", "ਜਾਓ", "ਜਾ", "ਖੋਲ੍ਹੋ", "ਖੋਲੋ", "ਦਿਖਾਓ", "ਵਿਖਾਓ", "ਤੇ", "ਨੂੰ",
);

const BACK = { to: "back" } as const;

/** Commands in her words. Screen labels from every language pack are added below. */
const PHRASES: [Nav, string[]][] = [
  [
    BACK,
    [
      "back", "go back", "home", "go home", "back home", "home screen", "home page", "main screen", "main page", "start screen",
      "close", "close it", "exit", "menu", "main menu", "previous screen",
      "वापस", "वापस जाओ", "पीछे", "पीछे जाओ", "होम", "होम स्क्रीन", "होम पेज", "बैक", "गो बैक", "क्लोज", "क्लोज़", "बंद", "मुख्य स्क्रीन",
      "पहली स्क्रीन", "शुरू की स्क्रीन",
      "wapas", "vapas", "waapas", "wapis", "peeche", "piche", "pichhe", "band", "home pe",
      "मागे", "परत", "मागे जा", "परत जा", "मुख्य पान",
      "পিছনে", "পেছনে", "ফিরে", "ফিরে যাও", "হোম", "বন্ধ",
      "వెనక్కి", "వెనుకకు", "వెనక్కు", "హోమ్", "మూసివేయి", "మూసేయి",
      "பின்னால்", "பின்செல்", "திரும்பு", "திரும்பிப்", "ஹோம்", "மூடு",
      "પાછા", "પાછળ", "હોમ", "બંધ",
      "ಹಿಂದೆ", "ಹಿಂದಕ್ಕೆ", "ಹೋಮ್", "ಮುಚ್ಚು", "ಮುಚ್ಚಿ",
      "പിന്നോട്ട്", "തിരികെ", "തിരിച്ച്", "ഹോം", "അടയ്ക്കൂ", "അടയ്ക്കുക",
      "ਪਿੱਛੇ", "ਵਾਪਸ", "ਹੋਮ", "ਬੰਦ",
    ],
  ],
  [
    { to: "registers" },
    [
      "register", "registers", "records", "my register", "रजिस्टर", "रजिस्टर्स", "मेरा रजिस्टर", "nondvahi", "नोंदवही",
      "রেজিস্টার", "రిజిస్టర్", "ரிஜிஸ்டர்", "பதிவேடு", "રજિસ્ટર", "ರಿಜಿಸ್ಟರ್", "രജിസ്റ്റർ", "ਰਜਿਸਟਰ",
    ],
  ],
  [{ to: "registers", tab: "anc" }, ["anc", "anc register", "एएनसी", "ए एन सी", "एएनसी रजिस्टर", "ए एन सी रजिस्टर", "pregnancy register"]],
  [
    { to: "registers", tab: "due" },
    ["due list", "due", "upcoming visits", "ड्यू लिस्ट", "ड्यू", "आने विजिट", "aane wali visit", "aane visit"],
  ],
  [
    { to: "registers", tab: "month" },
    [
      "monthly report", "month report", "report of the month", "मासिक रिपोर्ट", "महीने रिपोर्ट", "मंथली रिपोर्ट", "masik report",
      "mahine report", "monthly", "मासिक अहवाल",
    ],
  ],
  [
    { to: "page" },
    [
      "register page", "anm page", "page for anm", "print", "export", "send register", "रजिस्टर पन्ना", "रजिस्टर पेज", "पन्ना",
      "प्रिंट", "रजिस्टर भेजो", "register panna", "register bhejo",
    ],
  ],
  [
    { to: "language" },
    [
      "language", "languages", "settings", "setting", "भाषा", "सेटिंग", "सेटिंग्स", "bhasha", "भाषा सेटिंग",
      "ভাষা", "সেটিংস", "భాష", "సెట్టింగ్స్", "மொழி", "அமைப்புகள்", "ભાષા", "સેટિંગ્સ", "ಭಾಷೆ", "ಸೆಟ್ಟಿಂಗ್ಸ್", "ഭാഷ", "ക്രമീകരണങ്ങൾ",
      "ਭਾਸ਼ਾ", "ਸੈਟਿੰਗਾਂ",
    ],
  ],
  [
    { to: "me" },
    [
      "my details", "details", "profile", "my profile", "account", "मेरी जानकारी", "प्रोफाइल", "प्रोफ़ाइल", "meri jankari", "माझी माहिती",
      // Putting the app on the home screen is in her details.
      "install", "install app", "add to home screen", "इंस्टॉल", "ऐप इंस्टॉल", "होम स्क्रीन पर लगाओ", "install karo",
      // So is logging out; it asks there before anything is removed.
      "log out", "logout", "sign out", "लॉग आउट", "लॉगआउट", "साइन आउट",
    ],
  ],
  [{ to: "type" }, ["type", "keyboard", "i will type", "write", "टाइप", "कीबोर्ड", "लिखना", "लिखूंगी", "लिखो", "likhna", "likhungi", "टाइप करूंगी"]],
  [
    { to: "sound" },
    [
      "sound on", "voice on", "speaker on", "unmute", "speak aloud", "read aloud", "quiet off", "quiet mode off", "turn off quiet mode",
      "आवाज़ चालू", "आवाज चालू", "आवाज़ ऑन", "आवाज ऑन", "चुप मोड बंद", "बोलकर बताओ", "awaz chalu", "awaaz chalu",
      "chup mode band", "bolkar batao", "आवाज सुरू",
    ],
  ],
];

/** Every language's name, in its own script, in English, and as Hindi and the others say it. */
const LANG_NAMES: Record<Lang, string[]> = {
  en: ["english", "angrezi", "angreji", "इंग्लिश", "अंग्रेजी", "अंग्रेज़ी", "इंग्रजी", "ইংরেজি", "ఇంగ్లీష్", "ஆங்கிலம்", "இங்கிலீஷ்", "અંગ્રેજી", "ಇಂಗ್ಲಿಷ್", "ഇംഗ്ലീഷ്", "ਅੰਗਰੇਜ਼ੀ", "ਅੰਗਰੇਜੀ"],
  hi: ["hindi", "हिंदी", "हिन्दी", "হিন্দি", "హిందీ", "இந்தி", "ஹிந்தி", "હિન્દી", "હિંદી", "ಹಿಂದಿ", "ഹിന്ദി", "ਹਿੰਦੀ"],
  bn: ["bengali", "bangla", "bangali", "बांग्ला", "बंगाली", "বাংলা"],
  mr: ["marathi", "मराठी"],
  te: ["telugu", "तेलुगु", "तेलुगू", "తెలుగు"],
  ta: ["tamil", "तमिल", "தமிழ்"],
  gu: ["gujarati", "गुजराती", "ગુજરાતી"],
  kn: ["kannada", "कन्नड़", "कन्नड", "ಕನ್ನಡ"],
  ml: ["malayalam", "मलयालम", "മലയാളം"],
  pa: ["punjabi", "panjabi", "पंजाबी", "ਪੰਜਾਬੀ"],
};

/** Said around a language name: "हिंदी में बात करो", "switch to Tamil", "ভাষা বাংলা". */
const AROUND_LANGUAGE = wordSet(
  "language", "bhasha", "भाषा", "in", "switch", "speak", "talk", "bolo", "बोलो", "baat", "बात", "set", "use", "only",
  "मध्ये", "बोला", "ভাষা", "ভাষায়", "భాష", "భాషలో", "మాట్లాడు", "மொழி", "மொழியில்", "பேசு", "ભાષા", "ભાષામાં", "બોલો",
  "ಭಾಷೆ", "ಭಾಷೆಯಲ್ಲಿ", "ಮಾತನಾಡು", "ഭാഷ", "ഭാഷയിൽ", "സംസാരിക്കൂ", "ਭਾਸ਼ਾ", "ਵਿੱਚ", "ਬੋਲੋ",
);

const words = (text: string) => normalize(text).split(" ").filter(Boolean);
const core = (text: string) => words(text).map(key).filter((w) => w && !FILLER.has(w));

const COMMANDS = new Map<string, Nav>();
const add = (nav: Nav, phrase: string) => {
  const c = core(phrase).join(" ");
  if (c && !COMMANDS.has(c)) COMMANDS.set(c, nav);
};
for (const [nav, phrases] of PHRASES) phrases.forEach((p) => add(nav, p));
// "Say what you see": every screen label works as a command, in every language.
for (const l of LANGS) {
  const t = PACKS[l].ui;
  add(BACK, t.back);
  add(BACK, t.close);
  add({ to: "registers" }, t.registersTitle);
  add({ to: "registers", tab: "anc" }, t.tabAnc);
  add({ to: "registers", tab: "due" }, t.tabDue);
  add({ to: "registers", tab: "month" }, t.tabMonth);
  add({ to: "page" }, t.exportOpen);
  add({ to: "page" }, t.exportTitle);
  add({ to: "language" }, t.languageApp);
  add({ to: "me" }, t.me);
  add({ to: "type" }, workerWords(l).type);
}

const LANG_OF = new Map<string, Lang>();
for (const l of LANGS) {
  for (const name of [...LANG_NAMES[l], LANG_INFO[l].native, LANG_INFO[l].english]) LANG_OF.set(key(name), l);
}

/** The navigation she asked for, or null when the sentence is anything else. */
export function navCommand(text: string): Nav | null {
  const all = words(text);
  if (!all.length || all.length > 8 || all.some((w) => /\d/.test(w))) return null;
  const c = core(text);
  if (!c.length) return null;
  const known = COMMANDS.get(c.join(" "));
  if (known) return known;
  // A language by name, with nothing else but "in", "language", "speak".
  const named = c.filter((w) => LANG_OF.has(w));
  if (named.length === 1 && c.every((w) => LANG_OF.has(w) || AROUND_LANGUAGE.has(w))) return { to: "language", lang: LANG_OF.get(named[0]) };
  return null;
}

/** Asked for a register mid-visit: the visit comes first. */
export const NAV_BUSY: Line = {
  text: {
    en: "First finish this visit, or say: cancel this visit.",
    hi: "पहले यह विजिट पूरी करें, या कहें: रद्द करो।",
    bn: "আগে এই ভিজিট শেষ করুন, বা বলুন: এই ভিজিট বাতিল করো।",
    mr: "आधी ही व्हिजिट पूर्ण करा, किंवा म्हणा: ही व्हिजिट रद्द करा.",
    te: "ముందు ఈ విజిట్ పూర్తి చేయండి, లేదా చెప్పండి: విజిట్ రద్దు చేయండి.",
    ta: "முதலில் இந்த வருகையை முடியுங்கள், அல்லது சொல்லுங்கள்: வருகையை ரத்து செய்யுங்கள்.",
    gu: "પહેલાં આ વિઝિટ પૂરી કરો, અથવા કહો: આ વિઝિટ રદ કરો.",
    kn: "ಮೊದಲು ಈ ಭೇಟಿ ಮುಗಿಸಿ, ಅಥವಾ ಹೇಳಿ: ಈ ಭೇಟಿಯನ್ನು ರದ್ದು ಮಾಡಿ.",
    ml: "ആദ്യം ഈ സന്ദർശനം പൂർത്തിയാക്കൂ, അല്ലെങ്കിൽ പറയൂ: ഈ സന്ദർശനം റദ്ദാക്കൂ.",
    pa: "ਪਹਿਲਾਂ ਇਹ ਵਿਜ਼ਿਟ ਪੂਰੀ ਕਰੋ, ਜਾਂ ਕਹੋ: ਇਹ ਵਿਜ਼ਿਟ ਰੱਦ ਕਰੋ।",
  },
};

/** Quiet mode switched off by voice. */
export const SOUND_ON: Line = {
  text: {
    en: "Okay, I will say my replies aloud.",
    hi: "ठीक है, अब मैं बोलकर बताऊंगी।",
    bn: "ঠিক আছে, এখন থেকে আমি বলে শোনাব।",
    mr: "ठीक आहे, आता मी बोलून सांगेन.",
    te: "సరే, ఇకపై నేను మాట్లాడి చెబుతాను.",
    ta: "சரி, இனி நான் பேசிச் சொல்வேன்.",
    gu: "સારું, હવે હું બોલીને કહીશ.",
    kn: "ಸರಿ, ಇನ್ನು ಮುಂದೆ ನಾನು ಮಾತನಾಡಿ ಹೇಳುತ್ತೇನೆ.",
    ml: "ശരി, ഇനി ഞാൻ പറഞ്ഞുതരാം.",
    pa: "ਠੀਕ ਹੈ, ਹੁਣ ਮੈਂ ਬੋਲ ਕੇ ਦੱਸਾਂਗੀ।",
  },
};
