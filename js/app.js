// Koopje: schermen en navigatie.
import * as api from './api.js';
import * as live from './live.js';
import * as meldingen from './meldingen.js';
import * as kk from './kinderen.js';
import * as kl from './kleding.js';
import * as bn from './bonnen.js';
import * as ap from './apparaten.js';
import * as tc from './techniek.js';
import * as pz from './prijzen.js';
import * as sz from './seizoen.js';
import { esc, euro, leesGetal, getalTekst, meld, lees, bewaar, plat, kanDicteren, dicteer, stopDicteren } from './hulp.js';

const scherm = document.getElementById('scherm');
const tabs = document.getElementById('tabs');
const naarInstellingen = document.getElementById('naarInstellingen');
const naarBonnen = document.getElementById('naarBonnen');
const onderdelen = document.getElementById('onderdelen');
const kkCtx = { scherm, get vel() { return vel; }, nr: () => schermNr, seizoen: () => sz.blok(), seizoenLaad: () => sz.laad() };
const vel = document.getElementById('vel');

let gedeeldWacht = null; // gedeelde link die wacht op de keuze Techniek of Kinderkleding
let producten = lees('producten', []);
let kandidaten = lees('kandidaten', []);
let eigenActies = lees('eigenActies', []);
let kaarten = lees('kaarten', ['Bonuskaart', 'Jumbo']);
let ophaallog = lees('ophaallog', []);
let koppelFilter = 'voorstel';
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

/* ---------- Gegevens ---------- */
// Haalt producten, aanbiedingen-kandidaten en het ophaallogboek tegelijk op.
// Zonder verbinding: de laatst bewaarde stand (geeft dan het tijdstip daarvan terug).
async function laadAlles() {
  try {
    let inst;
    [producten, kandidaten, ophaallog, eigenActies, inst] = await Promise.all([
      api.haal('kp_producten', 'select=*&order=naam.asc'),
      api.rpc('kp_kandidaten', { alleen_goed: false }),
      api.haal('kp_ophaallog', 'select=winkel,begon,klaar,aantal,fout&order=begon.desc&limit=40'),
      api.haal('kp_eigen_acties', 'select=*&geldig_tot=gte.' + vandaag() + '&order=geldig_tot.asc'),
      api.haal('kp_instellingen', 'select=sleutel,waarde')
    ]);
    const k = inst.find((r) => r.sleutel === 'kaarten');
    if (k && Array.isArray(k.waarde)) kaarten = k.waarde;
    bewaar('producten', producten);
    bewaar('kandidaten', kandidaten);
    bewaar('ophaallog', ophaallog);
    bewaar('eigenActies', eigenActies);
    bewaar('kaarten', kaarten);
    bewaar('producten_op', Date.now());
    return null;
  } catch (e) {
    if (e.offline && producten.length) return lees('producten_op');
    throw e;
  }
}

