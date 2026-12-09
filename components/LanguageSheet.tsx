"use client";

import { useEffect, useRef } from "react";
import { CheckIcon, CloseIcon, MoonIcon, SunIcon, TextSizeIcon, ThemeAutoIcon } from "./icons";
import { THEMES, type Theme } from "@/lib/theme";
import type { LearnedWord } from "@/lib/learn/words";
import { LANG_INFO, LANGS, PACKS, type Lang } from "@/lib/i18n";

export type SheetMode = "app" | "voice";

/** The three letter sizes she can pick. Every size on the page is in rem, so one number scales it all. */
export const TEXT_SIZES = [1, 1.125, 1.25] as const;

interface Props {
  mode: SheetMode | null;
  uiLang: Lang;
  voiceLang: Lang;
  textSize: number;
  theme: Theme;
  onTheme: (theme: Theme) => void;
  learned: LearnedWord[];
  onForget: (from: string) => void;
  wellbeingOn: boolean;
  onWellbeing: (on: boolean) => void;
  onPick: (mode: SheetMode, lang: Lang) => void;
  onTextSize: (size: number) => void;
  onClose: () => void;
}

const displayNames = new Map<Lang, Intl.DisplayNames | null>();

/** A language's name in the language the screen is in: "Tamil", "तमिल". */
function languageName(l: Lang, uiLang: Lang): string {
  if (uiLang === "en") return LANG_INFO[l].english;
  if (!displayNames.has(uiLang)) {
    try {
      displayNames.set(uiLang, new Intl.DisplayNames([LANG_INFO[uiLang].locale], { type: "language" }));
    } catch {
      displayNames.set(uiLang, null);
    }
  }
  return displayNames.get(uiLang)?.of(l) ?? LANG_INFO[l].english;
}

/** The language picker: every language written in its own script, as big as a button can be. */
export function LanguageSheet({ mode, uiLang, voiceLang, textSize, theme, onTheme, learned, onForget, wellbeingOn, onWellbeing, onPick, onTextSize, onClose }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const t = PACKS[uiLang].ui;

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (mode && !d.open) d.showModal();
    if (!mode && d.open) d.close();
  }, [mode]);

  const current = mode === "voice" ? voiceLang : uiLang;

  return (
    <dialog
      ref={ref}
      className="sheet-dialog"
      aria-labelledby="lang-title"
      onClose={onClose}
      onClick={(e) => {
        // A tap on the backdrop closes the sheet.
        if (e.target === e.currentTarget) onClose();
      }}
    >
      {mode && (
        <div className="lang-sheet">
          <div className="lang-head">
            <div>
              <h2 id="lang-title">{mode === "voice" ? t.languageVoice : t.languageApp}</h2>
              <p>{mode === "voice" ? t.languageVoiceNote : t.languageAppNote}</p>
            </div>
            <button type="button" className="icon-btn" onClick={onClose} aria-label={t.close}>
              <CloseIcon />
            </button>
          </div>
          <ul className="lang-grid">
            {LANGS.map((l) => (
              <li key={l}>
                <button
                  type="button"
                  className="lang-tile"
                  lang={l}
                  aria-pressed={l === current}
                  onClick={() => onPick(mode, l)}
                >
                  <span className="lang-native">{LANG_INFO[l].native}</span>
                  {l !== uiLang && (
                    <span className="lang-local" lang={uiLang}>
                      {languageName(l, uiLang)}
                    </span>
                  )}
                  {l === current && (
                    <span className="lang-check">
                      <CheckIcon size={18} />
                    </span>
                  )}
                </button>
              </li>
            ))}
          </ul>
          {mode === "app" && (
            // Beside the screen language, because both are about reading the screen.
            <div className="text-size" role="group" aria-labelledby="text-size-title">
              <p id="text-size-title" className="text-size-title">
                <TextSizeIcon />
                {t.textSize}
              </p>
              <div className="text-size-row">
                {TEXT_SIZES.map((size) => (
                  <button
                    key={size}
                    type="button"
                    className="text-size-btn"
                    aria-pressed={size === textSize}
                    aria-label={`${t.textSize} ${Math.round(size * 100)}%`}
                    onClick={() => onTextSize(size)}
                  >
                    <span lang={uiLang} style={{ fontSize: `${size * 1.25}rem` }}>
                      {PACKS[uiLang].ui.textSizeSample}
                    </span>
                  </button>
                ))}
              </div>
              <p id="theme-title" className="text-size-title theme-title">
                <ThemeAutoIcon />
                {t.theme}
              </p>
              <div className="theme-row" role="group" aria-labelledby="theme-title">
                {THEMES.map((th) => (
                  <button key={th} type="button" className="theme-btn" aria-pressed={th === theme} onClick={() => onTheme(th)}>
                    {th === "light" ? <SunIcon /> : th === "dark" ? <MoonIcon /> : <ThemeAutoIcon />}
                    <span lang={uiLang}>{th === "light" ? t.themeLight : th === "dark" ? t.themeDark : t.themeAuto}</span>
                  </button>
                ))}
              </div>

              <section className="learned" aria-labelledby="learned-title">
                <p id="learned-title" className="text-size-title theme-title">
                  {t.learnedTitle}
                </p>
                {learned.length === 0 ? (
                  <p className="learned-none">{t.learnedNone}</p>
                ) : (
                  <ul className="learned-list">
                    {[...learned].reverse().map((w) => (
                      <li key={w.from}>
                        <span className="learned-pair">
                          <span className="learned-from">{w.from}</span>
                          <span aria-hidden="true">→</span>
                          <span className="learned-to">{w.to}</span>
                        </span>
                        <button type="button" className="learned-forget" onClick={() => onForget(w.from)}>
                          {t.forget}
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              <label className="wb-toggle">
                <input type="checkbox" checked={wellbeingOn} onChange={(e) => onWellbeing(e.target.checked)} />
                <span>{t.wbSetting}</span>
              </label>
            </div>
          )}
        </div>
      )}
    </dialog>
  );
}
