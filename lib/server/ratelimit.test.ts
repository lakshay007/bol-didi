import { describe, expect, it } from "vitest";
import { rateLimited } from "./ratelimit";

const from = (ip: string) => new Request("http://localhost/api/speak", { method: "POST", headers: { "x-forwarded-for": `${ip}, 10.0.0.1` } });

describe("rate limit", () => {
  it("lets 60 requests a minute through, then answers 429", () => {
    for (let i = 0; i < 60; i++) expect(rateLimited(from("1.1.1.1"), "speak")).toBeNull();
    const res = rateLimited(from("1.1.1.1"), "speak");
    expect(res?.status).toBe(429);
    expect(Number(res?.headers.get("Retry-After"))).toBeGreaterThan(0);
  });

  it("counts each address and each route on its own", () => {
    for (let i = 0; i < 61; i++) rateLimited(from("2.2.2.2"), "speak");
    expect(rateLimited(from("3.3.3.3"), "speak")).toBeNull();
    expect(rateLimited(from("2.2.2.2"), "extract")).toBeNull();
  });
});