/* ---------- Aanbiedingen ---------- */
const WINKEL = { albert_heijn: 'AH', jumbo: 'Jumbo', dirk: 'Dirk', aldi: 'Aldi' };
const WINKEL_LANG = { albert_heijn: 'Albert Heijn', jumbo: 'Jumbo', dirk: 'Dirk', aldi: 'Aldi' };
const BRON = '<p class="bron">Aanbiedingen via <a href="https://www.prijsprofeet.nl" target="_blank" rel="noopener">PrijsProfeet</a></p>';
const vandaag = () => new Date().toLocaleDateString('sv-SE');
const datumKort = (d) => new Date(d + 'T12:00').toLocaleDateString('nl-NL', { weekday: 'short', day: 'numeric', month: 'short' });
const tijdstip = (t) => new Date(t).toLocaleString('nl-NL', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const loopt = (a) => a.status === 'active' && (!a.geldig_van || a.geldig_van <= vandaag());

// Actie met klantenkaart: alleen meetellen als jullie die kaart hebben.
const kaartOk = (a) => !a.kaart || kaarten.some((k) => a.kaart.toLowerCase().includes(k.toLowerCase()));
const kaartLabel = (a) => (a.kaart && !kaartOk(a) ? `<span class="label let">Alleen met ${esc(a.kaart)}</span>` : '');

// Eigen actie (bijvoorbeeld Bonusbox) omzetten naar dezelfde vorm als een aanbieding.
function eigenAlsAanbieding(e) {
  const p = producten.find((x) => x.id === e.product_id);
  if (!p) return null;
  const h = p.hoeveelheid ? Number(p.hoeveelheid) : null;
  const kp = koopprijs(p);
  const prijs = Number(e.prijs);
  const deel = (n) => (n === null ? null : h ? n / h : n);
  const pe = deel(prijs);
  const nm = p.normale_prijs !== null ? deel(Number(p.normale_prijs)) : null;
  const ko = kp !== null ? deel(kp) : null;
  return {
    product_id: p.id, aanbieding: 'eigen:' + e.id, basis_id: 'eigen:' + e.id, winkel: e.winkel, naam: p.naam + (p.variant ? ' ' + p.variant : ''),
    afbeelding: null, link: null, per_stuk: prijs, aantal_nodig: e.aantal_nodig, actie_totaal: null, vanprijs: p.normale_prijs,
    hoeveelheid: h, eenheid: p.eenheid, formaat: formaat(p), actie_tekst: e.omschrijving, kaart: null, max_per_klant: null,
    status: e.geldig_van > vandaag() ? 'upcoming' : 'active', geldig_van: e.geldig_van, geldig_tot: e.geldig_tot, keuze: 'goed',
    vergelijk: nm !== null ? (h ? 'eenheid' : 'verpakking') : null, per_eenheid: pe, normaal: nm, koop: ko,
    onder_koopprijs: ko !== null && pe <= ko, korting_pct: nm > 0 ? Math.round(100 * (1 - pe / nm)) : null, eigen: e.id
  };
}
const eigenVoor = (pid) => eigenActies.filter((e) => e.product_id === pid && e.geldig_tot >= vandaag()).map(eigenAlsAanbieding).filter(Boolean);
const gekoppeld = (pid) => kandidaten.filter((k) => k.product_id === pid && k.keuze === 'goed');
const goedgekeurd = (pid) => [...kandidaten.filter((k) => k.product_id === pid && k.keuze === 'goed'), ...eigenVoor(pid)].filter(kaartOk);
const voorstellen = (pid) => kandidaten.filter((k) => k.product_id === pid && !k.keuze);
function besteNu(pid) {
  const nu = goedgekeurd(pid).filter(loopt);
  return nu.sort((a, b) => (a.per_eenheid ?? 1e9) - (b.per_eenheid ?? 1e9))[0] || null;
}
function aantalVoorstellen() {
  const ids = new Set(producten.filter((p) => p.actief).map((p) => p.id));
  return new Set(kandidaten.filter((k) => !k.keuze && ids.has(k.product_id)).map((k) => k.product_id)).size;
}

// "€ 0,44 per stuk bij 2 (1 + 1 gratis)" en de prijs per kg of liter
function actiePrijs(a) {
  const stuk = `${euro(a.per_stuk)}${a.aantal_nodig > 1 ? ` per stuk als je er ${a.aantal_nodig} koopt` : ''}`;
  const pe = a.vergelijk === 'eenheid' && a.eenheid !== 'stuk' ? ` · ${euro(a.per_eenheid)} per ${PER[a.eenheid]}` : '';
  return stuk + pe;
}
function geldig(a) {
  if (a.status === 'upcoming' || (a.geldig_van && a.geldig_van > vandaag())) return a.geldig_van ? `vanaf ${datumKort(a.geldig_van)}` : 'binnenkort';
  return a.geldig_tot ? `t/m ${datumKort(a.geldig_tot)}` : '';
}

// Laatste stand per winkel: wanneer gelukt, en of de laatste poging mislukte.
function standPerWinkel() {
  return Object.keys(WINKEL).map((w) => {
    const rondes = ophaallog.filter((l) => l.winkel === w);
    const gelukt = rondes.find((l) => l.klaar && !l.fout);
    const laatste = rondes[0];
    return { w, gelukt, mislukt: laatste && laatste.fout ? laatste : null, bezig: laatste && !laatste.klaar };
  });
}
function standBlok() {
  const s = standPerWinkel();
  if (!s.some((x) => x.gelukt || x.bezig || x.mislukt)) return '<div class="kaart vol"><p class="klein">Nog geen aanbiedingen opgehaald. Dat gebeurt elke ochtend om 07:10.</p></div>';
  const oud = s.filter((x) => !x.bezig && (x.mislukt || !x.gelukt || Date.now() - new Date(x.gelukt.klaar) > 30 * 3600e3));
  const regels = s.map((x) => `<li><b>${WINKEL_LANG[x.w]}</b> ${x.bezig ? 'wordt nu opgehaald…' : x.gelukt ? `${tijdstip(x.gelukt.klaar)}` : 'nog niet gelukt'}${x.mislukt ? ' <span class="label let">laatste keer mislukt</span>' : ''}</li>`).join('');
  return `<details class="kaart vol stand-blok" ${oud.length ? 'open' : ''}><summary>${oud.length ? `<span class="label let">Let op</span> ${oud.map((x) => WINKEL_LANG[x.w]).join(', ')}: niet de nieuwste aanbiedingen` : 'Aanbiedingen bijgewerkt'}</summary>
    <ul class="standlijst">${regels}</ul>
    ${oud.length ? '<p class="klein">Je ziet de laatst opgehaalde aanbiedingen. Probeer het opnieuw, of kijk in de folder van de winkel.</p><button class="knop licht" data-doe="ververs">Nu opnieuw ophalen</button>' : ''}</details>`;
}

function aanbiedingRegel(a, p, knoppen) {
  const labels = [
    a.onder_koopprijs ? '<span class="label goed">Onder koopprijs</span>' : '',
    a.korting_pct > 0 ? `<span class="label">${a.korting_pct}% goedkoper${a.vergelijk === 'eenheid' ? '' : ' per pak'}</span>` : '',
    a.korting_pct !== null && a.korting_pct <= 0 ? '<span class="label let">Niet goedkoper</span>' : '',
    p.voorraad_max && a.aantal_nodig > p.voorraad_max ? `<span class="label let">Meer dan je max (${p.voorraad_max})</span>` : '',
    kaartLabel(a),
    a.eigen ? '<span class="label eigen">Eigen actie</span>' : ''
  ].join('');
  const sub = [a.formaat, a.actie_tekst, geldig(a)].filter(Boolean).map(esc).join(' · ');
  return `<div class="aanbieding">
    ${a.afbeelding ? `<img src="${esc(a.afbeelding)}" alt="" width="52" height="52" loading="lazy" referrerpolicy="no-referrer">` : '<span class="geenbeeld"></span>'}
    <div class="tekst"><b>${WINKEL[a.winkel]} · ${esc(a.naam)}</b><small>${sub}</small><small class="actieprijs">${actiePrijs(a)}</small>${labels ? `<span>${labels}</span>` : ''}</div>
    ${knoppen}
  </div>`;
}

async function koppelScherm(laad = true) {
  const nr = schermNr;
  if (laad && !producten.length) scherm.innerHTML = '<p class="leegte">Even laden…</p>';
  const oud = laad ? await laadAlles() : null;
  if (nr !== schermNr) return;
  const actief = producten.filter((p) => p.actief);
  const metVoorstel = actief.filter((p) => voorstellen(p.id).length);
  const metKoppeling = actief.filter((p) => gekoppeld(p.id).length);
  const lijst = koppelFilter === 'voorstel' ? metVoorstel : metKoppeling;
  const kaart = (p) => {
    const rijen = koppelFilter === 'voorstel' ? voorstellen(p.id) : gekoppeld(p.id);
    const sub = [p.variant, p.merk_keuze === 'vast' ? p.merk : p.merk_keuze === 'a_merk' ? 'A-merk' : '', formaat(p),
      p.normale_prijs !== null ? `normaal ${euro(p.normale_prijs)}` : ''].filter(Boolean).map(esc).join(' · ');
    const knop = (a) => koppelFilter === 'voorstel'
      ? `<div class="jaNee"><button class="knop" data-koppel="goed" data-a="${esc(a.aanbieding)}" aria-label="Ja, hoort bij ${esc(p.naam)}">Ja</button><button class="knop licht" data-koppel="fout" data-a="${esc(a.aanbieding)}" aria-label="Nee, hoort niet bij ${esc(p.naam)}">Nee</button></div>`
      : `<div class="jaNee"><button class="knop licht" data-koppel="los" data-a="${esc(a.aanbieding)}">Los</button></div>`;
    return `<section class="kaart koppelkaart" data-pid="${p.id}"><h2>${esc(p.naam)}${sub ? `<small>${sub}</small>` : ''}</h2>
      ${rijen.map((a) => aanbiedingRegel(a, p, knop(a))).join('')}
      ${koppelFilter === 'voorstel' && rijen.length > 1 ? `<button class="knop licht breed alleNee" data-koppel="allesfout" data-pid="${p.id}">Geen van deze</button>` : ''}
    </section>`;
  };
  scherm.innerHTML = `<div class="kop"><h1>Koppelen</h1></div>
    <p class="klein uitleg">${koppelFilter === 'voorstel'
      ? 'Is dit hetzelfde product als dat van jullie? Eén keer kiezen is genoeg: volgende weken herkent Koopje het vanzelf.'
      : 'Deze aanbiedingen horen bij jullie producten. Klopt er een niet, tik dan op Los.'}</p>
    <div class="filters" role="group" aria-label="Weergave">
      <button type="button" data-koppelfilter="voorstel" aria-pressed="${koppelFilter === 'voorstel'}">Voorstellen (${metVoorstel.length})</button>
      <button type="button" data-koppelfilter="goed" aria-pressed="${koppelFilter === 'goed'}">Gekoppeld (${metKoppeling.length})</button>
    </div>
    ${standBlok()}
    ${lijst.length ? lijst.map(kaart).join('') : `<p class="leegte">${koppelFilter === 'voorstel' ? 'Geen nieuwe voorstellen. Komt een product nooit langs? Geef het in Producten een ander zoekwoord.' : 'Nog niets gekoppeld.'}</p>`}
    ${oud ? `<p class="stand">Geen verbinding. Dit is de stand van ${tijdstip(oud)}.</p>` : ''}
    ${BRON}`;
}

/* ---------- Deze week ---------- */
const WINKEL_VOLGORDE = ['albert_heijn', 'jumbo', 'dirk', 'aldi']; // AH is de hoofdwinkel
let weekWinkel = lees('weekWinkel', 'alle');
const pe = (a) => (a && a.per_eenheid !== null && a.per_eenheid !== undefined ? Number(a.per_eenheid) : null);
const goedkoopste = (lijst) => lijst.slice().sort((a, b) => (pe(a) ?? 1e9) - (pe(b) ?? 1e9))[0] || null;

// Per product: de goedkoopste actie per winkel nu, wat het bij AH kost en wat er binnenkort komt.
function weekGegevens() {
  const uit = [];
  for (const p of producten.filter((x) => x.actief)) {
    const alle = goedgekeurd(p.id);
    if (!alle.length) continue;
    const nu = alle.filter(loopt);
    const perWinkel = {};
    for (const w of WINKEL_VOLGORDE) { const b = goedkoopste(nu.filter((a) => a.winkel === w)); if (b) perWinkel[w] = b; }
    const beste = goedkoopste(Object.values(perWinkel));
    // Vergelijken met AH: de AH-actie als die er is, anders jullie normale prijs (die is van AH).
    const ah = perWinkel.albert_heijn;
    // Een verschil per kg/liter terugrekenen naar jullie eigen verpakking.
    const factor = (a) => (a.vergelijk === 'eenheid' ? Number(p.hoeveelheid) : 1);
    const winst = (a) => {
      if (!a || pe(a) === null) return null;
      const ref = ah && pe(ah) !== null && ah.vergelijk === a.vergelijk ? pe(ah) : a.normaal !== null && a.normaal !== undefined ? Number(a.normaal) : null;
      return ref === null ? null : Math.round((ref - pe(a)) * factor(a) * 100) / 100;
    };
    const straks = goedkoopste(alle.filter((a) => !loopt(a) && !nu.some((n) => n.winkel === a.winkel && (pe(n) ?? 1e9) <= (pe(a) ?? 1e9))));
    uit.push({ p, perWinkel, beste, winst, straks });
  }
  return uit;
}

function weekRegel(r, a, metWinkel) {
  const { p } = r;
  const labels = [
    a.onder_koopprijs ? '<span class="label goed">Onder koopprijs</span>' : '',
    a.korting_pct > 0 ? `<span class="label">${a.korting_pct}% goedkoper</span>` : '',
    a.korting_pct !== null && a.korting_pct <= 0 ? '<span class="label let">Niet goedkoper dan normaal</span>' : '',
    a.aantal_nodig > 1 ? `<span class="label let">Koop er ${a.aantal_nodig}${p.voorraad_max && a.aantal_nodig > p.voorraad_max ? `, meer dan je max (${p.voorraad_max})` : ''}</span>` : '',
    p.houdbaar && a.onder_koopprijs ? `<span class="label goed">Inslaan${p.voorraad_max ? ` tot ${p.voorraad_max}` : ''}</span>` : '',
    kaartLabel(a),
    a.eigen ? '<span class="label eigen">Eigen actie</span>' : ''
  ].join('');
  // In de weergave per winkel: zeggen als het ergens anders goedkoper is.
  const elders = !metWinkel && r.beste && r.beste !== a && pe(r.beste) !== null && pe(a) !== null && pe(r.beste) < pe(a)
    ? `<small class="elders">Bij ${WINKEL_LANG[r.beste.winkel]} goedkoper: ${euro(r.beste.per_stuk)}</small>` : '';
  const w = r.winst(a);
  const ahTekst = !elders && a.winkel !== 'albert_heijn' && w !== null
    ? (w > 0.004 ? `<small class="ahverschil">${euro(w)} goedkoper dan bij AH</small>` : `<small class="ahverschil duur">Bij AH even duur of goedkoper</small>`) : '';
  const sub = [`${metWinkel ? WINKEL[a.winkel] + ' · ' : ''}${a.naam}`, a.actie_tekst, geldig(a)].filter(Boolean).map(esc).join(' · ');
  // Andere verpakking dan die van jullie: ook de prijs voor jullie verpakking laten zien.
  const anders = a.vergelijk === 'eenheid' && pe(a) !== null && Math.abs(Number(a.hoeveelheid) - Number(p.hoeveelheid)) > Number(p.hoeveelheid) * 0.05;
  // Echt goedkoper dan wat je meestal betaalt (volgens je bonnen)?
  const g = pz.gewoonlijk(p.id);
  const mijnPrijs = g && (anders ? (g.eenheid !== null && p.hoeveelheid ? g.eenheid * Number(p.hoeveelheid) : null) : g.stuk);
  const actiePrijs = anders ? pe(a) * Number(p.hoeveelheid) : Number(a.per_stuk);
  const echtTekst = mijnPrijs ? (actiePrijs < mijnPrijs - 0.005
      ? `<small class="echt">Echt goedkoper: je betaalt meestal ${euro(mijnPrijs)}</small>`
      : `<small class="echt duur">Niet goedkoper dan je meestal betaalt (${euro(mijnPrijs)})</small>`) : '';
  const omgerekend = anders ? `<small class="koop">= ${euro(pe(a) * Number(p.hoeveelheid))} per ${esc(formaat(p))}</small>` : '';
  const doel = a.eigen ? `href="#/" data-eigen="${esc(a.eigen)}"` : `href="${esc(a.link || '#/koppelen')}" ${a.link ? 'target="_blank" rel="noopener"' : ''}`;
  return `<a class="product weekregel" ${doel}>
    <span class="tekst"><b>${p.favoriet ? '<span class="ster" aria-label="Favoriet">★</span> ' : ''}${esc(p.naam)}${p.variant ? ` <span class="klein">${esc(p.variant)}</span>` : ''}</b><small>${sub}</small>${echtTekst}${ahTekst}${elders}${labels ? `<span>${labels}</span>` : ''}</span>
    <span class="prijs"><b>${euro(a.per_stuk)}</b>${omgerekend}${p.normale_prijs !== null ? `<small>normaal ${euro(p.normale_prijs)}</small>` : ''}</span>
  </a>`;
}

const sorteer = (lijst, a) => lijst.sort((x, y) => (a(y).onder_koopprijs - a(x).onder_koopprijs) || ((a(y).korting_pct ?? -999) - (a(x).korting_pct ?? -999)));

async function weekScherm() {
  const nr = schermNr;
  if (!producten.length) scherm.innerHTML = '<p class="leegte">Even laden…</p>';
  const oud = await laadAlles();
  if (nr !== schermNr) return;
  if (!weekScherm.prijzenGeladen) { weekScherm.prijzenGeladen = true; pz.laad().then(() => { if (nr === schermNr && !vel.open) route(); }).catch(() => {}); }
  zetTabs();
  const data = weekGegevens();
  // Alleen acties die echt goedkoper zijn dan jullie normale prijs tellen mee; de rest staat ingeklapt onderaan.
  const voordeel = (a) => a && (a.korting_pct === null || a.korting_pct === undefined || a.korting_pct > 0);
  const nietGoedkoper = data.filter((r) => { const a = weekWinkel === 'alle' ? r.beste : r.perWinkel[weekWinkel]; return a && !voordeel(a); });
  const nu = data.filter((r) => voordeel(r.beste));
  const open = aantalVoorstellen();
  const telling = Object.fromEntries(WINKEL_VOLGORDE.map((w) => [w, nu.filter((r) => voordeel(r.perWinkel[w])).length]));
  if (weekWinkel !== 'alle' && !WINKEL[weekWinkel]) weekWinkel = 'alle';

  let inhoud;
  if (!nu.length) {
    const gekoppeld = producten.some((p) => p.actief && goedgekeurd(p.id).length);
    inhoud = `<div class="kaart vol"><h2>${gekoppeld ? 'Deze week niets goedkoper' : 'Nog niets gekoppeld'}</h2>
      <p class="klein">${gekoppeld ? 'Geen van jullie gekoppelde producten is nu goedkoper dan normaal.' : 'Koppel eerst aanbiedingen aan jullie producten. Daarna zie je hier elke week wat waar goedkoop is.'}</p>
      ${open ? `<a class="knop" href="#/koppelen">Naar Koppelen (${open})</a>` : ''}</div>`;
  } else if (weekWinkel === 'alle') {
    // Elk product één keer: bij de winkel waar het het goedkoopst is. AH eerst.
    inhoud = WINKEL_VOLGORDE.map((w) => {
      const hier = sorteer(nu.filter((r) => r.beste.winkel === w), (r) => r.beste);
      if (!hier.length) return '';
      const bespaar = w === 'albert_heijn' ? 0 : hier.reduce((s, r) => s + Math.max(0, (r.winst(r.beste) ?? 0) * (r.beste.aantal_nodig || 1)), 0);
      return `<h2 class="groepkop">Het goedkoopst bij ${WINKEL_LANG[w]} · ${hier.length}</h2>
        ${bespaar >= 0.01 ? `<p class="bespaar">Samen ca. ${euro(bespaar)} goedkoper dan bij AH</p>` : ''}
        <div class="kaart">${hier.map((r) => weekRegel(r, r.beste, false)).join('')}</div>`;
    }).join('');
  } else {
    const hier = sorteer(nu.filter((r) => voordeel(r.perWinkel[weekWinkel])), (r) => r.perWinkel[weekWinkel]);
    inhoud = hier.length
      ? `<div class="kaart">${hier.map((r) => weekRegel(r, r.perWinkel[weekWinkel], false)).join('')}</div>`
      : `<p class="leegte">Deze week niets van jullie in de aanbieding bij ${WINKEL_LANG[weekWinkel]}.</p>`;
  }
  const straks = data.filter((r) => r.straks && (weekWinkel === 'alle' || r.straks.winkel === weekWinkel));
  const onder = nu.filter((r) => r.beste.onder_koopprijs).length;

  scherm.innerHTML = `<div class="kop"><h1>Deze week</h1><span class="klein">${new Date().toLocaleDateString('nl-NL', { weekday: 'long', day: 'numeric', month: 'long' })}</span></div>
    ${nu.length ? `<div class="kaart vol samenvatting"><b>${nu.length} ${nu.length === 1 ? 'product' : 'producten'} in de aanbieding</b>${onder ? ` · <span class="koop">${onder} onder koopprijs</span>` : ''}</div>` : ''}
    <div class="filters" role="group" aria-label="Winkel">
      <button type="button" data-weekwinkel="alle" aria-pressed="${weekWinkel === 'alle'}">Alle</button>
      ${WINKEL_VOLGORDE.map((w) => `<button type="button" data-weekwinkel="${w}" aria-pressed="${weekWinkel === w}">${WINKEL[w]} (${telling[w]})</button>`).join('')}
    </div>
    ${inhoud}
    ${straks.length ? `<h2 class="groepkop">Binnenkort</h2><div class="kaart">${straks.map((r) => weekRegel(r, r.straks, true)).join('')}</div>` : ''}
    ${nietGoedkoper.length ? `<details class="uitklap ingeklapt"><summary>Wel in de aanbieding, niet goedkoper dan normaal (${nietGoedkoper.length})</summary>
      <div class="kaart">${nietGoedkoper.map((r) => weekRegel(r, weekWinkel === 'alle' ? r.beste : r.perWinkel[weekWinkel], true)).join('')}</div></details>` : ''}
    ${open ? `<a class="kaart vol tip" href="#/koppelen">Nog ${open} ${open === 1 ? 'product' : 'producten'} met nieuwe voorstellen. <b>Bekijk ze in Koppelen</b></a>` : ''}
    ${eigenBlok()}
    ${standBlok()}
    ${oud ? `<p class="stand">Geen verbinding. Dit is de stand van ${tijdstip(oud)}.</p>` : ''}
    ${BRON}`;
}

/* ---------- Eigen acties (bijvoorbeeld Bonusbox) ---------- */
const naamVan = (pid) => { const p = producten.find((x) => x.id === pid); return p ? p.naam + (p.variant ? ' ' + p.variant : '') : 'Onbekend product'; };
function eigenBlok() {
  const lopend = eigenActies.filter((e) => e.geldig_tot >= vandaag()).sort((a, b) => a.geldig_tot.localeCompare(b.geldig_tot));
  return `<h2 class="groepkop">Eigen acties</h2>
    <div class="kaart">${lopend.map((e) => `<button class="product" data-eigen="${e.id}">
      <span class="tekst"><b>${esc(naamVan(e.product_id))}</b><small>${WINKEL[e.winkel]} · ${esc(e.omschrijving)}${e.aantal_nodig > 1 ? ` · koop er ${e.aantal_nodig}` : ''} · t/m ${datumKort(e.geldig_tot)}</small></span>
      <span class="prijs"><b>${euro(e.prijs)}</b></span></button>`).join('')}
      <p class="klein" style="margin:${lopend.length ? '10px 0 0' : '0'}">Persoonlijke aanbiedingen, zoals uit de Bonusbox of de Jumbo-app, staan niet in de folder. Zet ze hier, dan tellen ze mee in het overzicht en de lijst.</p>
      <button class="knop licht breed" data-eigen="nieuw" style="margin-top:10px">+ Eigen actie</button></div>`;
}
// Eerstvolgende zondag (bonusweken lopen van maandag t/m zondag).
function zondag() { const d = new Date(); d.setDate(d.getDate() + ((7 - d.getDay()) % 7)); return d.toLocaleDateString('sv-SE'); }
function eigenVel(e) {
  const nieuw = !e;
  e = e || { product_id: '', winkel: 'albert_heijn', omschrijving: 'Bonusbox', prijs: '', aantal_nodig: 1, geldig_van: vandaag(), geldig_tot: zondag() };
  const opties = producten.filter((p) => p.actief || p.id === e.product_id).slice().sort((a, b) => a.naam.localeCompare(b.naam, 'nl'));
  vel.innerHTML = `<form data-form="eigen" ${nieuw ? '' : `data-id="${e.id}"`} novalidate>
    <h2 id="velKop">${nieuw ? 'Eigen actie' : 'Eigen actie wijzigen'}</h2>
    <label class="veld">Product<select name="product" required><option value="">Kies een product…</option>${opties.map((p) => `<option value="${p.id}" ${p.id === e.product_id ? 'selected' : ''}>${esc(p.naam + (p.variant ? ' ' + p.variant : ''))}</option>`).join('')}</select></label>
    <div class="rij">
      <label class="veld">Winkel<select name="winkel">${WINKEL_VOLGORDE.map((w) => `<option value="${w}" ${e.winkel === w ? 'selected' : ''}>${WINKEL_LANG[w]}</option>`).join('')}</select></label>
      <label class="veld">Wat voor actie<input name="omschrijving" required maxlength="60" value="${esc(e.omschrijving)}"></label>
    </div>
    <div class="rij">
      <label class="veld">Prijs per stuk<input name="prijs" inputmode="decimal" value="${e.prijs === '' ? '' : String(e.prijs).replace('.', ',')}" placeholder="1,99"><small>Wat je met de actie per verpakking betaalt</small></label>
      <label class="veld">Koop er<input name="aantal" inputmode="numeric" value="${e.aantal_nodig}"><small>Minimaal aantal voor de actie</small></label>
    </div>
    <div class="rij">
      <label class="veld">Vanaf<input name="van" type="date" value="${e.geldig_van}"></label>
      <label class="veld">Tot en met<input name="tot" type="date" required value="${e.geldig_tot}"></label>
    </div>
    <p class="foutregel" role="alert"></p>
    <div class="knoppen"><button type="button" class="knop licht" data-doe="sluit">Annuleren</button><button class="knop">Opslaan</button></div>
    ${nieuw ? '' : '<button type="button" class="knop gevaar breed" data-doe="eigenwis" style="margin-top:12px">Actie verwijderen</button>'}
  </form>`;
  vel.showModal();
}
async function bewaarEigen(f) {
  const rij = {
    product_id: f.product.value, winkel: f.winkel.value, omschrijving: f.omschrijving.value.trim(),
    prijs: leesGetal(f.prijs.value), aantal_nodig: leesGetal(f.aantal.value), geldig_van: f.van.value || vandaag(), geldig_tot: f.tot.value
  };
  if (!rij.product_id) { f.product.focus(); throw new Error('Kies een product.'); }
  if (!rij.omschrijving) { f.omschrijving.focus(); throw new Error('Vul in wat voor actie het is, bijvoorbeeld Bonusbox.'); }
  if (!(rij.prijs !== null && rij.prijs >= 0 && rij.prijs < 1000)) { f.prijs.focus(); throw new Error('Vul de prijs per stuk in, bijvoorbeeld 1,99.'); }
  if (!(Number.isInteger(rij.aantal_nodig) && rij.aantal_nodig >= 1 && rij.aantal_nodig <= 99)) { f.aantal.focus(); throw new Error('Koop er: een heel getal van 1 tot 99.'); }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(rij.geldig_tot) || rij.geldig_tot < rij.geldig_van) { f.tot.focus(); throw new Error('De einddatum moet op of na de begindatum liggen.'); }
  rij.prijs = Math.round(rij.prijs * 100) / 100;
  if (f.dataset.id) await api.wijzig('kp_eigen_acties', 'id=eq.' + f.dataset.id, rij);
  else await api.voegToe('kp_eigen_acties', rij);
}

