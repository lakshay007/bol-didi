"use client";

import { useState } from "react";
import { dueList, monthlyReport } from "@/lib/data/registers";
import type { Db } from "@/lib/data/store";
import { monthYear, PACKS, personName, shortDate, type Lang, type Pack } from "@/lib/i18n";
import { LIMITS, needsReferral } from "@/lib/rules/alerts";
import type { Visit } from "@/lib/types";
import type { Flag } from "@/lib/data/checkins";
import { alertText, fieldValue } from "@/lib/flow/speech";
import { ChevronIcon, SearchIcon, SendIcon } from "./icons";
import { PdfButton } from "./PdfButton";
import type { RegisterTab as Tab } from "@/lib/flow/navigate";


interface Props {
  db: Db;
  today: string;
  newest: string | null;
  lang: Lang;
  /** The language the woman's check-in speaks (the voice language). */
  voiceLang: Lang;
  /** Women whose phone check-in reported a danger sign. */
  flags: Flag[];
  /** Visits recorded since the page was last sent to the ANM. */
  unsent: number;
  onExport: () => void;
  /** Print the report on this tab, or save it as a PDF. */
  makePdf: (kind: Tab) => Promise<File>;
  /** Which register is showing, so a spoken "due list" can open it. */
  tab: Tab;
  onTab: (tab: Tab) => void;
}

/** Name search: either spelling (Devanagari or English), any part, any case. */
function matches(who: { name: string; nameEn?: string }, find: string): boolean {
  const q = find.trim().toLowerCase();
  if (!q) return true;
  return who.name.toLowerCase().includes(q) || (who.nameEn ?? "").toLowerCase().includes(q);
}

function isHighBp(v: Visit): boolean {
  return !!v.bp && (v.bp.sys >= LIMITS.highBp.sys || v.bp.dia >= LIMITS.highBp.dia);
}

function AncRegister({ db, newest, lang, find }: Pick<Props, "db" | "newest" | "lang"> & { find: string }) {
  const p = PACKS[lang];
  const visits = db.visits.filter((v) => matches(v, find)).sort((a, b) => b.createdAt - a.createdAt);
  if (!visits.length) return <p className="empty-records">{p.ui.tabAnc} · 0</p>;
  return (
    <div className="records">
      {visits.map((v) => (
        <details key={v.id} data-new={v.id === newest || undefined}>
          <summary>
            <strong>{personName(lang, v)}</strong>
            <span>{shortDate(v.date, lang)}</span>
            <ChevronIcon />
            <span data-high={isHighBp(v) || undefined}>
              {p.field.bp} {fieldValue("bp", v)?.[lang] ?? p.ui.pending}
            </span>
            {needsReferral(v.alerts) && (
              <span className={v.referralClosed ? "tag tag-done" : "tag tag-refer"}>
                {v.referralClosed ? p.ui.referDone : p.ui.refer}
              </span>
            )}
            {!!v.pendingFields.length && <span className="tag tag-later">{p.ui.pending}</span>}
          </summary>
          <dl>
            {(["month", "weight", "symptoms", "ifa", "nextVisit"] as const).map((k) => (
              <div key={k}>
                <dt>{p.field[k]}</dt>
                <dd>{fieldValue(k, v)?.[lang] ?? (v.pendingFields.includes(k) ? p.ui.pending : p.ui.emptyField)}</dd>
              </div>
            ))}
          </dl>
          {v.alerts.map((a) => (
            <p className="record-alert" key={a.code}>
              {alertText(a)[lang]}
            </p>
          ))}
        </details>
      ))}
    </div>
  );
}

function when(p: Pack, lang: Lang, inDays: number | undefined, due: string | undefined) {
  if (inDays === undefined || !due) return { text: p.ui.noDate, tone: "none" };
  if (inDays < 0) return { text: p.ui.overdue(-inDays), tone: "late" };
  if (inDays === 0) return { text: p.ui.dueToday, tone: "now" };
  if (inDays === 1) return { text: p.ui.dueTomorrow, tone: "soon" };
  return { text: shortDate(due, lang), tone: "none" };
}

