-- =====================================================================
-- MIGRATION 39 — Langue de l'invitation (français / anglais)
--   1. invitation_lang : langue dans laquelle l'invitation s'ouvre (« fr » par défaut).
--      L'invité peut toujours basculer avec le bouton FR / EN ; son choix est mémorisé.
--   2. content_en : version anglaise des textes écrits par le couple
--      { "invitation_text": "...", "infos": { "<id de la rubrique>": { "title": "...", "text": "..." } } }
--      Un texte sans version anglaise s'affiche dans sa version française.
--   Ces deux informations rejoignent la page d'invitation publique (get_rsvp_invitation).
--   Sans risque (ajouts uniquement). Relançable. À lancer après la 38.
-- =====================================================================

alter table public.marriages add column if not exists invitation_lang text not null default 'fr';
alter table public.marriages drop constraint if exists marriages_invitation_lang_check;
alter table public.marriages add constraint marriages_invitation_lang_check check (invitation_lang in ('fr', 'en'));

alter table public.marriages add column if not exists content_en jsonb not null default '{}'::jsonb;
alter table public.marriages drop constraint if exists marriages_content_en_check;
alter table public.marriages add constraint marriages_content_en_check
  check (jsonb_typeof(content_en) = 'object' and pg_column_size(content_en) < 32000);

create or replace function public.get_rsvp_invitation(p_marriage_id uuid, p_guest_id uuid default null)
returns jsonb
language sql stable security definer set search_path = public
as $$
  select jsonb_build_object(
    'marriage', (
      select to_jsonb(m) from (
        select id, partner_1_name, partner_2_name, wedding_date, public.marriage_space_phase(id) as space_phase,
               primary_color, accent_color, invitation_template, names_font, invitation_text, bg_image_url, bg_image_position, music_url,
               show_dot, show_civil, show_religious, show_reception, practical_info,
               dot_date, dot_hour, dot_location, dot_maps_url,
               mairie_date, mairie_hour, mairie_location, mairie_maps_url,
               religious_date, religious_hour, religious_location, religious_maps_url,
               reception_date, reception_hour, reception_location, reception_maps_url,
               referral_code,
               family_1, family_2, dress_code, dress_colors, ceremony_pagne,
               invitation_lang, content_en
        from public.marriages
        where id = p_marriage_id
      ) m
    ),
    'guest', (
      select to_jsonb(g) from (
        select id, name, status, guests_count, notes,
               attending_dot, attending_civil, attending_church, attending_reception
        from public.invite
        where id = p_guest_id and marriage_id = p_marriage_id
      ) g
    )
  );
$$;
