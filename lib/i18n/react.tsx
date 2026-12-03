"use client";

// Langue des pages : contexte React, fonction t() et bouton FR / EN.
// Sans fournisseur (I18nProvider), tout reste en français : les écrans pas encore traduits ne changent pas.
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { EN } from './en';
import { autoLang, dateLocale, interpolate, saveLang, storedLang, type Lang } from './core';

export type TFunction = (fr: string, vars?: Record<string, string | number>) => string;

type I18n = { lang: Lang; setLang: (l: Lang) => void; setPreferred: (l: Lang | null) => void; t: TFunction; locale: string };

const translate = (lang: Lang): TFunction => (fr, vars) => interpolate(lang === 'en' ? EN[fr] ?? fr : fr, vars);

const I18nContext = createContext<I18n>({ lang: 'fr', setLang: () => {}, setPreferred: () => {}, t: translate('fr'), locale: 'fr-FR' });

// preferred : langue proposée par la page quand la personne n'a rien choisi (ex. langue de l'invitation choisie par le couple)
export function I18nProvider({ preferred, children }: { preferred?: Lang | null; children: React.ReactNode }) {
  // Premier affichage en français (identique au rendu serveur), puis la bonne langue dès le chargement
  const [chosen, setChosen] = useState<Lang | null>(null);
  const [auto, setAuto] = useState<Lang>('fr');
  // Langue proposée une fois les données chargées (ex. invitation : langue choisie par le couple)
  const [late, setLate] = useState<Lang | null>(null);

  useEffect(() => {
    // Lecture des cookies du navigateur après le premier rendu (même rendu côté serveur et navigateur)
    queueMicrotask(() => {
      setChosen(storedLang());
      setAuto(autoLang());
    });
  }, []);

  const lang: Lang = chosen ?? late ?? preferred ?? auto;

  useEffect(() => { document.documentElement.lang = lang; }, [lang]);

  const setLang = useCallback((l: Lang) => { saveLang(l); setChosen(l); }, []);
  const setPreferred = useCallback((l: Lang | null) => setLate(l), []);
  const value = useMemo(() => ({ lang, setLang, setPreferred, t: translate(lang), locale: dateLocale(lang) }), [lang, setLang, setPreferred]);
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export const useI18n = () => useContext(I18nContext);
export const useT = () => useContext(I18nContext).t;

// Bouton FR / EN
export function LangSwitch({ className = '', tone = 'light' }: { className?: string; tone?: 'light' | 'dark' }) {
  const { lang, setLang } = useI18n();
  const base = tone === 'dark' ? 'bg-black/55 text-white ring-white/25' : 'bg-white/85 text-slate-600 ring-slate-200';
  return (
    <div role="group" aria-label={lang === 'en' ? 'Language' : 'Langue'} className={`inline-flex items-center rounded-full p-0.5 text-[11px] font-bold shadow-lg ring-1 backdrop-blur-md ${base} ${className}`}>
      {(['fr', 'en'] as const).map((l) => (
        <button
          key={l}
          type="button"
          onClick={() => setLang(l)}
          aria-pressed={lang === l}
          lang={l}
          aria-label={l === 'fr' ? 'Français' : 'English'}
          className={`min-h-[32px] min-w-[38px] rounded-full px-2.5 uppercase tracking-wide transition-colors ${lang === l ? 'bg-[var(--wed-primary,#9e3a55)] text-[var(--wed-on-primary,#fff)]' : ''}`}
        >
          {l}
        </button>
      ))}
    </div>
  );
}
