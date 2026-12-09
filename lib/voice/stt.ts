// Listening. Two engines behind one interface:
//   browser: the Web Speech API in Chrome, which needs no key
//   hosted:  a recording sent to our server, which forwards it to ElevenLabs

import { LANG_INFO, type Lang } from "../i18n/langs";

export type SttMode = "hosted" | "browser" | "none";

/** "language": the browser's recogniser has no model for the chosen language. */
export type SttProblem = "blocked" | "no-mic" | "network" | "unsupported" | "provider" | "language";

export class SttError extends Error {
  constructor(public problem: SttProblem, detail = "") {
    super(detail || problem);
    this.name = "SttError";
  }
}

export interface ListenSession {
  /** Finish now and deliver what was heard. */
  stop(): void;
  /** Throw the recording away. */
  cancel(): void;
  /**
   * Finish by itself: after `silenceMs` of quiet once she has spoken, or after
   * `waitMs` if she says nothing at all.
   */
  autoStop(opts: { silenceMs: number; waitMs: number }): void;
  /** The transcript. Empty when nothing was said. */
  result: Promise<string>;
}

export interface ListenOptions {
  /** The language she is speaking. */
  lang: Lang;
  onInterim?: (text: string) => void;
  /** 0 to 1, for the mic animation. */
  onLevel?: (level: number) => void;
  /** Hosted only: how long the upload and transcription took, in ms. */
  onTranscribed?: (ms: number) => void;
}

// --- Browser engine -------------------------------------------------------

interface RecognitionResult {
  isFinal: boolean;
  0: { transcript: string };
}
interface RecognitionEvent {
  resultIndex: number;
  results: ArrayLike<RecognitionResult>;
}
interface Recognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((e: RecognitionEvent) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}
type RecognitionCtor = new () => Recognition;

function recognitionCtor(): RecognitionCtor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export function browserSttSupported(): boolean {
  return recognitionCtor() !== null;
}

const FATAL = new Set(["not-allowed", "service-not-allowed", "audio-capture", "network", "language-not-supported"]);

function problemOf(code: string): SttProblem {
  if (code === "not-allowed" || code === "service-not-allowed") return "blocked";
  if (code === "audio-capture") return "no-mic";
  if (code === "network") return "network";
  if (code === "language-not-supported") return "language";
  return "unsupported";
}

function listenBrowser(opts: ListenOptions): ListenSession {
  const Ctor = recognitionCtor()!;
  // Android Chrome repeats itself in continuous mode, so there we take one
  // phrase at a time and restart while she is still holding the button.
  const oneAtATime = /Android/i.test(navigator.userAgent);

  let rec: Recognition | null = null;
  let finals = "";
  let interim = "";
  let stopped = false;
  let cancelled = false;
  let auto = false;
  let silenceMs = 0;
  let fatal = "";
  let restarts = 0;
  let silenceTimer: ReturnType<typeof setTimeout> | undefined;
  let waitTimer: ReturnType<typeof setTimeout> | undefined;
  let settle!: (text: string) => void;
  let fail!: (err: Error) => void;
  const result = new Promise<string>((resolve, reject) => {
    settle = resolve;
    fail = reject;
  });

  const finish = () => {
    clearTimeout(silenceTimer);
    clearTimeout(waitTimer);
    if (cancelled) return settle("");
    const text = `${finals} ${interim}`.trim();
    if (!text && fatal) return fail(new SttError(problemOf(fatal), fatal));
    settle(text);
  };

  const stop = () => {
    if (stopped || cancelled) return;
    stopped = true;
    try {
      rec?.stop();
    } catch {
      finish();
    }
  };

  const armSilence = () => {
    if (!auto || !silenceMs) return;
    clearTimeout(silenceTimer);
    silenceTimer = setTimeout(stop, silenceMs);
  };

  const start = () => {
    rec = new Ctor();
    rec.lang = LANG_INFO[opts.lang].stt;
    rec.interimResults = true;
    rec.continuous = !oneAtATime;
    rec.maxAlternatives = 1;
    // Offline, ask for recognition on the phone itself where the browser can
    // do it (newer Chrome); elsewhere the engine reports "network" and the
    // typing box and tap answers take over.
    if (!navigator.onLine && "processLocally" in rec) (rec as Recognition & { processLocally: boolean }).processLocally = true;
    rec.onresult = (e) => {
      interim = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        if (r.isFinal) finals = `${finals} ${r[0].transcript}`.trim();
        else interim += r[0].transcript;
      }
      opts.onInterim?.(`${finals} ${interim}`.trim());
      clearTimeout(waitTimer);
      armSilence();
    };
    rec.onerror = (e) => {
      if (FATAL.has(e.error)) fatal = e.error;
    };
    rec.onend = () => {
      // The engine gave up on its own while she is still holding the button.
      if (!stopped && !cancelled && !auto && !fatal && restarts < 20) {
        restarts += 1;
        if (interim) finals = `${finals} ${interim}`.trim();
        interim = "";
        try {
          start();
          return;
        } catch {
          // fall through and deliver what we have
        }
      }
      finish();
    };
    rec.start();
  };

  try {
    start();
  } catch (err) {
    fail(new SttError("unsupported", String(err)));
  }

  return {
    stop,
    cancel() {
      cancelled = true;
      try {
        rec?.abort();
      } catch {
        finish();
      }
    },
    autoStop(o) {
      auto = true;
      silenceMs = o.silenceMs;
      if (finals || interim) armSilence();
      else waitTimer = setTimeout(stop, o.waitMs);
    },
    result,
  };
}

