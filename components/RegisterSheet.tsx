"use client";
import { words } from "@/lib/data/work";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { CheckIcon, CloseIcon, SendIcon } from "./icons";
import { PdfButton } from "./PdfButton";
import { cells, headers, shareText, sheetRows } from "@/lib/data/export";
import type { Db } from "@/lib/data/store";
import { monthYear, PACKS, type Lang } from "@/lib/i18n";

interface Props {
  /** The microphone, so she can leave the page by voice. */
  mic?: ReactNode;
  open: boolean;
  db: Db;
  today: string;
  lang: Lang;
  /** Her name and sub-centre from "My details", for the page's header lines. */
  ashaName?: string;
  place?: string;
  unsent: number;
  /** She sent or printed the page: the unsent count starts again from here. */
  onSent: () => void;
  onClose: () => void;
  /** Print the register page, or save it as a PDF. */
  makePdf: () => Promise<File>;
}

/*
  The register page for the ANM: the month's visits laid out like her paper
  ANC register, with a line for her name, the sub-centre and a signature.
  "Send to ANM" opens the phone's share sheet (WhatsApp is usually first);
  where there is none, WhatsApp directly. "Print" makes a clean A4 page or a PDF.
*/
export function RegisterSheet({ mic, open, db, today, lang, ashaName, place, unsent, onSent, onClose, makePdf }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const [shared, setShared] = useState(false);
  const p = PACKS[lang];
  const t = p.ui;

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      setShared(false);
      d.showModal();
    }
    if (!open && d.open) d.close();
  }, [open]);

  const rows = sheetRows(db, today.slice(0, 7));
  const head = headers(lang);

  const share = async () => {
    const text = shareText(db, today, lang);
    try {
      if (navigator.share) await navigator.share({ title: t.exportTitle, text });
      else window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, "_blank", "noopener");
      setShared(true);
    } catch {
      // She closed the share sheet: nothing was sent.
    }
  };

  return (
    <dialog ref={ref} className="sheet-dialog page-dialog" aria-labelledby="page-title" onClose={onClose}>
      {open && (
        <div className="page">
          <div className="page-tools">
            <p className="page-status" data-ok={unsent === 0 || undefined}>
              {unsent === 0 ? (
                <>
                  <CheckIcon size={16} /> {t.allSent}
                </>
              ) : (
                t.unsent(unsent)
              )}
            </p>
            <div className="head-tools">
              {mic}
              <button type="button" className="icon-btn" onClick={onClose} aria-label={t.close}>
                <CloseIcon />
              </button>
            </div>
          </div>

          <article className="paper" lang={lang}>
            <header className="paper-head">
              <h2 id="page-title">{t.exportTitle}</h2>
              <p>{monthYear(today, lang)}</p>
            </header>
            <dl className="paper-meta">
              <div>
                <dt>{t.sheetAsha}</dt>
                <dd>{ashaName}</dd>
              </div>
              <div>
                <dt>{t.sheetPlace}</dt>
                <dd>{place}</dd>
              </div>
            </dl>
            <div className="paper-scroll" tabIndex={0}>
              <table className="paper-table">
                <thead>
                  <tr>
                    <th scope="col">#</th>
                    {head.map((h) => (
                      <th key={h} scope="col">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r, i) => (
                    <tr key={r.visit.id} data-refer={(r.referred && !r.visit.referralClosed) || undefined}>
                      <td>{i + 1}</td>
                      {cells(r, lang).map((c, k) => (
                        <td key={k}>{c}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="paper-sign">
              {t.sheetSign}: <span />
            </p>
          </article>

          <div className="page-actions">
            {shared && unsent > 0 && <button type="button" className="page-btn" onClick={onSent}>{words(lang).shared}</button>}
            <button type="button" className="page-btn page-btn-main" onClick={share}>
              <SendIcon />
              {t.shareAnm}
            </button>
            <PdfButton label={t.printSheet} make={makePdf} />
          </div>
        </div>
      )}
    </dialog>
  );
}
