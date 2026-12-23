import { NextResponse } from 'next/server';
import { getLaunchOffer } from '../../../lib/launch-offer-server';
import { launchOfferActive } from '../../../lib/launch-offer';

// Offre de lancement, pour l'affichage dans le navigateur (bandeaux, tarifs). Le prix réel est toujours recalculé par le serveur.
export async function GET() {
  const offer = await getLaunchOffer();
  return NextResponse.json(
    { active: launchOfferActive(offer), endsAt: offer.endsAt },
    { headers: { 'Cache-Control': 'public, max-age=0, s-maxage=30, stale-while-revalidate=60' } },
  );
}
