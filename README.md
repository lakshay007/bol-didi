# Bol Didi

A voice register for ASHA health workers. After a home visit she holds one button and says what she found, in her own language, the way she would tell her supervisor. Bol Didi writes it into the register, reads it back aloud, lets her correct it by voice, warns her if the woman needs a referral, and files the visit into every format she reports in.

It speaks and listens in ten languages: English, Hindi, Bengali, Marathi, Telugu, Tamil, Gujarati, Kannada, Malayalam and Punjabi.

Built for the Wispr Flow x Scaler "Build for Bharat" hackathon, Round 2. Theme: Healthcare access.

**Live:** <https://bol-didi.vercel.app>. Open it in Chrome. It runs in hosted voice mode (ElevenLabs and Claude); the Docker build below runs without keys.

![Bol Didi on the left and the read-only visit observer on the right](docs/demo-view.png)

## Run it

```bash
docker compose up
```

Then open <http://localhost:3000> in **Chrome**.

It starts with no `.env` file and no API keys. Without them it runs in browser voice mode and the whole flow still works. The first build takes a few minutes.

> **Keys are recommended.** Browser voice mode is a fallback. It understands the other languages through a fixed word list, and it can only speak a language the device has a voice for. With `ANTHROPIC_API_KEY` and `ELEVENLABS_API_KEY` set, free speech in all ten languages is transcribed and understood far more reliably, and every reply is spoken in a natural voice. That is the experience the app is built for. See [Two voice modes](#two-voice-modes) to set them up.

## Show a live visit

Open [the one-laptop demo](http://localhost:3000/demo) for an isolated sample register, or pair the worker's **Share live** code with [the observer](http://localhost:3000/observer). Use fictional data only. See the [rehearsal and hosting guide](docs/observer.md) for a Hinglish script and Vercel storage setup.

## Try the daily worklist

On first use choose **Sample data** for the six fictional women, or **My register** for an empty register. Existing local registers stay in place. Use fictional records for demos.

| Say or type | Result |
| --- | --- |
| आज का काम बताओ | Hear open follow-ups, scheduled visits and incomplete work. |
| टोला दो में किसके घर जाना है? | Filter the worklist by numbered locality. |
| सुनीता की पिछली रिपोर्ट बताओ | Choose a Sunita, then ask about a field or say “नया विजिट शुरू करो”. |
| सुनीता देवी घर पर नहीं मिली, कल दोबारा जाना है | Confirm an attempt and move the visit to tomorrow. |
| पूजा अस्पताल नहीं गई, गाड़ी नहीं मिली | Record a transport barrier. The referral stays open. |
| पूजा अस्पताल पहुंच गई | Confirm arrival against the original referral. Arrival does not establish treatment. |
| अधूरी एंट्री पूरी करो | Give a missing value, review the dated entry and confirm the amendment. |
| आज का हिसाब बताओ | Preview aggregate counts. Sharing requires a separate action. |

Work commands prioritize Hindi, Hinglish and English. Use the localized worklist buttons in other languages. In quiet mode the answers stay on screen. After an online load of the production build, the cached app can show records and accept typed entries offline. Browser speech recognition may require a connection.

For the routine newborn scheduling demo, say “गीता पासवान की कल अस्पताल में डिलीवरी हुई” and confirm. Ask “Geeta HBNC” for dates or “Geeta HBNC done” to confirm the oldest due milestone. One routine birth per enrolled woman is supported, today or yesterday, with the birth date counted as day one. The schedule uses [NHM HBNC visit days](https://nhm.gov.in/images/pdf/communitisation/asha/Orders-Guidelines/HBNC_Operational_Guidelines_English.pdf). Special discharge schedules, clinical assessments and multiple births are outside this demo. Verify local programme guidance before field use.

## Move around by voice

Say where to go. A sentence counts as a command only when it holds nothing but the command and polite words, so a visit that contains "wapas" or "register" is still read as a visit. Commands are understood on the phone, with no network call.

| Say | Result |
| --- | --- |
| go back · वापस जाओ · पीछे · मागे जा · ফিরে যাও · వెనక్కి · பின்னால் · પાછા · ಹಿಂದೆ · തിരികെ · ਵਾਪਸ | Home. Mid-visit, if she has dictated anything, it asks "Discard this visit?" first, and "back" again keeps the visit. |
| open register · रजिस्टर खोलो | The registers |
| due list · आने वाली विजिट · monthly report · मासिक रिपोर्ट · ANC register | That register tab |
| register page · रजिस्टर का पन्ना | The page for the ANM, to share or print |
| change language · भाषा बदलो · settings | The language and settings sheet |
| Hindi · हिंदी में बात करो · switch to Tamil · தமிழ் | That language, straight away |
| my details · मेरी जानकारी | Her details |
| type · टाइप करो | The keyboard |
| awaaz chalu karo · unmute | Quiet mode off |

Every on-screen label also works as a command in its own language. The header shows **Back** on every screen but home, the phone's back button does the same, and Esc does it on a computer. Each sheet has its own mic: it closes the sheet and listens.

## Put it on the home screen

Bol Didi installs as an app (a PWA). On Android, open it in Chrome and choose **Install app** from the menu, or **My details → Put Bol Didi on my home screen**; saying "install app" opens that page. On an iPhone, tap **Share → Add to Home Screen**. My details shows these steps on an iPhone.

Installed, it opens in its own window without the browser bar, and it opens with no network: the service worker (`public/sw.js`) keeps the app on the phone from the first visit. On a weak signal it opens the kept copy after four seconds instead of waiting. Long-press the icon for shortcuts to the **Due list**, the **Registers** and **Type a visit**. The service worker runs in production builds only (`npm run build && npm start`, Docker, or Vercel).

## Log out of a phone

There is no server account: the name, the PIN and the register live on the phone. **My details → Log out of this phone** removes all of them, after a warning that offers to save a copy first, and the app goes back to the welcome screen for the next person. A locked phone has the same button under **Forgot PIN?**, so someone who doesn't know the PIN can start fresh too. The offline listening model stays, because it holds no records and is a 250 MB download. Saying "log out" opens My details; nothing is removed by voice.

## Try it in one minute

1. Choose your language on first use. The language button at the top changes the screen and voice together. The **Speaking language** option inside that picker changes only the language you speak and hear, so the screen can stay in English while you speak Hindi or Tamil.
2. Hold the yellow mic button and say a visit:
   *"Sunita Devi, seventh month, BP 150 over 95, swelling in her feet, not taking iron tablets."*
   In Hindi: *"सुनीता देवी, सातवां महीना, बीपी 150 बटा 95, पैरों में सूजन, आयरन की गोली नहीं ले रही।"*
3. The fields fill in on the visit card and the app reads them back: *"...Is that right?"*
4. Correct one thing by voice: *"No, BP 140 over 90."* Only that field changes, and only that field is read back.
5. Say *"yes"*. The app asks for each field you left out, one at a time: weight, then the next check-up. Answer *"58 kilos"* and *"next Tuesday"*, or say *"I don't know"* to leave one for later.
6. Say *"yes"* again. The app speaks the referral warning and files the visit. It now shows in the ANC register, the due list and the monthly report.
7. Ask it a question: *"Whose home do I have to visit tomorrow?"*

**No mic?** Tap **Type** beside the microphone. In sample mode, **See examples** offers phrases for each step. Use the on-screen answers for confirmations and corrections.

A quick tap on the mic also works: it listens until you stop talking. After a spoken turn, the mic can reopen for six seconds. Tapping and typing leave it off.

## Two voice modes

| Step | No keys (default) | With keys |
|---|---|---|
| Listening | Chrome's speech recognition, in the chosen language (`hi-IN`, `ta-IN`, ...) | ElevenLabs Scribe |
| Understanding | Rule parser in code, with a word list for each language | Claude, cross-checked by the rule parser |
| Speaking | The browser's voice for the language, if the device has one; otherwise the reply is shown as text | ElevenLabs (Flash for English, Hindi and Tamil; Eleven v3 for the others) |
| Alerts | Fixed thresholds in code | The same fixed thresholds |

The worker sees the listening and speaking states. Processing timings and fallback events are visible in the paired sample observer.

To switch on hosted voice, copy `.env.example` to `.env`, fill in the keys and restart:

| Variable | Purpose |
|---|---|
| `ANTHROPIC_API_KEY` | Field extraction with Claude |
| `ANTHROPIC_MODEL` | Optional. Defaults to `claude-opus-5-5`; `claude-haiku-5-5` replies faster |
| `ELEVENLABS_API_KEY` | Speech-to-text and the spoken replies |
| `ELEVENLABS_STT_MODEL` | Optional. Defaults to `scribe_v3` |
| `ELEVENLABS_STT_LANGUAGE` | Optional. Used for Hindi and English speech; empty means auto-detect. Other languages always send their own code |
| `ELEVENLABS_TTS_MODEL` | Optional. Defaults to `eleven_flash_v2_5` |
| `ELEVENLABS_VOICE_ID` | Optional. Empty picks the first premade female voice |
| `RATE_LIMIT_PER_MINUTE` | Optional. Requests per minute per address on each paid route. Defaults to 60 |

Keys stay on the server. The browser only ever calls this app's own `/api` routes.

## Why it is built this way

The main risk in a voice register is a misheard number. A BP of 150 heard as 115 hides the exact woman the system exists to find. So:

- **Every entry is read back aloud** before it is saved, and she can correct one field without repeating the rest.
- **Impossible values are never saved.** A systolic of 15, a tenth month, or a next visit in the past is treated as misheard and asked again.
- **Uncertain values are shown in amber**, not presented as fact.
- **With keys set, two readers check each other.** If Claude and the rule parser hear different numbers, the field is marked uncertain and she settles it.
- **Numbers are spoken in her language.** Voice engines read digits in English even in the middle of a Hindi sentence. So before a line is spoken, every number in it is written out in words using Unicode CLDR's spell-out rules (`lib/voice/spellout.ts`). "बी पी 150 बटा 95" is said as "बी पी एक सौ पचास बटा पंचानबे". The screen keeps digits.
- **Alerts are fixed rules in code**, in `lib/rules/alerts.ts`. The language model is never asked whether a woman is in danger.
- **Background voices cannot change a record.** In a reply window, anything that is not a yes, a no or a correction is ignored and the question repeats once.

## How it works

```
mic ──> speech to text ──> understand ──> conversation ──> speak + show
        (browser | Scribe) (rules | Claude) (state machine)
                                                │
                                                └──> saved visit ──> ANC register
                                                                     due list
                                                                     monthly report
```

| Path | What is there |
|---|---|
| `lib/i18n/` | The ten languages. One file per language in `packs/` holds everything shown and said, plus sample lines; TypeScript refuses to build if a string is missing |
| `lib/extract/` | The rule parser: Hindi and English number words, the field glossary, relative dates, yes/no intent |
| `lib/extract/lexicon/` | One word list per language. Each word is mapped onto the parser's own word before parsing, so "மாதம்", "মাস" and "నెల" all read as "month" |
| `lib/extract/script.ts` | Matches a name across scripts by sound, so "சுனிதா தேவி" finds Sunita Devi |
| `lib/rules/alerts.ts` | Range checks and danger rules |
| `lib/flow/machine.ts` | The conversation as a pure function: idle, confirming, asking, saved |
| `lib/flow/speech.ts` | Builds each spoken line in every language at once |
| `lib/data/` | Seed patients, browser storage, and the three register views |
| `lib/voice/` | Microphone and speaker, each with a browser and a hosted engine, and number words for speech (`spellout.ts`, rules generated from CLDR by `scripts/spellout-rules.mjs`) |
| `app/api/` | `health`, `transcribe`, `extract`, `speak`. Each returns "key not set" without its key |
| `components/` | The one screen |

The parser, rules and conversation have no browser or network dependencies and are covered by tests. `lib/i18n/languages.test.ts` runs the whole visit in each of the ten languages, with no keys.

## Develop

```bash
npm install
npm run dev     # http://localhost:3000
npm test        # parser, rules and conversation tests
```

## What this prototype is not

- **Not clinical guidance.** The thresholds are illustrative. A deployment must take them from the programme's own antenatal protocol.
- **Not connected to any government system.** The register views mirror the paper formats; nothing is submitted anywhere.
- **Not real patient data.** The six sample women are fictional and visits are stored only in the browser's local storage.
- **Clinical records cover ANC.** HBNC supports scheduling and completion only. Immunisation records are outside this demo.
- **Without keys, the other languages rely on a word list.** It covers the words a visit needs, and every language passes the same tests, but free speech in Tamil or Malayalam is read more reliably with the Anthropic key set.
- **Browser voice mode needs Chrome and a connection**, because Chrome's speech recognition runs on a remote service. Firefox has none; use the sample lines there. Not every device has a voice for every language: without one, replies are shown as text.
- **In hosted mode, audio and transcripts go to ElevenLabs and Anthropic.** That needs consent and a data agreement before any real use.