/* ---------- Bespaard ---------- */
// Alleen afgevinkte producten tellen, vergeleken met jullie eigen normale prijs.
let afgevinktGeschiedenis = lees('bespaard', []);
const bespaardOp = (r) => (r.prijs !== null && r.prijs !== undefined && r.normaal_prijs !== null && r.normaal_prijs !== undefined
  ? Math.max(0, (Number(r.normaal_prijs) - Number(r.prijs)) * (r.aantal || 1)) : 0);
function maandagVan(d) { const x = new Date(d); x.setHours(0, 0, 0, 0); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; }
function weekNummer(d) {
  const x = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  x.setUTCDate(x.getUTCDate() + 4 - (x.getUTCDay() || 7));
  return Math.ceil(((x - Date.UTC(x.getUTCFullYear(), 0, 1)) / 864e5 + 1) / 7);
}
async function bespaardScherm() {
  const nr = schermNr;
  const nu = new Date();
  const jaarBegin = new Date(nu.getFullYear(), 0, 1);
  const weken = 8;
  const eersteWeek = maandagVan(new Date(nu.getTime() - (weken - 1) * 7 * 864e5));
  const vanaf = new Date(Math.min(jaarBegin, eersteWeek));
  let oud = null;
  if (!afgevinktGeschiedenis.length) scherm.innerHTML = '<p class="leegte">Even laden…</p>';
  try {
    afgevinktGeschiedenis = await api.haal('kp_lijst', 'select=id,tekst,winkel,aantal,prijs,normaal_prijs,afgevinkt_op&afgevinkt=eq.true&afgevinkt_op=gte.' + vanaf.toISOString() + '&order=afgevinkt_op.desc&limit=5000');
    bewaar('bespaard', afgevinktGeschiedenis); bewaar('bespaard_op', Date.now());
  } catch (e) { if (!e.offline) throw e; oud = lees('bespaard_op'); }
  if (nr !== schermNr) return;
  // Afgevinkt op deze telefoon maar nog niet verstuurd: alvast meetellen.
  const rijen = new Map(afgevinktGeschiedenis.map((r) => [r.id, r]));
  for (const i of lijst) {
    if (i.afgevinkt) rijen.set(i.id, { ...i, afgevinkt_op: i.afgevinkt_op || rijen.get(i.id)?.afgevinkt_op || new Date().toISOString() });
    else rijen.delete(i.id);
  }
  const alle = [...rijen.values()].map((r) => ({ ...r, d: new Date(r.afgevinkt_op), b: bespaardOp(r) }));
  const som = (l) => l.reduce((t, r) => t + r.b, 0);
  const dezeWeek = alle.filter((r) => r.d >= maandagVan(nu));
  const dezeMaand = alle.filter((r) => r.d >= new Date(nu.getFullYear(), nu.getMonth(), 1));
  const ditJaar = alle.filter((r) => r.d >= jaarBegin);
  const zonderPrijs = ditJaar.filter((r) => r.normaal_prijs === null || r.normaal_prijs === undefined || r.prijs === null || r.prijs === undefined).length;
  const reeks = Array.from({ length: weken }, (_, k) => {
    const van = new Date(eersteWeek.getTime()); van.setDate(van.getDate() + k * 7);
    const tot = new Date(van.getTime()); tot.setDate(tot.getDate() + 7);
    return { van, bedrag: som(alle.filter((r) => r.d >= van && r.d < tot)) };
  });
  const hoogste = Math.max(1, ...reeks.map((w) => w.bedrag));
  const perWinkel = WINKEL_VOLGORDE.map((w) => [w, som(ditJaar.filter((r) => r.winkel === w))]).filter(([, b]) => b >= 0.01);
  const top = Object.values(ditJaar.reduce((m, r) => { if (r.b > 0) { const k = r.tekst.toLowerCase(); m[k] = m[k] || { tekst: r.tekst, b: 0, n: 0 }; m[k].b += r.b; m[k].n++; } return m; }, {}))
    .sort((a, b) => b.b - a.b).slice(0, 5);
  // Rekenen met dit jaar: wat het oplevert als jullie zo doorgaan.
  const dagen = Math.max(7, (nu - jaarBegin) / 864e5);
  const perJaar = som(ditJaar) / dagen * 365;

  const bonBlok = await pz.bespaardBlok().catch(() => '');
  if (nr !== schermNr) return;
  scherm.innerHTML = `<div class="kop"><h1>Bespaard</h1></div>
    ${bonBlok}
    ${bonBlok ? '<h2 class="groepkop">Volgens je afgevinkte lijst</h2>' : ''}
    <div class="kaart vol bespaarblok">
      <div><small>Deze week</small><b>${euro(som(dezeWeek))}</b></div>
      <div><small>Deze maand</small><b>${euro(som(dezeMaand))}</b></div>
      <div><small>Dit jaar</small><b>${euro(som(ditJaar))}</b></div>
    </div>
    ${ditJaar.length ? `<p class="klein uitleg">Zo doorgaan levert ca. <b>${euro(perJaar)}</b> per jaar op.</p>` : ''}
    <h2 class="groepkop">Per week (afgevinkt)</h2>
    <div class="kaart vol staven" role="img" aria-label="Besparing per week, de laatste ${weken} weken">
      ${reeks.map((w) => `<div class="staaf"><span class="bedrag">${w.bedrag >= 0.5 ? Math.round(w.bedrag) : ''}</span><span class="staafbalk" style="height:${Math.round((w.bedrag / hoogste) * 100)}%"></span><small>wk ${weekNummer(w.van)}</small></div>`).join('')}
    </div>
    ${perWinkel.length ? `<h2 class="groepkop">Per winkel dit jaar</h2><div class="kaart">${perWinkel.map(([w, b]) => `<div class="product"><span class="tekst"><b>${WINKEL_LANG[w]}</b></span><span class="prijs"><b>${euro(b)}</b></span></div>`).join('')}</div>` : ''}
    ${top.length ? `<h2 class="groepkop">Meeste voordeel dit jaar</h2><div class="kaart">${top.map((t) => `<div class="product"><span class="tekst"><b>${esc(t.tekst)}</b><small>${t.n}× gekocht met korting</small></span><span class="prijs"><b>${euro(t.b)}</b></span></div>`).join('')}</div>` : ''}
    ${!ditJaar.length ? '<p class="leegte">Nog niets afgevinkt. Vink in de winkel af wat je koopt: dan zie je hier wat jullie besparen.</p>' : ''}
    <p class="klein uitleg">Telt alleen wat jullie hebben afgevinkt, vergeleken met jullie eigen normale prijs. Betaalde je iets anders? Pas de prijs aan via ⋯ in de lijst.${zonderPrijs ? ` ${zonderPrijs} ${zonderPrijs === 1 ? 'product heeft' : 'producten hebben'} geen normale prijs en ${zonderPrijs === 1 ? 'telt' : 'tellen'} niet mee.` : ''}</p>
    ${oud ? `<p class="stand">Geen verbinding. Dit is de stand van ${tijdstip(oud)}.</p>` : ''}`;
}

