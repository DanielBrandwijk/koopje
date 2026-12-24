// Prijzen, stap B3: wat je echt betaalde, per product en winkel, waar het kan per kilo, liter of stuk.
// Bron: bonregels die aan een product gekoppeld zijn (zie B2), korting op die regel al eraf.
import * as api from './api.js';
import { esc, euro, lees, bewaar, getalTekst } from './hulp.js';

let alle = lees('prijzen', []);

const PER = { kg: 'kilo', l: 'liter', stuk: 'stuk', wasbeurt: 'wasbeurt' };
const datumKort = (d) => (d ? new Date(d + 'T12:00').toLocaleDateString('nl-NL', { day: 'numeric', month: 'short', year: '2-digit' }) : '–');
const product = (id) => lees('producten', []).find((p) => p.id === id);
const naam = (p) => (p ? p.naam + (p.variant ? ' ' + p.variant : '') : 'Onbekend product');
const winkelVan = (r) => r.winkel || 'Onbekende winkel';
// Vergelijkbare prijs: per kilo/liter/… als dat kan, anders per stuk.
const vergelijk = (r) => (r.per_eenheid !== null ? Number(r.per_eenheid) : r.per_stuk !== null ? Number(r.per_stuk) : null);
const perTekst = (r) => (r.per_eenheid !== null ? `${euro(r.per_eenheid)} per ${PER[r.basis] || r.basis}` : r.per_stuk !== null ? `${euro(r.per_stuk)} per stuk` : '');
const gemiddeld = (l) => (l.length ? l.reduce((s, x) => s + x, 0) / l.length : null);

export async function laad() {
  try {
    alle = await api.haal('kp_prijzen', 'select=id,bon_id,product_id,winkel_code,winkel,datum,aantal,eenheid,bedrag,korting,netto,per_stuk,per_eenheid,basis&order=datum.desc.nullslast&limit=5000');
    bewaar('prijzen', alle);
  } catch (e) { if (!e.offline) throw e; }
}
export const aantalVoor = (pid) => alle.filter((r) => r.product_id === pid).length;

// Samenvatting van een reeks aankopen (nieuwste eerst).
function samen(l) {
  const v = l.map(vergelijk).filter((x) => x !== null);
  const laagste = l.reduce((m, r) => (vergelijk(r) !== null && (!m || vergelijk(r) < vergelijk(m)) ? r : m), null);
  const sinds = new Date(Date.now() - 91 * 864e5).toLocaleDateString('sv-SE');
  const recent = l.filter((r) => r.datum && r.datum >= sinds).map(vergelijk).filter((x) => x !== null);
  return { laatst: l[0], laagste, gem: gemiddeld(v), gem3: gemiddeld(recent), n: l.length };
}
const bedragPer = (bedrag, r) => (bedrag === null ? '–' : `${euro(bedrag)}${r ? ` per ${r.per_eenheid !== null ? PER[r.basis] || r.basis : 'stuk'}` : ''}`);

/* ---------- Overzicht: alle producten die je op bonnen kocht ---------- */
export async function scherm(ctx) {
  const pid = decodeURIComponent(location.hash.split('/')[2] || '');
  const nr = ctx.nr();
  if (pid) await laad(); else await laadVoorstellen();
  if (nr !== ctx.nr()) return;
  if (pid) return productScherm(ctx, pid);
  const per = new Map();
  for (const r of alle) per.set(r.product_id, [...(per.get(r.product_id) || []), r]);
  const rijen = [...per].map(([id, l]) => ({ id, p: product(id), s: samen(l) })).sort((a, b) => b.s.n - a.s.n || naam(a.p).localeCompare(naam(b.p), 'nl'));
  ctx.scherm.innerHTML = `<div class="kop"><h1>Wat je betaalde</h1><a class="knop licht" href="#/bonnen">Bonnen</a></div>
    ${voorstelBlok()}
    ${rijen.length ? '<h2 class="groepkop">Per product</h2>' : ''}
    <p class="klein">Uit je bonnen, met de korting op die regel er al af. Alleen regels die aan een product gekoppeld zijn tellen mee: tik op een bonregel om hem te koppelen.</p>
    ${rijen.length ? `<section class="kaart">${rijen.map(({ id, p, s }) => `<a class="bonrij" href="#/prijzen/${id}">
        <span class="tekst"><b>${esc(naam(p))}</b><small>${s.n}× gekocht · laagst ${esc(perTekst(s.laagste) || euro(s.laagste?.netto))} (${esc(winkelVan(s.laagste))})</small></span>
        <span class="bedrag">${euro(s.laatst.netto)}</span></a>`).join('')}</section>`
      : '<p class="leegte">Nog geen gekoppelde aankopen. Scan een bon en koppel de regels aan je producten.</p>'}`;
}

