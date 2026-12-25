'use strict';

const CLE = 'monMarche.v1';
const $ = (id) => document.getElementById(id);
const arrondi = (n, d = 2) => Math.round((n + Number.EPSILON) * 10 ** d) / 10 ** d;
const nombre = (n) => n.toLocaleString('fr-FR', { maximumFractionDigits: 3 });
const argent = (n) => arrondi(n).toLocaleString('fr-FR', { maximumFractionDigits: 2 }) + ' Ar';
const cleProduit = (nom) => nom.trim().replace(/\s+/g, ' ').toLowerCase();
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const dateFr = (s) => s.split('-').reverse().join('/');
const TYPES = { achat: 'Achat', vente: 'Vente', depense: 'Dépense' };

let donnees = { capital: 0, operations: [] };
let periode = 'jour';
let lectureImpossible = false;

function afficherMessage(texte, erreur = false) {
  const m = $('message');
  m.textContent = texte;
  m.className = erreur ? 'erreur' : '';
  m.hidden = false;
  window.scrollTo(0, 0);
}

function dateValide(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(s + 'T12:00:00');
  return !isNaN(d) && iso(d) === s;
}

function donneesValides(d) {
  const positif = (n) => Number.isFinite(n) && n > 0;
  return !!d && Number.isFinite(d.capital) && d.capital >= 0 && Array.isArray(d.operations) &&
    d.operations.every((o) => o && typeof o.id === 'string' && Object.hasOwn(TYPES, o.type) &&
      typeof o.nom === 'string' && o.nom.trim() && dateValide(o.date) && positif(o.montant) &&
      (o.type === 'depense' || (positif(o.qte) && positif(o.prix)))) &&
    !calculer(d.operations).erreur;
}

/* Rejoue les opérations par date (puis ordre de saisie) : coût moyen pondéré. */
function calculer(operations) {
  const stock = new Map();
  const couts = new Map();
  const triees = [...operations].sort((a, b) => a.date.localeCompare(b.date));
  for (const o of triees) {
    if (o.type === 'depense') continue;
    const cle = cleProduit(o.nom);
    const p = stock.get(cle) || { nom: o.nom, qte: 0, valeur: 0 };
    if (o.type === 'achat') {
      p.qte = arrondi(p.qte + o.qte, 3);
      p.valeur += o.montant;
    } else {
      if (o.qte > p.qte) {
        return { stock, couts, erreur: `Stock insuffisant pour « ${o.nom} » le ${dateFr(o.date)} : ${nombre(p.qte)} disponible.` };
      }
      const cout = o.qte * (p.valeur / p.qte);
      couts.set(o.id, cout);
      p.qte = arrondi(p.qte - o.qte, 3);
      p.valeur = p.qte === 0 ? 0 : p.valeur - cout;
    }
    stock.set(cle, p);
  }
  return { stock, couts, erreur: null };
}

function charger() {
  try {
    const texte = localStorage.getItem(CLE);
    if (texte === null) return;
    const lues = JSON.parse(texte);
    if (!donneesValides(lues)) throw new Error('données invalides');
    donnees = lues;
    lectureImpossible = false;
  } catch (e) {
    lectureImpossible = true;
    afficherMessage('Impossible de lire les données enregistrées. Rien ne sera écrasé. Restaurez une sauvegarde JSON.', true);
  }
}

/* N'applique le changement que s'il est réellement enregistré. */
function enregistrer(nouvelles, forcer = false) {
  if (lectureImpossible && !forcer) {
    afficherMessage('Enregistrement bloqué : restaurez d’abord une sauvegarde JSON.', true);
    return false;
  }
  try {
    localStorage.setItem(CLE, JSON.stringify(nouvelles));
  } catch (e) {
    afficherMessage('Échec de l’enregistrement : stockage plein ou désactivé.', true);
    return false;
  }
  donnees = nouvelles;
  lectureImpossible = false;
  actualiser();
  return true;
}

function bornes() {
  const d = new Date(($('reference').value || iso(new Date())) + 'T12:00:00');
  const debut = new Date(d);
  const fin = new Date(d);
  if (periode === 'semaine') {
    debut.setDate(d.getDate() - ((d.getDay() + 6) % 7));
    fin.setTime(debut.getTime());
    fin.setDate(debut.getDate() + 6);
  } else if (periode === 'mois') {
    debut.setDate(1);
    fin.setMonth(d.getMonth() + 1, 0);
  }
  return [iso(debut), iso(fin)];
}

function totaux(operations) {
  const t = { achat: 0, vente: 0, depense: 0 };
  operations.forEach((o) => { t[o.type] += o.montant; });
  return t;
}

function montant(id, valeur) {
  $(id).textContent = argent(valeur);
  $(id).classList.toggle('negatif', arrondi(valeur) < 0);
}

