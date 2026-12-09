import type { Lexicon } from ".";

// Marathi, as Chrome's mr-IN recognition writes it. Marathi shares Devanagari
// with Hindi, and stems are not applied to Devanagari, so inflected forms are
// listed in full (मंगळवारी, महिन्यात). Words Hindi already knows with the same
// meaning (वजन, किलो, बीपी, रद्द, आज) are left to the Hindi glossary, and words
// that mean something else in Hindi are left out: bare "हो" (yes in Marathi,
// "is" in Hindi) is handled in intent.ts, and "मे" (May) is skipped because
// Hindi transcripts write "में" that way too.
const lexicon: Lexicon = {
  yes: ["बरोबर", "होय"],
  no: ["नाही", "नाहीत", "नको", "चूक"],
  know: ["माहीत", "माहिती", "माहित", "ठाऊक"],
  cancel: ["कॅन्सल"],
  whose: ["कोणाच्या", "कोणाचे", "कोणाची", "कोणाचा", "कुणाच्या", "कुणाचे", "कुणाची", "कुणाचा"],
  who: ["कोण", "कोणी", "कुणी"],
  howMany: ["किती"],
  when: ["केव्हा", "कधी"],
  work: ["काम", "कामं", "कामाची"],
  went: ["गेली", "गेल्या", "गेलेली"],
  quiet: ["शांत", "गप्प"],

  bp: ["रक्तदाब", "बीपीचा", "बीपीची"],
  by: ["ओव्हर"],
  month: ["महिना", "महिन्यात", "महिन्याची", "महिन्याचा", "महिन्याचे", "महिने", "महिन्यांनी", "महिन्याने", "महिन्यानंतर"],
  weight: ["वजनाचे", "वजनाची"],
  kilo: ["किलोग्रॅम"],
  iron: ["लोह", "लोहाच्या", "लोहाची", "लोहाचा", "आयर्न", "आयर्नच्या", "आयर्नची", "आयरनच्या", "आयरनची"],
  taking: ["घेत", "घेते", "घेतात", "घेतेय", "घेतली", "घेत्ये", "घेतेस"],
  trouble: ["त्रास", "तक्रार", "अडचण", "समस्या"],
  name: ["नाव", "नावाची", "नावाचे"],
  feet: ["पाय", "पायाला", "पायांना", "पायावर", "पायांवर", "पायात"],
  pregnant: ["गरोदर"],

  swelling: ["सूज", "सुज", "सूजलेले", "सुजले", "सुजलेत", "सुजलेले"],
  headache: ["डोकेदुखी"],
  head: ["डोके", "डोकं", "डोक्यात", "डोक्याला"],
  pain: ["दुखणे", "दुखतंय", "दुखते", "दुखत", "वेदना"],
  stomach: ["पोट", "पोटात", "पोटाला", "पोटदुखी"],
  blurred: ["धूसर", "धुसर", "अंधुक"],
  bleeding: ["रक्त"],
  fever: ["ताप", "तापाची"],
  dizzy: ["भोवळ"],
  vomiting: ["उलट्या"],

  tomorrow: ["उद्या"],
  dayAfter: ["परवा"],
  next: ["पुढच्या", "पुढील", "पुढचा", "पुढची", "पुढचे"],
  after: ["नंतर"],
  day: ["दिवस", "दिवसांनी", "दिवसांनंतर", "दिवसात"],
  week: ["आठवडा", "आठवड्याने", "आठवड्यानंतर", "आठवड्यात", "आठवड्यांनी", "आठवडे"],
  date: ["तारखेला", "तारखेस", "तारखेची"],
  checkup: ["तपासणी", "तपासणीला", "तपासायला", "चेकअप", "व्हिजिट"],
  again: ["पुन्हा"],

  sunday: ["रविवारी"],
  monday: ["सोमवारी"],
  tuesday: ["मंगळवार", "मंगळवारी", "मंगळवारला"],
  wednesday: ["बुधवारी"],
  thursday: ["गुरुवारी"],
  friday: ["शुक्रवारी"],
  saturday: ["शनिवारी"],
  january: ["जानेवारी"],
  february: ["फेब्रुवारी"],
  april: ["एप्रिल"],
  july: ["जुलै"],
  august: ["ऑगस्ट"],
  september: ["सप्टेंबर"],
  october: ["ऑक्टोबर"],
  november: ["नोव्हेंबर"],
  december: ["डिसेंबर", "डिसेंबरला"],

  two: ["दोन"],
  six: ["सहा"],
  nine: ["नऊ"],
  ten: ["दहा"],
  eleven: ["अकरा"],
  twelve: ["बारा"],
  hundred: ["शंभर"],

  first: ["पहिला", "पहिल्या", "पहिली"],
  second: ["दुसरा", "दुसऱ्या", "दुसरी"],
  third: ["तिसरा", "तिसऱ्या", "तिसरी"],
  fourth: ["चौथ्या"],
  fifth: ["पाचव्या"],
  sixth: ["सहावा", "सहाव्या"],
  seventh: ["सातव्या"],
  eighth: ["आठव्या"],
  ninth: ["नववा", "नवव्या"],
  // "7व्या महिन्यात" splits into a digit and this ending.
  ordTail: ["व्या"],
};

export default lexicon;
