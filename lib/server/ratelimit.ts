// A small per-address limit on the routes that spend provider credits. It is
// kept in memory, so on a serverless host each running instance counts on its
// own: it stops one person or script from draining the keys, but it is not a
// hard global cap. Over the limit, the client falls back to the browser
// engines and the rule parser, so a visit still completes.

/** Requests per address per route in one window. A spoken visit needs about a dozen speak calls a minute. */
const LIMIT = Number(process.env.RATE_LIMIT_PER_MINUTE) || 60;
const WINDOW_MS = 60_000;
/** Forget old addresses so the map cannot grow without bound. */
const MAX_TRACKED = 5_000;

const hits = new Map<string, { count: number; since: number }>();

function clientAddress(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0].trim();
  return request.headers.get("x-real-ip") ?? "local";
}

/** Null when the request may go ahead; otherwise the 429 reply to send. */
export function rateLimited(request: Request, route: string): Response | null {
  const now = Date.now();
  const id = `${route}:${clientAddress(request)}`;
  const entry = hits.get(id);

  if (!entry || now - entry.since >= WINDOW_MS) {
    if (hits.size >= MAX_TRACKED) {
      for (const [k, v] of hits) if (now - v.since >= WINDOW_MS) hits.delete(k);
      if (hits.size >= MAX_TRACKED) hits.clear();
    }
    hits.set(id, { count: 1, since: now });
    return null;
  }

  entry.count += 1;
  if (entry.count <= LIMIT) return null;
  const retry = Math.ceil((entry.since + WINDOW_MS - now) / 1000);
  return Response.json(
    { error: "rate_limited", message: "Too many requests, try again shortly" },
    { status: 429, headers: { "Retry-After": String(retry) } },
  );
}
