"use client";
import React, { useEffect, useState, Suspense, useRef } from 'react';
import { useParams, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { motion, AnimatePresence } from 'framer-motion';
import { 
  Heart, Calendar, MapPin, GlassWater, 
  CheckCircle2, Clock, Users, Loader2, Sparkles,
  Landmark, Cross, Check, MessageSquare, Volume2, VolumeX, Music, Handshake
} from 'lucide-react';
import confetti from 'canvas-confetti';
import { supabase } from '../../lib/supabase';
import { formatDateFr } from '../../../lib/event-datetime';
import { ceremonyFlags } from '../../../lib/ceremonies';
import { rsvpThemeStyle, resolveAccent } from '../../../lib/palettes';
import { resolveMusic } from '../../../lib/music';
import { sanitizeInfos } from '../../../lib/practical-info';
import PracticalInfoSection from '../../../components/rsvp/PracticalInfoSection';
import EnvelopeIntro from '../../../components/rsvp/EnvelopeIntro';
import PremiereIntro, { type PremiereAnswer } from '../../../components/rsvp/PremiereIntro';
import StoryIntro from '../../../components/rsvp/StoryIntro';
import AfricanIntro from '../../../components/rsvp/AfricanIntro';
import DressCodeSection from '../../../components/rsvp/DressCodeSection';
import InvitationHeader, { Petals } from '../../../components/rsvp/InvitationHeader';
import { buildDemoMarriage } from '../../../lib/demo-invitation';
import { africanTheme, isAfricanTemplate, type AfricanTheme } from '../../../lib/african-invitation';
import { AfricanCard, AfricanFrieze } from '../../../components/rsvp/AfricanFrame';
import AfterWeddingPromo from '../../../components/rsvp/AfterWeddingPromo';
import GuestTicketCard from '../../../components/rsvp/GuestTicketCard';
import { coupleInitials, resolveTemplate } from '../../../lib/invitation-templates';
import posthog from 'posthog-js';
import { lastCeremonyDay } from '../../../lib/invitation-program';
import { todayAbidjan } from '../../../lib/ticket';
import { I18nProvider, LangSwitch, useI18n } from '../../../lib/i18n/react';
import { isLang } from '../../../lib/i18n/core';
import { localizeInfos, localizedInvitationText } from '../../../lib/i18n/couple-content';

const INACTIVE_ANSWER_MSG = "Votre réponse n'a pas pu être enregistrée : cette invitation n'est plus active. Rapprochez-vous des mariés si besoin.";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default function PublicRSVP() {
  return (
    <Suspense fallback={
      <div className="h-screen flex items-center justify-center bg-white">
        <Loader2 className="animate-spin text-rose-500" />
      </div>
    }>
      <I18nProvider>
        <RSVPContent />
      </I18nProvider>
    </Suspense>
  );
}

function RSVPContent() {
  const { t, lang, setPreferred } = useI18n();
  const params = useParams();
  const id = params?.id; // ID du mariage
  const searchParams = useSearchParams();
  
  // Sécurité & nettoyage UUID
  const rawGuestId = searchParams.get('guest');
  const cleanedGuestId = rawGuestId ? rawGuestId.replace(/['"]+/g, '') : null;
  // Un identifiant mal formé ne doit pas empêcher d'afficher l'invitation
  const guestId = cleanedGuestId && UUID_RE.test(cleanedGuestId) ? cleanedGuestId : null;
  // Aperçu affiché dans le studio : la configuration non publiée arrive par postMessage
  // Démo pour un prospect (/rsvp/demo?tpl=pagne&c=dot&n=…) : faux couple, rien n'est lu ni enregistré en base
  const isDemo = params?.id === 'demo';
  const isPreview = searchParams.get('preview') === '1' || isDemo;
  const [previewOverrides, setPreviewOverrides] = useState<Record<string, unknown>>({});
  // Modèle « Enveloppe » : rejouable depuis le studio ; ouverte une fois par visite
  const [replay, setReplay] = useState(0);
  const [openedIntro, setOpenedIntro] = useState<string | null>(() => {
    if (typeof window === 'undefined' || isPreview) return null;
    try { return sessionStorage.getItem(`ws-intro-${String(params?.id ?? '')}`); } catch { return null; }
  });
  
  const [loading, setLoading] = useState(true);
  const [submitted, setSubmitted] = useState(false);
  const [sending, setSending] = useState(false);
  const [marriage, setMarriage] = useState<any>(null);
  const [guestName, setGuestName] = useState('');
  // Réponse déjà enregistrée : un invité confirmé retrouve son billet en rouvrant son lien
  const [savedStatus, setSavedStatus] = useState<string | null>(null);
  // Lien personnel dont la fiche a été supprimée par les mariés : l'invitation n'est plus active
  const [guestRemoved, setGuestRemoved] = useState(false);
  // Mariage introuvable (espace supprimé après le mode souvenir) : on ne montre pas le faire-part de secours
  const [spaceGone, setSpaceGone] = useState(false);
  // Message d'erreur affiché dans la carte de réponse (remplace l'alerte du navigateur)
  const [answerError, setAnswerError] = useState<string | null>(null);

  // Gestion Audio
  const [isPlaying, setIsPlaying] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  
  // État explicit pour suivre l'interaction utilisateur
  const [userInteracted, setUserInteracted] = useState(false);

  // Nouveaux états pour le RSVP multi-événements
  const [allEventsSelected, setAllEventsSelected] = useState(true);
  const [form, setForm] = useState({
    status: '',
    guests_count: 1,
    notes: '',
    attending_dot: true,
    attending_civil: true,
    attending_church: true,
    attending_reception: true
  });

  useEffect(() => {
    const fetchData = async () => {
      if (!id) { setLoading(false); return; }
      if (isDemo) {
        setMarriage(buildDemoMarriage(searchParams.get('tpl'), searchParams.get('c'), searchParams.get('n') ?? undefined));
        setLoading(false);
        return;
      }
      try {
        // Infos publiques du mariage + fiche de l'invité, via une fonction sécurisée
        // (les invités n'ont plus d'accès direct aux tables)
        const { data, error } = await supabase.rpc('get_rsvp_invitation', {
          p_marriage_id: id,
          p_guest_id: guestId,
        });
        if (error) throw error;
        if (!data?.marriage && !isPreview) setSpaceGone(true);
        if (data?.marriage) {
          setMarriage(data.marriage);
          if (isLang(data.marriage.invitation_lang)) setPreferred(data.marriage.invitation_lang);
        }

        if (guestId) {
          const gData = data?.guest;

          if (gData) {
            setGuestName(gData.name);
            setSavedStatus(gData.status ?? null);
            const isDot = gData.attending_dot ?? true;
            const isCivil = gData.attending_civil ?? true;
            const isChurch = gData.attending_church ?? true;
            const isReception = gData.attending_reception ?? true;

            setForm(prev => ({ 
              ...prev, 
              status: '', // Laissé vide au chargement pour masquer le bouton
              guests_count: gData.guests_count || 1,
              notes: gData.notes || '',
              attending_dot: isDot,
              attending_civil: isCivil,
              attending_church: isChurch,
              attending_reception: isReception
            }));

            // Vérifier si toutes les options sont cochées
            if (!isDot || !isCivil || !isChurch || !isReception) {
              setAllEventsSelected(false);
            }
          } else if (data?.marriage && !isPreview) {
            // Le mariage existe mais l'invité a été retiré de la liste
            setGuestRemoved(true);
          }
        }
      } catch (e) { 
        console.error("Erreur de chargement:", e); 
      }
      setLoading(false);
    };
    fetchData();
  }, [id, guestId, isDemo, isPreview, searchParams, setPreferred]);

  // Déclencher la pluie de confettis lors d'une confirmation
  const triggerConfetti = () => {
    const count = 200;
    const defaults = { origin: { y: 0.7 } };

    function fire(particleRatio: number, opts: confetti.Options) {
      confetti({
        ...defaults,
        ...opts,
        particleCount: Math.floor(count * particleRatio)
      });
    }

    const primary = m.primary_color || '#9e3a55';
    const accent = resolveAccent(m.primary_color, m.accent_color);
    fire(0.25, { spread: 26, startVelocity: 55, colors: [primary, accent, '#ffffff'] });
    fire(0.2, { spread: 60, colors: [accent, primary] });
    fire(0.35, { spread: 100, decay: 0.91, scalar: 0.8 });
    fire(0.1, { spread: 120, startVelocity: 25, decay: 0.92, colors: [primary, accent] });
    fire(0.1, { spread: 120, startVelocity: 45 });
  };

  const mBase = marriage || {
    partner_1_name: "Sarah", partner_2_name: "Marc",
    primary_color: "#9e3a55", invitation_text: "VOUS ÊTES INVITÉS",
    wedding_date: new Date(), 
    mairie_date: "", mairie_hour: "14:00", mairie_location: "Hôtel de Ville",
    religious_date: "", religious_hour: "", religious_location: "",
    reception_date: "", reception_hour: "19:00", reception_location: "Domaine de la Rose",
    music_url: null
  };
  // En aperçu, la configuration du studio (non publiée) remplace celle enregistrée
  const m: any = { ...mBase, ...previewOverrides };
  const flags = ceremonyFlags(m);
  // En aperçu (studio, écran de bienvenue), le nom d'invité tapé par le couple remplace celui de la fiche
  const shownGuestName = guestName || (isPreview && typeof m.preview_guest_name === 'string' ? m.preview_guest_name.trim().slice(0, 60) : '');

  useEffect(() => {
    if (!isPreview) return;
    const onMessage = (e: MessageEvent) => {
      if (e.origin !== window.location.origin) return;
      if (e.data?.type === 'studio-replay') { setReplay((n) => n + 1); return; }
      if (e.data?.type !== 'studio-preview') return;
      setPreviewOverrides(e.data.config ?? {});
    };
    window.addEventListener('message', onMessage);
    window.parent?.postMessage({ type: 'studio-preview-ready' }, window.location.origin);
    return () => window.removeEventListener('message', onMessage);
  }, [isPreview]);

  // Aperçu du Studio : la langue choisie par le couple s'applique tout de suite (sauf choix FR / EN de la personne)
  const previewLang = isPreview && !isDemo && isLang(m.invitation_lang) ? m.invitation_lang : null;
  useEffect(() => { if (previewLang) setPreferred(previewLang); }, [previewLang, setPreferred]);

  const music = resolveMusic(m.music_url);
  const template = resolveTemplate(m.invitation_template);
  // Mode souvenir (J+1 mois) : les réponses sont closes
  // Réponses closes : mode souvenir, ou dès le lendemain de la dernière cérémonie (heure d'Abidjan)
  const lastDay = lastCeremonyDay(m, flags);
  const weddingPast = Boolean(marriage) && lastDay !== null && lastDay < todayAbidjan();
  const closed = (m.space_phase === 'souvenir' || weddingPast) && !isPreview;
  const introKey = `${template}-${replay}`;
  const showIntro = template !== 'classique' && openedIntro !== introKey;
  // Modèles africains : la réponse, la tenue, les infos pratiques et le billet prennent les couleurs et les motifs du modèle
  const afr = africanTheme(template, m.primary_color || '#9e3a55', resolveAccent(m.primary_color, m.accent_color));

  const finishIntro = (goToForm = false) => {
    setOpenedIntro(introKey);
    if (goToForm) setTimeout(() => document.getElementById('reponse')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 450);
    if (!isPreview) { try { sessionStorage.setItem(`ws-intro-${String(id ?? '')}`, introKey); } catch { /* navigation privée */ } }
  };
  // Le toucher sur le cachet est un geste de l'invité : la musique a le droit de démarrer
  const startMusicFromIntro = () => {
    if (!audioRef.current || isPlaying || isPreview) return;
    audioRef.current.play().catch(() => {});
  };

  // Changement de morceau (aperçu du studio) : on arrête la lecture en cours
  useEffect(() => { audioRef.current?.pause(); }, [music.url]);

  // Toggle Musique
  const toggleAudio = () => {
    if (!audioRef.current) return;
    if (isPlaying) {
      audioRef.current.pause();
      setIsPlaying(false);
    } else {
      audioRef.current.play().catch(err => console.log("Audio playback error:", err));
    }
  };

  // Gestion du basculement "Présent à tout"
  const handleToggleAll = (selectAll: boolean) => {
    setAllEventsSelected(selectAll);
    if (selectAll) {
      setForm(prev => ({
        ...prev,
        attending_dot: true,
        attending_civil: true,
        attending_church: true,
        attending_reception: true
      }));
    }
  };

  // Toggle individuel d'un événement
  const handleToggleEvent = (key: 'attending_dot' | 'attending_civil' | 'attending_church' | 'attending_reception') => {
    const newValue = !form[key];
    const updatedForm = { ...form, [key]: newValue };
    setForm(updatedForm);

    // Si tout est coché à nouveau, réactiver le bouton "Tous les événements"
    const isAllChecked = (!flags.dot || updatedForm.attending_dot)
      && (!flags.civil || updatedForm.attending_civil)
      && (!flags.religious || updatedForm.attending_church)
      && (!flags.reception || updatedForm.attending_reception);
    setAllEventsSelected(isAllChecked);
  };

  // Enregistrement de la réponse (formulaire de la page ou tiroir du modèle « L'Avant-première »).
  // Renvoie null si tout va bien, sinon le message d'erreur.
  const sendAnswer = async (values: typeof form): Promise<string | null> => {
    if (!values.status) return t('Réponse manquante.');
    if (isPreview) { setSubmitted(true); return null; }
    if (!guestId) return t(INACTIVE_ANSWER_MSG);

    setSending(true);

    const answer = {
      p_marriage_id: id,
      p_guest_id: guestId,
      p_status: values.status,
      p_notes: values.notes,
      p_attending_civil: flags.civil && values.attending_civil,
      p_attending_church: flags.religious && values.attending_church,
      p_attending_reception: flags.reception && values.attending_reception,
    };
    // La présence à la dot n'est envoyée que si la cérémonie figure au programme (migration 12)
    let { data: updated, error } = await supabase.rpc('submit_rsvp', flags.dot ? { ...answer, p_attending_dot: values.attending_dot } : answer);
    if (error && flags.dot && (error.code === 'PGRST202' || /function/i.test(error.message))) {
      ({ data: updated, error } = await supabase.rpc('submit_rsvp', answer));
    }
    setSending(false);

    if (error) {
      console.error('Erreur submit_rsvp:', error);
      return t("Votre réponse n'a pas pu être envoyée. Vérifiez votre connexion et réessayez.");
    }
    // Aucune fiche mise à jour : l'invité a été retiré entre-temps par les mariés
    if (!updated) return t(INACTIVE_ANSWER_MSG);
    posthog.capture('rsvp_submitted', {
      response_status: values.status,
      attending_dot: flags.dot && values.attending_dot,
      attending_civil: flags.civil && values.attending_civil,
      attending_religious: flags.religious && values.attending_church,
      attending_reception: flags.reception && values.attending_reception,
    });
    setSavedStatus(values.status);
    setSubmitted(true);
    if (values.status === 'confirmé') triggerConfetti();
    return null;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.status) return;
    setAnswerError(null);
    const failure = await sendAnswer(form);
    if (failure) setAnswerError(failure);
  };

  // Réponse donnée depuis « L'Avant-première » : on garde le formulaire de la page à jour
  const answerFromPremiere = async (a: PremiereAnswer) => {
    const values = {
      ...form,
      status: a.status,
      notes: a.notes,
      attending_dot: a.attending.dot,
      attending_civil: a.attending.civil,
      attending_church: a.attending.church,
      attending_reception: a.attending.reception,
    };
    setForm(values);
    return (await sendAnswer(values)) === null;
  };

  if (loading) return (
    <div className="h-screen flex items-center justify-center bg-white">
      <div className="flex flex-col items-center gap-4">
        <Heart className="w-12 h-12 text-rose-500 animate-pulse fill-rose-500" />
        <p className="text-xs font-bold text-slate-400 uppercase tracking-widest">{t('Préparation de votre invitation...')}</p>
      </div>
    </div>
  );

  // Espace des mariés supprimé : écran de fin aux couleurs de WeddingStudio, avec l'invitation à créer son propre faire-part
  if (spaceGone) {
    return (
      <div className="min-h-screen bg-ivory flex flex-col items-center px-6 py-16">
        <LangSwitch className="fixed left-4 top-4 z-50" />
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5 }}
          className="w-full max-w-md"
        >
          <div className="bg-white rounded-[1.75rem] border border-slate-200/70 p-8 sm:p-10 text-center shadow-sm">
            <div className="mx-auto mb-6 flex h-14 w-14 items-center justify-center rounded-full bg-[#f6e9ed] text-[#9e3a55]">
              <Heart className="h-6 w-6" />
            </div>
            <h1 className="font-display text-2xl text-ink">{t('Cette invitation n’est plus disponible')}</h1>
            <p className="mt-4 text-sm leading-relaxed text-slate-600">
              {t('Le mariage a eu lieu et l’espace des mariés a été fermé. Merci d’avoir partagé ce moment avec eux.')}
            </p>
          </div>
          <AfterWeddingPromo couple="" referralCode={null} />
        </motion.div>
      </div>
    );
  }

  // Invité retiré par les mariés : ni faire-part ni formulaire, un message sobre aux couleurs du mariage
  if (guestRemoved) {
    const couple = [m.partner_1_name, m.partner_2_name].filter(Boolean).join(' & ');
    return (
      <div className="min-h-screen bg-rose-50 flex items-center justify-center px-6 py-16" style={rsvpThemeStyle(m.primary_color, m.accent_color)}>
        <LangSwitch className="fixed left-4 top-4 z-50" />
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5 }}
          className="w-full max-w-md bg-ivory rounded-[1.75rem] border border-slate-200/70 p-8 sm:p-10 text-center shadow-sm"
        >
          <div className="mx-auto mb-6 flex h-14 w-14 items-center justify-center rounded-full" style={{ backgroundColor: 'color-mix(in srgb, var(--wed-primary) 12%, transparent)', color: 'var(--wed-primary)' }}>
            <Heart className="h-6 w-6" />
          </div>
          {couple && <p className="eyebrow mb-2">{t('Mariage de {couple}', { couple })}</p>}
          <h1 className="font-display text-2xl text-ink">{t('Cette invitation n’est plus active')}</h1>
          <p className="mt-4 text-sm leading-relaxed text-slate-600">
            {couple
              ? t('Le lien que vous avez ouvert ne correspond plus à une invitation en cours pour le mariage de {couple}.', { couple })
              : t('Le lien que vous avez ouvert ne correspond plus à une invitation en cours pour le mariage des mariés.')}
          </p>
          <p className="mt-3 text-sm leading-relaxed text-slate-600">
            {t('Si vous pensez qu’il s’agit d’une erreur, nous vous invitons à vous rapprocher directement des mariés ou de la personne qui vous a transmis ce lien.')}
          </p>
        </motion.div>
      </div>
    );
  }


  return (
    <div className="min-h-screen bg-rose-50 flex justify-center relative" style={rsvpThemeStyle(m.primary_color, m.accent_color)}>
      
      {/* LECTEUR AUDIO CACHÉ ET BOUTON DE CONTRÔLE FLOTTANT (absents si le couple a choisi « sans musique ») */}
      {music.url && (
      <>
      <audio 
        ref={audioRef} 
        src={music.url} 
        loop 
        preload="none"
        onPlay={() => setIsPlaying(true)}
        onPause={() => setIsPlaying(false)}
      />

      <motion.button
        initial={{ scale: 0, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ delay: 0.5, type: 'spring' }}
        onClick={toggleAudio}
        className="fixed top-4 right-4 z-50 px-3.5 py-2.5 bg-white/85 backdrop-blur-md rounded-full shadow-lg border border-white/60 text-rose-500 active:scale-95 transition-all flex items-center justify-center group"
        title={isPlaying ? t('Désactiver la musique') : t('Activer la musique d’ambiance')}
      >
        {isPlaying ? (
          <div className="relative flex items-center justify-center">
            <span className="absolute -inset-1 rounded-full bg-rose-400/20 animate-ping" />
            <Volume2 className="w-5 h-5 text-rose-500" />
          </div>
        ) : (
          <div className="flex items-center gap-2">
            <VolumeX className="w-5 h-5 text-slate-400 group-hover:text-rose-500 transition-colors" />
            <span className="text-[11px] font-semibold tracking-wide text-slate-600 pr-0.5 group-hover:text-rose-500 transition-colors">{t('Musique')}</span>
          </div>
        )}
      </motion.button>
      </>
      )}

      <AnimatePresence>
        {showIntro && template === 'story' && (
          <StoryIntro
            key={introKey}
            m={{ ...m, invitation_text: localizedInvitationText(m.invitation_text, m.content_en, lang) }}
            flags={flags}
            infos={localizeInfos(sanitizeInfos(m.practical_info), m.content_en, lang)}
            guestName={shownGuestName || undefined}
            canRespond={(Boolean(guestId) || isPreview) && !closed}
            closed={closed}
            onInteract={startMusicFromIntro}
            onDone={finishIntro}
          />
        )}
        {showIntro && template === 'avant_premiere' && (
          <PremiereIntro
            key={introKey}
            m={m}
            flags={flags}
            infos={localizeInfos(sanitizeInfos(m.practical_info), m.content_en, lang)}
            guestName={shownGuestName || undefined}
            canRespond={(Boolean(guestId) || isPreview) && !closed}
            closed={closed}
            answered={submitted}
            onInteract={startMusicFromIntro}
            onAnswer={answerFromPremiere}
            onDone={() => finishIntro()}
          />
        )}
        {showIntro && isAfricanTemplate(template) && (
          <AfricanIntro
            key={introKey}
            style={template}
            m={m}
            flags={flags}
            guestName={shownGuestName || undefined}
            onOpen={startMusicFromIntro}
            onDone={() => finishIntro()}
          />
        )}
        {showIntro && template === 'enveloppe' && (
          <EnvelopeIntro
            key={introKey}
            initials={coupleInitials(m.partner_1_name, m.partner_2_name)}
            couple={[m.partner_1_name, m.partner_2_name].filter(Boolean).join(' & ')}
            guestName={shownGuestName || undefined}
            dateLabel={m.wedding_date ? formatDateFr(typeof m.wedding_date === 'string' ? m.wedding_date : m.wedding_date.toISOString().slice(0, 10), { lang }) : undefined}
            namesFont={m.names_font}
            onOpen={startMusicFromIntro}
            onDone={() => finishIntro()}
          />
        )}
      </AnimatePresence>

      {isDemo && (
        <div className="fixed inset-x-0 bottom-0 z-50 flex justify-center px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <div className="flex w-full max-w-[430px] items-center gap-3 rounded-2xl bg-ink px-4 py-3 text-white shadow-2xl">
            <p className="min-w-0 text-[12px] leading-snug"><strong className="block text-[13px]">{t('Ceci est une démonstration')}</strong>{t('Créez la vôtre en 5 minutes avec WeddingStudio.')}</p>
            <Link href="/register" className="ml-auto shrink-0 rounded-xl bg-rose-500 px-3.5 py-2.5 text-[12px] font-extrabold text-white">{t('Créer la mienne')}</Link>
          </div>
        </div>
      )}

      {isPreview && !isDemo && (
        <div className="fixed top-4 left-4 z-50 rounded-full bg-ink/85 px-3 py-1.5 text-[11px] font-semibold text-white backdrop-blur">
          {t('Aperçu · aucune réponse envoyée')}
        </div>
      )}

      {/* Bouton FR / EN (au-dessus des écrans d'ouverture ; à droite en aperçu pour laisser place au bandeau) */}
      <LangSwitch
        className={`fixed z-[70] ${isPreview && !isDemo ? 'right-4 top-16' : showIntro && template !== 'enveloppe' ? 'left-3 top-[4.5rem]' : 'left-4 top-4'}`}
        tone={showIntro && template !== 'enveloppe' ? 'dark' : 'light'}
      />

      <div className={`w-full max-w-[450px] bg-white shadow-2xl relative min-h-screen overflow-x-hidden ${isDemo ? 'pb-32' : 'pb-12'}`}>
        
        {/* BANNIÈRE IMAGE AVEC ZOOM ANIME */}
        <div className="h-[40vh] relative overflow-hidden">
          <motion.img 
            initial={{ scale: 1.1 }}
            animate={{ scale: 1 }}
            transition={{ duration: 2, ease: "easeOut" }}
            src={m.bg_image_url || "https://images.unsplash.com/photo-1511795409834-ef04bbd61622?auto=format&fit=crop&q=70&w=1080"} 
            className="w-full h-full object-cover" 
            style={{ objectPosition: (m.bg_image_url && m.bg_image_position) || 'center' }}
            alt="Wedding" 
          />
          <div className="absolute inset-0 bg-gradient-to-t from-white via-white/20 to-black/40" />
          {!isAfricanTemplate(template) && !showIntro && <Petals color={resolveAccent(m.primary_color, m.accent_color)} />}
        </div>

        <div className="px-6 relative z-10">
          {/* DATES, PRÉNOMS ET PROGRAMME (rejoués quand l'écran d'ouverture se ferme) */}
          <InvitationHeader
            key={showIntro ? 'intro' : 'page'}
            m={m}
            flags={flags}
            template={template}
            primary={m.primary_color || '#9e3a55'}
            accent={resolveAccent(m.primary_color, m.accent_color)}
            guestName={shownGuestName || undefined}
            invitationText={localizedInvitationText(m.invitation_text, m.content_en, lang)}
            past={closed}
          />

          {/* TENUE ET PAGNE DE LA CÉRÉMONIE (migration 37) */}
          <DressCodeSection m={m} guestName={shownGuestName || undefined} theme={afr} />

          {/* INFOS PRATIQUES (dress code, contact, hébergement…) */}
          <PracticalInfoSection infos={localizeInfos(sanitizeInfos(m.practical_info), m.content_en, lang)} theme={afr} />

          {/* FORMULAIRE RSVP */}
          <motion.div 
            id="reponse"
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.4 }}
            className={afr ? 'relative rounded-[1.75rem] p-3 shadow-lg' : 'bg-ivory rounded-[1.75rem] p-6 sm:p-8 border border-slate-200/70 relative'}
            style={afr ? afr.wall : undefined}
          >
            <Themed theme={afr}>
            {closed ? (
              <div className="text-center">
                <p className="eyebrow mb-2">{t('Merci')}</p>
                <p className="font-display text-xl text-ink">{t('Le mariage a eu lieu')}</p>
                <p className="mt-2 text-sm text-slate-500">{t('Les réponses sont closes. Merci à tous d’avoir partagé ce moment avec {couple}.', { couple: [m.partner_1_name, m.partner_2_name].filter(Boolean).join(' & ') || t('les mariés') })}</p>
              </div>
            ) : !guestId && !isPreview ? (
              // Lien de faire-part partagé (sans invité) : la réponse se fait via le lien personnel
              <div className="text-center">
                <p className="eyebrow mb-2">{t('Votre réponse')}</p>
                <p className="font-display text-xl text-ink">{t('Répondez depuis votre invitation personnelle')}</p>
                <p className="mt-2 text-sm text-slate-500">{t('Utilisez le lien reçu par WhatsApp : il vous est réservé et permet d’indiquer votre présence.')}</p>
              </div>
            ) : !submitted ? (
              <>
              {guestId && !isPreview && savedStatus === 'confirmé' && (
                <div className="mb-8 -mt-6">
                  <GuestTicketCard m={m} marriageId={String(id)} guestId={guestId} theme={afr} />
                </div>
              )}
              <form onSubmit={handleSubmit} className="space-y-6">
                <div className="text-center mb-6">
                  <p className="eyebrow mb-1" style={afr ? { color: afr.accent } : undefined}>{t('Réponse de')}</p>
                  <h2 className="text-2xl font-normal text-slate-800" style={afr ? { color: afr.ink } : undefined}>{shownGuestName || (isPreview ? t('Prénom de l’invité') : t('Cher invité'))}</h2>
                  {afr && <AfricanFrieze color={afr.dash} />}
                </div>

                <div className="flex gap-3">
                  <button 
                    type="button" 
                    onClick={() => {
                      setForm({...form, status: 'confirmé'});
                      setUserInteracted(true);
                    }}
                    className={`flex-1 py-4 rounded-2xl font-semibold text-sm transition-all duration-300 ${
                        form.status === 'confirmé' 
                        ? 'bg-ink text-white shadow-lg' 
                        : 'bg-white text-ink border border-slate-200 hover:border-ink'
                    }`}
                    style={afr ? (form.status === 'confirmé' ? { background: afr.strong, color: afr.onStrong } : { background: afr.paper, color: afr.strong, borderColor: afr.line }) : undefined}
                  >
                    {t('Je serai là')}
                  </button>
                  <button 
                    type="button" 
                    onClick={() => {
                      setForm({...form, status: 'décliné'});
                      setUserInteracted(true);
                    }}
                    className={`flex-1 py-4 rounded-2xl font-semibold text-sm transition-all duration-300 ${
                        form.status === 'décliné' 
                        ? 'bg-rose-500 text-white shadow-lg' 
                        : 'bg-white text-slate-600 border border-slate-200 hover:border-rose-300'
                    }`}
                    style={afr ? (form.status === 'décliné' ? { background: afr.ink, color: afr.card } : { background: afr.paper, color: afr.strong, borderColor: afr.line }) : undefined}
                  >
                    {t('Je ne pourrai pas')}
                  </button>
                </div>

                <AnimatePresence>
                  {form.status === 'confirmé' && (
                    <motion.div 
                        initial={{ opacity: 0, height: 0, y: -10 }} 
                        animate={{ opacity: 1, height: 'auto', y: 0 }} 
                        exit={{ opacity: 0, height: 0, y: -10 }}
                        className="space-y-5 bg-white p-6 rounded-3xl border border-slate-200 shadow-sm overflow-hidden"
                        style={afr ? { background: afr.field, borderColor: afr.line } : undefined}
                    >
                      {/* OPTION RAPIDE OU ÉVÉNEMENTS PERSONNALISÉS */}
                      <div className="space-y-3">
                        <label className="text-[10px] font-black uppercase tracking-widest text-slate-400 block" style={afr ? { color: afr.accent } : undefined}>
                          {t('À quels moments serez-vous présent(e) ?')}
                        </label>

                        <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 rounded-2xl" style={afr ? { background: afr.fieldAlt } : undefined}>
                          <button
                            type="button"
                            onClick={() => handleToggleAll(true)}
                            className={`py-2 px-3 rounded-xl text-xs font-bold transition-all ${
                              allEventsSelected 
                                ? 'bg-white text-slate-900 shadow-sm' 
                                : 'text-slate-500 hover:text-slate-900'
                            }`}
                            style={afr ? (allEventsSelected ? { background: afr.paper, color: afr.ink } : { color: afr.soft }) : undefined}
                          >
                            {t('Tous les moments')}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleToggleAll(false)}
                            className={`py-2 px-3 rounded-xl text-xs font-bold transition-all ${
                              !allEventsSelected 
                                ? 'bg-white text-slate-900 shadow-sm' 
                                : 'text-slate-500 hover:text-slate-900'
                            }`}
                            style={afr ? (!allEventsSelected ? { background: afr.paper, color: afr.ink } : { color: afr.soft }) : undefined}
                          >
                            {t('Sur-mesure')}
                          </button>
                        </div>

                        {/* LISTE DES ÉVÉNEMENTS À COCHER */}
                        <div className="space-y-2 pt-1">
                          {/* Dot */}
                          {flags.dot && (
                            <EventCheckbox 
                              icon={Handshake}
                              title={t('Dot')}
                              checked={form.attending_dot}
                              onChange={() => handleToggleEvent('attending_dot')}
                              theme={afr}
                            />
                          )}

                          {/* Mairie */}
                          {flags.civil && (
                            <EventCheckbox 
                              icon={Landmark}
                              title={t('Mairie')}
                              checked={form.attending_civil}
                              onChange={() => handleToggleEvent('attending_civil')}
                              theme={afr}
                            />
                          )}

                          {/* Église (Conditionnelle) */}
                          {flags.religious && (
                            <EventCheckbox 
                              icon={Cross}
                              title={t('Église')}
                              checked={form.attending_church}
                              onChange={() => handleToggleEvent('attending_church')}
                              theme={afr}
                            />
                          )}

                          {/* Réception */}
                          {flags.reception && (
                            <EventCheckbox 
                              icon={GlassWater}
                              title={t('Réception & Dîner')}
                              checked={form.attending_reception}
                              onChange={() => handleToggleEvent('attending_reception')}
                              theme={afr}
                            />
                          )}
                        </div>
                      </div>

                      <div className="h-[1px] bg-slate-100 w-full" style={afr ? { background: afr.line } : undefined} />

                      {/* NOTES */}
                      <textarea 
                        placeholder={t('Un petit mot pour nous ? (Allergies, musique...)')} 
                        className="w-full p-4 bg-slate-50 rounded-2xl text-sm font-medium outline-none h-24 resize-none focus:ring-2 focus:ring-rose-200 transition-all"
                        style={afr ? { background: afr.paper, border: `1.5px dotted ${afr.dash}`, color: afr.ink } : undefined}
                        value={form.notes}
                        onChange={e => setForm({...form, notes: e.target.value})}
                      />
                    </motion.div>
                  )}
                </AnimatePresence>

 {answerError && (
                  <p role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-center text-sm text-rose-700">
                    {answerError}
                  </p>
                )}

                <AnimatePresence>
                  {userInteracted && form.status !== '' && (
                    <motion.button 
                      initial={{ opacity: 0, y: 10, scale: 0.95 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: 10, scale: 0.95 }}
                      whileHover={{ scale: 1.02 }}
                      whileTap={{ scale: 0.98 }}
                      type="submit" 
                      disabled={sending || (!guestId && !isPreview)}
                      className="w-full py-5 rounded-full text-white font-black uppercase tracking-[0.2em] text-[11px] shadow-xl flex items-center justify-center gap-3 transition-all disabled:opacity-50"
                      style={afr ? { backgroundColor: afr.strong, color: afr.onStrong } : { backgroundColor: 'var(--wed-primary)', color: 'var(--wed-on-primary)' }}
                    >
                      {sending ? <Loader2 className="w-5 h-5 animate-spin" /> : <CheckCircle2 className="w-5 h-5" />}
                      {t('Valider ma réponse')}
                    </motion.button>
                  )}
                </AnimatePresence>
              </form>
              </>
            ) : (
              <motion.div 
                initial={{ scale: 0.8, opacity: 0 }} 
                animate={{ scale: 1, opacity: 1 }}
                transition={{ type: "spring", stiffness: 200, damping: 15 }}
                className="text-center py-8 space-y-4"
              >
                <motion.div 
                  initial={{ scale: 0 }}
                  animate={{ scale: 1 }}
                  transition={{ delay: 0.2, type: "spring" }}
                  className="w-20 h-20 bg-rose-100 text-rose-600 rounded-full flex items-center justify-center mx-auto shadow-md"
                  style={afr ? { background: afr.check, color: afr.strong } : undefined}
                >
                    <CheckCircle2 className="w-10 h-10" />
                </motion.div>
                <div>
                    <h3 className="text-2xl font-black text-slate-900" style={afr ? { color: afr.ink } : undefined}>{t('C’est noté !')}</h3>
                    <p className="text-slate-500 font-medium text-sm mt-1">{t('Merci pour votre réponse, {name}.', { name: shownGuestName })}</p>
                </div>
                {guestId && !isPreview && savedStatus === 'confirmé' && (
                  <GuestTicketCard m={m} marriageId={String(id)} guestId={guestId} theme={afr} />
                )}
              </motion.div>
            )}
            </Themed>
          </motion.div>

          {/* Après le mariage : WeddingStudio pour le mariage des invités (offre des mariés, recommandation) */}
          {closed && <AfterWeddingPromo couple={[m.partner_1_name, m.partner_2_name].filter(Boolean).join(' & ')} referralCode={m.referral_code} />}
        </div>

        {/* FOOTER */}
        <div className="mt-10 text-center px-8">
            <Heart className="w-5 h-5 text-rose-300 mx-auto mb-2 fill-rose-200 animate-pulse" />
            <p className="text-[10px] font-bold text-slate-300 uppercase tracking-widest leading-relaxed">
              {t('Fait avec amour pour le mariage de')} <br/> {m.partner_1_name} & {m.partner_2_name}
            </p>
            {music.track?.credit && (
              <p className="mt-3 text-[10px] text-slate-400">{t('Musique : {credit}', { credit: music.track.credit })}</p>
            )}
        </div>
      </div>
    </div>
  );
}