/* ---------- Eén product ---------- */
function productScherm(ctx, pid) {
  const p = product(pid);
  const l = alle.filter((r) => r.product_id === pid);
  const s = samen(l);
  const perWinkel = new Map();
  for (const r of l) perWinkel.set(winkelVan(r), [...(perWinkel.get(winkelVan(r)) || []), r]);
  const winkels = [...perWinkel].map(([w, wl]) => ({ w, s: samen(wl) })).sort((a, b) => (a.s.gem ?? 1e9) - (b.s.gem ?? 1e9));
  const voorbeeld = l.find((r) => vergelijk(r) !== null);
  const normaal = p && p.normale_prijs !== null && p.normale_prijs !== undefined ? Number(p.normale_prijs) : null;
  ctx.scherm.innerHTML = `<div class="kop"><h1>${esc(naam(p))}</h1><a class="knop licht" href="#/prijzen">Terug</a></div>
    ${!l.length ? '<p class="leegte">Nog niet op een bon gevonden. Koppel een bonregel aan dit product.</p>' : `
    <section class="kaart vol">
      <dl class="bontotalen">
        <div><dt>Laatst betaald</dt><dd>${euro(s.laatst.netto)}${Number(s.laatst.aantal) !== 1 ? ` <small>voor ${getalTekst(s.laatst.aantal, 3)} ${s.laatst.eenheid === 'st' ? 'stuks' : s.laatst.eenheid}</small>` : ''} <small>${esc(winkelVan(s.laatst))}, ${datumKort(s.laatst.datum)}</small></dd></div>
        <div><dt>Laagste</dt><dd class="koop">${esc(perTekst(s.laagste))} <small>${esc(winkelVan(s.laagste))}, ${datumKort(s.laagste?.datum)}</small></dd></div>
        <div><dt>Gemiddeld</dt><dd>${bedragPer(s.gem, voorbeeld)}</dd></div>
        ${s.gem3 !== null ? `<div><dt>Laatste 3 maanden</dt><dd>${bedragPer(s.gem3, voorbeeld)}</dd></div>` : ''}
        ${normaal !== null ? `<div><dt>Jouw normale prijs</dt><dd>${euro(normaal)} <small>per verpakking</small></dd></div>` : ''}
      </dl>
      ${voorbeeld && voorbeeld.per_eenheid === null && voorbeeld.eenheid === 'st' ? '<p class="klein">Tip: vul bij het product de verpakking in (bijvoorbeeld 1,5 liter), dan rekent Koopje ook per liter of kilo.</p>' : ''}
    </section>
    ${winkels.length > 1 ? `<h2 class="groepkop">Per winkel (goedkoopste eerst)</h2><section class="kaart">${winkels.map(({ w, s: ws }) => `<div class="bonrij">
        <span class="tekst"><b>${esc(w)}</b><small>${ws.n}× · laagst ${esc(perTekst(ws.laagste))}</small></span>
        <span class="bedrag">${bedragPer(ws.gem, voorbeeld)}</span></div>`).join('')}</section>
      <p class="klein">Bedragen per winkel zijn het gemiddelde.</p>` : ''}
    <h2 class="groepkop">Aankopen (${l.length})</h2>
    <section class="kaart">${l.map((r) => `<a class="bonrij" href="#/bon/${r.bon_id}">
      <span class="tekst"><b>${esc(winkelVan(r))}</b><small>${datumKort(r.datum)}${Number(r.aantal) !== 1 ? ` · ${getalTekst(r.aantal, 3)} ${r.eenheid === 'st' ? 'stuks' : r.eenheid}` : ''}${Number(r.korting) ? ` · ${euro(-r.korting)} korting` : ''} · ${esc(perTekst(r))}</small></span>
      <span class="bedrag">${euro(r.netto)}</span></a>`).join('')}</section>`}
    <p class="klein">Korting die alleen als totaal onderaan de bon staat (zonder regel erbij), telt hier niet mee.</p>`;
}

