/* Faaroa — maquette cliquable (données factices) — 07/12/2026
   Aucune dépendance, aucun build. Le jour du branchement Supabase,
   seul l'objet DATA est remplacé par des appels réseau. */

/* ------------------------------------------------------------------ */
/* Données factices                                                    */
/* ------------------------------------------------------------------ */
const BATEAUX = [
  { id: 'b1', nom: 'Bateau 1', capacite: 10 },
  { id: 'b2', nom: 'Bateau 2', capacite: 10 },
  { id: 'b3', nom: 'Bateau 3', capacite: 10 },
];

const EMPLOYES = [
  { id: 'e1', nom: 'Employé 1', court: 'E1', roles: ['capitaine'], couleur: '#0d6b6b' },
  { id: 'e2', nom: 'Employé 2', court: 'E2', roles: ['capitaine'], couleur: '#2f6f9f' },
  { id: 'e3', nom: 'Employé 3', court: 'E3', roles: ['matelot'],   couleur: '#7a5c2e' },
  { id: 'e4', nom: 'Employé 4', court: 'E4', roles: ['matelot'],   couleur: '#7b4b8a' },
  { id: 'e5', nom: 'Employé 5', court: 'E5', roles: ['guide'],     couleur: '#b25f2a' },
  { id: 'e6', nom: 'Employé 6', court: 'E6', roles: ['guide'],     couleur: '#3f7a4f' },
];

const TYPES = [
  { id: 't1', nom: 'Raiatea · journée complète', court: 'Raiatea journée', depart: '08:30', retour: '17:00' },
  { id: 't2', nom: 'Tahaa · journée complète',   court: 'Tahaa journée',   depart: '08:30', retour: '17:00' },
  { id: 't3', nom: 'Raiatea · demi-journée',     court: 'Raiatea ½ journée', depart: '08:30', retour: '13:00' },
  { id: 't4', nom: 'Sortie privée · 4 h',        court: 'Privée 4 h',      depart: '08:30', retour: '12:30' },
];

/* ------------------------------------------------------------------ */
/* Dates                                                               */
/* ------------------------------------------------------------------ */
const pad = (n) => String(n).padStart(2, '0');
const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parse = (s) => new Date(`${s}T00:00:00`);
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const today = new Date(); today.setHours(0, 0, 0, 0);
const monday = addDays(today, -((today.getDay() + 6) % 7));
const day = (n) => iso(addDays(monday, n));
const D = (n) => parse(day(n));

const fmtLong = (s) => parse(s).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
const fmtShort = (s) => parse(s).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' });
const fmtDay = (s) => parse(s).toLocaleDateString('fr-FR', { weekday: 'long' });
const fmtNum = (s) => parse(s).getDate();
const eur = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' });

/* ------------------------------------------------------------------ */
/* Planning factice (2 semaines)                                       */
/* ------------------------------------------------------------------ */
const PLAN = [
  // semaine 1
  [0, 'b1', 't1', ['e1', 'e3'], 8], [0, 'b2', 't2', ['e2', 'e4'], 6], [0, 'b3', 't3', ['e5', 'e6'], 4],
  [1, 'b1', 't2', ['e1', 'e4'], 7], [1, 'b2', 't1', ['e2', 'e3'], 10],
  [2, 'b1', 't1', ['e1', 'e2'], 9], [2, 'b2', 't1', ['e3', 'e6'], 5], [2, 'b3', 't3', ['e4'], 3],
  [3, 'b1', 't1', ['e1', 'e3'], 8], [3, 'b2', 't2', ['e2', 'e6'], 6], [3, 'b3', 't3', ['e4'], 2],
  [4, 'b1', 't2', ['e1', 'e4'], 7], [4, 'b2', 't1', ['e2', 'e3'], 9], [4, 'b3', 't4', ['e6'], 2],
  [5, 'b1', 't1', ['e1', 'e2'], 10], [5, 'b2', 't1', ['e3', 'e4'], 6],
  // semaine 2
  [7, 'b1', 't1', ['e1', 'e3'], 8], [7, 'b2', 't2', ['e2', 'e4'], 6],
  [8, 'b1', 't2', ['e1', 'e2'], 7], [8, 'b2', 't1', ['e5', 'e6'], 9], [8, 'b3', 't3', ['e3', 'e4'], 4],
  [9, 'b1', 't1', ['e1', 'e4'], 10], [9, 'b2', 't3', ['e2', 'e3'], 5],
  [10, 'b1', 't1', ['e1', 'e3'], 8], [10, 'b2', 't2', ['e5', 'e6'], 7],
  [11, 'b1', 't2', ['e2', 'e4'], 6], [11, 'b2', 't1', ['e1', 'e5'], 9],
];

