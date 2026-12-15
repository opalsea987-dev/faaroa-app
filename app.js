/* Faaroa — planning (v0.2, branché sur Supabase) — 08/12/2026
   Pas de build. supabase-js est vendorisé dans vendor/supabase.js.
   Toutes les règles d'accès vivent dans Postgres (RLS + contraintes) :
   le client ne fait que lire/écrire et afficher. */

const cfg = window.FAAROA_CONFIG;
const sb = window.supabase.createClient(cfg.url, cfg.key);

/* ------------------------------------------------------------------ */
/* État                                                                */
/* ------------------------------------------------------------------ */
let S = {
  session: null, profil: null,
  route: 'today', role: 'gerante', moi: null,
  mode: 'week', weekOffset: 0, monthOffset: 0,
  bateaux: [], employes: [], types: [], sorties: [], conges: [], demandes: [],
  currentSheetSortie: null,
};

/* ------------------------------------------------------------------ */
/* Utils                                                               */
/* ------------------------------------------------------------------ */
const pad = (n) => String(n).padStart(2, '0');
const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parse = (s) => new Date(`${s}T00:00:00`);
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
// Tout est affiché en heure de Tahiti, quelle que soit la timezone de l'appareil
// (un téléphone réglé sur un autre fuseau décalait sinon les horaires de la journée).
const TZ = 'Pacific/Tahiti';
const isoOf = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
const todayStr = isoOf(new Date());
const today = parse(todayStr);
const monday = addDays(today, -((today.getDay() + 6) % 7));
const day = (n) => iso(addDays(today, n));
const isTodayDate = (date) => date === iso(today);

/* Mois : grille lundi → dimanche, semaines entières, mois adjacents grisés. */
const monthStart = (off) => { const d = new Date(today); d.setDate(1); d.setMonth(d.getMonth() + off); return d; };
const monthDays = (off) => {
  const first = monthStart(off); const out = [];
  for (let d = new Date(first); d.getMonth() === first.getMonth(); d = addDays(d, 1)) out.push(iso(d));
  return out;
};
const monthCells = (off) => {
  const first = monthStart(off);
  const start = addDays(first, -((first.getDay() + 6) % 7));
  const cells = Array.from({ length: 42 }, (_, i) => {
    const d = addDays(start, i);
    return { date: iso(d), inMonth: d.getMonth() === first.getMonth() };
  });
  while (cells.length > 35 && cells.slice(-7).every((c) => !c.inMonth)) cells.length -= 7;
  return cells;
};
const monthLabel = (off) => monthStart(off).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });

const fmtLong = (s) => parse(s).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
const fmtShort = (s) => parse(s).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' });
const fmtDay = (s) => parse(s).toLocaleDateString('fr-FR', { weekday: 'long' });
const fmtNum = (s) => parse(s).getDate();
const fmtTime = (t) => new Date(t).toLocaleTimeString('fr-FR', { timeZone: TZ, hour: '2-digit', minute: '2-digit' }).replace(':', 'h');
const eur = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' });
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const leaveType = (t) => ({ conge: 'Congé', maladie: 'Maladie', sans_solde: 'Sans solde' }[t] || t);
const leaveStatut = (s) => ({ demande: 'en attente', valide: 'validé', refuse: 'refusé' }[s] || s);

const el = (id) => document.getElementById(id);
const lsGet = (k) => { try { return localStorage.getItem(k); } catch (_) { return null; } };
const lsSet = (k, v) => { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch (_) {} };
S.mode = lsGet('faaroa.mode') === 'month' ? 'month' : 'week';
const get = (arr, id) => arr.find((x) => x.id === id);
const typeOf = (s) => get(S.types, s.typeId) || { nom: 'Sortie', court: 'Sortie' };
// Libellés courts à l'écran. La base peut garder le nom complet, on n'affiche
// que l'essentiel sur un téléphone (Tahaa = toujours la journée complète).
const TYPE_ALIASES = {
  'tahaa': 'Tahaa',
  'tahaa journée complète': 'Tahaa',
  'tahaa · journée complète': 'Tahaa',
  'tahaa - journée complète': 'Tahaa'
};
function typeLabel(nom) {
  const cle = String(nom || '').toLowerCase().replace(/\s+/g, ' ').trim();
  return TYPE_ALIASES[cle] || String(nom || '');
}
const boatOf = (s) => get(S.bateaux, s.bateauId) || { nom: '—', capacite: 0 };
const empOf = (id) => get(S.employes, id);
const dateOf = (s) => isoOf(new Date(s.debut));
const sortiesOf = (date) => S.sorties.filter((s) => dateOf(s) === date && s.statut !== 'annulee');
const sortieOf = (date, batId) => sortiesOf(date).find((s) => s.bateauId === batId);
const crewIds = (s) => s.equipe || [];
const isLeave = (empId, date) => S.conges.some((c) => c.employeId === empId && c.statut === 'valide' && date >= c.debut && date <= c.fin);
const isBusy = (empId, date, exceptId) => sortiesOf(date).some((s) => s.id !== exceptId && crewIds(s).includes(empId));
const availableOn = (date, exceptId) => S.employes.filter((e) => !isLeave(e.id, date) && !isBusy(e.id, date, exceptId));
const missing = (s) => {
  const t = typeOf(s);
  const min = Number(t && t.equipage_min) || 2;
  return Math.max(0, min - crewIds(s).length);
};

function avatar(e, extra = '') {
  if (!e) return '';
  return `<span class="avatar" style="background:${e.couleur || '#54707f'}" title="${esc(e.nom)}">${esc((e.nom || '?').replace('Employé ', 'E').slice(0, 3))}</span>`;
}

function frError(msg) {
  const m = String(msg || '');
  if (/conge valide/i.test(m)) return 'Cet employé est en congé sur ce créneau.';
  if (/conflicting key|exclusion|chevauchement/i.test(m)) return 'Cet employé est déjà affecté sur ce créneau.';
  if (/duplicate key/i.test(m)) return 'Cet employé est déjà sur cette sortie.';
  if (/row-level security|permission denied/i.test(m)) return 'Action non autorisée.';
  if (/Invalid login credentials/i.test(m)) return 'E-mail ou mot de passe incorrect.';
  if (/Email not confirmed/i.test(m)) return 'Adresse e-mail non confirmée.';
  return m;
}

