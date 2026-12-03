import { renderOgCard, OG_SIZE } from '../../../lib/og-card';
import { coupleName, fetchOgMarriage } from '../../../lib/og';
import { formatDateFr } from '../../../lib/event-datetime';
import { localizedInvitationText } from '../../../lib/i18n/couple-content';

export const size = OG_SIZE;
export const contentType = 'image/png';
export const alt = 'Faire-part de mariage';
// L'image suit les modifications du studio (couleurs, date) avec un léger cache
export const revalidate = 300;

export default async function Image({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const m = await fetchOgMarriage(id);
  const p1 = m?.partner_1_name?.trim();
  const p2 = m?.partner_2_name?.trim();
  const en = m?.invitation_lang === 'en';
  return renderOgCard({
    eyebrow: localizedInvitationText(m?.invitation_text?.trim(), m?.content_en, en ? 'en' : 'fr') || (en ? 'You are invited' : 'Vous êtes invités'),
    names: p1 && p2 ? [p1, p2] : null,
    title: coupleName(m) || undefined,
    subtitle: m?.wedding_date ? formatDateFr(m.wedding_date, { lang: en ? 'en' : 'fr' }) : en ? 'See our invitation' : 'Découvrez notre faire-part',
    primary: m?.primary_color,
    accent: m?.accent_color,
  });
}
