"use client";

// Studio : langue dans laquelle l'invitation s'ouvre, et version anglaise des textes écrits par le couple
// (migration 39). Le reste de la page (boutons, programme, dates) se traduit tout seul.
import React from 'react';
import { Languages } from 'lucide-react';
import type { PracticalInfo } from '../../lib/practical-info';
import { INFO_PRESETS } from '../../lib/practical-info';
import { EN_LIMITS, type CoupleContentEn } from '../../lib/i18n/couple-content';
import type { Lang } from '../../lib/i18n/core';

const inputClass = 'w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-[15px] text-ink outline-none transition-colors placeholder:text-slate-400 focus:border-amber-400';

const LANG_OPTIONS: { id: Lang; label: string; hint: string }[] = [
  { id: 'fr', label: 'Français', hint: 'L’invitation s’ouvre en français.' },
  { id: 'en', label: 'English', hint: 'L’invitation s’ouvre en anglais.' },
];

export default function LanguageEditor({ lang, content, invitationText, infos, onChangeLang, onChangeContent }: {
  lang: Lang;
  content: CoupleContentEn;
  invitationText: string;
  infos: PracticalInfo[];
  onChangeLang: (l: Lang) => void;
  onChangeContent: (c: CoupleContentEn) => void;
}) {
  const setInfo = (id: string, field: 'title' | 'text', value: string) => {
    const current = content.infos?.[id] ?? {};
    onChangeContent({ ...content, infos: { ...(content.infos ?? {}), [id]: { ...current, [field]: value } } });
  };

  return (
    <div className="space-y-6">
      <div role="radiogroup" aria-label="Langue de l'invitation" className="grid grid-cols-2 gap-2">
        {LANG_OPTIONS.map((o) => {
          const active = lang === o.id;
          return (
            <button key={o.id} type="button" role="radio" aria-checked={active} onClick={() => onChangeLang(o.id)}
              className={`rounded-2xl border px-4 py-3 text-left transition-colors ${active ? 'border-amber-400 bg-amber-50/60' : 'border-slate-200 bg-white hover:border-slate-300'}`}>
              <span className="block text-sm font-semibold text-ink" lang={o.id}>{o.label}</span>
              <span className="mt-0.5 block text-xs text-slate-500">{o.hint}</span>
            </button>
          );
        })}
      </div>
      <p className="flex items-start gap-2 text-xs leading-relaxed text-slate-500">
        <Languages className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
        Chaque invité peut changer de langue avec le bouton FR / EN de l&apos;invitation ; son choix est mémorisé.
        Les boutons, le programme et les dates sont traduits automatiquement. Seuls vos propres textes demandent une version anglaise.
      </p>

      <div className="space-y-4 rounded-2xl border border-slate-200/80 bg-slate-50/60 p-4">
        <div>
          <p className="text-sm font-semibold text-ink">Version anglaise de vos textes <span className="font-normal text-slate-500">(facultatif)</span></p>
          <p className="mt-0.5 text-xs text-slate-500">Un texte laissé vide s&apos;affiche en français dans la version anglaise.</p>
        </div>

        <label className="block space-y-1.5">
          <span className="text-xs font-semibold text-slate-600">Phrase d&apos;accroche · « {invitationText || 'Vous êtes invités'} »</span>
          <input type="text" lang="en" maxLength={EN_LIMITS.invitation_text} value={content.invitation_text ?? ''}
            onChange={(e) => onChangeContent({ ...content, invitation_text: e.target.value })}
            placeholder="Ex : You are invited" className={inputClass} />
        </label>

        {infos.map((info) => {
          const en = content.infos?.[info.id] ?? {};
          const frTitle = info.title || INFO_PRESETS[info.kind].title;
          return (
            <fieldset key={info.id} className="space-y-2 border-t border-slate-200/80 pt-4">
              <legend className="text-xs font-semibold text-slate-600">Rubrique « {frTitle} »</legend>
              <input type="text" lang="en" maxLength={EN_LIMITS.title} value={en.title ?? ''}
                onChange={(e) => setInfo(info.id, 'title', e.target.value)}
                placeholder="Titre en anglais" aria-label={`Titre en anglais de la rubrique ${frTitle}`} className={inputClass} />
              {info.text.trim() && (
                <textarea lang="en" maxLength={EN_LIMITS.text} rows={3} value={en.text ?? ''}
                  onChange={(e) => setInfo(info.id, 'text', e.target.value)}
                  placeholder={info.text} aria-label={`Texte en anglais de la rubrique ${frTitle}`} className={`${inputClass} resize-y`} />
              )}
            </fieldset>
          );
        })}
        {infos.length === 0 && <p className="text-xs text-slate-500">Vos infos pratiques apparaîtront ici dès que vous en ajouterez.</p>}
      </div>
    </div>
  );
}