const initState = () => ({
  route: 'today',
  role: 'gerante',          // 'gerante' | 'employe'
  moi: 'e1',
  weekOffset: 0,
  sheet: null,
  sorties: PLAN.map(([n, bat, type, eq, pax], i) => ({
    id: `s${i}`, date: day(n), bateauId: bat, typeId: type,
    pax, statut: 'prevue', equipe: [...eq],
  })),
  conges: [
    { id: 'c1', employeId: 'e5', debut: day(2), fin: day(4), type: 'congé', statut: 'valide' },
    { id: 'c2', employeId: 'e6', debut: day(7), fin: day(8), type: 'congé', statut: 'demande' },
  ],
  demandes: [
    { id: 'd1', nom: 'Maeva T.', typeId: 't1', date: day(8), pax: 2, montant: 202.58, age: 'il y a 2 h', statut: 'nouvelle' },
    { id: 'd2', nom: 'John M.', typeId: 't2', date: day(5), pax: 4, montant: 405.16, age: 'hier', statut: 'nouvelle' },
    { id: 'd3', nom: 'S. Lee', typeId: 't3', date: day(3), pax: 1, montant: 62.50, age: 'il y a 3 j', statut: 'nouvelle' },
  ],
});

let S = initState();

/* ------------------------------------------------------------------ */
/* Helpers métier                                                      */
/* ------------------------------------------------------------------ */
const get = (arr, id) => arr.find((x) => x.id === id);
const typeOf = (s) => get(TYPES, s.typeId);
const boatOf = (s) => get(BATEAUX, s.bateauId);
const empOf = (id) => get(EMPLOYES, id);
const isLeave = (empId, date) => S.conges.some((c) => c.employeId === empId && c.statut === 'valide' && date >= c.debut && date <= c.fin);
const sortiesOf = (date) => S.sorties.filter((s) => s.date === date && s.statut !== 'annulee');
const sortieOf = (date, bateauId) => sortiesOf(date).find((s) => s.bateauId === bateauId);
const crewOf = (s) => s.equipe.map(empOf);
const isBusy = (empId, date, exceptId) => sortiesOf(date).some((s) => s.id !== exceptId && s.equipe.includes(empId));
const availableOn = (date, exceptId) => EMPLOYES.filter((e) => !isLeave(e.id, date) && !isBusy(e.id, date, exceptId));
const missing = (s) => Math.max(0, 2 - s.equipe.length);
const initials = (nom) => nom.replace('Employé ', 'E');

function avatar(e, extra = '') {
  return `<span class="avatar" style="background:${e.couleur}" title="${e.nom}">${e.court}</span>`;
}

function sortieCard(s) {
  const t = typeOf(s); const b = boatOf(s); const manque = missing(s);
  return `
    <button class="sortie ${manque ? 'sortie--warn' : ''}" data-sortie="${s.id}">
      <span class="sortie-top">
        <span class="sortie-title">${t.court}</span>
        <span class="sortie-time">${t.depart}–${t.retour}</span>
      </span>
      <span class="sortie-meta">
        <span class="crew">${crewOf(s).map((e) => avatar(e)).join('')}</span>
        ${manque ? `<span class="crew-empty">${manque} équipier manquant</span>` : ''}
        <span class="pax">${s.pax}/${b.capacite}</span>
      </span>
    </button>`;
}

