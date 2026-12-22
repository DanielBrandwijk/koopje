// Koopje: schermen en navigatie.
import * as api from './api.js';
import { esc, euro, leesGetal, getalTekst, meld, lees, bewaar, plat } from './hulp.js';

const scherm = document.getElementById('scherm');
const tabs = document.getElementById('tabs');
const naarInstellingen = document.getElementById('naarInstellingen');
const vel = document.getElementById('vel');

let producten = lees('producten', []);
let filter = 'alle';
let zoekterm = '';
let installeer = null;
let schermNr = 0;

// Dezelfde indeling als de aanbiedingen, zodat producten straks makkelijk te koppelen zijn.
const CATEGORIEEN = {
  'groente-fruit': 'Groente en fruit', 'zuivel-eieren': 'Zuivel en eieren', vega: 'Vega en plantaardig', kaas: 'Kaas en vleeswaren',
  vlees: 'Vlees en gevogelte', vis: 'Vis', 'brood-bakkerij': 'Brood en bakkerij', maaltijden: 'Verse maaltijden',
  ontbijt: 'Ontbijt en beleg', 'pasta-rijst-wereldkeuken': 'Pasta, rijst en wereldkeuken', 'soepen-conserven-sauzen': 'Soepen, conserven en sauzen',
  'kruiden-specerijen': 'Kruiden en specerijen', 'snoep-koek-chips': 'Snoep, koek en chips', frisdrank: 'Frisdrank en sappen',
  'koffie-thee': 'Koffie en thee', 'bier-wijn-sterke-drank': 'Bier en wijn', diepvries: 'Diepvries', huisdier: 'Huisdieren',
  huishouden: 'Huishouden', 'baby-kind': 'Baby en kind', huidverzorging: 'Huidverzorging', haarverzorging: 'Haarverzorging',
  deodorant: 'Deodorant', mondverzorging: 'Mondverzorging', gezondheid: 'Gezondheid en vitamines', drogisterij: 'Drogisterij', overig: 'Overig'
};
const MERK = { alles: 'Maakt niet uit, ook huismerk', a_merk: 'Alleen A-merken', vast: 'Vast merk' };

// Verpakking: wat je invult en hoe het bewaard wordt (per kg, liter, stuk of wasbeurt).
const INVOER = { stuks: ['stuk', 1], g: ['kg', 1000], kg: ['kg', 1], ml: ['l', 1000], l: ['l', 1], wasbeurten: ['wasbeurt', 1] };
const PER = { stuk: 'stuk', kg: 'kg', l: 'liter', wasbeurt: 'wasbeurt' };
function naarInvoer(h, e) {
  if (h === null || h === undefined) return { aantal: '', invoer: e === 'kg' ? 'g' : e === 'l' ? 'ml' : e === 'wasbeurt' ? 'wasbeurten' : 'stuks' };
  if (e === 'kg') return h < 1 ? { aantal: getalTekst(h * 1000, 1), invoer: 'g' } : { aantal: getalTekst(h, 3), invoer: 'kg' };
  if (e === 'l') return h < 1 ? { aantal: getalTekst(h * 1000, 1), invoer: 'ml' } : { aantal: getalTekst(h, 3), invoer: 'l' };
  return { aantal: getalTekst(h, 3), invoer: e === 'wasbeurt' ? 'wasbeurten' : 'stuks' };
}
function formaat(p) {
  if (!p.hoeveelheid) return '';
  const { aantal, invoer } = naarInvoer(Number(p.hoeveelheid), p.eenheid);
  return `${aantal} ${invoer === 'stuks' && aantal === '1' ? 'stuk' : invoer}`;
}
// Koopprijs leeg = 30% onder de normale prijs.
const koopprijs = (p) => (p.koopprijs !== null && p.koopprijs !== undefined ? Number(p.koopprijs)
  : p.normale_prijs !== null && p.normale_prijs !== undefined ? Math.round(p.normale_prijs * 70) / 100 : null);
const perEenheid = (prijs, p) => (prijs !== null && p.hoeveelheid ? `${euro(prijs / p.hoeveelheid)} per ${PER[p.eenheid]}` : '');

