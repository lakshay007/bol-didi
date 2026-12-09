import type { Lexicon } from ".";

// Bengali, as Chrome's bn-IN recognition writes it: Bengali script, with
// English health words (বিপি, চেকআপ, কেজি) transliterated. A trailing "*" is a
// stem for words that take case endings (মাসের, মঙ্গলবারে, পায়ের).
//
// "নয়" is listed as "no", not as nine: it is also "is not" ("ঠিক নয়"), and a
// denial misread as a number is the worse mistake. The ninth month is "নবম".
const lexicon: Lexicon = {
  yes: ["হ্যাঁ", "হ্যা", "হাঁ", "ঠিক", "ঠিকই", "সঠিক", "ওকে"],
  no: ["না", "নেই", "নয়", "নাহ", "ভুল", "খাচ্ছেনা", "খায়না", "নিচ্ছেনা"],
  know: ["জানি", "জানা"],
  skip: ["জানিনা", "জানিনে"],
  cancel: ["বাতিল*", "ক্যানসেল*", "ক্যান্সেল*"],
  whose: ["কার", "কাদের", "কারো"],
  who: ["কে", "কারা"],
  howMany: ["কত*"],
  when: ["কবে", "কখন"],

  bp: ["বিপি", "প্রেসার*", "প্রেশার*", "রক্তচাপ*"],
  by: ["বাই", "বায়", "ওভার"],
  month: ["মাস", "মাসের", "মাসে", "মাসেই", "মাসটা", "মাসটি"],
  weight: ["ওজন*", "ওয়েট"],
  kilo: ["কেজি", "কিলো*"],
  iron: ["আয়রন*", "আইরন*", "আয়রণ*", "আইএফএ", "ফলিক"],
  taking: ["খাচ্ছ*", "খায়", "খাই", "নিচ্ছ*", "নেয়"],
  trouble: ["সমস্যা*", "অসুবিধা*", "কষ্ট*", "উপসর্গ*"],
  name: ["নাম", "নামটা", "নামটি"],
  feet: ["পা", "পায়ে", "পায়ের", "পায়"],
  pregnant: ["গর্ভ*", "প্রেগন্যান্ট"],

  swelling: ["ফোলা*", "ফুলে", "ফুলেছে", "সোয়েলিং"],
  headache: ["মাথাব্যথ*", "মাথাধর*"],
  head: ["মাথা*"],
  pain: ["ব্যথ*", "যন্ত্রণ*"],
  stomach: ["পেট*"],
  blurred: ["ঝাপসা*"],
  bleeding: ["রক্ত*", "ব্লিডিং"],
  shortage: ["কম", "অভাব*", "ঘাটতি*", "রক্তাল্পত*"],
  fever: ["জ্বর*"],
  dizzy: ["মাথাঘোর*", "ঘোরা", "ঘোরে", "ঘুরছে", "ঘুরায়"],
  vomiting: ["বমি*"],

  today: ["আজ", "আজকে"],
  work: ["কাজ", "কাজের", "কাজগুলো"], // "what is my work today?" asks for the morning briefing
  went: ["গিয়েছিল", "গেছে", "গিয়েছে", "গেছিল"],
  quiet: ["চুপ"],
  tomorrow: ["কাল", "কালকে", "আগামীকাল"],
  dayAfter: ["পরশু", "পরশুদিন"],
  next: ["পরের", "আগামী", "পরবর্তী"],
  after: ["পরে"],
  day: ["দিন*"],
  week: ["সপ্তাহ*", "হপ্তা*"],
  date: ["তারিখ*"],
  checkup: ["চেকআপ*", "পরীক্ষা*", "ভিজিট*", "রক্তপরীক্ষ*"],
  again: ["আবার"],

  sunday: ["রবিবার*"],
  monday: ["সোমবার*"],
  tuesday: ["মঙ্গলবার*"],
  wednesday: ["বুধবার*"],
  thursday: ["বৃহস্পতিবার*"],
  friday: ["শুক্রবার*"],
  saturday: ["শনিবার*"],
  january: ["জানুয়ারি*", "জানুয়ারী*"],
  february: ["ফেব্রুয়ারি*", "ফেব্রুয়ারী*"],
  march: ["মার্চ*"],
  april: ["এপ্রিল*"],
  may: ["মে"],
  june: ["জুন*"],
  july: ["জুলাই*"],
  august: ["আগস্ট*", "অগাস্ট*"],
  september: ["সেপ্টেম্বর*"],
  october: ["অক্টোবর*"],
  november: ["নভেম্বর*"],
  december: ["ডিসেম্বর*"],

  one: ["এক"],
  two: ["দুই", "দু"],
  three: ["তিন"],
  four: ["চার"],
  five: ["পাঁচ"],
  six: ["ছয়", "ছ"],
  seven: ["সাত"],
  eight: ["আট"],
  ten: ["দশ"],
  eleven: ["এগারো"],
  twelve: ["বারো"],
  hundred: ["একশো", "একশ", "শো"],

  first: ["প্রথম"],
  second: ["দ্বিতীয়"],
  third: ["তৃতীয়"],
  fourth: ["চতুর্থ"],
  fifth: ["পঞ্চম"],
  sixth: ["ষষ্ঠ"],
  seventh: ["সপ্তম"],
  eighth: ["অষ্টম"],
  ninth: ["নবম"],
  // "৭ম", "৭তম", "২য়", "৪র্থ", "৬ষ্ঠ" split into a digit and this ending.
  ordTail: ["ম", "তম", "য়", "র্থ", "ষ্ঠ"],
};

export default lexicon;
