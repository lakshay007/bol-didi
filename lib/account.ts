import type { KeyValue, Vault } from "./secure/vault";

/*
  Bol Didi has no server account: "signed in" means this phone holds one
  ASHA's name, PIN and register. Logging out removes all of that, so the next
  person starts at the welcome screen. The listening model stays: it belongs
  to the phone (a 250 MB download), not to her, and holds none of her records.
*/

/** Hers but not locked by the PIN: name and sub-centre, settings, language, the women's check-ins. */
export const ACCOUNT_KEYS = ["boldidi.profile", "boldidi.settings", "boldidi.lang", "boldidi.checkins.inbox"] as const;
/** The phone's, not hers: kept when she logs out. */
const DEVICE_KEYS = new Set(["boldidi.whisper"]);

/**
 * Log out of this phone: every record, the PIN, her details and settings.
 * `present` is every key in storage, so anything an older version left
 * ("boldidi.v1") or a newer one adds goes too.
 */
export async function forgetAccount(store: KeyValue, vault: Vault, present: Iterable<string> = []): Promise<void> {
  // A write still on its way must not bring the old vault back after it is erased.
  await vault.flush().catch(() => {});
  vault.erase();
  for (const k of new Set([...ACCOUNT_KEYS, ...present])) {
    if (k.startsWith("boldidi.") && !DEVICE_KEYS.has(k)) store.removeItem(k);
  }
}
