-- Faaroa — jeu de démonstration (08/12/2026)
-- À exécuter UNE fois dans le SQL Editor, après schema.sql.
-- Tout est marqué 'DEMO' : nettoyage en 3 requêtes à la fin du fichier.

-- 1) Sorties sur 2 semaines (semaine courante + suivante)
with base as (
  select date_trunc('week', current_date)::date as lundi
), plan(jour, bat, typ, pax) as (
  values
    (0, 'Bateau 1', 'Raiatea · journée complète', 8),
    (0, 'Bateau 2', 'Tahaa · journée complète',   6),
    (0, 'Bateau 3', 'Raiatea · demi-journée',     4),
    (1, 'Bateau 1', 'Tahaa · journée complète',   7),
    (1, 'Bateau 2', 'Raiatea · journée complète', 10),
    (2, 'Bateau 1', 'Raiatea · journée complète', 9),
    (2, 'Bateau 2', 'Raiatea · journée complète', 5),
    (2, 'Bateau 3', 'Raiatea · demi-journée',     3),
    (3, 'Bateau 1', 'Raiatea · journée complète', 8),
    (3, 'Bateau 2', 'Tahaa · journée complète',   6),
    (3, 'Bateau 3', 'Raiatea · demi-journée',     2),
    (4, 'Bateau 1', 'Tahaa · journée complète',   7),
    (4, 'Bateau 2', 'Raiatea · journée complète', 9),
    (4, 'Bateau 3', 'Raiatea · demi-journée',     2),
    (5, 'Bateau 1', 'Raiatea · journée complète', 10),
    (5, 'Bateau 2', 'Raiatea · journée complète', 6),
    (7, 'Bateau 1', 'Raiatea · journée complète', 8),
    (7, 'Bateau 2', 'Tahaa · journée complète',   6),
    (8, 'Bateau 1', 'Tahaa · journée complète',   7),
    (8, 'Bateau 2', 'Raiatea · journée complète', 9),
    (8, 'Bateau 3', 'Raiatea · demi-journée',     4),
    (9, 'Bateau 1', 'Raiatea · journée complète', 10),
    (9, 'Bateau 2', 'Raiatea · demi-journée',     5),
    (10, 'Bateau 1', 'Raiatea · journée complète', 8),
    (10, 'Bateau 2', 'Tahaa · journée complète',   7),
    (11, 'Bateau 1', 'Tahaa · journée complète',   6),
    (11, 'Bateau 2', 'Raiatea · journée complète', 9)
), calc as (
  select p.*, ((b.lundi + p.jour)::timestamp + time '08:30') at time zone 'Pacific/Tahiti' as debut
  from plan p cross join base b
)
insert into public.sorties (type_id, bateau_id, debut, fin, pax, statut, note)
select t.id, ba.id, c.debut, c.debut + (t.duree_min || ' minutes')::interval, c.pax, 'prevue', 'DEMO'
from calc c
join public.types_sortie t on t.nom = c.typ
join public.bateaux ba on ba.nom = c.bat
where not exists (select 1 from public.sorties z where z.note = 'DEMO');

-- 2) Équipages : 2 personnes par sortie, une sortie sur sept laissée incomplète
with s as (
  select id, (row_number() over (order by debut)) - 1 as i
  from public.sorties where note = 'DEMO'
), e as (
  select id, (row_number() over (order by nom)) - 1 as k from public.employes
)
insert into public.affectations (sortie_id, employe_id, role)
select s.id, e.id, coalesce((select roles[1] from public.employes x where x.id = e.id), 'equipier')
from s join e on e.k in ((s.i * 2) % 6, (s.i * 2 + 1) % 6)
where s.i % 7 <> 6
  and not exists (select 1 from public.affectations a where a.sortie_id = s.id);

-- 3) Congés : un validé (Employé 5, mercredi→vendredi), un en attente (Employé 6, lundi→mardi suivants)
insert into public.conges (employe_id, debut, fin, type, statut)
select e.id,
       ((b.lundi + 2)::timestamp) at time zone 'Pacific/Tahiti',
       ((b.lundi + 4)::timestamp + time '23:59') at time zone 'Pacific/Tahiti',
       'conge', 'valide'
from public.employes e cross join (select date_trunc('week', current_date)::date as lundi) b
where e.nom = 'Employé 5'
  and not exists (select 1 from public.conges c where c.employe_id = e.id);

insert into public.conges (employe_id, debut, fin, type, statut)
select e.id,
       ((b.lundi + 7)::timestamp) at time zone 'Pacific/Tahiti',
       ((b.lundi + 8)::timestamp + time '23:59') at time zone 'Pacific/Tahiti',
       'conge', 'demande'
from public.employes e cross join (select date_trunc('week', current_date)::date as lundi) b
where e.nom = 'Employé 6'
  and not exists (select 1 from public.conges c where c.employe_id = e.id);

-- 4) Demandes en attente (faux clients, marqués DEMO-)
insert into public.demandes (billetweb_order_id, session_debut, type_nom, pax, montant_eur, client_nom, statut)
select 'DEMO-1', ((b.lundi + 8)::timestamp + time '08:30') at time zone 'Pacific/Tahiti',
       'Raiatea · journée complète', 2, 202.58, 'Maeva T.', 'nouvelle'
from (select date_trunc('week', current_date)::date as lundi) b
where not exists (select 1 from public.demandes where billetweb_order_id = 'DEMO-1');

insert into public.demandes (billetweb_order_id, session_debut, type_nom, pax, montant_eur, client_nom, statut)
select 'DEMO-2', ((b.lundi + 5)::timestamp + time '08:30') at time zone 'Pacific/Tahiti',
       'Tahaa · journée complète', 4, 405.16, 'John M.', 'nouvelle'
from (select date_trunc('week', current_date)::date as lundi) b
where not exists (select 1 from public.demandes where billetweb_order_id = 'DEMO-2');

insert into public.demandes (billetweb_order_id, session_debut, type_nom, pax, montant_eur, client_nom, statut)
select 'DEMO-3', ((b.lundi + 3)::timestamp + time '08:30') at time zone 'Pacific/Tahiti',
       'Raiatea · demi-journée', 1, 62.50, 'S. Lee', 'nouvelle'
from (select date_trunc('week', current_date)::date as lundi) b
where not exists (select 1 from public.demandes where billetweb_order_id = 'DEMO-3');

-- ---------------------------------------------------------------------
-- Nettoyage (à lancer quand la démo est finie)
-- delete from public.demandes where billetweb_order_id like 'DEMO-%';
-- delete from public.conges where employe_id in (select id from public.employes where nom in ('Employé 5','Employé 6'));
-- delete from public.sorties where note = 'DEMO';   -- supprime aussi les affectations (cascade)
-- ---------------------------------------------------------------------
