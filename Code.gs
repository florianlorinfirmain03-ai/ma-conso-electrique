/**
 * ⚡ Ma consommation électrique – application web Google Apps Script (v3)
 *
 * Déploiement : Application Web
 *   - Exécuter en tant que : « Utilisateur accédant à l'application Web »
 *   - Qui a accès : « Tous les utilisateurs disposant d'un compte Google »
 * Seules les personnes avec qui le fichier de données est partagé peuvent lire les données.
 *
 * Données : fichier « conso-electrique-donnees.json » (Google Drive du propriétaire)
 * Factures : dossier « Ma conso – factures »
 */
const NOM_FICHIER = 'conso-electrique-donnees.json';
const NOM_DOSSIER = 'Ma conso – factures';
const FUSEAU = 'Europe/Paris';
const UA = 'MaConsoElectrique-AppsScript/3.0';

/* ============================== Web app ============================== */

function doGet() {
  if (modeApi_()) return ContentService.createTextOutput('API de « Ma consommation électrique » : ouvre l’appli depuis sa page GitHub.');
  return HtmlService.createHtmlOutputFromFile('index')
    .setTitle('Ma consommation électrique')
    .setFaviconUrl('https://fonts.gstatic.com/s/e/notoemoji/latest/26a1/512.png')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

function fichier_(creer) {
  const props = PropertiesService.getScriptProperties();
  const id = props.getProperty('FICHIER_ID');
  if (id) { try { return DriveApp.getFileById(id); } catch (e) { /* plus accessible */ } }
  const it = DriveApp.getFilesByName(NOM_FICHIER);
  if (it.hasNext()) { const f = it.next(); props.setProperty('FICHIER_ID', f.getId()); return f; }
  if (!creer) return null;
  const f = DriveApp.createFile(NOM_FICHIER, '{}', 'application/json');
  props.setProperty('FICHIER_ID', f.getId());
  return f;
}
/* =================== Version plein écran (appli ouverte depuis GitHub) ===================
 * Un 2e projet Apps Script, avec ce même code, sert de « passerelle » pour la page GitHub :
 *   1. Nouveau projet sur script.google.com, colle ce Code.gs (pas besoin du fichier index).
 *   2. Exécute une fois la fonction activerApi (accepte les autorisations).
 *   3. Déployer → Nouveau déploiement → Application Web : Exécuter en tant que « Moi », Accès « Tout le monde ».
 *   4. Exécute la fonction liensAppli : elle écrit tes deux liens d'installation (toi et lecture seule).
 * Chaque lien contient une clé secrète : sans elle, la passerelle refuse tout.
 */
var API_ROLE = null;
function modeApi_() { return PropertiesService.getScriptProperties().getProperty('MODE_API') === '1'; }
function activerApi() {
  const sp = PropertiesService.getScriptProperties();
  sp.setProperty('MODE_API', '1');
  if (!sp.getProperty('CLE_PROPRIO')) sp.setProperty('CLE_PROPRIO', Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '').slice(0, 8));
  if (!sp.getProperty('CLE_LECTURE')) sp.setProperty('CLE_LECTURE', Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '').slice(0, 8));
  const f = fichier_(false);
  Logger.log(f ? 'Passerelle activée. Fichier de données trouvé : ' + f.getName() : 'Attention : fichier de données introuvable dans ce Drive.');
  Logger.log('Étape suivante : Déployer → Nouveau déploiement (Moi / Tout le monde), puis exécute liensAppli.');
}
function liensAppli() {
  const sp = PropertiesService.getScriptProperties(), url = ScriptApp.getService().getUrl() || '';
  const m = url.match(/\/macros\/s\/([^/]+)/);
  if (!m) { Logger.log('Déploie d’abord le projet en Application Web, puis relance liensAppli.'); return; }
  Logger.log('Lien pour toi (tout faire) :  ' + m[1] + '~' + sp.getProperty('CLE_PROPRIO'));
  Logger.log('Lien pour Lisa (lecture seule) :  ' + m[1] + '~' + sp.getProperty('CLE_LECTURE'));
  Logger.log('Sur l’iPhone : ouvre ta page GitHub et colle ton lien dans la case. Ne les publie jamais.');
}
/** Nouvelles clés : les anciens liens ne marchent plus (en cas de lien perdu ou partagé par erreur). */
function changerCles() { const sp = PropertiesService.getScriptProperties(); sp.deleteProperty('CLE_PROPRIO'); sp.deleteProperty('CLE_LECTURE'); activerApi(); liensAppli(); }
function doPost(e) {
  let out;
  try {
    if (!modeApi_()) throw new Error('Passerelle non activée');
    const q = JSON.parse((e && e.postData && e.postData.contents) || '{}'), sp = PropertiesService.getScriptProperties();
    const role = q.cle && q.cle === sp.getProperty('CLE_PROPRIO') ? 'proprio' : q.cle && q.cle === sp.getProperty('CLE_LECTURE') ? 'lecture' : null;
    if (!role) throw new Error('Lien non valide');
    API_ROLE = role;
    const lecture = { lireDonnees: lireDonnees, getContexte: getContexte };
    const ecriture = { ecrireDocs: ecrireDocs, majMeteo: majMeteo, geocoder: geocoder, releverDepuisTirer: releverDepuisTirer };
    const fn = lecture[q.fn] || (role === 'proprio' ? ecriture[q.fn] : null);
    if (!fn) throw new Error(role === 'lecture' ? 'Accès en lecture seule' : 'Action indisponible dans la version plein écran');
    out = { ok: true, r: q.arg === undefined || q.arg === null ? fn() : fn(q.arg) };
  } catch (err) { out = { ok: false, err: String(err && err.message || err) }; }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

function lire_() { const f = fichier_(false); if (!f) return {}; try { return JSON.parse(f.getBlob().getDataAsString('UTF-8') || '{}'); } catch (e) { return {}; } }
function ecrire_(data) { fichier_(true).setContent(JSON.stringify(data)); }
function verrou_(fn) { const l = LockService.getScriptLock(); l.waitLock(20000); try { return fn(); } finally { l.releaseLock(); } }

function emailCourant_() {
  let e = '';
  try { e = Session.getEffectiveUser().getEmail() || ''; } catch (x) { /* rien */ }
  if (!e) { try { e = Session.getActiveUser().getEmail() || ''; } catch (x) { /* rien */ } }
  return e.toLowerCase();
}
/** Peut modifier : le propriétaire ou un éditeur du fichier de données. */
function estProprietaire_() {
  if (API_ROLE) return API_ROLE === 'proprio';
  const f = fichier_(false);
  if (!f) return true;
  const moi = emailCourant_();
  if (moi) {
    try { const o = f.getOwner(); if (o && (o.getEmail() || '').toLowerCase() === moi) return true; } catch (e) { /* Drive partagé */ }
    try { if (f.getEditors().some(function (u) { return (u.getEmail() || '').toLowerCase() === moi; })) return true; } catch (e) { /* rien */ }
  }
  // Repli sans adresse e-mail : on vérifie directement le droit de modifier le fichier (résultat gardé 6 h).
  const cache = CacheService.getUserCache(), cle = 'peutModifier_' + f.getId();
  const memo = cache.get(cle);
  if (memo) return memo === '1';
  let ok = false;
  try { f.setDescription('Données de l’application « Ma consommation électrique »'); ok = true; } catch (e) { ok = false; }
  cache.put(cle, ok ? '1' : '0', 21600);
  return ok;
}
/** À exécuter une fois depuis l’éditeur : déclenche toutes les autorisations et affiche le compte reconnu. */
function autoriser() {
  DriveApp.getRootFolder();
  ScriptApp.getProjectTriggers();
  MailApp.getRemainingDailyQuota();
  UrlFetchApp.getRequest('https://api.open-meteo.com/v1/forecast');
  CacheService.getUserCache();
  Logger.log('Compte reconnu : ' + (emailCourant_() || '(aucun)') + ' · modification autorisée : ' + estProprietaire_());
}

function diagnostic_() {
  const f = fichier_(false), d = { compte: emailCourant_() };
  try { d.active = Session.getActiveUser().getEmail(); } catch (e) { d.active = ''; }
  try { const o = f && f.getOwner(); d.proprietaire = o ? o.getEmail() : '(aucun)'; } catch (e) { d.proprietaire = '(illisible)'; }
  d.fichier = f ? f.getName() + ' (' + f.getId().slice(0, 8) + '…)' : '(introuvable)';
  return d;
}

function getContexte(appareil) {
  const proprio = estProprietaire_();
  const ctx = { role: proprio ? 'proprietaire' : 'lecture', email: API_ROLE ? '' : emailCourant_(), url: API_ROLE ? '' : ScriptApp.getService().getUrl() };
  if (API_ROLE) ctx.api = true;
  // Animation du matin : décidée ici, une fois par jour et par appareil (tel / pc), pour chaque personne
  if (appareil === 'tel' || appareil === 'pc') {
    try {
      const p = PropertiesService.getUserProperties(), k = 'MATIN_' + appareil, j = Utilities.formatDate(new Date(), FUSEAU, 'yyyy-MM-dd');
      ctx.matin = p.getProperty(k) !== j;
      if (ctx.matin) p.setProperty(k, j);
    } catch (e) { ctx.matin = false; }
  }
  if (!proprio && !API_ROLE) ctx.diag = diagnostic_();
  if (proprio) {
    if (!API_ROLE) { try { sauvegardeHebdo_(); } catch (e) { /* la sauvegarde ne doit jamais bloquer l'ouverture */ } }
    if (API_ROLE) { const cfg = lire_().config || {}; ctx.resume = !!(cfg.resume && cfg.resume.actif); ctx.auto = !!cfg.auto; }
    else {
      ctx.resume = ScriptApp.getProjectTriggers().some(function (t) { return t.getHandlerFunction() === 'envoyerResume'; });
      ctx.auto = !!PropertiesService.getUserProperties().getProperty('CONSO_TOKEN');
    }
  }
  return ctx;
}

function lireDonnees() { const f = fichier_(false); return f ? f.getBlob().getDataAsString('UTF-8') : '{}'; }

/** Écrit seulement les documents fournis ({id: valeur} ; null supprime). */
function ecrireDocs(json) {
  if (!estProprietaire_()) throw new Error('Accès en lecture seule');
  const docs = JSON.parse(json);
  return verrou_(function () {
    const data = lire_();
    Object.keys(docs).forEach(function (k) { if (docs[k] === null) delete data[k]; else data[k] = docs[k]; });
    ecrire_(data);
    return true;
  });
}

function dossier_() { const it = DriveApp.getFoldersByName(NOM_DOSSIER); return it.hasNext() ? it.next() : DriveApp.createFolder(NOM_DOSSIER); }
function enregistrerPdf(json) {
  if (!estProprietaire_()) throw new Error('Accès en lecture seule');
  const o = JSON.parse(json);
  const nom = String(o.nom || 'facture.pdf').replace(/[\\/:*?"<>|]/g, '-');
  const blob = Utilities.newBlob(Utilities.base64Decode(o.data), 'application/pdf', /\.pdf$/i.test(nom) ? nom : nom + '.pdf');
  return dossier_().createFile(blob).getUrl();
}

/* ============================== Accès pour une autre personne ============================== */

function inviter(email) {
  if (!estProprietaire_()) throw new Error('Accès en lecture seule');
  email = String(email || '').trim();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Error('Adresse e-mail invalide');
  fichier_(true).addViewer(email);
  dossier_().addViewer(email);
  return ScriptApp.getService().getUrl();
}

/* ============================== Dates ============================== */

const EPOCH = Date.UTC(1899, 11, 30);
function serialOf(y, m, d) { return (Date.UTC(y, m - 1, d) - EPOCH) / 86400000; }
function ymd(s) { const d = new Date(EPOCH + s * 86400000); return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate() }; }
function iso(s) { const t = ymd(s); return t.y + '-' + String(t.m).padStart(2, '0') + '-' + String(t.d).padStart(2, '0'); }
function serialIso(v) { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(v || ''); return m ? serialOf(+m[1], +m[2], +m[3]) : null; }
function dowOf(s) { return (((s + 5) % 7) + 7) % 7; }
function aujourdhui_() { return serialIso(Utilities.formatDate(new Date(), FUSEAU, 'yyyy-MM-dd')); }
function moisCle(s) { const t = ymd(s); return t.y + '-' + String(t.m).padStart(2, '0'); }
function feriesAnnee(y) {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const p = serialOf(y, Math.floor((h + l - 7 * m + 114) / 31), ((h + l - 7 * m + 114) % 31) + 1);
  return [serialOf(y, 1, 1), p + 1, serialOf(y, 5, 1), serialOf(y, 5, 8), p + 39, p + 50, serialOf(y, 7, 14), serialOf(y, 8, 15), serialOf(y, 11, 1), serialOf(y, 11, 11), serialOf(y, 12, 25)];
}

/* ============================== Météo (Open-Meteo, sans clé) ============================== */

function geocoder(ville) {
  const u = 'https://geocoding-api.open-meteo.com/v1/search?count=1&language=fr&format=json&name=' + encodeURIComponent(ville);
  const r = JSON.parse(UrlFetchApp.fetch(u, { muteHttpExceptions: true }).getContentText() || '{}');
  if (!r.results || !r.results.length) throw new Error('Ville introuvable');
  const x = r.results[0];
  return { nom: x.name + (x.admin1 ? ', ' + x.admin1 : ''), lat: x.latitude, lon: x.longitude };
}

function remplirMeteo_(m, url) {
  const r = JSON.parse(UrlFetchApp.fetch(url, { muteHttpExceptions: true }).getContentText() || '{}');
  const d = r.daily; if (!d || !d.time) return;
  d.time.forEach(function (t, i) {
    const mx = d.temperature_2m_max[i], mn = d.temperature_2m_min[i];
    if (mx == null || mn == null) return;
    m.t[t] = [Math.round((mx + mn) / 2 * 10) / 10, mn, mx, d.weather_code ? d.weather_code[i] : null];
  });
}

/** Complète la météo de chaque logement pour les jours de relevés + aujourd'hui et demain. */
function majMeteo_(data) {
  const logs = (data.logements && data.logements.liste) || [];
  const auj = aujourdhui_();
  logs.forEach(function (l) {
    if (l.lat == null || l.lon == null) return;
    const cle = l.id + '__meteo', m = data[cle] && data[cle].lat === l.lat ? data[cle] : { t: {} };
    m.lat = l.lat; m.lon = l.lon; m.ville = l.ville || ''; m.t = m.t || {};
    const jours = [];
    Object.keys(data).forEach(function (k) { if (k.indexOf(l.id + '__m-') === 0) Object.keys((data[k] || {}).jours || {}).forEach(function (s) { jours.push(+s); }); });
    const base = 'latitude=' + l.lat + '&longitude=' + l.lon + '&daily=temperature_2m_max,temperature_2m_min,weather_code&timezone=' + encodeURIComponent(FUSEAU);
    remplirMeteo_(m, 'https://api.open-meteo.com/v1/forecast?' + base + '&past_days=92&forecast_days=2');
    const anciens = jours.filter(function (s) { return s < auj - 90 && !m.t[iso(s)]; }).sort(function (a, b) { return a - b; });
    if (anciens.length) remplirMeteo_(m, 'https://archive-api.open-meteo.com/v1/archive?' + base + '&start_date=' + iso(anciens[0]) + '&end_date=' + iso(anciens[anciens.length - 1]));
    m.maj = new Date().toISOString();
    data[cle] = m;
  });
}
function majMeteo() {
  if (!estProprietaire_()) return false;
  return verrou_(function () { const data = lire_(); majMeteo_(data); ecrire_(data); return true; });
}

/* ============================== Relevés automatiques (Conso API) ============================== */

function enregistrerToken(token) {
  if (!estProprietaire_()) throw new Error('Accès en lecture seule');
  const p = PropertiesService.getUserProperties();
  if (token) p.setProperty('CONSO_TOKEN', String(token).trim()); else p.deleteProperty('CONSO_TOKEN');
  return true;
}
/** Règles Conso API : 2 à 3 appels par jour maximum, sinon blocage de l'adresse IP. */
const CONSO_MAX_JOUR = 3;
function appelConso_(type, prm, deb, fin) {
  const up = PropertiesService.getUserProperties();
  const token = up.getProperty('CONSO_TOKEN');
  if (!token) throw new Error('Aucun token Conso API enregistré');
  const jour = Utilities.formatDate(new Date(), FUSEAU, 'yyyy-MM-dd');
  let j = {}; try { j = JSON.parse(up.getProperty('CONSO_JOURNAL') || '{}'); } catch (e) { j = {}; }
  if (j.jour !== jour) j = { jour: jour, n: 0 };
  if (j.n >= CONSO_MAX_JOUR) throw new Error('Limite de ' + CONSO_MAX_JOUR + ' appels par jour atteinte, pour éviter un blocage par Conso API. Réessaie demain.');
  j.n++; up.setProperty('CONSO_JOURNAL', JSON.stringify(j));
  const u = 'https://conso.boris.sh/api/' + type + '?pointId=' + encodeURIComponent(prm) + '&dateDebut=' + iso(deb) + '&dateFin=' + iso(fin);
  const r = UrlFetchApp.fetch(u, { headers: { Authorization: 'Bearer ' + token, 'User-Agent': UA }, muteHttpExceptions: true });
  const code = r.getResponseCode(), txt = r.getContentText();
  if (code === 403) throw new Error('Conso API refuse les appels venant des serveurs Google (adresse IP bloquée). Reviens à l’import manuel des exports EDF.');
  if (code === 401) throw new Error('Token refusé : vérifie le token et le numéro de PDL, ou refais le consentement sur conso.boris.sh.');
  if (code !== 200) throw new Error('Conso API (' + type + ') a répondu ' + code + ' : ' + txt.slice(0, 160));
  return JSON.parse(txt);
}
/** Parcourt une réponse JSON et en extrait les couples (date, valeur), quel que soit le format exact. */
function extrairePoints_(obj) {
  const pts = []; let unite = '';
  const cleDate = function (k) { return /^(d|date|horodate|dateheure|timestamp|datetime)$/i.test(k); };
  const cleVal = function (k) { return /^(v|value|valeur|val|mesure|valeurmesure)$/i.test(k); };
  (function parcourir(o) {
    if (Array.isArray(o)) { o.forEach(parcourir); return; }
    if (!o || typeof o !== 'object') return;
    let d = null, v = null;
    Object.keys(o).forEach(function (k) {
      const x = o[k];
      if (typeof x === 'string' && /^\d{4}-\d{2}-\d{2}/.test(x) && (cleDate(k) || (d == null && !/debut|fin|start|end/i.test(k)))) { if (d == null || cleDate(k)) d = x; }
      if (cleVal(k) && (typeof x === 'number' || (typeof x === 'string' && /^-?\d+(\.\d+)?$/.test(x)))) v = +x;
      if (/^(unit|unite|unité|unity)$/i.test(k) && typeof x === 'string') unite = x;
      if (x && typeof x === 'object') parcourir(x);
    });
    if (d != null && v != null) pts.push({ d: d, v: v });
  })(obj);
  return { pts: pts, unite: unite };
}
function minutes_(s) { // "2026-10-26T00:30:00+01:00" ou "2026-10-26 00:30:00" -> minutes absolues (heure locale)
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2}))?/.exec(s);
  return m ? serialOf(+m[1], +m[2], +m[3]) * 1440 + (m[4] ? (+m[4]) * 60 + (+m[5]) : 0) : null;
}
function releverAuto_(data, lid, nbJours) {
  const R = data[lid + '__reglages'] || {}, prm = ((R.contrat || {}).prm || '').replace(/\s/g, '');
  if (!prm) throw new Error('Renseigne le numéro de PDL / PRM dans l’onglet Contrat');
  const fin = aujourdhui_(), deb = fin - (nbJours || 7);
  const diag = { jours: 0, points: 0 };
  const jour = function (s) { const c = lid + '__m-' + moisCle(s); data[c] = data[c] || { jours: {} }; data[c].jours[s] = data[c].jours[s] || {}; return data[c].jours[s]; };
  // Totaux journaliers
  const q = extrairePoints_(appelConso_('consommation_quotidienne', prm, deb, fin));
  q.pts.forEach(function (p) {
    const mn = minutes_(p.d); if (mn == null) return;
    const s = Math.floor(mn / 1440); if (s >= fin) return;
    const kwh = /kwh/i.test(q.unite) ? p.v : (/wh/i.test(q.unite) || p.v > 300 ? p.v / 1000 : p.v);
    const o = jour(s); o.k = Math.round(kwh * 1000) / 1000; o.ks = 'Enedis'; diag.jours++;
  });
  // Courbe de charge (7 jours max par appel)
  const debC = Math.max(deb, fin - 7);
  const c = extrairePoints_(appelConso_('courbe_de_charge_consommation', prm, debC, fin));
  if (c.pts.length) {
    const pts = c.pts.map(function (p) { return { m: minutes_(p.d), v: p.v }; }).filter(function (p) { return p.m != null; }).sort(function (a, b) { return a.m - b.m; });
    const debutConvention = pts[0].m === debC * 1440; // un point à 00:00 du premier jour => horodatage de début d'intervalle
    let pas = 30; { const f = {}; let n = 0; for (let i = 1; i < pts.length; i++) { const d = pts[i].m - pts[i - 1].m; if (d > 0 && d <= 60) { f[d] = (f[d] || 0) + 1; if (f[d] > n) { n = f[d]; pas = d; } } } }
    const u = (c.unite || '').toLowerCase(), slots = {};
    pts.forEach(function (p) {
      const debut = debutConvention ? p.m : p.m - pas;
      const e = /kwh/.test(u) ? p.v : /wh/.test(u) ? p.v / 1000 : /kw/.test(u) ? p.v * pas / 60 : p.v * pas / 60 / 1000;
      const k = Math.floor(debut / 30);
      slots[k] = (slots[k] || 0) + e;
    });
    Object.keys(slots).forEach(function (k) {
      const s = Math.floor(k / 48), i = k - s * 48; if (s >= fin) return;
      const o = jour(s); if (!o.c) o.c = new Array(48).fill(null);
      o.c[i] = Math.round(slots[k] * 10000) / 10000; o.cs = 'Enedis (auto)'; diag.points++;
    });
  }
  data.config = data.config || {};
  data.config.auto = { dernier: new Date().toISOString(), jours: diag.jours, points: diag.points, erreur: '' };
  return diag;
}
/** Tirer pour actualiser : relève seulement si aucun appel Conso API n'a encore été fait aujourd'hui (préserve le relevé automatique). */
function releverDepuisTirer() {
  if (!estProprietaire_()) throw new Error('Accès en lecture seule');
  const jour = Utilities.formatDate(new Date(), FUSEAU, 'yyyy-MM-dd');
  let j = {}; try { j = JSON.parse(PropertiesService.getUserProperties().getProperty('CONSO_JOURNAL') || '{}'); } catch (e) { j = {}; }
  if (j.jour === jour && j.n > 0) return { jours: 0, points: 0, saute: true };
  if (!PropertiesService.getUserProperties().getProperty('CONSO_TOKEN')) return { jours: 0, points: 0, saute: true };
  return releverMaintenant(7);
}

