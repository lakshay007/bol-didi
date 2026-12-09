"use client";

import { useEffect, useState } from "react";

interface Props {
  title: string;
  note?: string;
  error?: string;
  /** No keys while she has to wait after wrong tries. */
  disabled?: boolean;
  /** Called with the four digits; the pad clears itself. */
  onDone: (pin: string) => void;
  /** Labels for the delete key, for screen readers. */
  deleteLabel: string;
}

const LENGTH = 4;

/**
 * A PIN pad as big as a phone keypad: digits she already knows from her own
 * phone, no keyboard popping up, four dots that fill. On a PC the number keys
 * and Backspace work too.
 */
export function PinPad({ title, note, error, disabled, onDone, deleteLabel }: Props) {
  const [digits, setDigits] = useState("");

  const press = (d: string) => {
    if (disabled) return;
    setDigits((cur) => {
      const next = (cur + d).slice(0, LENGTH);
      if (next.length === LENGTH) {
        // Let the last dot show before the pad answers.
        setTimeout(() => onDone(next), 120);
        setTimeout(() => setDigits(""), 160);
      }
      return next;
    });
  };
  const del = () => setDigits((cur) => cur.slice(0, -1));

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (/^[0-9]$/.test(e.key)) press(e.key);
      else if (e.key === "Backspace") del();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  return (
    <div className="pin">
      <p className="pin-title">{title}</p>
      {note && <p className="pin-note">{note}</p>}
      <div className="pin-dots" aria-hidden="true" data-error={error ? true : undefined}>
        {Array.from({ length: LENGTH }, (_, i) => (
          <i key={i} data-on={i < digits.length || undefined} />
        ))}
      </div>
      <p className="pin-error" role="alert">
        {error ?? ""}
      </p>
      <div className="pin-keys">
        {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((d) => (
          <button key={d} type="button" className="pin-key" disabled={disabled} onClick={() => press(d)}>
            {d}
          </button>
        ))}
        <span />
        <button type="button" className="pin-key" disabled={disabled} onClick={() => press("0")}>
          0
        </button>
        <button type="button" className="pin-key pin-del" onClick={del} aria-label={deleteLabel}>
          ⌫
        </button>
      </div>
    </div>
  );
}
