import { useEffect, useRef } from "react";
import { CheckIcon, FieldIcon } from "./icons";
import { PACKS, shortDate, type Lang } from "@/lib/i18n";
import { fieldValue } from "@/lib/flow/speech";
import type { Draft } from "@/lib/flow/machine";
import { FIELD_KEYS, type FieldKey, type FieldStatus } from "@/lib/types";

interface Props {
  draft: Draft | null;
  /** The field the app is asking for right now. */
  asking: FieldKey | null;
  saved: boolean;
  today: string;
  lang: Lang;
  /** Her BP at the visit before this one, "142/92", shown under today's. */
  previousBp?: string;
  /** Tap a field to hear it again. */
  onSpeak: (field: FieldKey) => void;
}

/** Fields that need the full width of the card. */
const WIDE: ReadonlySet<FieldKey> = new Set<FieldKey>(["name", "symptoms", "nextVisit"]);
/** The order on the card: who, then the numbers, then the rest. */
const ORDER: FieldKey[] = ["name", "month", "bp", "weight", "ifa", "symptoms", "nextVisit"];

/** The visit being recorded, filling in as she speaks. */
export function VisitCard({ draft, asking, saved, today, lang, previousBp, onSpeak }: Props) {
  const p = PACKS[lang];
  const t = p.ui;
  const grid = useRef<HTMLDivElement>(null);
  const status = (f: FieldKey): FieldStatus => draft?.status[f] ?? "empty";
  const filled = FIELD_KEYS.filter((f) => ["heard", "unsure", "confirmed"].includes(status(f))).length;

  // On a phone the mic dock covers the bottom of the screen, so bring the
  // field being asked about into view.
  useEffect(() => {
    if (asking) grid.current?.querySelector("[data-asking]")?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [asking]);

  return (
    <article className="card" data-saved={saved || undefined} aria-label={t.visitTitle}>
      <header className="card-head">
        <h2>{t.visitTitle}</h2>
        {saved ? (
          <p className="stamp">
            <CheckIcon size={18} />
            {t.recorded}, {shortDate(today, lang)}
          </p>
        ) : (
          <div className="meter" role="img" aria-label={t.filled(filled, FIELD_KEYS.length)}>
            <span className="meter-bar">
              {ORDER.map((f) => (
                <i key={f} data-status={status(f)} data-asking={asking === f || undefined} />
              ))}
            </span>
            <span className="meter-count">{t.filled(filled, FIELD_KEYS.length)}</span>
          </div>
        )}
      </header>

      <div className="fields" ref={grid}>
        {ORDER.map((field) => {
          const st = status(field);
          const value = draft ? fieldValue(field, draft.values)?.[lang] : undefined;
          const isAsking = asking === field;
          return (
            <button
              key={field}
              type="button"
              className="field"
              data-field={field}
              data-status={st}
              data-wide={WIDE.has(field) || undefined}
              data-asking={isAsking || undefined}
              disabled={!value}
              onClick={() => onSpeak(field)}
              aria-label={value ? `${p.field[field]}: ${value}. ${t.tapToHear}` : `${p.field[field]}: ${t.emptyField}`}
            >
              <span className="field-top">
                <FieldIcon field={field} />
                <span className="field-label">{p.field[field]}</span>
                {st === "confirmed" && (
                  <span className="field-ok">
                    <CheckIcon size={16} />
                  </span>
                )}
                {st === "unsure" && <span className="tag tag-unsure">{t.unsure}</span>}
                {st === "pending" && <span className="tag tag-later">{t.later}</span>}
              </span>
              {value ? (
                <span className="field-value" key={value}>
                  {value}
                </span>
              ) : isAsking ? (
                <span className="field-ask">{t.askingNow}</span>
              ) : (
                <span className="field-empty">{st === "pending" ? t.later : t.emptyField}</span>
              )}
              {field === "bp" && previousBp && <span className="field-was">{t.wasBp(previousBp)}</span>}
            </button>
          );
        })}
      </div>
    </article>
  );
}
