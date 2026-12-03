// Version anglaise des textes écrits par le couple (colonne content_en, migration 39).
// Un texte sans version anglaise reste affiché dans sa version française.
import type { PracticalInfo } from '../practical-info';
import type { Lang } from './core';

export type CoupleContentEn = {
  invitation_text?: string;
  infos?: Record<string, { title?: string; text?: string }>;
};

export const EN_LIMITS = { invitation_text: 80, title: 60, text: 600 };

const clip = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : '');

// Lecture sûre (base ou aperçu du Studio)
export function readContentEn(raw: unknown): CoupleContentEn {
  const o = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const infosRaw = o.infos && typeof o.infos === 'object' && !Array.isArray(o.infos) ? (o.infos as Record<string, unknown>) : {};
  const infos: NonNullable<CoupleContentEn['infos']> = {};
  for (const [id, v] of Object.entries(infosRaw).slice(0, 24)) {
    if (!v || typeof v !== 'object') continue;
    const e = v as Record<string, unknown>;
    const title = clip(e.title, EN_LIMITS.title).trim();
    const text = clip(e.text, EN_LIMITS.text).trim();
    if (title || text) infos[id.slice(0, 64)] = { ...(title ? { title } : {}), ...(text ? { text } : {}) };
  }
  const invitation_text = clip(o.invitation_text, EN_LIMITS.invitation_text).trim();
  return { ...(invitation_text ? { invitation_text } : {}), ...(Object.keys(infos).length ? { infos } : {}) };
}

export function localizedInvitationText(fr: string | null | undefined, rawEn: unknown, lang: Lang): string | null | undefined {
  if (lang !== 'en') return fr;
  return readContentEn(rawEn).invitation_text || DEFAULT_TEXTS_EN[(fr ?? '').trim().toLowerCase()] || fr;
}

// Textes proposés par défaut dans le Studio : traduits même si le couple n'a pas écrit de version anglaise
const DEFAULT_TEXTS_EN: Record<string, string> = {
  'vous êtes invités': 'You are invited',
  'vous êtes invité': 'You are invited',
  'on se marie !': 'We’re getting married!',
  'on se marie': 'We’re getting married',
  'cérémonie de dot': 'Dowry ceremony',
  'save the date': 'Save the date',
};

export function localizeInfos(infos: PracticalInfo[], rawEn: unknown, lang: Lang): PracticalInfo[] {
  if (lang !== 'en') return infos;
  const en = readContentEn(rawEn).infos ?? {};
  return infos.map((i) => ({
    ...i,
    title: en[i.id]?.title || PRESET_TITLES_EN[i.title.trim().toLowerCase()] || i.title,
    text: en[i.id]?.text || i.text,
  }));
}

// Titres proposés par défaut pour les rubriques pratiques
const PRESET_TITLES_EN: Record<string, string> = {
  'dress code': 'Dress code',
  'une question ?': 'Any questions?',
  'hébergement': 'Accommodation',
  'accès & parking': 'Getting there & parking',
  'liste de cadeaux': 'Gift registry',
  'bon à savoir': 'Good to know',
};
