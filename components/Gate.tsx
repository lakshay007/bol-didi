"use client";

import { appStorage, presenting } from "@/lib/observer/presentation";

import { useCallback, useEffect, useRef, useState } from "react";
import App from "./App";
import { MarkIcon } from "./icons";
import { PinPad } from "./PinPad";
import { isLang, LANG_INFO, LANGS, PACKS, type Lang } from "@/lib/i18n";
import { EMPTY_PROFILE, loadProfile, saveProfile, type Profile } from "@/lib/profile";
import { vault } from "@/lib/secure/vault";
import { forgetAccount } from "@/lib/account";
import { applyTheme } from "@/lib/theme";

/*
  The door to the app. First run: her language, her name, a PIN (or "skip
  for now"). Every later open with a PIN set: the lock screen, in her
  language, greeting her by name. The app itself mounts only once the door is
  open, so nothing of the register is on screen or in memory before that.
  Locking (by hand, or after 5 minutes away) unmounts it again.
*/

type Door = "loading" | "onboard" | "locked" | "open";
type Step = "lang" | "name" | "pin" | "pin2";

const LANG_KEY = "boldidi.lang";
const AWAY_MS = 5 * 60_000;

function savedLang(): Lang {
  try {
    const l = (JSON.parse(appStorage().getItem(LANG_KEY) ?? "{}") as { ui?: unknown }).ui;
    return isLang(l) ? l : "en";
  } catch {
    return "en";
  }
}

