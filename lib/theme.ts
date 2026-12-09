/*
  Light or dark screen. "auto" follows the phone's own setting. The choice
  lives in boldidi.settings.theme; the resolved theme is written on <html>
  as data-theme, which the CSS reads.
*/
export type Theme = "auto" | "light" | "dark";
export const THEMES: readonly Theme[] = ["light", "dark", "auto"];

const BAR = { light: "#1f2766", dark: "#141a4a" } as const;

export function isTheme(x: unknown): x is Theme {
  return x === "auto" || x === "light" || x === "dark";
}

export function resolveTheme(theme: Theme): "light" | "dark" {
  if (theme !== "auto") return theme;
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

/** Paint the page and the phone's status bar in the chosen theme. */
export function applyTheme(theme: Theme): void {
  const resolved = resolveTheme(theme);
  document.documentElement.dataset.theme = resolved;
  document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]').forEach((m) => {
    // In auto each tag keeps its own media query; a fixed choice paints both the same.
    const forDark = (m.media || "").includes("dark");
    m.content = theme === "auto" ? BAR[forDark ? "dark" : "light"] : BAR[resolved];
  });
}

/**
 * Runs in <head> before the page is drawn, so a dark-mode phone never
 * flashes a white page. Kept tiny and dependency-free on purpose.
 */
export const THEME_BOOT = `(function(){try{var t=(JSON.parse(localStorage.getItem("boldidi.settings")||"{}").theme)||"auto";if(t==="auto")t=matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light";document.documentElement.dataset.theme=t==="dark"?"dark":"light"}catch(e){document.documentElement.dataset.theme="light"}})()`;