// Carte crème des modèles africains autour du contenu (aucun changement pour les autres modèles)
function Themed({ theme, children }: { theme: AfricanTheme | null; children: React.ReactNode }) {
  return theme ? <AfricanCard theme={theme}>{children}</AfricanCard> : <>{children}</>;
}

// Composant pour les cases à cocher des événements
function EventCheckbox({ icon: Icon, title, checked, onChange, theme }: { icon: any, title: string, checked: boolean, onChange: () => void, theme?: AfricanTheme | null }) {
  return (
    <motion.button
      whileTap={{ scale: 0.98 }}
      type="button"
      onClick={onChange}
      className={`w-full p-3.5 rounded-2xl flex items-center justify-between border-2 transition-all ${
        checked 
          ? 'bg-rose-50/50 border-rose-400 text-slate-900 shadow-sm' 
          : 'bg-slate-50 border-slate-100 text-slate-400 hover:bg-slate-100/60'
      }`}
      style={theme ? (checked ? { background: theme.check, borderColor: theme.dash, color: theme.ink } : { background: theme.paper, borderColor: theme.line, color: theme.soft }) : undefined}
    >
      <div className="flex items-center gap-3">
        <Icon size={18} className={checked ? 'text-rose-500' : 'text-slate-400'} style={theme ? { color: checked ? theme.accent : theme.soft } : undefined} />
        <span className="font-bold text-xs">{title}</span>
      </div>
      <div className={`w-6 h-6 rounded-full flex items-center justify-center transition-all ${
        checked ? 'bg-rose-500 text-white scale-110' : 'border-2 border-slate-200 bg-white'
      }`} style={theme ? (checked ? { background: theme.strong, color: theme.onStrong } : { borderColor: theme.line, background: theme.paper }) : undefined}>
        {checked && <Check size={14} strokeWidth={3} />}
      </div>
    </motion.button>
  );
}