/* ---------- B4: wat je meestal betaalt (voor "echt goedkoper?") ---------- */
const mediaan = (l) => { if (!l.length) return null; const x = [...l].sort((a, b) => a - b); const m = x.length >> 1; return x.length % 2 ? x[m] : (x[m - 1] + x[m]) / 2; };
// Over het laatste halfjaar, pas vanaf 2 aankopen. stuk = per verpakking, eenheid = per kilo/liter/…
export function gewoonlijk(pid) {
  const sinds = new Date(Date.now() - 183 * 864e5).toLocaleDateString('sv-SE');
  const l = alle.filter((r) => r.product_id === pid && r.datum && r.datum >= sinds);
  if (l.length < 2) return null;
  const stuk = mediaan(l.filter((r) => r.per_stuk !== null).map((r) => Number(r.per_stuk)));
  const eenheid = mediaan(l.filter((r) => r.per_eenheid !== null).map((r) => Number(r.per_eenheid)));
  return { stuk, eenheid, n: l.length };
}

/* ---------- B4: echt bespaard volgens je bonnen ---------- */
const maandag = (d) => { const x = new Date(d); x.setHours(0, 0, 0, 0); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; };
const dag = (d) => d.toLocaleDateString('sv-SE');
// Wat had deze regel gekost tegen je normale prijs (per verpakking)?
function normaalBedrag(r) {
  const p = product(r.product_id);
  if (!p || p.normale_prijs === null || p.normale_prijs === undefined) return null;
  if (r.eenheid === 'st') return Number(p.normale_prijs) * Number(r.aantal);
  if (p.hoeveelheid > 0 && p.eenheid === r.eenheid) return Number(p.normale_prijs) / Number(p.hoeveelheid) * Number(r.aantal);
  return null;
}
export async function bespaardBlok() {
  const nu = new Date();
  const jaar = dag(new Date(nu.getFullYear(), 0, 1));
  let bonnen = lees('bespaard_bonnen', []);
  try {
    const [b] = await Promise.all([
      api.haal('kp_bonnen', `select=id,datum,korting&soort=eq.boodschappen&datum=gte.${jaar}&limit=2000`),
      laad()
    ]);
    bonnen = b; bewaar('bespaard_bonnen', b);
  } catch (e) { if (!e.offline) throw e; }
  if (!bonnen.length) return '';
  const week = dag(maandag(nu)), maand = dag(new Date(nu.getFullYear(), nu.getMonth(), 1));
  const korting = (van) => bonnen.filter((b) => b.datum && b.datum >= van).reduce((t, b) => t + Number(b.korting || 0), 0);
  const regels = alle.filter((r) => r.datum && r.datum >= jaar).map((r) => ({ ...r, normaal: normaalBedrag(r) })).filter((r) => r.normaal !== null);
  const minder = regels.reduce((t, r) => t + Math.max(0, r.normaal - Number(r.netto)), 0);
  const meer = regels.reduce((t, r) => t + Math.max(0, Number(r.netto) - r.normaal), 0);
  const duurst = Object.values(regels.filter((r) => Number(r.netto) - r.normaal > 0.05).reduce((m, r) => {
    const k = r.product_id; m[k] = m[k] || { id: k, b: 0, n: 0 }; m[k].b += Number(r.netto) - r.normaal; m[k].n++; return m; }, {})).sort((a, b) => b.b - a.b).slice(0, 3);
  const dagen = Math.max(7, (nu - new Date(nu.getFullYear(), 0, 1)) / 864e5);
  const ditJaar = korting(jaar);
  return `<h2 class="groepkop">Volgens je bonnen</h2>
    <div class="kaart vol bespaarblok">
      <div><small>Deze week</small><b>${euro(korting(week))}</b></div>
      <div><small>Deze maand</small><b>${euro(korting(maand))}</b></div>
      <div><small>Dit jaar</small><b>${euro(ditJaar)}</b></div>
    </div>
    <p class="klein uitleg">Echte korting die op ${bonnen.length} ${bonnen.length === 1 ? 'bon' : 'bonnen'} stond${ditJaar > 0 ? `; zo doorgaan is ca. <b>${euro(ditJaar / dagen * 365)}</b> per jaar` : ''}.</p>
    ${regels.length ? `<div class="kaart">
      <div class="bonrij"><span class="tekst"><b>Goedkoper dan je normale prijs</b><small>${regels.length} gekoppelde aankopen dit jaar</small></span><span class="bedrag koop">${euro(minder)}</span></div>
      <div class="bonrij"><span class="tekst"><b>Duurder dan je normale prijs</b>${duurst.length ? `<small>Vooral ${duurst.map((d) => esc(naam(product(d.id)))).join(', ')}</small>` : ''}</span><span class="bedrag">${euro(meer)}</span></div>
    </div>` : '<p class="klein">Koppel bonregels aan je producten om te zien of je onder of boven je normale prijs koopt.</p>'}`;
}