function DueList({
  db,
  today,
  lang,
  voiceLang,
  flags,
  find,
}: Pick<Props, "db" | "today" | "lang" | "voiceLang" | "flags"> & { find: string }) {
  const p = PACKS[lang];
  const flagOf = new Map(flags.map((f) => [f.checkin.patientId, f]));
  // A woman whose check-in reported a danger sign goes to the top, call-now first.
  const rank = (id: string) => {
    const f = flagOf.get(id);
    return f ? (f.level === "call" ? 0 : 1) : 2;
  };
  const rows = dueList(db.patients, db.visits, today, db.attempts)
    .filter((r) => matches(r.patient, find))
    .map((r, i) => ({ ...r, i }))
    .sort((a, b) => rank(a.patient.id) - rank(b.patient.id) || a.i - b.i);
  return (
    <ul className="due">
      {!rows.length && <li>{p.ui.tabDue} · 0</li>}
      {rows.map(({ patient, due, inDays, newbornDay }) => {
        const w = when(p, lang, inDays, due);
        const flag = flagOf.get(patient.id);
        const village = lang === "hi" || lang === "mr" ? patient.village : (patient.villageEn ?? patient.village);
        return (
          <li key={patient.id}>
            <span className="due-who">
              <span className="due-name">{personName(lang, patient)}</span>
              <span className="due-meta">
                {[
                  village,
                  patient.newborn
                    ? newbornDay
                      ? "HBNC " + newbornDay
                      : "HBNC ✓"
                    : patient.month
                      ? p.monthOf(patient.month)
                      : "",
                ]
                  .filter(Boolean)
                  .join(", ")}
              </span>
              {flag && (
                <span className="tag tag-checkin" data-level={flag.level}>
                  {p.ui.checkinTag(flag.checkin.said.map((s) => p.symptom[s]).join(", "))}
                </span>
              )}
              <a
                className="due-checkin"
                href={`/checkin?p=${patient.id}&lang=${voiceLang}&n=${encodeURIComponent(personName(voiceLang, patient))}`}
                target="_blank"
                rel="noopener"
              >
                {p.ui.checkinLink}
              </a>
            </span>
            <span className="due-when" data-tone={w.tone}>
              {w.text}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

function Monthly({ db, today, lang }: Pick<Props, "db" | "today" | "lang">) {
  const p = PACKS[lang];
  const r = monthlyReport(db.visits, today);
  const lines: { label: string; n: number; flag?: boolean }[] = [
    { label: p.ui.reportVisits, n: r.visits },
    { label: p.ui.reportWomen, n: r.women },
    { label: p.ui.reportHighBp, n: r.highBp, flag: true },
    { label: p.ui.reportReferred, n: r.referrals, flag: true },
    { label: p.ui.reportClosed, n: r.referralsClosed },
    { label: p.ui.reportSymptoms, n: r.withDangerSigns },
    { label: p.ui.reportNoIron, n: r.ifaNotTaken },
    { label: p.ui.reportIncomplete, n: r.incomplete },
  ];
  return (
    <div className="report">
      <p className="report-month">{monthYear(today, lang)}</p>
      <dl>
        {lines.map((l) => (
          <div key={l.label} data-flag={(l.flag && l.n > 0) || undefined}>
            <dt>{l.label}</dt>
            <dd>{l.n}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

/** The same saved visits, laid out the three ways she has to report them. */
export function Registers({ db, today, newest, lang, voiceLang, flags, unsent, onExport, makePdf, tab, onTab: setTab }: Props) {
  const [find, setFind] = useState("");
  const t = PACKS[lang].ui;
  const tabs: { id: Tab; label: string }[] = [
    { id: "anc", label: t.tabAnc },
    { id: "due", label: t.tabDue },
    { id: "month", label: t.tabMonth },
  ];
  return (
    <section className="books" aria-labelledby="books-title">
      <div className="books-head">
        <h2 id="books-title" className="section-title">
          {t.registersTitle}
        </h2>
        <button type="button" className="export-btn" onClick={onExport}>
          <SendIcon size={18} />
          <span>{t.exportOpen}</span>
          {unsent > 0 && (
            <span className="export-count" aria-label={t.unsent(unsent)}>
              {unsent}
            </span>
          )}
        </button>
      </div>
      <div className="tabs" role="tablist" aria-label={t.registersTitle}>
        {tabs.map((x) => (
          <button
            key={x.id}
            type="button"
            role="tab"
            id={`tab-${x.id}`}
            aria-selected={tab === x.id}
            aria-controls="register-panel"
            onClick={(e) => {
              setTab(x.id);
              e.currentTarget.closest(".register-access")?.scrollIntoView({ block: "start" });
            }}
          >
            {x.label}
          </button>
        ))}
      </div>
      {tab !== "month" && db.patients.length > 4 && (
        <label className="find">
          <SearchIcon />
          <input
            type="search"
            value={find}
            placeholder={t.searchName}
            aria-label={t.searchName}
            onChange={(e) => setFind(e.target.value)}
          />
        </label>
      )}
      <div className="tab-panel" role="tabpanel" id="register-panel" aria-labelledby={`tab-${tab}`}>
        {tab === "anc" && <AncRegister db={db} newest={newest} lang={lang} find={find} />}
        {tab === "due" && <DueList db={db} today={today} lang={lang} voiceLang={voiceLang} flags={flags} find={find} />}
        {tab === "month" && <Monthly db={db} today={today} lang={lang} />}
      </div>
      <PdfButton className="page-btn-main print-tab" label={t.printSheet} make={() => makePdf(tab)} />
    </section>
  );
}
