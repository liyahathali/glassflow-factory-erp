"use client";
/**
 * Tamil / English language support.
 *
 * Usage: `t("Truck management")` or `t("{n} records", { n: 5 })`.
 * The English text is the key, so untranslated text simply shows in English.
 * Switching language re-mounts the app tree (see LanguageProvider), so plain
 * function calls stay in sync without threading a hook through every component.
 */
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { TA } from "./i18n-ta";

export type Lang = "en" | "ta";
let current: Lang = "en";

export function t(en: string, vars?: Record<string, string | number>): string {
  let s = current === "ta" ? TA[en] ?? en : en;
  if (vars) for (const [k, v] of Object.entries(vars)) s = s.split(`{${k}}`).join(String(v));
  return s;
}
export const getLang = () => current;
/** Run fn with a temporary language (e.g. English for PDF, whose fonts lack Tamil glyphs) */
export function withLang<T>(l: Lang, fn: () => T): T {
  const prev = current; current = l;
  try { return fn(); } finally { current = prev; }
}

const Ctx = createContext<{ lang: Lang; setLang: (l: Lang) => void }>({ lang: "en", setLang: () => {} });
const KEY = "glassflow.lang";

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>("en");
  useEffect(() => {
    const saved = localStorage.getItem(KEY) as Lang | null;
    if (saved === "ta" || saved === "en") setLangState(saved);
  }, []);
  current = lang; // set before children render
  useEffect(() => { document.documentElement.lang = lang === "ta" ? "ta" : "en"; }, [lang]);
  const setLang = (l: Lang) => { localStorage.setItem(KEY, l); setLangState(l); };
  return (
    <Ctx.Provider value={{ lang, setLang }}>
      <div key={lang} className={lang === "ta" ? "lang-ta" : undefined}>{children}</div>
    </Ctx.Provider>
  );
}
export const useLanguage = () => useContext(Ctx);

/** Compact EN / தமிழ் switch */
export function LanguageToggle({ className = "" }: { className?: string }) {
  const { lang, setLang } = useLanguage();
  return (
    <div role="group" aria-label="Language / மொழி" className={`inline-flex rounded-xl border border-steel-200 p-0.5 text-xs font-medium dark:border-white/10 ${className}`}>
      {(["en", "ta"] as const).map((l) => (
        <button key={l} type="button" onClick={() => setLang(l)} aria-pressed={lang === l}
          className={`rounded-lg px-2.5 py-1.5 transition ${lang === l ? "bg-glass-600 text-white" : "text-steel-500 hover:text-steel-800 dark:hover:text-steel-200"}`}>
          {l === "en" ? "EN" : "தமிழ்"}
        </button>
      ))}
    </div>
  );
}

/** "Developed by liyahathali" credit */
export function DeveloperCredit({ className = "" }: { className?: string }) {
  return (
    <p className={`text-[11px] text-steel-500 ${className}`}>
      {t("Developed by")}{" "}
      <a href="https://github.com/liyahathali" target="_blank" rel="noopener noreferrer" className="font-semibold text-glass-600 hover:underline dark:text-glass-400">liyahathali</a>
    </p>
  );
}
export const tr = t;
