# Bol Didi

A voice register for ASHA health workers. After a home visit she holds one button and says what she found, in her own language, the way she would tell her supervisor. Bol Didi writes it into the register, reads it back aloud, lets her correct it by voice, warns her if the woman needs a referral, and files the visit into every format she reports in.

It speaks and listens in ten languages: English, Hindi, Bengali, Marathi, Telugu, Tamil, Gujarati, Kannada, Malayalam and Punjabi.

Built for the Wispr Flow x Scaler "Build for Bharat" hackathon, Round 2. Theme: Healthcare access.

**Live:** <https://bol-didi.vercel.app>. Open it in Chrome. It runs in hosted voice mode (ElevenLabs and Claude); the Docker build below runs without keys.

![Bol Didi after a visit is spoken: the visit card filled in, a red referral alert for high BP with swelling, and the visit in the ANC register](docs/screenshot.png)

## Run it

```bash
docker compose up
```

Then open <http://localhost:3000> in **Chrome**.

It starts with no `.env` file and no API keys. Without them it runs in browser voice mode and the whole flow still works. The first build takes a few minutes.

> **Keys are recommended.** Browser voice mode is a fallback. It understands the other languages through a fixed word list, and it can only speak a language the device has a voice for. With `ANTHROPIC_API_KEY` and `ELEVENLABS_API_KEY` set, free speech in all ten languages is transcribed and understood far more reliably, and every reply is spoken in a natural voice. That is the experience the app is built for. See [Two voice modes](#two-voice-modes) to set them up.

## Try it in one minute

1. The screen is in English. The pill at the top right changes the **app language**: everything on screen switches to that one language. The **Speak in** button beside the mic changes only the language you speak and hear, so the screen can stay in English while you speak Hindi or Tamil.
2. Hold the yellow mic button and say a visit:
   *"Sunita Devi, seventh month, BP 150 over 95, swelling in her feet, not taking iron tablets."*
   In Hindi: *"सुनीता देवी, सातवां महीना, बीपी 150 बटा 95, पैरों में सूजन, आयरन की गोली नहीं ले रही।"*
3. The fields fill in on the visit card and the app reads them back: *"...Is that right?"*
4. Correct one thing by voice: *"No, BP 140 over 90."* Only that field changes, and only that field is read back.
5. Say *"yes"*. The app asks for each field you left out, one at a time: weight, then the next check-up. Answer *"58 kilos"* and *"next Tuesday"*, or say *"I don't know"* to leave one for later.
6. Say *"yes"* again. The app speaks the referral warning and files the visit. It now shows in the ANC register, the due list and the monthly report.
7. Ask it a question: *"Whose home do I have to visit tomorrow?"*

**No mic?** The "Try without a mic" panel has sample lines for every step, in the speaking language you chose. Tapping one sends it through exactly the same pipeline as speech. You can also type a line below them.

A quick tap on the mic also works: it listens until you stop talking. After the app asks something, the mic opens by itself for six seconds.

## Two voice modes

| Step | No keys (default) | With keys |
|---|---|---|
| Listening | Chrome's speech recognition, in the chosen language (`hi-IN`, `ta-IN`, ...) | ElevenLabs Scribe |
| Understanding | Rule parser in code, with a word list for each language | Claude, cross-checked by the rule parser |
| Speaking | The browser's voice for the language, if the device has one; otherwise the reply is shown as text | ElevenLabs (Flash for English, Hindi and Tamil; Eleven v3 for the others) |
| Alerts | Fixed thresholds in code | The same fixed thresholds |

The chip above the conversation and the "How this is running" panel always say which mode is active, and name any key that is not set.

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
- **Not real patient data.** The five women are fictional and visits are stored only in the browser's local storage.
- **One visit type.** Antenatal visits. Newborn and immunisation visits, Bhojpuri and Urdu, and offline queueing are next.
- **Without keys, the other languages rely on a word list.** It covers the words a visit needs, and every language passes the same tests, but free speech in Tamil or Malayalam is read more reliably with the Anthropic key set.
- **Browser voice mode needs Chrome and a connection**, because Chrome's speech recognition runs on a remote service. Firefox has none; use the sample lines there. Not every device has a voice for every language: without one, replies are shown as text.
- **In hosted mode, audio and transcripts go to ElevenLabs and Anthropic.** That needs consent and a data agreement before any real use.
