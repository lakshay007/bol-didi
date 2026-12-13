"use client";

import { useState } from "react";
import { deliverPdf } from "@/lib/pdf";
import { SendIcon } from "./icons";

interface Props {
  label: string;
  /** Builds the report as a PDF file. */
  make: () => Promise<File>;
  className?: string;
}

/*
  "Print or save PDF": makes a real PDF and opens the share sheet (WhatsApp,
  Files, Drive, Print) on a phone, or downloads it on a computer. Some phones
  refuse the share sheet after the few seconds the PDF takes to make; then the
  button turns into "PDF ↗", ready, and one more tap opens the sheet at once.
*/
export function PdfButton({ label, make, className = "" }: Props) {
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState<File | null>(null);
  const [failed, setFailed] = useState(false);

  const go = async () => {
    if (busy) return;
    setFailed(false);
    if (ready) {
      const file = ready;
      setReady(null);
      const got = await deliverPdf(file);
      if (got === "needs-tap") setReady(file);
      return;
    }
    setBusy(true);
    try {
      const file = await make();
      const got = await deliverPdf(file);
      if (got === "needs-tap") setReady(file);
    } catch (err) {
      console.error("pdf failed", err);
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <button type="button" className={`page-btn ${className}`} onClick={go} aria-busy={busy || undefined} data-ready={ready ? true : undefined}>
      {ready ? (
        <>
          <SendIcon size={18} /> PDF
        </>
      ) : busy ? (
        <>{label}…</>
      ) : (
        <>
          {label}
          {failed && " ⚠"}
        </>
      )}
    </button>
  );
}
