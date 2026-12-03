"use client";
import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Search, Utensils, Users, Sparkles, Heart, Loader2, HelpCircle } from 'lucide-react';
import { supabase } from '../../../lib/supabase';
import { usePublicMarriage } from '../../../../lib/use-public-marriage';
import { I18nProvider, LangSwitch, useI18n } from '../../../../lib/i18n/react';

// Résultat de find_guest_table : jamais l'identifiant de l'invité (clé de son lien d'invitation)
interface InviteRow {
  name: string;
  guests_count: number;
  table_name: string;
}

const MIN_QUERY = 3;

export default function PlanDeTablePublicPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <I18nProvider>
      <LangSwitch className="fixed left-4 top-4 z-50" />
      <PlanDeTableContent params={params} />
    </I18nProvider>
  );
}

function PlanDeTableContent({ params }: { params: Promise<{ id: string }> }) {
  const { t } = useI18n();
  // 1. On résout proprement les paramètres avec React.use()
  const resolvedParams = React.use(params);
  const marriageId = resolvedParams.id;

  // Prénoms et palette du couple
  const { coupleNames, themeStyle, revealClass } = usePublicMarriage(marriageId);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<InviteRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);
  // Limite d'essais atteinte (migration 23)
  const [tooMany, setTooMany] = useState(false);

  useEffect(() => {
    // Sécurité : Si l'identifiant du mariage n'est pas encore chargé, on attend.
    if (!marriageId || searchQuery.trim().length < MIN_QUERY) {
      setSearchResults([]);
      setHasSearched(false);
      return;
    }

    const delayDebounceFn = setTimeout(() => {
      searchGuests(searchQuery.trim());
    }, 300);

    return () => clearTimeout(delayDebounceFn);
    // On ajoute marriageId dans les dépendances pour re-déclencher la recherche si nécessaire
  }, [searchQuery, marriageId]);

  const searchGuests = async (query: string) => {
    if (!marriageId) return;
    
    setLoading(true);
    setHasSearched(true);
    setTooMany(false);
    try {
      // Recherche via une fonction sécurisée : les invités n'ont pas accès à la liste complète
      const { data, error } = await supabase.rpc('find_guest_table', {
        p_marriage_id: marriageId,
        p_query: query,
      });

      if (error) throw error;

      setSearchResults(
        ((data as InviteRow[] | null) || []).map((row) => ({
          name: row.name,
          guests_count: row.guests_count || 1,
          table_name: row.table_name || '',
        }))
      );
    } catch (err) {
      if (/TOO_MANY_REQUESTS/.test((err as { message?: string })?.message ?? '')) { setTooMany(true); setSearchResults([]); return; }
      console.error("Erreur recherche plan de table:", err);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className={`min-h-screen bg-rose-50 flex justify-center items-center p-4 ${revealClass}`} style={themeStyle}>
      <div className="w-full max-w-[450px] bg-white rounded-[1.75rem] p-6 shadow-xl border border-slate-100/50 flex flex-col relative overflow-hidden min-h-[550px]">
        
        <div className="absolute top-0 inset-x-0 h-2 bg-gradient-to-r from-rose-300 via-amber-200 to-rose-300" />

        {/* EN-TÊTE */}
        <div className="text-center mt-4 mb-6">
          <div className="inline-flex items-center gap-1 bg-amber-50 text-amber-600 px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-wider mb-2">
            <Utensils className="w-3 h-3" /> {t('Placement salle')}
          </div>
          <h1 className="text-2xl font-normal text-slate-900 tracking-tight">{t('Où est ma table ?')}</h1>
          <p className="text-xs text-slate-400 mt-1 px-4">
            {t('Saisissez votre prénom ou votre nom pour découvrir votre placement.')}
          </p>
        </div>

        {/* RECHERCHE */}
        <div className="relative mb-6">
          <input
            type="text"
            placeholder={t('Rechercher votre nom...')}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-12 pr-4 py-4 bg-slate-50 focus:bg-white rounded-2xl text-sm font-bold border border-slate-100 focus:border-rose-200 outline-none transition-all text-slate-800 shadow-inner"
          />
          <div className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400">
            {loading ? <Loader2 className="w-5 h-5 animate-spin text-rose-400" /> : <Search className="w-5 h-5" />}
          </div>
        </div>

        {/* ZONE DES RÉSULTATS */}
        <div className="flex-1 flex flex-col justify-center">
          <AnimatePresence mode="wait">
            {searchQuery.trim().length < MIN_QUERY ? (
              <motion.div key="empty" className="text-center text-slate-300 py-8 space-y-2 my-auto">
                <HelpCircle className="w-12 h-12 mx-auto stroke-[1.5]" />
                <p className="text-xs font-bold uppercase tracking-wider">{t('En attente')}</p>
                <p className="text-[11px] text-slate-400 max-w-[200px] mx-auto">{t('Tapez au moins 3 lettres de votre nom.')}</p>
              </motion.div>
            ) : tooMany ? (
              <motion.div key="too-many" className="text-center bg-amber-50/60 border border-amber-100 p-6 rounded-3xl my-auto">
                <p className="text-sm font-black text-amber-700">{t('Trop de recherches')}</p>
                <p className="text-xs text-slate-500 mt-1">{t('Patientez quelques minutes, ou demandez votre table à l’entrée.')}</p>
              </motion.div>
            ) : hasSearched && searchResults.length === 0 && !loading ? (
              <motion.div key="no-result" className="text-center bg-rose-50/50 border border-rose-100 p-6 rounded-3xl my-auto">
                <p className="text-sm font-black text-rose-500">{t('Nom introuvable')}</p>
                <p className="text-xs text-slate-500 mt-1">{t('Vérifiez l’orthographe ou demandez conseil à l’entrée.')}</p>
              </motion.div>
            ) : (
              <motion.div key="list" className="space-y-4 my-auto w-full">
                {searchResults.map((invite, i) => (
                  <motion.div
                    key={`${invite.name}-${i}`}
                    className="bg-gradient-to-br from-slate-900 to-slate-950 text-white rounded-[1.5rem] p-5 shadow-xl relative overflow-hidden border border-slate-800"
                  >
                    <div className="flex justify-between items-start">
                      <div className="space-y-1">
                        <span className="text-[10px] font-black uppercase tracking-widest text-amber-400 flex items-center gap-1">
                          <Sparkles className="w-3 h-3 fill-amber-400" /> {t('Présence validée')}
                        </span>
                        <h3 className="text-base font-black text-white">{invite.name}</h3>
                      </div>
                    </div>

                    <div className="mt-5 pt-4 border-t border-white/10 flex items-center justify-between">
                      <div>
                        <p className="text-[9px] uppercase tracking-wider text-white/40 font-bold">{t('Votre table')}</p>
                        <p className="text-lg font-black text-amber-300 tracking-tight mt-0.5">{invite.table_name || t('Table non assignée')}</p>
                      </div>

                      <div className="text-right">
                        <p className="text-[9px] uppercase tracking-wider text-white/40 font-bold flex items-center justify-end gap-1">
                          <Users size={10} /> {t('Couverts')}
                        </p>
                        <p className="text-xs font-black text-white/90 mt-0.5">
                          {invite.guests_count} {invite.guests_count > 1 ? t('personnes') : t('personne')}
                        </p>
                      </div>
                    </div>
                  </motion.div>
                ))}
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* PIED DE PAGE */}
        <div className="text-center pt-6 mt-6 border-t border-slate-50">
          <Heart className="w-4 h-4 text-rose-200 mx-auto mb-1 fill-rose-200" />
          <p className="text-[9px] font-bold text-slate-300 uppercase tracking-widest">
            {coupleNames || t('Les mariés')}
          </p>
        </div>

      </div>
    </div>
  );
}