/* ------------------------------------------------------------------ */
/* Installation (PWA)                                                  */
/* ------------------------------------------------------------------ */
let installEvt = null;
const isStandalone = () => window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const installHidden = () => lsGet('faaroa.install.hide') === '1';

window.addEventListener('beforeinstallprompt', (ev) => {
  ev.preventDefault(); installEvt = ev; syncInstall();
});
window.addEventListener('appinstalled', () => {
  installEvt = null; lsSet('faaroa.install.hide', null); syncInstall();
  toast('App installée · retrouvez-la sur votre écran d’accueil');
});

function installBanner() {
  if (isStandalone() || installHidden()) return '';
  return `<div class="install" id="install-banner">
    <div class="install-txt"><strong>Installer l’app</strong><span>Plein écran, sur votre écran d’accueil.</span></div>
    <button class="btn btn-primary btn-sm" data-act="install">Installer</button>
    <button class="install-x" data-act="install-hide" aria-label="Masquer">×</button>
  </div>`;
}

function syncInstall() {
  const b = el('install-banner');
  if (b && (isStandalone() || installHidden())) b.remove();
}

function installHelp() {
  const steps = isIOS()
    ? ['Ouvrez cette page dans <strong>Safari</strong> (pas Chrome).',
       'Touchez <strong>Partager</strong> — le carré avec la flèche vers le haut.',
       'Choisissez <strong>« Sur l’écran d’accueil »</strong>, puis <strong>Ajouter</strong>.']
    : ['Ouvrez le menu du navigateur (<strong>⋮</strong> en haut à droite).',
       'Touchez <strong>« Installer l’application »</strong> ou <strong>« Ajouter à l’écran d’accueil »</strong>.',
       'Confirmez avec <strong>Installer</strong>.'];
  openSheet(`
    <h2>Installer l’app</h2>
    <p class="sub">L’app s’ajoute à votre écran d’accueil comme une application normale. Pas besoin de passer par un store.</p>
    <ol class="steps">${steps.map((s) => `<li>${s}</li>`).join('')}</ol>
    <button class="btn btn-ghost" style="width:100%;margin-top:16px" data-close>J’ai compris</button>`);
}

async function startInstall() {
  if (isStandalone()) { toast('L’app est déjà installée'); return; }
  if (installEvt) {
    installEvt.prompt();
    const { outcome } = await installEvt.userChoice;
    installEvt = null;
    if (outcome === 'accepted') toast('Installation lancée…');
    syncInstall();
    return;
  }
  installHelp();
}

/* ------------------------------------------------------------------ */
/* Notifications push                                                  */
/* ------------------------------------------------------------------ */
let pushOn = false;
const pushSupported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

// La clé VAPID arrive en base64url, PushManager veut des octets.
function b64ToU8(b64) {
  const pad = '='.repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + pad).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

const pushUI = () => (!pushSupported() ? 'unsupported'
  : isIOS() && !isStandalone() ? 'ios'
  : Notification.permission === 'denied' ? 'denied'
  : pushOn ? 'on' : 'off');

async function refreshPushState() {
  pushOn = false;
  if (!pushSupported() || Notification.permission !== 'granted') return;
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    const sub = reg && (await reg.pushManager.getSubscription());
    pushOn = !!sub;
  } catch (_) { pushOn = false; }
}

async function enablePush() {
  if (!pushSupported()) { toast('Ce navigateur ne gère pas les notifications'); return; }
  if (isIOS() && !isStandalone()) { toast('Sur iPhone : ajoutez d’abord l’app à l’écran d’accueil'); return; }
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') { toast('Notifications refusées dans le navigateur'); await refreshPushState(); render(); return; }
  try {
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: b64ToU8(cfg.vapid),
    });
    const j = sub.toJSON();
    const { error } = await sb.from('push_abonnements').upsert({
      auth_id: S.session.user.id, endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth,
    }, { onConflict: 'endpoint' });
    if (error) { toast(frError(error.message)); return; }
    pushOn = true;
    toast('Notifications activées sur cet appareil');
    render();
  } catch (_) { toast('Impossible d’activer les notifications'); }
}

async function disablePush() {
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    const sub = reg && (await reg.pushManager.getSubscription());
    if (sub) {
      const ep = sub.endpoint;
      await sub.unsubscribe();
      await sb.from('push_abonnements').delete().eq('endpoint', ep);
    }
    pushOn = false;
    toast('Notifications désactivées sur cet appareil');
    render();
  } catch (_) { toast('Impossible de désactiver les notifications'); }
}

function pushBlock() {
  const ui = pushUI();
  if (ui === 'unsupported') return '';
  const txt = ui === 'ios'
    ? 'Sur iPhone, il faut d’abord installer l’app : « Partager » → « Sur l’écran d’accueil », puis reviens ici.'
    : ui === 'denied'
      ? 'Les notifications sont bloquées pour Faaroa dans les réglages du navigateur.'
      : ui === 'on'
        ? 'Cet appareil reçoit une alerte à chaque nouvelle demande de réservation.'
        : 'Reçois une alerte à chaque nouvelle demande, même quand l’app est fermée.';
  return `<div class="card" style="margin-top:16px;padding:14px">
    <div class="member-name">🔔 Notifications</div>
    <div class="leave-dates" style="margin:4px 0 10px">${txt}</div>
    ${ui === 'on'
      ? '<button class="btn btn-ghost" style="width:100%" data-pushoff>Désactiver sur cet appareil</button>'
      : ui === 'off'
        ? '<button class="btn btn-primary" style="width:100%" data-pushon>Activer les notifications</button>'
        : ''}
  </div>`;
}

