// Short tones that say what happened without her looking at the screen:
// the mic opened, the mic closed, the visit was saved. Made with WebAudio, so
// there are no files to load and nothing to fetch.

export type Cue = "open" | "close" | "saved";

/** Notes in Hz and their start offsets in seconds. Rising means "your turn", falling means "got it". */
const NOTES: Record<Cue, [number, number][]> = {
  open: [
    [660, 0],
    [880, 0.08],
  ],
  close: [
    [880, 0],
    [660, 0.08],
  ],
  saved: [
    [523, 0],
    [659, 0.1],
    [784, 0.2],
  ],
};
const NOTE_S = 0.11;
/** Quiet: it should not compete with her voice or end up in the recording. */
const VOLUME = 0.12;

let ctx: AudioContext | null = null;

function context(): AudioContext | null {
  if (typeof window === "undefined" || !("AudioContext" in window)) return null;
  ctx ??= new AudioContext();
  return ctx;
}

/** Call from a tap handler, so the browser lets cues play later without one. */
export function unlockCues(): void {
  const c = context();
  if (c?.state === "suspended") void c.resume().catch(() => {});
}

/** Play a cue. Resolves when it has finished, so the mic can open after the tone. */
export async function playCue(cue: Cue): Promise<void> {
  const c = context();
  if (!c) return;
  // The first tap starts the context; give it a moment rather than skip the tone.
  if (c.state === "suspended") await Promise.race([c.resume().catch(() => {}), new Promise((r) => setTimeout(r, 150))]);
  if (c.state !== "running") return;
  const start = c.currentTime + 0.01;
  let end = start;
  for (const [freq, offset] of NOTES[cue]) {
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = "sine";
    osc.frequency.value = freq;
    const t = start + offset;
    // A soft attack and release, so the tone does not click.
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(VOLUME, t + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + NOTE_S);
    osc.connect(gain).connect(c.destination);
    osc.start(t);
    osc.stop(t + NOTE_S + 0.02);
    end = Math.max(end, t + NOTE_S);
  }
  await new Promise((resolve) => setTimeout(resolve, Math.ceil((end - c.currentTime) * 1000)));
}
