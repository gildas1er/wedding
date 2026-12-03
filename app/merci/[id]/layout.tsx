import type { Metadata } from 'next';
import { coupleName, fetchOgMarriage } from '../../../lib/og';

// Aperçu du lien envoyé sur WhatsApp : « Aya & Konan vous remercient »
export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const m = await fetchOgMarriage(id);
  const couple = coupleName(m);
  const en = m?.invitation_lang === 'en'; // langue de l'invitation (migration 39)
  const title = couple ? (en ? `${couple} thank you` : `${couple} vous remercient`) : en ? 'Thank you for being there' : 'Merci d’avoir été là';
  const description = en ? 'Open your thank-you card.' : 'Ouvrez votre carte de remerciements.';
  return {
    title: { absolute: title },
    description,
    // Carte personnelle : jamais dans les moteurs de recherche
    robots: { index: false, follow: false },
    openGraph: { type: 'website', title, description, siteName: 'WeddingStudio', locale: en ? 'en_US' : 'fr_FR' },
    twitter: { card: 'summary', title, description },
  };
}

export default function MerciLayout({ children }: { children: React.ReactNode }) {
  return children;
}
