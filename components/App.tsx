"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AlertIcon, ChevronIcon, GlobeIcon, KeyboardIcon, MarkIcon, MicIcon, PlayIcon, SendIcon, SpeakerIcon, PersonIcon, SpeakerOffIcon, StopIcon } from "./icons";
import { LanguageSheet, TEXT_SIZES, type SheetMode } from "./LanguageSheet";
import { applyTheme, isTheme, type Theme } from "@/lib/theme";
import { vault } from "@/lib/secure/vault";
import { Registers } from "./Registers";
import { RegisterSheet } from "./RegisterSheet";
import { MeSheet } from "./MeSheet";
import type { Profile } from "@/lib/profile";
import { Wellbeing } from "./Wellbeing";
import { CHECKIN_STORE, flaggedCheckins, loadCheckins, type Checkin } from "@/lib/data/checkins";
import { unsentCount } from "@/lib/data/export";
import { applyLearned, learnedThisWeek, learnFromTurn, loadLearned, markUsed, mergeLearned, saveLearned, type LearnedWord, type Missed } from "@/lib/learn/words";
import { VisitCard } from "./VisitCard";
import { addVisit, closeReferral, loadDb, resetDb, saveDb, type Db } from "@/lib/data/store";
import { todayIso } from "@/lib/extract/dates";
import { understand } from "@/lib/extract/understand";
import { initialState, step, type FlowState } from "@/lib/flow/machine";
import { alertText, fieldSpoken, placeName } from "@/lib/flow/speech";
import { isLang, LANG_INFO, PACKS, personName, type Lang, type Pack } from "@/lib/i18n";
import type { FieldKey, Heard, Line, Patient, Visit } from "@/lib/types";
import { browserSttSupported, hostedSttSupported, listen, SttError, type ListenSession, type SttMode, type SttProblem } from "@/lib/voice/stt";
import { playCue, unlockCues } from "@/lib/voice/cues";
import { browserVoices, createSpeaker, type Speaker } from "@/lib/voice/tts";

type Ui = "idle" | "listening" | "thinking" | "speaking";

interface Caps {
  stt: boolean;
  tts: boolean;
  llm: boolean;
}

interface Boot {
  today: string;
  caps: Caps;
  browserStt: boolean;
  voices: Set<Lang>;
}

interface Sample {
  /** What would be said, in the speaking language. */
  text: string;
  /** What tapping it does, in the screen's language. */
  label: string;
}

/** How long each step of the last turn took, in ms. */
interface TurnTiming {
  /** Upload and transcription. Hosted listening only. */
  stt?: number;
  /** Rule parser, plus Claude when it was asked. */
  understand: number;
  /** From the reply being ready to its first sound, including fetching hosted audio. */
  speak?: number;
  source: Heard["source"];
}

const NO_CAPS: Caps = { stt: false, tts: false, llm: false };
/** A press shorter than this is a tap: the mic stays open until she stops talking. */
const TAP_MS = 450;
const LANG_KEY = "boldidi.lang";
/** Her settings on this phone. Quiet mode: replies on screen, not aloud. */
const SETTINGS_KEY = "boldidi.settings";

interface Settings {
  quiet?: boolean;
  /** How much bigger the letters are: 1, 1.125 or 1.25. */
  text?: number;
  /** Light, dark, or follow the phone. */
  theme?: Theme;
  /** When she last sent the register page to the ANM (ms). */
  sentAt?: number;
  /** The weekly "How are you?": switched off, and when it was last asked (ISO date). */
  wellbeing?: { off?: boolean; lastAsked?: string };
}

const WELLBEING_DAYS = 7;

function loadSettings(): Settings {
  try {
    return JSON.parse(window.localStorage.getItem(SETTINGS_KEY) ?? "{}") as Settings;
  } catch {
    return {};
  }
}

function saveSetting(change: Settings): void {
  try {
    window.localStorage.setItem(SETTINGS_KEY, JSON.stringify({ ...loadSettings(), ...change }));
  } catch {
    // Storage blocked: the setting lasts for this session only.
  }
}

function saveQuiet(quiet: boolean): void {
  saveSetting({ quiet });
}

function applyTextSize(scale: number): void {
  document.documentElement.style.fontSize = scale === 1 ? "" : `${scale * 100}%`;
}

/*
  The visit she is in the middle of, kept on the phone so a call, a dead
  battery or a closed tab does not cost her the visit. Brought back the same
  day within three hours; after that it is more likely a different visit.
*/
const DRAFT_KEY = "boldidi.draft";
const DRAFT_HOURS = 3;

interface Kept {
  day: string;
  at: number;
  flow: FlowState;
  lines: Line[];
  heard: string;
}

function keepDraft(kept: Kept | null): void {
  try {
    if (kept) vault.setItem(DRAFT_KEY, JSON.stringify(kept));
    else vault.removeItem(DRAFT_KEY);
  } catch {
    // Storage blocked or full: the visit is only on screen.
  }
}

function keptDraft(today: string): Kept | null {
  try {
    const k = JSON.parse(vault.getItem(DRAFT_KEY) ?? "null") as Kept | null;
    if (!k || k.day !== today || Date.now() - k.at > DRAFT_HOURS * 3600_000 || !k.flow?.draft) return null;
    return k;
  } catch {
    return null;
  }
}

