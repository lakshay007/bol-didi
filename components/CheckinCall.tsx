"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { MarkIcon } from "./icons";
import { CHECKIN_SIGNS, saveCheckin, type CheckinSign } from "@/lib/data/checkins";
import { loadDb } from "@/lib/data/store";
import { todayIso } from "@/lib/extract/dates";
import { isLang, PACKS, personName, type Lang } from "@/lib/i18n";
import type { Patient } from "@/lib/types";
import { createSpeaker, type Speaker } from "@/lib/voice/tts";
import { vault } from "@/lib/secure/vault";

type Stage = "start" | "ask" | "done";

/*
  The woman's side of the check-in. In the pilot this is an automatic phone
  call to her basic phone: each question spoken, "press 1 for yes, 2 for no".
  This page plays the same call in a browser so it can be shown on stage: the
  questions are spoken in her language, and 1 / 2 work on a keyboard as on
  a keypad. Her answers go to the ASHA's list on this same device.
*/
export function CheckinCall() {
  const [lang, setLang] = useState<Lang>("hi");
  const [patient, setPatient] = useState<Patient | null | undefined>(undefined);
  const [stage, setStage] = useState<Stage>("start");
  const [i, setI] = useState(0);
  const [said, setSaid] = useState<CheckinSign[]>([]);
  const speaker = useRef<Speaker | null>(null);
  const t = PACKS[lang].ui;

  useEffect(() => {
    speaker.current = createSpeaker(() => false);
    // Who is being called and in which language come from the link; the register is on this phone.
    void Promise.resolve().then(() => {
      const q = new URLSearchParams(location.search);
      const l = q.get("lang");
      if (isLang(l)) setLang(l);
      // The link carries her name (in the pilot, the call server knows it); the
      // register itself may be locked with the ASHA's PIN.
      const id = q.get("p");
      const name = q.get("n");
      const known = vault.state === "plain" ? loadDb(todayIso()).patients.find((p) => p.id === id) : undefined;
      setPatient(known ?? (id && name ? { id, name, nameEn: name, village: "" } : null));
    });
    return () => speaker.current?.cancel();
  }, []);

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  const say = useCallback(
    (lines: string[]) => {
      speaker.current?.cancel();
      void speaker.current?.speakAll(lines, lang);
    },
    [lang],
  );

  const ask = useCallback(
    (n: number) => {
      setI(n);
      say([t.checkinQ[CHECKIN_SIGNS[n]], t.checkinKeys]);
    },
    [say, t],
  );

  const start = () => {
    if (!patient) return;
    speaker.current?.unlock();
    setStage("ask");
    setI(0);
    say([t.checkinHello(personName(lang, patient)), t.checkinQ[CHECKIN_SIGNS[0]], t.checkinKeys]);
  };

  const answer = useCallback(
    (yes: boolean) => {
      if (stage !== "ask" || !patient) return;
      const next = yes ? [...said, CHECKIN_SIGNS[i]] : said;
      setSaid(next);
      if (i + 1 < CHECKIN_SIGNS.length) return ask(i + 1);
      const today = todayIso();
      saveCheckin({ id: `ci-${Date.now()}`, patientId: patient.id, date: today, at: Date.now(), said: next });
      setStage("done");
      const urgent = next.includes("bleeding") || next.includes("blurred_vision");
      say([next.length ? t.checkinThanksFlag : t.checkinThanksOk, ...(urgent ? [t.checkinEmergency] : [])]);
    },
    [stage, patient, said, i, ask, say, t],
  );

  // A keypad: 1 is yes, 2 is no.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "1") answer(true);
      if (e.key === "2") answer(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [answer]);

  const urgent = said.includes("bleeding") || said.includes("blurred_vision");

  return (
    <main className="call">
      <header className="call-head">
        <MarkIcon size={28} />
        <p>{t.brand}</p>
      </header>
      <p className="call-demo">{t.checkinDemo}</p>

      {patient === null && <p className="call-q">{t.checkinUnknown}</p>}

      {patient && stage === "start" && (
        <section className="call-body">
          <p className="call-q">{t.checkinHello(personName(lang, patient))}</p>
          <button type="button" className="call-start" onClick={start}>
            {t.checkinStart}
          </button>
        </section>
      )}

      {patient && stage === "ask" && (
        <section className="call-body" aria-live="polite">
          <p className="call-step">
            {i + 1} / {CHECKIN_SIGNS.length}
          </p>
          <p className="call-q">{t.checkinQ[CHECKIN_SIGNS[i]]}</p>
          <p className="call-keys">{t.checkinKeys}</p>
          <div className="keypad">
            <button type="button" className="key key-yes" onClick={() => answer(true)}>
              <span className="key-n">1</span>
              {t.checkinYes}
            </button>
            <button type="button" className="key key-no" onClick={() => answer(false)}>
              <span className="key-n">2</span>
              {t.checkinNo}
            </button>
          </div>
        </section>
      )}

      {patient && stage === "done" && (
        <section className="call-body" role="status">
          <p className="call-q">{said.length ? t.checkinThanksFlag : t.checkinThanksOk}</p>
          {urgent && <p className="call-urgent">{t.checkinEmergency}</p>}
        </section>
      )}
    </main>
  );
}
