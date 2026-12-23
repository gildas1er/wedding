"use client";

// Fiche d'un couple dans l'administration : informations, formule, invités et actions.
import React, { useState } from 'react';
import { motion } from 'framer-motion';
import {
  X, Mail, Phone, MessageCircle, ExternalLink, Crown, CalendarDays, Clock, Users, Ban, RotateCcw,
  Trash2, Loader2, CalendarPlus, Banknote, ArrowDownCircle, Check, Ticket, Gift, KeyRound,
} from 'lucide-react';
import { TIERS, formatXof, tierById, upgradePrice } from '../../lib/plan';
import { EXTENSION_MONTHS, EXTENSION_PRICE_XOF } from '../../lib/lifecycle';
import { useConfirm } from '../ui/ConfirmDialog';
import { REFERRAL_REWARD_XOF, describeDiscount, discountFor, type AppliedCode } from '../../lib/promo';
import { LAUNCH_OFFER, bestReduction, launchDiscount } from '../../lib/launch-offer';
import { useLaunchOfferState } from '../promo/LaunchOffer';

export type AdminCouple = {
  id: string; ref: string; userId: string | null; couple: string; email: string | null; phone: string | null; loginPhone?: string | null; provider: string | null;
  createdAt: string | null; lastSignIn: string | null; banned: boolean; weddingDate: string | null; city: string | null;
  phase: 'active' | 'souvenir'; deleteAt: string | null; plan: string; premium: boolean; tier: string | null;
  premiumUntil: string | null; keptUntil: string | null; limit: number | null; byPersons: boolean; used: number;
  fiches: number; persons: number; confirmed: number; declined: number; pending: number; paid: number; template: string;
  arrivedFiches: number; arrivedPersons: number; expectedPersons: number;
  referralCode?: string | null; referredBy?: string | null; referredByName?: string | null; rewardPaidAt?: string | null;
  code?: AppliedCode | null;
};

export const tierLabel = (c: Pick<AdminCouple, 'premium' | 'tier'>) =>
  !c.premium ? 'Gratuit' : tierById(c.tier)?.label ?? (c.tier === 'sur_mesure' ? 'Sur mesure' : 'Illimité');

export const fmtDate = (iso: string | null, withTime = false) =>
  iso ? new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric', ...(withTime ? { hour: '2-digit', minute: '2-digit' } : {}) }) : '—';

export function daysTo(iso: string | null) {
  if (!iso) return null;
  const d = new Date(`${iso.slice(0, 10)}T00:00:00`);
  const t = new Date(); t.setHours(0, 0, 0, 0);
  return Math.round((d.getTime() - t.getTime()) / 86_400_000);
}

const waLink = (phone: string) => `https://api.whatsapp.com/send?phone=${phone.replace(/[^\d]/g, '').replace(/^0(?=\d{9}$)/, '2250')}`;
const input = 'w-full min-w-0 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-ink outline-none focus:border-amber-400';