/** Copie de sécurité du fichier de données, au plus une fois par semaine ; garde les 8 dernières. */
function sauvegardeHebdo_() {
  const sp = PropertiesService.getScriptProperties(), der = +(sp.getProperty('SAUVEGARDE_DER') || 0);
  if (Date.now() - der < 7 * 86400000) return;
  const f = fichier_(false); if (!f) return;
  const it = DriveApp.getFoldersByName('Ma conso – sauvegardes'), dos = it.hasNext() ? it.next() : DriveApp.createFolder('Ma conso – sauvegardes');
  f.makeCopy('Sauvegarde ' + Utilities.formatDate(new Date(), FUSEAU, 'yyyy-MM-dd') + ' – ' + f.getName(), dos);
  sp.setProperty('SAUVEGARDE_DER', String(Date.now()));
  const copies = []; const fi = dos.getFiles(); while (fi.hasNext()) copies.push(fi.next());
  copies.sort(function (a, b) { return b.getDateCreated() - a.getDateCreated(); });
  copies.slice(8).forEach(function (c) { c.setTrashed(true); });
}

function releverMaintenant(nbJours) {
  if (!estProprietaire_()) throw new Error('Accès en lecture seule');
  return verrou_(function () {
    const data = lire_(), lid = (data.logements || {}).actif || 'L1';
    try { const d = releverAuto_(data, lid, Math.min(nbJours || 7, 7)); try { majMeteo_(data); } catch (e) {} ecrire_(data); return d; }
    catch (e) { data.config = data.config || {}; data.config.auto = { dernier: new Date().toISOString(), erreur: e.message }; ecrire_(data); throw e; }
  });
}
/** Diagnostic : ce que renvoie Conso API, sans rien enregistrer. */
function testerReleve() {
  const data = lire_(), lid = (data.logements || {}).actif || 'L1', R = data[lid + '__reglages'] || {}, prm = ((R.contrat || {}).prm || '').replace(/\s/g, '');
  if (!prm) throw new Error('Renseigne le numéro de PDL / PRM dans l’onglet Contrat');
  const fin = aujourdhui_(), out = {};
  [['courbe_de_charge_consommation', 2]].forEach(function (t) {
    try { const r = appelConso_(t[0], prm, fin - t[1], fin), x = extrairePoints_(r); out[t[0]] = { ok: true, points: x.pts.length, unite: x.unite, premier: x.pts[0] || null, extrait: JSON.stringify(r).slice(0, 400) }; }
    catch (e) { out[t[0]] = { ok: false, erreur: e.message }; }
  });
  return JSON.stringify(out);
}

