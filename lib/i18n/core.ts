// Langues du site (français par défaut, anglais).
// Ordre de décision : 1. choix mémorisé de la personne (bouton FR / EN, cookie ws_lang)
//                     2. pour une invitation : la langue choisie par le couple
//                     3. langue du téléphone ou du navigateur, puis pays (cookie ws_lang_auto, posé par proxy.ts)
// Les textes sont écrits en français dans le code ; la traduction anglaise est cherchée dans EN (lib/i18n/en.ts).

export type Lang = 'fr' | 'en';
export const LANGS: readonly Lang[] = ['fr', 'en'];
export const isLang = (v: unknown): v is Lang => v === 'fr' || v === 'en';

export const LANG_COOKIE = 'ws_lang';       // choix explicite de la personne
export const AUTO_COOKIE = 'ws_lang_auto';  // langue devinée (navigateur, puis pays)

// Pays où l'on parle couramment français (codes ISO) : ailleurs, l'anglais est proposé par défaut
export const FRANCOPHONE_COUNTRIES = new Set([
  'CI', 'FR', 'BE', 'CH', 'LU', 'MC', 'CA', 'SN', 'ML', 'BF', 'NE', 'TG', 'BJ', 'GN', 'CM', 'GA', 'CG', 'CD',
  'CF', 'TD', 'MG', 'DJ', 'KM', 'RW', 'BI', 'HT', 'MA', 'DZ', 'TN', 'MR', 'SC', 'VU', 'GP', 'MQ', 'GF', 'RE',
  'YT', 'PF', 'NC', 'PM', 'BL', 'MF', 'WF',
]);

// « fr-CI,fr;q=0.9,en;q=0.8 » -> première langue reconnue (fr ou en), sinon null
export function langFromAcceptLanguage(header: string | null | undefined): Lang | null {
  if (!header) return null;
  const tags = header
    .split(',')
    .map((part) => {
      const [tag, q] = part.trim().split(';q=');
      return { tag: tag.toLowerCase(), q: q ? Number(q) : 1 };
    })
    .filter((t) => t.tag && Number.isFinite(t.q))
    .sort((a, b) => b.q - a.q);
  for (const { tag } of tags) {
    const base = tag.split('-')[0];
    if (isLang(base)) return base;
  }
  return null;
}

export function langFromCountry(country: string | null | undefined): Lang | null {
  if (!country) return null;
  return FRANCOPHONE_COUNTRIES.has(country.toUpperCase()) ? 'fr' : 'en';
}

// Côté navigateur
function readCookie(name: string): string | null {
  if (typeof document === 'undefined') return null;
  const found = document.cookie.split('; ').find((c) => c.startsWith(`${name}=`));
  return found ? decodeURIComponent(found.slice(name.length + 1)) : null;
}

export function storedLang(): Lang | null {
  const v = readCookie(LANG_COOKIE);
  return isLang(v) ? v : null;
}

export function autoLang(): Lang {
  const cookie = readCookie(AUTO_COOKIE);
  if (isLang(cookie)) return cookie;
  if (typeof navigator !== 'undefined') {
    const fromBrowser = langFromAcceptLanguage((navigator.languages ?? [navigator.language]).join(','));
    if (fromBrowser) return fromBrowser;
  }
  return 'fr';
}

export function saveLang(lang: Lang) {
  if (typeof document === 'undefined') return;
  document.cookie = `${LANG_COOKIE}=${lang}; path=/; max-age=${60 * 60 * 24 * 365}; samesite=lax`;
  document.documentElement.lang = lang;
}

// « Plus que {n} jours » + { n: 3 } -> « Plus que 3 jours »
export function interpolate(text: string, vars?: Record<string, string | number>) {
  if (!vars) return text;
  return text.replace(/\{(\w+)\}/g, (all, key) => (key in vars ? String(vars[key]) : all));
}

export const dateLocale = (lang: Lang) => (lang === 'en' ? 'en-US' : 'fr-FR');