/* ---------- Boodschappenlijst ---------- */
// Werkt ook zonder bereik: wijzigingen gaan eerst lokaal en in een wachtrij, en worden verstuurd zodra het kan.
let lijst = lees('lijst', []);
let wachtrij = lees('wachtrij', []);
let lijstWinkel = lees('lijstWinkel', 'alle');
let genegeerd = lees('genegeerd', []); // aanbiedingen die je bij de voorstellen wegtikte (op deze telefoon)
let versturen = null;
let liveTimer = null;

const CAT_VOLGORDE = Object.keys(CATEGORIEEN);
const openItems = () => lijst.filter((i) => !i.afgevinkt);

function pasToe(op) {
  if (op.soort === 'nieuw') { if (!lijst.some((i) => i.id === op.rij.id)) lijst.push({ ...op.rij }); }
  else if (op.soort === 'wijzig') { const i = lijst.find((x) => x.id === op.id); if (i) Object.assign(i, op.velden); }
  else if (op.soort === 'wis' || op.soort === 'klaar') lijst = lijst.filter((x) => x.id !== op.id && !(op.ids || []).includes(x.id));
}

function lijstWijzig(op) {
  pasToe(op);
  wachtrij.push(op);
  bewaar('lijst', lijst);
  bewaar('wachtrij', wachtrij);
  tekenLijstInhoud();
  zetTabs();
  verstuurWachtrij();
}

async function stuurOp(op) {
  if (op.soort === 'nieuw') return api.bewaarRij('kp_lijst', op.rij, 'id');
  if (op.soort === 'wijzig') return api.wijzig('kp_lijst', 'id=eq.' + op.id, op.velden);
  if (op.soort === 'wis') return api.verwijderStil('kp_lijst', 'id=in.(' + [op.id, ...(op.ids || [])].filter(Boolean).join(',') + ')');
  if (op.soort === 'klaar') return api.wijzig('kp_lijst', 'id=in.(' + op.ids.join(',') + ')', { klaar: true });
}

function verstuurWachtrij() {
  versturen ??= (async () => {
    try {
      while (wachtrij.length) {
        try {
          await stuurOp(wachtrij[0]);
        } catch (e) {
          if (e.offline || e.uitgelogd || e.status >= 500 || e.status === 429) throw e; // later opnieuw
          console.warn('Wijziging overgeslagen', e); // bijvoorbeeld: de ander had het al verwijderd
        }
        wachtrij.shift();
        bewaar('wachtrij', wachtrij);
      }
      await laadLijst();
    } catch (e) { /* geen verbinding: blijft in de wachtrij */ }
    finally {
      versturen = null;
      tekenLijstInhoud();
      zetTabs();
    }
  })();
  return versturen;
}

async function laadLijst() {
  const rijen = await api.haal('kp_lijst', 'select=*&klaar=eq.false&order=gemaakt_op.asc');
  lijst = rijen;
  wachtrij.forEach(pasToe); // nog niet verstuurde wijzigingen blijven zichtbaar
  bewaar('lijst', lijst);
}

// De ander wijzigde iets: even wachten (meerdere vinkjes achter elkaar) en dan opnieuw ophalen.
function opLiveWijziging() {
  clearTimeout(liveTimer);
  liveTimer = setTimeout(async () => {
    if (wachtrij.length) return verstuurWachtrij();
    try { await laadLijst(); } catch (e) { return; }
    tekenLijstInhoud();
    zetTabs();
  }, 400);
}

// Wat dezelfde verpakking normaal zou kosten, voor de besparing later.
function normaalVoorPak(a, p) {
  if (a && a.vergelijk === 'eenheid' && a.normaal !== null && a.hoeveelheid) return Math.round(Number(a.normaal) * Number(a.hoeveelheid) * 100) / 100;
  return p.normale_prijs !== null ? Number(p.normale_prijs) : null;
}
function nieuweRij(p, a, winkel) {
  return {
    id: crypto.randomUUID(),
    product_id: p ? p.id : null,
    tekst: p ? (p.naam + (p.variant ? ' ' + p.variant : '')).slice(0, 120) : '',
    winkel: a ? a.winkel : winkel,
    categorie: p ? p.categorie : 'overig',
    aantal: a ? Math.max(1, Math.min(99, a.aantal_nodig || 1)) : 1,
    aanbieding: a ? a.aanbieding : null,
    actie_tekst: a && a.actie_tekst ? a.actie_tekst.slice(0, 100) : null,
    prijs: a ? Math.round(Number(a.per_stuk) * 100) / 100 : p && p.normale_prijs !== null ? Number(p.normale_prijs) : null,
    normaal_prijs: p ? normaalVoorPak(a, p) : null,
    afgevinkt: false
  };
}

function lijstVoorstellen() {
  const opLijst = new Set(lijst.map((i) => i.product_id).filter(Boolean));
  return weekGegevens()
    .filter((r) => r.beste && (r.beste.korting_pct === null || r.beste.korting_pct > 0))
    .filter((r) => !opLijst.has(r.p.id) && !genegeerd.includes(r.beste.aanbieding))
    .sort((x, y) => (y.beste.onder_koopprijs - x.beste.onder_koopprijs) || ((y.beste.korting_pct ?? 0) - (x.beste.korting_pct ?? 0)));
}

function syncTekst() {
  if (wachtrij.length) return `<span class="label let">${wachtrij.length} ${wachtrij.length === 1 ? 'wijziging wacht' : 'wijzigingen wachten'} op bereik</span>`;
  return live.verbonden() ? '<span class="live">● live</span>' : '';
}

function itemRegel(i) {
  const sub = [i.aantal > 1 ? `${i.aantal}×` : '', i.actie_tekst, i.prijs !== null && i.prijs !== undefined ? euro(i.prijs) + (i.aantal > 1 ? ' per stuk' : '') : ''].filter(Boolean).map(esc).join(' · ');
  return `<div class="item${i.afgevinkt ? ' af' : ''}">
    <button class="vinkknop" data-vink="${i.id}" aria-pressed="${i.afgevinkt}"><span class="vakje" aria-hidden="true"></span>
      <span class="tekst"><b>${esc(i.tekst)}</b>${sub ? `<small>${sub}</small>` : ''}</span></button>
    <button class="meer" data-item="${i.id}" aria-label="${esc(i.tekst)} wijzigen">⋯</button>
  </div>`;
}

function tekenLijstInhoud() {
  const el = document.getElementById('lijstInhoud');
  if (!el) return;
  const stand = document.getElementById('syncStand');
  if (stand) stand.innerHTML = syncTekst();
  const telling = (w) => openItems().filter((i) => (w === 'geen' ? !i.winkel : i.winkel === w)).length;
  document.querySelectorAll('[data-lijstwinkel]').forEach((b) => {
    const w = b.dataset.lijstwinkel;
    b.textContent = `${w === 'alle' ? 'Alle' : w === 'geen' ? 'Geen winkel' : WINKEL[w]} (${w === 'alle' ? openItems().length : telling(w)})`;
  });
  const zichtbaar = lijst.filter((i) => lijstWinkel === 'alle' || (lijstWinkel === 'geen' ? !i.winkel : i.winkel === lijstWinkel));
  const sorteerItems = (a, b) => (a.afgevinkt - b.afgevinkt) || (CAT_VOLGORDE.indexOf(a.categorie) - CAT_VOLGORDE.indexOf(b.categorie)) || a.tekst.localeCompare(b.tekst, 'nl');
  const groepen = [...WINKEL_VOLGORDE, null].map((w) => [w, zichtbaar.filter((i) => (i.winkel || null) === w).sort(sorteerItems)]).filter(([, g]) => g.length);
  const voorstel = lijstVoorstellen().filter((r) => lijstWinkel === 'alle' || r.beste.winkel === lijstWinkel);
  const af = lijst.filter((i) => i.afgevinkt).length;
  el.innerHTML = `
    ${voorstel.length ? `<details class="kaart vol voorstellen" ${lees('voorstellenOpen', true) ? 'open' : ''}><summary><b>Deze week in de aanbieding</b> <span class="teller">${voorstel.length}</span></summary>
      ${voorstel.map((r) => `<div class="voorstel"><span class="tekst"><b>${esc(r.p.naam)}</b><small>${WINKEL[r.beste.winkel]} · ${esc(r.beste.actie_tekst || '')} · ${euro(r.beste.per_stuk)}${r.beste.onder_koopprijs ? ' · <span class="koop">onder koopprijs</span>' : ''}</small></span>
        <button class="knop licht klein-knop" data-negeer="${esc(r.beste.aanbieding)}" aria-label="${esc(r.p.naam)} niet nodig">Niet nodig</button>
        <button class="knop klein-knop" data-voorstel="${r.p.id}" aria-label="${esc(r.p.naam)} op de lijst">+</button></div>`).join('')}
      ${voorstel.length > 1 ? '<button class="knop licht breed" data-doe="allevoorstellen" style="margin-top:8px">Alles op de lijst</button>' : ''}
    </details>` : ''}
    ${groepen.length ? groepen.map(([w, g]) => `<h2 class="groepkop">${w ? WINKEL_LANG[w] : 'Geen winkel'}</h2><div class="kaart">${g.map(itemRegel).join('')}</div>`).join('')
      : `<p class="leegte">${lijst.length ? 'Niets voor deze winkel.' : 'De lijst is leeg. Typ hierboven wat je nodig hebt, of zet aanbiedingen erop.'}</p>`}
    ${af ? `<button class="knop licht breed" data-doe="opruimen" style="margin-top:6px">Afgevinkte opruimen (${af})</button>` : ''}
    ${lijst.some((i) => i.aanbieding) || voorstel.length ? BRON : ''}`;
}