function dayCard(date, opts = {}) {
  const isToday = date === day(0);
  return `
    <section class="day-card card">
      <header class="day-head">
        <span class="day-name">${fmtDay(date)} <span class="day-date">${fmtNum(date)}</span></span>
        ${isToday ? '<span class="pill-today">aujourd’hui</span>' : ''}
      </header>
      ${BATEAUX.map((b) => {
        const s = sortieOf(date, b.id);
        return `<div class="boat-row">
          <div class="boat-name">${b.nom}</div>
          <div>${s ? sortieCard(s) : `<div class="sortie sortie--empty">Aucune sortie</div>`}</div>
        </div>`;
      }).join('')}
    </section>`;
}

/* ------------------------------------------------------------------ */
/* Vues                                                                */
/* ------------------------------------------------------------------ */
function viewToday() {
  const t = day(0);
  const list = sortiesOf(t).sort((a, b) => a.bateauId.localeCompare(b.bateauId));
  const manques = list.filter((s) => missing(s)).length;
  const demain = sortiesOf(day(1)).length;

  return `
    <h1 class="page-title">${fmtLong(t)}</h1>
    <p class="page-sub">${list.length} sortie${list.length > 1 ? 's' : ''} · ${list.reduce((n, s) => n + s.pax, 0)} passagers
      ${manques ? ` · <strong style="color:var(--alert)">${manques} à compléter</strong>` : ''}</p>
    ${list.length ? list.map(sortieCard).join('') : `<div class="card" style="padding:18px">Aucune sortie aujourd’hui.</div>`}
    <p class="section-label">Demain</p>
    <div class="card" style="padding:14px">${demain ? `${demain} sortie${demain > 1 ? 's' : ''} prévue${demain > 1 ? 's' : ''}` : 'Rien de prévu'} · ${BATEAUX.length} bateaux</div>`;
}

function weekDays() {
  const start = addDays(monday, S.weekOffset * 7);
  return Array.from({ length: 7 }, (_, i) => iso(addDays(start, i)));
}

function viewWeek() {
  const days = weekDays();
  const label = `${parse(days[0]).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })} – ${parse(days[6]).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })}`;
  return `
    <h1 class="page-title">Semaine</h1>
    <p class="page-sub" style="display:flex;align-items:center;gap:10px">
      <button class="btn" style="padding:6px 10px;min-height:36px" data-week="-1">‹</button>
      <span style="flex:1;text-align:center">${label}</span>
      <button class="btn" style="padding:6px 10px;min-height:36px" data-week="1">›</button>
    </p>
    <div class="days-grid">${days.map((d) => dayCard(d)).join('')}</div>`;
}

function dispoFor(date) {
  const libres = BATEAUX.filter((b) => !sortieOf(date, b.id));
  const dispo = availableOn(date);
  return { libres, dispo };
}

function viewDemandes() {
  if (S.role !== 'gerante') {
    return `<h1 class="page-title">Demandes</h1><p class="page-sub">Réservé à la gérante.</p>`;
  }
  const nouvelles = S.demandes.filter((d) => d.statut === 'nouvelle');
  const traitees = S.demandes.filter((d) => d.statut !== 'nouvelle');
  const card = (d) => {
    const t = get(TYPES, d.typeId); const { libres, dispo } = dispoFor(d.date);
    const ok = libres.length > 0 && dispo.length >= 2;
    return `
      <article class="card demande ${d.statut !== 'nouvelle' ? 'demande--done' : ''}" data-demande="${d.id}">
        <div class="demande-top">
          <span class="demande-name">${d.nom}</span>
          <span class="demande-age">${d.age}</span>
        </div>
        <div class="demande-line">${t.court} · ${fmtShort(d.date)} · ${t.depart}</div>
        <div class="demande-meta">
          <span>${d.pax} personne${d.pax > 1 ? 's' : ''}</span>
          <span class="demande-price">${eur.format(d.montant)}</span>
        </div>
        ${d.statut === 'nouvelle' ? `
          <div class="dispo ${ok ? '' : 'dispo--ko'}">
            ${ok ? `✓ ${libres[0].nom} libre · ${dispo.length} équipiers disponibles`
                 : `✗ ${libres.length ? 'Équipage insuffisant' : 'Aucun bateau libre'} — à arbitrer`}
          </div>
          <div class="actions">
            <button class="btn btn-primary" data-accept="${d.id}">Accepter</button>
            <button class="btn btn-danger" data-refuse="${d.id}">Refuser</button>
          </div>` : `<div class="dispo">${d.statut === 'acceptee' ? 'Acceptée — lien de paiement envoyé' : 'Refusée'}</div>`}
      </article>`;
  };
  return `
    <h1 class="page-title">Demandes</h1>
    <p class="page-sub">${nouvelles.length} en attente · venues du site (Billetweb)</p>
    ${nouvelles.map(card).join('') || `<div class="card" style="padding:18px">Aucune demande en attente.</div>`}
    ${traitees.length ? `<p class="section-label">Traitées</p>${traitees.map(card).join('')}` : ''}`;
}

