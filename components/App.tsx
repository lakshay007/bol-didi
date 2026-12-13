"use client";

import { appStorage, presenting } from "@/lib/observer/presentation";

import { WorkerFeed } from "@/lib/observer/worker";
import { useCallback, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { PrintReport, type ReportKind } from "./PrintReport";
import { AlertIcon, BackIcon, ChevronIcon, GlobeIcon, KeyboardIcon, MarkIcon, MicIcon, PlayIcon, SendIcon, SpeakerIcon, PersonIcon, SpeakerOffIcon, StopIcon } from "./icons";
import { LanguageSheet, TEXT_SIZES, type SheetMode } from "./LanguageSheet";
import { applyTheme, isTheme, type Theme } from "@/lib/theme";
import { vault } from "@/lib/secure/vault";
import { WorkerWelcome } from "./WorkerWelcome";
import { workerWords } from "@/lib/i18n/worker";
import { Worklist } from "./Worklist";
import { applyChange, words } from "@/lib/data/work";
import { Registers } from "./Registers";
import { RegisterSheet } from "./RegisterSheet";
import { MeSheet } from "./MeSheet";
import { Decided, type DecidedTurn } from "./Decided";
import type { Profile } from "@/lib/profile";
import { Wellbeing } from "./Wellbeing";
import { CHECKIN_STORE, flaggedCheckins, loadCheckins, type Checkin } from "@/lib/data/checkins";
import { unsentCount } from "@/lib/data/export";
import { applyLearned, learnFromTurn, loadLearned, markUsed, mergeLearned, saveLearned, type LearnedWord, type Missed } from "@/lib/learn/words";
import { VisitCard } from "./VisitCard";
import { addVisit, closeReferral, loadDb, seed, saveDb, type Db } from "@/lib/data/store";
import { todayIso } from "@/lib/extract/dates";
import { understand } from "@/lib/extract/understand";
import { historyQuestion, localRequest } from "@/lib/flow/work";
import { isRepeat } from "@/lib/flow/commands";
import { navCommand, type Nav, type RegisterTab } from "@/lib/flow/navigate";
import { initialState, step, type FlowState } from "@/lib/flow/machine";
import { alertText, fieldSpoken, placeName } from "@/lib/flow/speech";
import { isLang, LANG_INFO, PACKS, personName, type Lang, type Pack } from "@/lib/i18n";
import type { FieldKey, Line, Patient, Visit } from "@/lib/types";
import { browserSttSupported, hostedSttSupported, listen, SttError, type ListenSession, type SttMode, type SttProblem } from "@/lib/voice/stt";
import { playCue, unlockCues } from "@/lib/voice/cues";
import { loadWhisper, whisperDownloaded, whisperSupported } from "@/lib/voice/whisper";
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
}

interface Sample {
  /** What would be said, in the speaking language. */
  text: string;
  /** What tapping it does, in the screen's language. */
  label: string;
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
    return JSON.parse(appStorage().getItem(SETTINGS_KEY) ?? "{}") as Settings;
  } catch {
    return {};
  }
}

function saveSetting(change: Settings): void {
  try {
    appStorage().setItem(SETTINGS_KEY, JSON.stringify({ ...loadSettings(), ...change }));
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
  revision?: string;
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
    if (!k || k.day !== today || Date.now() - k.at > DRAFT_HOURS * 3600_000 || (!k.flow?.draft && !k.flow?.work && !k.flow?.historyReturn)) return null;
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
  if (flow.work?.kind === "confirm") return [{text:s.yes,label:ui.yes},{text:"cancel",label:ui.no}];
  if (flow.work?.kind === "fill") return [{text:s.answer[flow.work.field],label:ui.tryAnswer}];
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
  if (flow.work?.kind === "confirm") return [{text:s.yes,label:ui.yes},{text:"cancel",label:ui.no}];
  if (flow.work?.kind === "fill") return [{text:"cancel",label:ui.close}];
  if (flow.phase==="cancelling") return [{text:s.no,label:ui.tryKeep},{text:s.yes,label:ui.tryDiscard}];
  if (flow.retries < 1 && !flow.work && flow.phase !== "confirming" && flow.phase !== "choosing" && flow.phase !== "asking") return [];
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
    if (flow.pending === "nextVisit") {
      const days = PACKS[uiLang].dayWord;
      return [{text:"tomorrow",label:days.tomorrow},{text:"parson",label:days.dayAfter},later];
    }
    if (flow.pending === "month") {
      return [...Array.from({ length: 9 }, (_, i) => ({ text: String(i + 1), label: String(i + 1) })), later];
    }
    if (flow.pending === "ifa") {
      return [{ text: s.yes, label: ui.yes }, { text: s.no, label: ui.no }, later];
    }
    if (flow.pending === "symptoms") return [{ text: s.no, label: ui.no }, later];
    return flow.pending==="name" ? [{text:"cancel",label:ui.tryCancel}] : [later];
  }
  return [];
}

function statusText(ui: Ui, flow: FlowState, t: Pack["ui"]): string {
  if (ui === "listening") return `${t.listening} ${t.stopListening}`;
  if (ui === "thinking") return t.thinking;
  if (ui === "speaking") return t.speaking;
  if (flow.work?.kind === "confirm" || flow.phase === "confirming" || flow.phase === "cancelling") return t.sayYesNo;
  if (flow.work) return t.sayAnswer;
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
  /** Log out of this phone: everything of hers goes, and the welcome screen comes back. */
  onLogOut: () => void;
}