/* ============================== Calculs pour le résumé ============================== */

function tempsMin_(t) { const m = /^(\d{1,2}):(\d{2})/.exec(t || ''); return m ? (+m[1]) * 60 + (+m[2]) : null; }
function calculer_(data, lid) {
  const R = data[lid + '__reglages'] || {};
  const pl = (R.plages || []).map(function (p) { const s = tempsMin_(p[0]); let e = tempsMin_(p[1]); if (e === 0) e = 1440; return s == null || e == null ? null : [s, e]; }).filter(Boolean);
  const hc = function (min) { return pl.some(function (p) { return p[0] < p[1] ? (min >= p[0] && min < p[1]) : (min >= p[0] || min < p[1]); }); };
  const tarifs = (R.tarifs || []).map(function (t) { return { s: serialIso(t.debut), hpS: +t.hpS || 0, hcS: +t.hcS || 0, hpW: +t.hpW || 0, hcW: +t.hcW || 0, abo: +t.abo || 0 }; })
    .filter(function (t) { return t.s != null; }).sort(function (a, b) { return a.s - b.s; });
  const tarif = function (s) { let t = tarifs[0] || { hpS: 0, hcS: 0, hpW: 0, hcW: 0, abo: 0 }; tarifs.forEach(function (r) { if (r.s <= s) t = r; }); return t; };
  const cache = {}, ferie = function (s) { const y = ymd(s).y; if (!cache[y]) cache[y] = feriesAnnee(y); return cache[y].indexOf(s) >= 0; };
  const meteo = (data[lid + '__meteo'] || {}).t || {};
  const jours = [];
  Object.keys(data).filter(function (k) { return k.indexOf(lid + '__m-') === 0; }).forEach(function (k) {
    const js = (data[k] || {}).jours || {};
    Object.keys(js).forEach(function (sk) {
      const s = +sk, o = js[sk], we = dowOf(s) >= 5 || (R.feriesWE !== false && ferie(s));
      let tot = 0, h = 0, n = 0;
      if (o.c) o.c.forEach(function (v, i) { if (v != null) { n++; tot += v; if (hc(i * 30)) h += v; } });
      if (n < 46) { if (o.k == null) return; const r = tot > 0 ? h / tot : 0.5; tot = o.k; h = tot * r; }
      else if (o.k != null && /^Enedis/.test(o.ks || '') && Math.abs(o.k - tot) / o.k > 0.01) { const r = h / tot; tot = o.k; h = tot * r; }
      const t = tarif(s), e = h * (we ? t.hcW : t.hcS) + (tot - h) * (we ? t.hpW : t.hpS) + t.abo * 12 / 365;
      jours.push({ s: s, kwh: tot, hc: h, e: e, c: n >= 46 ? o.c : null, t: meteo[iso(s)] || null });
    });
  });
  jours.sort(function (a, b) { return a.s - b.s; });
  return { jours: jours, R: R, meteo: meteo, tarif: tarif, estHC: hc, plages: pl, weekEnd: function (s) { return dowOf(s) >= 5 || (R.feriesWE !== false && ferie(s)); } };
}

