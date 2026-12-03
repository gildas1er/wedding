import type { Metadata } from 'next';
import { coupleName, fetchOgMarriage } from '../../../lib/og';
import { formatDateFr } from '../../../lib/event-datetime';

// Titre et description de l'aperçu du lien (WhatsApp, Facebook, SMS…)
export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const m = await fetchOgMarriage(id);
  const couple = coupleName(m);
  // Langue de l'invitation choisie par le couple (migration 39)
  const en = m?.invitation_lang === 'en';
  const title = couple ? (en ? `${couple} invite you` : `${couple} vous invitent`) : en ? 'You are invited' : 'Vous êtes invités';
  const date = m?.wedding_date ? formatDateFr(m.wedding_date, { lang: en ? 'en' : 'fr' }) : null;
  const description = [date, en ? 'See the programme and confirm your attendance.' : 'Découvrez le programme et confirmez votre présence.'].filter(Boolean).join(' · ');
  return {
    title: { absolute: title },
    description,
    // Invitation privée : jamais dans les moteurs de recherche
    robots: { index: false, follow: false },
    openGraph: { type: 'website', title, description, siteName: 'WeddingStudio', locale: en ? 'en_US' : 'fr_FR' },
    twitter: { card: 'summary_large_image', title, description },
  };
}

export default function RsvpLayout({ children }: { children: React.ReactNode }) {
  return children;
}