/* ------------------------------------------------------------------ */
/* Données                                                             */
/* ------------------------------------------------------------------ */
async function loadAll() {
  const [b, e, t, so, af, cg, dm] = await Promise.all([
    sb.from('bateaux').select('id,nom,capacite,actif').order('nom'),
    sb.from('equipe').select('id,nom,roles,couleur').order('nom'),
    sb.from('types_sortie').select('id,nom,duree_min,heure_depart,equipage_min').order('nom'),
    sb.from('sorties').select('id,type_id,debut,fin,bateau_id,pax,statut').order('debut'),
    sb.from('affectations').select('id,sortie_id,employe_id,role,actif').eq('actif', true),
    sb.from('conges').select('id,employe_id,debut,fin,type,statut').order('debut'),
    sb.from('demandes').select('id,billetweb_order_id,session_debut,type_nom,pax,montant_eur,client_nom,client_prenom,client_email,client_tel,notes,pax_details,statut,reponse_message,decidee_le,cree_le').order('cree_le', { ascending: false }),
  ]);
  const err = [b, e, t, so, af, cg, dm].map((r) => r.error).find(Boolean);
  if (err) throw err;

  // Un bateau désactivé disparaît de l'app (historique conservé en base).
  S.bateaux = (b.data || []).filter((x) => x.actif !== false);
  S.employes = e.data || [];
  S.types = t.data || [];
  const affBySortie = {};
  (af.data || []).forEach((a) => { (affBySortie[a.sortie_id] ||= []).push({ id: a.id, employeId: a.employe_id, role: a.role }); });

  S.sorties = (so.data || []).map((r) => ({
    id: r.id, typeId: r.type_id, debut: r.debut, fin: r.fin, bateauId: r.bateau_id,
    pax: r.pax ?? 0, statut: r.statut, equipe: (affBySortie[r.id] || []).map((a) => a.employeId),
    aff: affBySortie[r.id] || [],
  }));

  S.conges = (cg.data || []).map((c) => ({
    id: c.id, employeId: c.employe_id, debut: isoOf(new Date(c.debut)), fin: isoOf(new Date(c.fin)),
    type: c.type, statut: c.statut,
  }));

  S.demandes = (dm.data || []).map((d) => ({
    id: d.id, nom: d.client_nom || 'Demande directe', typeNom: d.type_nom || 'Sortie',
    date: d.session_debut ? isoOf(new Date(d.session_debut)) : null,
    pax: d.pax || 1, montant: Number(d.montant_eur) || 0, statut: d.statut,
    prenom: d.client_prenom || '', tel: d.client_tel || '', mail: d.client_email || '',
    notes: d.notes || '', passagers: Array.isArray(d.pax_details) ? d.pax_details : [],
    reponse: d.reponse_message || '', decideeLe: d.decidee_le || null,
    age: d.cree_le ? ageLabel(new Date(d.cree_le)) : '',
  }));
}

function ageLabel(d) {
  const h = Math.floor((Date.now() - d.getTime()) / 3600000);
  if (h < 1) return 'à l’instant';
  if (h < 24) return `il y a ${h} h`;
  const j = Math.floor(h / 24);
  return `il y a ${j} j`;
}

async function refresh() {
  try { await loadAll(); render(); }
  catch (e) { toast(frError(e.message)); }
}

/* ------------------------------------------------------------------ */
/* Authentification                                                    */
/* ------------------------------------------------------------------ */
function showAuth(message = '') {
  el('tabbar').hidden = true;
  el('role-wrap').hidden = true;
  el('logout').hidden = true;
  el('view').innerHTML = `
    <div class="auth">
      <h1 class="page-title">Faaroa</h1>
      <p class="page-sub">Planning des sorties et de l’équipe.</p>
      <form id="auth-form" class="card auth-card">
        <label class="field"><span>E-mail</span><input type="email" name="email" autocomplete="username" required></label>
        <label class="field"><span>Mot de passe</span><input type="password" name="password" autocomplete="current-password" required></label>
        ${message ? `<p class="auth-err">${esc(message)}</p>` : ''}
        <button class="btn btn-primary" type="submit" style="width:100%;margin-top:8px">Se connecter</button>
      </form>
      ${isStandalone() || installHidden() ? '' : '<button class="link-install" data-act="install">Installer l’app sur ce téléphone</button>'}
    </div>`;
  const form = el('auth-form');
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const f = new FormData(form);
    const btn = form.querySelector('button');
    btn.disabled = true; btn.textContent = 'Connexion…';
    const { error } = await sb.auth.signInWithPassword({ email: f.get('email'), password: f.get('password') });
    if (error) { showAuth(frError(error.message)); return; }
    await boot();
  });
}

async function boot() {
  const { data: { session } } = await sb.auth.getSession();
  S.session = session;
  if (!session) { showAuth(); return; }

  const { data: prof, error: perr } = await sb.from('profils').select('*').eq('auth_id', session.user.id).maybeSingle();
  if (perr) { showAuth(frError(perr.message)); return; }
  S.profil = prof;
  S.role = prof?.role === 'gerante' ? 'gerante' : 'employe';

  await loadAll();
  await refreshPushState();
  S.moi = prof?.employe_id || (S.employes[0] ? S.employes[0].id : null);
  if (S.role === 'employe') S.route = 'moi';
  // Lien direct depuis une notification push : ./?tab=demandes
  if (new URLSearchParams(location.search).get('tab') === 'demandes' && S.role === 'gerante') S.route = 'demandes';

  el('tabbar').hidden = false;
  el('logout').hidden = false;
  el('role-wrap').hidden = S.role !== 'gerante';
  render();
}

el('logout').addEventListener('click', async () => { await sb.auth.signOut(); location.reload(); });

/* ------------------------------------------------------------------ */
/* Composants                                                          */
/* ------------------------------------------------------------------ */
function sortieCard(s) {
  const t = typeOf(s); const b = boatOf(s); const manque = missing(s);
  const pax = b.capacite ? `${s.pax}/${b.capacite}` : `${s.pax} pax`;
  return `
    <button class="sortie ${manque ? 'sortie--warn' : ''}" data-sortie="${s.id}">
      <span class="sortie-top">
        <span class="sortie-title">${esc(typeLabel(t.nom))}</span>
        <span class="sortie-time">${fmtTime(s.debut)}–${fmtTime(s.fin)}</span>
      </span>
      <span class="sortie-meta">
        <span class="crew">${crewIds(s).map((id) => avatar(empOf(id))).join('')}</span>
        ${manque ? `<span class="crew-empty">${manque} chauffeur${manque > 1 ? 's' : ''} manquant${manque > 1 ? 's' : ''}</span>` : ''}
        <span class="pax">${pax}</span>
      </span>
    </button>`;
}

