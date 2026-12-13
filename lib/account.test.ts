import { describe, expect, it } from "vitest";
import { forgetAccount } from "./account";
import { Vault, type KeyValue } from "./secure/vault";

function memory(): KeyValue & { keys: () => string[] } {
  const m = new Map<string, string>();
  return {
    getItem: (k) => m.get(k) ?? null,
    setItem: (k, v) => void m.set(k, v),
    removeItem: (k) => void m.delete(k),
    keys: () => [...m.keys()],
  };
}

function signedIn(store: KeyValue) {
  store.setItem("boldidi.profile", '{"name":"Reena","place":"Tola 2","onboarded":true}');
  store.setItem("boldidi.settings", '{"theme":"dark","quiet":true}');
  store.setItem("boldidi.lang", '{"ui":"hi","voice":"hi"}');
  store.setItem("boldidi.checkins.inbox", "[]");
  // The phone's listening model, not hers.
  store.setItem("boldidi.whisper", "whisper-small");
}

describe("logging out of this phone", () => {
  it("removes her records, PIN, details and settings, and keeps the phone's model", async () => {
    const s = memory();
    signedIn(s);
    const v = new Vault(() => s);
    await v.setPin("4321");
    v.setItem("boldidi.v3", '{"patients":[{"name":"सुनीता"}]}');
    v.setItem("boldidi.draft", "{}");

    await forgetAccount(s, v);

    expect(s.keys()).toEqual(["boldidi.whisper"]);
    expect(v.state).toBe("plain");
    // A fresh page load finds no lock and no records: the welcome screen.
    const reloaded = new Vault(() => s);
    expect(reloaded.state).toBe("plain");
    expect(reloaded.getItem("boldidi.v3")).toBeNull();
  });

  it("also works with no PIN set", async () => {
    const s = memory();
    signedIn(s);
    s.setItem("boldidi.v3", '{"patients":[]}');
    s.setItem("boldidi.words", "[]");
    const v = new Vault(() => s);

    await forgetAccount(s, v);

    expect(s.keys()).toEqual(["boldidi.whisper"]);
  });

  it("removes what an older or newer version left, and nothing that is not the app's", async () => {
    const s = memory();
    signedIn(s);
    s.setItem("boldidi.v1", "{}");
    s.setItem("other-site.token", "x");
    const v = new Vault(() => s);

    await forgetAccount(s, v, s.keys());

    expect(s.keys().sort()).toEqual(["boldidi.whisper", "other-site.token"]);
  });

  it("is not undone by a record write still on its way", async () => {
    const s = memory();
    const v = new Vault(() => s);
    await v.setPin("1111");
    // Queued, not yet written, when she logs out.
    v.setItem("boldidi.v3", '{"patients":[{"name":"पूजा"}]}');

    await forgetAccount(s, v);

    expect(s.getItem("boldidi.vault")).toBeNull();
    expect(new Vault(() => s).state).toBe("plain");
  });
});