function ligne(corps, valeurs) {
  const tr = corps.insertRow();
  valeurs.forEach((v) => { tr.insertCell().textContent = v; });
  return tr;
}

function ligneVide(corps, colonnes, texte) {
  const td = corps.insertRow().insertCell();
  td.colSpan = colonnes;
  td.textContent = texte;
}

function actualiser() {
  const ops = donnees.operations;
  const [debut, fin] = bornes();
  const dansPeriode = ops.filter((o) => o.date >= debut && o.date <= fin);
  const jusquaFin = ops.filter((o) => o.date <= fin);
  const global = calculer(ops);
  const p = totaux(dansPeriode);
  const cumul = totaux(jusquaFin);
  const cout = dansPeriode.reduce((s, o) => s + (global.couts.get(o.id) || 0), 0);
  let valeurStock = 0;
  calculer(jusquaFin).stock.forEach((x) => { valeurStock += x.valeur; });

  $('libellePeriode').textContent = debut === fin ? `Le ${dateFr(debut)}` : `Du ${dateFr(debut)} au ${dateFr(fin)}`;
  montant('kVentes', p.vente);
  montant('kAchats', p.achat);
  montant('kDepenses', p.depense);
  montant('kCout', cout);
  montant('kBrut', p.vente - cout);
  montant('kNet', p.vente - cout - p.depense);
  montant('kStock', valeurStock);
  montant('kCaisse', donnees.capital + cumul.vente - cumul.achat - cumul.depense);

  const t = totaux(ops);
  montant('cCapital', donnees.capital);
  montant('cVentes', t.vente);
  montant('cAchats', t.achat);
  montant('cDepenses', t.depense);
  montant('cSolde', donnees.capital + t.vente - t.achat - t.depense);
  if (document.activeElement !== $('capital')) $('capital').value = donnees.capital;

  const corpsStock = $('corpsStock');
  corpsStock.replaceChildren();
  $('produits').replaceChildren();
  [...global.stock.values()].sort((a, b) => a.nom.localeCompare(b.nom, 'fr')).forEach((x) => {
    ligne(corpsStock, [x.nom, nombre(x.qte), x.qte ? argent(x.valeur / x.qte) : '—', argent(x.valeur)]);
    $('produits').append(new Option(x.nom));
  });
  if (!global.stock.size) ligneVide(corpsStock, 4, 'Aucun produit. Enregistrez un achat pour commencer.');

  const corps = $('corpsHistorique');
  corps.replaceChildren();
  [...ops].reverse().sort((a, b) => b.date.localeCompare(a.date)).forEach((o) => {
    const dep = o.type === 'depense';
    const tr = ligne(corps, [dateFr(o.date), TYPES[o.type], o.nom, dep ? '—' : nombre(o.qte), dep ? '—' : argent(o.prix), argent(o.montant)]);
    const bouton = document.createElement('button');
    bouton.textContent = 'Supprimer';
    bouton.addEventListener('click', () => supprimer(o));
    tr.insertCell().append(bouton);
  });
  if (!ops.length) ligneVide(corps, 7, 'Aucune opération enregistrée.');
  majFormulaire();
}

function majFormulaire() {
  const type = $('type').value;
  const dep = type === 'depense';
  $('champQte').hidden = dep;
  $('quantite').disabled = dep;
  $('quantite').required = !dep;
  $('labelNom').textContent = dep ? 'Motif de la dépense' : 'Nom du produit';
  $('labelPrix').textContent = dep ? 'Montant (Ar)' : `Prix unitaire ${type === 'achat' ? 'd’achat' : 'de vente'} (Ar)`;
  const produit = calculer(donnees.operations).stock.get(cleProduit($('nom').value));
  $('disponible').textContent = type === 'vente' && $('nom').value.trim() ? `Stock disponible : ${nombre(produit ? produit.qte : 0)}` : '';
  const prix = Number($('prix').value) || 0;
  $('total').textContent = argent(dep ? prix : prix * (Number($('quantite').value) || 0));
}

function supprimer(o) {
  if (!confirm(`Supprimer cette opération ?\n${TYPES[o.type]} : ${o.nom} (${argent(o.montant)})`)) return;
  const operations = donnees.operations.filter((x) => x.id !== o.id);
  const { erreur } = calculer(operations);
  if (erreur) return afficherMessage(`Suppression impossible, une vente dépend de cet achat. ${erreur}`, true);
  if (enregistrer({ ...donnees, operations })) afficherMessage('Opération supprimée.');
}