function viewEquipe() {
  const t = day(0);
  const rows = EMPLOYES.map((e) => {
    const s = sortiesOf(t).find((x) => x.equipe.includes(e.id));
    const state = isLeave(e.id, t) ? 'En congé' : s ? `En mer · ${boatOf(s).nom}` : 'À quai';
    const cls = isLeave(e.id, t) ? 'member-state--off' : s ? 'member-state--sea' : '';
    return `<div class="member">${avatar(e)}
      <div><div class="member-name">${e.nom}</div><div class="member-role">${e.roles.join(' · ')}</div></div>
      <div class="member-state ${cls}">${state}</div></div>`;
  }).join('');

  const enAttente = S.conges.filter((c) => c.statut === 'demande');
  const conges = enAttente.map((c) => {
    const e = empOf(c.employeId);
    return `<div class="leave-row">
      ${avatar(e)}
      <div><div class="member-name">${e.nom}</div>
        <div class="leave-dates">${fmtShort(c.debut)} → ${fmtShort(c.fin)}</div></div>
      ${S.role === 'gerante' ? `<div class="leave-actions">
        <button class="btn btn-primary" data-valid="${c.id}">Valider</button>
        <button class="btn btn-danger" data-refuseconge="${c.id}">Refuser</button></div>` : ''}
    </div>`;
  }).join('');

  return `
    <h1 class="page-title">Équipe</h1>
    <p class="page-sub">${EMPLOYES.length} employés · ${BATEAUX.length} bateaux · ${BATEAUX[0].capacite} places</p>
    <div class="card">${rows}</div>
    <p class="section-label">Congés à valider (${enAttente.length})</p>
    <div class="card">${conges || '<div style="padding:14px;color:var(--muted)">Aucune demande.</div>'}</div>
    <button class="btn btn-ghost" style="margin-top:18px;width:100%" data-reset>Réinitialiser la démo</button>`;
}

function viewMoi() {
  const me = empOf(S.moi);
  const days = weekDays();
  const mine = S.sorties
    .filter((s) => s.statut !== 'annulee' && s.equipe.includes(me.id) && days.includes(s.date))
    .sort((a, b) => a.date.localeCompare(b.date));
  const rows = mine.map((s) => {
    const t = typeOf(s); const b = boatOf(s);
    const mates = s.equipe.filter((id) => id !== me.id).map(empOf);
    return `<div class="shift">
      <div class="shift-date">${fmtShort(s.date)}</div>
      <div class="shift-main">
        <div class="shift-title">${t.court} · ${t.depart}–${t.retour}</div>
        <div class="shift-sub">${b.nom}${mates.length ? ` · avec ${mates.map((m) => m.nom).join(', ')}` : ''}</div>
      </div>
    </div>`;
  }).join('');
  const mesConges = S.conges.filter((c) => c.employeId === me.id).map((c) =>
    `<div class="leave-row"><div><div class="member-name">${c.type}</div>
      <div class="leave-dates">${fmtShort(c.debut)} → ${fmtShort(c.fin)}</div></div>
      <div class="member-state">${c.statut}</div></div>`).join('');

  return `
    <h1 class="page-title">Mon planning</h1>
    <p class="page-sub">${me.nom} · ${me.roles.join(' · ')}</p>
    <div class="card">${rows || '<div style="padding:14px;color:var(--muted)">Aucune sortie cette semaine.</div>'}</div>
    ${mesConges ? `<p class="section-label">Mes congés</p><div class="card">${mesConges}</div>` : ''}
    <button class="btn btn-primary" style="margin-top:16px;width:100%" data-newleave>Demander un congé</button>`;
}