/* ============================== Résumé du matin ============================== */

function installerResume(json) {
  if (!estProprietaire_()) throw new Error('Accès en lecture seule');
  const cfg = JSON.parse(json || '{}');
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'envoyerResume') ScriptApp.deleteTrigger(t); });
  verrou_(function () { const data = lire_(); data.config = data.config || {}; data.config.resume = { actif: !!cfg.actif, destinataires: cfg.destinataires || [] }; ecrire_(data); });
  if (cfg.actif) ScriptApp.newTrigger('envoyerResume').timeBased().everyDays(1).atHour(8).nearMinute(0).inTimezone(FUSEAU).create();
  return true;
}
function envoyerResumeTest() { if (!estProprietaire_()) throw new Error('Accès en lecture seule'); envoyerResume(true); return true; }

/**
 * Envoi du matin. Pas de nouveau relevé depuis le dernier mail : rien n'est envoyé,
 * sauf un court rappel (une seule fois) quand les données ont 3 jours de retard.
 */
function envoyerResume(force) {
  force = force === true;
  const data = verrou_(function () {
    const d = lire_(), lid = (d.logements || {}).actif || 'L1';
    const dejaHier = Object.keys(d).some(function (k) { return k.indexOf(lid + '__m-') === 0 && (d[k].jours || {})[aujourdhui_() - 1] && (d[k].jours[aujourdhui_() - 1].c || d[k].jours[aujourdhui_() - 1].k != null); });
    if (PropertiesService.getUserProperties().getProperty('CONSO_TOKEN') && !dejaHier) {
      try { releverAuto_(d, lid, 7); } catch (e) { d.config = d.config || {}; d.config.auto = { dernier: new Date().toISOString(), erreur: e.message }; }
    }
    try { majMeteo_(d); } catch (e) { /* météo facultative */ }
    ecrire_(d);
    return d;
  });
  const cfg = (data.config && data.config.resume) || {};
  const dest = (cfg.destinataires && cfg.destinataires.length) ? cfg.destinataires : [Session.getEffectiveUser().getEmail()];
  const lid = (data.logements || {}).actif || 'L1';
  const J = calculer_(data, lid).jours, dernier = J.length ? J[J.length - 1].s : null, auj = aujourdhui_();
  const props = PropertiesService.getScriptProperties(), dejaEnvoye = +(props.getProperty('RESUME_DERNIER_JOUR') || 0), rappelFait = props.getProperty('RESUME_RAPPEL') === String(dernier);

  if (!force && dernier != null && dernier <= dejaEnvoye) {
    if (auj - dernier >= 3 && !rappelFait) {
      MailApp.sendEmail({ to: dest.join(','), subject: '⚡ Pense à importer tes relevés', name: 'Ma conso électrique', htmlBody: rappelHtml_(dernier, auj) });
      props.setProperty('RESUME_RAPPEL', String(dernier));
    }
    return;
  }
  const r = construireEmail_(data, lid);
  MailApp.sendEmail({ to: dest.join(','), subject: r.sujet, htmlBody: r.html, name: 'Ma conso électrique' });
  if (dernier != null && !force) { props.setProperty('RESUME_DERNIER_JOUR', String(dernier)); props.deleteProperty('RESUME_RAPPEL'); }
}