/* ---------- B5: voorstellen uit je bonnen ---------- */
const DRIE_MND = 91;
let los = lees('b5_los', []);           // ongekoppelde artikelregels van de laatste 3 maanden
let negeer = lees('b5_negeer', {});     // weggetikte voorstellen (op deze telefoon)
const sindsDrie = () => new Date(Date.now() - DRIE_MND * 864e5).toLocaleDateString('sv-SE');
const rond = (x) => Math.round(x * 100) / 100;
const groepKey = (t) => String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();

export async function laadVoorstellen() {
  try {
    const [l] = await Promise.all([
      api.haal('kp_bonregels', `select=id,sleutel,omschrijving,aantal,eenheid,bedrag,bon_id,kp_bonnen!inner(winkel_code,datum,soort)&product_id=is.null&soort=eq.artikel&bedrag=gt.0&kp_bonnen.soort=eq.boodschappen&kp_bonnen.datum=gte.${sindsDrie()}&limit=5000`),
      laad()
    ]);
    los = l; bewaar('b5_los', l);
  } catch (e) { if (!e.offline) throw e; }
}

// Normale prijs per verpakking uit je bonnen: middelste prijs over 3 maanden, vanaf 3 aankopen.
export function prijsVoorstel(p) {
  const l = alle.filter((r) => r.product_id === p.id && r.datum && r.datum >= sindsDrie());
  if (l.length < 3) return null;
  const perEenh = l.filter((r) => r.per_eenheid !== null && r.basis === p.eenheid).map((r) => Number(r.per_eenheid));
  const perStuk = l.filter((r) => r.per_stuk !== null).map((r) => Number(r.per_stuk));
  const m = p.hoeveelheid > 0 && perEenh.length >= 3 ? mediaan(perEenh) * Number(p.hoeveelheid) : perStuk.length >= 3 ? mediaan(perStuk) : null;
  return m === null ? null : { prijs: rond(m), n: l.length };
}

export function voorstellen() {
  const prods = lees('producten', []);
  const prijs = prods.filter((p) => p.actief !== false).map((p) => ({ p, v: prijsVoorstel(p) }))
    .filter(({ p, v }) => v && (p.normale_prijs === null || p.normale_prijs === undefined || Math.abs(v.prijs - Number(p.normale_prijs)) > Number(p.normale_prijs) * 0.05 + 0.005))
    .filter(({ p, v }) => !negeer['p:' + p.id + ':' + v.prijs]);
  const groepen = new Map();
  for (const r of los) {
    const k = groepKey(r.omschrijving);
    if (k.replace(/[^a-z]/g, '').length < 3) continue;
    const g = groepen.get(k) || { key: k, namen: {}, regels: [] };
    g.namen[r.omschrijving] = (g.namen[r.omschrijving] || 0) + 1;
    g.regels.push(r); groepen.set(k, g);
  }
  const nieuw = [...groepen.values()].map((g) => {
    const naamNu = Object.entries(g.namen).sort((a, b) => b[1] - a[1])[0][0];
    const stuks = g.regels.filter((r) => r.eenheid === 'st').map((r) => Number(r.bedrag) / Number(r.aantal));
    return { ...g, naam: naamNu, n: new Set(g.regels.map((r) => r.bon_id)).size, prijs: stuks.length ? rond(mediaan(stuks)) : null };
  }).filter((g) => g.n >= 3 && !negeer['n:' + g.key]).sort((a, b) => b.n - a.n).slice(0, 20);
  return { prijs, nieuw };
}
export const aantalVoorstellen = () => { const v = voorstellen(); return v.prijs.length + v.nieuw.length; };
export const nieuwVoorstel = (key) => voorstellen().nieuw.find((g) => g.key === key) || null;
export function negeerVoorstel(sleutel) { negeer[sleutel] = Date.now(); bewaar('b5_negeer', negeer); }

