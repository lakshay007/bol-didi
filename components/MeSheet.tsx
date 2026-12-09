"use client";

import { useEffect, useRef, useState } from "react";
import { CheckIcon, CloseIcon } from "./icons";
import { PinPad } from "./PinPad";
import { PACKS, type Lang } from "@/lib/i18n";
import type { Profile } from "@/lib/profile";
import { todayIso } from "@/lib/extract/dates";
import { Vault, vault } from "@/lib/secure/vault";

interface Props {
  open: boolean;
  lang: Lang;
  profile: Profile;
  onProfile: (p: Profile) => void;
  onLock: () => void;
  /** A copy was brought back: the app reloads its records. */
  onRestored: () => void;
  onClose: () => void;
}

type Pin = null | "new" | "again" | "restore";

interface InstallPrompt extends Event {
  prompt: () => Promise<void>;
}

let deferredInstall: InstallPrompt | null = null;
if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferredInstall = e as InstallPrompt;
  });
}

/*
  "My details": her name and sub-centre (they head the register page for the
  ANM), the PIN lock, a copy of her records to keep, and putting the app on
  her home screen. Everything here stays on the phone.
*/
export function MeSheet({ open, lang, profile, onProfile, onLock, onRestored, onClose }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const t = PACKS[lang].ui;
  const [draft, setDraft] = useState(profile);
  const [pin, setPin] = useState<Pin>(null);
  const [firstPin, setFirstPin] = useState("");
  const [error, setError] = useState<string | undefined>();
  const [note, setNote] = useState<string | null>(null);
  const [hasPin, setHasPin] = useState(vault.hasPin);
  const [copy, setCopy] = useState<string | null>(null);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      d.showModal();
      void Promise.resolve().then(() => {
        setDraft(profile);
        setHasPin(vault.hasPin);
        setPin(null);
        setNote(null);
        setError(undefined);
      });
    }
    if (!open && d.open) d.close();
  }, [open, profile]);

  const saveDetails = () => {
    if (draft.name === profile.name && draft.place === profile.place) return;
    onProfile({ ...draft, onboarded: true });
    setNote(t.saved);
  };

  const download = async () => {
    const text = await vault.exportCopy();
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([text], { type: "application/json" }));
    a.download = `bol-didi-copy-${todayIso()}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
    setNote(t.backupDone);
  };

  const restore = async (text: string, withPin?: string) => {
    try {
      await vault.importCopy(text, withPin);
      setPin(null);
      setCopy(null);
      setNote(t.restoreDone);
      // Let her read "brought back" before the app reloads her records.
      setTimeout(onRestored, 1400);
    } catch {
      if (withPin !== undefined) setError(t.restoreFailed);
      else setNote(t.restoreFailed);
    }
  };

  const picked = async (f: File | undefined) => {
    if (!f) return;
    const text = await f.text();
    const kind = Vault.copyKind(text);
    if (!kind) return setNote(t.restoreFailed);
    if (kind === "plain") return restore(text);
    setCopy(text);
    setError(undefined);
    setPin("restore");
  };

  return (
    <dialog
      ref={ref}
      className="sheet-dialog"
      aria-labelledby="me-title"
      onClose={onClose}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      {open && (
        <div className="lang-sheet me">
          <div className="lang-head">
            <h2 id="me-title">{t.me}</h2>
            <button type="button" className="icon-btn" onClick={onClose} aria-label={t.close}>
              <CloseIcon />
            </button>
          </div>

          {pin ? (
            <section className="me-pin">
              <PinPad
                key={pin}
                title={pin === "new" ? t.pinNew : pin === "again" ? t.pinAgain : t.restorePin}
                error={error}
                deleteLabel={t.back}
                onDone={async (p) => {
                  if (pin === "restore" && copy) return restore(copy, p);
                  if (pin === "new") {
                    setFirstPin(p);
                    setError(undefined);
                    return setPin("again");
                  }
                  if (p !== firstPin) {
                    setError(t.pinMismatch);
                    return setPin("new");
                  }
                  await vault.setPin(p);
                  setHasPin(true);
                  setPin(null);
                  setNote(t.saved);
                }}
              />
              <button type="button" className="door-link" onClick={() => setPin(null)}>
                {t.back}
              </button>
            </section>
          ) : (
            <>
              {note && (
                <p className="me-note" role="status">
                  <CheckIcon size={16} /> {note}
                </p>
              )}
              <form
                className="me-group"
                onSubmit={(e) => {
                  e.preventDefault();
                  saveDetails();
                }}
              >
                <label className="door-field">
                  <span>{t.onbName}</span>
                  <input value={draft.name} autoComplete="name" onChange={(e) => setDraft({ ...draft, name: e.target.value })} onBlur={saveDetails} />
                </label>
                <label className="door-field">
                  <span>{t.onbPlace}</span>
                  <input value={draft.place} onChange={(e) => setDraft({ ...draft, place: e.target.value })} onBlur={saveDetails} />
                </label>
              </form>

              <section className="me-group" aria-labelledby="me-pin-title">
                <p id="me-pin-title" className="text-size-title">
                  {t.pinLock}
                </p>
                <p className="me-state" data-on={hasPin || undefined}>
                  {hasPin ? t.pinOn : t.pinOff}
                </p>
                {hasPin && <p className="me-small">{t.autoLockNote}</p>}
                <div className="me-row">
                  <button
                    type="button"
                    className="me-btn me-btn-main"
                    onClick={() => {
                      setError(undefined);
                      setPin("new");
                    }}
                  >
                    {hasPin ? t.changePin : t.setPin}
                  </button>
                  {hasPin && (
                    <>
                      <button type="button" className="me-btn" onClick={onLock}>
                        {t.lockNow}
                      </button>
                      <button
                        type="button"
                        className="me-btn me-btn-quiet"
                        onClick={async () => {
                          await vault.removePin();
                          setHasPin(false);
                        }}
                      >
                        {t.removePin}
                      </button>
                    </>
                  )}
                </div>
              </section>

              <section className="me-group" aria-labelledby="me-copy-title">
                <p id="me-copy-title" className="text-size-title">
                  {t.backupTitle}
                </p>
                <p className="me-small">{hasPin ? t.backupNote : t.backupNotePlain}</p>
                <div className="me-row">
                  <button type="button" className="me-btn" onClick={download}>
                    {t.backupSave}
                  </button>
                  <button type="button" className="me-btn" onClick={() => file.current?.click()}>
                    {t.backupRestore}
                  </button>
                  <input
                    ref={file}
                    type="file"
                    accept="application/json,.json"
                    hidden
                    onChange={(e) => {
                      void picked(e.target.files?.[0]);
                      e.target.value = "";
                    }}
                  />
                </div>
              </section>

              {deferredInstall && (
                <button
                  type="button"
                  className="me-btn me-install"
                  onClick={async () => {
                    await deferredInstall?.prompt();
                    deferredInstall = null;
                  }}
                >
                  {t.install}
                </button>
              )}
            </>
          )}
        </div>
      )}
    </dialog>
  );
}
