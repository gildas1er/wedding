"use client";

// Administration · onglet Paiements : interrupteur du paiement en ligne SasPay (migration 40).
// Désactivé : les couples ne voient plus le bouton « Payer » et passent par WhatsApp ; les paiements
// déjà commencés restent confirmés automatiquement.
import React, { useCallback, useEffect, useState } from 'react';
import { AlertCircle, CreditCard, Loader2 } from 'lucide-react';
import { useConfirm } from '../ui/ConfirmDialog';

type State = {
  onlinePayment: { enabled: boolean; available: boolean; configured: boolean; environment: 'live' | 'sandbox'; updatedAt: string | null; updatedBy: string | null };
};

const fmt = (iso: string) => new Date(iso).toLocaleString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });

export default function PaymentSwitch() {
  const { confirm, notify } = useConfirm();
  const [state, setState] = useState<State | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const res = await fetch('/api/admin/settings', { cache: 'no-store' }).catch(() => null);
    const json = await res?.json().catch(() => null);
    if (res?.ok && json?.onlinePayment) setState(json);
    else setError(json?.error ?? 'Le réglage n’a pas pu être lu.');
  }, []);

  useEffect(() => { queueMicrotask(() => { void load(); }); }, [load]);

  const p = state?.onlinePayment;

  const toggle = async () => {
    if (!p) return;
    const next = !p.enabled;
    const ok = await confirm({
      title: next ? 'Réactiver le paiement en ligne ?' : 'Désactiver le paiement en ligne ?',
      message: next
        ? 'Les couples verront de nouveau le bouton « Payer » et pourront activer leur palier par SasPay (Wave, Orange Money, MTN, Moov, carte).'
        : 'Les couples ne verront plus le bouton « Payer » : ils devront vous contacter sur WhatsApp pour activer leur palier. Les paiements déjà commencés seront tout de même confirmés.',
      confirmLabel: next ? 'Réactiver' : 'Désactiver',
      tone: next ? 'neutral' : 'danger',
    });
    if (!ok) return;
    setSaving(true); setError(null);
    const res = await fetch('/api/admin/settings', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ onlinePayment: next }) }).catch(() => null);
    const json = await res?.json().catch(() => null);
    if (res?.ok && json?.onlinePayment) { setState(json); notify(next ? 'Paiement en ligne réactivé' : 'Paiement en ligne désactivé'); }
    else setError(json?.error ?? 'Le réglage n’a pas pu être enregistré. Vérifiez votre connexion.');
    setSaving(false);
  };

  return (
    <section className="mb-4 rounded-2xl border border-slate-200 bg-white p-5" aria-labelledby="payment-switch-title">
      <div className="flex flex-wrap items-start gap-4">
        <div className={`grid h-11 w-11 shrink-0 place-items-center rounded-xl ${p?.enabled ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'}`}>
          <CreditCard className="h-5 w-5" />
        </div>
        <div className="min-w-0 flex-1">
          <h2 id="payment-switch-title" className="text-sm font-semibold text-ink">Paiement en ligne (SasPay)</h2>
          {!p ? (
            <p className="mt-1 text-sm text-slate-500">{error ?? 'Lecture du réglage…'}</p>
          ) : (
            <>
              <p className="mt-1 text-sm text-slate-600">
                {p.enabled
                  ? 'Activé : les couples paient leur palier en ligne et il s’active automatiquement.'
                  : 'Désactivé : les couples ne voient pas le bouton « Payer » et activent leur palier en vous contactant sur WhatsApp.'}
              </p>
              {p.updatedAt && <p className="mt-1 text-xs text-slate-400">Modifié le {fmt(p.updatedAt)}{p.updatedBy ? ` par ${p.updatedBy}` : ''}</p>}
            </>
          )}
        </div>
        {p && (
          <button
            type="button"
            role="switch"
            aria-checked={p.enabled}
            aria-label="Paiement en ligne SasPay"
            onClick={toggle}
            disabled={saving || !p.available}
            className={`relative inline-flex h-8 w-14 shrink-0 items-center rounded-full transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-500 disabled:opacity-50 ${p.enabled ? 'bg-emerald-600' : 'bg-slate-300'}`}
          >
            <span className={`grid h-6 w-6 place-items-center rounded-full bg-white shadow transition-transform ${p.enabled ? 'translate-x-7' : 'translate-x-1'}`}>
              {saving && <Loader2 className="h-3.5 w-3.5 animate-spin text-slate-500" />}
            </span>
          </button>
        )}
      </div>

      {p && !p.available && (
        <p className="mt-4 flex items-start gap-2 rounded-xl bg-amber-50 p-3 text-xs text-amber-900 ring-1 ring-amber-200">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          Le paiement en ligne est coupé. Pour pouvoir le réactiver d’ici, lancez la migration « 20261218_40_reglages_plateforme.sql » dans Supabase.
        </p>
      )}
      {p && p.available && !p.configured && (
        <p className="mt-4 flex items-start gap-2 rounded-xl bg-amber-50 p-3 text-xs text-amber-900 ring-1 ring-amber-200">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          Les clés SasPay manquent dans Vercel (SASPAY_SECRET_KEY, SASPAY_WEBHOOK_SECRET) : même activé, le paiement en ligne ne sera pas proposé.
        </p>
      )}
      {p && p.environment === 'sandbox' && (
        <p className="mt-3 text-xs text-slate-500">Mode test SasPay : seuls les administrateurs et les comptes de test voient le paiement en ligne.</p>
      )}
      {p && error && <p role="alert" className="mt-3 rounded-xl bg-rose-50 px-3 py-2 text-xs text-rose-700">{error}</p>}
    </section>
  );
}
