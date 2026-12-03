"use client";
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Heart, Save, Palette, Image as ImageIcon, Loader2, Clock, MapPin, Calendar,
  Check, Landmark, PartyPopper, Link as LinkIcon, Cross, AlertCircle, ExternalLink,
  MessageCircle, Smartphone, RotateCcw, Music, Info, LayoutTemplate, Play, Handshake, Ticket, Lock, Shirt, Languages, type LucideIcon,
} from 'lucide-react';
import imageCompression from 'browser-image-compression';
import { supabase } from '../../lib/supabase';
import CoverPhotoEditor, { DEFAULT_COVER_POSITION } from '../../../components/studio/CoverPhotoEditor';
import PalettePicker from '../../../components/studio/PalettePicker';
import MusicPicker from '../../../components/studio/MusicPicker';
import PracticalInfoEditor from '../../../components/studio/PracticalInfoEditor';
import FamilyDressEditor from '../../../components/studio/FamilyDressEditor';
import LanguageEditor from '../../../components/studio/LanguageEditor';
import { isLang, type Lang } from '../../../lib/i18n/core';
import { readContentEn, type CoupleContentEn } from '../../../lib/i18n/couple-content';
import {
  BOGOLAN_PATTERN, EMPTY_PAGNE, KITA_PATTERN, VILLAGE_GROUND, isAfricanTemplate, preparePagneForSave, readDressColors, readPagne, resolveDressCode, waxPattern,
  type CeremonyPagne, type DressCode,
} from '../../../lib/african-invitation';
import { prepareInfosForSave, sanitizeInfos, type PracticalInfo } from '../../../lib/practical-info';
import { DEFAULT_PALETTE, resolveAccent } from '../../../lib/palettes';
import { toISODate, toHHMM } from '../../../lib/event-datetime';
import { ceremonyFlags, isHttpUrl, mapsUrl } from '../../../lib/ceremonies';
import { DEFAULT_TEMPLATE, INVITATION_TEMPLATES, resolveTemplate, type InvitationTemplate } from '../../../lib/invitation-templates';
import { DEFAULT_NAME_FONT, NAME_FONTS, nameFontStyle, resolveNameFont, type NameFontId } from '../../../lib/name-fonts';
import {
  DEFAULT_WHATSAPP_TEMPLATE, WHATSAPP_PLACEHOLDERS, buildInvitationMessage, hasLinkPlaceholder,
} from '../../../lib/whatsapp-message';
import { forgetMarriage, getSessionUser, loadMarriage } from '../../../lib/current-marriage';
import posthog from 'posthog-js';
import { isPremium } from '../../../lib/plan';
import { resolveTicketRelease, type TicketRelease } from '../../../lib/ticket';

type Config = {
  invitation_template: InvitationTemplate;
  names_font: NameFontId;
  primary_color: string;
  accent_color: string;
  invitation_text: string;
  bg_image_url: string;
  bg_image_position: string;
  show_dot: boolean;
  show_civil: boolean;
  show_religious: boolean;
  show_reception: boolean;
  dot_date: string;
  dot_hour: string;
  dot_location: string;
  dot_maps_url: string;
  mairie_date: string;
  mairie_hour: string;
  mairie_location: string;
  mairie_maps_url: string;
  religious_date: string;
  religious_hour: string;
  religious_location: string;
  religious_maps_url: string;
  reception_date: string;
  reception_hour: string;
  reception_location: string;
  reception_maps_url: string;
  whatsapp_message: string;
  music_url: string; // '' = mélodie d'origine, 'none' = sans musique
  practical_info: PracticalInfo[];
  ticket_release: TicketRelease;
  family_1: string;
  family_2: string;
  dress_code: DressCode | '';
  dress_colors: string[];
  ceremony_pagne: CeremonyPagne;
  invitation_lang: Lang;
  content_en: CoupleContentEn;
};

const EMPTY_CONFIG: Config = {
  primary_color: DEFAULT_PALETTE.primary,
  accent_color: DEFAULT_PALETTE.accent,
  invitation_text: 'Vous êtes invités',
  bg_image_url: '',
  bg_image_position: DEFAULT_COVER_POSITION,
  show_civil: true,
  show_religious: false,
  show_reception: true,
  show_dot: false,
  dot_date: '', dot_hour: '', dot_location: '', dot_maps_url: '',
  mairie_date: '', mairie_hour: '', mairie_location: '', mairie_maps_url: '',
  religious_date: '', religious_hour: '', religious_location: '', religious_maps_url: '',
  reception_date: '', reception_hour: '', reception_location: '', reception_maps_url: '',
  invitation_template: DEFAULT_TEMPLATE,
  names_font: DEFAULT_NAME_FONT,
  whatsapp_message: DEFAULT_WHATSAPP_TEMPLATE,
  music_url: '',
  practical_info: [],
  ticket_release: 'confirmation',
  family_1: '',
  family_2: '',
  dress_code: '',
  dress_colors: [],
  ceremony_pagne: EMPTY_PAGNE,
  invitation_lang: 'fr',
  content_en: {},
};

// Colonnes ajoutées par les migrations 3 et 4 (enregistrées à part pour ne pas bloquer le reste)
const EXTENDED_KEYS = ['show_civil', 'show_religious', 'show_reception', 'whatsapp_message'] as const;
const COVER_KEYS = ['bg_image_position'] as const;
const ACCENT_KEYS = ['accent_color'] as const;
const MUSIC_KEYS = ['music_url'] as const;
const INFO_KEYS = ['practical_info'] as const;
const RECEPTION_DATE_KEYS = ['reception_date'] as const;
const TEMPLATE_KEYS = ['invitation_template'] as const;
const NAMES_FONT_KEYS = ['names_font'] as const;
const TICKET_KEYS = ['ticket_release'] as const;
const DOT_KEYS = ['show_dot', 'dot_date', 'dot_hour', 'dot_location', 'dot_maps_url'] as const;
const AFRICAN_KEYS = ['family_1', 'family_2', 'dress_code', 'dress_colors', 'ceremony_pagne'] as const;
const LANG_KEYS = ['invitation_lang', 'content_en'] as const;
const MAX_MUSIC_MB = 10;

const MAX_UPLOAD_MB = 15;

type Notice = { type: 'success' | 'error' | 'info'; text: string } | null;