function rappelHtml_(dernier, auj) {
  const url = ScriptApp.getService().getUrl();
  return '<div style="background:#F2F2F4;padding:22px 12px;font-family:-apple-system,BlinkMacSystemFont,\'Segoe UI\',Roboto,Arial,sans-serif"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;margin:0 auto">' +
    '<tr><td style="background:#FFFFFF;border:1px solid #E3E3E8;border-radius:18px;padding:22px;font-size:15px;line-height:1.5;color:#18181B">' +
    '<span style="display:inline-block;width:10px;height:10px;border-radius:50%;background:#D9822B;border:3px solid #D9822B33;vertical-align:1px"></span>&nbsp; Tes derniers relevés datent du <b>' + jourTxt_(dernier) + '</b>, il y a ' + (auj - dernier) + ' jours. Importe ton dernier export EDF pour retrouver ton résumé du matin.' +
    '<div style="font-size:13px;color:#62636B;margin-top:8px">Tu ne recevras pas d’autre mail d’ici là.</div></td></tr>' +
    '<tr><td style="padding:18px 0 0;text-align:center"><a href="' + url + '" style="display:inline-block;background:#18181B;color:#fff;text-decoration:none;font-weight:700;font-size:14px;padding:12px 24px;border-radius:999px">Importer mes relevés</a></td></tr></table></div>';
}

