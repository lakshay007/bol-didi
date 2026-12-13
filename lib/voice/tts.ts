// Speaking. Hosted voice when a key is set, the browser's own voice for the
// language otherwise. Either way the caller just awaits speakAll().

import { LANG_INFO, LANGS, type Lang } from "../i18n/langs";
import { speakable } from "./spellout";

export interface Speaker {
  /**
   * Say each sentence in order. Resolves when the last one ends or on cancel.
   * `onStart` fires once, as the first sentence begins.
   */
  speakAll(texts: string[], lang: Lang, onStart?: () => void): Promise<void>;
  cancel(): void;
  /** Call from a tap handler once, so phones allow audio to start later. */
  unlock(): void;
}

// A tenth of a second of silence, as a WAV.
const SILENCE =
  "data:audio/wav;base64,UklGRmQGAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YUAGAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA";

function voiceFor(lang: Lang): SpeechSynthesisVoice | null {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return null;
  const want = LANG_INFO[lang].locale.toLowerCase();
  const all = window.speechSynthesis.getVoices();
  const voices = all.filter((v) => v.lang.toLowerCase().replace("_", "-").startsWith(lang));
  if (!voices.length) return null;
  // An Indian voice first, then a network voice on Chrome (clearer), then anything.
  const indian = voices.filter((v) => v.lang.toLowerCase().replace("_", "-") === want);
  const pool = indian.length ? indian : voices;
  // Offline, a network voice would stay silent: take one that lives on the phone.
  if (typeof navigator !== "undefined" && !navigator.onLine) return pool.find((v) => v.localService) ?? pool[0];
  return pool.find((v) => /google/i.test(v.name)) ?? pool[0];
}

/** The languages this browser can speak by itself. Voices load late, so this waits briefly. */
export function browserVoices(): Promise<Set<Lang>> {
  const found = () => new Set(LANGS.filter((l) => voiceFor(l)));
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return Promise.resolve(new Set());
  if (window.speechSynthesis.getVoices().length) return Promise.resolve(found());
  return new Promise((resolve) => {
    const done = () => resolve(found());
    window.speechSynthesis.addEventListener("voiceschanged", done, { once: true });
    setTimeout(done, 1500);
  });
}

/** True when the browser has not told us its voices yet (phones load them late, some never fire the event). */
function voicesUnknown(): boolean {
  return typeof window !== "undefined" && "speechSynthesis" in window && window.speechSynthesis.getVoices().length === 0;
}

export function createSpeaker(hostedVoice: () => boolean, onFallback?: () => void): Speaker {
  let run = 0;
  let audio: HTMLAudioElement | null = null;
  let wake: (() => void) | null = null;
  // Phones allow sound only after a tap: false until a tap got sound through.
  let elementUnlocked = false;

  const element = () => {
    if (!audio) audio = new Audio();
    return audio;
  };

  const speakBrowser = (text: string, lang: Lang, mine: number) =>
    new Promise<void>((resolve) => {
      const synth = typeof window !== "undefined" ? window.speechSynthesis : undefined;
      const voice = voiceFor(lang);
      // Phones often report no voices at first: let the phone pick its own voice for the language then.
      const guess = !voice && !!synth && voicesUnknown();
      if (!synth || (!voice && !guess)) {
        // No voice for this language here: the sentence is on screen, so give her time to read it.
        const t = setTimeout(resolve, Math.min(3500, 600 + text.length * 45));
        wake = () => {
          clearTimeout(t);
          resolve();
        };
        return;
      }
      const u = new SpeechSynthesisUtterance(text);
      if (voice) u.voice = voice;
      u.lang = voice ? voice.lang : LANG_INFO[lang].locale;
      u.rate = 0.9;
      // Some Chrome builds never fire "end"; do not let that freeze the flow.
      const guard = setTimeout(() => resolve(), 4000 + text.length * 140);
      const done = () => {
        clearTimeout(guard);
        resolve();
      };
      u.onend = done;
      u.onerror = done;
      wake = done;
      if (mine === run) synth.speak(u);
      else done();
    });

  const fetchClip = async (text: string, lang: Lang): Promise<string | null> => {
    try {
      const res = await fetch("/api/speak", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text, lang }),
        signal: AbortSignal.timeout(15_000),
      });
      if (!res.ok) return null;
      return URL.createObjectURL(await res.blob());
    } catch {
      return null;
    }
  };

  /** Resolves true when the clip played, false when the phone refused to play it. */
  const playClip = (url: string) =>
    new Promise<boolean>((resolve) => {
      const el = element();
      const done = (ok: boolean) => {
        el.onended = null;
        el.onerror = null;
        URL.revokeObjectURL(url);
        resolve(ok);
      };
      el.onended = () => done(true);
      el.onerror = () => done(false);
      wake = () => {
        el.pause();
        done(true);
      };
      el.src = url;
      el.play().then(
        () => {
          elementUnlocked = true;
        },
        () => done(false),
      );
    });

  return {
    async speakAll(texts, lang, onStart) {
      const mine = ++run;
      // Numbers become words in the speaking language, so "150" is not read in English.
      const lines = texts.filter((t) => t.trim()).map((t) => speakable(t, lang));
      if (!lines.length) return;
      // Fetch every clip up front so there is no gap between sentences.
      const clips = hostedVoice() ? lines.map((t) => fetchClip(t, lang)) : null;
      for (let i = 0; i < lines.length; i++) {
        if (mine !== run) return;
        const url = clips ? await clips[i] : null;
        if (mine !== run) {
          if (url) URL.revokeObjectURL(url);
          return;
        }
        if (i === 0) onStart?.();
        // A clip the phone would not play is spoken by the phone's own voice instead.
        const played = url ? await playClip(url) : false;
        if (!played && mine === run) {
          if (clips) onFallback?.();
          await speakBrowser(lines[i], lang, mine);
        }
      }
    },
    cancel() {
      run += 1;
      if (typeof window !== "undefined" && "speechSynthesis" in window) window.speechSynthesis.cancel();
      wake?.();
      wake = null;
    },
    unlock() {
      // Called from every tap until it has worked once: a call outside a tap is refused
      // and must not stop the next real tap from unlocking.
      try {
        if (!elementUnlocked) {
          const el = element();
          el.src = SILENCE;
          el.play().then(
            () => {
              elementUnlocked = true;
            },
            () => {},
          );
        }
      } catch {
        // No audio element on this browser.
      }
      try {
        if (typeof window !== "undefined" && "speechSynthesis" in window) window.speechSynthesis.resume();
      } catch {
        // No speech on this browser.
      }
    },
  };
}