async function lijstScherm() {
  const nr = schermNr;
  const winkels = ['alle', ...WINKEL_VOLGORDE, 'geen'];
  if (!winkels.includes(lijstWinkel)) lijstWinkel = 'alle';
  scherm.innerHTML = `<div class="kop"><h1>Boodschappen</h1><span id="syncStand" class="klein"></span></div>
    <form class="zoek" data-form="lijstnieuw" autocomplete="off">
      <label class="verborgen" for="nieuwItem">Toevoegen</label>
      <input id="nieuwItem" name="tekst" maxlength="400" list="productNamen" placeholder="Bijv. melk, brood en kaas" enterkeyhint="done">
      ${kanDicteren ? '<button type="button" class="mic" data-doe="inspreken" aria-pressed="false" aria-label="Inspreken"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg></button>' : ''}
      <button class="knop" aria-label="Toevoegen">+</button>
    </form>
    <datalist id="productNamen">${producten.filter((p) => p.actief).map((p) => `<option value="${esc(p.naam + (p.variant ? ' ' + p.variant : ''))}">`).join('')}</datalist>
    <div class="filters" role="group" aria-label="Winkel">${winkels.map((w) => `<button type="button" data-lijstwinkel="${w}" aria-pressed="${lijstWinkel === w}"></button>`).join('')}</div>
    <div id="lijstInhoud"></div>`;
  tekenLijstInhoud();
  // Op de achtergrond bijwerken: producten/aanbiedingen (voor voorstellen) en de lijst zelf.
  try {
    await Promise.all([laadAlles(), wachtrij.length ? verstuurWachtrij() : laadLijst()]);
  } catch (e) { if (e.uitgelogd) throw e; }
  if (nr !== schermNr) return;
  const dl = document.getElementById('productNamen');
  if (dl) dl.innerHTML = producten.filter((p) => p.actief).map((p) => `<option value="${esc(p.naam + (p.variant ? ' ' + p.variant : ''))}">`).join('');
  tekenLijstInhoud();
  zetTabs();
}

// Een vast product met precies deze naam.
function zoekProduct(tekst) {
  const t = plat(tekst.trim());
  return producten.find((x) => x.actief && (plat(x.naam + (x.variant ? ' ' + x.variant : '')) === t)) || producten.find((x) => x.actief && plat(x.naam) === t);
}
// 'Melk, brood en kaas' wordt drie regels. Een product met 'en' in de naam ('peper en zout') blijft heel, net als '1,5 liter'.
function splitsTekst(tekst) {
  return tekst.replace(/(\d),(\d)/g, '$1\u0001$2').split(/[,;\n]/).map((d) => d.replace(/\u0001/g, ',').trim().replace(/^(?:en|plus)(?:\s+|$)/i, ''))
    .flatMap((d) => (zoekProduct(d) ? [d] : d.split(/\s+(?:en|plus)\s+/i)))
    .map((d) => d.trim().replace(/[.!?]+$/, '')).filter(Boolean)
    .map((d) => (d.charAt(0).toUpperCase() + d.slice(1)).slice(0, 120));
}
function voegTekstToe(tekst) {
  const winkelKeuze = WINKEL[lijstWinkel] ? lijstWinkel : 'albert_heijn';
  const dubbel = [];
  let erbij = 0;
  for (const deel of splitsTekst(tekst)) {
    const p = zoekProduct(deel);
    // Staat het al open op de lijst? Dan niet nog een keer. Afgevinkt van de vorige keer telt niet.
    if (openItems().some((i) => (p && i.product_id === p.id) || plat(i.tekst) === plat(deel))) { dubbel.push(deel); continue; }
    if (p) {
      const r = weekGegevens().find((x) => x.p.id === p.id);
      const a = r && (WINKEL[lijstWinkel] ? r.perWinkel[lijstWinkel] : r.beste);
      const goed = a && (a.korting_pct === null || a.korting_pct > 0) ? a : null;
      lijstWijzig({ soort: 'nieuw', rij: nieuweRij(p, goed, winkelKeuze) });
    } else {
      lijstWijzig({ soort: 'nieuw', rij: { ...nieuweRij(null, null, winkelKeuze), tekst: deel } });
    }
    erbij++;
  }
  const delen = [erbij > 1 || (erbij && dubbel.length) ? `${erbij} op de lijst gezet` : '', dubbel.length ? `${dubbel.join(', ')} ${dubbel.length === 1 ? 'stond' : 'stonden'} er al op` : ''].filter(Boolean);
  if (delen.length) meld(delen.join('. '));
}

function itemVel(i) {
  vel.innerHTML = `<form data-form="item" data-id="${i.id}" novalidate>
    <h2 id="velKop">Wijzigen</h2>
    <label class="veld">Wat<input name="tekst" required maxlength="120" value="${esc(i.tekst)}"></label>
    <div class="rij">
      <label class="veld">Aantal<input name="aantal" inputmode="numeric" value="${i.aantal}"></label>
      <label class="veld">Winkel<select name="winkel"><option value="">Geen winkel</option>${WINKEL_VOLGORDE.map((w) => `<option value="${w}" ${i.winkel === w ? 'selected' : ''}>${WINKEL_LANG[w]}</option>`).join('')}</select></label>
    </div>
    <label class="veld">Prijs per stuk<input name="prijs" inputmode="decimal" value="${i.prijs === null || i.prijs === undefined ? '' : String(i.prijs).replace('.', ',')}"><small>Wat je echt betaalt. Telt mee in Bespaard${i.normaal_prijs !== null && i.normaal_prijs !== undefined ? ` (normaal ${euro(i.normaal_prijs)})` : ''}.</small></label>
    ${i.actie_tekst ? `<p class="hint">Actie: ${esc(i.actie_tekst)}. Kies je een andere winkel, dan geldt de actie daar niet.</p>` : ''}
    <p class="foutregel" role="alert"></p>
    <div class="knoppen"><button type="button" class="knop licht" data-doe="sluit">Annuleren</button><button class="knop">Opslaan</button></div>
    <button type="button" class="knop gevaar breed" data-doe="itemwis" style="margin-top:12px">Van de lijst halen</button>
  </form>`;
  vel.showModal();
}

function bewaarItem(f) {
  const i = lijst.find((x) => x.id === f.dataset.id);
  if (!i) return;
  const tekst = f.tekst.value.trim();
  if (!tekst) { f.tekst.focus(); throw new Error('Vul in wat je nodig hebt.'); }
  const aantal = leesGetal(f.aantal.value);
  if (!(Number.isInteger(aantal) && aantal >= 1 && aantal <= 99)) { f.aantal.focus(); throw new Error('Aantal: een heel getal van 1 tot 99.'); }
  const winkel = f.winkel.value || null;
  const prijs = leesGetal(f.prijs.value);
  if (prijs !== null && !(prijs >= 0 && prijs < 1000)) { f.prijs.focus(); throw new Error('Prijs: een bedrag, bijvoorbeeld 1,99.'); }
  const velden = { tekst, aantal, winkel };
  const prijsGewijzigd = (prijs === null ? null : Math.round(prijs * 100) / 100) !== (i.prijs === null || i.prijs === undefined ? null : Number(i.prijs));
  if (prijsGewijzigd) velden.prijs = prijs === null ? null : Math.round(prijs * 100) / 100;
  // Andere winkel: de actie hoort bij de oude winkel, dus normale prijs.
  if (winkel !== i.winkel && i.aanbieding) {
    const p = producten.find((x) => x.id === i.product_id);
    Object.assign(velden, { aanbieding: null, actie_tekst: null, prijs: p && p.normale_prijs !== null ? Number(p.normale_prijs) : null, normaal_prijs: p && p.normale_prijs !== null ? Number(p.normale_prijs) : null });
    if (prijsGewijzigd) velden.prijs = prijs === null ? null : Math.round(prijs * 100) / 100;
  }
  lijstWijzig({ soort: 'wijzig', id: i.id, velden });
}

async function koppel(soort, aid, pid) {
  if (soort === 'allesfout') {
    const rijen = voorstellen(pid).map((a) => ({ product_id: pid, basis_id: a.basis_id, winkel: a.winkel, naam: a.naam.slice(0, 200), keuze: 'fout' }));
    if (rijen.length) await api.bewaarRij('kp_koppelingen', rijen, 'product_id,basis_id');
    kandidaten = kandidaten.filter((k) => !(k.product_id === pid && !k.keuze));
  } else {
    const a = kandidaten.find((k) => k.aanbieding === aid && k.product_id === pid);
    if (!a) return;
    if (soort === 'los') {
      await api.verwijderStil('kp_koppelingen', `product_id=eq.${pid}&basis_id=eq.${encodeURIComponent(a.basis_id)}`);
      kandidaten = kandidaten.filter((k) => k !== a);
    } else {
      await api.bewaarRij('kp_koppelingen', { product_id: pid, basis_id: a.basis_id, winkel: a.winkel, naam: a.naam.slice(0, 200), keuze: soort }, 'product_id,basis_id');
      // Hetzelfde artikel kan vaker voorkomen (deze week en volgende week): allemaal bijwerken.
      kandidaten.forEach((k) => { if (k.product_id === pid && k.basis_id === a.basis_id) k.keuze = soort; });
      kandidaten = kandidaten.filter((k) => k.keuze !== 'fout');
    }
  }
  bewaar('kandidaten', kandidaten);
}

/* ---------- Producten ---------- */

function productRegel(p) {
  const kp = koopprijs(p);
  const sub = [p.variant, p.merk_keuze === 'vast' ? p.merk : p.merk_keuze === 'a_merk' ? 'A-merk' : '', formaat(p)].filter(Boolean).map(esc).join(' · ');
  const labels = [
    p.houdbaar ? '<span class="label">Houdbaar</span>' : '',
    p.normale_prijs === null ? '<span class="label let">Prijs ontbreekt</span>' : '',
    p.actief ? '' : '<span class="label let">Verborgen</span>'
  ].join('');
  const a = p.actief ? besteNu(p.id) : null;
  const actie = a ? `<span class="actieregel${a.onder_koopprijs ? ' goed' : ''}">${a.onder_koopprijs ? 'Koopje! ' : ''}${WINKEL[a.winkel]} ${euro(a.per_stuk)}${a.aantal_nodig > 1 ? ` (bij ${a.aantal_nodig})` : ''}${a.actie_tekst ? ' · ' + esc(a.actie_tekst) : ''}${a.korting_pct !== null && a.korting_pct <= 0 ? ' · niet goedkoper dan normaal' : ''}</span>` : '';
  return `<button class="product${p.actief ? '' : ' uit'}" data-product="${p.id}">
    <span class="tekst"><b>${p.favoriet ? '<span class="ster" aria-label="Favoriet">★</span> ' : ''}${esc(p.naam)}</b>${sub ? `<small>${sub}</small>` : ''}${actie}${labels ? `<span>${labels}</span>` : ''}</span>
    <span class="prijs">${p.normale_prijs !== null ? `<b>${euro(p.normale_prijs)}</b><small class="koop">koop ${euro(kp)}</small>` : ''}</span>
  </button>`;
}

