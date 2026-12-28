-- Le compte facultatif de MMG (28/12/2026) : une sauvegarde par personne, rien d'autre.
--
-- À coller dans l'éditeur SQL de Supabase. Se rejoue sans danger : rien n'est effacé.
-- La table `events` (mesure d'usage) n'est pas touchée et n'est reliée à aucun compte.

create table if not exists public.backups (
  user_id uuid primary key references auth.users (id) on delete cascade,
  -- Le même contenu que le fichier de sauvegarde de l'app, au même format.
  data jsonb not null,
  -- +1 à chaque enregistrement. Un téléphone qui n'a pas la dernière n'écrase rien.
  revision bigint not null default 1,
  updated_at timestamptz not null default now(),
  -- Des années d'épargne tiennent dans quelques centaines de Ko.
  constraint backups_size check (octet_length(data::text) <= 2000000),
  constraint backups_format check (coalesce(data ->> 'format', '') = 'mmg-backup')
);

alter table public.backups enable row level security;
revoke all on table public.backups from public, anon, authenticated;
grant select, insert, update on table public.backups to authenticated;

drop policy if exists "Lire sa sauvegarde" on public.backups;
create policy "Lire sa sauvegarde" on public.backups
  for select to authenticated using ((select auth.uid()) = user_id);

drop policy if exists "Créer sa sauvegarde" on public.backups;
create policy "Créer sa sauvegarde" on public.backups
  for insert to authenticated with check ((select auth.uid()) = user_id);

drop policy if exists "Remplacer sa sauvegarde" on public.backups;
create policy "Remplacer sa sauvegarde" on public.backups
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- Enregistre si, et seulement si, le téléphone part de la dernière version.
--   p_base = null : il n'en connaît aucune.
--   saved = false : une autre version existe (`revision`), ou plus aucune (null).
create or replace function public.save_backup(p_data jsonb, p_base bigint default null)
returns table (saved boolean, revision bigint, updated_at timestamptz)
language plpgsql
security invoker
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  line public.backups%rowtype;
begin
  if me is null then
    raise exception 'connexion requise' using errcode = '42501';
  end if;

  if p_base is null then
    insert into public.backups as b (user_id, data) values (me, p_data)
    on conflict (user_id) do nothing
    returning b.* into line;
  else
    update public.backups as b
    set data = p_data, revision = b.revision + 1, updated_at = now()
    where b.user_id = me and b.revision = p_base
    returning b.* into line;
  end if;

  if line.user_id is not null then
    return query select true, line.revision, line.updated_at;
    return;
  end if;

  select * into line from public.backups as b where b.user_id = me;
  return query select false, line.revision, line.updated_at;
end;
$$;

revoke all on function public.save_backup(jsonb, bigint) from public, anon;
grant execute on function public.save_backup(jsonb, bigint) to authenticated;

-- Supprimer son compte depuis l'app (règle 5.1.1(v) d'Apple). La sauvegarde part avec.
-- La partie qui a les droits vit hors du schéma exposé, et ne sait viser que soi-même.
create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

create or replace function private.delete_my_account()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then
    raise exception 'connexion requise' using errcode = '42501';
  end if;
  delete from auth.users where id = me;
end;
$$;
revoke all on function private.delete_my_account() from public, anon;
grant execute on function private.delete_my_account() to authenticated;

create or replace function public.delete_my_account()
returns void
language sql
security invoker
set search_path = ''
as $$ select private.delete_my_account(); $$;
revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;