function eur_(x) { return (Math.round(x * 100) / 100).toFixed(2).replace('.', ',') + ' €'; }
function kwh_(x) { return (x >= 100 ? Math.round(x) : Math.round(x * 10) / 10).toString().replace('.', ',') + ' kWh'; }
const JOURS_L = ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche'];
const MOIS_L = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
function jourTxt_(s) { const t = ymd(s); return JOURS_L[dowOf(s)] + ' ' + t.d + ' ' + MOIS_L[t.m - 1]; }
function emojiMeteo_(c) { if (c == null) return ''; if (c === 0) return '☀️'; if (c <= 2) return '🌤️'; if (c === 3) return '☁️'; if (c <= 48) return '🌫️'; if (c <= 67) return '🌧️'; if (c <= 77) return '❄️'; if (c <= 82) return '🌦️'; return '⛈️'; }
function couleur_(t) {
  const R = [[0, [27, 42, 72]], [0.1, [47, 78, 140]], [0.3, [94, 134, 230]], [0.5, [242, 165, 65]], [0.75, [226, 99, 30]], [1, [255, 233, 200]]];
  t = Math.max(0, Math.min(1, t));
  for (let i = 1; i < R.length; i++) if (t <= R[i][0]) { const a = R[i - 1], b = R[i], k = (t - a[0]) / (b[0] - a[0]); return 'rgb(' + [0, 1, 2].map(function (c) { return Math.round(a[1][c] + (b[1][c] - a[1][c]) * k); }).join(',') + ')'; }
  return 'rgb(255,233,200)';
}

