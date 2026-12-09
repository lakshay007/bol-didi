"use client";

import { useState } from "react";
import { PACKS, type Lang } from "@/lib/i18n";

type Answer = "good" | "tired" | "hard";

interface Props {
  lang: Lang;
  /** She answered or closed it: don't ask again for a week. */
  onDone: () => void;
  /** She asked never to be asked. */
  onNever: () => void;
}

/*
  "How are you, Didi?" Once a week, after a calm visit. Her answer is never
  stored or sent: only the date it was asked, so it isn't asked again too
  soon. A hard week shows Tele-MANAS (14416), the government's free 24-hour
  mental health line, in her language.
*/
export function Wellbeing({ lang, onDone, onNever }: Props) {
  const t = PACKS[lang].ui;
  const [answer, setAnswer] = useState<Answer | null>(null);

  const reply = answer === "good" ? t.wbGoodReply : answer === "tired" ? t.wbTiredReply : answer === "hard" ? t.wbHardReply : null;

  return (
    <section className="wb" aria-labelledby="wb-title">
      <h2 id="wb-title" className="wb-title">
        {t.wbAsk}
      </h2>
      {!answer ? (
        <>
          <div className="wb-row">
            {(["good", "tired", "hard"] as const).map((a) => (
              <button key={a} type="button" className="wb-btn" data-answer={a} onClick={() => setAnswer(a)}>
                <span className="wb-face" aria-hidden="true">
                  {a === "good" ? "🙂" : a === "tired" ? "😐" : "😔"}
                </span>
                {a === "good" ? t.wbGood : a === "tired" ? t.wbTired : t.wbHard}
              </button>
            ))}
          </div>
          <p className="wb-private">{t.wbPrivate}</p>
          <div className="wb-actions">
            <button type="button" className="wb-link" onClick={onDone}>
              {t.close}
            </button>
            <button type="button" className="wb-link" onClick={onNever}>
              {t.wbNever}
            </button>
          </div>
        </>
      ) : (
        <>
          <p className="wb-reply" role="status">
            {reply}
          </p>
          {answer === "hard" && (
            <a className="wb-help" href="tel:14416">
              <strong>{t.wbHelpline}</strong>
              <span>{t.wbHelplineNote}</span>
            </a>
          )}
          <div className="wb-actions">
            <button type="button" className="wb-link" onClick={onDone}>
              {t.close}
            </button>
          </div>
        </>
      )}
    </section>
  );
}
