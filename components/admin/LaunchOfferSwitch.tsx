"use client";

// Administration · onglet Promos : activer ou désactiver l'offre de lancement -30 % (réglage « launch_offer », migration 40).
// Date de fin facultative : sans date, l'offre dure jusqu'à ce qu'on la désactive ici.
import React, { useCallback, useEffect, useState } from 'react';
import { AlertCircle, BadgePercent, Loader2 } from 'lucide-react';
import { useConfirm } from '../ui/ConfirmDialog';
import { LAUNCH_OFFER, launchEndLabel } from '../../lib/launch-offer';

type Offer = { enabled: boolean; endsAt: string | null; active: boolean; saved: boolean; available: boolean; updatedAt: string | null; updatedBy: string | null };

const fmt = (iso: string) => new Date(iso).toLocaleString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const todayUtc = () => new Date().toISOString().slice(0, 10);

export default function LaunchOfferSwitch() {
  const { confirm, notify } = useConfirm();
  const [offer, setOffer] = useState<Offer | null>(null);
  const [endsAt, setEndsAt] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const apply = (o: Offer) => { setOffer(o); setEndsAt(o.endsAt ?? ''); };

  const load = useCallback(async () => {
    const res = await fetch('/api/admin/settings', { cache: 'no-store' }).catch(() => null);
    const json = await res?.json().catch(() => null);
    if (res?.ok && json?.launchOffer) apply(json.launchOffer);
    else setError(json?.error ?? 'Le réglage n’a pas pu être lu.');
  }, []);

  useEffect(() => { queueMicrotask(() => { void load(); }); }, [load]);

  const save = async (enabled: boolean, end: string | null, message: string) => {
    setSaving(true); setError(null);
    const res = await fetch('/api/admin/settings', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ launchOffer: { enabled, endsAt: end } }),
    }).catch(() => null);
    const json = await res?.json().catch(() => null);
    if (res?.ok && json?.launchOffer) { apply(json.launchOffer); notify(message); }
    else setError(json?.error ?? 'Le réglage n’a pas pu être enregistré. Vérifiez votre connexion.');
    setSaving(false);
  };

  const toggle = async () => {
    if (!offer) return;
    const next = !offer.active;
    const end = endsAt || null;
    if (next && end && end < todayUtc()) { setError('Cette date de fin est déjà passée : choisissez une date à venir, ou effacez-la.'); return; }
    const endText = end ? `jusqu’au ${launchEndLabel({ enabled: true, endsAt: end })}` : 'sans date de fin (jusqu’à ce que vous la désactiviez)';
    const ok = await confirm({
      title: next ? `Activer l’offre de lancement -${LAUNCH_OFFER.percent} % ?` : `Désactiver l’offre de lancement -${LAUNCH_OFFER.percent} % ?`,
      message: next
        ? `La réduction s’appliquera toute seule sur la première formule des couples (Intime à Royal), ${endText}. Les bandeaux de l’offre réapparaissent sur le site.`
        : 'Les couples paieront le prix normal. Les bandeaux de l’offre disparaissent du site. Les formules déjà activées avec la réduction ne changent pas.',
      confirmLabel: next ? 'Activer' : 'Désactiver',
      tone: next ? 'neutral' : 'danger',
    });
    if (!ok) return;
    await save(next, end, next ? 'Offre de lancement activée' : 'Offre de lancement désactivée');
  };

  const dateChanged = offer ? (endsAt || null) !== offer.endsAt : false;
  const expired = offer ? offer.enabled && !offer.active : false;

  return (
    <section className="mb-4 rounded-2xl border border-slate-200 bg-white p-5" aria-labelledby="launch-offer-title">
      <div className="flex flex-wrap items-start gap-4">
        <div className={`grid h-11 w-11 shrink-0 place-items-center rounded-xl ${offer?.active ? 'bg-amber-50 text-amber-700' : 'bg-slate-100 text-slate-500'}`}>
          <BadgePercent className="h-5 w-5" />
        </div>
        <div className="min-w-0 flex-1">
          <h2 id="launch-offer-title" className="text-sm font-semibold text-ink">Offre de lancement -{LAUNCH_OFFER.percent} %</h2>
          {!offer ? (
            <p className="mt-1 text-sm text-slate-500">{error ?? 'Lecture du réglage…'}</p>
          ) : (
            <>
              <p className="mt-1 text-sm text-slate-600">
                {offer.active
                  ? `Active${offer.endsAt ? ` jusqu’au ${launchEndLabel(offer)}` : ', sans date de fin'} : -${LAUNCH_OFFER.percent} % sur la première formule, appliqué automatiquement.`
                  : expired
                    ? `Terminée le ${launchEndLabel(offer)} : les couples paient le prix normal.`
                    : 'Désactivée : les couples paient le prix normal et les bandeaux de l’offre sont masqués.'}
              </p>
              {offer.updatedAt && <p className="mt-1 text-xs text-slate-400">Modifié le {fmt(offer.updatedAt)}{offer.updatedBy ? ` par ${offer.updatedBy}` : ''}</p>}
            </>
          )}
        </div>
        {offer && (
          <button
            type="button"
            role="switch"
            aria-checked={offer.active}
            aria-label={`Offre de lancement -${LAUNCH_OFFER.percent} %`}
            onClick={toggle}
            disabled={saving || !offer.available}
            className={`relative inline-flex h-8 w-14 shrink-0 items-center rounded-full transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-500 disabled:opacity-50 ${offer.active ? 'bg-emerald-600' : 'bg-slate-300'}`}
          >
            <span className={`grid h-6 w-6 place-items-center rounded-full bg-white shadow transition-transform ${offer.active ? 'translate-x-7' : 'translate-x-1'}`}>
              {saving && <Loader2 className="h-3.5 w-3.5 animate-spin text-slate-500" />}
            </span>
          </button>
        )}
      </div>

      {offer && offer.available && (
        <div className="mt-4 flex flex-wrap items-end gap-3 border-t border-slate-100 pt-4">
          <label className="block">
            <span className="text-xs font-semibold text-slate-600">Dernier jour de l’offre <span className="font-normal text-slate-400">(facultatif)</span></span>
            <input type="date" value={endsAt} min={todayUtc()} onChange={(e) => { setEndsAt(e.target.value); setError(null); }}
              className="mt-1 block rounded-xl border border-slate-200 px-3 py-2 text-sm text-ink outline-none focus:border-amber-400" />
          </label>
          {endsAt && <button type="button" onClick={() => setEndsAt('')} className="pb-2 text-xs font-semibold text-slate-500 underline underline-offset-2">Sans date de fin</button>}
          {offer.active && dateChanged && (
            <button type="button" disabled={saving} onClick={() => save(true, endsAt || null, 'Date de fin enregistrée')}
              className="rounded-xl bg-ink px-4 py-2 text-xs font-semibold text-white disabled:opacity-50">
              Enregistrer la date
            </button>
          )}
          <p className="w-full text-xs text-slate-500">Le jour choisi est compris (fin à minuit, heure d’Abidjan). Les textes du site affichent « jusqu’au … » seulement s’il y a une date.</p>
        </div>
      )}

      {offer && !offer.available && (
        <p className="mt-4 flex items-start gap-2 rounded-xl bg-amber-50 p-3 text-xs text-amber-900 ring-1 ring-amber-200">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          Pour régler l’offre d’ici, lancez la migration « 20261218_40_reglages_plateforme.sql » dans Supabase.
        </p>
      )}
      {offer && error && <p role="alert" className="mt-3 rounded-xl bg-rose-50 px-3 py-2 text-xs text-rose-700">{error}</p>}
    </section>
  );
}
