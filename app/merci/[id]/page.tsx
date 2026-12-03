"use client";

// Carte de remerciements d'un invité (migration 35), ouverte depuis le lien envoyé par les mariés sur
// WhatsApp : /merci/<mariage>?g=<invité>. À enregistrer en image, ou en PDF à imprimer (formules payantes).
// En dessous, WeddingStudio se présente à ceux qui se marient bientôt (code de parrainage des mariés).
import React, { Suspense, useEffect, useState } from 'react';
import { useParams, useSearchParams } from 'next/navigation';
import { motion } from 'framer-motion';
import { Download, FileText, Heart, Loader2 } from 'lucide-react';
import posthog from 'posthog-js';
import ThanksCard from '../../../components/thanks/ThanksCard';
import AfterWeddingPromo from '../../../components/rsvp/AfterWeddingPromo';
import { formatWeddingDay, isPrintable, thanksFilename, type ThanksCardData } from '../../../lib/thanks';
import { canvasToBlob, canvasToPdf, saveFiles } from '../../../lib/ticket';
import { I18nProvider, LangSwitch, useI18n } from '../../../lib/i18n/react';

type State =
  | { kind: 'loading' }
  | { kind: 'missing' }
  | { kind: 'later'; weddingDate: string | null; couple: string }
  | { kind: 'card'; card: ThanksCardData };