/* ------------------------------------------------------------------ */
/* Feuilles (bottom sheet)                                             */
/* ------------------------------------------------------------------ */
function closeSheet() { S.sheet = null; document.getElementById('sheet-root').innerHTML = ''; }

function openSheet(html) {
  document.getElementById('sheet-root').innerHTML =
    `<div class="overlay" data-overlay><div class="sheet" role="dialog" aria-modal="true">
      <div class="sheet-grip"></div>${html}</div></div>`;
}

function openSortie(id) {
  const s = get(S.sorties, id); const t = typeOf(s); const b = boatOf(s);
  const peutEditer = S.role === 'gerante';
  const dispo = availableOn(s.date, s.id).filter((e) => !s.equipe.includes(e.id));
  const indispo = EMPLOYES.filter((e) => !s.equipe.includes(e.id) && !dispo.includes(e));

  const crew = s.equipe.map((id2) => {
    const e = empOf(id2);
    return peutEditer
      ? `<button class="person person-in" data-del="${e.id}">
          ${avatar(e)}<span>${e.nom}<br><small style="color:var(--muted)">${e.roles[0]}</small></span>
          <span class="person-why">retirer</span></button>`
      : `<div class="person person-in">${avatar(e)}<span>${e.nom}<br><small style="color:var(--muted)">${e.roles[0]}</small></span></div>`;
  }).join('');

  const add = dispo.map((e) => `<button class="person" data-add="${e.id}">
      ${avatar(e)}<span>${e.nom}<br><small style="color:var(--muted)">${e.roles[0]}</small></span>
      <span class="person-why">libre</span></button>`).join('');

  const blocked = indispo.map((e) => {
    const why = isLeave(e.id, s.date) ? 'en congé' : 'déjà en mer';
    return `<button class="person" disabled>${avatar(e)}<span>${e.nom}</span><span class="person-why">${why}</span></button>`;
  }).join('');

  openSheet(`
    <h2>${t.court}</h2>
    <p class="sub">${fmtLong(s.date)} · ${t.depart}–${t.retour} · ${b.nom} · ${s.pax}/${b.capacite} passagers</p>
    ${missing(s) ? `<div class="dispo dispo--ko">Il manque ${missing(s)} équipier${missing(s) > 1 ? 's' : ''} pour partir</div>` : ''}
    <p class="section-label">Équipage (${s.equipe.length})</p>
    <div class="people">${crew || '<div style="color:var(--muted);font-size:14px">Personne pour l’instant</div>'}</div>
    ${peutEditer ? `<p class="section-label">Ajouter</p>
    <div class="people">${add || '<div style="color:var(--muted);font-size:14px">Personne de disponible</div>'}</div>
    ${blocked ? `<p class="section-label">Indisponibles</p><div class="people">${blocked}</div>` : ''}
    ` : '<p class="section-label">Lecture seule</p><div style="color:var(--muted);font-size:14px">Seule la gérante modifie l’équipage.</div>'}
    <button class="btn btn-ghost" style="width:100%;margin-top:16px" data-close>Fermer</button>
  `);
}

function openLeaveForm() {
  openSheet(`
    <h2>Demander un congé</h2>
    <p class="sub">La demande part chez la gérante pour validation.</p>
    <form id="leave-form">
      <label class="field"><span>Du</span><input type="date" name="debut" required value="${day(7)}"></label>
      <label class="field"><span>Au</span><input type="date" name="fin" required value="${day(8)}"></label>
      <label class="field"><span>Type</span>
        <select name="type"><option>congé</option><option>maladie</option><option>sans solde</option></select>
      </label>
      <button class="btn btn-primary" style="width:100%;margin-top:8px" type="submit">Envoyer la demande</button>
    </form>
    <button class="btn btn-ghost" style="width:100%;margin-top:8px" data-close>Annuler</button>
  `);
}

/* ------------------------------------------------------------------ */
/* Actions                                                             */
/* ------------------------------------------------------------------ */
function toast(msg) {
  const el = document.getElementById('toast');
  el.textContent = msg; el.classList.add('show');
  clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.remove('show'), 2600);
}