export default function InvitationStudio() {
  const messageRef = useRef<HTMLTextAreaElement>(null);
  const iframeRef = useRef<HTMLIFrameElement>(null);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploadStage, setUploadStage] = useState<string | null>(null);
  const [musicStage, setMusicStage] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice>(null);
  const [marriage, setMarriage] = useState<any>(null);
  const [legacyValues, setLegacyValues] = useState<Record<string, string>>({});
  const [extendedAvailable, setExtendedAvailable] = useState(true);
  const [coverPositionAvailable, setCoverPositionAvailable] = useState(true);
  const [accentAvailable, setAccentAvailable] = useState(true);
  const [infosAvailable, setInfosAvailable] = useState(true);
  const [templateAvailable, setTemplateAvailable] = useState(true);
  const [dotAvailable, setDotAvailable] = useState(true);
  const [namesFontAvailable, setNamesFontAvailable] = useState(true);
  const [ticketAvailable, setTicketAvailable] = useState(true);
  const [africanAvailable, setAfricanAvailable] = useState(true);
  const [langAvailable, setLangAvailable] = useState(true);
  const [pagneStage, setPagneStage] = useState<string | null>(null);
  const [previewTab, setPreviewTab] = useState<'rsvp' | 'whatsapp'>('rsvp');

  const [config, setConfig] = useState<Config>(EMPTY_CONFIG);
  const [savedConfig, setSavedConfig] = useState<Config>(EMPTY_CONFIG);
  const isDirty = useMemo(() => JSON.stringify(config) !== JSON.stringify(savedConfig), [config, savedConfig]);

  const set = <K extends keyof Config>(key: K, value: Config[K]) => setConfig((prev) => ({ ...prev, [key]: value }));

  const flash = (n: Notice, ms = 3500) => {
    setNotice(n);
    if (n) setTimeout(() => setNotice((cur) => (cur === n ? null : cur)), ms);
  };

  useEffect(() => {
    const fetchConfig = async () => {
      try {
        const { data: { user } } = await getSessionUser();
        if (!user) return;
        const { data } = await loadMarriage(user.id);
        if (!data) return;

        setMarriage(data);
        setExtendedAvailable('whatsapp_message' in data);
        setCoverPositionAvailable('bg_image_position' in data);
        setAccentAvailable('accent_color' in data);
        setInfosAvailable('practical_info' in data);
        setTemplateAvailable('invitation_template' in data);
        setDotAvailable('show_dot' in data);
        setNamesFontAvailable('names_font' in data);
        setTicketAvailable('ticket_release' in data);
        setAfricanAvailable('family_1' in data);
        setLangAvailable('invitation_lang' in data);

        // Conversion des anciennes saisies en texte libre vers les formats des sélecteurs
        const year = data.wedding_date ? new Date(data.wedding_date).getFullYear() : undefined;
        const legacy: Record<string, string> = {};
        const asDate = (key: string) => {
          const iso = toISODate(data[key], year);
          if (data[key] && !iso) legacy[key] = data[key];
          return iso ?? '';
        };
        const asHour = (key: string) => {
          const hhmm = toHHMM(data[key]);
          if (data[key] && !hhmm) legacy[key] = data[key];
          return hhmm ?? '';
        };
        const flags = ceremonyFlags(data);
        const loaded: Config = {
          invitation_template: resolveTemplate(data.invitation_template),
          names_font: resolveNameFont(data.names_font).id,
          primary_color: data.primary_color || EMPTY_CONFIG.primary_color,
          accent_color: resolveAccent(data.primary_color, data.accent_color),
          invitation_text: data.invitation_text || EMPTY_CONFIG.invitation_text,
          bg_image_url: data.bg_image_url || '',
          bg_image_position: data.bg_image_position || DEFAULT_COVER_POSITION,
          show_dot: flags.dot,
          dot_date: asDate('dot_date'),
          dot_hour: asHour('dot_hour'),
          dot_location: data.dot_location || '',
          dot_maps_url: data.dot_maps_url || '',
          show_civil: flags.civil,
          show_religious: flags.religious,
          show_reception: flags.reception,
          mairie_date: asDate('mairie_date'),
          mairie_hour: asHour('mairie_hour'),
          mairie_location: data.mairie_location || '',
          mairie_maps_url: data.mairie_maps_url || '',
          religious_date: asDate('religious_date'),
          religious_hour: asHour('religious_hour'),
          religious_location: data.religious_location || '',
          religious_maps_url: data.religious_maps_url || '',
          reception_date: asDate('reception_date'),
          reception_hour: asHour('reception_hour'),
          reception_location: data.reception_location || '',
          reception_maps_url: data.reception_maps_url || '',
          whatsapp_message: data.whatsapp_message || DEFAULT_WHATSAPP_TEMPLATE,
          music_url: data.music_url || '',
          practical_info: sanitizeInfos(data.practical_info),
          ticket_release: resolveTicketRelease(data.ticket_release),
          family_1: data.family_1 || '',
          family_2: data.family_2 || '',
          dress_code: resolveDressCode(data.dress_code) ?? '',
          dress_colors: readDressColors(data.dress_colors),
          ceremony_pagne: { ...readPagne(data.ceremony_pagne) },
          invitation_lang: isLang(data.invitation_lang) ? data.invitation_lang : 'fr',
          content_en: readContentEn(data.content_en),
        };
        setLegacyValues(legacy);
        setConfig(loaded);
        setSavedConfig(loaded);
      } catch (error) {
        console.error('Erreur lors du chargement:', error);
      } finally {
        setLoading(false);
      }
    };
    fetchConfig();
  }, []);

  // Prévient avant de quitter la page avec des modifications non publiées
  useEffect(() => {
    if (!isDirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [isDirty]);

  // ── Aperçu : la vraie page RSVP dans une iframe, alimentée en direct ──
  const postPreview = useCallback(() => {
    iframeRef.current?.contentWindow?.postMessage({ type: 'studio-preview', config }, window.location.origin);
  }, [config]);

  useEffect(() => { postPreview(); }, [postPreview]);

  const replayIntro = () => {
    setPreviewTab('rsvp');
    iframeRef.current?.contentWindow?.postMessage({ type: 'studio-replay' }, window.location.origin);
  };

  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      if (e.origin === window.location.origin && e.data?.type === 'studio-preview-ready') postPreview();
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [postPreview]);

  const handleSave = async () => {
    if (!marriage) return;
    for (const [key, label] of [['dot_maps_url', 'dot'], ['mairie_maps_url', 'mairie'], ['religious_maps_url', 'église'], ['reception_maps_url', 'réception']] as const) {
      if (config[key] && !isHttpUrl(config[key])) {
        flash({ type: 'error', text: `Le lien Google Maps (${label}) n'est pas valide. Laissez-le vide pour qu'il soit créé automatiquement.` }, 5000);
        return;
      }
    }

    const preparedInfos = prepareInfosForSave(config.practical_info);
    if (preparedInfos.error) {
      flash({ type: 'error', text: preparedInfos.error }, 5000);
      return;
    }

    const preparedPagne = preparePagneForSave(config.ceremony_pagne);
    if (preparedPagne.error) {
      flash({ type: 'error', text: preparedPagne.error }, 5000);
      return;
    }

    setSaving(true);
    const { error } = await supabase.from('marriages').update({
      primary_color: config.primary_color,
      invitation_text: config.invitation_text,
      bg_image_url: config.bg_image_url,
      mairie_date: config.mairie_date || null,
      mairie_hour: config.mairie_hour || null,
      mairie_location: config.mairie_location,
      mairie_maps_url: config.mairie_maps_url,
      religious_date: config.religious_date || null,
      religious_hour: config.religious_hour || null,
      religious_location: config.religious_location,
      religious_maps_url: config.religious_maps_url,
      reception_hour: config.reception_hour || null,
      reception_location: config.reception_location,
      reception_maps_url: config.reception_maps_url,
    }).eq('id', marriage.id);

    if (error) {
      setSaving(false);
      flash({ type: 'error', text: `Erreur lors de la sauvegarde : ${error.message}` }, 6000);
      return;
    }

    // Réglages ajoutés par les migrations 3 à 5 : chacun enregistré à part, pour qu'une
    // migration non lancée n'empêche pas de publier le reste
    const message = config.whatsapp_message.trim();
    const optionalGroups = [
      {
        keys: EXTENDED_KEYS, label: 'la migration 3 (cérémonies, message WhatsApp)', onMissing: () => setExtendedAvailable(false),
        values: {
          show_civil: config.show_civil,
          show_religious: config.show_religious,
          show_reception: config.show_reception,
          whatsapp_message: !message || message === DEFAULT_WHATSAPP_TEMPLATE.trim() ? null : config.whatsapp_message,
        },
      },
      {
        keys: COVER_KEYS, label: 'la migration 4 (cadrage de la photo)', onMissing: () => setCoverPositionAvailable(false),
        values: { bg_image_position: config.bg_image_position === DEFAULT_COVER_POSITION ? null : config.bg_image_position },
      },
      {
        keys: MUSIC_KEYS, label: 'la migration 1 (musique)', onMissing: () => {},
        values: { music_url: config.music_url || null },
      },
      {
        keys: INFO_KEYS, label: 'la migration 6 (rubriques pratiques)', onMissing: () => setInfosAvailable(false),
        values: { practical_info: preparedInfos.infos.length ? preparedInfos.infos : null },
      },
      {
        keys: DOT_KEYS, label: 'la migration 12 (cérémonie de dot)', onMissing: () => setDotAvailable(false),
        values: {
          show_dot: config.show_dot,
          dot_date: config.dot_date || null,
          dot_hour: config.dot_hour || null,
          dot_location: config.dot_location,
          dot_maps_url: config.dot_maps_url,
        },
      },
      {
        keys: AFRICAN_KEYS, label: 'la migration 37 (familles, tenue et pagne)', onMissing: () => setAfricanAvailable(false),
        values: {
          family_1: config.family_1.trim() || null,
          family_2: config.family_2.trim() || null,
          dress_code: config.dress_code || null,
          dress_colors: config.dress_code === 'couleurs' ? readDressColors(config.dress_colors) : [],
          ceremony_pagne: preparedPagne.value,
        },
      },
      {
        keys: LANG_KEYS, label: "la migration 39 (langue de l'invitation)", onMissing: () => setLangAvailable(false),
        values: {
          invitation_lang: config.invitation_lang,
          // Seules les rubriques encore présentes gardent leur version anglaise
          content_en: (() => {
            const en = readContentEn(config.content_en);
            const ids = new Set(preparedInfos.infos.map((i) => i.id));
            const infos = Object.fromEntries(Object.entries(en.infos ?? {}).filter(([id]) => ids.has(id)));
            return { ...(en.invitation_text ? { invitation_text: en.invitation_text } : {}), ...(Object.keys(infos).length ? { infos } : {}) };
          })(),
        },
      },
      {
        keys: NAMES_FONT_KEYS, label: 'la migration 16 (police des prénoms)', onMissing: () => setNamesFontAvailable(false),
        values: { names_font: config.names_font === DEFAULT_NAME_FONT ? null : config.names_font },
      },
      {
        // « L'Avant-première » demande en plus la migration 27 (liste des modèles autorisés)
        keys: TEMPLATE_KEYS,
        label: config.invitation_template === 'avant_premiere' ? "la migration 27 (modèle L'Avant-première)"
          : isAfricanTemplate(config.invitation_template) ? 'la migration 37 (modèles africains)' : "la migration 11 (modèle d'invitation)",
        onMissing: () => { if (config.invitation_template !== 'avant_premiere' && !isAfricanTemplate(config.invitation_template)) setTemplateAvailable(false); },
        values: { invitation_template: config.invitation_template },
      },
      {
        keys: TICKET_KEYS, label: "la migration 33 (billet d'entrée)", onMissing: () => setTicketAvailable(false),
        values: { ticket_release: config.ticket_release },
      },
      {
        keys: RECEPTION_DATE_KEYS, label: 'la migration 10 (date de la réception)', onMissing: () => {},
        values: { reception_date: config.reception_date || null },
      },
      {
        keys: ACCENT_KEYS, label: "la migration 5 (couleur d'accent)", onMissing: () => setAccentAvailable(false),
        values: { accent_color: config.accent_color },
      },
    ];
    const failed: typeof optionalGroups = [];
    for (const group of optionalGroups) {
      const { error: groupError } = await supabase.from('marriages').update(group.values).eq('id', marriage.id);
      if (groupError) { failed.push(group); group.onMissing(); }
    }

    setSaving(false);
    setLegacyValues({});
    if (failed.length) {
      const saved = { ...config };
      for (const g of failed) for (const k of g.keys) (saved as any)[k] = (savedConfig as any)[k];
      setSavedConfig(saved);
      flash({ type: 'info', text: `Invitation publiée, sauf certains réglages : lancez ${failed.map((g) => g.label).join(' et ')} dans Supabase.` }, 8000);
      return;
    }
    setSavedConfig(config);
    posthog.capture('invitation_customization_saved', {
      invitation_template: config.invitation_template,
      enabled_ceremony_count: [config.show_dot, config.show_civil, config.show_religious, config.show_reception].filter(Boolean).length,
      has_cover_photo: Boolean(config.bg_image_url),
      has_music: Boolean(config.music_url && config.music_url !== 'none'),
    });
    forgetMarriage();
    setMarriage((m: any) => ({ ...m, ...config }));
    flash({ type: 'success', text: "L'invitation est publiée !" });
  };

  // Chanson du couple : envoyée telle quelle (MP3/M4A), lue en continu sur la page RSVP
  const handleMusicFile = async (file: File) => {
    if (!marriage) return;
    const ext = (file.name.split('.').pop() || '').toLowerCase();
    if (!file.type.startsWith('audio/') && !['mp3', 'm4a'].includes(ext)) {
      flash({ type: 'error', text: 'Ce fichier n’est pas un morceau audio. Choisissez un MP3 ou un M4A.' }, 5000);
      return;
    }
    if (file.size > MAX_MUSIC_MB * 1024 * 1024) {
      flash({ type: 'error', text: `Morceau trop lourd (${(file.size / 1024 / 1024).toFixed(1)} Mo). Maximum : ${MAX_MUSIC_MB} Mo.` }, 5000);
      return;
    }
    try {
      setMusicStage('Envoi du morceau…');
      const safeExt = ext === 'm4a' ? 'm4a' : 'mp3';
      // Type fixé d'après l'extension : les téléphones annoncent le .m4a de façons différentes (audio/x-m4a, audio/aac…)
      const filePath = `music/${marriage.id}-${Date.now()}.${safeExt}`;
      const { error: uploadError } = await supabase.storage
        .from('invitations')
        .upload(filePath, file, { contentType: safeExt === 'm4a' ? 'audio/mp4' : 'audio/mpeg', cacheControl: '31536000' });
      if (uploadError) throw uploadError;
      const { data: { publicUrl } } = supabase.storage.from('invitations').getPublicUrl(filePath);
      set('music_url', publicUrl);
      flash({ type: 'success', text: 'Morceau prêt : écoutez-le puis publiez.' });
    } catch (error: any) {
      flash({ type: 'error', text: error.message || "Erreur lors de l'envoi du morceau." }, 6000);
    } finally {
      setMusicStage(null);
    }
  };

  const handleCoverFile = async (file: File) => {
    if (!marriage) return;
    if (!file.type.startsWith('image/')) {
      flash({ type: 'error', text: 'Ce fichier n’est pas une image. Choisissez une photo JPG, PNG ou WebP.' }, 5000);
      return;
    }
    if (file.size > MAX_UPLOAD_MB * 1024 * 1024) {
      flash({ type: 'error', text: `Photo trop lourde (${(file.size / 1024 / 1024).toFixed(1)} Mo). Maximum : ${MAX_UPLOAD_MB} Mo.` }, 5000);
      return;
    }
    try {
      // Photo allégée pour un chargement rapide sur mobile, même en 3G (≈ 500 Ko, 1600 px max)
      setUploadStage('Optimisation de la photo…');
      let optimized: Blob;
      try {
        optimized = await imageCompression(file, { maxSizeMB: 0.5, maxWidthOrHeight: 1600, useWebWorker: true, fileType: 'image/jpeg', initialQuality: 0.82 });
      } catch {
        throw new Error('Format non lu par ce navigateur (photo HEIC ?). Essayez avec une photo JPG ou PNG.');
      }

      setUploadStage('Envoi…');
      const filePath = `backgrounds/${marriage.id}-${Date.now()}.jpg`;
      const { error: uploadError } = await supabase.storage
        .from('invitations')
        .upload(filePath, optimized, { contentType: 'image/jpeg', cacheControl: '31536000' });
      if (uploadError) throw uploadError;

      const { data: { publicUrl } } = supabase.storage.from('invitations').getPublicUrl(filePath);
      setConfig((prev) => ({ ...prev, bg_image_url: publicUrl, bg_image_position: DEFAULT_COVER_POSITION }));
      flash({ type: 'success', text: 'Photo prête : cadrez-la puis publiez.' });
    } catch (error: any) {
      flash({ type: 'error', text: error.message || "Erreur lors de l'envoi de la photo." }, 6000);
    } finally {
      setUploadStage(null);
    }
  };

  // Photo du pagne de la cérémonie : allégée puis envoyée avec les photos de l'invitation
  const handlePagneFile = async (file: File) => {
    if (!marriage) return;
    if (!file.type.startsWith('image/')) {
      flash({ type: 'error', text: 'Ce fichier n’est pas une photo. Choisissez une image JPG ou PNG.' }, 5000);
      return;
    }
    if (file.size > MAX_UPLOAD_MB * 1024 * 1024) {
      flash({ type: 'error', text: `Photo trop lourde (${(file.size / 1024 / 1024).toFixed(1)} Mo). Maximum : ${MAX_UPLOAD_MB} Mo.` }, 5000);
      return;
    }
    try {
      setPagneStage('Optimisation…');
      let optimized: Blob;
      try {
        optimized = await imageCompression(file, { maxSizeMB: 0.3, maxWidthOrHeight: 1200, useWebWorker: true, fileType: 'image/jpeg', initialQuality: 0.82 });
      } catch {
        throw new Error('Format non lu par ce navigateur (photo HEIC ?). Essayez avec une photo JPG ou PNG.');
      }
      setPagneStage('Envoi…');
      // Même dossier que la photo de couverture : seul autorisé par les règles du stockage (migration 25)
      const filePath = `backgrounds/${marriage.id}-pagne-${Date.now()}.jpg`;
      const { error: uploadError } = await supabase.storage.from('invitations').upload(filePath, optimized, { contentType: 'image/jpeg', cacheControl: '31536000' });
      if (uploadError) throw uploadError;
      const { data: { publicUrl } } = supabase.storage.from('invitations').getPublicUrl(filePath);
      setConfig((prev) => ({ ...prev, ceremony_pagne: { ...prev.ceremony_pagne, photo_url: publicUrl } }));
      flash({ type: 'success', text: 'Photo du pagne prête : pensez à publier.' });
    } catch (error) {
      flash({ type: 'error', text: (error instanceof Error && error.message) || "Erreur lors de l'envoi de la photo." }, 6000);
    } finally {
      setPagneStage(null);
    }
  };

  // Insère un repère ({prenom}, {lien}…) à la position du curseur
  const insertPlaceholder = (token: string) => {
    const el = messageRef.current;
    const text = config.whatsapp_message;
    const start = el?.selectionStart ?? text.length;
    const end = el?.selectionEnd ?? text.length;
    set('whatsapp_message', text.slice(0, start) + token + text.slice(end));
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(start + token.length, start + token.length);
    });
  };

  const couple = [marriage?.partner_1_name, marriage?.partner_2_name].filter(Boolean).join(' & ');
  const sampleMessage = buildInvitationMessage(config.whatsapp_message, {
    prenom: 'Aya Bamba',
    maries: couple || 'Awa & Yao',
    lien: `${typeof window !== 'undefined' ? window.location.origin : ''}/rsvp/${marriage?.id ?? ''}?guest=…`,
  });

  if (loading) return (
    <div className="flex h-screen flex-col items-center justify-center bg-ivory">
      <Loader2 className="h-8 w-8 animate-spin text-rose-500" />
      <p className="mt-4 text-sm text-slate-500">Chargement du studio…</p>
    </div>
  );

  return (
    <div className="min-h-screen bg-ivory p-4 text-ink sm:p-8 lg:p-12">
      <AnimatePresence>
        {notice && (
          <motion.div
            initial={{ opacity: 0, y: -16, x: '-50%' }} animate={{ opacity: 1, y: 0, x: '-50%' }} exit={{ opacity: 0, y: -16, x: '-50%' }}
            role="status"
            className={`fixed left-1/2 top-6 z-[200] flex max-w-[92vw] items-center gap-3 rounded-2xl px-5 py-3.5 text-sm font-medium shadow-xl ${
              notice.type === 'error' ? 'bg-red-600 text-white' : notice.type === 'info' ? 'bg-amber-100 text-amber-900 ring-1 ring-amber-300' : 'bg-ink text-white'
            }`}
          >
            {notice.type === 'success' ? <Check className="h-4 w-4 shrink-0 text-amber-300" /> : <AlertCircle className="h-4 w-4 shrink-0" />}
            {notice.text}
          </motion.div>
        )}
      </AnimatePresence>

      <div className="mx-auto grid max-w-[1400px] grid-cols-1 items-start gap-8 lg:grid-cols-12 lg:gap-12">
        {/* ═════════ CONFIGURATION ═════════ */}
        <div className="space-y-8 lg:col-span-7">
          <header>
            <p className="eyebrow">Faire-part & RSVP</p>
            <h1 className="mt-2 text-3xl font-normal sm:text-4xl">Le <span className="italic text-rose-500">studio</span></h1>
            <p className="mt-1 text-slate-500">Composez l&apos;invitation que vos proches recevront. L&apos;aperçu se met à jour en direct.</p>
          </header>

          {/* Modèle */}
          <Card icon={LayoutTemplate} title="Modèle de l'invitation" subtitle="La mise en scène que vos invités découvrent en ouvrant le lien. Le contenu reste le même.">
            <div role="radiogroup" aria-label="Modèle de l'invitation" data-guide="studio-templates" className="grid grid-cols-1 gap-2.5">
              {INVITATION_TEMPLATES.map((t) => {
                const active = config.invitation_template === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => { set('invitation_template', t.id); setPreviewTab('rsvp'); }}
                    className={`group flex items-start gap-3 rounded-2xl border p-3 text-left transition-all ${active ? 'border-amber-400 bg-amber-50/60 ring-2 ring-amber-200' : 'border-slate-200 bg-white hover:border-amber-300'}`}
                  >
                    <TemplateThumb id={t.id} color={config.primary_color} accent={config.accent_color} />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-1.5 font-semibold text-ink">
                        {t.label}
                        {active && <Check className="h-4 w-4 text-amber-600" />}
                      </span>
                      <span className="mt-0.5 block text-xs leading-relaxed text-slate-500">{t.description}</span>
                    </span>
                  </button>
                );
              })}
            </div>
            {config.invitation_template !== 'classique' && (
              <button type="button" onClick={replayIntro} className="inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-ink hover:border-amber-300">
                <Play className="h-4 w-4" /> Revoir l&apos;animation dans l&apos;aperçu
              </button>
            )}
            {!templateAvailable && (
              <p className="text-xs text-amber-700">Le modèle sera enregistré après la migration « 20261001_11_modele_invitation.sql ».</p>
            )}
          </Card>

          {/* Identité & photo */}
          <div className="grid grid-cols-1 gap-6">
            <Card guide="studio-colors" icon={Palette} title="Couleurs de l'invitation" subtitle="Toute la page RSVP s'accorde à votre palette : fonds, boutons, filets et détails.">
              <PalettePicker
                primary={config.primary_color}
                accent={config.accent_color}
                onChange={(primary, accent) => setConfig((prev) => ({ ...prev, primary_color: primary, accent_color: accent }))}
              />
              {!accentAvailable && (
                <p className="text-xs text-amber-700">La couleur d&apos;accent sera enregistrée après la migration « 20260930_05_couleur_accent.sql ».</p>
              )}
              <Field label="Police des prénoms">
                <div role="radiogroup" aria-label="Police des prénoms" className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {NAME_FONTS.map((f) => {
                    const active = config.names_font === f.id;
                    return (
                      <button
                        key={f.id}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        onClick={() => { set('names_font', f.id); setPreviewTab('rsvp'); }}
                        className={`flex min-w-0 flex-col items-center gap-1 rounded-2xl border px-2 pb-2 pt-3 transition-all ${active ? 'border-amber-400 bg-amber-50/60 ring-2 ring-amber-200' : 'border-slate-200 bg-white hover:border-amber-300'}`}
                      >
                        <span className="block w-full truncate text-center font-display text-[1.35rem] leading-tight text-ink" style={nameFontStyle(f.id)}>
                          {[marriage?.partner_1_name, marriage?.partner_2_name].filter(Boolean).join(' & ') || 'Awa & Yao'}
                        </span>
                        <span className={`flex items-center gap-1 text-[11px] font-semibold ${active ? 'text-amber-700' : 'text-slate-500'}`}>
                          {active && <Check className="h-3 w-3" />} {f.label}
                        </span>
                      </button>
                    );
                  })}
                </div>
                {!namesFontAvailable && <p className="mt-2 text-xs text-amber-700">La police sera enregistrée après la migration « 20261007_16_police_prenoms.sql ».</p>}
              </Field>
              <Field label="Titre de l'invitation">
                <input type="text" value={config.invitation_text} onChange={(e) => set('invitation_text', e.target.value)} placeholder="Ex : Vous êtes invités" className={inputClass} />
              </Field>
            </Card>

            <Card icon={ImageIcon} title="Photo de couverture">
              <div className="max-w-sm" data-guide="studio-cover">
              <CoverPhotoEditor
                url={config.bg_image_url}
                position={config.bg_image_position}
                busyLabel={uploadStage}
                onPickFile={handleCoverFile}
                onChangePosition={(p) => set('bg_image_position', p)}
                onRemove={() => setConfig((prev) => ({ ...prev, bg_image_url: '', bg_image_position: DEFAULT_COVER_POSITION }))}
              />
              </div>
              {!coverPositionAvailable && config.bg_image_url && (
                <p className="text-xs text-amber-700">Le cadrage sera enregistré après la migration « 20260930_04_cadrage_photo_couverture.sql ».</p>
              )}
            </Card>
          </div>

          {/* Programme */}
          <Card guide="studio-program" icon={Clock} title="Le programme" subtitle="Activez uniquement les cérémonies prévues : les autres n'apparaîtront pas aux invités.">
            {!extendedAvailable && <MigrationHint />}
            <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
              <CeremonyCard icon={Handshake} title="Cérémonie de dot" tone="emerald" enabled={config.show_dot} onToggle={(v) => set('show_dot', v)}>
                <DateField label="Date de la cérémonie de dot" value={config.dot_date} onChange={(v) => set('dot_date', v)} legacy={legacyValues.dot_date} />
                <TimeField label="Heure de la cérémonie de dot" value={config.dot_hour} onChange={(v) => set('dot_hour', v)} legacy={legacyValues.dot_hour} />
                <IconInput icon={MapPin} placeholder="Lieu (ex : Domicile familial, Yopougon)" value={config.dot_location} onChange={(v) => set('dot_location', v)} />
                <MapsField value={config.dot_maps_url} location={config.dot_location} onChange={(v) => set('dot_maps_url', v)} />
                {!dotAvailable && <p className="text-xs text-amber-700">La dot sera enregistrée après la migration « 20261001_12_ceremonie_dot.sql ».</p>}
              </CeremonyCard>

              <CeremonyCard icon={Landmark} title="Cérémonie civile" tone="rose" enabled={config.show_civil} onToggle={(v) => set('show_civil', v)}>
                <DateField label="Date de la cérémonie civile" value={config.mairie_date} onChange={(v) => set('mairie_date', v)} legacy={legacyValues.mairie_date} />
                <TimeField label="Heure de la cérémonie civile" value={config.mairie_hour} onChange={(v) => set('mairie_hour', v)} legacy={legacyValues.mairie_hour} />
                <IconInput icon={MapPin} placeholder="Lieu (ex : Mairie de Cocody)" value={config.mairie_location} onChange={(v) => set('mairie_location', v)} />
                <MapsField value={config.mairie_maps_url} location={config.mairie_location} onChange={(v) => set('mairie_maps_url', v)} />
              </CeremonyCard>

              <CeremonyCard icon={Cross} title="Cérémonie religieuse" tone="blue" enabled={config.show_religious} onToggle={(v) => set('show_religious', v)}>
                <DateField label="Date de la cérémonie religieuse" value={config.religious_date} onChange={(v) => set('religious_date', v)} legacy={legacyValues.religious_date} />
                <TimeField label="Heure de la cérémonie religieuse" value={config.religious_hour} onChange={(v) => set('religious_hour', v)} legacy={legacyValues.religious_hour} />
                <IconInput icon={MapPin} placeholder="Lieu (ex : Paroisse Saint-Laurent)" value={config.religious_location} onChange={(v) => set('religious_location', v)} />
                <MapsField value={config.religious_maps_url} location={config.religious_location} onChange={(v) => set('religious_maps_url', v)} />
              </CeremonyCard>

              <CeremonyCard icon={PartyPopper} title="Réception & dîner" tone="amber" enabled={config.show_reception} onToggle={(v) => set('show_reception', v)}>
                <DateField label="Date de la réception" value={config.reception_date} onChange={(v) => set('reception_date', v)} legacy={legacyValues.reception_date} />
                <TimeField label="Heure de la réception" value={config.reception_hour} onChange={(v) => set('reception_hour', v)} legacy={legacyValues.reception_hour} />
                <IconInput icon={MapPin} placeholder="Lieu de la fête" value={config.reception_location} onChange={(v) => set('reception_location', v)} />
                <MapsField value={config.reception_maps_url} location={config.reception_location} onChange={(v) => set('reception_maps_url', v)} />
              </CeremonyCard>
            </div>
          </Card>

          <Card guide="studio-family" icon={Shirt} title="Familles et tenue" subtitle="Les familles qui invitent, la tenue demandée et le pagne de la cérémonie. Très utile pour la dot.">
            <FamilyDressEditor
              value={{ family_1: config.family_1, family_2: config.family_2, dress_code: config.dress_code, dress_colors: config.dress_colors, ceremony_pagne: config.ceremony_pagne }}
              onChange={(patch) => { setConfig((prev) => ({ ...prev, ...patch })); setPreviewTab('rsvp'); }}
              partner1={marriage?.partner_1_name}
              partner2={marriage?.partner_2_name}
              photoBusy={pagneStage}
              onPickPhoto={handlePagneFile}
            />
            {!africanAvailable && <p className="text-xs text-amber-700">Ces informations seront enregistrées après la migration « 20261116_37_invitations_africaines.sql ».</p>}
          </Card>

          {/* Message WhatsApp */}
          <Card guide="studio-infos" icon={Info} title="Infos pratiques" subtitle="Dress code, contact, hébergement… affichés sous le programme de l'invitation.">
            {!infosAvailable && (
              <p className="flex items-start gap-2 rounded-xl bg-amber-50 p-3 text-xs text-amber-800 ring-1 ring-amber-200">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                Pour enregistrer ces rubriques, lancez la migration « 20260930_06_rubriques_pratiques.sql » dans Supabase. En attendant, l&apos;aperçu fonctionne.
              </p>
            )}
            <PracticalInfoEditor value={config.practical_info} onChange={(v) => set('practical_info', v)} />
          </Card>

          <Card guide="studio-language" icon={Languages} title="Langue de l'invitation" subtitle="La langue dans laquelle vos invités découvrent l'invitation, et la version anglaise de vos textes.">
            {!langAvailable && (
              <p className="flex items-start gap-2 rounded-xl bg-amber-50 p-3 text-xs text-amber-800 ring-1 ring-amber-200">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                Pour enregistrer ces réglages, lancez la migration « 20261203_39_langue_invitation.sql » dans Supabase. En attendant, l&apos;aperçu fonctionne.
              </p>
            )}
            <LanguageEditor
              lang={config.invitation_lang}
              content={config.content_en}
              invitationText={config.invitation_text}
              infos={config.practical_info}
              onChangeLang={(l) => set('invitation_lang', l)}
              onChangeContent={(c) => set('content_en', c)}
            />
          </Card>

          <Card guide="studio-ticket" icon={Ticket} title="Billet d'entrée" subtitle="Chaque invité qui confirme reçoit un billet à son nom, avec un QR code scanné à l'accueil.">
            {!isPremium(marriage) ? (
              <p className="flex items-start gap-2 rounded-xl bg-ivory p-3 text-sm text-slate-600">
                <Lock className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                <span>Disponible avec les formules payantes. <a href="/dashboard/accueil" className="font-semibold text-rose-600 underline-offset-4 hover:underline">Découvrir l&apos;accueil des invités</a></span>
              </p>
            ) : (
              <>
                <div role="radiogroup" aria-label="Quand l'invité reçoit-il son billet ?" className="grid gap-2 sm:grid-cols-2">
                  {([
                    { id: 'confirmation', title: 'Dès la confirmation', text: "L'invité voit son billet juste après avoir répondu « Je serai là »." },
                    { id: 'veille', title: 'La veille', text: "Disponible la veille de sa première cérémonie : moins de risque qu'il le donne à quelqu'un d'autre." },
                  ] as const).map((o) => {
                    const active = config.ticket_release === o.id;
                    return (
                      <button
                        key={o.id}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        onClick={() => set('ticket_release', o.id)}
                        className={`rounded-2xl border p-4 text-left transition-all ${active ? 'border-amber-400 bg-amber-50/60 ring-2 ring-amber-200' : 'border-slate-200 bg-white hover:border-amber-300'}`}
                      >
                        <span className="flex items-center gap-1.5 text-sm font-semibold text-ink">{active && <Check className="h-4 w-4 text-amber-700" />} {o.title}</span>
                        <span className="mt-1 block text-xs text-slate-500">{o.text}</span>
                      </button>
                    );
                  })}
                </div>
                <p className="text-xs text-slate-500">Un billet ne sert qu&apos;une fois, et il est refusé si l&apos;invité annule sa venue. Envoyez les billets et suivez les arrivées depuis la page <a href="/dashboard/accueil" className="font-semibold text-rose-600 underline-offset-4 hover:underline">Accueil des invités</a>.</p>
                {!ticketAvailable && <p className="text-xs text-amber-700">Ce choix sera enregistré après la migration « 20261103_33_billet_disponibilite.sql ».</p>}
              </>
            )}
          </Card>

          <Card guide="studio-music" icon={Music} title="Musique d'ambiance" subtitle="Vos invités peuvent l'écouter en ouvrant l'invitation. Appuyez sur lecture pour l'essayer.">
            <MusicPicker
              value={config.music_url}
              busyLabel={musicStage}
              onChange={(v) => set('music_url', v)}
              onPickFile={handleMusicFile}
            />
          </Card>

          <Card guide="studio-message" icon={MessageCircle} title="Message WhatsApp" subtitle="Le texte envoyé à chaque invité. Les repères sont remplacés automatiquement.">
            {!extendedAvailable && <MigrationHint />}
            <div className="flex flex-wrap items-center gap-2">
              {WHATSAPP_PLACEHOLDERS.map(({ token, label }) => (
                <button
                  key={token}
                  type="button"
                  onClick={() => insertPlaceholder(token)}
                  className="rounded-full border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-800 transition-colors hover:bg-amber-100"
                  title={`Insérer : ${label}`}
                >
                  {token} <span className="font-normal text-amber-700/80">· {label}</span>
                </button>
              ))}
              <button
                type="button"
                onClick={() => set('whatsapp_message', DEFAULT_WHATSAPP_TEMPLATE)}
                className="ml-auto inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-ink"
              >
                <RotateCcw className="h-3.5 w-3.5" /> Message par défaut
              </button>
            </div>
            <textarea
              ref={messageRef}
              value={config.whatsapp_message}
              onChange={(e) => set('whatsapp_message', e.target.value)}
              rows={14}
              className="w-full resize-y rounded-2xl border border-slate-200 bg-white p-4 text-[15px] leading-relaxed text-ink outline-none transition-colors focus:border-amber-400"
              aria-label="Message WhatsApp"
            />
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              {hasLinkPlaceholder(config.whatsapp_message) ? (
                <span className="text-slate-500">Astuce : *gras* et _italique_ fonctionnent dans WhatsApp.</span>
              ) : (
                <span className="font-medium text-amber-700">Sans {'{lien}'}, le lien de réponse sera ajouté à la fin du message.</span>
              )}
              <button type="button" onClick={() => setPreviewTab('whatsapp')} className="font-semibold text-rose-600 hover:text-rose-700 lg:hidden">
                Voir l&apos;aperçu
              </button>
            </div>
          </Card>

          {/* Publication */}
          <div data-guide="studio-publish" className="sticky bottom-4 z-30 flex items-center gap-3 rounded-2xl border border-slate-200/80 bg-white/90 p-3 shadow-lg backdrop-blur">
            <p className="flex-1 pl-2 text-sm text-slate-500">
              {isDirty ? <span className="font-medium text-amber-700">Modifications non publiées</span> : 'Tout est à jour'}
            </p>
            <button onClick={handleSave} disabled={saving || !isDirty} className="inline-flex items-center gap-2 rounded-xl bg-ink px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-rose-700 disabled:opacity-40">
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
              {saving ? 'Publication…' : 'Publier'}
            </button>
          </div>
        </div>

        {/* ═════════ APERÇU ═════════ */}
        <div className="flex flex-col items-center lg:col-span-5">
          <div className="flex w-full flex-col items-center gap-5 lg:sticky lg:top-8">
            <div className="flex rounded-full border border-slate-200 bg-white p-1 shadow-sm">
              {([['rsvp', 'Page RSVP', Smartphone], ['whatsapp', 'Message WhatsApp', MessageCircle]] as const).map(([id, label, Icon]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setPreviewTab(id)}
                  className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-medium transition-all ${previewTab === id ? 'bg-ink text-white shadow-sm' : 'text-slate-500 hover:text-ink'}`}
                >
                  <Icon className="h-4 w-4" /> {label}
                </button>
              ))}
            </div>

            <div className="relative h-[720px] w-full max-w-[360px] overflow-hidden rounded-[3rem] border-[10px] border-ink bg-ink shadow-2xl">
              <div className="absolute left-1/2 top-0 z-20 h-6 w-28 -translate-x-1/2 rounded-b-2xl bg-ink" />
              <div className="absolute inset-0 overflow-hidden rounded-[2.4rem] bg-white">
                {/* L'iframe reste montée pour garder l'aperçu à jour pendant qu'on regarde le message */}
                {marriage && (
                  <iframe
                    ref={iframeRef}
                    src={`/rsvp/${marriage.id}?preview=1`}
                    title="Aperçu de la page RSVP"
                    onLoad={postPreview}
                    className={`h-full w-full border-0 ${previewTab === 'rsvp' ? '' : 'invisible'}`}
                  />
                )}
                {previewTab === 'whatsapp' && <WhatsAppPreview couple={couple} message={sampleMessage} />}
              </div>
            </div>

            {marriage && previewTab === 'rsvp' && (
              <a href={`/rsvp/${marriage.id}?preview=1`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-500 hover:text-ink">
                <ExternalLink className="h-4 w-4" /> Ouvrir en plein écran
              </a>
            )}
            <p className="max-w-[360px] text-center text-xs leading-relaxed text-slate-500">
              {previewTab === 'rsvp'
                ? "Aperçu de la vraie page reçue par vos invités, avec vos modifications non publiées."
                : "Exemple pour une invitée nommée Aya Bamba. Chaque invité reçoit son propre lien."}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ─────────── Composants ─────────── */

// Vignettes des modèles, aux couleurs du couple
function TemplateThumb({ id, color, accent }: { id: InvitationTemplate; color: string; accent: string }) {
  return (
    <span aria-hidden className="grid h-[4.5rem] w-14 shrink-0 place-items-center overflow-hidden rounded-xl bg-slate-50 ring-1 ring-slate-200">
      {id === 'pagne' ? (
        <span className="relative h-full w-full" style={{ backgroundImage: waxPattern(color, accent), backgroundSize: '24px 24px' }}>
          <span className="absolute inset-x-1.5 bottom-1.5 h-6 rounded-md bg-[#fbf3e4]" />
        </span>
      ) : id === 'kita' ? (
        <span className="relative h-full w-full" style={{ backgroundImage: KITA_PATTERN, backgroundSize: '50px 32px' }}>
          <span className="absolute left-1/2 top-[30%] h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-[#5a2d12] bg-[#fff7ec]" />
          <span className="absolute inset-x-1.5 bottom-1.5 h-6 rounded-md border-2 border-[#5a2d12] bg-[#fff7ec]" />
        </span>
      ) : id === 'village' ? (
        <span className="relative h-full w-full" style={{ background: 'linear-gradient(#f39a3d, #f9dfa2 45%)' }}>
          <span className="absolute left-1/2 top-[18%] h-5 w-5 -translate-x-1/2 rounded-full bg-[#fff1c9]" />
          <svg viewBox="0 0 56 20" className="absolute inset-x-0 top-[30%] w-full"><rect x="8" y="10" width="14" height="10" fill="#c27a3e" /><path d="M5 11 L15 2 L25 11Z" fill="#d9a441" /><rect x="30" y="12" width="11" height="8" fill="#b36a32" /><path d="M28 13 L35.5 6 L43 13Z" fill="#cf9a3a" /></svg>
          <span className="absolute inset-x-0 bottom-0 top-[58%]" style={{ backgroundImage: VILLAGE_GROUND, backgroundSize: '30px 22px' }} />
          <span className="absolute inset-x-1.5 bottom-1.5 h-5 rounded-md border border-[#7a3c16] bg-[#f6e7cf]" />
        </span>
      ) : id === 'bogolan' ? (
        <span className="relative h-full w-full" style={{ backgroundImage: BOGOLAN_PATTERN, backgroundSize: '22px 22px' }}>
          <span className="absolute inset-2 rounded-md bg-[#efe4cf]" />
          <span className="absolute inset-x-4 top-1/2 h-1.5 -translate-y-1/2 rounded bg-[#4a2a17]" />
        </span>
      ) : id === 'avant_premiere' ? (
        <svg viewBox="0 0 56 72" className="h-full w-full">
          <rect x="8" y="4" width="40" height="64" rx="5" fill="#0b0b0c" />
          <rect x="8" y="4" width="40" height="34" rx="5" fill={color} opacity=".85" />
          <rect x="8" y="26" width="40" height="12" fill="#0b0b0c" opacity=".55" />
          <rect x="16" y="30" width="24" height="3.5" rx="1" fill="white" />
          <rect x="12" y="41" width="15" height="5" rx="1" fill="white" />
          <rect x="29" y="41" width="15" height="5" rx="1" fill="#6d6d6e" />
          <rect x="12" y="51" width="10" height="7" rx="1" fill={accent} />
          <rect x="23.5" y="51" width="10" height="7" rx="1" fill={color} />
          <rect x="35" y="51" width="10" height="7" rx="1" fill={accent} opacity=".6" />
        </svg>
      ) : id === 'story' ? (
        <svg viewBox="0 0 56 72" className="h-full w-full">
          <rect x="8" y="4" width="40" height="64" rx="5" fill="#1b1220" />
          <rect x="8" y="4" width="40" height="40" rx="5" fill={color} opacity=".9" />
          <g fill="white" opacity=".9"><rect x="11" y="7" width="8" height="1.6" rx=".8" /><rect x="20.5" y="7" width="8" height="1.6" rx=".8" opacity=".45" /><rect x="30" y="7" width="8" height="1.6" rx=".8" opacity=".45" /><rect x="39.5" y="7" width="6" height="1.6" rx=".8" opacity=".45" /></g>
          <rect x="13" y="50" width="22" height="3" rx="1.5" fill={accent} />
          <rect x="13" y="57" width="30" height="5" rx="2.5" fill="white" />
        </svg>
      ) : id === 'enveloppe' ? (
        <svg viewBox="0 0 56 72" className="h-full w-full">
          <rect x="6" y="22" width="44" height="30" rx="3" fill={color} />
          <path d="M6,22 L28,40 L50,22" fill={color} stroke="white" strokeOpacity=".35" />
          <path d="M6,52 L28,36 L50,52" fill="none" stroke="white" strokeOpacity=".25" />
          <circle cx="28" cy="38" r="6" fill={accent} />
        </svg>
      ) : (
        <svg viewBox="0 0 56 72" className="h-full w-full">
          <rect x="8" y="6" width="40" height="60" rx="4" fill="white" stroke="#e7e2db" />
          <rect x="8" y="6" width="40" height="24" rx="4" fill={color} opacity=".85" />
          <rect x="16" y="36" width="24" height="3" rx="1.5" fill={accent} />
          <rect x="14" y="44" width="28" height="7" rx="2" fill="#efe9e2" />
          <rect x="14" y="54" width="28" height="7" rx="2" fill="#efe9e2" />
        </svg>
      )}
    </span>
  );
}

const inputClass = 'w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-[15px] text-ink outline-none transition-colors placeholder:text-slate-400 focus:border-amber-400';

function Card({ icon: Icon, title, subtitle, guide, children }: { icon: LucideIcon; title: string; subtitle?: string; guide?: string; children: React.ReactNode }) {
  return (
    <section data-guide={guide} className="space-y-5 rounded-[1.5rem] border border-slate-200/80 bg-white p-5 shadow-sm sm:p-7">
      <div className="flex items-start gap-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full border border-amber-300 text-amber-700"><Icon className="h-[18px] w-[18px]" strokeWidth={1.6} /></span>
        <div>
          <h2 className="font-display text-xl text-ink">{title}</h2>
          {subtitle && <p className="mt-0.5 text-sm text-slate-500">{subtitle}</p>}
        </div>
      </div>
      {children}
    </section>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block space-y-1.5">
      <span className="block text-xs font-semibold text-slate-600">{label}</span>
      {children}
    </label>
  );
}

const TONES = {
  rose: { ring: 'border-rose-200', bg: 'bg-rose-50/40', text: 'text-rose-600', switch: 'bg-rose-500' },
  blue: { ring: 'border-blue-200', bg: 'bg-blue-50/40', text: 'text-blue-600', switch: 'bg-blue-500' },
  amber: { ring: 'border-amber-200', bg: 'bg-amber-50/40', text: 'text-amber-700', switch: 'bg-amber-500' },
  emerald: { ring: 'border-emerald-200', bg: 'bg-emerald-50/40', text: 'text-emerald-700', switch: 'bg-emerald-500' },
} as const;

function CeremonyCard({ icon: Icon, title, tone, enabled, onToggle, children }: {
  icon: LucideIcon; title: string; tone: keyof typeof TONES; enabled: boolean; onToggle: (v: boolean) => void; children: React.ReactNode;
}) {
  const t = TONES[tone];
  return (
    <div className={`min-w-0 rounded-2xl border p-4 transition-colors sm:p-5 ${enabled ? `${t.ring} ${t.bg}` : 'border-dashed border-slate-200 bg-slate-50/50'}`}>
      <div className="flex items-center justify-between gap-3">
        <p className={`flex items-center gap-2.5 text-sm font-semibold ${enabled ? t.text : 'text-slate-400'}`}>
          <Icon className="h-4 w-4" strokeWidth={1.8} /> {title}
        </p>
        <button
          type="button"
          role="switch"
          aria-checked={enabled}
          aria-label={`${title} : ${enabled ? 'prévue' : 'non prévue'}`}
          onClick={() => onToggle(!enabled)}
          className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${enabled ? t.switch : 'bg-slate-300'}`}
        >
          <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${enabled ? 'left-[22px]' : 'left-0.5'}`} />
        </button>
      </div>
      {enabled ? (
        <div className="mt-4 space-y-3">{children}</div>
      ) : (
        <p className="mt-3 text-sm text-slate-400">Non prévue — masquée sur l&apos;invitation.</p>
      )}
    </div>
  );
}

function IconInput({ icon: Icon, value, onChange, placeholder }: { icon: LucideIcon; value: string; onChange: (v: string) => void; placeholder: string }) {
  return (
    <div className="relative">
      <Icon className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
      <input type="text" value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} aria-label={placeholder} className={`${inputClass} pl-10`} />
    </div>
  );
}

function LegacyNote({ value, what }: { value?: string; what: string }) {
  if (!value) return null;
  return <p className="mt-1.5 pl-1 text-xs text-amber-700">Ancienne saisie « {value} » : choisissez {what} ci-dessus.</p>;
}

function DateField({ label, value, onChange, legacy }: { label: string; value: string; onChange: (v: string) => void; legacy?: string }) {
  return (
    <div className="min-w-0">
      <div className="relative min-w-0">
        <Calendar className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <input type="date" aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} className={`${inputClass} min-h-[3rem] min-w-0 cursor-pointer pl-10`} />
      </div>
      <LegacyNote value={legacy} what="la date" />
    </div>
  );
}

function TimeField({ label, value, onChange, legacy }: { label: string; value: string; onChange: (v: string) => void; legacy?: string }) {
  return (
    <div className="min-w-0">
      <div className="relative min-w-0">
        <Clock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <input type="time" aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} className={`${inputClass} min-h-[3rem] min-w-0 cursor-pointer pl-10`} />
      </div>
      <LegacyNote value={legacy} what="l'heure" />
    </div>
  );
}

function MapsField({ value, location, onChange }: { value: string; location: string; onChange: (v: string) => void }) {
  const invalid = Boolean(value) && !isHttpUrl(value);
  const effective = mapsUrl(value, location);
  return (
    <div>
      <div className="flex gap-2">
        <div className="relative flex-1">
          <LinkIcon className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="url"
            inputMode="url"
            value={value}
            onChange={(e) => onChange(e.target.value)}
            placeholder="Lien Google Maps (facultatif)"
            aria-label="Lien Google Maps"
            aria-invalid={invalid}
            className={`${inputClass} pl-10 text-sm ${invalid ? 'border-red-300 focus:border-red-400' : ''}`}
          />
        </div>
        <a
          href={effective ?? undefined}
          target="_blank"
          rel="noopener noreferrer"
          aria-disabled={!effective}
          onClick={(e) => { if (!effective) e.preventDefault(); }}
          className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl border px-3 text-sm font-medium transition-colors ${
            effective ? 'border-slate-200 bg-white text-ink hover:border-ink' : 'cursor-not-allowed border-slate-100 text-slate-300'
          }`}
        >
          <ExternalLink className="h-4 w-4" /> Tester
        </a>
      </div>
      <p className={`mt-1.5 pl-1 text-xs ${invalid ? 'text-red-600' : 'text-slate-500'}`}>
        {invalid
          ? 'Lien invalide : il doit commencer par https://'
          : value
            ? 'Vos invités ouvriront ce lien.'
            : location.trim()
              ? 'Laissé vide : un lien sera créé automatiquement à partir du lieu.'
              : 'Renseignez le lieu, ou collez un lien Google Maps.'}
      </p>
    </div>
  );
}

