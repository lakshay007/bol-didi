"use client";

import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { install, installState, onInstallChange } from "@/lib/pwa";
import { CheckIcon, CloseIcon } from "./icons";
import { PinPad } from "./PinPad";
import { PACKS, type Lang } from "@/lib/i18n";
import type { Profile } from "@/lib/profile";
import { todayIso } from "@/lib/extract/dates";
import { Vault, vault } from "@/lib/secure/vault";
import { loadWhisper, onWhisper, removeWhisper, whisperDownloaded, whisperSizeMb, whisperState, whisperSupported, type WhisperState } from "@/lib/voice/whisper";

interface Props {
  /** The microphone, so she can leave the sheet by voice. */
  mic?: ReactNode;
  open: boolean;
  lang: Lang;
  profile: Profile;
  onProfile: (p: Profile) => void;
  onLock: () => void;
  /** A copy was brought back: the app reloads its records. */
  onRestored: () => void;
  /** Log out of this phone, after she has confirmed it. */
  onLogOut: () => void;
  onClose: () => void;
}

type Pin = null | "new" | "again" | "restore";

/*
  "My details": her name and sub-centre (they head the register page for the
  ANM), the PIN lock, a copy of her records to keep, and putting the app on
  her home screen. Everything here stays on the phone.
*/
export function MeSheet({ mic, open, lang, profile, onProfile, onLock, onRestored, onLogOut, onClose }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  /** Whether the phone can put the app on its home screen, kept up to date while the sheet is open. */
  const installable = useSyncExternalStore(onInstallChange, installState, () => "none" as const);
  const file = useRef<HTMLInputElement>(null);
  const t = PACKS[lang].ui;
  const [draft, setDraft] = useState(profile);
  const [pin, setPin] = useState<Pin>(null);
  const [firstPin, setFirstPin] = useState("");
  const [error, setError] = useState<string | undefined>();
  const [note, setNote] = useState<string | null>(null);
  const [hasPin, setHasPin] = useState(vault.hasPin);
  const [copy, setCopy] = useState<string | null>(null);
  const [model, setModel] = useState<WhisperState>(whisperState);
  const [hasModel, setHasModel] = useState(false);
  /** She tapped "Log out": what it removes, and the button that does it. */
  const [leaving, setLeaving] = useState(false);

  useEffect(() => onWhisper(setModel), []);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      d.showModal();
      void Promise.resolve().then(() => {
        setDraft(profile);
        setHasPin(vault.hasPin);
        setHasModel(whisperDownloaded());
        setPin(null);
        setNote(null);
        setError(undefined);
        setLeaving(false);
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
            <div className="head-tools">
              {mic}
              <button type="button" className="icon-btn" onClick={onClose} aria-label={t.close}>
                <CloseIcon />
              </button>
            </div>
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
                  try { await vault.setPin(p); }
                  catch { setError(lang==="hi"?"पिन सेव नहीं हुआ।":"PIN could not be saved."); setPin("new"); return; }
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

              {whisperSupported() && (
                <section className="me-group" aria-labelledby="me-offline-title">
                  <p id="me-offline-title" className="text-size-title">
                    {t.offlineTitle}
                  </p>
                  {model.kind === "ready" || (hasModel && model.kind !== "loading") ? (
                    <p className="me-state" data-on>
                      {t.offlineReady}
                    </p>
                  ) : (
                    <p className="me-small">{t.offlineNote.replace("{mb}", String(whisperSizeMb()))}</p>
                  )}
                  {model.kind === "loading" && (
                    <div className="me-progress" role="progressbar" aria-valuenow={model.percent} aria-valuemin={0} aria-valuemax={100} aria-label={t.offlineGetting(model.percent)}>
                      <span style={{ width: `${model.percent}%` }} />
                      <em>{t.offlineGetting(model.percent)}</em>
                    </div>
                  )}
                  {model.kind === "error" && (
                    <p className="me-small me-error">
                      {t.offlineFailed}
                      {/* The phone's own reason, so a failure in the field can be told apart. */}
                      <br />
                      <small>{model.message.slice(0, 140)}</small>
                    </p>
                  )}
                  <div className="me-row">
                    {model.kind !== "ready" && !hasModel && model.kind !== "loading" && (
                      <button
                        type="button"
                        className="me-btn me-btn-main"
                        onClick={() => {
                          void loadWhisper()
                            .then(() => setHasModel(true))
                            .catch(() => {});
                        }}
                      >
                        {t.offlineGet.replace("{mb}", String(whisperSizeMb()))}
                      </button>
                    )}
                    {(model.kind === "ready" || hasModel) && model.kind !== "loading" && (
                      <button
                        type="button"
                        className="me-btn me-btn-quiet"
                        onClick={async () => {
                          await removeWhisper();
                          setHasModel(false);
                        }}
                      >
                        {t.offlineRemove}
                      </button>
                    )}
                  </div>
                </section>
              )}

              {installable === "ready" && (
                <button type="button" className="me-btn me-install" onClick={() => void install()}>
                  {t.install}
                </button>
              )}
              {installable === "ios" && <p className="me-install-ios">{t.installIos}</p>}

              <section className="me-group me-out" aria-labelledby="me-out-title">
                {!leaving ? (
                  <button type="button" id="me-out-title" className="me-btn me-btn-out" onClick={() => setLeaving(true)}>
                    {t.logOut}
                  </button>
                ) : (
                  <div role="alertdialog" aria-labelledby="me-out-title" aria-describedby="me-out-warn">
                    <p id="me-out-title" className="text-size-title">
                      {t.logOut}
                    </p>
                    <p id="me-out-warn" className="me-out-warn">
                      {t.logOutWarn}
                    </p>
                    <div className="me-row">
                      <button type="button" className="me-btn" onClick={download}>
                        {t.backupSave}
                      </button>
                      <button type="button" className="me-btn me-btn-danger" onClick={onLogOut}>
                        {t.logOutConfirm}
                      </button>
                      <button type="button" className="me-btn me-btn-quiet" onClick={() => setLeaving(false)}>
                        {t.back}
                      </button>
                    </div>
                  </div>
                )}
              </section>
            </>
          )}
        </div>
      )}
    </dialog>
  );
}