function dayCard(date) {
  const isToday = date === day(0);
  const sansBateau = sortiesOf(date).filter((s) => !s.bateauId || !get(S.bateaux, s.bateauId));
  return `
    <section class="day-card card">
      <header class="day-head">
        <span class="day-name">${fmtDay(date)} <span class="day-date">${fmtNum(date)}</span></span>
        ${isToday ? '<span class="pill-today">aujourd’hui</span>' : ''}
      </header>
      ${S.bateaux.map((b) => {
        const s = sortieOf(date, b.id);
        return `<div class="boat-row">
          <div class="boat-name">${esc(b.nom)}</div>
          <div>${s ? sortieCard(s) : '<div class="sortie sortie--empty">Aucune sortie</div>'}</div>
        </div>`;
      }).join('')}
      ${sansBateau.length ? `<div class="boat-row">
          <div class="boat-name">Non affecté</div>
          <div>${sansBateau.map(sortieCard).join('')}</div>
        </div>` : ''}
    </section>`;
}

/* ------------------------------------------------------------------ */
/* Vues                                                                */
/* ------------------------------------------------------------------ */
function viewToday() {
  const t = day(0);
  const list = sortiesOf(t);
  const manques = list.filter((s) => missing(s)).length;
  const demain = sortiesOf(day(1)).length;
  return `
    <h1 class="page-title">${fmtLong(t)}</h1>
    <p class="page-sub">${list.length} sortie${list.length > 1 ? 's' : ''} · ${list.reduce((n, s) => n + s.pax, 0)} passagers
      ${manques ? ` · <strong style="color:var(--alert)">${manques} à compléter</strong>` : ''}</p>
    ${installBanner()}
    ${list.length ? list.map(sortieCard).join('') : '<div class="card" style="padding:18px">Aucune sortie aujourd’hui.</div>'}
    <p class="section-label">Demain</p>
    <div class="card" style="padding:14px">${demain ? `${demain} sortie${demain > 1 ? 's' : ''} prévue${demain > 1 ? 's' : ''}` : 'Rien de prévu'}</div>`;
}

function weekDays() {
  const start = addDays(monday, S.weekOffset * 7);
  return Array.from({ length: 7 }, (_, i) => iso(addDays(start, i)));
}

/* Bascule Semaine / Mois (mémorisée). */
function segSwitch() {
  return `<div class="seg" role="group" aria-label="Période affichée">
    <button class="seg-btn ${S.mode === 'week' ? 'is-on' : ''}" data-mode="week" aria-pressed="${S.mode === 'week'}">Semaine</button>
    <button class="seg-btn ${S.mode === 'month' ? 'is-on' : ''}" data-mode="month" aria-pressed="${S.mode === 'month'}">Mois</button>
  </div>`;
}

function periodNav(label) {
  const step = S.mode === 'week' ? 'data-week' : 'data-month';
  return `<div class="period-nav">
    <button class="nav-btn" ${step}="-1" aria-label="Période précédente">‹</button>
    <span class="period-label">${label}</span>
    <button class="nav-btn" ${step}="1" aria-label="Période suivante">›</button>
  </div>`;
}

function weekLabel() {
  const days = weekDays();
  const a = parse(days[0]).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
  const b = parse(days[6]).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
  return `${a} – ${b}`;
}

/* ---------- grille du mois ---------- */
const WEEKDAYS = ['L', 'M', 'M', 'J', 'V', 'S', 'D'];

function monthHead() {
  return `<div class="month-grid">${WEEKDAYS.map((d) => `<span class="mwd">${d}</span>`).join('')}`;
}

function cellShell(date, inMonth, extra = '') {
  const cls = ['mcell', inMonth ? '' : 'is-out', isTodayDate(date) ? 'is-today' : '', extra].filter(Boolean).join(' ');
  return { cls, attr: `class="${cls}" data-day="${date}"` };
}

/* Gérante : 3 traits = les 3 bateaux, teal = sortie, corail = chauffeurs manquants. */
function monthCellGerante(date, inMonth) {
  const list = sortiesOf(date);
  const pax = list.reduce((n, s) => n + s.pax, 0);
  const warn = list.some((s) => missing(s));
  const pips = S.bateaux.map((b) => {
    const s = sortieOf(date, b.id);
    return `<i class="pip ${s ? (missing(s) ? 'is-warn' : 'is-on') : ''}"></i>`;
  }).join('');
  const { attr } = cellShell(date, inMonth, warn ? 'is-warn' : list.length ? 'has-sortie' : 'is-empty');
  return `<button ${attr} aria-label="${fmtLong(date)}">
    <span class="mnum">${parse(date).getDate()}</span>
    <span class="mpips">${pips}</span>
    ${pax ? `<span class="mpax">${pax}</span>` : ''}
  </button>`;
}

function monthSummary() {
  const days = monthDays(S.monthOffset);
  const list = S.sorties.filter((s) => s.statut !== 'annulee' && days.includes(dateOf(s)));
  const pax = list.reduce((n, s) => n + s.pax, 0);
  const vides = days.filter((d) => !sortiesOf(d).length).length;
  return `${list.length} sortie${list.length > 1 ? 's' : ''} · ${pax} passagers · ${vides} jour${vides > 1 ? 's' : ''} sans sortie`;
}

function monthGridGerante() {
  const cells = monthCells(S.monthOffset);
  return `
    <section class="month-card card">
      <p class="month-sum">${monthSummary()}</p>
      ${monthHead()}${cells.map((c) => monthCellGerante(c.date, c.inMonth)).join('')}</div>
      <div class="legend">
        <span><i class="pip is-on"></i>sortie</span>
        <span><i class="pip"></i>libre</span>
        <span><i class="pip is-warn"></i>à compléter</span>
        <span class="legend-pax">chiffre = passagers</span>
      </div>
    </section>`;
}

function viewWeek() {
  const isMonth = S.mode === 'month';
  const days = weekDays();
  const label = isMonth
    ? monthLabel(S.monthOffset)
    : weekLabel();
  return `
    <div class="page-head"><h1 class="page-title">Planning</h1>${segSwitch()}</div>
    ${periodNav(label)}
    ${isMonth
      ? monthGridGerante()
      : `<div class="days-grid">${days.map(dayCard).join('')}</div>`}`;
}

function dispoFor(date) {
  const libres = S.bateaux.filter((b) => !sortieOf(date, b.id));
  return { libres, dispo: availableOn(date) };
}