/* ---------- Producten ---------- */
async function laadProducten() {
  try {
    producten = await api.haal('kp_producten', 'select=*&order=naam.asc');
    bewaar('producten', producten);
    bewaar('producten_op', Date.now());
    return null;
  } catch (e) {
    if (e.offline && producten.length) return lees('producten_op');
    throw e;
  }
}

function productRegel(p) {
  const kp = koopprijs(p);
  const sub = [p.variant, p.merk_keuze === 'vast' ? p.merk : p.merk_keuze === 'a_merk' ? 'A-merk' : '', formaat(p)].filter(Boolean).map(esc).join(' · ');
  const labels = [
    p.houdbaar ? '<span class="label">Houdbaar</span>' : '',
    p.normale_prijs === null ? '<span class="label let">Prijs ontbreekt</span>' : '',
    p.actief ? '' : '<span class="label let">Verborgen</span>'
  ].join('');
  return `<button class="product${p.actief ? '' : ' uit'}" data-product="${p.id}">
    <span class="tekst"><b>${p.favoriet ? '<span class="ster" aria-label="Favoriet">★</span> ' : ''}${esc(p.naam)}</b>${sub ? `<small>${sub}</small>` : ''}${labels ? `<span>${labels}</span>` : ''}</span>
    <span class="prijs">${p.normale_prijs !== null ? `<b>${euro(p.normale_prijs)}</b><small class="koop">koop ${euro(kp)}</small>` : ''}</span>
  </button>`;
}

function gefilterd() {
  const z = plat(zoekterm.trim());
  return producten.filter((p) => {
    if (filter === 'verborgen' ? p.actief : !p.actief) return false;
    if (filter === 'favoriet' && !p.favoriet) return false;
    if (filter === 'houdbaar' && !p.houdbaar) return false;
    if (filter === 'zonderprijs' && p.normale_prijs !== null) return false;
    return !z || plat([p.naam, p.variant, p.merk, p.zoekterm, CATEGORIEEN[p.categorie]].join(' ')).includes(z);
  });
}

function tekenLijst() {
  const el = document.getElementById('lijst');
  if (!el) return;
  const rijen = gefilterd();
  if (!producten.length) {
    el.innerHTML = `<div class="kaart vol"><h2>Nog geen producten</h2><p class="klein">Tik op <b>+</b> om jullie eerste vaste product toe te voegen, bijvoorbeeld koffie of luiers.</p></div>`;
    return;
  }
  if (!rijen.length) { el.innerHTML = '<p class="leegte">Niets gevonden.</p>'; return; }
  el.innerHTML = Object.keys(CATEGORIEEN).map((c) => {
    const groep = rijen.filter((p) => p.categorie === c);
    return groep.length ? `<h2 class="groepkop">${CATEGORIEEN[c]}</h2><div class="kaart">${groep.map(productRegel).join('')}</div>` : '';
  }).join('');
}

async function productenScherm() {
  const nr = schermNr;
  if (!producten.length) scherm.innerHTML = '<p class="leegte">Even laden…</p>';
  const oud = await laadProducten();
  if (nr !== schermNr) return;
  const actief = producten.filter((p) => p.actief);
  const knoppen = [['alle', 'Alle'], ['favoriet', 'Favorieten'], ['houdbaar', 'Houdbaar']];
  if (producten.some((p) => p.actief && p.normale_prijs === null)) knoppen.push(['zonderprijs', 'Zonder prijs']);
  if (producten.some((p) => !p.actief)) knoppen.push(['verborgen', 'Verborgen']);
  if (!knoppen.some(([k]) => k === filter)) filter = 'alle';
  scherm.innerHTML = `<div class="kop"><h1>Producten</h1><span class="klein">${actief.length} vast</span></div>
    ${producten.length ? `<div class="zoek"><label class="verborgen" for="zoekveld">Zoeken</label><input id="zoekveld" type="search" placeholder="Zoeken" value="${esc(zoekterm)}" autocomplete="off"></div>
    <div class="filters" role="group" aria-label="Filter">${knoppen.map(([k, l]) => `<button type="button" data-filter="${k}" aria-pressed="${filter === k}">${l}</button>`).join('')}</div>` : ''}
    <div id="lijst"></div>
    ${oud ? `<p class="stand">Geen verbinding. Dit is de stand van ${new Date(oud).toLocaleString('nl-NL', { weekday: 'short', hour: '2-digit', minute: '2-digit' })}.</p>` : ''}
    ${installeer ? '<button class="knop licht breed" data-doe="installeer" style="margin-top:8px">Zet Koopje op je telefoon</button>' : ''}
    <button class="plusknop" data-product="" aria-label="Product toevoegen">+</button>`;
  tekenLijst();
}