$('formOperation').addEventListener('submit', (e) => {
  e.preventDefault();
  const type = $('type').value;
  let nom = $('nom').value.trim().replace(/\s+/g, ' ');
  const dep = type === 'depense';
  const qte = dep ? 0 : arrondi(Number($('quantite').value), 3);
  const prix = arrondi(Number($('prix').value));
  const date = $('date').value;
  const total = dep ? prix : arrondi(qte * prix);
  if (!nom || !dateValide(date) || !(prix > 0) || !(total > 0) || (!dep && !(qte > 0))) {
    return afficherMessage('Remplissez tous les champs avec des valeurs positives.', true);
  }
  if (date > iso(new Date())) return afficherMessage('La date ne peut pas être dans le futur.', true);
  const existant = dep ? null : calculer(donnees.operations).stock.get(cleProduit(nom));
  if (existant) nom = existant.nom;
  const operation = { id: Date.now().toString(36) + Math.random().toString(36).slice(2), type, nom, qte, prix, montant: total, date };
  const operations = [...donnees.operations, operation];
  const { erreur } = calculer(operations);
  if (erreur) return afficherMessage(erreur, true);
  if (enregistrer({ ...donnees, operations })) {
    $('nom').value = $('quantite').value = $('prix').value = '';
    majFormulaire();
    afficherMessage(`${TYPES[type]} enregistrée : ${argent(total)}.`);
  }
});

$('formCapital').addEventListener('submit', (e) => {
  e.preventDefault();
  const capital = arrondi(Number($('capital').value));
  if (!(capital >= 0)) return afficherMessage('Capital invalide.', true);
  if (enregistrer({ ...donnees, capital })) afficherMessage('Capital initial enregistré.');
});

function telecharger(nom, contenu, type) {
  const url = URL.createObjectURL(new Blob([contenu], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = nom;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

$('exportCsv').addEventListener('click', () => {
  const cellule = (v) => {
    let s = String(v);
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
    return `"${s.replace(/"/g, '""')}"`;
  };
  const decimal = (n) => String(n).replace('.', ',');
  const lignes = [['Date', 'Type', 'Produit ou motif', 'Quantité', 'Prix unitaire (Ar)', 'Montant (Ar)']];
  [...donnees.operations].sort((a, b) => a.date.localeCompare(b.date)).forEach((o) => {
    const dep = o.type === 'depense';
    lignes.push([dateFr(o.date), TYPES[o.type], o.nom, dep ? '' : decimal(o.qte), dep ? '' : decimal(o.prix), decimal(o.montant)]);
  });
  telecharger(`mon-marche-${iso(new Date())}.csv`, '\ufeff' + lignes.map((l) => l.map(cellule).join(';')).join('\r\n'), 'text/csv;charset=utf-8');
});

$('sauvegarder').addEventListener('click', () => {
  if (lectureImpossible) return afficherMessage('Données illisibles : sauvegarde annulée.', true);
  telecharger(`mon-marche-sauvegarde-${iso(new Date())}.json`, JSON.stringify(donnees, null, 2), 'application/json');
});

$('restaurer').addEventListener('click', () => $('fichier').click());
$('fichier').addEventListener('change', async () => {
  const fichier = $('fichier').files[0];
  if (!fichier) return;
  try {
    const lues = JSON.parse(await fichier.text());
    if (!donneesValides(lues)) throw new Error('format');
    if (confirm('Remplacer toutes les données actuelles par cette sauvegarde ?') && enregistrer(lues, true)) {
      afficherMessage('Sauvegarde restaurée.');
    }
  } catch (e) {
    afficherMessage('Ce fichier n’est pas une sauvegarde Mon Marché valide.', true);
  }
  $('fichier').value = '';
});

document.querySelectorAll('[data-vue]').forEach((b) => b.addEventListener('click', () => {
  document.querySelectorAll('[data-vue]').forEach((x) => {
    x.classList.toggle('actif', x === b);
    $(x.dataset.vue).hidden = x !== b;
  });
  $('message').hidden = true;
}));

document.querySelectorAll('[data-periode]').forEach((b) => b.addEventListener('click', () => {
  periode = b.dataset.periode;
  document.querySelectorAll('[data-periode]').forEach((x) => x.classList.toggle('actif', x === b));
  actualiser();
}));

$('reference').addEventListener('change', actualiser);
['type', 'nom', 'quantite', 'prix'].forEach((id) => $(id).addEventListener('input', majFormulaire));
window.addEventListener('storage', () => { charger(); actualiser(); });

$('reference').value = $('date').value = iso(new Date());
$('date').max = iso(new Date());
charger();
actualiser();

/* Application installable et hors connexion */
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js').then(() => navigator.serviceWorker.ready)
    .then(() => { if (!localStorage.getItem('monMarche.pret')) { localStorage.setItem('monMarche.pret', '1'); afficherMessage('Application prête à fonctionner hors ligne.'); } })
    .catch(() => {});
}
navigator.storage?.persist?.();
