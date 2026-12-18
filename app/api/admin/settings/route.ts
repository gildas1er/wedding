import { NextResponse } from 'next/server';
import { requireAdmin } from '../../../../lib/admin-server';
import { onlinePaymentSwitch, paymentsConfigured, saspayEnvironment } from '../../../../lib/premium-server';
import { crossSiteRefusal, isSameOrigin } from '../../../../lib/same-origin';

// Réglages de la plateforme modifiables depuis l'administration (migration 40, table app_settings).
// Pour l'instant : l'interrupteur du paiement en ligne SasPay.

async function state() {
  const sw = await onlinePaymentSwitch();
  return {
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
  const body = (await request.json().catch(() => ({}))) as { onlinePayment?: unknown };
  if (typeof body.onlinePayment !== 'boolean') return NextResponse.json({ error: 'Réglage inconnu.' }, { status: 400 });

  const { error } = await db.from('app_settings').upsert(
    { key: 'online_payment', value: { enabled: body.onlinePayment }, updated_at: new Date().toISOString(), updated_by: email },
    { onConflict: 'key' },
  );
  if (error) {
    const missing = /app_settings|does not exist|schema cache/i.test(error.message);
    return NextResponse.json({ error: missing ? 'Lancez la migration 40 (réglages de la plateforme) dans Supabase.' : 'Le réglage n’a pas pu être enregistré.' }, { status: missing ? 409 : 500 });
  }
  await db.from('admin_actions').insert({
    admin_email: email, marriage_id: null, couple: null,
    action: body.onlinePayment ? 'paiement_en_ligne_active' : 'paiement_en_ligne_desactive', details: {},
  }).then(() => undefined, () => undefined);
  return NextResponse.json(await state());
}
