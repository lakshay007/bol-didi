/*
  The lock on her records. An ASHA's phone is usually the family's phone:
  the women's names, BP readings and danger signs must not be readable by
  whoever picks it up. With a PIN set, every protected key below is kept
  encrypted (AES-GCM, key derived from the PIN with PBKDF2) in one record,
  "boldidi.vault". While unlocked the values live in memory; every write is
  encrypted and stored at once. Without a PIN (she chose "skip for now") the
  values are stored as they were before, in plain local storage.

  Settings (language, theme, text size) and her own profile stay plain: the
  lock screen needs them to greet her in her language before she unlocks.
*/

export const PROTECTED = ["boldidi.v3", "boldidi.v2", "boldidi.draft", "boldidi.words", "boldidi.checkins"] as const;
const VAULT_KEY = "boldidi.vault";
const FAIL_KEY = "boldidi.pinfail";
const ITERATIONS = 210_000;

export type VaultMode = "plain" | "locked" | "open";

interface Sealed {
  v: 1;
  salt: string;
  iv: string;
  ct: string;
}

const isProtected = (k: string) => (PROTECTED as readonly string[]).includes(k);

const b64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

async function deriveKey(pin: string, salt: Uint8Array): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(pin), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", hash: "SHA-256", salt: salt as BufferSource, iterations: ITERATIONS },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

export async function seal(key: CryptoKey, salt: Uint8Array, plain: string): Promise<Sealed> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, new TextEncoder().encode(plain)));
  return { v: 1, salt: b64(salt), iv: b64(iv), ct: b64(ct) };
}

/** Open a sealed record with a PIN. Throws on a wrong PIN (the cipher's check fails). */
export async function openSealed(sealed: Sealed, pin: string): Promise<{ plain: string; key: CryptoKey; salt: Uint8Array }> {
  const salt = unb64(sealed.salt);
  const key = await deriveKey(pin, salt);
  const buf = await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(sealed.iv) as BufferSource }, key, unb64(sealed.ct) as BufferSource);
  return { plain: new TextDecoder().decode(buf), key, salt };
}

export function isSealed(x: unknown): x is Sealed {
  const s = x as Sealed;
  return !!s && s.v === 1 && typeof s.salt === "string" && typeof s.iv === "string" && typeof s.ct === "string";
}

/** Minimal storage the vault needs; window.localStorage in the app, a Map in tests. */
export interface KeyValue {
  getItem(k: string): string | null;
  setItem(k: string, v: string): void;
  removeItem(k: string): void;
}

export class Vault {
  private mode: VaultMode = "plain";
  private key: CryptoKey | null = null;
  private salt: Uint8Array | null = null;
  private cache = new Map<string, string>();
  private writing: Promise<void> = Promise.resolve();

  constructor(private store: () => KeyValue | null) {
    this.refresh();
  }

  /** Re-read whether a PIN is set (another tab may have changed it). */
  refresh(): VaultMode {
    if (this.mode === "open") return this.mode;
    this.mode = this.store()?.getItem(VAULT_KEY) ? "locked" : "plain";
    return this.mode;
  }

  get state(): VaultMode {
    return this.mode;
  }

  get hasPin(): boolean {
    return this.mode !== "plain";
  }

  getItem(k: string): string | null {
    const s = this.store();
    if (!s) return null;
    if (!isProtected(k) || this.mode === "plain") return s.getItem(k);
    return this.mode === "open" ? (this.cache.get(k) ?? null) : null;
  }

  setItem(k: string, v: string): void {
    const s = this.store();
    if (!s) return;
    if (!isProtected(k) || this.mode === "plain") return s.setItem(k, v);
    if (this.mode !== "open") return;
    this.cache.set(k, v);
    this.persist();
  }

  removeItem(k: string): void {
    const s = this.store();
    if (!s) return;
    if (!isProtected(k) || this.mode === "plain") return s.removeItem(k);
    if (this.mode !== "open") return;
    this.cache.delete(k);
    this.persist();
  }

  private persist(): void {
    const key = this.key;
    const salt = this.salt;
    if (!key || !salt) return;
    const plain = JSON.stringify(Object.fromEntries(this.cache));
    // Writes are chained so an older one never lands after a newer one.
    this.writing = this.writing.then(async () => {
      const sealed = await seal(key, salt, plain);
      try {
        this.store()?.setItem(VAULT_KEY, JSON.stringify(sealed));
      } catch {
        // Storage full: the last good copy stays.
      }
    });
  }

  /** Wait until every write so far is stored. */
  flush(): Promise<void> {
    return this.writing;
  }

  /** Seconds she has to wait before the next try, after too many wrong PINs. */
  waitSeconds(now = Date.now()): number {
    try {
      const f = JSON.parse(this.store()?.getItem(FAIL_KEY) ?? "{}") as { until?: number };
      return f.until && f.until > now ? Math.ceil((f.until - now) / 1000) : 0;
    } catch {
      return 0;
    }
  }