function gefilterd() {
  const z = plat(zoekterm.trim());
  return producten.filter((p) => {
    if (filter === 'verborgen' ? p.actief : !p.actief) return false;
    if (filter === 'favoriet' && !p.favoriet) return false;
    if (filter === 'actie' && !besteNu(p.id)) return false;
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
  const oud = await laadAlles();
  if (nr !== schermNr) return;
  zetTabs();
  const actief = producten.filter((p) => p.actief);
  const knoppen = [['alle', 'Alle'], ['actie', 'In de aanbieding'], ['favoriet', 'Favorieten'], ['houdbaar', 'Houdbaar']];
  if (producten.some((p) => p.actief && p.normale_prijs === null)) knoppen.push(['zonderprijs', 'Zonder prijs']);
  if (producten.some((p) => !p.actief)) knoppen.push(['verborgen', 'Verborgen']);
  if (!knoppen.some(([k]) => k === filter)) filter = 'alle';
  if (!productenScherm.voorstelGeladen) { productenScherm.voorstelGeladen = true; const voor = pz.aantalVoorstellen(); pz.laadVoorstellen().then(() => { if (nr === schermNr && !vel.open && pz.aantalVoorstellen() !== voor) route(); }).catch(() => {}); }
  const nVoorstel = pz.aantalVoorstellen();
  scherm.innerHTML = `<div class="kop"><h1>Producten</h1><span class="klein">${actief.length} vast</span></div>
    ${nVoorstel ? `<a class="kaart vol voorstelbanner" href="#/prijzen"><b>${nVoorstel} ${nVoorstel === 1 ? 'voorstel' : 'voorstellen'} uit je bonnen</b><small>Nieuwe vaste producten of een betere normale prijs. Bekijk ›</small></a>` : ''}
    ${producten.length ? `<div class="zoek"><label class="verborgen" for="zoekveld">Zoeken</label><input id="zoekveld" type="search" placeholder="Zoeken" value="${esc(zoekterm)}" autocomplete="off"></div>
    <div class="filters" role="group" aria-label="Filter">${knoppen.map(([k, l]) => `<button type="button" data-filter="${k}" aria-pressed="${filter === k}">${l}</button>`).join('')}</div>` : ''}
    <div id="lijst"></div>
    ${oud ? `<p class="stand">Geen verbinding. Dit is de stand van ${new Date(oud).toLocaleString('nl-NL', { weekday: 'short', hour: '2-digit', minute: '2-digit' })}.</p>` : ''}
    ${installeer ? '<button class="knop licht breed" data-doe="installeer" style="margin-top:8px">Zet Koopje op je telefoon</button>' : ''}
    ${kandidaten.length ? BRON : ''}
    <button class="plusknop" data-product="" aria-label="Product toevoegen">+</button>`;
  tekenLijst();
}

/* ---------- Onderblad: product toevoegen of wijzigen ---------- */
const bedragVeld = (n) => (n === null || n === undefined ? '' : Number(n).toFixed(2).replace('.', ','));
function productVel(p, voorstel = '') {
  const nieuw = !p || !p.id;
  p = { naam: '', categorie: 'overig', merk_keuze: 'alles', eenheid: 'stuk', actief: true, ...(p || {}) };
  const { aantal, invoer } = naarInvoer(p.hoeveelheid === undefined ? null : p.hoeveelheid, p.eenheid);
  const keuze = (k) => `<label><input type="radio" name="merk_keuze" value="${k}" ${p.merk_keuze === k ? 'checked' : ''}><span>${MERK[k]}</span></label>`;
  vel.innerHTML = `<form data-form="product" data-id="${p.id || ''}" data-voorstel="${esc(voorstel)}" novalidate>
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
      <label class="veld">Zoekwoord voor aanbiedingen<input name="zoekterm" maxlength="200" value="${esc(p.zoekterm || '')}" placeholder="Leeg = de naam" autocomplete="off"><small>Handig als de winkels het anders noemen, bijvoorbeeld 'pampers' in plaats van 'luiers'. Alle woorden moeten in de naam staan. Met een min sluit je iets uit: 'coca cola zero -cherry'.</small></label>
      <label class="veld">Notitie<textarea name="notitie" maxlength="500">${esc(p.notitie || '')}</textarea></label>
      ${nieuw ? '' : `<label class="vink"><input type="checkbox" name="verborgen" ${p.actief ? '' : 'checked'}><span>Verbergen<small>Tijdelijk niet nodig. Blijft bewaard.</small></span></label>`}
    </details>
    <p class="foutregel" role="alert"></p>
    <div class="knoppen">
      <button type="button" class="knop licht" data-doe="sluit">Annuleren</button>
      <button class="knop">Opslaan</button>
    </div>
    ${nieuw ? '' : `<a class="knop licht breed" href="#/prijzen/${p.id}" data-doe="sluit" style="margin-top:12px">Wat je betaalde${pz.aantalVoor(p.id) ? ` (${pz.aantalVoor(p.id)}× op een bon)` : ''}</a>`}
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
  if (f.dataset.id) return api.wijzig('kp_producten', 'id=eq.' + f.dataset.id, rij);
  const nieuw = await api.voegToe('kp_producten', rij);
  // Gemaakt vanuit een voorstel uit je bonnen: die bonregels meteen koppelen.
  if (f.dataset.voorstel && nieuw) { producten.push(nieuw); bewaar('producten', producten); await pz.koppelVoorstel(f.dataset.voorstel, nieuw.id, rij.naam + (rij.variant ? ' ' + rij.variant : '')); }
}

/* ---------- Instellingen ---------- */
const UREN = Array.from({ length: 16 }, (_, i) => i + 7);
let voorkeur = lees('meldvoorkeur', { samenvatting: true, uur: 19, direct: 'alles' });
async function meldBlok() {
  if (!meldingen.kan()) return '<p class="klein">Deze browser kan geen meldingen ontvangen. Open Koopje in Chrome en zet hem op je telefoon.</p>';
  const sub = await meldingen.huidig().catch(() => null);
  const deze = sub
    ? `<p class="klein"><span class="koop">● Aan op deze telefoon.</span> Je krijgt ze ook als Koopje dicht is.</p>
       <div class="knoppen links"><button class="knop licht" data-doe="meldtest">Testmelding sturen</button><button class="knop licht" data-doe="melduit">Uitzetten op deze telefoon</button></div>`
    : meldingen.geweigerd()
      ? '<p class="klein">Meldingen zijn op deze telefoon geblokkeerd. Zet ze aan via de instellingen van je telefoon: Apps › Koopje (of Chrome) › Meldingen. Kom daarna hier terug.</p>'
      : '<p class="klein">Nog uit op deze telefoon.</p><button class="knop" data-doe="meldaan">Meldingen aanzetten</button>';
  return `${deze}
    <h3 class="tussenkop">Wat wil jij krijgen?</h3><p class="klein">Dit stel je ieder voor jezelf in.</p>
    <label class="vink"><input type="checkbox" data-meldvoorkeur="samenvatting" ${voorkeur.samenvatting ? 'checked' : ''}> Eén samenvatting per dag, alleen als er iets nieuws is</label>
    <label class="veld">Tijdstip<select data-meldvoorkeur="uur">${UREN.map((u) => `<option value="${u}" ${voorkeur.uur === u ? 'selected' : ''}>${u}:00</option>`).join('')}</select></label>
    <label class="veld">Meteen een melding bij onder koopprijs<select data-meldvoorkeur="direct">
      ${[['alles', 'Alle producten'], ['favorieten', 'Alleen favorieten (★)'], ['uit', 'Nee']].map(([k, l]) => `<option value="${k}" ${voorkeur.direct === k ? 'selected' : ''}>${l}</option>`).join('')}</select>
      <small>Tussen 8:00 en 22:00. Elke aanbieding meldt Koopje maar één keer.</small></label>`;
}
async function bewaarVoorkeur(el) {
  const k = el.dataset.meldvoorkeur;
  const nieuw = { ...voorkeur, [k]: k === 'samenvatting' ? el.checked : k === 'uur' ? Number(el.value) : el.value };
  await api.bewaarRij('kp_meldvoorkeur', { gebruiker: api.mijnId(), samenvatting: nieuw.samenvatting, uur: nieuw.uur, direct: nieuw.direct, gewijzigd_op: new Date().toISOString() }, 'gebruiker');
  voorkeur = nieuw; bewaar('meldvoorkeur', voorkeur);
  meld('Opgeslagen');
}

async function instellingenScherm() {
  const nr = schermNr;
  try {
    const [v] = await api.haal('kp_meldvoorkeur', 'select=samenvatting,uur,direct');
    if (v) { voorkeur = v; bewaar('meldvoorkeur', voorkeur); }
  } catch (e) { if (e.uitgelogd) throw e; }
  const blok = await meldBlok();
  if (nr !== schermNr) return;
  scherm.innerHTML = `<div class="kop"><h1>Instellingen</h1><a class="knop licht" href="#/">Terug</a></div>
    <section class="kaart vol" id="meldBlok"><h2>Meldingen</h2>${blok}</section>
    <section class="kaart vol"><h2>Weergave</h2><p class="klein">Automatisch volgt de instelling van je telefoon.</p>
      <div class="themakeuze" role="group" aria-label="Weergave">${[['', 'Automatisch'], ['licht', 'Licht'], ['donker', 'Donker']].map(([k, l]) => `<button type="button" data-thema="${k}" aria-pressed="${(lees('thema') || '') === k}">${l}</button>`).join('')}</div></section>
    ${bn.instellingBlok()}
    <section class="kaart vol"><h2>Klantenkaarten</h2><p class="klein">Acties die alleen met een kaart gelden, tellen alleen mee als jullie die kaart hebben. Geldt voor jullie allebei.</p>
      ${[['Bonuskaart', 'AH Bonuskaart'], ['Jumbo', 'Jumbo Extra\'s']].map(([k, l]) => `<label class="vink"><input type="checkbox" data-kaart="${k}" ${kaarten.includes(k) ? 'checked' : ''}> ${l}</label>`).join('')}</section>
    <section class="kaart vol"><h2>Account</h2><p class="klein">${esc(api.mijnMail())}<br>Je wachtwoord wijzig je in Leeshoek: het is hetzelfde account.</p>
      <button class="knop licht" data-doe="uitloggen">Uitloggen</button></section>
    ${installeer ? '<button class="knop breed" data-doe="installeer">Zet Koopje op je telefoon</button>' : ''}
    <p class="stand">Koopje · Daniël Brandwijk</p>`;
}

/* ---------- Buiten de app ---------- */
function buitenScherm(html) {
  tabs.hidden = true;
  naarInstellingen.hidden = true;
  naarBonnen.hidden = true;
  onderdelen.hidden = true;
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
const PAGINAS = { kinderen: () => kk.scherm(kkCtx), volgen: () => kl.volgScherm(kkCtx), wensen: () => kl.wensScherm(kkCtx), bonnen: () => bn.scherm(kkCtx), bon: () => bn.bonScherm(kkCtx), apparaten: () => ap.scherm(kkCtx), techniek: () => tc.scherm(kkCtx), prijzen: () => pz.scherm(kkCtx), '': weekScherm, lijst: lijstScherm, producten: productenScherm, koppelen: koppelScherm, bespaard: bespaardScherm, instellingen: instellingenScherm };
const TABS = [
  ['', 'Deze week', '<path d="M7 3v3M17 3v3M4 9h16"/><rect x="4" y="5" width="16" height="15" rx="2"/><path d="M9 14l2 2 4-4"/>'],
  ['lijst', 'Lijst', '<path d="M3 4h2l2.4 11h10.2L20 7H6.2"/><circle cx="9" cy="19" r="1.4"/><circle cx="17" cy="19" r="1.4"/>'],
  ['producten', 'Producten', '<path d="M4 6h16M4 12h16M4 18h10"/>'],
  ['koppelen', 'Koppelen', '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>'],
  ['bespaard', 'Bespaard', '<circle cx="12" cy="12" r="8.5"/><path d="M14.8 8.6a3.6 3.6 0 1 0 0 6.8M7.5 11h5.5M7.5 13.4h5"/>']
];
// Bovenin: Supermarkt | Kinderkleding. Onthoudt het laatst gebruikte onderdeel.
const KK_PAGINAS = ['kinderen', 'volgen', 'wensen'];
// Bonnen horen bij geen van beide: onder het laatst gebruikte onderdeel tonen.
const BON_PAGINAS = ['bonnen', 'bon'];
const TECH_PAGINAS = ['techniek', 'apparaten'];
const isKK = (pagina) => KK_PAGINAS.includes(pagina) || (BON_PAGINAS.includes(pagina) && lees('onderdeel') === 'kk');
const isTech = (pagina) => TECH_PAGINAS.includes(pagina) || (BON_PAGINAS.includes(pagina) && lees('onderdeel') === 'tech');
const TECH_TABS = [
  ['techniek', 'Volglijst', '<path d="M3 12h4l3-8 4 16 3-8h4"/>'],
  ['apparaten', 'Apparaten', '<rect x="4" y="3" width="16" height="18" rx="2"/><circle cx="12" cy="13" r="4.5"/><path d="M7.5 6.5h2"/>']
];
const KK_TABS = [
  ['kinderen', 'Kinderen', '<circle cx="9" cy="8" r="3"/><path d="M3.5 19a5.5 5.5 0 0 1 11 0"/><circle cx="17" cy="9.5" r="2.3"/><path d="M15.5 14.2A4.5 4.5 0 0 1 21 18.5"/>'],
  ['volgen', 'Volgen', '<path d="M7 4h10l-1 4 3 3-5 1v6l-2 2-2-2v-6l-5-1 3-3z"/>'],
  ['wensen', 'Wensen', '<path d="M12 20s-7-4.3-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.7-7 10-7 10z"/>']
];
function zetOnderdeel(pagina) {
  if (pagina !== 'instellingen' && !BON_PAGINAS.includes(pagina)) bewaar('onderdeel', KK_PAGINAS.includes(pagina) ? 'kk' : TECH_PAGINAS.includes(pagina) ? 'tech' : 'super');
  const kkAan = isKK(pagina), techAan = isTech(pagina);
  const nt = tc.teControleren();
  const n = kk.herinneringen().length;
  onderdelen.hidden = pagina === 'instellingen';
  onderdelen.innerHTML = `<a href="#/" ${!kkAan && !techAan && pagina !== 'instellingen' ? 'aria-current="page"' : ''}>Supermarkt</a>
    <a href="#/kinderen" ${kkAan ? 'aria-current="page"' : ''}>Kinderkleding${n ? ` <span class="teller" aria-label="${n} maatcontrole">${n}</span>` : ''}</a>
    <a href="#/techniek" ${techAan ? 'aria-current="page"' : ''}>Techniek${nt ? ` <span class="teller" aria-label="${nt} te controleren">${nt}</span>` : ''}</a>`;
}

function zetTabs() {
  const pagina = scherm.dataset.pagina || '';
  zetOnderdeel(pagina);
  tabs.hidden = pagina === 'instellingen';
  if (isTech(pagina)) {
    const nb = ap.binnenkort();
    tabs.innerHTML = TECH_TABS.map(([k, l, icoon]) => `<a href="#/${k}" ${pagina === k ? 'aria-current="page"' : ''}>
      <svg viewBox="0 0 24 24" aria-hidden="true">${icoon}</svg><span>${l}${k === 'apparaten' && nb ? ` <span class="teller" aria-label="${nb} garantie loopt af">${nb}</span>` : ''}</span></a>`).join('');
    return;
  }
  if (isKK(pagina)) {
    const nk = kk.herinneringen().length, nw = kl.openWensen();
    const tel = (k) => (k === 'kinderen' && nk ? ` <span class="teller" aria-label="${nk} maatcontrole">${nk}</span>` : k === 'wensen' && nw ? ` <span class="teller blauw" aria-label="${nw} wensen">${nw}</span>` : '');
    tabs.innerHTML = KK_TABS.map(([k, l, icoon]) => `<a href="#/${k}" ${pagina === k ? 'aria-current="page"' : ''}>
      <svg viewBox="0 0 24 24" aria-hidden="true">${icoon}</svg><span>${l}${tel(k)}</span></a>`).join('');
    return;
  }
  const n = aantalVoorstellen();
  const open = openItems().length;
  const teller = (k) => (k === 'koppelen' && n ? ` <span class="teller" aria-label="${n} nieuw">${n}</span>`
    : k === 'lijst' && open ? ` <span class="teller blauw" aria-label="${open} open">${open}</span>` : '');
  tabs.innerHTML = TABS.map(([k, l, icoon]) => `<a href="#/${k}" ${pagina === k ? 'aria-current="page"' : ''}>
    <svg viewBox="0 0 24 24" aria-hidden="true">${icoon}</svg><span>${l}${teller(k)}</span></a>`).join('');
}

async function route() {
  schermNr++;
  stopDicteren();
  if (vel.open) vel.close();
  if (!api.ingelogd()) return inlogScherm();
  const [pagina = ''] = location.hash.replace(/^#\/?/, '').split('/');
  scherm.dataset.pagina = pagina;
  naarInstellingen.hidden = pagina === 'instellingen';
  naarBonnen.hidden = BON_PAGINAS.includes(pagina);
  zetTabs();
  try {
    await (PAGINAS[pagina] || weekScherm)();
    zetTabs();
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
  live.start(opLiveWijziging);
  meldingen.herstel();
  if (wachtrij.length) verstuurWachtrij();
  const params = new URLSearchParams(location.search);
  // Gedeelde bon (foto, schermafbeelding of pdf): meteen klaarzetten om uit te lezen.
  if (params.get('gedeeld') === 'bon') {
    history.replaceState(null, '', location.pathname + '#/bonnen');
    await route();
    const fs = await bn.gedeeldeBestanden().catch(() => []);
    if (fs.length) bn.gekozen(fs, kkCtx); else meld('Het gedeelde bestand kwam niet aan. Probeer het opnieuw.', true);
    return;
  }
  // Gedeelde link (Delen › Koopje): als wens bewaren.
  const gedeeld = kl.gedeeld(params);
  if (gedeeld) {
    // Waar hoort het bij? Kinderkleding of techniek.
    gedeeldWacht = gedeeld;
    const plek = lees('onderdeel') === 'tech' ? '#/techniek' : lees('onderdeel') === 'kk' ? '#/wensen' : location.hash || '#/';
    history.replaceState(null, '', location.pathname + plek);
    await route();
    vel.innerHTML = `<h2 id="velKop">Waar wil je dit bewaren?</h2>
      <p class="klein">${esc(gedeeld.titel || gedeeld.url)}</p>
      <div class="knoppen"><button type="button" class="knop" data-delen="tech">Techniek volgen</button>
        <button type="button" class="knop" data-delen="wens">Wens kinderkleding</button></div>
      <button type="button" class="knop licht breed" data-doe="sluit">Annuleren</button>`;
    return vel.showModal();
  }
  // Openen waar je laatst was.
  if (!location.hash.replace(/^#\/?/, '') && lees('onderdeel') === 'kk') history.replaceState(null, '', '#/kinderen');
  if (!location.hash.replace(/^#\/?/, '') && lees('onderdeel') === 'tech') history.replaceState(null, '', '#/techniek');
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
    if (f.dataset.form === 'eigen') await bewaarEigen(f);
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

document.addEventListener('change', async (e) => {
  const vl = e.target.closest('[data-volg]');
  if (vl) {
    try { if (await kl.volgWijzig(vl)) await kl.volgScherm(kkCtx); else meld('Opgeslagen'); }
    catch (err) { meld(err.offline ? 'Geen internetverbinding. Probeer het straks opnieuw.' : err.message, true); kl.volgScherm(kkCtx); }
    return;
  }
  const kies = e.target.closest('[data-bonkies]');
  if (kies) {
    const fs = [...kies.files]; kies.value = '';
    if (fs.length) try { await bn.gekozen(fs, kkCtx, kies.dataset.bonkies); } catch (err) { if (err.uitgelogd) return inlogScherm('Log opnieuw in.'); meld(err.offline ? 'Geen internetverbinding.' : err.message, true); }
    return;
  }
  const el = e.target.closest('[data-meldvoorkeur]');
  if (!el) return;
  try { await bewaarVoorkeur(el); } catch (err) { meld(err.offline ? 'Geen internetverbinding. Probeer het straks opnieuw.' : err.message, true); instellingenScherm(); }
});

document.addEventListener('submit', (e) => {
  const f = e.target.closest('form[data-form]');
  if (!f) return;
  e.preventDefault();
  // Lijst: direct lokaal, zonder te wachten op de verbinding.
  if (f.dataset.form === 'lijstnieuw') { stopDicteren(); voegTekstToe(f.tekst.value); f.tekst.value = ''; f.tekst.focus(); return; }
  if (f.dataset.form === 'wens') {
    const knop = f.querySelector('button:not([type="button"])'); knop.disabled = true;
    kl.bewaarWens(f).then(() => { vel.close(); meld('Bewaard'); if (location.hash !== '#/wensen') location.hash = '#/wensen'; else route(); })
      .catch((err) => { if (err.uitgelogd) { vel.close(); return inlogScherm('Log opnieuw in.'); } f.querySelector('.foutregel').textContent = err.offline ? 'Geen internetverbinding. Probeer het straks opnieuw.' : err.message; })
      .finally(() => { knop.disabled = false; });
    return;
  }
  if (f.dataset.form === 'techniek' || f.dataset.form === 'techprijs') {
    const knop = f.querySelector('button:not([type="button"])'); knop.disabled = true;
    tc.formulier(f).then((tekst) => { vel.close(); meld(tekst); if (location.hash !== '#/techniek') location.hash = '#/techniek'; else route(); })
      .catch((err) => { if (err.uitgelogd) { vel.close(); return inlogScherm('Log opnieuw in.'); } f.querySelector('.foutregel').textContent = err.offline ? 'Geen internetverbinding. Probeer het straks opnieuw.' : err.message; })
      .finally(() => { knop.disabled = false; });
    return;
  }
  if (f.dataset.form === 'bonregel' || f.dataset.form === 'bonkop' || f.dataset.form === 'apparaat') {
    const knop = f.querySelector('button:not([type="button"])'); knop.disabled = true;
    (f.dataset.form === 'apparaat' ? ap.formulier(f) : bn.formulier(f)).then((tekst) => { vel.close(); meld(typeof tekst === 'string' ? tekst : 'Opgeslagen'); route(); })
      .catch((err) => { if (err.uitgelogd) { vel.close(); return inlogScherm('Log opnieuw in.'); } f.querySelector('.foutregel').textContent = err.offline ? 'Geen internetverbinding. Probeer het straks opnieuw.' : err.message; })
      .finally(() => { knop.disabled = false; });
    return;
  }
  if (f.dataset.form === 'seizoenen') {
    const knop = f.querySelector('button:not([type="button"])'); knop.disabled = true;
    sz.bewaarFormulier(f).then(() => { vel.close(); meld('Seizoenskalender bewaard'); route(); })
      .catch((err) => { if (err.uitgelogd) { vel.close(); return inlogScherm('Log opnieuw in.'); } f.querySelector('.foutregel').textContent = err.offline ? 'Geen internetverbinding. Probeer het straks opnieuw.' : err.message; })
      .finally(() => { knop.disabled = false; });
    return;
  }
  if (f.dataset.form === 'kind') {
    const knop = f.querySelector('button:not([type="button"])'); knop.disabled = true;
    kk.bewaarKind(f).then(() => { vel.close(); meld('Opgeslagen'); route(); })
      .catch((err) => { if (err.uitgelogd) { vel.close(); return inlogScherm('Log opnieuw in.'); } f.querySelector('.foutregel').textContent = err.offline ? 'Geen internetverbinding. Probeer het straks opnieuw.' : err.message; })
      .finally(() => { knop.disabled = false; });
    return;
  }
  if (f.dataset.form === 'item') {
    try { bewaarItem(f); vel.close(); } catch (err) { f.querySelector('.foutregel').textContent = err.message; }
    return;
  }
  verwerkFormulier(f);
});

document.addEventListener('click', async (e) => {
  const el = e.target.closest('[data-doe],[data-product],[data-filter],[data-thema],[data-koppel],[data-koppelfilter],[data-weekwinkel],[data-vink],[data-item],[data-voorstel],[data-negeer],[data-lijstwinkel],[data-eigen],[data-kaart],[data-kk],[data-kkwinkel],[data-wmaatstd],[data-kkkind],[data-wens],[data-wensbekijk],[data-bon],[data-app],[data-tech],[data-delen],[data-b5],[data-seizoen]');
  if (!el) return;
  try {
    if (el.dataset.vink) {
      const i = lijst.find((x) => x.id === el.dataset.vink);
      if (i) lijstWijzig({ soort: 'wijzig', id: i.id, velden: { afgevinkt: !i.afgevinkt } });
      return;
    }
    if (el.dataset.bon) { if (await bn.klik(el, kkCtx)) await route(); return; }
    if (el.dataset.app === 'opvolger') { const a = ap.vind(el.dataset.id); tc.nieuwVel(kkCtx, { titel: ('Opvolger ' + (a?.naam || '')).slice(0, 120), apparaat_id: a?.id }); return; }
    if (el.dataset.seizoen) { sz.klik(el, kkCtx, kl.wensVel); return; }
    if (el.dataset.b5) {
      const wat = el.dataset.b5;
      if (wat === 'negeer') { pz.negeerVoorstel(el.dataset.sleutel); return route(); }
      if (wat === 'nieuw') {
        const g = pz.nieuwVoorstel(el.dataset.key);
        if (g) productVel({ naam: g.naam.slice(0, 80), normale_prijs: g.prijs }, g.key);
        return;
      }
      if (wat === 'prijs') {
        el.disabled = true;
        const r = await api.wijzig('kp_producten', 'id=eq.' + el.dataset.id, { normale_prijs: Number(el.dataset.prijs) });
        const i = producten.findIndex((p) => p.id === r.id); if (i >= 0) producten[i] = r; bewaar('producten', producten);
        meld('Normale prijs aangepast'); return route();
      }
    }
    if (el.dataset.app) { if (await ap.klik(el, kkCtx, bn.huidig)) await route(); return; }
    if (el.dataset.tech) { if (await tc.klik(el, kkCtx, (a) => ap.nieuwVel(kkCtx, a))) await route(); return; }
    if (el.dataset.delen) {
      const g = gedeeldWacht; gedeeldWacht = null;
      if (el.dataset.delen === 'tech') { location.hash = '#/techniek'; await route(); return tc.nieuwVel(kkCtx, g); }
      location.hash = '#/wensen'; await route(); return kl.wensVel(kkCtx, null, g);
    }
    if (el.dataset.wensbekijk) { kl.bekeken(el.dataset.wensbekijk); return; } // link opent gewoon
    if (el.dataset.wens) { if (await kl.wensKlik(el, kkCtx)) await route(); return; }
    if (el.dataset.kkkind) { kl.kiesKind(el.dataset.kkkind); return kl.volgScherm(kkCtx); }
    if (el.dataset.wmaatstd) {
      el.disabled = true;
      try { await kl.neemWinkelMaatOver(el.dataset.wmaatstd); meld('Overgenomen'); } finally { el.disabled = false; }
      return kl.volgScherm(kkCtx);
    }
    if (el.dataset.kkwinkel) {
      el.disabled = true;
      try { await kl.kiesWinkel(el.dataset.kkwinkel); } finally { el.disabled = false; }
      return kl.volgScherm(kkCtx);
    }
    if (el.dataset.kk) { if (await kk.klik(el, kkCtx)) await route(); return; }
    if (el.dataset.eigen) { e.preventDefault(); return eigenVel(el.dataset.eigen === 'nieuw' ? null : eigenActies.find((x) => x.id === el.dataset.eigen)); }
    if (el.dataset.kaart) {
      const k = el.dataset.kaart;
      const nieuw = el.checked ? [...new Set([...kaarten, k])] : kaarten.filter((x) => x !== k);
      try {
        await api.bewaarRij('kp_instellingen', { sleutel: 'kaarten', waarde: nieuw, gewijzigd_op: new Date().toISOString() }, 'sleutel');
        kaarten = nieuw; bewaar('kaarten', kaarten); meld('Opgeslagen');
      } catch (err) { el.checked = !el.checked; throw err; }
      return;
    }
    if (el.dataset.item) { const i = lijst.find((x) => x.id === el.dataset.item); if (i) itemVel(i); return; }
    if (el.dataset.lijstwinkel) {
      lijstWinkel = el.dataset.lijstwinkel; bewaar('lijstWinkel', lijstWinkel);
      document.querySelectorAll('[data-lijstwinkel]').forEach((b) => b.setAttribute('aria-pressed', b === el));
      return tekenLijstInhoud();
    }
    if (el.dataset.voorstel) {
      const r = lijstVoorstellen().find((x) => x.p.id === el.dataset.voorstel);
      if (r) lijstWijzig({ soort: 'nieuw', rij: nieuweRij(r.p, r.beste) });
      return;
    }
    if (el.dataset.negeer) { genegeerd = [...genegeerd.slice(-200), el.dataset.negeer]; bewaar('genegeerd', genegeerd); return tekenLijstInhoud(); }
    if (el.dataset.weekwinkel) { weekWinkel = el.dataset.weekwinkel; bewaar('weekWinkel', weekWinkel); return weekScherm(); }
    if (el.dataset.filter) { filter = el.dataset.filter; return productenScherm(); }
    if (el.dataset.koppelfilter) { koppelFilter = el.dataset.koppelfilter; return koppelScherm(false); }
    if (el.dataset.koppel) {
      const pid = el.dataset.pid || el.closest('[data-pid]').dataset.pid;
      el.closest('.koppelkaart').querySelectorAll('button').forEach((b) => { b.disabled = true; });
      try {
        await koppel(el.dataset.koppel, el.dataset.a, pid);
      } finally {
        await koppelScherm(false);
        zetTabs();
      }
      return;
    }
    if (el.dataset.thema !== undefined) {
      bewaar('thema', el.dataset.thema || null);
      window.zetThema(el.dataset.thema);
      return instellingenScherm();
    }
    if (el.dataset.product !== undefined) return productVel(producten.find((p) => p.id === el.dataset.product));
    const doe = el.dataset.doe;
    if (doe === 'sluit') return vel.close();
    if (doe === 'inspreken') return dicteer(el, document.getElementById('nieuwItem'));
    if (doe === 'opnieuw') return start();
    if (doe === 'allevoorstellen') {
      const rv = lijstVoorstellen().filter((r) => lijstWinkel === 'alle' || r.beste.winkel === lijstWinkel);
      // Elk als eigen wijziging in de wachtrij, zodat het ook zonder bereik bewaard blijft.
      for (const r of rv) { const op = { soort: 'nieuw', rij: nieuweRij(r.p, r.beste) }; pasToe(op); wachtrij.push(op); }
      bewaar('lijst', lijst); bewaar('wachtrij', wachtrij);
      tekenLijstInhoud(); zetTabs(); verstuurWachtrij();
      return meld(`${rv.length} op de lijst gezet`);
    }
    if (doe === 'opruimen') {
      const ids = lijst.filter((i) => i.afgevinkt).map((i) => i.id);
      if (ids.length) lijstWijzig({ soort: 'klaar', ids });
      return meld('Opgeruimd. De besparing blijft bewaard.');
    }
    if (doe === 'eigenwis') {
      const id = el.closest('form').dataset.id;
      await api.verwijder('kp_eigen_acties', 'id=eq.' + id);
      eigenActies = eigenActies.filter((x) => x.id !== id); bewaar('eigenActies', eigenActies);
      vel.close(); meld('Verwijderd');
      return route();
    }
    if (doe === 'itemwis') {
      const id = el.closest('form').dataset.id;
      vel.close();
      return lijstWijzig({ soort: 'wis', id });
    }
    if (doe === 'ververs') {
      el.disabled = true;
      const n = await api.rpc('kp_ververs', {});
      meld(n ? 'Bezig met ophalen. Kijk over een paar minuten opnieuw.' : 'Het ophalen loopt al, of alles is al bijgewerkt.');
      return;
    }
    if (doe === 'meldaan' || doe === 'melduit') {
      el.disabled = true;
      try {
        if (doe === 'meldaan') { await meldingen.aanzetten(); meld('Meldingen staan aan op deze telefoon'); }
        else { await meldingen.uitzetten(); meld('Meldingen staan uit op deze telefoon'); }
      } finally { el.disabled = false; }
      return instellingenScherm();
    }
    if (doe === 'meldtest') {
      el.disabled = true;
      try { await meldingen.test(); meld('Testmelding verstuurd. Hij komt binnen een paar seconden binnen.'); } finally { el.disabled = false; }
      return;
    }
    if (doe === 'uitloggen') {
      if (wachtrij.length && !confirm(`Er ${wachtrij.length === 1 ? 'wacht nog 1 wijziging' : `wachten nog ${wachtrij.length} wijzigingen`} op bereik. Toch uitloggen? Die gaan dan verloren.`)) return;
      live.stop();
      // Meldingen van dit account niet meer naar deze telefoon (iemand anders kan hier inloggen).
      try { await meldingen.uitzetten(); } catch (e) { /* zonder bereik: de server ruimt het later op */ }
      await api.uitloggen();
      ['lid', 'producten', 'kandidaten', 'ophaallog', 'lijst', 'wachtrij'].forEach((k) => bewaar(k, null));
      producten = []; kandidaten = []; ophaallog = []; lijst = []; wachtrij = []; eigenActies = []; afgevinktGeschiedenis = []; kk.wis(); kl.wis(); bn.wis(); ap.wis(); tc.wis(); pz.wis(); sz.wis();
      return inlogScherm();
    }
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
  if (document.visibilityState === 'visible' && api.ingelogd() && !vel.open && ['', 'producten', 'koppelen', 'lijst', 'bespaard', 'kinderen', 'volgen', 'wensen'].includes(scherm.dataset.pagina)) route();
});
// Weer bereik: wachtende wijzigingen versturen.
window.addEventListener('online', () => { if (api.ingelogd() && wachtrij.length) verstuurWachtrij(); });
document.addEventListener('toggle', (e) => {
  if (e.target.classList && e.target.classList.contains('voorstellen')) bewaar('voorstellenOpen', e.target.open);
}, true);

window.addEventListener('hashchange', route);
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installeer = e; });
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => { /* zonder werkt de app ook */ });

start();
