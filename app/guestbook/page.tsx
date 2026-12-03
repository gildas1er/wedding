"use client";

import React, { useState, useEffect, Suspense, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { guestSupabase as supabase } from '../../lib/supabase-guest';
import { usePublicMarriage } from '../../lib/use-public-marriage';
import { useSearchParams } from 'next/navigation';
import imageCompression from 'browser-image-compression';
import { Heart, Send, Sparkles, MessageSquare, Clock, User, Camera, X, Image as ImageIcon, Check, Feather } from 'lucide-react';
import posthog from 'posthog-js';
import { I18nProvider, LangSwitch, useI18n } from '../../lib/i18n/react';

// Fonction absente : la base n'a pas encore la migration 21
const isMissingFunction = (e: { code?: string; message?: string }) => e.code === 'PGRST202' || e.code === '42883' || /function .* does not exist|Could not find the function/i.test(e.message ?? '');

function GuestbookContent({ closed = false }: { closed?: boolean }) {
  const searchParams = useSearchParams();
  const marriageId = searchParams.get('id');
  const { t, locale } = useI18n();

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [messages, setMessages] = useState<any[]>([]);
  const [name, setName] = useState('');
  const [text, setText] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [success, setSuccess] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);

  // Charger les messages existants
  useEffect(() => {
    if (!marriageId) return;

    // Messages de CE mariage seulement (fonction sécurisée, migration 21).
    // Base pas encore à jour : lecture directe de la table, comme avant.
    const fetchMessages = async () => {
      let { data, error } = await supabase.rpc('get_guestbook', { p_marriage_id: marriageId });
      if (error && isMissingFunction(error)) {
        ({ data, error } = await supabase.from('guestbook').select('*').eq('marriage_id', marriageId).order('created_at', { ascending: false }));
      }
      if (!error && data) setMessages(data);
      setLoading(false);
    };

    fetchMessages();
    // Nouveaux messages des autres invités : actualisation régulière
    // (le temps réel exposait les messages de tous les mariages)
    const timer = setInterval(fetchMessages, 15000);
    return () => clearInterval(timer);
  }, [marriageId]);

  // Gérer la sélection de l'image
  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const file = e.target.files[0];
      setSelectedFile(file);
      setPreviewUrl(URL.createObjectURL(file));
    }
  };

  const triggerFileInput = () => {
    fileInputRef.current?.click();
  };

  const removeSelectedFile = () => {
    setSelectedFile(null);
    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
      setPreviewUrl(null);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!marriageId || !name.trim() || !text.trim() || submitting) return;

    setSubmitting(true);
    setSendError(null);
    let uploadedImageUrl = null;

    try {
      // 1. Si une image est sélectionnée, on l'upload d'abord dans Supabase Storage
      if (selectedFile) {
        // Photo allégée avant l'envoi (comme l'album) : rapide en 3G, et sous la limite de 5 Mo du stockage
        const photo = await imageCompression(selectedFile, { maxSizeMB: 1.5, maxWidthOrHeight: 1920, useWebWorker: true, fileType: 'image/jpeg' });
        const fileName = `${marriageId}/${Date.now()}-${Math.random().toString(36).substring(2, 15)}.jpg`;

        const { error: uploadError } = await supabase.storage
          .from('guestbook-photos')
          .upload(fileName, photo, { contentType: 'image/jpeg', upsert: false });

        if (uploadError) throw uploadError;

        // Récupérer l'URL publique de l'image
        const { data: { publicUrl } } = supabase.storage
          .from('guestbook-photos')
          .getPublicUrl(fileName);

        uploadedImageUrl = publicUrl;
      }

      // 2. Message enregistré par une fonction sécurisée (migration 21), sinon par la table directement
      let { data, error } = await supabase.rpc('add_guestbook_message', {
        p_marriage_id: marriageId, p_author: name.trim(), p_message: text.trim(), p_image_url: uploadedImageUrl,
      });
      if (error && isMissingFunction(error)) {
        ({ data, error } = await supabase
          .from('guestbook')
          .insert([{ marriage_id: marriageId, author_name: name.trim(), message: text.trim(), image_url: uploadedImageUrl }])
          .select());
      }

      if (!error && data && data[0]) {
        posthog.capture('guestbook_message_submitted', { has_photo: Boolean(selectedFile) });
        setMessages((prev) => [data[0], ...prev]);
        setText('');
        removeSelectedFile();
        setSuccess(true);
        setTimeout(() => setSuccess(false), 4000);
      } else {
        throw error;
      }
    } catch (error) {
      console.error(error);
      const msg = String((error as { message?: string })?.message ?? '');
      // Limite de messages (migration 29) : explication claire plutôt qu'une erreur générale
      // Message affiché sous le bouton (remplace l'alerte du navigateur)
      if (/GUESTBOOK_RATE/.test(msg)) setSendError(t('Beaucoup de messages ont été envoyés en peu de temps. Réessayez dans un moment.'));
      else setSendError(selectedFile ? t('Votre message et sa photo n’ont pas pu être envoyés. Vérifiez votre connexion et réessayez.') : t('Votre message n’a pas pu être envoyé. Vérifiez votre connexion et réessayez.'));
    } finally {
      setSubmitting(false);
    }
  };

  if (!marriageId) {
    return (
      <div className="h-screen flex items-center justify-center bg-ivory p-6 text-center">
        <div className="max-w-md p-8 bg-white rounded-3xl shadow-sm border border-slate-100">
          <Heart className="text-rose-400 mx-auto mb-4 animate-pulse" size={40} />
          <h1 className="text-xl font-normal text-slate-800">{t('Livre d’or introuvable')}</h1>
          <p className="text-sm text-slate-500 mt-2">{t('Le lien d’accès semble incomplet ou incorrect.')}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-xl mx-auto px-6 mt-8 space-y-8">
      {/* FORMULAIRE D'AJOUT (fermé en mode souvenir) */}
      {closed ? (
        <div className="rounded-3xl border border-slate-100 bg-white p-8 text-center shadow-sm">
          <p className="font-display text-xl text-ink">{t('Le livre d’or est maintenant fermé')}</p>
          <p className="mt-2 text-sm text-slate-500">{t('Le mariage a eu lieu. Merci pour tous vos mots doux, les mariés les gardent précieusement.')}</p>
        </div>
      ) : (
      <div className="bg-white p-8 rounded-3xl border border-slate-100 shadow-sm relative overflow-hidden">
        <h2 className="font-sans text-sm font-black uppercase tracking-wider text-slate-400 mb-6 flex items-center gap-2">
          <MessageSquare size={16} className="text-rose-500" /> {t('Rédiger vos vœux')}
        </h2>

        <form onSubmit={handleSubmit} className="space-y-5">
          <div className="space-y-2">
            <label className="text-[11px] font-black uppercase tracking-widest text-slate-400 ml-1"> {t('Votre nom / famille')}</label>
            <input 
              required 
              type="text" 
              placeholder={t('Ex : Famille Dupont ou Sarah & Marc')} 
              className="w-full px-5 py-4 bg-slate-50 border-2 border-slate-100 rounded-2xl focus:bg-white focus:border-rose-400 outline-none transition-all font-bold text-sm"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>

          <div className="space-y-2">
            <label className="text-[11px] font-black uppercase tracking-widest text-slate-400 ml-1"> {t('Votre message')}</label>
            <textarea 
              required 
              rows={4}
              placeholder={t('Écrivez votre message ici...')} 
              className="w-full px-5 py-4 bg-slate-50 border-2 border-slate-100 rounded-2xl focus:bg-white focus:border-rose-400 outline-none transition-all font-bold text-sm resize-none"
              value={text}
              onChange={(e) => setText(e.target.value)}
            />
          </div>

          {/* AJOUT DE PHOTO */}
          <div className="space-y-2">
            <label className="text-[11px] font-black uppercase tracking-widest text-slate-400 ml-1"> {t('Ajouter un souvenir photo (facultatif)')}</label>
            <input 
              type="file" 
              ref={fileInputRef} 
              accept="image/*" 
              capture="environment" // Force l'ouverture de l'appareil photo arrière sur mobile
              className="hidden" 
              onChange={handleFileChange}
            />
            
            {!previewUrl ? (
              <button 
                type="button" 
                onClick={triggerFileInput}
                className="w-full py-4 border-2 border-dashed border-slate-200 hover:border-rose-400 rounded-2xl flex flex-col items-center justify-center gap-2 text-slate-400 hover:text-rose-500 bg-slate-50/50 transition-all cursor-pointer"
              >
                <Camera size={24} />
                <span className="text-xs font-bold">{t('Prendre une photo ou importer')}</span>
              </button>
            ) : (
              <div className="relative rounded-2xl overflow-hidden border border-slate-200 bg-slate-50">
                <img src={previewUrl} alt={t('Aperçu')} className="w-full h-48 object-cover" />
                <button 
                  type="button" 
                  onClick={removeSelectedFile}
                  className="absolute top-3 right-3 p-2 bg-slate-900/80 hover:bg-rose-500 text-white rounded-full transition-all shadow-md"
                >
                  <X size={16} />
                </button>
              </div>
            )}
          </div>

          <button 
            disabled={submitting}
            type="submit" 
            className="w-full py-4 bg-slate-900 hover:bg-rose-500 text-white rounded-2xl font-black shadow-lg transition-all flex items-center justify-center gap-2 text-sm disabled:opacity-50"
          >
            {submitting ? (selectedFile ? t('Envoi du message et de la photo...') : t('Envoi du message...')) : t('Envoyer mon message')} <Send size={16} />
          </button>
          {sendError && (
            <p role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-center text-sm text-rose-700">{sendError}</p>
          )}
        </form>

        {/* Toast de succès */}
        <AnimatePresence>
          {success && (
            <motion.div 
              initial={{ opacity: 0, y: 15 }} 
              animate={{ opacity: 1, y: 0 }} 
              exit={{ opacity: 0, y: 15 }}
              className="absolute inset-0 bg-white/95 flex flex-col items-center justify-center text-center p-6"
            >
              <div className="w-12 h-12 bg-emerald-100 rounded-full flex items-center justify-center text-emerald-600 mb-3"><Check size={22} /></div>
              <h4 className="text-md font-black text-slate-800">{t('Merci infiniment !')}</h4>
              <p className="text-xs text-slate-500 mt-1">{t('Votre mot a bien été ajouté au livre d’or.')}</p>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
      )}

      {/* LISTE DES MESSAGES REÇUS */}
      <div className="space-y-4">
        <h2 className="font-sans text-sm font-black uppercase tracking-wider text-slate-400 flex items-center gap-2 px-1">
          {t('Les mots partagés ({n})', { n: messages.length })}
        </h2>

        {loading ? (
          <div className="text-center py-12">
            <div className="w-6 h-6 border-2 border-rose-100 border-t-rose-500 rounded-full animate-spin mx-auto" />
            <p className="text-xs text-slate-400 mt-2 font-bold">{t('Lecture des messages...')}</p>
          </div>
        ) : messages.length === 0 ? (
          <div className="bg-white py-12 px-6 text-center rounded-3xl border border-slate-100 shadow-sm">
            <Feather className="mx-auto text-amber-500" size={28} strokeWidth={1.4} />
            <p className="text-xs font-black text-slate-400 uppercase tracking-widest mt-3">{t('Aucun message pour l’instant')}</p>
            <p className="text-[10px] text-slate-400 font-bold mt-1">{t('Soyez le tout premier à laisser un souvenir !')}</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4">
            {messages.map((msg) => (
              <motion.div 
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                key={msg.id} 
                className="bg-white rounded-3xl border border-slate-100 shadow-sm overflow-hidden flex flex-col justify-between relative"
              >
                {/* Image jointe */}
                {msg.image_url && (
                  <div className="w-full h-64 overflow-hidden relative border-b border-slate-50">
                    <img 
                      src={msg.image_url} 
                      alt={t('Photo de {name}', { name: msg.author_name })} 
                      className="w-full h-full object-cover hover:scale-105 transition-all duration-500"
                      loading="lazy"
                    />
                  </div>
                )}

                {/* Corps du message */}
                <div className="p-6">
                  <div className="text-sm font-bold text-slate-700 leading-relaxed whitespace-pre-wrap italic">
                    "{msg.message}"
                  </div>
                  
                  <div className="flex items-center justify-between border-t border-slate-50 mt-4 pt-3 text-[10px] text-slate-400 font-bold">
                    <span className="flex items-center gap-1 text-slate-600">
                      <User size={12} className="text-rose-400" /> {msg.author_name}
                    </span>
                    <span className="flex items-center gap-1 font-medium">
                      <Clock size={12} /> {new Date(msg.created_at).toLocaleDateString(locale, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}
                    </span>
                  </div>
                </div>
              </motion.div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export default function PublicGuestbook() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-ivory" />}>
      <I18nProvider>
        <ThemedGuestbook />
      </I18nProvider>
    </Suspense>
  );
}

// Palette et prénoms du couple, lus depuis ?id=
function ThemedGuestbook() {
  const marriageId = useSearchParams().get('id');
  const { marriage, coupleNames, themeStyle, revealClass } = usePublicMarriage(marriageId);
  const { t } = useI18n();
  return (
    <div className={`min-h-screen bg-ivory text-ink pb-16 ${revealClass}`} style={themeStyle}>
      <LangSwitch className="fixed left-4 top-4 z-50" />
      {/* HEADER */}
      <div className="bg-white border-b border-rose-100/40 text-center py-12 px-6 shadow-sm">
        <span className="text-[10px] font-black uppercase tracking-[0.25em] text-rose-500 flex items-center justify-center gap-1.5 mb-2">
          <Sparkles size={12} className="fill-rose-100" /> {t('Livre d’or virtuel')} <Sparkles size={12} className="fill-rose-100" />
        </span>
        <h1 className="text-3xl font-normal tracking-tight text-slate-900">{t('Laissez-nous un')} <span className="text-rose-500 italic">{t('mot doux')}</span></h1>
        <p className="text-xs text-slate-400 font-bold mt-1.5 max-w-xs mx-auto">{t('Prenez une jolie photo et laissez-nous vos meilleurs vœux !')}</p>
        {coupleNames && <p className="mt-3 font-display text-lg text-rose-500">{coupleNames}</p>}
      </div>

      <Suspense fallback={
        <div className="text-center py-24">
          <div className="w-8 h-8 border-4 border-rose-100 border-t-rose-500 rounded-full animate-spin mx-auto" />
          <p className="mt-4 font-bold text-rose-500 text-sm">{t('Chargement du livre d’or...')}</p>
        </div>
      }>
        <GuestbookContent closed={marriage?.space_phase === 'souvenir'} />
      </Suspense>
    </div>
  );
}