export default function MerciPage() {
  return (
    <Suspense fallback={<Shell><Loader2 className="mx-auto h-6 w-6 animate-spin text-slate-300" /></Shell>}>
      <I18nProvider>
        <LangSwitch className="fixed left-4 top-4 z-50" />
        <Merci />
      </I18nProvider>
    </Suspense>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return <main className="min-h-screen bg-[#efe6d8] px-4 pb-16 pt-[max(2.5rem,env(safe-area-inset-top))]">{children}</main>;
}

function Merci() {
  const { id } = useParams<{ id: string }>();
  const guest = useSearchParams().get('g') ?? '';
  const { t, lang } = useI18n();
  const [state, setState] = useState<State>({ kind: 'loading' });
  const [saving, setSaving] = useState<'png' | 'pdf' | null>(null);

  useEffect(() => {
    fetch(`/api/merci?m=${encodeURIComponent(id)}&g=${encodeURIComponent(guest)}`)
      .then(async (res) => {
        const out = await res.json().catch(() => null);
        if (!res.ok || !out) return setState({ kind: 'missing' });
        if (!out.available) return setState({ kind: 'later', weddingDate: out.weddingDate ?? null, couple: [out.partner1, out.partner2].filter(Boolean).join(' & ') });
        setState({ kind: 'card', card: out.card });
        posthog.capture('thanks_card_opened', { template: out.card.template });
      })
      .catch(() => setState({ kind: 'missing' }));
  }, [id, guest]);

  const save = async (card: ThanksCardData, ext: 'png' | 'pdf') => {
    setSaving(ext);
    try {
      const { drawThanksImages } = await import('../../../lib/thanks-draw');
      const exportCard = async (c: ThanksCardData) => {
        const canvases = await drawThanksImages(c);
        if (ext === 'pdf') return [new File([await canvasToPdf(canvases[0], 10)], thanksFilename(c.guestName, 'pdf'), { type: 'application/pdf' })];
        return Promise.all(canvases.map(async (cv, i) => new File(
          [await canvasToBlob(cv, 'image/jpeg', 0.92)],
          thanksFilename(canvases.length > 1 ? `${c.guestName}-${i + 1}` : c.guestName, 'jpg'),
          { type: 'image/jpeg' },
        )));
      };
      // Photo refusée par le navigateur pour l'export (autorisation du stockage) : carte sans photo
      const files = await exportCard(card).catch(() => exportCard({ ...card, photoUrl: null, coverUrl: null }));
      await saveFiles(files);
      posthog.capture('thanks_card_saved', { format: ext, template: card.template });
    } catch (e) {
      console.error('Carte de remerciements :', e);
    } finally {
      setSaving(null);
    }
  };

  if (state.kind === 'loading') return <Shell><Loader2 className="mx-auto mt-24 h-6 w-6 animate-spin text-[#9b8b78]" /></Shell>;

  if (state.kind !== 'card') {
    return (
      <Shell>
        <div className="mx-auto mt-16 max-w-sm rounded-[1.5rem] bg-[#fbf6ee] p-8 text-center text-[#3a2e26] shadow-sm">
          <Heart className="mx-auto h-8 w-8 text-[#9b3355]" strokeWidth={1.5} />
          {state.kind === 'later' ? (
            <>
              <h1 className="mt-4 font-display text-2xl">{t('Votre carte arrive bientôt')}</h1>
              <p className="mt-2 text-sm text-[#7d7268]">{t('{couple} vous ont préparé une carte de remerciements. Elle s’ouvrira à partir du {date}.', { couple: state.couple || t('Les mariés'), date: formatWeddingDay(state.weddingDate, lang) })}</p>
            </>
          ) : (
            <>
              <h1 className="mt-4 font-display text-2xl">{t('Carte introuvable')}</h1>
              <p className="mt-2 text-sm text-[#7d7268]">{t('Ce lien est incomplet ou n’est plus valable. Demandez aux mariés de vous le renvoyer.')}</p>
            </>
          )}
        </div>
      </Shell>
    );
  }

  const { card } = state;
  const couple = [card.partner1, card.partner2].filter(Boolean).join(' & ');
  return (
    <Shell>
      <motion.p initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6 }}
        className="mb-8 text-center text-[.68rem] font-bold uppercase tracking-[.24em] text-[#9b8b78]">
        {t('{couple} vous remercient', { couple })}
      </motion.p>
      <motion.div initial={{ opacity: 0, y: 40, rotate: -1.5 }} animate={{ opacity: 1, y: 0, rotate: 0 }} transition={{ duration: 0.9, delay: 0.15, ease: [0.22, 1, 0.36, 1] }}>
        <ThanksCard card={card} />
      </motion.div>

      <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.9 }} className="mx-auto mt-8 grid max-w-[380px] gap-2">
        <button type="button" onClick={() => save(card, 'png')} disabled={saving !== null}
          className="inline-flex min-h-[50px] items-center justify-center gap-2 rounded-2xl bg-[#3a2e26] text-sm font-bold text-white transition-opacity hover:opacity-90 disabled:opacity-60">
          {saving === 'png' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
          {card.template === 'statut' ? t('Publier sur mon statut') : card.template === 'generique' ? t('Garder mon générique en photo') : t('Garder ma carte en photo')}
        </button>
        {card.template === 'statut' && <p className="text-center text-xs text-[#7d7268]">{t('Les trois écrans s’enregistrent en images, prêtes pour votre statut WhatsApp.')}</p>}
        {card.paid && isPrintable(card.template) && (
          <button type="button" onClick={() => save(card, 'pdf')} disabled={saving !== null}
            className="inline-flex min-h-[50px] items-center justify-center gap-2 rounded-2xl border border-[#d8cbb8] bg-[#fbf6ee] text-sm font-bold text-[#3a2e26] hover:border-[#3a2e26] disabled:opacity-60">
            {saving === 'pdf' ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileText className="h-4 w-4" />} {t('PDF à imprimer (10 × 15 cm)')}
          </button>
        )}
        {card.guestbookOpen && <a href={`/guestbook?id=${card.marriageId}`} className="mt-1 text-center text-sm font-semibold text-[#7d7268] underline-offset-4 hover:text-[#3a2e26] hover:underline">
          {t('Répondre par un mot dans leur livre d’or')}
        </a>}
      </motion.div>

      <div className="mx-auto mt-14 max-w-xl">
        <AfterWeddingPromo couple={couple} referralCode={card.referralCode} />
      </div>
    </Shell>
  );
}