function construireEmail_(data, lid, urlApp) {
  const C = calculer_(data, lid), J = C.jours, R = C.R, auj = aujourdhui_();
  const url = urlApp || ScriptApp.getService().getUrl();
  const enc = function (x) { return String(x).replace(/&/g, '&amp;').replace(/</g, '&lt;'); };
  const st = { fond: '#F2F2F4', carte: '#FFFFFF', encre: '#18181B', doux: '#62636B', trait: '#E3E3E8', barre: '#DCDCE3', hier: '#2B59C3', vert: '#3F8F2A', orange: '#D9822B', rouge: '#D9480F', accent: '#EE8A3C' };
  const pers = ((R.profil || {}).personnes || []).filter(function (p) { return p.nom; }).map(function (p) { return enc(p.nom); });
  const heure = +Utilities.formatDate(new Date(), FUSEAU, 'H');
  const titre = (heure >= 18 ? 'Bonsoir' : 'Bonjour') + (pers.length ? ' ' + pers.join(' et ') : '');
  const point = function (c) { return '<span style="display:inline-block;width:10px;height:10px;border-radius:50%;background:' + c + ';border:3px solid ' + c + '33;vertical-align:1px"></span>'; };
  let corps = '', sujet = '⚡ Ta conso';

  if (!J.length) {
    corps = '<div style="font-size:15px;color:' + st.encre + '">Pas encore de relevés. Importe un export EDF ou Enedis dans l’application.</div>';
  } else {
    const hier = J[J.length - 1], frais = hier.s >= auj - 1;
    const r30 = J.filter(function (j) { return j.s > hier.s - 30 && j.s < hier.s; });
    const moy = r30.length ? r30.reduce(function (a, j) { return a + j.kwh; }, 0) / r30.length : null, ratio = moy ? hier.kwh / moy : 1;
    const v = ratio <= 1.05 ? { p: '🟢', c: st.vert, t: ratio <= 0.9 ? 'Sous ta moyenne' : 'Dans ta moyenne' } : ratio <= 1.3 ? { p: '🟠', c: st.orange, t: 'Un peu au-dessus de ta moyenne' } : { p: '🔴', c: st.rouge, t: 'Au-dessus de ta moyenne' };
    const quand = frais ? 'Hier' : 'Le ' + ymd(hier.s).d + ' ' + MOIS_L[ymd(hier.s).m - 1];

    // La journée
    corps += '<div style="font-size:13px;color:' + st.doux + '">' + quand + '</div>' +
      '<div style="font-size:40px;font-weight:800;letter-spacing:-1px;color:' + st.encre + ';line-height:1.1;margin:4px 0 8px">' + eur_(hier.e).replace(' €', '') + '<span style="font-size:18px;color:' + st.doux + ';font-weight:600;letter-spacing:0"> €</span></div>' +
      '<div style="font-size:13.5px;color:' + st.doux + '">' + kwh_(hier.kwh) + ' &nbsp;·&nbsp; ' +
      '<span style="display:inline-block;background:' + v.c + '14;color:' + v.c + ';border-radius:999px;padding:3px 10px;font-weight:700;font-size:12.5px">' + point(v.c) + '&nbsp; ' + v.t + '</span></div>';

    // Les 7 derniers jours, en barres arrondies
    const sept = []; for (let s = hier.s - 6; s <= hier.s; s++) sept.push(J.filter(function (j) { return j.s === s; })[0] || { s: s, e: null });
    const mx = Math.max.apply(null, sept.map(function (j) { return j.e || 0; })) || 1, H = 100;
    corps += '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:22px;table-layout:fixed"><tr>' + sept.map(function (j) {
      const dern = j.s === hier.s, h = j.e == null ? 0 : Math.max(6, Math.round(j.e / mx * H));
      return '<td valign="bottom" align="center" style="height:' + (H + 22) + 'px;padding:0 4px">' +
        (j.e == null ? '<div style="font-size:11px;color:' + st.doux + '">–</div>' : '<div style="font-size:11px;color:' + (dern ? st.hier : st.doux) + ';font-weight:' + (dern ? '700' : '400') + ';margin-bottom:5px;white-space:nowrap">' + eur_(j.e).replace(' €', '') + '</div>' +
        '<div style="width:100%;max-width:30px;height:' + h + 'px;background:' + (dern ? st.hier : st.barre) + ';border-radius:8px;margin:0 auto"></div>') + '</td>';
    }).join('') + '</tr><tr>' + sept.map(function (j) {
      const dern = j.s === hier.s;
      return '<td align="center" style="padding-top:8px;font-size:11.5px;color:' + (dern ? st.encre : st.doux) + ';font-weight:' + (dern ? '700' : '400') + '">' + JOURS_L[dowOf(j.s)].slice(0, 3) + '<br>' + ymd(j.s).d + '</td>';
    }).join('') + '</tr></table>' +
      '<div style="font-size:12px;color:' + st.doux + ';margin-top:10px;text-align:center">Coût par jour, abonnement compris · semaine : <b style="color:' + st.encre + '">' + eur_(sept.reduce(function (a, j) { return a + (j.e || 0); }, 0)) + '</b></div>';

    // Le mois, avec la jauge du budget
    const t = ymd(hier.s), finM = serialOf(t.y, t.m + 1, 1) - 1, debM = serialOf(t.y, t.m, 1);
    const cumul = J.filter(function (j) { return j.s >= debM && j.s <= hier.s; }).reduce(function (a, j) { return a + j.e; }, 0);
    const rec = J.slice(-14), moyE = rec.reduce(function (a, j) { return a + j.e; }, 0) / rec.length, proj = cumul + moyE * (finM - hier.s);
    const budget = +R.budget || 0, depasse = budget && proj > budget;
    corps += '<div style="border-top:1px solid ' + st.trait + ';margin-top:18px;padding-top:16px">' +
      '<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td style="font-size:14px;color:' + st.doux + '">' + MOIS_L[t.m - 1].replace(/^./, function (c) { return c.toUpperCase(); }) + '</td>' +
      '<td align="right" style="font-size:15px;color:' + st.encre + '"><b style="color:' + (depasse ? st.rouge : st.encre) + '">' + Math.round(proj) + ' €</b><span style="color:' + st.doux + '"> prévus' + (budget ? ' sur ' + Math.round(budget) + ' €' : '') + '</span></td></tr></table>';
    if (budget) {
      const p = Math.max(2, Math.min(100, Math.round(proj / budget * 100)));
      corps += '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:10px;background:' + st.barre + ';border-radius:99px"><tr><td style="height:8px;width:' + p + '%;background:' + (depasse ? st.rouge : st.vert) + ';border-radius:99px"></td><td></td></tr></table>';
    }
    corps += '</div>';

    if (!frais) corps += '<div style="font-size:12.5px;color:' + st.orange + ';margin-top:12px">Les relevés d’hier ne sont pas encore arrivés. ' + ((data.config && data.config.auto && data.config.auto.erreur) ? enc(data.config.auto.erreur) : 'Pense à importer ton dernier export.') + '</div>';
    sujet = v.p + ' ' + quand + ' : ' + eur_(hier.e) + ' · ' + MOIS_L[t.m - 1] + ' : ' + Math.round(proj) + ' € prévus';
  }

  const entete = '<table role="presentation" cellpadding="0" cellspacing="0"><tr>' +
    '<td style="width:44px;height:44px;background:' + st.accent + ';border-radius:13px;text-align:center;font-size:22px;line-height:44px">⚡</td>' +
    '<td style="padding-left:12px"><div style="font-size:20px;font-weight:800;color:' + st.encre + ';line-height:1.2">' + titre + '</div>' +
    '<div style="font-size:13px;color:' + st.doux + ';margin-top:2px">' + jourTxt_(auj).replace(/^./, function (c) { return c.toUpperCase(); }) + '</div></td></tr></table>';
  const html = '<div style="background:' + st.fond + ';padding:22px 12px;font-family:-apple-system,BlinkMacSystemFont,\'Segoe UI\',Roboto,Arial,sans-serif"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;margin:0 auto">' +
    '<tr><td style="padding:0 4px 16px">' + entete + '</td></tr>' +
    '<tr><td style="background:' + st.carte + ';border:1px solid ' + st.trait + ';border-radius:18px;padding:22px">' + corps + '</td></tr>' +
    '<tr><td style="padding:18px 0 0;text-align:center"><a href="' + url + '" style="display:inline-block;background:' + st.encre + ';color:#fff;text-decoration:none;font-weight:700;font-size:14px;padding:12px 24px;border-radius:999px">Ouvrir mon application</a></td></tr>' +
    '<tr><td style="padding:14px 4px 0;font-size:11px;color:' + st.doux + ';text-align:center">Pour arrêter ce mail : onglet Profil, Résumé du matin.</td></tr></table></div>';
  return { sujet: sujet, html: html };
}