const inVisit = (f: FlowState) =>
  f.phase === "confirming" || f.phase === "asking" || f.phase === "choosing" || f.phase === "cancelling";

function problemText(t: Pack["ui"], problem: SttProblem, voiceLang: Lang): string {
  switch (problem) {
    case "blocked":
      return t.problemBlocked;
    case "no-mic":
      return t.problemNoMic;
    case "network":
      return t.problemNetwork;
    case "provider":
      return t.problemProvider;
    case "language":
      return t.problemLanguage(LANG_INFO[voiceLang].native);
    default:
      return t.problemUnsupported;
  }
}

function samplesFor(flow: FlowState, voice: Pack, ui: Pack["ui"]): Sample[] {
  const s = voice.samples;
  if (flow.phase === "cancelling") {
    return [
      { text: s.yes, label: ui.tryDiscard },
      { text: s.no, label: ui.tryKeep },
    ];
  }
  if (flow.phase === "confirming") {
    return [
      { text: s.yes, label: ui.tryYes },
      { text: s.fixBp, label: ui.tryFixBp },
      { text: s.cancel, label: ui.tryCancel },
    ];
  }
  if (flow.phase === "asking" && flow.pending) {
    return [
      { text: s.answer[flow.pending], label: ui.tryAnswer },
      { text: s.dontKnow, label: ui.tryDontKnow },
    ];
  }
  if (flow.phase === "choosing") return [{ text: s.whichAnswer, label: ui.tryWhichAnswer }];
  return [
    { text: s.briefing, label: ui.tryBriefing },
    { text: s.closeReferral, label: ui.tryClose },
    { text: s.which, label: ui.tryWhich },
    { text: s.visit, label: ui.tryVisit },
    { text: s.complete, label: ui.tryComplete },
    { text: s.question, label: ui.tryQuestion },
  ];
}

/**
 * Large answer buttons, once she has had to repeat herself: after a reply the
 * app couldn't use. Each sends the same words as speaking them would.
 */
function bigAnswers(flow: FlowState, voice: Pack, ui: Pack["ui"], patients: Patient[], uiLang: Lang, voiceLang: Lang): Sample[] {
  const s = voice.samples;
  if (flow.retries < 1) return [];
  if (flow.phase === "confirming") {
    return [
      { text: s.yes, label: ui.yes },
      { text: s.no, label: ui.no },
    ];
  }
  if (flow.phase === "choosing") {
    return flow.choices
      .map((id) => patients.find((p) => p.id === id))
      .filter((p): p is Patient => !!p)
      .map((p) => ({ text: placeName(voiceLang, p), label: `${personName(uiLang, p)}, ${placeName(uiLang, p)}` }));
  }
  if (flow.phase === "asking" && flow.pending) {
    const later = { text: s.dontKnow, label: ui.later };
    if (flow.pending === "month") {
      return [...Array.from({ length: 9 }, (_, i) => ({ text: String(i + 1), label: String(i + 1) })), later];
    }
    if (flow.pending === "ifa") {
      return [{ text: s.yes, label: ui.yes }, { text: s.no, label: ui.no }, later];
    }
    if (flow.pending === "symptoms") return [{ text: s.no, label: ui.no }, later];
    return [later];
  }
  return [];
}

function statusText(ui: Ui, flow: FlowState, t: Pack["ui"]): string {
  if (ui === "listening") return t.listening;
  if (ui === "thinking") return t.thinking;
  if (ui === "speaking") return t.speaking;
  if (flow.phase === "confirming" || flow.phase === "cancelling") return t.sayYesNo;
  if (flow.phase === "asking" || flow.phase === "choosing") return t.sayAnswer;
  return t.sayVisit;
}

let idCounter = 0;
const newId = () => `v${Date.now().toString(36)}${(idCounter++).toString(36)}`;

interface AppProps {
  profile: Profile;
  onProfile: (p: Profile) => void;
  onLock: () => void;
  onRestored: () => void;
}

