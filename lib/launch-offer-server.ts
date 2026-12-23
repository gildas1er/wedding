import { serviceSupabase } from './premium-server';
import { DEFAULT_LAUNCH_OFFER, readLaunchOffer, type LaunchOfferState } from './launch-offer';

// Offre de lancement telle que réglée dans l'administration (table app_settings, clé « launch_offer »).
// Pas encore réglée, ou réglage illisible : règle d'origine (jusqu'au 20 décembre 2026).
export async function getLaunchOffer(): Promise<LaunchOfferState & { saved: boolean; available: boolean; updatedAt: string | null; updatedBy: string | null }> {
  const none = { ...DEFAULT_LAUNCH_OFFER, saved: false, available: false, updatedAt: null, updatedBy: null };
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return none;
  const { data, error } = await serviceSupabase().from('app_settings')
    .select('value, updated_at, updated_by').eq('key', 'launch_offer').maybeSingle();
  if (error) return none;
  const state = readLaunchOffer(data?.value);
  if (!state) return { ...none, available: true };
  return { ...state, saved: true, available: true, updatedAt: data?.updated_at ?? null, updatedBy: data?.updated_by ?? null };
}