// Nieuw product gemaakt vanuit een voorstel: die bonregels koppelen en de winkeltekst onthouden.
export async function koppelVoorstel(key, productId, naamNu) {
  const g = nieuwVoorstel(key);
  if (!g) return;
  const paren = new Map();
  for (const r of g.regels) if (r.sleutel && r.kp_bonnen.winkel_code !== 'overig') paren.set(r.kp_bonnen.winkel_code + '|' + r.sleutel, { winkel_code: r.kp_bonnen.winkel_code, sleutel: r.sleutel });
  for (const x of paren.values()) await api.bewaarRij('kp_afkortingen', { ...x, omschrijving: naamNu.slice(0, 120), product_id: productId, soort: 'artikel' }, 'winkel_code,sleutel');
  const ids = g.regels.map((r) => r.id);
  for (let i = 0; i < ids.length; i += 100) await api.wijzig('kp_bonregels', `id=in.(${ids.slice(i, i + 100).join(',')})`, { product_id: productId }).catch(() => {});
}

function voorstelBlok() {
  const { prijs, nieuw } = voorstellen();
  if (!prijs.length && !nieuw.length) return '';
  return `<h2 class="groepkop">Voorstellen uit je bonnen</h2>
    ${prijs.length ? `<section class="kaart">${prijs.map(({ p, v }) => {
      const oud = p.normale_prijs === null || p.normale_prijs === undefined ? null : Number(p.normale_prijs);
      const eigenKoop = p.koopprijs !== null && p.koopprijs !== undefined;
      return `<div class="voorstelrij"><span class="tekst"><b>${esc(naam(p))}</b>
        <small>Normale prijs ${oud === null ? 'nog leeg' : euro(oud)} → <b>${euro(v.prijs)}</b> (middelste van ${v.n} aankopen in 3 maanden).
        ${eigenKoop ? `Je eigen koopprijs ${euro(p.koopprijs)} blijft.` : `Koopprijs wordt dan ${euro(rond(v.prijs * 0.7))} (30% lager).`}</small></span>
        <span class="knoppen"><button type="button" class="knop licht" data-b5="negeer" data-sleutel="p:${p.id}:${v.prijs}">Nee</button>
        <button type="button" class="knop" data-b5="prijs" data-id="${p.id}" data-prijs="${v.prijs}">Overnemen</button></span></div>`;
    }).join('')}</section>` : ''}
    ${nieuw.length ? `<p class="klein">Dit koop je vaak, maar het is nog geen product. Maak er een vast product van: dan telt het mee in je prijzen en zie je aanbiedingen.</p>
    <section class="kaart">${nieuw.map((g) => `<div class="voorstelrij"><span class="tekst"><b>${esc(g.naam)}</b>
        <small>Op ${g.n} bonnen in 3 maanden${g.prijs !== null ? ` · meestal ${euro(g.prijs)}` : ''}</small></span>
        <span class="knoppen"><button type="button" class="knop licht" data-b5="negeer" data-sleutel="n:${esc(g.key)}">Nee</button>
        <button type="button" class="knop" data-b5="nieuw" data-key="${esc(g.key)}">Product maken</button></span></div>`).join('')}</section>` : ''}`;
}

export function wis() { alle = []; bewaar('prijzen', null); bewaar('bespaard_bonnen', null); los = []; bewaar('b5_los', null); }