function viewDemandes() {
  if (S.role !== 'gerante') return '<h1 class="page-title">Demandes</h1><p class="page-sub">Réservé à la gérante.</p>';
  const nouvelles = S.demandes.filter((d) => d.statut === 'nouvelle');
  const traitees = S.demandes.filter((d) => d.statut !== 'nouvelle');
  const card = (d) => {
    const { libres, dispo } = dispoFor(d.date);
    const ok = d.date && libres.length > 0 && dispo.length >= 2;
    return `
      <article class="card demande demande--tap ${d.statut !== 'nouvelle' ? 'demande--done' : ''}" data-demande="${d.id}">
        <div class="demande-top"><span class="demande-name">${esc(d.nom)}</span><span class="demande-age">${esc(d.age)}</span></div>
        <div class="demande-line">${esc(typeLabel(d.typeNom))}${d.date ? ` · ${fmtShort(d.date)}` : ''}</div>
        <div class="demande-meta"><span>${d.pax} personne${d.pax > 1 ? 's' : ''}</span>${d.montant ? `<span class="demande-price">${eur.format(d.montant)}</span>` : ''}</div>
        ${d.statut === 'nouvelle' ? `
          <div class="dispo ${ok ? '' : 'dispo--ko'}">
            ${ok ? `✓ ${esc(libres[0].nom)} libre · ${dispo.length} chauffeurs disponibles` : '✗ Pas assez de bateau ou de chauffeurs — à arbitrer'}
          </div>
          <div class="actions">
            <button class="btn btn-primary" data-decide="${d.id}:acceptee">Accepter</button>
            <button class="btn btn-danger" data-decide="${d.id}:refusee">Refuser</button>
          </div>`
        : `<div class="dispo">${d.statut === 'acceptee' ? 'Acceptée — lien de paiement en cours d’envoi'
            : d.statut === 'payee' ? 'Payée' : d.statut === 'expiree' ? 'Expirée' : 'Refusée'}</div>
           ${d.reponse ? `<div class="demande-msg">« ${esc(d.reponse)} »</div>` : ''}`}
      </article>`;
  };
  return `
    <h1 class="page-title">Demandes</h1>
    <p class="page-sub">${nouvelles.length} en attente · site et agenda</p>
    ${nouvelles.map(card).join('') || '<div class="card" style="padding:18px">Aucune demande en attente.</div>'}
    ${traitees.length ? `<p class="section-label">Traitées</p>${traitees.map(card).join('')}` : ''}
    ${pushBlock()}`;
}

function viewEquipe() {
  const t = day(0);
  const rows = S.employes.map((e) => {
    const s = sortiesOf(t).find((x) => crewIds(x).includes(e.id));
    const state = isLeave(e.id, t) ? 'En congé' : s ? `En mer · ${boatOf(s).nom}` : '';
    const cls = isLeave(e.id, t) ? 'member-state--off' : s ? 'member-state--sea' : '';
    return `<button class="member member--btn" data-emp="${e.id}">${avatar(e)}
      <div><div class="member-name">${esc(e.nom)}</div><div class="member-role">${(e.roles || []).join(' · ')}</div></div>
      <div class="member-right">${state ? `<div class="member-state ${cls}">${state}</div>` : ''}<span class="member-chev">›</span></div></button>`;
  }).join('');

  const enAttente = S.conges.filter((c) => c.statut === 'demande');
  const conges = enAttente.map((c) => {
    const e = empOf(c.employeId);
    return `<div class="leave-row">
      ${avatar(e)}
      <div><div class="member-name">${esc(e?.nom || '—')}</div>
        <div class="leave-dates">${esc(leaveType(c.type))} · ${fmtShort(c.debut)} → ${fmtShort(c.fin)}</div></div>
      ${S.role === 'gerante' ? `<div class="leave-actions">
        <button class="btn btn-primary" data-valid="${c.id}">Valider</button>
        <button class="btn btn-danger" data-refuseconge="${c.id}">Refuser</button></div>` : ''}
    </div>`;
  }).join('');

  return `
    <h1 class="page-title">Équipe</h1>
    <p class="page-sub">${S.employes.length} employés · ${S.bateaux.length} bateaux</p>
    <div class="card">${rows}</div>
    <p class="section-label">Congés à valider (${enAttente.length})</p>
    <div class="card">${conges || '<div style="padding:14px;color:var(--muted)">Aucune demande.</div>'}</div>`;
}

function shiftRow(s, me) {
  const t = typeOf(s); const b = boatOf(s);
  const mates = crewIds(s).filter((id) => id !== me.id).map(empOf).filter(Boolean);
  return `<div class="shift">
    <div class="shift-date">${fmtShort(dateOf(s))}</div>
    <div class="shift-main">
      <div class="shift-title">${esc(typeLabel(t.nom))} · ${fmtTime(s.debut)}–${fmtTime(s.fin)}</div>
      <div class="shift-sub">${esc(b.nom)}${mates.length ? ` · avec ${mates.map((m) => esc(m.nom)).join(', ')}` : ''}</div>
    </div>
  </div>`;
}

/* Employé : un point = je travaille, une case dorée = congé validé. */
function monthCellMine(me, date, inMonth) {
  const work = sortiesOf(date).some((s) => crewIds(s).includes(me.id));
  const leave = S.conges.some((c) => c.employeId === me.id && c.statut === 'valide' && date >= c.debut && date <= c.fin);
  const pending = !leave && S.conges.some((c) => c.employeId === me.id && c.statut === 'demande' && date >= c.debut && date <= c.fin);
  const { attr } = cellShell(date, inMonth, [work ? 'is-work' : '', leave ? 'is-leave' : '', pending ? 'is-pending' : ''].join(' '));
  return `<button ${attr} aria-label="${fmtLong(date)}">
    <span class="mnum">${parse(date).getDate()}</span>
    <span class="mpips">${work ? '<i class="pip is-on"></i>' : ''}</span>
  </button>`;
}

function myMonthBlock(me) {
  const cells = monthCells(S.monthOffset);
  return `
    <section class="month-card card">
      ${monthHead()}${cells.map((c) => monthCellMine(me, c.date, c.inMonth)).join('')}</div>
      <div class="legend">
        <span><i class="pip is-on"></i>je travaille</span>
        <span><i class="pip is-leave"></i>congé</span>
        <span><i class="pip is-pending"></i>demande</span>
      </div>
    </section>`;
}