/* ---------- Onderblad: product toevoegen of wijzigen ---------- */
const bedragVeld = (n) => (n === null || n === undefined ? '' : Number(n).toFixed(2).replace('.', ','));
function productVel(p) {
  const nieuw = !p;
  p = p || { naam: '', categorie: 'overig', merk_keuze: 'alles', eenheid: 'stuk', actief: true };
  const { aantal, invoer } = naarInvoer(p.hoeveelheid === undefined ? null : p.hoeveelheid, p.eenheid);
  const keuze = (k) => `<label><input type="radio" name="merk_keuze" value="${k}" ${p.merk_keuze === k ? 'checked' : ''}><span>${MERK[k]}</span></label>`;
  vel.innerHTML = `<form data-form="product" data-id="${p.id || ''}" novalidate>
    <h2 id="velKop">${nieuw ? 'Product toevoegen' : 'Product wijzigen'}</h2>
    <label class="veld">Naam<input name="naam" required maxlength="80" value="${esc(p.naam)}" placeholder="Bijvoorbeeld koffiebonen" autocomplete="off"></label>
    <label class="veld">Soort of maat <span class="klein">(mag leeg)</span><input name="variant" maxlength="60" value="${esc(p.variant || '')}" placeholder="Bijvoorbeeld maat 5 of cafeïnevrij" autocomplete="off"></label>
    <label class="veld">Groep<select name="categorie">${Object.entries(CATEGORIEEN).map(([k, l]) => `<option value="${k}" ${p.categorie === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
    <fieldset class="veld"><legend>Merk</legend><div class="keuzes">${keuze('alles')}${keuze('a_merk')}${keuze('vast')}</div></fieldset>
    <label class="veld" id="merkVeld" ${p.merk_keuze === 'vast' ? '' : 'hidden'}>Welk merk?<input name="merk" maxlength="60" value="${esc(p.merk || '')}" placeholder="Bijvoorbeeld Douwe Egberts" autocomplete="off"></label>
    <div class="rij">
      <label class="veld">Verpakking<input name="aantal" inputmode="decimal" value="${esc(aantal)}" placeholder="500" autocomplete="off"></label>
      <label class="veld">Eenheid<select name="invoer">${Object.keys(INVOER).map((k) => `<option value="${k}" ${invoer === k ? 'selected' : ''}>${k}</option>`).join('')}</select></label>
    </div>
    <div class="rij">
      <label class="veld">Normale prijs<input name="normale_prijs" inputmode="decimal" value="${bedragVeld(p.normale_prijs)}" placeholder="€ 0,00" autocomplete="off"></label>
      <label class="veld">Koopprijs<input name="koopprijs" inputmode="decimal" value="${bedragVeld(p.koopprijs)}" placeholder="automatisch" autocomplete="off"></label>
    </div>
    <p class="hint" id="prijsHint"></p>
    <label class="vink"><input type="checkbox" name="favoriet" ${p.favoriet ? 'checked' : ''}><span>Favoriet<small>Je krijgt een bericht als dit in de aanbieding is.</small></span></label>
    <label class="vink"><input type="checkbox" name="houdbaar" ${p.houdbaar ? 'checked' : ''}><span>Lang houdbaar<small>Mag je inslaan als het goedkoop is.</small></span></label>
    <details class="uitklap" ${p.voorraad_max || p.zoekterm || p.notitie || !p.actief ? 'open' : ''}><summary>Meer opties</summary>
      <label class="veld">Hoeveel inslaan, hooguit?<input name="voorraad_max" inputmode="numeric" value="${esc(p.voorraad_max || '')}" placeholder="Bijvoorbeeld 4" autocomplete="off"><small>Bij 1+1 gratis of 3 voor € 5 nooit meer dan dit aantal.</small></label>
      <label class="veld">Zoekwoord voor aanbiedingen<input name="zoekterm" maxlength="80" value="${esc(p.zoekterm || '')}" placeholder="Leeg = de naam" autocomplete="off"><small>Handig als de winkels het anders noemen, bijvoorbeeld 'pampers' in plaats van 'luiers'.</small></label>
      <label class="veld">Notitie<textarea name="notitie" maxlength="500">${esc(p.notitie || '')}</textarea></label>
      ${nieuw ? '' : `<label class="vink"><input type="checkbox" name="verborgen" ${p.actief ? '' : 'checked'}><span>Verbergen<small>Tijdelijk niet nodig. Blijft bewaard.</small></span></label>`}
    </details>
    <p class="foutregel" role="alert"></p>
    <div class="knoppen">
      <button type="button" class="knop licht" data-doe="sluit">Annuleren</button>
      <button class="knop">Opslaan</button>
    </div>
    ${nieuw ? '' : `<button type="button" class="knop gevaar breed" data-doe="wis" style="margin-top:12px">Verwijderen</button>`}
  </form>`;
  vel.showModal();
  werkHintBij();
  if (nieuw) vel.querySelector('[name="naam"]').focus();
}

// Laat zien wat de prijzen per kg, liter of stuk zijn, zodat je eerlijk kunt vergelijken.
function werkHintBij() {
  const f = vel.querySelector('form[data-form="product"]');
  if (!f) return;
  const hint = f.querySelector('#prijsHint');
  const normaal = leesGetal(f.normale_prijs.value);
  const koop = leesGetal(f.koopprijs.value);
  const aantal = leesGetal(f.aantal.value);
  const [eenheid, deler] = INVOER[f.invoer.value];
  const p = { hoeveelheid: aantal > 0 ? aantal / deler : null, eenheid };
  const regels = [];
  if (normaal > 0 && koop === null) regels.push(`Koopprijs automatisch: <b>${euro(Math.round(normaal * 70) / 100)}</b> (30% lager).`);
  if (p.hoeveelheid && normaal > 0) {
    const k = koop !== null && !isNaN(koop) ? koop : Math.round(normaal * 70) / 100;
    regels.push(`Per ${PER[eenheid]}: normaal ${euro(normaal / p.hoeveelheid)}, inslaan onder ${euro(k / p.hoeveelheid)}.`);
  }
  hint.innerHTML = regels.join('<br>');
}

function leesProductFormulier(f) {
  const fout = (tekst, veld) => { if (veld) f[veld].focus(); throw new Error(tekst); };
  const naam = f.naam.value.trim();
  if (!naam) fout('Vul een naam in.', 'naam');
  const merk_keuze = f.merk_keuze.value;
  const merk = f.merk.value.trim();
  if (merk_keuze === 'vast' && !merk) fout('Vul het merk in, of kies een andere merkoptie.', 'merk');
  const aantal = leesGetal(f.aantal.value);
  if (aantal !== null && !(aantal > 0)) fout('De verpakking klopt niet. Vul een getal in, bijvoorbeeld 500.', 'aantal');
  const [eenheid, deler] = INVOER[f.invoer.value];
  const prijs = (veld, naamVeld) => {
    const n = leesGetal(f[veld].value);
    if (n !== null && !(n >= 0 && n < 1000)) fout(`${naamVeld} klopt niet. Vul een bedrag in, bijvoorbeeld 2,49.`, veld);
    return n === null ? null : Math.round(n * 100) / 100;
  };
  const normale_prijs = prijs('normale_prijs', 'De normale prijs');
  const koop = prijs('koopprijs', 'De koopprijs');
  if (koop !== null && normale_prijs !== null && koop > normale_prijs) fout('De koopprijs is hoger dan de normale prijs.', 'koopprijs');
  const max = leesGetal(f.voorraad_max.value);
  if (max !== null && !(Number.isInteger(max) && max >= 1 && max <= 99)) fout('Inslaan: vul een heel aantal in van 1 tot 99.', 'voorraad_max');
  const variant = f.variant.value.trim();
  const id = f.dataset.id;
  if (producten.some((p) => p.id !== id && plat(p.naam) === plat(naam) && plat(p.variant || '') === plat(variant))) {
    fout(`'${naam}${variant ? ' ' + variant : ''}' staat er al in.`, 'naam');
  }
  return {
    naam, variant: variant || null, categorie: f.categorie.value, merk_keuze, merk: merk || null,
    hoeveelheid: aantal === null ? null : Math.round((aantal / deler) * 1000) / 1000, eenheid,
    normale_prijs, koopprijs: koop, voorraad_max: max,
    favoriet: f.favoriet.checked, houdbaar: f.houdbaar.checked,
    zoekterm: f.zoekterm.value.trim() || null, notitie: f.notitie.value.trim() || null,
    actief: f.verborgen ? !f.verborgen.checked : true
  };
}

async function bewaarProduct(f) {
  const rij = leesProductFormulier(f);
  if (f.dataset.id) await api.wijzig('kp_producten', 'id=eq.' + f.dataset.id, rij);
  else await api.voegToe('kp_producten', rij);
}

/* ---------- Instellingen ---------- */
async function instellingenScherm() {
  scherm.innerHTML = `<div class="kop"><h1>Instellingen</h1><a class="knop licht" href="#/">Terug</a></div>
    <section class="kaart vol"><h2>Weergave</h2><p class="klein">Automatisch volgt de instelling van je telefoon.</p>
      <div class="themakeuze" role="group" aria-label="Weergave">${[['', 'Automatisch'], ['licht', 'Licht'], ['donker', 'Donker']].map(([k, l]) => `<button type="button" data-thema="${k}" aria-pressed="${(lees('thema') || '') === k}">${l}</button>`).join('')}</div></section>
    <section class="kaart vol"><h2>Account</h2><p class="klein">${esc(api.mijnMail())}<br>Je wachtwoord wijzig je in Leeshoek: het is hetzelfde account.</p>
      <button class="knop licht" data-doe="uitloggen">Uitloggen</button></section>
    ${installeer ? '<button class="knop breed" data-doe="installeer">Zet Koopje op je telefoon</button>' : ''}
    <p class="stand">Koopje · Daniël Brandwijk</p>`;
}

/* ---------- Buiten de app ---------- */
function buitenScherm(html) {
  tabs.hidden = true;
  naarInstellingen.hidden = true;
  scherm.innerHTML = `<div class="welkom"><img src="icons/icon-192.png" alt="" width="88" height="88">${html}</div>`;
}
function inlogScherm(fout = '') {
  buitenScherm(`<h1>Koopje</h1><p>Onze vaste boodschappen, voor de laagste prijs</p>
    <form class="kaart" data-form="inloggen">
      <label class="veld">E-mailadres<input name="mail" type="email" required autocomplete="username" value="${esc(lees('mail', ''))}"></label>
      <label class="veld">Wachtwoord<input name="wachtwoord" type="password" required autocomplete="current-password"><small>Hetzelfde als in Leeshoek</small></label>
      <p class="foutregel" role="alert">${esc(fout)}</p>
      <button class="knop breed">Inloggen</button>
    </form>`);
}
function geenToegang() {
  buitenScherm(`<h1>Geen toegang</h1><p>Dit account (${esc(api.mijnMail())}) hoort niet bij Koopje.</p>
    <button class="knop licht breed" data-doe="uitloggen">Uitloggen</button>`);
}

/* ---------- Navigatie ---------- */
const PAGINAS = { '': productenScherm, producten: productenScherm, instellingen: instellingenScherm };

async function route() {
  schermNr++;
  if (vel.open) vel.close();
  if (!api.ingelogd()) return inlogScherm();
  const [pagina = ''] = location.hash.replace(/^#\/?/, '').split('/');
  scherm.dataset.pagina = pagina;
  tabs.hidden = true; // tabs komen erbij zodra er meer schermen zijn
  naarInstellingen.hidden = pagina === 'instellingen';
  try {
    await (PAGINAS[pagina] || productenScherm)();
  } catch (e) {
    toonFout(e);
  }
}

function toonFout(e) {
  if (e.uitgelogd) return inlogScherm('Log opnieuw in.');
  scherm.innerHTML = `<div class="kaart vol"><h2>Dit lukte niet</h2><p>${esc(e.message)}</p><button class="knop" data-doe="opnieuw">Opnieuw proberen</button></div>`;
}

async function start() {
  if (!api.ingelogd()) return inlogScherm();
  let lid = lees('lid', false);
  try {
    lid = await api.rpc('kp_ik_lid', {});
    bewaar('lid', lid);
  } catch (e) {
    if (e.uitgelogd) return inlogScherm('Log opnieuw in.');
    if (!e.offline) return toonFout(e);
  }
  if (!lid) return geenToegang();
  await route();
}

/* ---------- Formulieren en knoppen ---------- */
async function verwerkFormulier(f) {
  const knop = f.querySelector('button:not([type="button"])');
  const fout = f.querySelector('.foutregel');
  if (fout) fout.textContent = '';
  knop.disabled = true;
  try {
    if (f.dataset.form === 'inloggen') {
      const mail = f.mail.value.trim();
      await api.inloggen(mail, f.wachtwoord.value);
      bewaar('mail', mail);
      return start();
    }
    if (f.dataset.form === 'product') await bewaarProduct(f);
    vel.close();
    meld('Opgeslagen');
    route();
  } catch (e) {
    if (e.uitgelogd) { vel.close(); return inlogScherm('Log opnieuw in.'); }
    if (e.offline) e.message = 'Geen internetverbinding. Probeer het straks opnieuw.';
    if (fout) fout.textContent = e.message; else meld(e.message, true);
  } finally {
    knop.disabled = false;
  }
}

document.addEventListener('submit', (e) => {
  const f = e.target.closest('form[data-form]');
  if (!f) return;
  e.preventDefault();
  verwerkFormulier(f);
});

document.addEventListener('click', async (e) => {
  const el = e.target.closest('[data-doe],[data-product],[data-filter],[data-thema]');
  if (!el) return;
  try {
    if (el.dataset.filter) { filter = el.dataset.filter; return productenScherm(); }
    if (el.dataset.thema !== undefined) {
      bewaar('thema', el.dataset.thema || null);
      window.zetThema(el.dataset.thema);
      return instellingenScherm();
    }
    if (el.dataset.product !== undefined) return productVel(producten.find((p) => p.id === el.dataset.product));
    const doe = el.dataset.doe;
    if (doe === 'sluit') return vel.close();
    if (doe === 'opnieuw') return start();
    if (doe === 'uitloggen') { await api.uitloggen(); bewaar('lid', null); bewaar('producten', null); producten = []; return inlogScherm(); }
    if (doe === 'installeer' && installeer) { installeer.prompt(); await installeer.userChoice; installeer = null; return route(); }
    if (doe === 'wis') {
      const f = el.closest('form');
      const p = producten.find((x) => x.id === f.dataset.id);
      if (!p || !confirm(`'${p.naam}' verwijderen? Tip: met Verbergen blijft het bewaard.`)) return;
      el.disabled = true;
      try { await api.verwijder('kp_producten', 'id=eq.' + p.id); } finally { el.disabled = false; }
      vel.close();
      meld('Verwijderd');
      return route();
    }
  } catch (err) {
    if (err.uitgelogd) { vel.close(); return inlogScherm('Log opnieuw in.'); }
    meld(err.offline ? 'Geen internetverbinding.' : err.message, true);
  }
});

document.addEventListener('input', (e) => {
  if (e.target.id === 'zoekveld') { zoekterm = e.target.value; tekenLijst(); }
});
vel.addEventListener('input', werkHintBij);
vel.addEventListener('change', (e) => {
  if (e.target.name === 'merk_keuze') {
    const vast = e.target.value === 'vast';
    vel.querySelector('#merkVeld').hidden = !vast;
    if (vast) vel.querySelector('[name="merk"]').focus();
  }
  werkHintBij();
});
vel.addEventListener('click', (e) => { if (e.target === vel) vel.close(); });

// Terug in de app: opnieuw ophalen, want de ander kan iets gewijzigd hebben.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && api.ingelogd() && !vel.open && ['', 'producten'].includes(scherm.dataset.pagina)) route();
});

window.addEventListener('hashchange', route);
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installeer = e; });
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => { /* zonder werkt de app ook */ });

start();
