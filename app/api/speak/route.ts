import { isLang, type Lang } from "@/lib/i18n/langs";
import { config, keyNotSet } from "@/lib/server/config";
import { rateLimited } from "@/lib/server/ratelimit";

export const dynamic = "force-dynamic";

const API = "https://api.elevenlabs.io";
let cachedVoice: string | null = null;

/** The fast models speak these. Every other Indian language needs Eleven v3. */
const FAST_LANGS: ReadonlySet<Lang> = new Set<Lang>(["en", "hi", "ta"]);

/** Use the configured voice, or pick the first premade female voice on the account. */
async function voiceId(key: string, configured: string): Promise<string | null> {
  if (configured) return configured;
  if (cachedVoice) return cachedVoice;
  const res = await fetch(`${API}/v2/voices?category=premade&gender=female&page_size=20`, {
    headers: { "xi-api-key": key },
    signal: AbortSignal.timeout(8_000),
  });
  if (!res.ok) return null;
  const data = (await res.json()) as { voices?: { voice_id?: string }[] };
  cachedVoice = data.voices?.find((v) => v.voice_id)?.voice_id ?? null;
  return cachedVoice;
}

/** Text to speech through ElevenLabs. Returns MP3 audio. */
export async function POST(request: Request) {
  const c = config();
  if (!c.elevenKey) return keyNotSet("ElevenLabs");
  const limited = rateLimited(request, "speak");
  if (limited) return limited;

  const body = (await request.json().catch(() => null)) as { text?: unknown; lang?: unknown } | null;
  const text = typeof body?.text === "string" ? body.text.trim() : "";
  const lang: Lang = isLang(body?.lang) ? body.lang : "hi";
  if (!text || text.length > 600) {
    return Response.json({ error: "bad_text", message: "Text is missing or too long" }, { status: 400 });
  }

  try {
    const voice = await voiceId(c.elevenKey, c.ttsVoice);
    if (!voice) {
      return Response.json({ error: "no_voice", message: "No voice available. Set ELEVENLABS_VOICE_ID." }, { status: 502 });
    }
    // flash_v2_5 speaks English, Hindi and Tamil; v3 covers the rest.
    // multilingual_v2 does not accept language_code; the others do.
    const model = FAST_LANGS.has(lang) ? c.ttsModel : "eleven_v3";
    const withLanguage = !model.includes("multilingual_v2");
    const res = await fetch(`${API}/v1/text-to-speech/${voice}?output_format=mp3_44100_128`, {
      method: "POST",
      headers: { "xi-api-key": c.elevenKey, "Content-Type": "application/json" },
      body: JSON.stringify({
        text,
        model_id: model,
        ...(withLanguage ? { language_code: lang } : {}),
        // Calm and slightly slower than normal.
        voice_settings: { stability: 0.6, similarity_boost: 0.75, speed: 0.9 },
      }),
      signal: AbortSignal.timeout(20_000),
    });
    if (!res.ok || !res.body) {
      const detail = (await res.text()).slice(0, 300);
      console.error("speak failed", res.status, detail);
      return Response.json({ error: "provider_error", status: res.status, message: detail }, { status: 502 });
    }
    return new Response(res.body, { headers: { "Content-Type": "audio/mpeg", "Cache-Control": "no-store" } });
  } catch (err) {
    console.error("speak error", err);
    return Response.json({ error: "provider_unreachable", message: "Voice service did not respond" }, { status: 504 });
  }
}
