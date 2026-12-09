import { isLang } from "@/lib/i18n/langs";
import { config, keyNotSet } from "@/lib/server/config";
import { rateLimited } from "@/lib/server/ratelimit";

export const dynamic = "force-dynamic";

const MAX_BYTES = 8 * 1024 * 1024;

/** Speech to text through ElevenLabs Scribe. The key stays on the server. */
export async function POST(request: Request) {
  const c = config();
  if (!c.elevenKey) return keyNotSet("ElevenLabs");
  const limited = rateLimited(request, "transcribe");
  if (limited) return limited;

  const incoming = await request.formData().catch(() => null);
  const audio = incoming?.get("audio");
  if (!(audio instanceof Blob) || audio.size === 0) {
    return Response.json({ error: "no_audio", message: "No audio received" }, { status: 400 });
  }
  if (audio.size > MAX_BYTES) {
    return Response.json({ error: "too_large", message: "Recording is too long" }, { status: 413 });
  }

  const form = new FormData();
  form.append("file", audio, audio.type.includes("mp4") ? "visit.mp4" : "visit.webm");
  form.append("model_id", c.sttModel);
  form.append("tag_audio_events", "false");
  // Hindi and English speech is usually mixed, so those are left to
  // auto-detect. Naming the other languages helps short replies like "ஆம்".
  const lang = incoming?.get("lang");
  const language = isLang(lang) && lang !== "hi" && lang !== "en" ? lang : c.sttLanguage;
  if (language) form.append("language_code", language);
  // Digits, not number words: "150", never "एक सौ पचास". Scribe v3 only.
  if (c.sttModel === "scribe_v3") form.append("numbers_format", "digits");

  try {
    const res = await fetch("https://api.elevenlabs.io/v1/speech-to-text", {
      method: "POST",
      headers: { "xi-api-key": c.elevenKey },
      body: form,
      signal: AbortSignal.timeout(20_000),
    });
    if (!res.ok) {
      const detail = (await res.text()).slice(0, 300);
      console.error("transcribe failed", res.status, detail);
      return Response.json({ error: "provider_error", status: res.status, message: detail }, { status: 502 });
    }
    const data = (await res.json()) as { text?: string; language_code?: string; language_probability?: number };
    return Response.json({
      text: (data.text ?? "").trim(),
      language: data.language_code ?? null,
      languageProbability: data.language_probability ?? null,
    });
  } catch (err) {
    console.error("transcribe error", err);
    return Response.json({ error: "provider_unreachable", message: "Speech service did not respond" }, { status: 504 });
  }
}
