import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { isLang, LANG_INFO } from "@/lib/i18n/langs";
import { config, keyNotSet } from "@/lib/server/config";
import { rateLimited } from "@/lib/server/ratelimit";
import { SYMPTOM_CODES, type Extraction, type Intent } from "@/lib/types";

export const dynamic = "force-dynamic";

const Symptom = z.enum(SYMPTOM_CODES as [string, ...string[]]);

const Reading = z.object({
  intent: z.enum(["yes", "no", "skip", "cancel", "question", "unclear"]),
  name: z.string().nullable(),
  pregnancy_month: z.number().nullable(),
  bp_systolic: z.number().nullable(),
  bp_diastolic: z.number().nullable(),
  weight_kg: z.number().nullable(),
  symptoms: z.array(Symptom),
  denied_symptoms: z.array(Symptom),
  ifa_taken: z.boolean().nullable(),
  next_visit_date: z.string().nullable(),
  confidence: z.object({
    name: z.number(),
    month: z.number(),
    bp: z.number(),
    weight: z.number(),
    symptoms: z.number(),
    ifa: z.number(),
    next_visit: z.number(),
  }),
});

const SYSTEM = `You read what an ASHA, a community health worker in rural India, has just said into a voice register after an antenatal home visit, and you return the register fields.

She may speak any major Indian language: Hindi, Bengali, Marathi, Telugu, Tamil, Gujarati, Kannada, Malayalam, Punjabi or English, or a dialect such as Bhojpuri, usually mixed with English medical words. The message names the language she chose, but trust what she actually says. The text comes from speech recognition, so it can be in that language's script, in Latin script, or both, and words are often misrecognised: "bipi", "बीपी", "বিপি" or "பிபி" is BP, "sujan" or "सूजन" is swelling, "vajan" or "wajan" is weight, "mahina", "মাস" or "மாதம்" is the month of pregnancy, "iron ki goli" is the IFA tablet. Mixed-language sentences are normal input.

A wrong number here can hide a woman with dangerously high blood pressure, so accuracy matters more than completeness:
- Return a field only if she said it in this utterance. Use null for anything she did not mention. Never infer a value or carry one over.
- Convert spoken numbers to digits: "dedh sau" is 150, "one fifty by ninety five" is 150 over 95, "saatva mahina" is month 7.
- Resolve relative dates ("agle mangalvar", "15 din baad", "kal") against today's date, given in the message, and return YYYY-MM-DD. A named weekday means its next occurrence after today.
- Report what was said even when it is implausible, and lower the confidence. Do not repair a strange number into a likely one; the app asks her again.
- symptoms lists only what she says the woman has. denied_symptoms lists what she explicitly says is absent.
- ifa_taken is true when the woman is taking her iron tablets, false when she is not or has stopped.
- If the name matches one of the women listed in the message, in any script, return it exactly as the list spells it in Devanagari. Otherwise return the name as spoken.

confidence is 0 to 1 for each field you return and 0 for each field you leave empty. Lower it when the words are garbled, when two readings are possible, or when a number is unusual for its field.

intent describes the whole utterance, given the conversation state in the message. The examples are Hindi; read the same meanings in whichever language she speaks:
- "yes": she confirms what was read back ("haan", "sahi", "theek hai").
- "no": she rejects or corrects it ("nahi", "galat", "nahi, BP 140 by 90"). Still return the corrected fields.
- "skip": she does not know or wants to answer later ("pata nahi", "baad mein").
- "cancel": she wants to discard this visit ("radd karo").
- "question": she is asking about her own records ("kal kiske ghar jaana hai?").
- "unclear": none of these, including a plain statement of visit details.

When the state says she was asked for one specific field, read a bare answer as that field: "120 80" after the BP question is a blood pressure.`;

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

interface Body {
  text?: unknown;
  today?: unknown;
  phase?: unknown;
  pending?: unknown;
  patients?: unknown;
  lang?: unknown;
}