function viewMoi() {
  const me = empOf(S.moi);
  if (!me) return '<h1 class="page-title">Mon planning</h1><p class="page-sub">Compte non relié à un employé.</p>';
  const isMonth = S.mode === 'month';
  const days = isMonth ? monthDays(S.monthOffset) : weekDays();
  const mine = S.sorties
    .filter((s) => s.statut !== 'annulee' && crewIds(s).includes(me.id) && days.includes(dateOf(s)))
    .sort((a, b) => a.debut.localeCompare(b.debut));
  const rows = mine.map((s) => shiftRow(s, me)).join('');
  const mesConges = S.conges
    .filter((c) => c.employeId === me.id && c.fin >= days[0] && c.debut <= days[days.length - 1])
    .map((c) =>
      `<div class="leave-row"><div><div class="member-name">${esc(leaveType(c.type))}</div>
        <div class="leave-dates">${fmtShort(c.debut)} → ${fmtShort(c.fin)}</div></div>
        <div class="member-state">${esc(leaveStatut(c.statut))}</div></div>`).join('');

  return `
    <div class="page-head"><h1 class="page-title">Mon planning</h1>${segSwitch()}</div>
    <p class="page-sub">${esc(me.nom)} · ${(me.roles || []).join(' · ')}</p>
    ${periodNav(isMonth ? monthLabel(S.monthOffset) : weekLabel())}
    ${isMonth ? myMonthBlock(me) : ''}
    <div class="card">${rows || `<div style="padding:14px;color:var(--muted)">Aucune sortie ${isMonth ? 'ce mois-ci' : 'cette semaine'}.</div>`}</div>
    ${mesConges ? `<p class="section-label">Mes congés</p><div class="card">${mesConges}</div>` : ''}
    ${pushBlock()}
    ${S.role === 'employe' || !S.profil?.employe_id || S.moi === S.profil.employe_id
      ? '<button class="btn btn-primary" style="margin-top:16px;width:100%" data-newleave>Demander un congé</button>'
      : '<button class="btn btn-ghost" style="margin-top:16px;width:100%" data-moi>Revenir à mon planning</button>'}`;
}

/* ------------------------------------------------------------------ */
/* Feuilles                                                            */
/* ------------------------------------------------------------------ */
function closeSheet() { S.currentSheetSortie = null; el('sheet-root').innerHTML = ''; }

function openSheet(html) {
  el('sheet-root').innerHTML =
    `<div class="overlay" data-overlay><div class="sheet" role="dialog" aria-modal="true">
      <div class="sheet-grip"></div>${html}</div></div>`;
}

function openSortie(id) {
  const s = get(S.sorties, id);
  if (!s) return;
  S.currentSheetSortie = id;
  const t = typeOf(s); const b = boatOf(s); const peutEditer = S.role === 'gerante';
  const dispo = availableOn(dateOf(s), s.id).filter((e) => !crewIds(s).includes(e.id));
  const indispo = S.employes.filter((e) => !crewIds(s).includes(e.id) && !dispo.includes(e));

  const crew = crewIds(s).map((id2) => {
    const e = empOf(id2); if (!e) return '';
    return peutEditer
      ? `<button class="person person-in" data-del="${e.id}">${avatar(e)}
          <span>${esc(e.nom)}<br><small style="color:var(--muted)">${(e.roles || [])[0] || ''}</small></span>
          <span class="person-why">retirer</span></button>`
      : `<div class="person person-in">${avatar(e)}<span>${esc(e.nom)}</span></div>`;
  }).join('');

  const add = dispo.map((e) => `<button class="person" data-add="${e.id}">${avatar(e)}
      <span>${esc(e.nom)}<br><small style="color:var(--muted)">${(e.roles || [])[0] || ''}</small></span>
      <span class="person-why">libre</span></button>`).join('');

  const blocked = indispo.map((e) => {
    const why = isLeave(e.id, dateOf(s)) ? 'en congé' : 'déjà en mer';
    return `<button class="person" disabled>${avatar(e)}<span>${esc(e.nom)}</span><span class="person-why">${why}</span></button>`;
  }).join('');

  openSheet(`
    <h2>${esc(typeLabel(t.nom))}</h2>
    <p class="sub">${fmtLong(dateOf(s))} · ${fmtTime(s.debut)}–${fmtTime(s.fin)} · ${esc(b.nom)} · ${s.pax}/${b.capacite} passagers</p>
    ${missing(s) ? `<div class="dispo dispo--ko">Il manque ${missing(s)} chauffeur${missing(s) > 1 ? 's' : ''} pour partir</div>` : ''}
    <p class="section-label">Chauffeurs (${crewIds(s).length})</p>
    <div class="people">${crew || '<div style="color:var(--muted);font-size:14px">Personne pour l’instant</div>'}</div>
    ${peutEditer ? `<p class="section-label">Ajouter</p>
      <div class="people">${add || '<div style="color:var(--muted);font-size:14px">Personne de disponible</div>'}</div>
      ${blocked ? `<p class="section-label">Indisponibles</p><div class="people">${blocked}</div>` : ''}`
    : '<p class="section-label">Lecture seule</p><div style="color:var(--muted);font-size:14px">Seule la gérante modifie les chauffeurs.</div>'}
    <button class="btn btn-ghost" style="width:100%;margin-top:16px" data-close>Fermer</button>
  `);
}

/* Fiche d'un jour, ouverte depuis la grille du mois. */
function openDay(date) {
  const list = sortiesOf(date);
  const pax = list.reduce((n, s) => n + s.pax, 0);
  const me = empOf(S.moi);
  const leave = me && S.conges.find((c) => c.employeId === me.id && c.statut === 'valide' && date >= c.debut && date <= c.fin);
  openSheet(`
    <h2>${fmtLong(date)}</h2>
    <p class="sub">${list.length ? `${list.length} sortie${list.length > 1 ? 's' : ''} · ${pax} passager${pax > 1 ? 's' : ''}` : 'Aucune sortie'}</p>
    ${leave ? `<div class="dispo dispo--ko">${esc(me.nom)} est en congé (${esc(leaveType(leave.type))})</div>` : ''}
    ${list.length
      ? `<p class="section-label">Bateaux</p><div class="people">${list.map((s) => sortieCard(s)).join('')}</div>`
      : '<p style="color:var(--muted);font-size:14px">Les trois bateaux sont libres.</p>'}
    <button class="btn btn-ghost" style="width:100%;margin-top:16px" data-close>Fermer</button>
  `);
}

