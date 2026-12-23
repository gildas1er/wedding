// Offre de lancement : -30 % sur la PREMIÈRE formule d'un couple (Intime à Royal).
// - Activée ou désactivée depuis l'administration (onglet Promos, réglage « launch_offer » de la table app_settings,
//   migration 40), avec une date de fin facultative (jour compris, heure d'Abidjan = UTC).
//   Sans réglage enregistré : règle d'origine, offre jusqu'au 20 décembre 2026.
// - Sans code à saisir : la réduction est calculée toute seule.
// - Pas pour une montée de palier (le couple a déjà une formule), ni la prolongation, ni le sur-mesure.
// - Non cumulable avec un code promo ou de parrainage : la réduction la plus avantageuse s'applique.
// - Date qui compte : celle de l'activation de la formule.
import { discountFor, type AppliedCode } from './promo';

export const LAUNCH_OFFER = { percent: 30 } as const;

// État de l'offre : activée ou non, et dernier jour (« AAAA-MM-JJ », compris) ou aucune date de fin
export type LaunchOfferState = { enabled: boolean; endsAt: string | null };
export const DEFAULT_LAUNCH_OFFER: LaunchOfferState = { enabled: true, endsAt: '2026-12-20' };

const DAY = 24 * 60 * 60 * 1000;
export const isDay = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`));

export const launchOfferActive = (state: LaunchOfferState = DEFAULT_LAUNCH_OFFER, now: number = Date.now()) =>
  state.enabled && (!state.endsAt || now < Date.parse(`${state.endsAt}T00:00:00Z`) + DAY);

// « 20 décembre 2026 » / « 20 déc. » (null sans date de fin)
export function launchEndLabel(state: LaunchOfferState, short = false) {
  if (!state.endsAt) return null;
  const d = new Date(`${state.endsAt}T12:00:00Z`);
  return d.toLocaleDateString('fr-FR', short ? { day: 'numeric', month: 'short', timeZone: 'UTC' } : { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
}

// Lecture sûre du réglage enregistré
export function readLaunchOffer(raw: unknown): LaunchOfferState | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as { enabled?: unknown; ends_at?: unknown };
  return { enabled: o.enabled === true, endsAt: isDay(o.ends_at) ? o.ends_at : null };
}

// Montant de la réduction, arrondi à la centaine (50 000 F → 15 000 F)
export const launchDiscount = (price: number) => (price > 0 ? Math.round((price * LAUNCH_OFFER.percent) / 100 / 100) * 100 : 0);

// Premier paiement : le couple n'a encore aucune formule payée
export const isFirstPurchase = (m: { tier?: string | null; plan?: string | null } | null | undefined) =>
  !m?.tier && m?.plan !== 'premium';

export type Reduction = { kind: 'launch'; discount: number } | { kind: 'code'; discount: number; code: string };

// Meilleure réduction pour un prix : offre de lancement (si elle s'applique) ou code saisi, jamais les deux
export function bestReduction(price: number, { launch, code }: { launch: boolean; code?: Pick<AppliedCode, 'code' | 'discount_type' | 'discount_value'> | null }): Reduction | null {
  const fromLaunch = launch ? launchDiscount(price) : 0;
  const fromCode = code ? discountFor(price, code) : 0;
  if (fromLaunch <= 0 && fromCode <= 0) return null;
  return fromLaunch >= fromCode ? { kind: 'launch', discount: fromLaunch } : { kind: 'code', discount: fromCode, code: code!.code };
}