/** Field extraction with Claude. The rule parser on the client is the fallback and the cross-check. */
export async function POST(request: Request) {
  const c = config();
  if (!c.anthropicKey) return keyNotSet("Anthropic");
  const limited = rateLimited(request, "extract");
  if (limited) return limited;

  const body = (await request.json().catch(() => null)) as Body | null;
  const text = typeof body?.text === "string" ? body.text.trim().slice(0, 1200) : "";
  const today = typeof body?.today === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.today) ? body.today : "";
  if (!text || !today) {
    return Response.json({ error: "bad_request", message: "text and today are required" }, { status: 400 });
  }
  const phase = typeof body?.phase === "string" ? body.phase : "idle";
  const pending = typeof body?.pending === "string" ? body.pending : "none";
  const patients = Array.isArray(body?.patients)
    ? body.patients
        .slice(0, 60)
        .map((p) => (p && typeof p === "object" ? `${String((p as { name?: unknown }).name ?? "")} (${String((p as { nameEn?: unknown }).nameEn ?? "")})` : ""))
        .filter(Boolean)
    : [];
  const weekday = WEEKDAYS[new Date(`${today}T00:00:00Z`).getUTCDay()];
  const language = isLang(body?.lang) ? LANG_INFO[body.lang].english : "Hindi";

  const client = new Anthropic({ apiKey: c.anthropicKey, timeout: 15_000, maxRetries: 1 });
  try {
    const message = await client.beta.messages.parse({
      model: c.anthropicModel,
      max_tokens: 16000,
      // If the model declines for policy reasons, the API retries on its default fallback.
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      // The instructions never change, so they are cached: later turns read them
      // at a tenth of the input price and start answering sooner. The message
      // below carries everything that varies.
      system: [{ type: "text", text: SYSTEM, cache_control: { type: "ephemeral" } }],
      messages: [
        {
          role: "user",
          content: [
            `Today: ${today} (${weekday})`,
            `Language she chose: ${language}`,
            `Conversation state: ${phase}. Field she was asked for: ${pending}.`,
            `Women in her register: ${patients.join("; ") || "none listed"}`,
            `<utterance>${text}</utterance>`,
          ].join("\n"),
        },
      ],
      output_config: { effort: "low", format: betaZodOutputFormat(Reading) },
    });

    // Real token counts per turn, for the cost-per-visit estimate.
    const u = message.usage;
    console.info("[bol-didi] extract usage", {
      model: message.model,
      input: u.input_tokens,
      cacheRead: u.cache_read_input_tokens ?? 0,
      cacheWrite: u.cache_creation_input_tokens ?? 0,
      output: u.output_tokens,
    });

    if (message.stop_reason === "refusal" || !message.parsed_output) {
      console.error("extract: no parsed output", message.stop_reason);
      return Response.json({ error: "no_output", message: "The model returned no reading" }, { status: 502 });
    }
    const r = message.parsed_output;
    const extraction: Extraction = { confidence: {} };
    if (r.name?.trim()) {
      extraction.name = r.name.trim();
      extraction.confidence.name = r.confidence.name;
    }
    if (r.pregnancy_month !== null) {
      extraction.month = r.pregnancy_month;
      extraction.confidence.month = r.confidence.month;
    }
    if (r.bp_systolic !== null && r.bp_diastolic !== null) {
      extraction.bp = { sys: Math.round(r.bp_systolic), dia: Math.round(r.bp_diastolic) };
      extraction.confidence.bp = r.confidence.bp;
    }
    if (r.weight_kg !== null) {
      extraction.weight = r.weight_kg;
      extraction.confidence.weight = r.confidence.weight;
    }
    if (r.symptoms.length) extraction.symptoms = r.symptoms as Extraction["symptoms"];
    if (r.denied_symptoms.length) extraction.notSymptoms = r.denied_symptoms as Extraction["notSymptoms"];
    if (r.symptoms.length || r.denied_symptoms.length) extraction.confidence.symptoms = r.confidence.symptoms;
    if (r.ifa_taken !== null) {
      extraction.ifa = r.ifa_taken;
      extraction.confidence.ifa = r.confidence.ifa;
    }
    if (r.next_visit_date && /^\d{4}-\d{2}-\d{2}$/.test(r.next_visit_date)) {
      extraction.nextVisit = r.next_visit_date;
      extraction.confidence.nextVisit = r.confidence.next_visit;
    }
    return Response.json({ intent: r.intent as Intent, extraction, model: message.model });
  } catch (err) {
    if (err instanceof Anthropic.AuthenticationError) {
      return Response.json({ error: "bad_key", message: "Anthropic key was rejected" }, { status: 502 });
    }
    if (err instanceof Anthropic.RateLimitError) {
      return Response.json({ error: "rate_limited", message: "Model is rate limited" }, { status: 429 });
    }
    if (err instanceof Anthropic.APIConnectionError) {
      return Response.json({ error: "provider_unreachable", message: "Model did not respond in time" }, { status: 504 });
    }
    if (err instanceof Anthropic.APIError) {
      console.error("extract failed", err.status, err.message);
      return Response.json({ error: "provider_error", status: err.status, message: err.message.slice(0, 300) }, { status: 502 });
    }
    console.error("extract error", err);
    return Response.json({ error: "server_error", message: "Could not read the utterance" }, { status: 500 });
  }
}