/* Fiche détaillée d'une demande de réservation. */
function openDemande(id) {
  const d = get(S.demandes, id);
  if (!d) return;
  const qui = [d.prenom, d.nom].filter(Boolean).join(' ') || 'Demande directe';
  const passagers = d.passagers.length
    ? `<p class="section-label">Passagers (${d.passagers.length})</p>
       <div class="people">${d.passagers.map((p) => `<div class="person"><span>${esc([p.prenom, p.nom].filter(Boolean).join(' ') || 'Passager')}</span><span class="person-why">${esc(p.tarif || '')}</span></div>`).join('')}</div>`
    : '';
  openSheet(`
    <h2>${esc(qui)}</h2>
    <p class="sub">${esc(typeLabel(d.typeNom))}${d.date ? ` · ${fmtLong(d.date)}` : ''}${d.date ? ` · ${fmtTime(d.date)}` : ''}</p>
    <div class="demande-meta" style="margin-bottom:6px">
      <span>${d.pax} personne${d.pax > 1 ? 's' : ''}</span>
      ${d.montant ? `<span class="demande-price">${eur.format(d.montant)}</span>` : ''}
    </div>
    ${d.tel ? `<a class="contact-line" href="tel:${esc(d.tel.replace(/\s/g, ''))}">📞 ${esc(d.tel)}</a>` : ''}
    ${d.mail ? `<a class="contact-line" href="mailto:${esc(d.mail)}">✉️ ${esc(d.mail)}</a>` : ''}
    ${d.notes ? `<p class="section-label">Demandes particulières</p><div class="demande-msg" style="font-style:normal">${esc(d.notes)}</div>` : ''}
    ${passagers}
    ${d.reponse ? `<p class="section-label">Message de la gérante</p><div class="demande-msg">« ${esc(d.reponse)} »</div>` : ''}
    ${d.statut === 'nouvelle' ? `
      <div class="actions" style="margin-top:16px">
        <button class="btn btn-primary" data-decide="${d.id}:acceptee">Accepter</button>
        <button class="btn btn-danger" data-decide="${d.id}:refusee">Refuser</button>
      </div>`
    : `<div class="dispo" style="margin-top:14px">${d.statut === 'acceptee' ? 'Acceptée — lien de paiement en cours d’envoi'
        : d.statut === 'payee' ? 'Payée' : d.statut === 'expiree' ? 'Expirée' : 'Refusée'}</div>`}
    <button class="btn btn-ghost" style="width:100%;margin-top:10px" data-close>Fermer</button>
  `);
}

/* Décision sur une demande : message optionnel pour le client. */
function openDecision(id, statut) {
  const d = get(S.demandes, id);
  if (!d) return;
  const accept = statut === 'acceptee';
  openSheet(`
    <h2>${accept ? 'Accepter' : 'Refuser'} la demande</h2>
    <p class="sub">${esc(d.nom)}${d.date ? ` · ${fmtShort(d.date)}` : ''} · ${d.pax} personne${d.pax > 1 ? 's' : ''}</p>
    ${accept ? '' : `<label class="field"><span>Message au client (optionnel)</span>
      <textarea id="dec-msg" rows="3" placeholder="Motif du refus, autre date possible…">${esc(d.reponse)}</textarea>
    </label>`}
    <button class="btn ${accept ? 'btn-primary' : 'btn-danger'}" style="width:100%" data-confirm="${d.id}:${statut}">
      ${accept ? 'Confirmer l’acceptation' : 'Confirmer le refus'}
    </button>
    <button class="btn btn-ghost" style="width:100%;margin-top:8px" data-close>Annuler</button>
  `);
}

/* Planning d'un employé, ouvert depuis l'onglet Équipe. */
function openMembre(id) {
  const me = empOf(id);
  if (!me) return;
  const from = day(0);
  const to = day(21);
  const list = S.sorties
    .filter((s) => s.statut !== 'annulee' && crewIds(s).includes(me.id))
    .filter((s) => dateOf(s) >= from && dateOf(s) <= to)
    .sort((a, b) => a.debut.localeCompare(b.debut));

  const rows = list.map((s) => {
    const t = typeOf(s); const b = boatOf(s);
    const mates = crewIds(s).filter((x) => x !== me.id).map(empOf).filter(Boolean).map((m) => esc(m.nom));
    return `<div class="shift">
      <div class="shift-date">${fmtShort(dateOf(s))}</div>
      <div class="shift-main">
        <div class="shift-title">${esc(typeLabel(t.nom))} · ${fmtTime(s.debut)}–${fmtTime(s.fin)}</div>
        <div class="shift-sub">${esc(b.nom)}${mates.length ? ` · avec ${mates.join(', ')}` : ''}${s.pax ? ` · ${s.pax} pax` : ''}</div>
      </div>
    </div>`;
  }).join('');

  const conges = S.conges
    .filter((c) => c.employeId === me.id && c.statut !== 'refuse' && c.fin >= from)
    .map((c) => `<div class="leave-row"><div>
      <div class="member-name">${esc(leaveType(c.type))}</div>
      <div class="leave-dates">${fmtShort(c.debut)} → ${fmtShort(c.fin)} · ${esc(leaveStatut(c.statut))}</div>
    </div></div>`).join('');

  openSheet(`
    <h2>${esc(me.nom)}</h2>
    <p class="sub">${(me.roles || []).join(' · ') || 'Chauffeur'} · ${list.length} sortie${list.length > 1 ? 's' : ''} sur 3 semaines</p>
    ${list.length
      ? `<p class="section-label">Prochaines sorties</p><div class="card">${rows}</div>`
      : '<div class="dispo">Aucune sortie sur les 3 prochaines semaines.</div>'}
    ${conges ? `<p class="section-label">Congés</p><div class="card">${conges}</div>` : ''}
    ${S.role === 'gerante' ? `<button class="btn btn-primary" style="width:100%;margin-top:16px" data-planmoi="${me.id}">Voir son planning complet</button>` : ''}
    <button class="btn btn-ghost" style="width:100%;margin-top:8px" data-close>Fermer</button>`);
}

