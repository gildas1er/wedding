"use client";

// Affichage de l'offre de lancement (-30 % sur la première formule).
// L'offre est activée ou non depuis l'administration (onglet Promos) : son état est lu auprès du serveur
// (/api/launch-offer) une fois par page, puis la date de fin est surveillée dans le navigateur.
import React, { useEffect, useState } from 'react';
import { BadgePercent } from 'lucide-react';
import { LAUNCH_OFFER, launchEndLabel, launchOfferActive, type LaunchOfferState } from '../../lib/launch-offer';

const OFF: LaunchOfferState = { enabled: false, endsAt: null };
let pending: Promise<LaunchOfferState> | null = null;
function loadOffer() {
  pending ??= fetch('/api/launch-offer')
    .then((r) => (r.ok ? r.json() : null))
    .then((d) => (d?.active ? { enabled: true, endsAt: typeof d.endsAt === 'string' ? d.endsAt : null } : OFF))
    .catch(() => OFF);
  return pending;
}

// État de l'offre avec ses libellés de date (« jusqu'au 20 décembre 2026 » ; rien sans date de fin)
export function useLaunchOfferState() {
  const [state, setState] = useState<LaunchOfferState>(OFF);
  const [now, setNow] = useState(0);
  useEffect(() => {
    let alive = true;
    loadOffer().then((s) => { if (alive) { setState(s); setNow(Date.now()); } });
    // Page restée ouverte au moment de la fin de l'offre
    const t = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => { alive = false; window.clearInterval(t); };
  }, []);
  const active = now > 0 && launchOfferActive(state, now);
  const end = launchEndLabel(state);
  const shortEnd = launchEndLabel(state, true);
  return { active, until: end ? ` jusqu’au ${end}` : '', untilShort: shortEnd ? ` jusqu’au ${shortEnd}` : '', end };
}

export function useLaunchOffer() {
  return useLaunchOfferState().active;
}

// Bandeau fin, en haut de page
export function LaunchRibbon({ className = '' }: { className?: string }) {
  const { active, untilShort } = useLaunchOfferState();
  if (!active) return null;
  return (
    <p className={`bg-rose-500 px-4 py-2 text-center text-[12px] font-semibold leading-snug text-white sm:text-[13px] ${className}`}>
      Offre de lancement : <span className="text-amber-300">-{LAUNCH_OFFER.percent} %</span><span className="hidden sm:inline"> sur votre formule</span>{untilShort}
    </p>
  );
}

// Encart (accueil, inscription)
export function LaunchCard({ variant = 'light', className = '' }: { variant?: 'light' | 'dark'; className?: string }) {
  const { active, until } = useLaunchOfferState();
  if (!active) return null;
  if (variant === 'dark') {
    return (
      <div className={`flex items-start gap-3 rounded-2xl bg-ink p-4 text-sm text-white ${className}`}>
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-amber-300 text-ink"><BadgePercent className="h-4 w-4" /></span>
        <p><strong className="text-amber-300">Offre de lancement : -{LAUNCH_OFFER.percent} %</strong> sur votre première formule{until}. Rien à saisir : la réduction s&apos;applique toute seule.</p>
      </div>
    );
  }
  return (
    <div className={`flex max-w-md items-center gap-4 rounded-2xl border border-dashed border-amber-300 bg-amber-50/70 p-4 ${className}`}>
      <span className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-ink font-display text-xl text-amber-300">-{LAUNCH_OFFER.percent}%</span>
      <p className="text-sm text-slate-600">
        <strong className="block text-ink">Offre de lancement</strong>
        Commencez gratuitement. Votre première formule à -{LAUNCH_OFFER.percent} %{until}, appliqué automatiquement.
      </p>
    </div>
  );
}