export default function App({ profile, onProfile, onLock, onRestored, onLogOut }: AppProps) {
  const [meOpen, setMeOpen] = useState(false);
  const [decided, setDecided] = useState<DecidedTurn | null>(null);
  /** Which engine heard the sentence being handled, for "How Didi decided". */
  const heardByRef = useRef<SttMode | "typed">("typed");
  const [boot, setBoot] = useState<Boot | null>(null);
  const [recovery,setRecovery] = useState(false);
  const [failed,setFailed] = useState<{text:string} | {demo:boolean} | null>(null);
  const [preview,setPreview] = useState(false);
  const writing = useRef(false);
  const [feed] = useState(() => new WorkerFeed());
  const [pairing, setPairing] = useState("");
  const [db, setDb] = useState<Db | null>(null);
  const [flow, setFlow] = useState<FlowState>(initialState);
  const [ui, setUi] = useState<Ui>("idle");
  const [lines, setLines] = useState<Line[]>([]);
  const [heard, setHeard] = useState("");
  /** What "You said" showed before this turn, put back after a command that only opens something. */
  const heardRef = useRef("");
  useEffect(() => {
    heardRef.current = heard;
  }, [heard]);
  const [interim, setInterim] = useState("");
  const [problem, setProblem] = useState<SttProblem | null>(null);
  const [typed, setTyped] = useState("");
  const [lastSaved, setLastSaved] = useState<Visit | null>(null);
  const [uiLang, setUiLang] = useState<Lang>("en");
  const [voiceLang, setVoiceLang] = useState<Lang>("en");
  const [sheet, setSheet] = useState<SheetMode | null>(null);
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
  // The report being made into a PDF: rendered into <body>, outside the app and any dialog.
  const [printing, setPrinting] = useState<ReportKind | null>(null);
  const makePdf = useCallback(async (kind: ReportKind): Promise<File> => {
    flushSync(() => setPrinting(kind));
    const el = document.querySelector<HTMLElement>(".print-root .paper");
    if (!el) throw new Error("report not rendered");
    const { reportPdf } = await import("@/lib/pdf");
    return reportPdf(el, `bol-didi-${kind === "anc" ? "anc-register" : kind === "due" ? "due-list" : "monthly-report"}-${todayIso()}.pdf`);
  }, []);
  const [wellbeing, setWellbeing] = useState<Settings["wellbeing"]>({});
  const [resumed, setResumed] = useState(false);
  const entryRef = useRef<HTMLDialogElement>(null);
  const [editBp,setEditBp] = useState(false);
  const [bpText,setBpText] = useState("");
  const [entryOpen, setEntryOpen] = useState(false);
  const quietRef = useRef(false);
  /** The registers panel and its tab, so "रजिस्टर खोलो" and "due list" can open them. */
  const [regOpen, setRegOpen] = useState(false);
  const [regTab, setRegTab] = useState<RegisterTab>("anc");
  /** Carry out a spoken "go back", "open register", "हिंदी में". Set once the handlers exist. */
  const navRef = useRef<(nav: Nav) => void>(() => {});
  /** One step back: the header arrow, the phone's back button, Esc. */
  const backRef = useRef<() => void>(() => {});

  const flowRef = useRef(flow);
  const dbRef = useRef<Db | null>(null);
  const bootRef = useRef<Boot | null>(null);
  const voiceRef = useRef<Lang>("en");
  const hostedDownRef = useRef(false);
  const run = useRef(0);
  const session = useRef<ListenSession | null>(null);
  const tapSession = useRef(false);
  const manualStop = useRef(false);
  const spaceHeld = useRef(false);
  const pressedAt = useRef(0);
  const micRef = useRef<HTMLButtonElement>(null);
  const speaker = useRef<Speaker | null>(null);
  const typeRef = useRef<HTMLInputElement>(null);
  const dockRef = useRef<HTMLElement>(null);
  /** Transcription time of the utterance being handled, set by the hosted recogniser. */
  const sttMs = useRef<number | undefined>(undefined);
  const detection = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (!db?.demo) return;
    feed.status = setPairing;
    feed.attach(voiceRef.current);
    return () => feed.detach();
  }, [db?.demo, feed]);
  useEffect(() => {
    const entry = entryRef.current;
    if (entryOpen && entry && !entry.open) {
      entry.showModal();
      typeRef.current?.focus();
    } else if (!entryOpen) entry?.close();
  }, [entryOpen]);
  const onTranscribed = useCallback((ms: number, detected?: string, processingMs?: number) => {
    detection.current = detected;
    feed.transcribed(processingMs);
    sttMs.current = ms;
  }, [feed]);

  const p = PACKS[uiLang];
  const t = p.ui;
  const voicePack = PACKS[voiceLang];

  useEffect(() => {
    let alive = true;
    (async () => {
      const today = todayIso();
      // Open her register immediately even if the network or installed voices are slow.
      await Promise.resolve();
      if (!alive) return;
      void browserVoices();
      const capabilities = fetch("/api/health", {signal:AbortSignal.timeout(5000)})
        .then((r) => (r.ok ? (r.json() as Promise<Caps>) : NO_CAPS))
        .catch(() => NO_CAPS);
      // Her language choice, from the last visit to this page.
      try {
        const saved = JSON.parse(appStorage().getItem(LANG_KEY) ?? (presenting() ? '{"ui":"hi","voice":"hi"}' : "{}")) as { ui?: unknown; voice?: unknown };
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
      let loaded: Db | null;
      try {
        loaded = loadDb();
        if (presenting() && !loaded?.demo) {
          loaded = seed(today);
          loaded.revision = newId();
          await saveDb(loaded);
          if (!alive) return;
        }
      }
      catch { setRecovery(true); return; }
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

      // A visit cut off by a call or a closed tab comes back where it stopped.
      const kept = keptDraft(today);
      if (kept && loaded && kept.revision === loaded.revision) {
        flowRef.current = kept.flow;
        setFlow(kept.flow);
        setLines(kept.lines);
        setHeard(kept.heard);
        setResumed(true);
        // The browser would put her back where she was scrolled; the notice and the card are at the top.
        requestAnimationFrame(() => window.scrollTo(0, 0));
      }
      const b: Boot = { today, caps:NO_CAPS, browserStt: browserSttSupported() };
      bootRef.current = b;
      dbRef.current = loaded;
      // Hosted voice only with a network; offline the phone's own voice speaks.
      speaker.current = createSpeaker(() => !!bootRef.current?.caps.tts && navigator.onLine, () => feed.failure("Hosted voice failed · using device fallback"));
      setBoot(b);
      setDb(loaded);
      const caps = await capabilities;
      if (alive && bootRef.current) {
        bootRef.current = {...bootRef.current,caps};
        setBoot(bootRef.current);
      }
    })();
    return () => {
      alive = false;
      speaker.current?.cancel();
      session.current?.cancel();
    };
  }, [feed]);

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
    const on = () => { setOnline(true); hostedDownRef.current=false; };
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

  const hasRegister = !!db;
  // The page leaves room for the dock at whatever height it is drawn.
  useEffect(() => {
    const dock = dockRef.current;
    if (!dock || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() =>
      document.documentElement.style.setProperty("--dock-h", `${Math.ceil(dock.getBoundingClientRect().height)}px`),
    );
    ro.observe(dock);
    return () => ro.disconnect();
  }, [hasRegister]);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const refresh = () => {
      const now = new Date();
      const today = todayIso(now);
      if (bootRef.current && bootRef.current.today !== today) {
        bootRef.current = {...bootRef.current,today};
        setBoot(bootRef.current);
      }
      clearTimeout(timer);
      timer = setTimeout(refresh, new Date(now.getFullYear(),now.getMonth(),now.getDate()+1).getTime()-now.getTime()+100);
    };
    refresh();
    document.addEventListener("visibilitychange",refresh);
    window.addEventListener("focus",refresh);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange",refresh);
      window.removeEventListener("focus",refresh);
    };
  }, []);

  // Keep the visit in progress on the phone after every turn; forget it once it is saved or dropped.
  useEffect(() => {
    if (!boot || !db) return;
    keepDraft((inVisit(flow) && flow.draft) || flow.work || flow.historyReturn ? { revision:db.revision, day: boot.today, at: Date.now(), flow, lines, heard } : null);
  }, [boot, db, flow, lines, heard]);

  // Offline with the listening model on the phone: load it now, in the
  // background, so her first sentence is not the one that waits for it.
  useEffect(() => {
    if (!online && whisperDownloaded() && whisperSupported()) void loadWhisper().catch(() => {});
  }, [online]);

  const sttMode = useCallback((): SttMode => {
    const b = bootRef.current;
    if (!b) return "none";
    if (b.caps.stt && navigator.onLine && !hostedDownRef.current && hostedSttSupported()) return "hosted";
    // No network: Whisper on the phone, if she has downloaded it.
    if ((!navigator.onLine || !b.browserStt) && whisperDownloaded() && whisperSupported()) return "local";
    return b.browserStt ? "browser" : "none";
  }, []);

  const setMicLevel = useCallback((level: number) => {
    micRef.current?.style.setProperty("--level", level.toFixed(2));
  }, []);

  const report = useCallback((err: unknown) => {
    const code = err instanceof SttError ? err.problem : "unsupported";
    if (code === "provider") hostedDownRef.current = true;
    // Keep any pending question visible in the typing fallback.
    setEditBp(false);
    setEntryOpen(true);
    feed.failure("Voice input · " + code + " · typing available");
    setProblem(code);
    setUi("idle");
  }, [feed]);

  /** One turn of the conversation, and every hands-free reply that follows it. */
  const handle = useCallback(
    async (first: string, mine: number, targetVisit?:string, voice = false, actionLabel?:string) => {
      if (!bootRef.current) return;
      setFailed(null);
      setPreview(false);
      let text = first;

      for (;;) {
        const current = dbRef.current;
        const b = bootRef.current;
        if (!current || !b) return;
        const state = flowRef.current;
        const lang = voiceRef.current;
        const heardBefore = heardRef.current;
        setHeard(actionLabel ?? text);
        setInterim("");
        setResumed(false);
        setJustLearned(null);
        setUi("thinking");

        const midVisit =
          state.phase === "confirming" || state.phase === "asking" || state.phase === "choosing" || state.phase === "cancelling";
        const stt = sttMs.current;
        sttMs.current = undefined;
        if (current.demo && text.trim()) feed.input(actionLabel ?? text,voice,voice ? stt : undefined,voice ? detection.current : undefined,!!actionLabel, voice ? heardByRef.current : undefined);
        detection.current = undefined;
        let provider: number | undefined;
        let checks: FieldKey[] | undefined;
        const understandFrom = performance.now();
        // Her own words, learned from her corrections, are put in first.
        const local = !!actionLabel || !!navCommand(text) || !!state.historyReturn || historyQuestion(text) || isRepeat(text) || !!state.work || !!targetVisit || (!midVisit && localRequest(text));
        if (!local && b.caps.llm && !navigator.onLine) feed.failure("Offline · using local rules");
        const own = local ? {text, used:[]} : applyLearned(text, learnedRef.current);
        if (own.used.length) {
          const next = markUsed(learnedRef.current, own.used);
          learnedRef.current = next;
          saveLearned(next);
        }
        const understood = await understand(own.text, {
          today: b.today,
          patients: current.patients,
          hint: state.work?.kind === "fill" ? state.work.field : state.phase === "asking" ? (state.pending ?? undefined) : undefined,
          nameKnown: midVisit && !!state.draft?.values.name,
          phase: state.phase,
          // Offline the model can't be reached: the rule reader answers alone, at once.
          onModel: ms => { provider = ms; },
          onFallback: () => { if (mine === run.current) feed.failure("Model unavailable · using local rules"); },
          useLlm: b.caps.llm && navigator.onLine && !local,
          lang,
        });
        if (mine !== run.current) return;
        const understandMs = Math.round(performance.now() - understandFrom);

        const out = step(state, understood, {
          onValidation: rejected => { checks = rejected; },
          today: b.today,
          patients: current.patients,
          visits: current.visits,
          attempts: current.attempts,
          targetVisit,
          now: Date.now(),
          newId,
          checkins: checkinsRef.current,
        });
        if (current.demo) feed.result(out,understood,understandMs,checks,current,provider);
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
        targetVisit = undefined;
        const next = out.saved ? addVisit(current,out.saved,out.newPatient) :
          out.closed ? closeReferral(current,out.closed.visitId,b.today) :
          out.change ? applyChange(current,out.change) : null;
        if (next) {
          next.revision = newId();
          writing.current = true;
          try {
            await saveDb(next);
          } catch {
            feed.saveFailed();
            setFailed({text});
            setUi("idle");
            return;
          } finally {
            writing.current = false;
          }
          if (current.demo) feed.saved(out,next,b.today);
          dbRef.current = next;
          setDb(next);
          if (out.saved) setLastSaved(out.saved);
          void playCue("saved");
        }
        flowRef.current = out.state;
        setFlow(out.state);
        setPreview(!!out.handover);
        if (mine !== run.current) return;
        if (out.nav) {
          navRef.current(out.nav);
          // A language, a sheet or the keyboard: the page under it stays as it was.
          if (!out.say.length && out.nav.to !== "back" && out.nav.to !== "registers") setHeard(heardBefore);
        }
        if (out.quiet) {
          quietRef.current = true;
          setQuiet(true);
          saveQuiet(true);
        }
        if (current.demo) feed.reply(out,lang);
        if (out.say.length) setLines(out.say);
        if (current.demo) setDecided({ heardBy: heardByRef.current, sttMs: stt, understandMs, heard: understood, values: out.saved ?? out.state.draft?.values ?? null });

        window.scrollTo({top:0});
        if (quietRef.current) {
          // Quiet mode: the reply is on screen; a buzz says there is something to read.
          const urgent = out.say.some((l) => l.tone === "alert");
          if (out.say.length) navigator.vibrate?.(urgent ? [250, 120, 250] : 120);
        } else {
          setUi("speaking");
          await speaker.current?.speakAll(out.say.map((l) => l.text[lang]),lang);
        }
        if (mine !== run.current) return;

        // The reply window: the mic opens by itself for six seconds.
        const mode = sttMode();
        if (manualStop.current || !voice || !out.listen || mode === "none") {
          setUi("idle");
          return;
        }
        heardByRef.current = mode;
        // The tone first, so it is not in the recording.
        await playCue("open");
        if (mine !== run.current) return;
        setUi("listening");
        const s = listen(mode, { lang: voiceRef.current, onInterim: setInterim, onLevel: setMicLevel, onRecording: active => { if (mine === run.current) { feed.recording(active); setUi(active ? "listening" : "thinking"); } }, onTranscribed });
        session.current = s;
        tapSession.current = true;
        s.autoStop({ silenceMs: 1400, waitMs: 6000 });
        try {
          const reply = await s.result;
          if (mine !== run.current) return;
          void playCue("close");
          if (!reply.trim()) {
            setInterim("");
            setUi("idle");
            return;
          }
          voice = true;
          text = reply;
        } catch (err) {
          if (mine === run.current) report(err);
          return;
        }
      }
    },
    [feed, onTranscribed, report, setMicLevel, sttMode],
  );

  /** Drop whatever is in flight and start a fresh turn. */
  const interrupt = useCallback(() => {
    if (session.current) feed.recording(false);
    setInterim("");
    run.current += 1;
    speaker.current?.cancel();
    session.current?.cancel();
    session.current = null;
    manualStop.current = false;
    pressedAt.current = 0;
    speaker.current?.unlock();
    unlockCues();
    setProblem(null);
    return run.current;
  }, [feed]);

  // Finish this turn without opening another microphone window after the reply.
  const finishMic = useCallback(() => {
    if (!session.current || manualStop.current) return;
    manualStop.current = true;
    pressedAt.current = 0;
    navigator.vibrate?.(20);
    session.current.stop();
    setUi("thinking");
  }, []);

  const pressMic = useCallback(() => {
    if (!bootRef.current || writing.current || ui === "thinking") return;
    window.scrollTo({top:0});
    // A second tap ends a hands-free recording.
    if (ui === "listening" && session.current) {
      finishMic();
      return;
    }
    const mine = interrupt();
    const mode = sttMode();
    heardByRef.current = mode;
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
    const s = listen(mode, { lang: voiceRef.current, onInterim: setInterim, onLevel: setMicLevel, onRecording: active => { if (mine === run.current) { feed.recording(active); setUi(active ? "listening" : "thinking"); } }, onTranscribed });
    session.current = s;
    s.result.then(
      (text) => {
        if (mine !== run.current) return;
        if (!text.trim()) {
          setInterim("");
          setUi("idle");
          return;
        }
        void playCue("close");
        void handle(text, mine, undefined, true);
      },
      (err) => {
        if (mine === run.current) report(err);
      },
    );
  }, [feed, finishMic, handle, interrupt, onTranscribed, report, setMicLevel, sttMode, ui]);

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
    const down = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === "Escape") {
        // A sheet closes itself on Esc.
        if (document.querySelector("dialog[open]")) return;
        if (ui === "listening" && session.current) {
          finishMic();
          return;
        }
        const el = e.target as HTMLElement | null;
        if (awayRef.current && !el?.closest("input, textarea, select, [contenteditable]")) backRef.current();
        return;
      }
      if (busyTarget(e)) return;
      if (e.key === " ") {
        e.preventDefault();
        if (!e.repeat && !spaceHeld.current) {
          spaceHeld.current = true;
          pressMic();
        }
      } else if (e.key === "/") {
        e.preventDefault();
        interrupt();
        setUi("idle");
        setEditBp(false);
        setEntryOpen(true);
      }
    };
    const up = (e: KeyboardEvent) => {
      if (e.key === " " && spaceHeld.current) {
        spaceHeld.current = false;
        releaseMic();
      }
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
    };
  }, [pressMic, releaseMic, interrupt, finishMic, ui]);

  const submitText = useCallback(
    (text: string,targetVisit?:string, actionLabel?:string) => {
      if (!text.trim() || !bootRef.current || writing.current) return;
      heardByRef.current = "typed";
      const mine = interrupt();
      // On a phone the reply is at the top of the page: put the keyboard away and go there.
      if (window.matchMedia("(max-width: 959px)").matches) {
        typeRef.current?.blur();
        window.scrollTo({ top: 0, behavior: "smooth" });
      }
      setEntryOpen(false);
      void handle(text.trim(), mine,targetVisit,false,actionLabel);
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
      const mine = run.current;
      setUi("speaking");
      void speaker.current?.speakAll([said[lang]], lang).then(() => {
        if (mine === run.current) setUi("idle");
      });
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
      feed.language(nextVoice);
      setProblem(null);
      setSheet(null);
      try {
        appStorage().setItem(LANG_KEY, JSON.stringify({ ui: nextUi, voice: nextVoice }));
      } catch {
        // Not saved: the choice still holds for this visit to the page.
      }
    },
    [feed, uiLang],
  );

  const reset = useCallback(async (demo:boolean) => {
    const b = bootRef.current;
    if (!b || (dbRef.current && !dbRef.current.demo)) return;
    interrupt();
    setDecided(null);
    if (writing.current) return;
    const fresh: Db = demo ? seed(b.today) : {patients:[],visits:[],seededOn:b.today,demo:false};
    fresh.revision = newId();
    writing.current = true;
    try { await saveDb(fresh); }
    catch { setFailed({demo}); return; }
    finally { writing.current = false; }
    setFailed(null);
    setJustLearned(null);
    setTyped("");
    setBpText("");
    setPreview(false);
    setSentAt(undefined);
    saveSetting({sentAt:undefined});
    if (dbRef.current?.demo) feed.reset();
    dbRef.current = fresh;
    setDb(fresh);
    flowRef.current = initialState();
    setFlow(flowRef.current);
    setLines([]);
    setHeard("");
    setLastSaved(null);
    setResumed(false);
    setUi("idle");
  }, [feed, interrupt]);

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

  /** Close every sheet over the page. */
  const closeSheets = useCallback(() => {
    setSheet(null);
    setMeOpen(false);
    setSheetPage(false);
    setEntryOpen(false);
  }, []);

  /** The home screen: greeting, today's work and the registers, nothing half-said. */
  const goHome = useCallback(() => {
    flowRef.current = initialState();
    setFlow(flowRef.current);
    setHeard("");
    setInterim("");
    setLines([]);
    setLastSaved(null);
    setDecided(null);
    setJustLearned(null);
    setTyped("");
    setBpText("");
    setPreview(false);
    setResumed(false);
    setRegOpen(false);
    window.scrollTo({ top: 0 });
  }, []);

  /** Where a spoken "go back", "रजिस्टर खोलो", "monthly report" or "हिंदी में" takes her. */
  const applyNav = useCallback(
    (nav: Nav) => {
      switch (nav.to) {
        case "back":
          goHome();
          return;
        case "registers":
          // A screen of its own: the last answer goes, the register opens at the tab she named.
          closeSheets();
          goHome();
          setRegOpen(true);
          if (nav.tab) setRegTab(nav.tab);
          setTimeout(() => document.querySelector(".register-access")?.scrollIntoView({ block: "start", behavior: "smooth" }), 80);
          return;
        case "page":
          closeSheets();
          setSheetPage(true);
          return;
        case "language":
          if (nav.lang) pickLanguage("app", nav.lang);
          else {
            closeSheets();
            setSheet("app");
          }
          return;
        case "me":
          closeSheets();
          if (!presenting()) setMeOpen(true);
          return;
        case "type":
          closeSheets();
          setEditBp(false);
          setEntryOpen(true);
          return;
        case "sound":
          quietRef.current = false;
          setQuiet(false);
          saveQuiet(false);
          return;
      }
    },
    [closeSheets, goHome, pickLanguage],
  );
  useEffect(() => {
    navRef.current = applyNav;
  }, [applyNav]);

  // Opened from a home-screen shortcut ("/?go=due"): that screen, once the register is open.
  const launched = useRef(false);
  useEffect(() => {
    if (!db || !boot || launched.current) return;
    launched.current = true;
    const go = new URLSearchParams(location.search).get("go");
    const nav: Nav | null =
      go === "registers" ? { to: "registers" } :
      go === "due" || go === "month" || go === "anc" ? { to: "registers", tab: go } :
      go === "type" ? { to: "type" } : null;
    if (!go) return;
    history.replaceState(history.state, "", location.pathname);
    // After the first paint, so the register is on the page to scroll to.
    if (nav) requestAnimationFrame(() => applyNav(nav));
  }, [applyNav, boot, db]);

  /** One step back. In a visit the conversation decides: a visit she has started dictating asks before it goes. */
  const back = useCallback(() => {
    const f = flowRef.current;
    if (inVisit(f) || f.work || f.historyReturn) {
      submitText("back", undefined, PACKS[uiLang].ui.back);
      return;
    }
    interrupt();
    setUi("idle");
    goHome();
  }, [goHome, interrupt, submitText, uiLang]);
  useEffect(() => {
    backRef.current = back;
  }, [back]);

  /**
   * The microphone inside a sheet. The sheet closes and Didi listens: "back"
   * was that step back; anything else is handled as if said on the page.
   */
  const sheetMic = useCallback(() => {
    if (!bootRef.current || writing.current) return;
    closeSheets();
    const mine = interrupt();
    const mode = sttMode();
    heardByRef.current = mode;
    if (mode === "none") {
      report(new SttError("unsupported"));
      return;
    }
    navigator.vibrate?.(20);
    tapSession.current = true;
    setInterim("");
    void playCue("open");
    setUi("listening");
    const s = listen(mode, { lang: voiceRef.current, onInterim: setInterim, onLevel: setMicLevel, onRecording: active => { if (mine === run.current) { feed.recording(active); setUi(active ? "listening" : "thinking"); } }, onTranscribed });
    session.current = s;
    s.autoStop({ silenceMs: 1600, waitMs: 8000 });
    s.result.then(
      (text) => {
        if (mine !== run.current) return;
        if (!text.trim() || navCommand(text)?.to === "back") {
          if (text.trim()) void playCue("close");
          setInterim("");
          setUi("idle");
          return;
        }
        void playCue("close");
        void handle(text, mine, undefined, true);
      },
      (err) => {
        if (mine === run.current) report(err);
      },
    );
  }, [closeSheets, feed, handle, interrupt, onTranscribed, report, setMicLevel, sttMode]);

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
  const correcting = flow.phase === "confirming" && lines.at(-1)?.text[uiLang] === p.say.whatChange;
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

  const flags = db && boot ? flaggedCheckins(checkins, db.visits, boot.today) : [];
  const unsent = db ? unsentCount(db, sentAt,boot?.today.slice(0,7)) : 0;
  // The weekly "How are you?": after a calm visit (no alert to deal with), once a week, unless she said not to.
  const daysSinceAsked = wellbeing?.lastAsked && boot ? Math.round((Date.parse(boot.today) - Date.parse(wellbeing.lastAsked)) / 86400_000) : Infinity;
  const showWellbeing = !!boot && saved && !!lastSaved && lastSaved.alerts.length === 0 && !wellbeing?.off && daysSinceAsked >= WELLBEING_DAYS;
  // Alerts get their own banner once the visit is saved, so they are not repeated in the conversation.
  const shownLines = alerts.length ? lines.filter((l) => !l.tone || l.tone === "plain") : lines;



  const w = words(uiLang);
  const copy = workerWords(uiLang);
  const micInSheet = (
    <button type="button" className="icon-btn sheet-mic" onClick={sheetMic} aria-label={copy.tap} title={copy.tap}>
      <MicIcon size={22} />
    </button>
  );
  const sharing = /^[A-F0-9]{10}$/.test(pairing) || pairing==="Sharing · Stop";
  const pairLabel = pairing.startsWith("Unavailable") ? w.retry : pairing==="Reconnecting…" ? w.retry+"…" : pairing==="Connecting…" ? "…" : pairing==="Sharing · Stop" ? copy.share : pairing;
  const active = inVisit(flow) || !!flow.work || !!flow.historyReturn;
  const openEntry = (bp = false) => {
    interrupt();
    setUi("idle");
    setEditBp(bp);
    setEntryOpen(true);
  };
  const home = !active && !saved && !lines.length && !heard && !interim;
  /** Anywhere but the plain home screen: the header shows Back, and the phone's back button comes here. */
  const away = active || saved || lines.length > 0 || !!heard || preview || regOpen;
  const awayRef = useRef(false);
  const pushed = useRef(false);
  const skipPop = useRef(false);
  /** Counts back presses, so a step back that leaves her away from home puts the entry back. */
  const [pops, setPops] = useState(0);
  useEffect(() => {
    awayRef.current = away;
    // The projector frame shares the observer's history: leave it alone.
    if (presenting()) return;
    if (away && !pushed.current) {
      history.pushState({ boldidi: "away" }, "");
      pushed.current = true;
    } else if (!away && pushed.current) {
      // Home by another way: take back the entry, so the phone's back button leaves the app next time.
      pushed.current = false;
      skipPop.current = true;
      history.back();
    }
  }, [away, pops]);
  useEffect(() => {
    if (presenting()) return;
    const onPop = () => {
      if (skipPop.current) {
        skipPop.current = false;
        return;
      }
      if (!pushed.current) return;
      pushed.current = false;
      backRef.current();
      setPops((n) => n + 1);
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);
  const saveError = copy.saveError;
  const problemMessage = problem && (["unsupported","language","provider","network"].includes(problem)
    ? p.notCaught+" "+t.typeLabel
    : problemText(t,problem,voiceLang));
  if (recovery || (boot && !db)) return <main className="work-panel work-start">
    <MarkIcon size={54}/><h1>{copy.choose}</h1>
    {recovery ? <p role="alert">{uiLang==="hi"?"रजिस्टर नहीं खुला। डेटा नहीं बदला गया।":"Cannot open the register. Existing data has been kept."}</p> :
      <div className="work-actions">
        <button onClick={()=>reset(true)}><strong>{copy.resume}</strong><span>{copy.practice}</span></button>
        <button onClick={()=>reset(false)}><strong>{w.own}</strong><span>{copy.own}</span></button>
      </div>}
    {failed && <p className="work-error" role="alert">{saveError}</p>}
  </main>;
  return (
    <div className="app worker">
      <header className="bar">
        <div className="bar-in">
          {away ? (
            <button type="button" className="back-pill" onClick={back}>
              <BackIcon />
              <span>{t.back}</span>
            </button>
          ) : (
            <div className="brand">
              <MarkIcon />
              <div>
                <p className="wordmark">{t.brand}</p>
              </div>
            </div>
          )}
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
          {!presenting() && <button type="button" className="me-pill" onClick={() => { interrupt(); setUi("idle"); setMeOpen(true); }} aria-label={profile.name ? `${t.me}: ${profile.name}` : t.me}>
            <span aria-hidden="true">{profile.name.trim().charAt(0).toUpperCase() || <PersonIcon />}</span>
          </button>}
        </div>
      </header>

      <main className="stage">
            {db?.demo && <details className="demo-options" data-sharing={!!pairing && !presenting() || undefined}>
              <summary>{w.demo}{pairing && !presenting() && " · "+pairLabel}</summary>
              <div>
              {!presenting() && <button className="pair-demo" type="button" disabled={pairing==="Connecting…"} onClick={()=>void feed.pair()}>
                {sharing || pairing==="Reconnecting…" ? copy.stop : copy.share}
              </button>}
              <button type="button" onClick={()=>{ if(window.confirm(t.reset+"?")) void reset(true); }}>{copy.reset}</button>
              </div>
                {decided && boot && shownLines.length > 0 && <Decided turn={decided} lang={uiLang} today={boot.today} />}
            </details>}

        <div className="col-speak">
          <section className="talk" aria-live="polite">
            {home ? <WorkerWelcome lang={uiLang} name={profile.name}/> : (
              <div className="turns">
                {(interim || heard) && (
                  <details className="turn turn-you" open={!!interim} key={heard}><summary>{t.youSaid}</summary>
                    <p className="said" lang={voiceLang}>
                      {interim || heard}
                    </p>
                  </details>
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
            {failed && <div role="alert" className="work-error work-actions">{saveError}
              <button onClick={()=>"demo" in failed?reset(failed.demo):submitText(failed.text)}>{w.retry}</button></div>}
            {!online && (
              <p className="offline" role="status">
                <i aria-hidden="true" />
                {whisperDownloaded() && whisperSupported() ? t.offlineReady : t.offline}
              </p>
            )}
            {justLearned && (
              <p className="learned-just" role="status">
                {t.learnedJust(justLearned.from, justLearned.to)}
              </p>
            )}
            {resumed && (
              <p className="notice notice-resumed" role="status">
                {t.resumed}
              </p>
            )}
            {problem && !entryOpen && (
              <p className="notice" role="status">
                {problemMessage}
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

          {db && boot && !active && !saved && <Worklist key={db.revision}
            day={{...db,today:boot.today,checkins}} lang={uiLang} submit={submitText}
            preview={preview} onClose={()=>setPreview(false)} />}
          {showWellbeing && boot && (
            <Wellbeing
              lang={uiLang}
              onDone={() => updateWellbeing({ lastAsked: boot.today })}
              onNever={() => updateWellbeing({ off: true, lastAsked: boot.today })}
            />
          )}

          {saved && <button className="next-house" onClick={()=>{interrupt();setUi("idle");goHome();}}>{w.start} →</button>}
          {answers.length > 0 && (
            <section className="big" aria-label={t.tapInstead}>

              {!correcting && <div className="big-grid" data-confirm={(!correcting && (flow.phase==="confirming" || flow.work?.kind==="confirm" || flow.phase==="cancelling")) || undefined} data-many={answers.length > 4 || undefined}>
                {answers.map((a) => (
                  <button key={a.text} type="button" className="big-btn" lang={uiLang} onClick={() => submitText(a.text,undefined,a.label)}>
                    {a.label}
                  </button>
                ))}
              </div>}
              {correcting && <button className="change-bp" onClick={()=>openEntry()}>{copy.edit} · {copy.type}</button>}
              {flow.phase==="confirming" && flow.draft?.values.bp && <button className="change-bp" onClick={()=>openEntry(true)}>{t.tryFixBp}</button>}
              {flow.pending==="weight" && <button className="change-bp" onClick={()=>openEntry()}>{p.field.weight} · {copy.type}</button>}
              {flow.pending==="bp" && <button className="change-bp" onClick={()=>openEntry(true)}>{p.field.bp} · {copy.type}</button>}
            </section>
          )}

          <section className="dock" ref={dockRef} aria-label={t.holdToSpeak}>
            <p className="status" role="status" data-ui={ui}>
              {ui==="idle" && (!active || correcting) ? copy.tap : statusText(ui, flow, t)}
            </p>
            <div className="dock-row">
              <button type="button" className="side type-action" onClick={()=>openEntry()}>
                <KeyboardIcon size={26}/><span>{copy.type}</span>
              </button>
              <button
                ref={micRef}
                type="button"
                className="mic"
                data-ui={ui}
                disabled={!boot || ui === "thinking"}
                aria-label={ui === "listening" ? t.stopListening : ui === "thinking" ? t.thinking : copy.tap}
                onClick={(e)=>{if(e.detail===0 && !pressedAt.current){pressMic();releaseMic();}}}
                onPointerDown={(e) => {
                  if (!e.isPrimary || e.button !== 0) return;
                  e.currentTarget.setPointerCapture(e.pointerId);
                  pressMic();
                }}
                onPointerUp={releaseMic}
                onPointerCancel={releaseMic}
                onContextMenu={(e) => e.preventDefault()}
              >
                <span className="mic-ring" aria-hidden="true" />
                {ui==="listening" ? <StopIcon size={36} /> : <MicIcon size={44} />}
              </button>
              {!lines.length ? <button type="button" className="side" onClick={()=>submitText("aaj ka kaam batao",undefined,w.work)}>
                <SpeakerIcon/><span>{w.work}</span>
              </button> : <button type="button" className="side" onClick={replay}>
                <SpeakerIcon />
                <span>{t.replay}</span>
              </button>}
            </div>
          </section>

          <dialog className="entry" ref={entryRef} onClose={()=>setEntryOpen(false)} aria-labelledby="entry-title">
            <div className="entry-head"><h2 id="entry-title">{editBp ? t.tryFixBp : t.typeLabel}</h2>
              <button onClick={()=>setEntryOpen(false)}>{t.close}</button>
            </div>
            {problem && <p role="alert">{problemMessage}</p>}
            {active && lines.length>0 && <p>{lines.at(-1)?.text[uiLang]}</p>}
            <form className="type" onSubmit={e=>{
              e.preventDefault();
              const answer=editBp?bpText:typed;
              if(!answer.trim())return;
              submitText(editBp?"BP "+answer:answer);
              if(editBp)setBpText(""); else setTyped("");
            }}>
              <div className="type-row">
                <input ref={typeRef} inputMode={flow.pending==="weight" && !editBp ? "decimal" : "text"} value={editBp?bpText:typed} lang={voiceLang} aria-label={editBp?p.field.bp:t.typeLabel}
                  placeholder={editBp?"___ / ___":active?copy.type:t.typePlaceholder} autoComplete="off"
                  onChange={e=>editBp?setBpText(e.target.value):setTyped(e.target.value)}/>
                <button type="submit" disabled={!(editBp?bpText:typed).trim() || !boot} aria-label={t.send}><SendIcon/></button>
              </div>
            </form>
            {db?.demo && !editBp && <details><summary>{t.tryTitle}</summary>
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
            </details>}
          </dialog>
        </div>

        <div className="col-record">
          {flow.draft && <VisitCard
            draft={flow.draft}
            asking={flow.phase === "asking" ? flow.pending : null}
            saved={saved}
            today={boot?.today ?? todayIso()}
            lang={uiLang}
            previousBp={previousBp}
            onSpeak={speakField}
          />}
          {flow.draft && active && flow.phase!=="cancelling" && <button type="button" className="discard" onClick={()=>submitText(voicePack.samples.cancel,undefined,t.tryCancel)}>{t.tryCancel}</button>}

          {db && boot && !active && <details className="register-access" open={regOpen} onToggle={e=>{const open=e.currentTarget.open;setRegOpen(open);if(open)e.currentTarget.scrollIntoView({block:"start"})}}>
            <summary><span>{t.registersTitle}</span><ChevronIcon/></summary>
            <Registers
              db={db}
              today={boot.today}
              newest={lastSaved?.id ?? null}
              lang={uiLang}
              voiceLang={voiceLang}
              flags={flags}
              unsent={unsent}
              onExport={() => setSheetPage(true)}
              makePdf={makePdf}
              tab={regTab}
              onTab={setRegTab}
            />
          </details>}
        </div>
      </main>

      {db && boot && (
        <RegisterSheet mic={micInSheet} open={sheetPage} db={db} today={boot.today} lang={uiLang} ashaName={profile.name} place={profile.place} unsent={unsent} onSent={markSent} onClose={() => setSheetPage(false)} makePdf={() => makePdf("anc")} />
      )}

      {db && boot && <PrintReport kind={printing} db={db} today={boot.today} lang={uiLang} ashaName={profile.name} place={profile.place} />}

      <MeSheet mic={micInSheet} open={meOpen} lang={uiLang} profile={profile} onProfile={onProfile} onLock={onLock} onRestored={onRestored} onLogOut={onLogOut} onClose={() => setMeOpen(false)} />

      <LanguageSheet
        mic={micInSheet}
        onVoice={()=>openSheet("voice")}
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