export default function CoupleDrawer({ couple: c, onClose, onAction }: {
  couple: AdminCouple;
  onClose: () => void;
  onAction: (action: string, payload?: Record<string, unknown>) => Promise<boolean>;
}) {
  const { confirm } = useConfirm();
  const currentTier = c.premium ? c.tier : null;
  const nextTier = TIERS.find((t) => t.max >= c.persons && (!tierById(currentTier) || t.max > tierById(currentTier)!.max)) ?? TIERS[TIERS.length - 1];
  // Code saisi par le couple, encore utilisable : déduit du montant proposé (décochable)
  const usableCode = c.code && c.code.valid && !c.code.used ? c.code : null;
  // Offre de lancement : première formule activée aujourd'hui (date d'activation), non cumulable avec un code
  const launchOffer = useLaunchOfferState();
  const launchOn = launchOffer.active;
  const launchNow = launchOn && !c.premium && !c.tier;
  const baseFor = (id: string) => (tierById(id) ? upgradePrice(currentTier, id as never) : 0);
  const bestFor = (id: string) => (tierById(id) ? bestReduction(baseFor(id), { launch: launchNow, code: usableCode }) : null);
  const [useCode, setUseCode] = useState(bestFor(nextTier.id)?.kind === 'code');
  const [useLaunch, setUseLaunch] = useState(bestFor(nextTier.id)?.kind === 'launch');
  const priceFor = (id: string, withCode: boolean, withLaunch: boolean) => {
    if (!tierById(id)) return '';
    const base = baseFor(id);
    const cut = withLaunch && launchNow ? launchDiscount(base) : withCode ? discountFor(base, usableCode) : 0;
    return String(base - cut);
  };
  const [tier, setTier] = useState<string>(nextTier.id);
  const [limit, setLimit] = useState('400');
  const [amount, setAmount] = useState(priceFor(nextTier.id, bestFor(nextTier.id)?.kind === 'code', bestFor(nextTier.id)?.kind === 'launch'));
  const [rewardAmount, setRewardAmount] = useState(String(REFERRAL_REWARD_XOF));
  const [note, setNote] = useState('');
  const [extAmount, setExtAmount] = useState(String(EXTENSION_PRICE_XOF));
  const [payAmount, setPayAmount] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [deleteWord, setDeleteWord] = useState('');
  const [tempPassword, setTempPassword] = useState<string | null>(null);
  const [tempError, setTempError] = useState<string | null>(null);

  // Mot de passe provisoire : la route le renvoie une seule fois, il n'est pas gardé ailleurs
  const makeTempPassword = async () => {
    setBusy('temp');
    setTempError(null);
    const res = await fetch(`/api/admin/couples/${c.id}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'temp_password' }) }).catch(() => null);
    const out = res ? await res.json().catch(() => ({})) : {};
    if (res?.ok && out.password) setTempPassword(out.password);
    else setTempError(out.error || 'Le mot de passe n’a pas pu être créé.');
    setBusy(null);
  };
  const tempMessage = tempPassword
    ? `Bonjour ${c.couple}, voici votre mot de passe provisoire WeddingStudio : ${tempPassword}\nConnectez-vous avec votre numéro ${c.loginPhone ?? ''} et ce mot de passe, puis changez-le dans Paramètres → Général.`
    : '';

  const run = async (key: string, action: string, payload?: Record<string, unknown>) => {
    setBusy(key);
    await onAction(action, payload);
    setBusy(null);
  };

  // Changement de palier : la réduction la plus avantageuse est proposée de nouveau
  const pickTier = (id: string) => {
    setTier(id);
    const best = bestFor(id);
    setUseCode(best?.kind === 'code');
    setUseLaunch(best?.kind === 'launch');
    setAmount(priceFor(id, best?.kind === 'code', best?.kind === 'launch'));
  };

  const days = daysTo(c.weddingDate);
  const pct = c.limit ? Math.min(100, (c.used / c.limit) * 100) : 0;

  return (
    <div className="fixed inset-0 z-[100] flex justify-end bg-ink/40 backdrop-blur-[2px]" onClick={onClose}>
      <motion.aside
        role="dialog"
        aria-modal="true"
        aria-labelledby="drawer-title"
        initial={{ x: '100%' }} animate={{ x: 0 }} exit={{ x: '100%' }}
        transition={{ type: 'tween', duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
        onClick={(e) => e.stopPropagation()}
        className="flex h-full w-full max-w-xl flex-col overflow-hidden bg-ivory shadow-2xl"
      >
        {/* En-tête */}
        <header className="shrink-0 border-b border-slate-200/80 bg-white px-5 pb-4 pt-[max(1rem,env(safe-area-inset-top))] sm:px-6">
          <div className="flex items-start gap-3">
            <div className="min-w-0 flex-1">
              <p className="font-mono text-xs text-slate-400">Réf. {c.ref}</p>
              <h2 id="drawer-title" className="mt-0.5 truncate font-display text-2xl text-ink">{c.couple}</h2>
              <div className="mt-2 flex flex-wrap gap-1.5 text-xs font-semibold">
                <span className={`rounded-full px-2.5 py-1 ${c.premium ? 'bg-ink text-amber-300' : 'bg-slate-100 text-slate-600'}`}>{tierLabel(c)}</span>
                <span className={`rounded-full px-2.5 py-1 ${c.phase === 'souvenir' ? 'bg-amber-50 text-amber-800' : 'bg-emerald-50 text-emerald-700'}`}>{c.phase === 'souvenir' ? 'Mode souvenir' : 'Actif'}</span>
                {c.banned && <span className="rounded-full bg-rose-50 px-2.5 py-1 text-rose-700">Compte désactivé</span>}
              </div>
            </div>
            <button type="button" onClick={onClose} aria-label="Fermer" className="grid h-10 w-10 shrink-0 place-items-center rounded-full text-slate-400 hover:bg-slate-50 hover:text-ink"><X className="h-5 w-5" /></button>
          </div>
        </header>

        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] sm:p-6">
          {/* Contact */}
          <section className="grid gap-2 sm:grid-cols-2">
            {c.email && <a href={`mailto:${c.email}`} className="flex min-w-0 items-center gap-2 rounded-xl bg-white px-3 py-2.5 text-sm ring-1 ring-slate-200 hover:ring-amber-300"><Mail className="h-4 w-4 shrink-0 text-slate-400" /><span className="truncate">{c.email}</span></a>}
            {c.phone && (
              <div className="flex gap-2">
                <a href={`tel:${c.phone}`} className="flex min-w-0 flex-1 items-center gap-2 rounded-xl bg-white px-3 py-2.5 text-sm ring-1 ring-slate-200 hover:ring-amber-300"><Phone className="h-4 w-4 shrink-0 text-slate-400" /><span className="truncate">{c.phone}</span></a>
                <a href={waLink(c.phone)} target="_blank" rel="noopener noreferrer" aria-label="WhatsApp" className="grid w-11 shrink-0 place-items-center rounded-xl bg-emerald-50 text-emerald-700 ring-1 ring-emerald-100 hover:bg-emerald-100"><MessageCircle className="h-4 w-4" /></a>
              </div>
            )}
            <a href={`/rsvp/${c.id}`} target="_blank" rel="noopener noreferrer" className="flex items-center gap-2 rounded-xl bg-white px-3 py-2.5 text-sm ring-1 ring-slate-200 hover:ring-amber-300 sm:col-span-2"><ExternalLink className="h-4 w-4 text-slate-400" /> Voir son invitation</a>
          </section>

          {/* Repères */}
          <section className="grid grid-cols-2 gap-2 text-sm">
            <Fact icon={CalendarDays} label="Mariage" value={c.weddingDate ? `${fmtDate(c.weddingDate)}${days !== null ? ` · ${days > 0 ? `J-${days}` : days === 0 ? 'aujourd’hui' : `passé de ${-days} j`}` : ''}` : '—'} />
            <Fact icon={Clock} label="Dernière connexion" value={fmtDate(c.lastSignIn, true)} />
            <Fact icon={CalendarPlus} label="Inscription" value={`${fmtDate(c.createdAt)}${c.provider && c.provider !== 'email' ? ` · ${c.provider}` : ''}`} />
            <Fact icon={Banknote} label="Total encaissé" value={formatXof(c.paid)} />
            {c.premium && c.premiumUntil && <Fact icon={Crown} label="Accès Premium jusqu’au" value={fmtDate(c.premiumUntil)} />}
            {c.code && <Fact icon={Ticket} label={c.code.kind === 'parrainage' ? 'Code de parrainage saisi' : 'Code promo saisi'} value={`${c.code.code} · ${describeDiscount(c.code)}${c.code.used ? ' · utilisé' : !c.code.valid ? ' · expiré' : ''}`} />}
            {c.referralCode && <Fact icon={Gift} label="Son code de parrainage" value={c.referralCode} />}
            {c.deleteAt && <Fact icon={Trash2} label="Suppression automatique" value={fmtDate(c.deleteAt)} />}
          </section>

          {/* Invités */}
          <section className="rounded-2xl bg-white p-4 ring-1 ring-slate-200">
            <p className="flex items-center gap-2 text-sm font-semibold text-ink"><Users className="h-4 w-4 text-rose-500" /> Invités</p>
            <p className="mt-2 font-display text-3xl text-ink">{c.used}<span className="text-lg text-slate-400"> / {c.limit ?? '∞'} {c.byPersons ? 'personnes' : 'fiches'}</span></p>
            {c.limit !== null && (
              <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100">
                <div className={`h-full rounded-full ${pct >= 100 ? 'bg-rose-500' : pct >= 80 ? 'bg-amber-500' : 'bg-emerald-500'}`} style={{ width: `${pct}%` }} />
              </div>
            )}
            <p className="mt-2 text-xs text-slate-500">{c.fiches} fiches · {c.persons} personnes · {c.confirmed} confirmées · {c.pending} en attente · {c.declined} déclinées</p>
            <div className="mt-3 rounded-xl bg-slate-50 p-3">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Venus le jour J</p>
              {c.arrivedFiches > 0 ? (
                <>
                  <p className="mt-1 font-display text-2xl text-ink">{c.arrivedPersons}<span className="text-base text-slate-400"> personne{c.arrivedPersons > 1 ? 's' : ''}</span></p>
                  <p className="text-xs text-slate-500">{c.arrivedFiches} fiche{c.arrivedFiches > 1 ? 's' : ''} scannée{c.arrivedFiches > 1 ? 's' : ''} à l’accueil · {c.expectedPersons} personne{c.expectedPersons > 1 ? 's' : ''} confirmée{c.expectedPersons > 1 ? 's' : ''}{c.expectedPersons > 0 ? ` · ${Math.round((c.arrivedPersons / c.expectedPersons) * 100)} % de présence` : ''}</p>
                </>
              ) : (
                <p className="mt-1 text-sm text-slate-500">{(() => { const d = daysTo(c.weddingDate) ?? 1; return d > 0 ? 'Le mariage n’a pas encore eu lieu.' : d === 0 ? 'Aucun invité scanné pour l’instant.' : 'Aucun invité scanné : l’accueil n’a pas été utilisé.'; })()}</p>
              )}
            </div>
          </section>

          {/* Formule */}
          <Panel title="Activer ou changer de palier" icon={Crown}>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {[...TIERS.map((t) => ({ id: t.id, label: t.label, sub: `${t.max} inv. · ${formatXof(t.price)}` })), { id: 'sur_mesure', label: 'Sur mesure', sub: '+ de 300, sur devis' }, { id: 'illimite', label: 'Illimité', sub: 'sans limite' }].map((o) => (
                <button key={o.id} type="button" onClick={() => pickTier(o.id)} aria-pressed={tier === o.id}
                  className={`rounded-xl px-3 py-2 text-left ring-1 transition-colors ${tier === o.id ? 'bg-amber-50 ring-2 ring-amber-400' : 'bg-white ring-slate-200 hover:ring-amber-300'} ${currentTier === o.id ? 'opacity-60' : ''}`}>
                  <span className="flex items-center gap-1 text-sm font-semibold text-ink">{o.label}{currentTier === o.id && <Check className="h-3.5 w-3.5 text-emerald-600" />}</span>
                  <span className="block text-[11px] text-slate-500">{o.sub}</span>
                </button>
              ))}
            </div>
            {tier === 'sur_mesure' && (
              <label className="mt-3 block text-xs font-semibold text-slate-600">Limite d’invités
                <input type="number" min={301} value={limit} onChange={(e) => setLimit(e.target.value)} className={`${input} mt-1`} />
              </label>
            )}
            <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
              <label className="block text-xs font-semibold text-slate-600">Montant encaissé (FCFA)
                <input type="number" min={0} inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0" className={`${input} mt-1`} />
              </label>
              <label className="block text-xs font-semibold text-slate-600">Note (mode de paiement…)
                <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Ex : Wave, réf. 12345" className={`${input} mt-1`} />
              </label>
            </div>
            {currentTier && tierById(tier) && <p className="mt-2 text-xs text-slate-500">Différence avec le palier actuel ({tierLabel(c)}) : {formatXof(upgradePrice(currentTier, tier as never))}</p>}
            {launchNow && tierById(tier) && (
              <label className="mt-3 flex items-start gap-2 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-900 ring-1 ring-emerald-100">
                <input type="checkbox" checked={useLaunch} onChange={(e) => { const on = e.target.checked; setUseLaunch(on); if (on) setUseCode(false); setAmount(priceFor(tier, on ? false : useCode, on)); }} className="mt-0.5 h-4 w-4 accent-emerald-600" />
                <span>Offre de lancement -{LAUNCH_OFFER.percent} % : <strong>-{formatXof(launchDiscount(baseFor(tier)))}</strong> (première formule{launchOffer.until}).</span>
              </label>
            )}
            {currentTier && tierById(tier) && launchOn && <p className="mt-2 text-xs text-rose-700">Montée de palier : l&apos;offre de lancement ne s&apos;applique pas.</p>}
            {usableCode && (
              <label className="mt-3 flex items-start gap-2 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-900 ring-1 ring-emerald-100">
                <input type="checkbox" checked={useCode} onChange={(e) => { const on = e.target.checked; setUseCode(on); if (on) setUseLaunch(false); setAmount(priceFor(tier, on, on ? false : useLaunch)); }} className="mt-0.5 h-4 w-4 accent-emerald-600" />
                <span>Appliquer le code <span className="font-mono font-semibold">{usableCode.code}</span> ({describeDiscount(usableCode)}{usableCode.label ? ` · ${usableCode.label}` : ''}). Il sera marqué comme utilisé.{launchNow && tierById(tier) ? ' Non cumulable avec l’offre de lancement : la plus avantageuse est cochée.' : ''}</span>
              </label>
            )}
            <button
              type="button"
              disabled={busy !== null}
              onClick={() => run('tier', 'tier', { tier, limit: Number(limit), amount: Number(amount) || 0, note, useCode: Boolean(usableCode && useCode && !useLaunch), launch: Boolean(launchNow && useLaunch && tierById(tier)) })}
              className="mt-3 inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-ink px-4 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
            >
              {busy === 'tier' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Crown className="h-4 w-4 text-amber-300" />} Activer ce palier
            </button>
            {c.premium && (
              <button type="button" disabled={busy !== null}
                onClick={async () => { if (await confirm({ title: 'Revenir à la version gratuite ?', item: c.couple, tone: 'neutral', icon: ArrowDownCircle, confirmLabel: 'Revenir au gratuit', message: 'Ses invités sont conservés, mais il ne pourra plus en ajouter au-delà de la limite gratuite.' })) run('free', 'free'); }}
                className="mt-2 inline-flex min-h-[40px] w-full items-center justify-center gap-2 rounded-xl text-sm font-semibold text-slate-500 hover:bg-slate-50 hover:text-ink">
                {busy === 'free' ? <Loader2 className="h-4 w-4 animate-spin" /> : <ArrowDownCircle className="h-4 w-4" />} Revenir à la version gratuite
              </button>
            )}
          </Panel>

          <div className="grid gap-5 sm:grid-cols-2">
            <Panel title={`Prolonger de ${EXTENSION_MONTHS} mois`} icon={CalendarPlus}>
              <p className="text-xs text-slate-500">{c.keptUntil ? `Prolongé jusqu’au ${fmtDate(c.keptUntil)}.` : 'L’espace redevient complet et sa suppression est repoussée.'}</p>
              <input type="number" min={0} value={extAmount} onChange={(e) => setExtAmount(e.target.value)} aria-label="Montant encaissé pour la prolongation" className={`${input} mt-2`} />
              <button type="button" disabled={busy !== null} onClick={() => run('extend', 'extend', { amount: Number(extAmount) || 0 })}
                className="mt-2 inline-flex min-h-[40px] w-full items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white text-sm font-semibold text-ink hover:border-ink disabled:opacity-50">
                {busy === 'extend' ? <Loader2 className="h-4 w-4 animate-spin" /> : <CalendarPlus className="h-4 w-4" />} Prolonger
              </button>
            </Panel>
            <Panel title="Enregistrer un paiement" icon={Banknote}>
              <p className="text-xs text-slate-500">Un acompte ou un complément, sans changer la formule.</p>
              <input type="number" min={0} value={payAmount} onChange={(e) => setPayAmount(e.target.value)} placeholder="Montant (FCFA)" aria-label="Montant encaissé" className={`${input} mt-2`} />
              <button type="button" disabled={busy !== null || !Number(payAmount)} onClick={async () => { await run('payment', 'payment', { amount: Number(payAmount), note }); setPayAmount(''); }}
                className="mt-2 inline-flex min-h-[40px] w-full items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white text-sm font-semibold text-ink hover:border-ink disabled:opacity-50">
                {busy === 'payment' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Banknote className="h-4 w-4" />} Enregistrer
              </button>
            </Panel>
          </div>

          {/* Parrainage : récompense due au parrain quand ce couple a payé */}
          {c.referredBy && (
            <Panel title="Parrainage" icon={Gift}>
              <p className="text-sm text-slate-700">Parrainé par <strong>{c.referredByName}</strong>.</p>
              {c.rewardPaidAt ? (
                <p className="mt-1 text-xs text-emerald-700">Récompense versée le {fmtDate(c.rewardPaidAt)}.</p>
              ) : c.premium && c.tier ? (
                <>
                  <p className="mt-1 text-xs text-slate-500">Ce couple a payé : versez la récompense au parrain (Wave, Mobile Money), puis notez-la ici.</p>
                  <div className="mt-2 flex gap-2">
                    <input type="number" min={0} value={rewardAmount} onChange={(e) => setRewardAmount(e.target.value)} aria-label="Montant versé au parrain" className={input} />
                    <button type="button" disabled={busy !== null} onClick={() => run('reward', 'referral_paid', { amount: Number(rewardAmount) || 0, note })}
                      className="inline-flex shrink-0 items-center gap-2 rounded-xl bg-ink px-4 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-50">
                      {busy === 'reward' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />} Récompense versée
                    </button>
                  </div>
                </>
              ) : <p className="mt-1 text-xs text-slate-500">La récompense de {formatXof(REFERRAL_REWARD_XOF)} sera due quand ce couple aura payé.</p>}
            </Panel>
          )}

          {/* Compte */}
          <Panel title="Compte" icon={c.banned ? RotateCcw : Ban}>
            <p className="text-xs text-slate-500">{c.banned ? 'Le couple ne peut plus se connecter. Ses invités voient toujours son invitation.' : 'Désactiver empêche le couple de se connecter, sans rien supprimer.'}</p>
            <button
              type="button"
              disabled={busy !== null || !c.userId}
              onClick={async () => {
                if (c.banned) return run('ban', 'enable');
                if (await confirm({ title: 'Désactiver ce compte ?', item: c.couple, tone: 'neutral', icon: Ban, confirmLabel: 'Désactiver', message: 'Le couple ne pourra plus se connecter tant que vous ne réactivez pas son compte. Rien n’est supprimé.' })) run('ban', 'disable');
              }}
              className={`mt-2 inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl text-sm font-semibold disabled:opacity-50 ${c.banned ? 'bg-emerald-600 text-white hover:bg-emerald-700' : 'border border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100'}`}
            >
              {busy === 'ban' ? <Loader2 className="h-4 w-4 animate-spin" /> : c.banned ? <RotateCcw className="h-4 w-4" /> : <Ban className="h-4 w-4" />}
              {c.banned ? 'Réactiver le compte' : 'Désactiver le compte'}
            </button>
          </Panel>

          <Panel title="Mot de passe oublié" icon={KeyRound}>
            <p className="text-xs text-slate-500">
              {c.loginPhone
                ? <>Compte créé avec le numéro <strong className="text-ink">{c.loginPhone}</strong>. Vérifiez que la demande WhatsApp vient bien de ce numéro avant de créer un mot de passe provisoire.</>
                : 'Ce compte utilise une adresse e-mail : le couple peut recevoir un lien depuis « Mot de passe oublié ». En dernier recours, créez un mot de passe provisoire.'}
            </p>
            {tempPassword ? (
              <div className="mt-2 space-y-2">
                <p className="select-all rounded-xl bg-amber-50 py-2.5 text-center font-mono text-lg font-semibold tracking-wider text-ink ring-1 ring-amber-200">{tempPassword}</p>
                <p className="text-[11px] text-slate-500">Affiché une seule fois. L’ancien mot de passe ne fonctionne plus.</p>
                {(c.loginPhone || c.phone) && (
                  <a href={`${waLink(c.loginPhone || c.phone!)}&text=${encodeURIComponent(tempMessage)}`} target="_blank" rel="noopener noreferrer"
                    className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 text-sm font-semibold text-white hover:bg-emerald-700">
                    <MessageCircle className="h-4 w-4" /> Envoyer par WhatsApp
                  </a>
                )}
              </div>
            ) : (
              <button type="button" disabled={busy !== null || !c.userId}
                onClick={async () => { if (await confirm({ title: 'Créer un mot de passe provisoire ?', item: c.couple, tone: 'neutral', icon: KeyRound, confirmLabel: 'Créer', message: 'L’ancien mot de passe ne fonctionnera plus. Envoyez le nouveau au couple, qui pourra le changer dans ses Paramètres.' })) makeTempPassword(); }}
                className="mt-2 inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white text-sm font-semibold text-ink hover:border-ink disabled:opacity-50">
                {busy === 'temp' ? <Loader2 className="h-4 w-4 animate-spin" /> : <KeyRound className="h-4 w-4" />} Créer un mot de passe provisoire
              </button>
            )}
            {tempError && <p className="mt-2 text-xs text-rose-600">{tempError}</p>}
          </Panel>

          <section className="rounded-2xl border border-rose-200 bg-white p-4">
            <p className="flex items-center gap-2 text-sm font-semibold text-rose-700"><Trash2 className="h-4 w-4" /> Supprimer définitivement</p>
            <p className="mt-1 text-xs text-slate-500">Espace, invités, fichiers et compte de connexion. Les paiements restent dans l’historique. Tapez <strong>SUPPRIMER</strong> pour confirmer.</p>
            <div className="mt-2 flex gap-2">
              <input value={deleteWord} onChange={(e) => setDeleteWord(e.target.value)} placeholder="SUPPRIMER" aria-label="Confirmation" className={`${input} uppercase`} autoCapitalize="characters" />
              <button type="button" disabled={busy !== null || deleteWord.trim().toUpperCase() !== 'SUPPRIMER'}
                onClick={() => run('delete', 'delete', { confirm: deleteWord })}
                className="inline-flex shrink-0 items-center gap-2 rounded-xl bg-rose-600 px-4 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-40">
                {busy === 'delete' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />} Supprimer
              </button>
            </div>
          </section>
        </div>
      </motion.aside>
    </div>
  );
}

function Fact({ icon: Icon, label, value }: { icon: typeof Mail; label: string; value: string }) {
  return (
    <div className="min-w-0 rounded-xl bg-white p-3 ring-1 ring-slate-200">
      <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-400"><Icon className="h-3.5 w-3.5" /> {label}</p>
      <p className="mt-1 truncate text-sm font-semibold text-ink">{value}</p>
    </div>
  );
}

function Panel({ title, icon: Icon, children }: { title: string; icon: typeof Mail; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl bg-white p-4 ring-1 ring-slate-200">
      <p className="mb-2 flex items-center gap-2 text-sm font-semibold text-ink"><Icon className="h-4 w-4 text-amber-600" /> {title}</p>
      {children}
    </section>
  );
}