export function Gate() {
  const [door, setDoor] = useState<Door>("loading");
  const [lang, setLang] = useState<Lang>("en");
  const [profile, setProfile] = useState<Profile>(EMPTY_PROFILE);
  const [step, setStep] = useState<Step>("lang");
  const [firstPin, setFirstPin] = useState("");
  const [error, setError] = useState<string | undefined>();
  const [blocked,setBlocked] = useState(false);
  const [wait, setWait] = useState(0);
  const [forgot, setForgot] = useState(false);
  /** On the lock screen: someone else has the phone and asked to log out. */
  const [leaving, setLeaving] = useState(false);
  const [session, setSession] = useState(0);
  const lastActive = useRef(0);
  const t = PACKS[lang].ui;

  useEffect(() => {
    void Promise.resolve().then(() => {
      if (presenting()) {
        setLang("hi");
        setDoor("open");
        return;
      }
      const p = loadProfile();
      const l = savedLang();
      setLang(l);
      setProfile(p);
      try { vault.refresh(); } catch { setBlocked(true); return; }
      const mode = vault.state;
      if (mode === "locked") setDoor("locked");
      else if (!p.onboarded) setDoor("onboard");
      else setDoor("open");
      setWait(vault.waitSeconds());
    });
  }, []);

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  // Count down while she has to wait after too many wrong PINs.
  useEffect(() => {
    if (!wait) return;
    const id = setTimeout(() => setWait(vault.waitSeconds()), 1000);
    return () => clearTimeout(id);
  }, [wait]);

  const lock = useCallback(async () => {
    if (!vault.hasPin) return;
    await vault.lock();
    setError(undefined);
    setDoor("locked");
    setSession((n) => n + 1);
  }, []);

  // Five minutes away (screen off, another app, or no touch) locks it again.
  useEffect(() => {
    if (door !== "open") return;
    lastActive.current = Date.now();
    let hiddenAt = 0;
    const touch = () => {
      lastActive.current = Date.now();
    };
    const vis = () => {
      if (document.hidden) hiddenAt = Date.now();
      else if (hiddenAt && Date.now() - hiddenAt > AWAY_MS) void lock();
    };
    const tick = setInterval(() => {
      if (vault.hasPin && Date.now() - lastActive.current > AWAY_MS) void lock();
    }, 15_000);
    window.addEventListener("pointerdown", touch);
    window.addEventListener("keydown", touch);
    document.addEventListener("visibilitychange", vis);
    return () => {
      clearInterval(tick);
      window.removeEventListener("pointerdown", touch);
      window.removeEventListener("keydown", touch);
      document.removeEventListener("visibilitychange", vis);
    };
  }, [door, lock]);

  const pickLang = (l: Lang) => {
    setLang(l);
    try {
      appStorage().setItem(LANG_KEY, JSON.stringify({ ui: l, voice: l }));
    } catch {
      // Storage blocked: the choice lasts this session.
    }
    setStep("name");
  };

  const finish = (p: Profile) => {
    const done = { ...p, onboarded: true };
    saveProfile(done);
    setProfile(done);
    // Ask the browser not to clear her records when the phone runs short of space.
    void navigator.storage?.persist?.();
    lastActive.current = Date.now();
    setDoor("open");
  };

  const unlock = async (pin: string) => {
    const ok = await vault.unlock(pin);
    if (ok) {
      setError(undefined);
      lastActive.current = Date.now();
      setDoor("open");
      return;
    }
    const w = vault.waitSeconds();
    setWait(w);
    setError(w ? t.pinWait(w) : t.pinWrong);
  };

  /** Log out of this phone: her records, PIN, details and settings go; the next person starts at the welcome screen. */
  const logOut = useCallback(async () => {
    const store = appStorage();
    await forgetAccount(store, vault, Object.keys(store));
    // Her theme and letter size were on the page itself.
    applyTheme("auto");
    document.documentElement.style.fontSize = "";
    setProfile(EMPTY_PROFILE);
    setLang("en");
    setFirstPin("");
    setError(undefined);
    setForgot(false);
    setLeaving(false);
    setWait(0);
    setStep("lang");
    setSession((n) => n + 1);
    setDoor("onboard");
  }, []);

  const updateProfile = useCallback((p: Profile) => {
    saveProfile(p);
    setProfile(p);
  }, []);

  if (blocked) return <main className="door" role="alert">{lang==="hi"?"रजिस्टर के लिए ब्राउज़र में स्टोरेज चालू करें।":"Enable browser storage to open the register."}</main>;
  if (door === "loading") return <div className="door door-blank" />;

  if (door === "open") {
    return (
      <App
        key={session}
        profile={profile}
        onProfile={updateProfile}
        onLock={lock}
        onRestored={() => setSession((n) => n + 1)}
        onLogOut={logOut}
      />
    );
  }

  const head = (
    <header className="door-head">
      <MarkIcon size={44} />
      <p className="door-brand">{t.brand}</p>
    </header>
  );

  if (door === "locked") {
    return (
      <main className="door" lang={lang}>
        {head}
        <p className="door-hello">{t.hello(profile.name)}</p>
        {leaving ? (
          <section className="door-warn" role="alertdialog" aria-labelledby="leave-title" aria-describedby="leave-warn">
            <p id="leave-title" className="door-warn-title">{t.logOut}</p>
            <p id="leave-warn">{t.logOutWarn}</p>
            <button type="button" className="door-danger" onClick={() => void logOut()}>
              {t.logOutConfirm}
            </button>
            <button type="button" className="door-link" onClick={() => setLeaving(false)}>
              {t.back}
            </button>
          </section>
        ) : !forgot ? (
          <>
            <PinPad
              title={t.enterPin}
              error={wait ? t.pinWait(wait) : error}
              disabled={wait > 0}
              onDone={unlock}
              deleteLabel={t.back}
            />
            <button type="button" className="door-link" onClick={() => setForgot(true)}>
              {t.forgotPin}
            </button>
            <button type="button" className="door-link door-out" onClick={() => setLeaving(true)}>
              {t.logOut}
            </button>
          </>
        ) : (
          <section className="door-warn" role="alertdialog" aria-labelledby="forgot-title">
            <p id="forgot-title">{t.resetWarn}</p>
            <button
              type="button"
              className="door-danger"
              onClick={() => {
                if (!window.confirm(t.resetWarn)) return;
                vault.erase();
                setForgot(false);
                setError(undefined);
                setStep("pin");
                setDoor("onboard");
              }}
            >
              {t.resetConfirm}
            </button>
            <button type="button" className="door-link" onClick={() => setForgot(false)}>
              {t.back}
            </button>
          </section>
        )}
      </main>
    );
  }

  // First run.
  return (
    <main className="door" lang={lang}>
      {head}
      {step === "lang" && (
        <section className="door-step">
          <h1 className="door-title">{t.onbWelcome}</h1>
          <p className="door-sub">{t.onbLangTitle}</p>
          <ul className="door-langs">
            {LANGS.map((l) => (
              <li key={l}>
                <button type="button" className="lang-tile" lang={l} aria-pressed={l === lang} onClick={() => pickLang(l)}>
                  <span className="lang-native">{LANG_INFO[l].native}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {step === "name" && (
        <form
          className="door-step"
          onSubmit={(e) => {
            e.preventDefault();
            setStep("pin");
          }}
        >
          <h1 className="door-title">{t.onbNameTitle}</h1>
          <label className="door-field">
            <span>{t.onbName}</span>
            <input value={profile.name} autoComplete="name" onChange={(e) => setProfile({ ...profile, name: e.target.value })} />
          </label>
          <label className="door-field">
            <span>{t.onbPlace}</span>
            <input value={profile.place} onChange={(e) => setProfile({ ...profile, place: e.target.value })} />
          </label>
          <div className="door-actions">
            <button type="button" className="door-link" onClick={() => setStep("lang")}>
              {t.back}
            </button>
            <button type="submit" className="door-next">
              {t.next}
            </button>
          </div>
        </form>
      )}

      {(step === "pin" || step === "pin2") && (
        <section className="door-step">
          <PinPad
            key={step}
            title={step === "pin" ? t.onbPinTitle : t.pinAgain}
            note={step === "pin" ? t.onbPinWhy : undefined}
            error={error}
            deleteLabel={t.back}
            onDone={async (pin) => {
              if (step === "pin") {
                setFirstPin(pin);
                setError(undefined);
                setStep("pin2");
                return;
              }
              if (pin !== firstPin) {
                setError(t.pinMismatch);
                setStep("pin");
                return;
              }
              setError(undefined);
              try { await vault.setPin(pin); }
              catch { setError(lang==="hi"?"पिन सेव नहीं हुआ।":"PIN could not be saved."); setStep("pin"); return; }
              finish(profile);
            }}
          />
          <div className="door-actions">
          <button type="button" className="door-link" onClick={() => {setFirstPin("");setError(undefined);setStep(step==="pin2"?"pin":"name")}}>{t.back}</button>
          <button type="button" className="door-link" onClick={() => finish(profile)}>
            {t.skipForNow}
          </button></div>
        </section>
      )}
    </main>
  );
}
