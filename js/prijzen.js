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
  await laad();
  if (nr !== ctx.nr()) return;
  if (pid) return productScherm(ctx, pid);
  const per = new Map();
  for (const r of alle) per.set(r.product_id, [...(per.get(r.product_id) || []), r]);
  const rijen = [...per].map(([id, l]) => ({ id, p: product(id), s: samen(l) })).sort((a, b) => b.s.n - a.s.n || naam(a.p).localeCompare(naam(b.p), 'nl'));
  ctx.scherm.innerHTML = `<div class="kop"><h1>Wat je betaalde</h1><a class="knop licht" href="#/bonnen">Bonnen</a></div>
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

export function wis() { alle = []; bewaar('prijzen', null); }