function MigrationHint() {
  return (
    <p className="flex items-start gap-2 rounded-xl bg-amber-50 p-3 text-xs text-amber-800 ring-1 ring-amber-200">
      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
      Pour enregistrer ces réglages, lancez la migration « 20260930_03_studio_ceremonies_message.sql » dans Supabase. En attendant, l&apos;aperçu fonctionne.
    </p>
  );
}

// Rendu façon WhatsApp : *gras*, _italique_, lignes « > » en citation
function formatWhatsAppLine(line: string, key: number) {
  const quote = line.startsWith('> ');
  const content = quote ? line.slice(2) : line;
  const parts = content.split(/(\*[^*\n]+\*|_[^_\n]+_)/g).map((part, i) => {
    if (/^\*[^*]+\*$/.test(part)) return <strong key={i}>{part.slice(1, -1)}</strong>;
    if (/^_[^_]+_$/.test(part)) return <em key={i}>{part.slice(1, -1)}</em>;
    return <React.Fragment key={i}>{part}</React.Fragment>;
  });
  return (
    <span key={key} className={`block min-h-[1.2em] break-words ${quote ? 'border-l-4 border-[#25d366]/40 pl-2 text-[#54656f]' : ''}`}>
      {parts}
    </span>
  );
}

function WhatsAppPreview({ couple, message }: { couple: string; message: string }) {
  return (
    <div className="absolute inset-0 z-10 flex flex-col bg-[#efeae2]">
      <div className="flex items-center gap-3 bg-[#008069] px-4 pb-3 pt-9 text-white">
        <span className="grid h-9 w-9 place-items-center rounded-full bg-white/20 text-sm font-semibold">
          <Heart className="h-4 w-4 fill-white" />
        </span>
        <div className="min-w-0">
          <p className="truncate text-[15px] font-semibold">{couple || 'Les mariés'}</p>
          <p className="text-xs text-white/75">en ligne</p>
        </div>
      </div>
      <div className="flex-1 overflow-y-auto p-3">
        <div className="ml-auto max-w-[88%] rounded-lg rounded-tr-none bg-[#d9fdd3] px-2.5 pb-1.5 pt-2 text-[13.5px] leading-snug text-[#111b21] shadow-sm">
          {message.split('\n').map(formatWhatsAppLine)}
          <p className="mt-1 text-right text-[10px] text-[#667781]">12:00 ✓✓</p>
        </div>
      </div>
    </div>
  );
}
