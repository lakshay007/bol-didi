/*
  Her own details: her name (to greet her, and on the register page for the
  ANM) and her sub-centre or village. Not patient data, so kept in plain
  storage: the lock screen greets her by name before she unlocks.
*/
export interface Profile {
  name: string;
  place: string;
  /** She has been through the first-run screens. */
  onboarded: boolean;
}

const KEY = "boldidi.profile";
export const EMPTY_PROFILE: Profile = { name: "", place: "", onboarded: false };

export function loadProfile(): Profile {
  try {
    const p = JSON.parse(window.localStorage.getItem(KEY) ?? "{}") as Partial<Profile>;
    return { name: typeof p.name === "string" ? p.name : "", place: typeof p.place === "string" ? p.place : "", onboarded: !!p.onboarded };
  } catch {
    return EMPTY_PROFILE;
  }
}

export function saveProfile(p: Profile): void {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(p));
  } catch {
    // Storage blocked: she is asked again next time.
  }
}