export default function App({ profile, onProfile, onLock, onRestored }: AppProps) {
  const [meOpen, setMeOpen] = useState(false);
  const [boot, setBoot] = useState<Boot | null>(null);
  const [db, setDb] = useState<Db | null>(null);
  const [flow, setFlow] = useState<FlowState>(initialState);
  const [ui, setUi] = useState<Ui>("idle");
  const [lines, setLines] = useState<Line[]>([]);
  const [heard, setHeard] = useState("");
  const [interim, setInterim] = useState("");
  const [problem, setProblem] = useState<SttProblem | null>(null);
  const [typed, setTyped] = useState("");
  const [lastSaved, setLastSaved] = useState<Visit | null>(null);
  const [hostedSttDown, setHostedSttDown] = useState(false);
  const [uiLang, setUiLang] = useState<Lang>("en");
  const [voiceLang, setVoiceLang] = useState<Lang>("en");
  const [sheet, setSheet] = useState<SheetMode | null>(null);
  const [timing, setTiming] = useState<TurnTiming | null>(null);
  const [quiet, setQuiet] = useState(false);
  const [textSize, setTextSize] = useState<number>(1);
  const [theme, setTheme] = useState<Theme>("auto");
  const [online, setOnline] = useState(true);
  const [learned, setLearned] = useState<LearnedWord[]>([]);
  const learnedRef = useRef<LearnedWord[]>([]);
  const missedRef = useRef<Missed | null>(null);
  const [justLearned, setJustLearned] = useState<LearnedWord | null>(null);
  const [checkins, setCheckins] = useState<Checkin[]>([]);
  const checkinsRef = useRef<Checkin[]>([]);
  const [sentAt, setSentAt] = useState<number | undefined>(undefined);
  const [sheetPage, setSheetPage] = useState(false);
  const [wellbeing, setWellbeing] = useState<Settings["wellbeing"]>({});
  const [resumed, setResumed] = useState(false);
  /** "Try without a mic" and the typing box: open on a wide screen, folded away on a phone. */
  const [tryOpen, setTryOpen] = useState(false);
  const quietRef = useRef(false);

  const flowRef = useRef(flow);
  const dbRef = useRef<Db | null>(null);
  const bootRef = useRef<Boot | null>(null);
  const voiceRef = useRef<Lang>("en");
  const hostedDownRef = useRef(false);
  const run = useRef(0);
  const session = useRef<ListenSession | null>(null);
  const tapSession = useRef(false);
  const pressedAt = useRef(0);
  const micRef = useRef<HTMLButtonElement>(null);
  const speaker = useRef<Speaker | null>(null);
  const typeRef = useRef<HTMLInputElement>(null);
  const dockRef = useRef<HTMLElement>(null);
  /** Transcription time of the utterance being handled, set by the hosted recogniser. */
  const sttMs = useRef<number | undefined>(undefined);
  const onTranscribed = useCallback((ms: number) => {
    sttMs.current = ms;
  }, []);

  const p = PACKS[uiLang];
  const t = p.ui;
  const voicePack = PACKS[voiceLang];

  useEffect(() => {
    let alive = true;
    (async () => {
      const today = todayIso();
      const [caps, voices] = await Promise.all([
        fetch("/api/health")
          .then((r) => (r.ok ? (r.json() as Promise<Caps>) : NO_CAPS))
          .catch(() => NO_CAPS),
        browserVoices(),
      ]);
      if (!alive) return;
      // Her language choice, from the last visit to this page.
      try {
        const saved = JSON.parse(window.localStorage.getItem(LANG_KEY) ?? "{}") as { ui?: unknown; voice?: unknown };
        if (isLang(saved.ui)) setUiLang(saved.ui);
        if (isLang(saved.voice)) {
          setVoiceLang(saved.voice);
          voiceRef.current = saved.voice;
        }
      } catch {
        // No saved choice: English on screen, English voice.
      }
      const settings = loadSettings();
      const q = !!settings.quiet;
      quietRef.current = q;
      setQuiet(q);
      const size = TEXT_SIZES.find((x) => x === settings.text) ?? 1;
      setTextSize(size);
      applyTextSize(size);
      setSentAt(typeof settings.sentAt === "number" ? settings.sentAt : undefined);
      setWellbeing(settings.wellbeing ?? {});
      const words = loadLearned();
      learnedRef.current = words;
      setLearned(words);
      const cis = loadCheckins();
      checkinsRef.current = cis;
      setCheckins(cis);
      setOnline(navigator.onLine);
      const th = isTheme(settings.theme) ? settings.theme : "auto";
      setTheme(th);
      applyTheme(th);
      setTryOpen(window.matchMedia("(min-width: 960px)").matches);
      const loaded = loadDb(today);
      // A visit cut off by a call or a closed tab comes back where it stopped.
      const kept = keptDraft(today);
      if (kept) {
        flowRef.current = kept.flow;
        setFlow(kept.flow);
        setLines(kept.lines);
        setHeard(kept.heard);
        setResumed(true);
        // The browser would put her back where she was scrolled; the notice and the card are at the top.
        requestAnimationFrame(() => window.scrollTo(0, 0));
      }
      const b: Boot = { today, caps, browserStt: browserSttSupported(), voices };
      bootRef.current = b;
      dbRef.current = loaded;
      // Hosted voice only with a network; offline the phone's own voice speaks.
      speaker.current = createSpeaker(() => !!bootRef.current?.caps.tts && navigator.onLine);
      setBoot(b);
      setDb(loaded);
    })();
    return () => {
      alive = false;
      speaker.current?.cancel();
      session.current?.cancel();
    };
  }, []);

  useEffect(() => {
    document.documentElement.lang = uiLang;
  }, [uiLang]);

  // On Auto, follow the phone when it switches between day and night.
  useEffect(() => {
    if (theme !== "auto") return;
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const follow = () => applyTheme("auto");
    mq.addEventListener("change", follow);
    return () => mq.removeEventListener("change", follow);
  }, [theme]);

  // Network comes and goes in the field; the app says so and works on.
  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }, []);

  // A woman's check-in (the demo page, in another tab) lands here as it is saved.
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key !== CHECKIN_STORE) return;
      const cis = loadCheckins();
      checkinsRef.current = cis;
      setCheckins(cis);
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  // Keep the app on the phone so it opens and works with no network (production builds only).
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker
      .register("/sw.js")
      .then(async (reg) => {
        await navigator.serviceWorker.ready;
        // The files this first visit already loaded, so the next visit works offline too.
        const urls = [location.pathname, ...performance.getEntriesByType("resource").map((r) => r.name)].filter((u) => !u.includes("/api/"));
        (reg.active ?? navigator.serviceWorker.controller)?.postMessage({ type: "cache", urls });
      })
      .catch(() => {
        // No offline copy this time; the app still works online.
      });
  }, []);

  // The page leaves room for the dock at whatever height it is drawn.
  useEffect(() => {
    const dock = dockRef.current;
    if (!dock || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() =>
      document.documentElement.style.setProperty("--dock-h", `${Math.ceil(dock.getBoundingClientRect().height)}px`),
    );
    ro.observe(dock);
    return () => ro.disconnect();
  }, []);

  // Keep the visit in progress on the phone after every turn; forget it once it is saved or dropped.
  useEffect(() => {
    if (!boot) return;
    keepDraft(inVisit(flow) && flow.draft ? { day: boot.today, at: Date.now(), flow, lines, heard } : null);
  }, [boot, flow, lines, heard]);

  const sttMode = useCallback((): SttMode => {
    const b = bootRef.current;
    if (!b) return "none";
    if (b.caps.stt && navigator.onLine && !hostedDownRef.current && hostedSttSupported()) return "hosted";
    return b.browserStt ? "browser" : "none";
  }, []);

  const setMicLevel = useCallback((level: number) => {
    micRef.current?.style.setProperty("--level", level.toFixed(2));
  }, []);

  const report = useCallback((err: unknown) => {
    const code = err instanceof SttError ? err.problem : "unsupported";
    if (code === "provider") {
      hostedDownRef.current = true;
      setHostedSttDown(true);
    }
    if (code === "unsupported" || code === "language" || (code === "network" && !navigator.onLine)) {
      // No mic here: open the typing box and put her in it.
      setTryOpen(true);
      requestAnimationFrame(() => typeRef.current?.focus({ preventScroll: true }));
    }
    setProblem(code);
    setUi("idle");
  }, []);

  /** One turn of the conversation, and every hands-free reply that follows it. */
  const handle = useCallback(
    async (first: string, mine: number) => {
      const b = bootRef.current;
      if (!b) return;
      let text = first;

      for (;;) {
        const current = dbRef.current;
        if (!current) return;
        const state = flowRef.current;
        const lang = voiceRef.current;
        setHeard(text);
        setInterim("");
        setResumed(false);
        setJustLearned(null);
        setUi("thinking");

        const midVisit =
          state.phase === "confirming" || state.phase === "asking" || state.phase === "choosing" || state.phase === "cancelling";
        const stt = sttMs.current;
        sttMs.current = undefined;
        const understandFrom = performance.now();
        // Her own words, learned from her corrections, are put in first.
        const own = applyLearned(text, learnedRef.current);
        if (own.used.length) {
          const next = markUsed(learnedRef.current, own.used);
          learnedRef.current = next;
          saveLearned(next);
        }
        const understood = await understand(own.text, {
          today: b.today,
          patients: current.patients,
          hint: state.phase === "asking" ? (state.pending ?? undefined) : undefined,
          nameKnown: midVisit && !!state.draft?.values.name,
          phase: state.phase,
          // Offline the model can't be reached: the rule reader answers alone, at once.
          useLlm: b.caps.llm && navigator.onLine,
          lang,
        });
        if (mine !== run.current) return;
        const understandMs = Math.round(performance.now() - understandFrom);

        const out = step(state, understood, {
          today: b.today,
          patients: current.patients,
          visits: current.visits,
          now: Date.now(),
          newId,
          checkins: checkinsRef.current,
        });
        // What this turn taught: a corrected name, or a phrase explained by her next answer.
        const taught = learnFromTurn(state, out.state, text, missedRef.current, current.patients, Date.now());
        missedRef.current = taught.missed;
        if (taught.learned.length) {
          const next = mergeLearned(learnedRef.current, taught.learned);
          learnedRef.current = next;
          setLearned(next);
          saveLearned(next);
          setJustLearned(taught.learned[0]);
        }
        flowRef.current = out.state;
        setFlow(out.state);
        if (out.saved) {
          const next = addVisit(current, out.saved, out.newPatient);
          dbRef.current = next;
          setDb(next);
          saveDb(next);
          setLastSaved(out.saved);
          void playCue("saved");
        }
        if (out.closed && dbRef.current) {
          const next = closeReferral(dbRef.current, out.closed.visitId, b.today);
          dbRef.current = next;
          setDb(next);
          saveDb(next);
        }
        if (out.quiet) {
          quietRef.current = true;
          setQuiet(true);
          saveQuiet(true);
        }
        if (out.say.length) setLines(out.say);

        const speakFrom = performance.now();
        let speakMs: number | undefined;
        if (quietRef.current) {
          // Quiet mode: the reply is on screen; a buzz says there is something to read.
          const urgent = out.say.some((l) => l.tone === "alert");
          if (out.say.length) navigator.vibrate?.(urgent ? [250, 120, 250] : 120);
        } else {
          setUi("speaking");
          await speaker.current?.speakAll(
            out.say.map((l) => l.text[lang]),
            lang,
            () => {
              speakMs = Math.round(performance.now() - speakFrom);
              const turn: TurnTiming = { stt, understand: understandMs, speak: speakMs, source: understood.source };
              setTiming(turn);
              console.info("[bol-didi] turn ms", { ...turn, total: (stt ?? 0) + understandMs + speakMs });
            },
          );
        }
        if (speakMs === undefined) setTiming({ stt, understand: understandMs, source: understood.source });
        if (mine !== run.current) return;

        // The reply window: the mic opens by itself for six seconds.
        const mode = sttMode();
        if (!out.listen || mode === "none") {
          setUi("idle");
          return;
        }
        // The tone first, so it is not in the recording.
        await playCue("open");
        if (mine !== run.current) return;
        setUi("listening");
        const s = listen(mode, { lang: voiceRef.current, onInterim: setInterim, onLevel: setMicLevel, onTranscribed });
        session.current = s;
        tapSession.current = true;
        s.autoStop({ silenceMs: 1400, waitMs: 6000 });
        try {
          const reply = await s.result;
          if (mine !== run.current) return;
          void playCue("close");
          if (!reply.trim()) {
            setUi("idle");
            return;
          }
          text = reply;
        } catch (err) {
          if (mine === run.current) report(err);
          return;
        }
      }
    },
    [onTranscribed, report, setMicLevel, sttMode],
  );

  /** Drop whatever is in flight and start a fresh turn. */
  const interrupt = useCallback(() => {
    run.current += 1;
    speaker.current?.cancel();
    session.current?.cancel();
    session.current = null;
    speaker.current?.unlock();
    unlockCues();
    setProblem(null);
    return run.current;
  }, []);

  const pressMic = useCallback(() => {
    if (!bootRef.current) return;
    // A second tap ends a hands-free recording.
    if (ui === "listening" && session.current && tapSession.current) {
      session.current.stop();
      return;
    }
    const mine = interrupt();
    const mode = sttMode();
    if (mode === "none") {
      report(new SttError("unsupported"));
      return;
    }
    // A short buzz: the mic has heard the press, even with the screen in sunlight.
    navigator.vibrate?.(20);
    pressedAt.current = performance.now();
    tapSession.current = false;
    setInterim("");
    void playCue("open");
    setUi("listening");
    const s = listen(mode, { lang: voiceRef.current, onInterim: setInterim, onLevel: setMicLevel, onTranscribed });
    session.current = s;
    s.result.then(
      (text) => {
        if (mine !== run.current) return;
        if (text.trim()) void playCue("close");
        void handle(text, mine);
      },
      (err) => {
        if (mine === run.current) report(err);
      },
    );
  }, [handle, interrupt, onTranscribed, report, setMicLevel, sttMode, ui]);

  const releaseMic = useCallback(() => {
    const s = session.current;
    if (!s || tapSession.current || !pressedAt.current) return;
    const held = performance.now() - pressedAt.current;
    pressedAt.current = 0;
    if (held >= TAP_MS) {
      s.stop();
    } else {
      tapSession.current = true;
      s.autoStop({ silenceMs: 1600, waitMs: 8000 });
    }
  }, []);

  // On a computer: hold Space anywhere to talk, "/" to type, Esc to stop.
  // Never while she is typing in a box or a sheet is open over the page.
  useEffect(() => {
    const busyTarget = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (document.querySelector("dialog[open]")) return true;
      return !!el?.closest("input, textarea, select, button, a, summary, [contenteditable], [role=tab]");
    };
    let held = false;
    const down = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === "Escape" && session.current && !document.querySelector("dialog[open]")) {
        session.current.stop();
        return;
      }
      if (busyTarget(e)) return;
      if (e.key === " ") {
        e.preventDefault();
        if (!e.repeat && !held) {
          held = true;
          pressMic();
        }
      } else if (e.key === "/") {
        e.preventDefault();
        setTryOpen(true);
        requestAnimationFrame(() => typeRef.current?.focus());
      }
    };
    const up = (e: KeyboardEvent) => {
      if (e.key === " " && held) {
        held = false;
        releaseMic();
      }
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
    };
  }, [pressMic, releaseMic]);

  const submitText = useCallback(
    (text: string) => {
      if (!text.trim() || !bootRef.current) return;
      const mine = interrupt();
      // On a phone the reply is at the top of the page: put the keyboard away and go there.
      if (window.matchMedia("(max-width: 959px)").matches) {
        typeRef.current?.blur();
        window.scrollTo({ top: 0, behavior: "smooth" });
      }
      void handle(text.trim(), mine);
    },
    [handle, interrupt],
  );

  const replay = useCallback(() => {
    if (!lines.length) return;
    interrupt();
    setUi("speaking");
    const mine = run.current;
    const lang = voiceRef.current;
    void speaker.current
      ?.speakAll(
        lines.map((l) => l.text[lang]),
        lang,
      )
      .then(() => {
        if (mine === run.current) setUi("idle");
      });
  }, [interrupt, lines]);

  const speakField = useCallback(
    (field: FieldKey) => {
      const draft = flowRef.current.draft;
      const said = draft ? fieldSpoken(field, draft.values) : null;
      if (!said) return;
      interrupt();
      const lang = voiceRef.current;
      void speaker.current?.speakAll([said[lang]], lang);
    },
    [interrupt],
  );

  /** Open the language sheet. Whatever was playing or listening stops first. */
  const openSheet = useCallback(
    (mode: SheetMode) => {
      interrupt();
      setUi("idle");
      setSheet(mode);
    },
    [interrupt],
  );

  const pickLanguage = useCallback(
    (mode: SheetMode, lang: Lang) => {
      // Choosing the app's language also sets the speaking language; the
      // speaking language can then be changed on its own from the mic.
      const nextUi = mode === "app" ? lang : uiLang;
      const nextVoice = lang;
      if (mode === "app") setUiLang(lang);
      setVoiceLang(nextVoice);
      voiceRef.current = nextVoice;
      setProblem(null);
      setSheet(null);
      try {
        window.localStorage.setItem(LANG_KEY, JSON.stringify({ ui: nextUi, voice: nextVoice }));
      } catch {
        // Not saved: the choice still holds for this visit to the page.
      }
    },
    [uiLang],
  );

  const reset = useCallback(() => {
    const b = bootRef.current;
    if (!b) return;
    interrupt();
    const fresh = resetDb(b.today);
    dbRef.current = fresh;
    setDb(fresh);
    flowRef.current = initialState();
    setFlow(flowRef.current);
    setLines([]);
    setHeard("");
    setLastSaved(null);
    setResumed(false);
    setUi("idle");
  }, [interrupt]);

  const forgetWord = useCallback((from: string) => {
    const next = learnedRef.current.filter((w) => w.from !== from);
    learnedRef.current = next;
    setLearned(next);
    saveLearned(next);
  }, []);

  const markSent = useCallback(() => {
    const at = Date.now();
    setSentAt(at);
    saveSetting({ sentAt: at });
  }, []);

  const updateWellbeing = useCallback((change: NonNullable<Settings["wellbeing"]>) => {
    setWellbeing((prev) => {
      const next = { ...prev, ...change };
      saveSetting({ wellbeing: next });
      return next;
    });
  }, []);

  const pickTheme = useCallback((next: Theme) => {
    setTheme(next);
    applyTheme(next);
    saveSetting({ theme: next });
  }, []);

  const pickTextSize = useCallback((size: number) => {
    setTextSize(size);
    applyTextSize(size);
    saveSetting({ text: size });
  }, []);

  const saved = flow.phase === "saved";
  // Her BP at the visit before this one, shown under today's.
  const draftId = flow.draft?.values.patientId;
  const previousBp = (() => {
    if (!db || !draftId) return undefined;
    const before = db.visits
      .filter((v) => v.patientId === draftId && v.bp && v.id !== lastSaved?.id)
      .sort((a, b) => b.createdAt - a.createdAt)[0];
    return before?.bp ? `${before.bp.sys}/${before.bp.dia}` : undefined;
  })();
  const answers = boot && db ? bigAnswers(flow, voicePack, t, db.patients, uiLang, voiceLang) : [];
  const toggleQuiet = () => {
    const next = !quietRef.current;
    quietRef.current = next;
    setQuiet(next);
    saveQuiet(next);
    if (next) {
      speaker.current?.cancel();
      if (ui === "speaking") setUi("idle");
    }
  };
  // A saved visit ends with its alerts, which sit at the top of the page on a phone.
  useEffect(() => {
    if (saved && window.matchMedia("(max-width: 959px)").matches) window.scrollTo({ top: 0, behavior: "smooth" });
  }, [saved]);

  const alerts = saved && lastSaved ? lastSaved.alerts : [];
  const learnedWeek = boot ? learnedThisWeek(learned, Date.now()) : 0;
  const flags = db && boot ? flaggedCheckins(checkins, db.visits, boot.today) : [];
  const unsent = db ? unsentCount(db, sentAt) : 0;
  // The weekly "How are you?": after a calm visit (no alert to deal with), once a week, unless she said not to.
  const daysSinceAsked = wellbeing?.lastAsked && boot ? Math.round((Date.parse(boot.today) - Date.parse(wellbeing.lastAsked)) / 86400_000) : Infinity;
  const showWellbeing = !!boot && saved && !!lastSaved && lastSaved.alerts.length === 0 && !wellbeing?.off && daysSinceAsked >= WELLBEING_DAYS;
  // Alerts get their own banner once the visit is saved, so they are not repeated in the conversation.
  const shownLines = alerts.length ? lines.filter((l) => !l.tone || l.tone === "plain") : lines;
  const hostedStt = !!boot?.caps.stt && !hostedSttDown;
  const hosted = !!boot && (boot.caps.stt || boot.caps.llm || boot.caps.tts);
  const busy = ui === "speaking" || ui === "thinking";
  const voiceName = LANG_INFO[voiceLang].native;

  const steps = boot
    ? [
        {
          step: t.stepListen,
          engine: hostedStt ? "ElevenLabs Scribe" : boot.browserStt ? t.engineBrowserStt : t.engineNoStt,
          note: hostedStt ? t.noteHostedStt : boot.browserStt ? t.keyNotSet("ElevenLabs") : `${t.noteUseChrome} ${t.keyNotSet("ElevenLabs")}`,
          hosted: hostedStt,
          ms: timing?.stt,
        },
        {
          step: t.stepUnderstand,
          engine: boot.caps.llm ? "Claude" : t.engineRules,
          note: boot.caps.llm ? t.noteClaude : t.keyNotSet("Anthropic"),
          hosted: boot.caps.llm,
          ms: timing?.understand,
        },
        {
          step: t.stepSpeak,
          engine: boot.caps.tts ? "ElevenLabs" : boot.voices.has(voiceLang) ? t.engineBrowserVoice : t.engineTextOnly,
          note: boot.caps.tts
            ? t.noteHostedVoice
            : boot.voices.has(voiceLang)
              ? t.keyNotSet("ElevenLabs")
              : `${t.noteNoVoice(voiceName)} ${t.keyNotSet("ElevenLabs")}`,
          hosted: boot.caps.tts,
          ms: timing?.speak,
        },
      ]
    : [];

  return (
    <div className="app">
      <header className="bar">
        <div className="bar-in">
          <div className="brand">
            <MarkIcon />
            <div>
              <p className="wordmark">{t.brand}</p>
              <p className="tagline">{t.tagline}</p>
            </div>
          </div>
          <button
            type="button"
            className="quiet-pill"
            aria-pressed={quiet}
            aria-label={t.quiet}
            onClick={toggleQuiet}
            title={t.quietHint}
          >
            {quiet ? <SpeakerOffIcon /> : <SpeakerIcon />}
            <span>{t.quiet}</span>
          </button>
          <button type="button" className="lang-pill" onClick={() => openSheet("app")} aria-label={`${t.changeLanguage}: ${LANG_INFO[uiLang].native}`}>
            <GlobeIcon />
            <span lang={uiLang}>{LANG_INFO[uiLang].native}</span>
            <ChevronIcon />
          </button>
          <button type="button" className="me-pill" onClick={() => setMeOpen(true)} aria-label={profile.name ? `${t.me}: ${profile.name}` : t.me}>
            <span aria-hidden="true">{profile.name.trim().charAt(0).toUpperCase() || <PersonIcon />}</span>
          </button>
        </div>
      </header>

      <main className="stage">
        <div className="col-speak">
          <section className="talk" aria-live="polite">
            {boot && (
              <a className="mode" href="#running" data-hosted={hosted || undefined}>
                <i aria-hidden="true" />
                {hosted ? t.modeHosted : t.modeBrowser}
              </a>
            )}
            {lines.length === 0 && !heard && !interim ? (
              <p className="hint">{t.hint}</p>
            ) : (
              <div className="turns">
                {(interim || heard) && (
                  <div className="turn turn-you" data-live={(ui === "listening" && !!interim) || undefined}>
                    <p className="who">{t.youSaid}</p>
                    <p className="said" lang={voiceLang}>
                      {interim || heard}
                    </p>
                  </div>
                )}
                {shownLines.length > 0 && (
                  <div className="turn turn-app" data-speaking={ui === "speaking" || undefined}>
                    <p className="who">
                      {t.appSaid}
                      <span className="bars" aria-hidden="true">
                        <i />
                        <i />
                        <i />
                      </span>
                    </p>
                    {shownLines.map((l, i) => (
                      <p key={`${i}-${l.text.en}`} className="app-line" data-tone={l.tone}>
                        {l.text[uiLang]}
                      </p>
                    ))}
                  </div>
                )}
              </div>
            )}
            {!online && (
              <p className="offline" role="status">
                <i aria-hidden="true" />
                {t.offline}
              </p>
            )}
            {justLearned && (
              <p className="learned-just" role="status">
                {t.learnedJust(justLearned.from, justLearned.to)}
              </p>
            )}
            {learnedWeek > 0 && !justLearned && lines.length === 0 && (
              <button type="button" className="learned-week" onClick={() => openSheet("app")}>
                {t.learnedWeek(learnedWeek)}
              </button>
            )}
            {resumed && (
              <p className="notice notice-resumed" role="status">
                {t.resumed}
              </p>
            )}
            {problem && (
              <p className="notice" role="status">
                {problemText(t, problem, voiceLang)}
              </p>
            )}
          </section>

          {alerts.length > 0 && (
            <section className="alerts" role="alert">
              {alerts.map((a) => (
                <p key={a.code} data-level={a.level}>
                  <AlertIcon size={24} />
                  <span>{alertText(a)[uiLang]}</span>
                </p>
              ))}
            </section>
          )}

          {showWellbeing && boot && (
            <Wellbeing
              lang={uiLang}
              onDone={() => updateWellbeing({ lastAsked: boot.today })}
              onNever={() => updateWellbeing({ off: true, lastAsked: boot.today })}
            />
          )}

          {answers.length > 0 && (
            <section className="big" aria-label={t.tapInstead}>
              <p className="big-title">{t.tapInstead}</p>
              <div className="big-grid" data-many={answers.length > 4 || undefined}>
                {answers.map((a) => (
                  <button key={a.text} type="button" className="big-btn" lang={uiLang} onClick={() => submitText(a.text)}>
                    {a.label}
                  </button>
                ))}
              </div>
            </section>
          )}

          <section className="dock" ref={dockRef} aria-label={t.holdToSpeak}>
            <p className="status" data-ui={ui}>
              {statusText(ui, flow, t)}
            </p>
            <div className="dock-row">
              <button type="button" className="side side-lang" onClick={() => openSheet("voice")} aria-label={`${t.speakIn}: ${voiceName}`}>
                <span className="side-top">{t.speakIn}</span>
                <span className="side-main" lang={voiceLang}>
                  {voiceName}
                  <ChevronIcon size={14} />
                </span>
              </button>
              <button
                ref={micRef}
                type="button"
                className="mic"
                data-ui={ui}
                disabled={!boot}
                aria-label={ui === "listening" ? t.stopListening : t.holdToSpeak}
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture(e.pointerId);
                  pressMic();
                }}
                onPointerUp={releaseMic}
                onPointerCancel={releaseMic}
                onContextMenu={(e) => e.preventDefault()}
                onKeyDown={(e) => {
                  if ((e.key === " " || e.key === "Enter") && !e.repeat) {
                    e.preventDefault();
                    pressMic();
                  }
                }}
                onKeyUp={(e) => {
                  if (e.key === " " || e.key === "Enter") releaseMic();
                }}
              >
                <span className="mic-ring" aria-hidden="true" />
                {busy ? <StopIcon size={36} /> : <MicIcon size={40} />}
              </button>
              <button type="button" className="side" onClick={replay} disabled={!lines.length}>
                <SpeakerIcon />
                <span className="side-main">{t.replay}</span>
              </button>
            </div>
            <p className="kbd-hint" aria-hidden="true">
              {t.kbdTalk} · {t.kbdType}
            </p>
          </section>

          <details className="try" open={tryOpen} onToggle={(e) => setTryOpen(e.currentTarget.open)}>
            <summary className="try-summary">
              <KeyboardIcon size={22} />
              <span className="section-title">{t.tryTitle}</span>
              <ChevronIcon />
            </summary>
            <p className="try-note">{t.tryNote}</p>
            <ul className="chips">
              {samplesFor(flow, voicePack, t).map((s) => (
                <li key={s.text}>
                  <button type="button" className="chip" disabled={!boot} onClick={() => submitText(s.text)}>
                    <span className="chip-go">
                      <PlayIcon />
                    </span>
                    <span className="chip-body">
                      <span className="chip-label">{s.label}</span>
                      <span className="chip-text" lang={voiceLang}>
                        {s.text}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
            <form
              className="type"
              onSubmit={(e) => {
                e.preventDefault();
                submitText(typed);
                setTyped("");
              }}
            >
              <label htmlFor="typed">{t.typeLabel}</label>
              <div className="type-row">
                <input
                  id="typed"
                  ref={typeRef}
                  value={typed}
                  lang={voiceLang}
                  placeholder={voicePack.ui.typePlaceholder}
                  onChange={(e) => setTyped(e.target.value)}
                  autoComplete="off"
                />
                <button type="submit" disabled={!typed.trim() || !boot} aria-label={t.send}>
                  <SendIcon />
                </button>
              </div>
            </form>
          </details>
        </div>

        <div className="col-record">
          <VisitCard
            draft={flow.draft}
            asking={flow.phase === "asking" ? flow.pending : null}
            saved={saved}
            today={boot?.today ?? todayIso()}
            lang={uiLang}
            previousBp={previousBp}
            onSpeak={speakField}
          />

          {db && boot ? (
            <Registers
              db={db}
              today={boot.today}
              newest={lastSaved?.id ?? null}
              lang={uiLang}
              voiceLang={voiceLang}
              flags={flags}
              unsent={unsent}
              onExport={() => setSheetPage(true)}
            />
          ) : (
            <div className="books books-loading" />
          )}

          {boot && (
            <details className="running" id="running">
              <summary>{t.runningTitle}</summary>
              <ol className="pipe">
                {steps.map((st) => (
                  <li key={st.step} data-hosted={st.hosted || undefined}>
                    <p className="pipe-step">{st.step}</p>
                    <p className="pipe-engine">{st.engine}</p>
                    <p className="pipe-note">{st.note}</p>
                    {st.ms !== undefined && <p className="pipe-ms">{st.ms} ms</p>}
                  </li>
                ))}
              </ol>
              {timing && (
                <p className="pipe-total">
                  Σ {(timing.stt ?? 0) + timing.understand + (timing.speak ?? 0)} ms · {timing.source}
                </p>
              )}
              <p className="fine">{t.fineprint}</p>
              <button type="button" className="reset" onClick={reset}>
                {t.reset}
              </button>
            </details>
          )}
        </div>
      </main>

      {db && boot && (
        <RegisterSheet open={sheetPage} db={db} today={boot.today} lang={uiLang} ashaName={profile.name} place={profile.place} unsent={unsent} onSent={markSent} onClose={() => setSheetPage(false)} />
      )}

      <MeSheet open={meOpen} lang={uiLang} profile={profile} onProfile={onProfile} onLock={onLock} onRestored={onRestored} onClose={() => setMeOpen(false)} />

      <LanguageSheet
        learned={learned}
        onForget={forgetWord}
        wellbeingOn={!wellbeing?.off}
        onWellbeing={(on) => updateWellbeing({ off: !on })}
        mode={sheet}
        uiLang={uiLang}
        voiceLang={voiceLang}
        textSize={textSize}
        theme={theme}
        onTheme={pickTheme}
        onPick={pickLanguage}
        onTextSize={pickTextSize}
        onClose={() => setSheet(null)}
      />
    </div>
  );
}
