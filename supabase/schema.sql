-- Schéma Postgres de PoGo Dex pour Supabase.
-- À coller dans l'éditeur SQL du projet (SQL Editor > New query), puis Run.
-- Le script peut être relancé sans risque : il ne supprime aucune donnée.

-- ---------- Tables ----------
create table if not exists public.collections (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name        text not null check (char_length(name) between 1 and 80),
  type        text not null check (type in ('normal','shadow','lucky','mega','dynamax','gigamax','costume')),
  shiny       boolean not null default false,
  hundo       boolean not null default false,  -- option retirée de l'interface, gardée pour l'historique
  regional    boolean not null default false,  -- inclut les formes régionales
  purified    boolean not null default false,  -- Obscur uniquement : version purifiée
  exclusives  boolean not null default false,  -- seulement les exclusivités régionales
  variants    boolean not null default false,  -- une case par forme (styles, couleurs, motifs)
  regional_only boolean not null default false,  -- seulement les formes régionales
  variants_only boolean not null default false,  -- seulement les autres formes
  position    integer,                         -- ordre d'affichage choisi par l'utilisateur
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table if not exists public.caught (
  collection_id uuid not null references public.collections (id) on delete cascade,
  entry_key     text not null,          -- "6", "6-mega", "3-gmax", "37-alola"...
  caught_at     timestamptz not null default now(),
  primary key (collection_id, entry_key)
);

create index if not exists collections_user_idx on public.collections (user_id);

-- ---------- Accès par l'API ----------
-- Depuis 2026, les nouvelles tables ne sont plus ouvertes à l'API automatiquement.
-- On les ouvre aux seuls utilisateurs connectés ; les visiteurs anonymes n'ont rien.
revoke all on public.collections, public.caught from anon;
grant select, insert, update, delete on public.collections, public.caught to authenticated;
-- Certains projets donnent d'office d'autres droits ; TRUNCATE ignorerait la sécurité ligne par ligne.
revoke truncate, references, trigger on public.collections, public.caught from authenticated;

-- ---------- Sécurité : chacun ne voit et ne modifie que ses propres données ----------
alter table public.collections enable row level security;
alter table public.caught      enable row level security;

drop policy if exists "own collections" on public.collections;
create policy "own collections" on public.collections
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "own caught" on public.caught;
create policy "own caught" on public.caught
  for all to authenticated
  using (exists (
    select 1 from public.collections c
    where c.id = caught.collection_id and c.user_id = (select auth.uid())
  ))
  with check (exists (
    select 1 from public.collections c
    where c.id = caught.collection_id and c.user_id = (select auth.uid())
  ));

-- ---------- updated_at tenu à jour automatiquement ----------
create or replace function public.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin new.updated_at = now(); return new; end $$;

drop trigger if exists collections_touch on public.collections;
create trigger collections_touch before update on public.collections
  for each row execute function public.touch_updated_at();

-- ---------- Import d'une sauvegarde, en un seul bloc ----------
-- Remplace toutes les collections de l'utilisateur connecté par celles du fichier.
-- Une seule transaction : si une ligne pose problème, rien n'est effacé.
-- security invoker : la fonction s'exécute avec les droits de l'appelant,
-- donc la sécurité ligne par ligne ci-dessus s'applique aussi ici.
create or replace function public.replace_all(payload jsonb) returns void
language plpgsql security invoker set search_path = '' as $$
begin
  if (select auth.uid()) is null then
    raise exception 'Connexion requise';
  end if;

  delete from public.collections where user_id = (select auth.uid());

  insert into public.collections
    (id, name, type, shiny, hundo, regional, purified, exclusives, variants,
     regional_only, variants_only, position, created_at, updated_at)
  select id, name, type, coalesce(shiny, false), coalesce(hundo, false),
         coalesce(regional, false), coalesce(purified, false), coalesce(exclusives, false),
         coalesce(variants, false), coalesce(regional_only, false), coalesce(variants_only, false),
         position,
         coalesce(created_at, now()), coalesce(updated_at, now())
  from jsonb_to_recordset(payload -> 'collections') as c(
    id uuid, name text, type text, shiny boolean, hundo boolean, regional boolean,
    purified boolean, exclusives boolean, variants boolean, regional_only boolean,
    variants_only boolean, position integer, created_at timestamptz, updated_at timestamptz);

  insert into public.caught (collection_id, entry_key)
  select collection_id, entry_key
  from jsonb_to_recordset(payload -> 'caught') as k(collection_id uuid, entry_key text);
end $$;

revoke execute on function public.replace_all(jsonb) from public, anon;
grant execute on function public.replace_all(jsonb) to authenticated;

-- ---------- Suppression de son propre compte (bouton « Supprimer mon compte ») ----------
-- SECURITY DEFINER : seul le propriétaire de la base peut effacer dans auth.users. La fonction
-- ne vise que auth.uid(), le compte connecté. Collections et coches suivent (on delete cascade).
create or replace function public.delete_my_account()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then
    raise exception 'Connexion requise' using errcode = '42501';
  end if;
  delete from auth.users where id = me;
end;
$$;

revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;
