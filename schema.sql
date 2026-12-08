-- =====================================================================
-- Faaroa — schéma v2 (08/12/2026) — état de référence complet
-- Projet : zmbfojgkiumtjhnidbpq (public était vide → on repart de zéro ici)
-- Inclut : base v1 + relecture externe (5 ajouts) + patch 2.
-- À coller d'un bloc dans le SQL Editor puis Run.
-- =====================================================================

create schema if not exists extensions;
create extension if not exists btree_gist with schema extensions;
set search_path = public, extensions;

-- ---------- Référentiels ----------
create table public.employes (
  id uuid primary key default gen_random_uuid(),
  auth_id uuid unique references auth.users(id) on delete set null,
  nom text not null,
  telephone text,
  roles text[] not null default '{}',
  actif boolean not null default true,
  couleur text,
  cree_le timestamptz not null default now()
);

create table public.bateaux (
  id uuid primary key default gen_random_uuid(),
  nom text not null unique,
  capacite int not null check (capacite > 0),
  actif boolean not null default true
);

create table public.types_sortie (
  id uuid primary key default gen_random_uuid(),
  nom text not null,
  duree_min int not null check (duree_min > 0),
  heure_depart time not null,
  equipage_min int not null default 2,
  bateau_defaut uuid references public.bateaux(id),
  actif boolean not null default true
);

-- ---------- Sorties ----------
create table public.sorties (
  id uuid primary key default gen_random_uuid(),
  type_id uuid not null references public.types_sortie(id),
  debut timestamptz not null,
  fin timestamptz not null,
  bateau_id uuid references public.bateaux(id),
  pax int check (pax >= 0),
  billetweb_session_id text unique,
  statut text not null default 'prevue' check (statut in ('prevue','confirmee','annulee','faite')),
  note text,
  maj_le timestamptz not null default now(),
  constraint sortie_dates_valides check (fin > debut)
);

alter table public.sorties add constraint sorties_bateau_chevauchement
  exclude using gist (bateau_id with =, tstzrange(debut, fin, '[)') with &&)
  where (statut <> 'annulee' and bateau_id is not null);

-- ---------- Affectations ----------
create table public.affectations (
  id uuid primary key default gen_random_uuid(),
  sortie_id uuid not null references public.sorties(id) on delete cascade,
  employe_id uuid not null references public.employes(id),
  role text not null,
  debut timestamptz not null,
  fin timestamptz not null,
  actif boolean not null default true,
  cree_le timestamptz not null default now(),
  unique (sortie_id, employe_id)
);

alter table public.affectations add constraint affectations_employe_chevauchement
  exclude using gist (employe_id with =, tstzrange(debut, fin, '[)') with &&)
  where (actif);

-- ---------- Congés / demandes ----------
create table public.conges (
  id uuid primary key default gen_random_uuid(),
  employe_id uuid not null references public.employes(id),
  debut timestamptz not null,
  fin timestamptz not null,
  type text not null default 'conge',
  statut text not null default 'demande' check (statut in ('demande','valide','refuse','annule')),
  motif text,
  decide_par uuid references public.employes(id),
  decide_le timestamptz,
  cree_le timestamptz not null default now(),
  constraint conge_dates_valides check (fin > debut)
);

create index conges_employe_plage on public.conges
  using gist (employe_id, tstzrange(debut, fin, '[)'));

create table public.demandes (
  id uuid primary key default gen_random_uuid(),
  billetweb_order_id text not null unique,
  billetweb_session text,
  session_debut timestamptz,
  type_nom text,
  pax int not null check (pax > 0),
  montant_eur numeric(10,2) not null,
  client_nom text,
  client_email text,
  client_tel text,
  statut text not null default 'nouvelle' check (statut in ('nouvelle','acceptee','refusee','payee','expiree')),
  paylink_ticket_id text,
  paylink_envoye_le timestamptz,
  paye_le timestamptz,
  sortie_id uuid references public.sorties(id) on delete set null,
  cree_le timestamptz not null default now(),
  maj_le timestamptz not null default now()
);

create index demandes_statut on public.demandes (statut, cree_le);

-- ---------- Profils / push ----------
create table public.profils (
  auth_id uuid primary key references auth.users(id) on delete cascade,
  employe_id uuid references public.employes(id) on delete cascade,
  role text not null default 'employe' check (role in ('gerante','employe')),
  cree_le timestamptz not null default now()
);

