import { describe, expect, it } from "vitest";
import { Vault, type KeyValue } from "./vault";

function memory(): KeyValue & { dump: () => Record<string, string> } {
  const m = new Map<string, string>();
  return {
    getItem: (k) => m.get(k) ?? null,
    setItem: (k, v) => void m.set(k, v),
    removeItem: (k) => void m.delete(k),
    dump: () => Object.fromEntries(m),
  };
}

describe("the PIN lock on her records", () => {
  it("moves plain records into the vault and keeps nothing readable", async () => {
    const s = memory();
    s.setItem("boldidi.v3", '{"patients":[{"name":"सुनीता"}]}');
    s.setItem("boldidi.settings", '{"theme":"dark"}');
    const v = new Vault(() => s);
    expect(v.state).toBe("plain");
    await v.setPin("4321");
    const raw = JSON.stringify(s.dump());
    expect(raw).not.toContain("सुनीता");
    expect(s.getItem("boldidi.v3")).toBeNull();
    // Settings stay plain so the lock screen can use them.
    expect(s.getItem("boldidi.settings")).toBe('{"theme":"dark"}');
    expect(v.getItem("boldidi.v3")).toContain("सुनीता");
  });

  it("locks, refuses a wrong PIN, opens with the right one", async () => {
    const s = memory();
    const v = new Vault(() => s);
    await v.setPin("1111");
    v.setItem("boldidi.words", "[1]");
    await v.lock();
    expect(v.getItem("boldidi.words")).toBeNull();
    expect(await v.unlock("2222")).toBe(false);
    expect(await v.unlock("1111")).toBe(true);
    expect(v.getItem("boldidi.words")).toBe("[1]");
    // A fresh page load sees the lock.
    expect(new Vault(() => s).state).toBe("locked");
  });

  it("makes her wait after five wrong PINs, and never erases", async () => {
    const s = memory();
    const v = new Vault(() => s);
    await v.setPin("1234");
    await v.lock();
    const t = 1_000_000;
    for (let i = 0; i < 5; i++) await v.unlock("0000", t);
    expect(v.waitSeconds(t)).toBe(30);
    expect(await v.unlock("1234", t + 1000)).toBe(false);
    expect(await v.unlock("1234", t + 31_000)).toBe(true);
  });

  it("turns the PIN off and back to plain storage", async () => {
    const s = memory();
    const v = new Vault(() => s);
    await v.setPin("1234");
    v.setItem("boldidi.draft", "x");
    await v.removePin();
    expect(v.state).toBe("plain");
    expect(s.getItem("boldidi.draft")).toBe("x");
    expect(s.getItem("boldidi.vault")).toBeNull();
  });

  it("saves a locked copy and brings it back only with its PIN", async () => {
    const a = memory();
    const va = new Vault(() => a);
    va.setItem("boldidi.v3", "REGISTER");
    await va.setPin("5555");
    const copy = await va.exportCopy();
    expect(copy).not.toContain("REGISTER");
    expect(Vault.copyKind(copy)).toBe("sealed");

    const b = memory();
    const vb = new Vault(() => b);
    await expect(vb.importCopy(copy, "0000")).rejects.toThrow();
    await vb.importCopy(copy, "5555");
    expect(vb.getItem("boldidi.v3")).toBe("REGISTER");
  });
});