document.addEventListener('click', (ev) => {
  // clic sur le fond de la feuille uniquement (pas sur son contenu)
  if (ev.target.hasAttribute('data-overlay')) { closeSheet(); return; }

  const el = ev.target.closest('[data-route],[data-week],[data-sortie],[data-accept],[data-refuse],[data-valid],[data-refuseconge],[data-newleave],[data-close],[data-reset]');
  if (!el) return;

  if (el.dataset.route) { S.route = el.dataset.route; S.sheet = null; document.getElementById('sheet-root').innerHTML = ''; render(); window.scrollTo({ top: 0 }); return; }
  if (el.dataset.week) { S.weekOffset += Number(el.dataset.week); render(); return; }
  if (el.dataset.sortie) { openSortie(el.dataset.sortie); return; }
  if (el.hasAttribute('data-close')) { closeSheet(); return; }

  if (el.dataset.accept) {
    const d = get(S.demandes, el.dataset.accept); d.statut = 'acceptee';
    closeSheet(); toast('Acceptée · Billetweb envoie le lien de paiement'); render(); return;
  }
  if (el.dataset.refuse) {
    const d = get(S.demandes, el.dataset.refuse); d.statut = 'refusee';
    toast('Demande refusée · client notifié'); render(); return;
  }
  if (el.dataset.valid) {
    const c = get(S.conges, el.dataset.valid); c.statut = 'valide';
    toast('Congé validé · planning mis à jour'); render(); return;
  }
  if (el.dataset.refuseconge) {
    const c = get(S.conges, el.dataset.refuseconge); c.statut = 'refuse';
    toast('Congé refusé'); render(); return;
  }
  if (el.dataset.newleave) { openLeaveForm(); return; }
  if (el.dataset.reset !== undefined) { S = initState(); toast('Démo réinitialisée'); render(); return; }
});

/* Délégation spécifique aux boutons de la feuille (ajout / retrait d'équipier) */
document.addEventListener('click', (ev) => {
  const add = ev.target.closest('[data-add]');
  const del = ev.target.closest('[data-del]');
  if (!add && !del) return;
  const id = S.currentSheetSortie;
  if (!id) return;
  const s = get(S.sorties, id);
  if (add) {
    const empId = add.dataset.add;
    if (!isLeave(empId, s.date) && !isBusy(empId, s.date, s.id) && !s.equipe.includes(empId)) {
      s.equipe.push(empId);
      toast('Équipier ajouté');
    }
  }
  if (del) { s.equipe = s.equipe.filter((x) => x !== del.dataset.del); toast('Équipier retiré'); }
  openSortie(id);
  render();
});

document.addEventListener('submit', (ev) => {
  if (ev.target.id !== 'leave-form') return;
  ev.preventDefault();
  const f = new FormData(ev.target);
  const debut = f.get('debut'), fin = f.get('fin');
  if (fin < debut) { toast('La date de fin précède le début'); return; }
  S.conges.push({ id: `c${Date.now()}`, employeId: S.moi, debut, fin, type: f.get('type'), statut: 'demande' });
  closeSheet(); toast('Demande envoyée à la gérante'); render();
});

document.getElementById('role').addEventListener('change', (ev) => {
  S.role = ev.target.value;
  if (S.role === 'employe') S.route = 'moi';
  render();
});

/* ------------------------------------------------------------------ */
/* Render                                                              */
/* ------------------------------------------------------------------ */
function render() {
  document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('is-active', t.dataset.route === S.route));
  const dot = document.getElementById('dot-demande');
  if (dot) dot.classList.toggle('on', S.role === 'gerante' && S.demandes.some((d) => d.statut === 'nouvelle'));
  document.getElementById('view').innerHTML =
    S.route === 'today' ? viewToday()
    : S.route === 'week' ? viewWeek()
    : S.route === 'demandes' ? viewDemandes()
    : S.route === 'equipe' ? viewEquipe()
    : viewMoi();
}

/* mémorise la sortie ouverte pour les boutons de la feuille */
const _openSortie = openSortie;
openSortie = function (id) { S.currentSheetSortie = id; _openSortie(id); };
const _close = closeSheet;
closeSheet = function () { S.currentSheetSortie = null; _close(); };

render();