create table public.push_abonnements (
  id uuid primary key default gen_random_uuid(),
  auth_id uuid not null references auth.users(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  cree_le timestamptz not null default now()
);

-- ---------- Fonctions ----------
create or replace function public.mon_employe_id() returns uuid
language sql stable security definer set search_path = public as $$
  select employe_id from public.profils where auth_id = auth.uid()
$$;

create or replace function public.est_gerante() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select role = 'gerante' from public.profils where auth_id = auth.uid()), false)
$$;

-- les sorties où je suis embarqué (pour l'équipier : voir son équipage)
create or replace function public.mes_sorties() returns setof uuid
language sql stable security definer set search_path = public as $$
  select sortie_id from public.affectations where employe_id = public.mon_employe_id()
$$;

-- Affectation : horaires + statut actif + refus si congé validé
create or replace function public.affectation_avant_ecriture()
returns trigger language plpgsql security definer set search_path = public as $$
declare s public.sorties%rowtype;
begin
  select * into s from public.sorties where id = new.sortie_id;
  if not found then raise exception 'Sortie inconnue: %', new.sortie_id; end if;

  new.debut := s.debut;
  new.fin := s.fin;
  new.actif := (s.statut <> 'annulee');

  if exists (
    select 1 from public.conges c
    where c.employe_id = new.employe_id
      and c.statut = 'valide'
      and tstzrange(c.debut, c.fin, '[)') && tstzrange(s.debut, s.fin, '[)')
  ) then
    raise exception 'Employe en conge valide sur ce creneau' using errcode = '23514';
  end if;

  return new;
end $$;

create trigger trg_affectation_avant_ecriture
before insert or update on public.affectations
for each row execute function public.affectation_avant_ecriture();

-- Si les horaires changent, on resynchronise les affectations
create or replace function public.sortie_apres_maj()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  update public.affectations set debut = new.debut, fin = new.fin where sortie_id = new.id;
  return null;
end $$;

create trigger trg_sortie_apres_maj
after update of debut, fin on public.sorties
for each row execute function public.sortie_apres_maj();

-- Statut de la sortie → actif/inactif sur les affectations (garde l'historique)
create or replace function public.sortie_statut_sync()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.statut is distinct from old.statut then
    update public.affectations set actif = (new.statut <> 'annulee') where sortie_id = new.id;
  end if;
  return null;
end $$;
create trigger trg_sortie_statut_sync
after update of statut on public.sorties
for each row execute function public.sortie_statut_sync();

-- Validation d'un congé : refuse seulement si sortie non terminée et non annulée
create or replace function public.conge_avant_validation()
returns trigger language plpgsql security definer set search_path = public as $$
declare verifier boolean;
begin
  if tg_op = 'INSERT' then
    verifier := (new.statut = 'valide');
  else
    verifier := (new.statut = 'valide'
                 and (old.statut is distinct from 'valide'
                      or old.debut <> new.debut or old.fin <> new.fin));
  end if;

  if verifier then
    if exists (
      select 1 from public.affectations a
      join public.sorties s on s.id = a.sortie_id
      where a.employe_id = new.employe_id
        and a.actif
        and s.statut not in ('annulee','faite')
        and tstzrange(a.debut, a.fin, '[)') && tstzrange(new.debut, new.fin, '[)')
    ) then
      raise exception 'Employe affecte a une sortie sur ce creneau : retirez l affectation avant de valider'
        using errcode = '23514';
    end if;
  end if;
  return new;
end $$;

create trigger trg_conge_avant_validation
before insert or update on public.conges
for each row execute function public.conge_avant_validation();

-- Profil auto à la création d'un compte
create or replace function public.nouvel_utilisateur()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profils (auth_id, role) values (new.id, 'employe')
  on conflict (auth_id) do nothing;
  return new;
end $$;

create trigger trg_nouvel_utilisateur
after insert on auth.users
for each row execute function public.nouvel_utilisateur();

-- ---------- Vues ----------
create or replace view public.couverture_sorties with (security_invoker = true) as
select s.id as sortie_id, s.debut, s.fin, s.bateau_id, t.nom as type_nom, t.equipage_min,
       count(a.id) as affectes, t.equipage_min - count(a.id) as manquants
from public.sorties s
join public.types_sortie t on t.id = s.type_id
left join public.affectations a on a.sortie_id = s.id and a.actif
where s.statut <> 'annulee'
group by s.id, s.debut, s.fin, s.bateau_id, t.nom, t.equipage_min;

-- Annuaire minimal (sans téléphone) — visible par tous les connectés
create or replace view public.equipe as
select id, nom, roles, couleur from public.employes where actif;

-- ---------- RLS ----------
alter table public.employes enable row level security;
alter table public.bateaux enable row level security;
alter table public.types_sortie enable row level security;
alter table public.sorties enable row level security;
alter table public.affectations enable row level security;
alter table public.conges enable row level security;
alter table public.demandes enable row level security;
alter table public.profils enable row level security;
alter table public.push_abonnements enable row level security;

create policy employes_lecture on public.employes for select to authenticated
  using (public.est_gerante() or id = public.mon_employe_id());
create policy employes_ecriture on public.employes for all to authenticated
  using (public.est_gerante()) with check (public.est_gerante());

create policy bateaux_lecture on public.bateaux for select to authenticated using (true);
create policy bateaux_ecriture on public.bateaux for all to authenticated
  using (public.est_gerante()) with check (public.est_gerante());

create policy types_lecture on public.types_sortie for select to authenticated using (true);
create policy types_ecriture on public.types_sortie for all to authenticated
  using (public.est_gerante()) with check (public.est_gerante());

create policy sorties_lecture on public.sorties for select to authenticated
  using (public.est_gerante() or id in (select public.mes_sorties()));
create policy sorties_ecriture on public.sorties for all to authenticated
  using (public.est_gerante()) with check (public.est_gerante());

create policy affectations_lecture on public.affectations for select to authenticated
  using (public.est_gerante() or sortie_id in (select public.mes_sorties()));
create policy affectations_ecriture on public.affectations for all to authenticated
  using (public.est_gerante()) with check (public.est_gerante());

create policy conges_lecture on public.conges for select to authenticated
  using (public.est_gerante() or employe_id = public.mon_employe_id());
create policy conges_demande on public.conges for insert to authenticated
  with check (employe_id = public.mon_employe_id() and statut = 'demande');
create policy conges_gerante_insert on public.conges for insert to authenticated
  with check (public.est_gerante());
create policy conges_validation on public.conges for update to authenticated
  using (public.est_gerante()) with check (public.est_gerante());
create policy conges_annulation on public.conges for update to authenticated
  using (employe_id = public.mon_employe_id() and statut = 'demande')
  with check (employe_id = public.mon_employe_id() and statut = 'annule');
create policy conges_gerante_delete on public.conges for delete to authenticated
  using (public.est_gerante());

create policy demandes_lecture on public.demandes for select to authenticated
  using (public.est_gerante());
create policy demandes_ecriture on public.demandes for all to authenticated
  using (public.est_gerante()) with check (public.est_gerante());

create policy profils_lecture on public.profils for select to authenticated
  using (auth_id = auth.uid() or public.est_gerante());
create policy profils_ecriture on public.profils for all to authenticated
  using (public.est_gerante()) with check (public.est_gerante());

create policy push_lecture on public.push_abonnements for select to authenticated
  using (auth_id = auth.uid());
create policy push_insert on public.push_abonnements for insert to authenticated
  with check (auth_id = auth.uid());
create policy push_update on public.push_abonnements for update to authenticated
  using (auth_id = auth.uid()) with check (auth_id = auth.uid());
create policy push_delete on public.push_abonnements for delete to authenticated
  using (auth_id = auth.uid());

revoke all on all tables in schema public from anon;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant select on public.equipe to authenticated;

-- ---------- Référentiels de départ (à adapter) ----------
insert into public.bateaux (nom, capacite) values
  ('Bateau 1', 10), ('Bateau 2', 10), ('Bateau 3', 10);

insert into public.employes (nom, roles) values
  ('Employé 1', array['capitaine']),
  ('Employé 2', array['capitaine']),
  ('Employé 3', array['matelot']),
  ('Employé 4', array['matelot']),
  ('Employé 5', array['guide']),
  ('Employé 6', array['guide']);

insert into public.types_sortie (nom, duree_min, heure_depart, equipage_min) values
  ('Raiatea · journée complète', 510, '08:30', 2),
  ('Tahaa · journée complète',   510, '08:30', 2),
  ('Raiatea · demi-journée',     270, '08:30', 2);