// --- Hosted engine --------------------------------------------------------

function recorderMime(): string {
  const candidates = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"];
  return candidates.find((m) => typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(m)) ?? "";
}

export function hostedSttSupported(): boolean {
  return typeof navigator !== "undefined" && !!navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== "undefined";
}

function listenHosted(opts: ListenOptions): ListenSession {
  let recorder: MediaRecorder | null = null;
  let stream: MediaStream | null = null;
  let audioCtx: AudioContext | null = null;
  let meter: ReturnType<typeof setInterval> | undefined;
  let stopped = false;
  let cancelled = false;
  let auto: { silenceMs: number; waitMs: number; since: number } | null = null;
  let spoke = false;
  let lastLoud = 0;

  const cleanup = () => {
    clearInterval(meter);
    stream?.getTracks().forEach((t) => t.stop());
    audioCtx?.close().catch(() => {});
    opts.onLevel?.(0);
  };

  const stop = () => {
    stopped = true;
    if (recorder && recorder.state !== "inactive") recorder.stop();
  };

  const result = (async () => {
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
    } catch (err) {
      const name = (err as { name?: string }).name ?? "";
      throw new SttError(name === "NotFoundError" ? "no-mic" : "blocked", name);
    }
    if (cancelled) {
      cleanup();
      return "";
    }

    const chunks: Blob[] = [];
    const mime = recorderMime();
    recorder = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
    recorder.ondataavailable = (e) => {
      if (e.data.size) chunks.push(e.data);
    };
    const ended = new Promise<void>((resolve) => {
      recorder!.onstop = () => resolve();
    });
    const startedAt = performance.now();
    recorder.start();

    // A small energy meter: drives the mic animation and decides when she has
    // finished speaking in a hands-free reply window.
    audioCtx = new AudioContext();
    const analyser = audioCtx.createAnalyser();
    analyser.fftSize = 1024;
    audioCtx.createMediaStreamSource(stream).connect(analyser);
    const samples = new Float32Array(analyser.fftSize);
    let floor = 0.01;
    meter = setInterval(() => {
      analyser.getFloatTimeDomainData(samples);
      let sum = 0;
      for (const s of samples) sum += s * s;
      const rms = Math.sqrt(sum / samples.length);
      const now = performance.now();
      if (now - startedAt < 250) floor = Math.max(floor, rms);
      const loud = rms > Math.max(0.02, floor * 2.2);
      if (loud) {
        spoke = true;
        lastLoud = now;
      }
      opts.onLevel?.(Math.min(1, rms * 8));
      if (auto) {
        if (spoke && now - lastLoud > auto.silenceMs) stop();
        else if (!spoke && now - auto.since > auto.waitMs) stop();
      }
    }, 60);

    if (stopped) stop();
    await ended;
    const heldMs = performance.now() - startedAt;
    cleanup();

    if (cancelled) return "";
    if (auto && !spoke) return ""; // nobody answered: do not upload silence
    const blob = new Blob(chunks, { type: recorder.mimeType || mime || "audio/webm" });
    if (heldMs < 350 || blob.size < 1500) return "";

    const form = new FormData();
    form.append("audio", blob);
    form.append("lang", opts.lang);
    let res: Response;
    const sentAt = performance.now();
    try {
      res = await fetch("/api/transcribe", { method: "POST", body: form });
    } catch {
      throw new SttError("network");
    }
    if (!res.ok) throw new SttError("provider", `transcribe ${res.status}`);
    const data = (await res.json()) as { text?: string };
    opts.onTranscribed?.(Math.round(performance.now() - sentAt));
    return (data.text ?? "").trim();
  })();

  return {
    stop,
    cancel() {
      cancelled = true;
      stop();
    },
    autoStop(o) {
      auto = { ...o, since: performance.now() };
    },
    result,
  };
}

/** Start listening with the given engine. */
export function listen(mode: SttMode, opts: ListenOptions): ListenSession {
  if (mode === "hosted") return listenHosted(opts);
  if (mode === "browser") return listenBrowser(opts);
  return {
    stop() {},
    cancel() {},
    autoStop() {},
    result: Promise.reject(new SttError("unsupported")),
  };
}
