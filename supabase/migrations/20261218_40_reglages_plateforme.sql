-- =====================================================================
-- MIGRATION 40 — Réglages de la plateforme (interrupteurs de l'administration)
--   Table app_settings : un réglage par clé, modifié depuis l'administration.
--   Premier réglage : « online_payment » (paiement en ligne SasPay), livré DÉSACTIVÉ.
--   Lecture et écriture réservées au serveur (clé service) : aucun accès public.
--   Sans cette migration, le paiement en ligne reste désactivé et l'interrupteur
--   de l'administration indique qu'il faut la lancer.
--   Sans risque (ajout uniquement). Relançable. À lancer après la 39.
-- =====================================================================

create table if not exists public.app_settings (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now(),
  updated_by text
);

alter table public.app_settings enable row level security;
-- Aucune règle d'accès : seuls le serveur (clé service) et l'éditeur SQL peuvent lire ou modifier.
revoke all on public.app_settings from anon, authenticated;

insert into public.app_settings (key, value, updated_by)
values ('online_payment', '{"enabled": false}'::jsonb, 'migration 40')
on conflict (key) do nothing;
