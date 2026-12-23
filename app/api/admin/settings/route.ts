import { NextResponse } from 'next/server';
import { requireAdmin } from '../../../../lib/admin-server';
import { onlinePaymentSwitch, paymentsConfigured, saspayEnvironment } from '../../../../lib/premium-server';
import { crossSiteRefusal, isSameOrigin } from '../../../../lib/same-origin';
import { getLaunchOffer } from '../../../../lib/launch-offer-server';
import { isDay, launchOfferActive } from '../../../../lib/launch-offer';

// Réglages de la plateforme modifiables depuis l'administration (migration 40, table app_settings).
// Interrupteurs : paiement en ligne SasPay (« online_payment ») et offre de lancement -30 % (« launch_offer »).

async function state() {
  const [sw, offer] = await Promise.all([onlinePaymentSwitch(), getLaunchOffer()]);
  return {
    launchOffer: {
      enabled: offer.enabled,
      endsAt: offer.endsAt,             // dernier jour compris (AAAA-MM-JJ) ou null : sans date de fin
      active: launchOfferActive(offer), // activée et date de fin pas dépassée
      saved: offer.saved,               // false : jamais réglée ici (règle d'origine : jusqu'au 20 décembre 2026)
      available: offer.available,
      updatedAt: offer.updatedAt,
      updatedBy: offer.updatedBy,
    },
    onlinePayment: {
      enabled: sw.enabled,
      available: sw.available,          // false : migration 40 pas encore lancée
      configured: paymentsConfigured(), // clés SasPay présentes dans Vercel
      environment: saspayEnvironment(), // 'live' ou 'sandbox'
      updatedAt: sw.updatedAt,
      updatedBy: sw.updatedBy,
    },
  };
}

export async function GET() {
  const auth = await requireAdmin();
  if ('error' in auth) return auth.error;
  return NextResponse.json(await state());
}

export async function POST(request: Request) {
  if (!isSameOrigin(request)) return crossSiteRefusal();
  const auth = await requireAdmin();
  if ('error' in auth) return auth.error;
  const { db, email } = auth;
  const body = (await request.json().catch(() => ({}))) as { onlinePayment?: unknown; launchOffer?: { enabled?: unknown; endsAt?: unknown } };

  let row: { key: string; value: Record<string, unknown> };
  let action: string;
  let details: Record<string, unknown> = {};
  if (typeof body.onlinePayment === 'boolean') {
    row = { key: 'online_payment', value: { enabled: body.onlinePayment } };
    action = body.onlinePayment ? 'paiement_en_ligne_active' : 'paiement_en_ligne_desactive';
  } else if (body.launchOffer && typeof body.launchOffer.enabled === 'boolean') {
    const endsAt = body.launchOffer.endsAt ?? null;
    if (endsAt !== null && !isDay(endsAt)) return NextResponse.json({ error: 'Date de fin invalide.' }, { status: 400 });
    if (body.launchOffer.enabled && endsAt && Date.parse(`${endsAt}T00:00:00Z`) + 86_400_000 <= Date.now()) {
      return NextResponse.json({ error: 'Cette date de fin est déjà passée : choisissez une date à venir, ou aucune.' }, { status: 400 });
    }
    row = { key: 'launch_offer', value: { enabled: body.launchOffer.enabled, ends_at: endsAt } };
    action = body.launchOffer.enabled ? 'offre_lancement_activee' : 'offre_lancement_desactivee';
    details = endsAt ? { note: `jusqu’au ${endsAt.split('-').reverse().join('/')}` } : {};
  } else {
    return NextResponse.json({ error: 'Réglage inconnu.' }, { status: 400 });
  }

  const { error } = await db.from('app_settings').upsert(
    { ...row, updated_at: new Date().toISOString(), updated_by: email },
    { onConflict: 'key' },
  );
  if (error) {
    const missing = /app_settings|does not exist|schema cache/i.test(error.message);
    return NextResponse.json({ error: missing ? 'Lancez la migration 40 (réglages de la plateforme) dans Supabase.' : 'Le réglage n’a pas pu être enregistré.' }, { status: missing ? 409 : 500 });
  }
  await db.from('admin_actions').insert({ admin_email: email, marriage_id: null, couple: null, action, details }).then(() => undefined, () => undefined);
  return NextResponse.json(await state());
}