  private failed(now: number): void {
    const s = this.store();
    if (!s) return;
    let count = 0;
    try {
      count = (JSON.parse(s.getItem(FAIL_KEY) ?? "{}") as { count?: number }).count ?? 0;
    } catch {
      count = 0;
    }
    count += 1;
    // Five tries free; then 30 seconds; from ten on, five minutes. Never a wipe.
    const until = count >= 10 ? now + 300_000 : count >= 5 && count % 5 === 0 ? now + 30_000 : undefined;
    s.setItem(FAIL_KEY, JSON.stringify({ count, until }));
  }

  /** Open with her PIN. False on a wrong PIN or while she must wait. */
  async unlock(pin: string, now = Date.now()): Promise<boolean> {
    const s = this.store();
    if (!s || this.mode !== "locked" || this.waitSeconds(now) > 0) return false;
    try {
      const sealed = JSON.parse(s.getItem(VAULT_KEY) ?? "null") as unknown;
      if (!isSealed(sealed)) return false;
      const { plain, key, salt } = await openSealed(sealed, pin);
      this.cache = new Map(Object.entries(JSON.parse(plain) as Record<string, string>));
      this.key = key;
      this.salt = salt;
      this.mode = "open";
      s.removeItem(FAIL_KEY);
      return true;
    } catch {
      this.failed(now);
      return false;
    }
  }

  /** Set or change the PIN. Plain records are moved into the vault and removed from plain storage. */
  async setPin(pin: string): Promise<void> {
    const s = this.store();
    if (!s || this.mode === "locked") return;
    if (this.mode === "plain") {
      this.cache = new Map();
      for (const k of PROTECTED) {
        const v = s.getItem(k);
        if (v !== null) this.cache.set(k, v);
      }
    }
    this.salt = crypto.getRandomValues(new Uint8Array(16));
    this.key = await deriveKey(pin, this.salt);
    this.mode = "open";
    this.persist();
    await this.flush();
    for (const k of PROTECTED) s.removeItem(k);
  }

  /** Turn the PIN off: records go back to plain storage. Only while open. */
  async removePin(): Promise<void> {
    const s = this.store();
    if (!s || this.mode !== "open") return;
    await this.flush();
    for (const [k, v] of this.cache) s.setItem(k, v);
    s.removeItem(VAULT_KEY);
    this.cache = new Map();
    this.key = null;
    this.salt = null;
    this.mode = "plain";
  }

  /** Close: the key and the records leave memory. */
  async lock(): Promise<void> {
    if (this.mode !== "open") return;
    await this.flush();
    this.cache = new Map();
    this.key = null;
    this.salt = null;
    this.mode = "locked";
  }

  /** Forgot PIN: erase the records on this phone. */
  erase(): void {
    const s = this.store();
    if (!s) return;
    s.removeItem(VAULT_KEY);
    s.removeItem(FAIL_KEY);
    for (const k of PROTECTED) s.removeItem(k);
    this.cache = new Map();
    this.key = null;
    this.salt = null;
    this.mode = "plain";
  }

  /** Every protected value, for a backup. Sealed with her PIN when one is set. */
  async exportCopy(): Promise<string> {
    const s = this.store();
    if (!s) return "{}";
    if (this.mode === "open") {
      await this.flush();
      return JSON.stringify({ app: "bol-didi", v: 1, sealed: JSON.parse(s.getItem(VAULT_KEY) ?? "null") });
    }
    const plain: Record<string, string> = {};
    for (const k of PROTECTED) {
      const v = s.getItem(k);
      if (v !== null) plain[k] = v;
    }
    return JSON.stringify({ app: "bol-didi", v: 1, plain });
  }

  /** Whether a backup file needs the PIN it was saved with. Null if it isn't a Bol Didi copy. */
  static copyKind(text: string): "sealed" | "plain" | null {
    try {
      const c = JSON.parse(text) as { app?: string; sealed?: unknown; plain?: unknown };
      if (c.app !== "bol-didi") return null;
      if (isSealed(c.sealed)) return "sealed";
      return c.plain && typeof c.plain === "object" ? "plain" : null;
    } catch {
      return null;
    }
  }

  /** Bring a backup back, replacing the records here. Throws on a wrong PIN or a bad file. */
  async importCopy(text: string, pin?: string): Promise<void> {
    const c = JSON.parse(text) as { sealed?: Sealed; plain?: Record<string, string> };
    let values: Record<string, string>;
    if (c.sealed && isSealed(c.sealed)) values = JSON.parse((await openSealed(c.sealed, pin ?? "")).plain) as Record<string, string>;
    else if (c.plain) values = c.plain;
    else throw new Error("not a copy");
    for (const k of PROTECTED) this.removeItem(k);
    for (const [k, v] of Object.entries(values)) if (isProtected(k)) this.setItem(k, v);
    await this.flush();
  }
}

/** The app's one vault, over the browser's local storage. */
export const vault = new Vault(() => (typeof window === "undefined" ? null : window.localStorage));