function openLeaveForm() {
  openSheet(`
    <h2>Demander un congé</h2>
    <p class="sub">La demande part chez la gérante pour validation.</p>
    <form id="leave-form">
      <label class="field"><span>Du</span><input type="date" name="debut" required value="${day(7)}"></label>
      <label class="field"><span>Au</span><input type="date" name="fin" required value="${day(8)}"></label>
      <label class="field"><span>Type</span>
        <select name="type"><option value="conge">Congé</option><option value="maladie">Maladie</option><option value="sans_solde">Sans solde</option></select>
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
  const t = el('toast');
  t.textContent = msg; t.classList.add('show');
  clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('show'), 2800);
}

async function addCrew(sortieId, empId) {
  const e = empOf(empId);
  const { error } = await sb.from('affectations').insert({
    sortie_id: sortieId, employe_id: empId,
    role: (e && e.roles && e.roles[0]) || 'chauffeur',
  });
  if (error) { toast(frError(error.message)); return false; }
  toast('Chauffeur ajouté');
  return true;
}

async function delCrew(sortieId, empId) {
  const { error } = await sb.from('affectations').delete().eq('sortie_id', sortieId).eq('employe_id', empId);
  if (error) { toast(frError(error.message)); return false; }
  toast('Chauffeur retiré');
  return true;
}

document.addEventListener('click', async (ev) => {
  if (ev.target.hasAttribute('data-overlay')) { closeSheet(); return; }

  const actBtn = ev.target.closest('[data-act]');
  if (actBtn) {
    if (actBtn.dataset.act === 'install') { startInstall(); return; }
    if (actBtn.dataset.act === 'install-hide') {
      lsSet('faaroa.install.hide', '1');
      actBtn.closest('.install')?.remove();
      return;
    }
  }

  const addBtn = ev.target.closest('[data-add]');
  const delBtn = ev.target.closest('[data-del]');
  if ((addBtn || delBtn) && S.currentSheetSortie) {
    const id = S.currentSheetSortie;
    const ok = addBtn ? await addCrew(id, addBtn.dataset.add) : await delCrew(id, delBtn.dataset.del);
    if (ok) { await refresh(); openSortie(id); }
    return;
  }

  const elm = ev.target.closest('[data-route],[data-week],[data-month],[data-mode],[data-day],[data-sortie],[data-emp],[data-planmoi],[data-decide],[data-confirm],[data-demande],[data-valid],[data-refuseconge],[data-newleave],[data-moi],[data-pushon],[data-pushoff],[data-close]');
  if (!elm) return;

  if (elm.hasAttribute('data-pushon')) { await enablePush(); return; }
  if (elm.hasAttribute('data-pushoff')) { await disablePush(); return; }

  if (elm.dataset.route) { S.route = elm.dataset.route; closeSheet(); render(); window.scrollTo({ top: 0 }); return; }
  if (elm.dataset.mode) { S.mode = elm.dataset.mode; lsSet('faaroa.mode', S.mode); render(); return; }
  if (elm.dataset.week) { S.weekOffset += Number(elm.dataset.week); render(); return; }
  if (elm.dataset.month) { S.monthOffset += Number(elm.dataset.month); render(); return; }
  if (elm.dataset.day) { openDay(elm.dataset.day); return; }
  if (elm.dataset.emp) { openMembre(elm.dataset.emp); return; }
  if (elm.dataset.planmoi) {
    S.moi = elm.dataset.planmoi; S.route = 'moi'; closeSheet(); render();
    window.scrollTo({ top: 0 }); return;
  }
  if (elm.dataset.sortie) { openSortie(elm.dataset.sortie); return; }
  if (elm.hasAttribute('data-close')) { closeSheet(); return; }
  if (elm.hasAttribute('data-moi')) { S.moi = S.profil?.employe_id || S.moi; render(); window.scrollTo({ top: 0 }); return; }

  if (elm.dataset.demande) { openDemande(elm.dataset.demande); return; }
  if (elm.dataset.decide) {
    const [id, statut] = elm.dataset.decide.split(':');
    openDecision(id, statut); return;
  }
  if (elm.dataset.confirm) {
    const [id, statut] = elm.dataset.confirm.split(':');
    const msg = (el('dec-msg')?.value || '').trim();
    const { error } = await sb.from('demandes').update({
      statut, reponse_message: msg || null, decidee_le: new Date().toISOString(), notifiee_le: null,
    }).eq('id', id);
    if (error) { toast(frError(error.message)); return; }
    closeSheet();
    toast(statut === 'acceptee' ? 'Acceptation enregistrée · le lien de paiement suivra' : 'Refus enregistré');
    await refresh(); return;
  }
  if (elm.dataset.valid) {
    const { error } = await sb.from('conges').update({ statut: 'valide', decide_le: new Date().toISOString() }).eq('id', elm.dataset.valid);
    if (error) { toast(frError(error.message)); return; }
    toast('Congé validé · planning mis à jour'); await refresh(); return;
  }
  if (elm.dataset.refuseconge) {
    const { error } = await sb.from('conges').update({ statut: 'refuse', decide_le: new Date().toISOString() }).eq('id', elm.dataset.refuseconge);
    if (error) { toast(frError(error.message)); return; }
    toast('Congé refusé'); await refresh(); return;
  }
  if (elm.dataset.newleave) { openLeaveForm(); return; }
});

document.addEventListener('submit', async (ev) => {
  if (ev.target.id !== 'leave-form') return;
  ev.preventDefault();
  const f = new FormData(ev.target);
  const debut = f.get('debut'), fin = f.get('fin');
  if (fin < debut) { toast('La date de fin précède le début'); return; }
  const { error } = await sb.from('conges').insert({
    employe_id: S.moi,
    debut: new Date(`${debut}T00:00:00`).toISOString(),
    fin: new Date(`${fin}T23:59:59`).toISOString(),
    type: f.get('type'), statut: 'demande',
  });
  if (error) { toast(frError(error.message)); return; }
  closeSheet(); toast('Demande envoyée à la gérante'); await refresh();
});

el('role').addEventListener('change', (ev) => {
  S.role = ev.target.value;
  if (S.role === 'employe') { S.route = 'moi'; S.moi = S.employes[0]?.id || S.moi; }
  else S.moi = S.profil?.employe_id || S.moi;
  render();
});

/* ------------------------------------------------------------------ */
/* Render                                                              */
/* ------------------------------------------------------------------ */
function render() {
  document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('is-active', t.dataset.route === S.route));
  const dot = el('dot-demande');
  if (dot) dot.classList.toggle('on', S.role === 'gerante' && S.demandes.some((d) => d.statut === 'nouvelle'));

  el('view').innerHTML =
    S.route === 'today' ? viewToday()
    : S.route === 'week' ? viewWeek()
    : S.route === 'demandes' ? viewDemandes()
    : S.route === 'equipe' ? viewEquipe()
    : viewMoi();
}

boot();
