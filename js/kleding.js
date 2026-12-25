// Kinderkleding, deel K2: per kind winkels en categorieën volgen, en een wensenlijst.
// Aanbiedingen worden niet automatisch opgehaald (geen openbare site, dus geen affiliatefeeds): zoeklinks in de juiste maat.
import * as api from './api.js';
import * as kk from './kinderen.js';
import { esc, euro, meld, lees, bewaar, leesGetal } from './hulp.js';

export const WINKELS = {
  hema: { naam: 'HEMA', domein: 'hema.nl' },
  cna: { naam: 'C&A', domein: 'c-and-a.com' },
  wehkamp: { naam: 'Wehkamp', domein: 'wehkamp.nl' },
  zeeman: { naam: 'Zeeman', domein: 'zeeman.com' },
  hm: { naam: 'H&M', domein: 'hm.com' },
  zalando: { naam: 'Zalando', domein: 'zalando.nl' },
  decathlon: { naam: 'Decathlon', domein: 'decathlon.nl' },
  kiabi: { naam: 'Kiabi', domein: 'kiabi.nl' },
  lidl: { naam: 'Lidl', domein: 'lidl.nl' },
  scapino: { naam: 'Scapino', domein: 'scapino.nl' },
  vanharen: { naam: 'vanHaren', domein: 'vanharen.nl' },
  bristol: { naam: 'Bristol', domein: 'bristol.nl' },
  vinted: { naam: 'Vinted', domein: 'vinted.nl' },
  kleertjes: { naam: 'Kleertjes.com', domein: 'kleertjes.com' },
  mango: { naam: 'Mango', domein: 'mango.com' }
};
// [code, naam, zoekwoord, schoenmaat?]
export const CATEGORIEEN = [
  ['jassen', 'Jassen', 'jas'], ['regenkleding', 'Regenkleding', 'regenjas'], ['broeken', 'Broeken', 'broek'],
  ['shirts', 'Shirts en truien', 'trui'], ['jurken', 'Jurken en rokken', 'jurk'], ['sport', 'Sportkleding', 'sportkleding'],
  ['pyjamas', "Pyjama's", 'pyjama'], ['ondergoed', 'Ondergoed en sokken', 'ondergoed'], ['zwemkleding', 'Zwemkleding', 'zwemkleding'],
  ['schoenen', 'Schoenen', 'schoenen', true], ['laarzen', 'Laarzen', 'laarzen', true]
];
const KORTINGEN = [0, 10, 20, 30, 40, 50, 60, 70];

let volgen = lees('kkVolgen', []);
let wensen = lees('kkWensen', []);
let kindKeuze = lees('kkKind', null);
export const openWensen = () => wensen.filter((w) => !w.gekocht).length;

const winkelVanUrl = (u) => {
  try {
    const host = new URL(u).hostname.replace(/^www\./, '');
    const w = Object.values(WINKELS).find((x) => host === x.domein || host.endsWith('.' + x.domein) || host.startsWith(x.domein.split('.')[0] + '.'));
    return w ? w.naam : host;
  } catch (e) { return ''; }
};
// Broeken gaan op de ondermaat, schoenen en laarzen op de schoenmaat, de rest op de bovenmaat.
export const ONDER = ['broeken'];
const soortVan = (cat) => (cat[3] ? 'schoen' : ONDER.includes(cat[0]) ? 'onder' : 'boven');
const maatVoor = (k, cat, winkel = null) => kk.maatBij(k, soortVan(cat), winkel);
// Winkelcode bij een link (voor de maat van die winkel).
const winkelCode = (u) => { try { const host = new URL(u).hostname.replace(/^www\./, ''); return Object.keys(WINKELS).find((c) => { const d = WINKELS[c].domein; return host === d || host.endsWith('.' + d) || host.startsWith(d.split('.')[0] + '.'); }) || null; } catch (e) { return null; } };
function zoekLink(code, woord, maat) {
  const q = `${woord} ${maat.replace('–', '-')}`.trim();
  if (code === 'vinted') return `https://www.vinted.nl/catalog?search_text=${encodeURIComponent(q)}&order=newest_first`;
  return `https://www.google.com/search?q=${encodeURIComponent(`site:${WINKELS[code].domein} kinder ${q}`)}`;
}

async function laadVolgen() {
  try {
    [volgen, wensen] = await Promise.all([
      api.haal('kk_volgen', 'select=*'),
      api.haal('kk_wensen', 'select=*&order=gemaakt_op.desc')
    ]);
    bewaar('kkVolgen', volgen); bewaar('kkWensen', wensen);
  } catch (e) { if (!e.offline) throw e; }
}

/* ---------- Maat per winkel ---------- */
// Wat een winkel meestal doet (december 2026: HEMA, Zeeman, C&A, Wehkamp op eigen site; Lidl via lidl.de; H&M, Kiabi, Decathlon blokkeerden, die komen uit productlabels en productpagina's). 'std' is wat
// "Neem over" erbij zet (kleiner/groter blijft zoals je het had). Zonder std: niets over te nemen.
const GEWOONTE = {
  hm: { tekst: 'Dubbele maten, zoals 110/116. Valt volgens ouders vaak ruim.', std: { dubbel: true } },
  hema: { tekst: 'Shirts en truien in dubbele maten (110/116), broeken en jeans in enkele maten (110). Valt volgens ouders vaak ruim.', std: { dubbel: true } },
  zeeman: { tekst: 'Vooral dubbele maten (98/104, 110/116). Valt volgens ouders vaak klein: kies dan zelf 1 maat groter.', std: { dubbel: true } },
  lidl: { tekst: 'Dubbele maten (98/104, 110/116).', std: { dubbel: true } },
  cna: { tekst: 'Enkele maten, van 92 tot 176.' },
  wehkamp: { tekst: 'Enkele maten, maar het hangt af van het merk. Kijk bij het artikel.' },
  zalando: { tekst: 'Hangt af van het merk. Kijk bij het artikel.' },
  decathlon: { tekst: 'Maat in cm met leeftijd, zoals 113–122 cm (5–6 jaar). Zoek met je gewone maat.' },
  kiabi: { tekst: 'Maat vaak in jaren, zoals 5 jaar. Niet kunnen nakijken: check de maattabel bij het artikel.' },
  vinted: { tekst: 'Tweedehands: de maat hangt af van het merk.' },
  kleertjes: { tekst: 'Enkele maten (74 t/m 176), van veel merken. Elk merk valt anders: kijk bij het artikel.' },
  mango: { tekst: 'Niet kunnen nakijken: check de maattabel bij het artikel.' },
  scapino: { tekst: 'Vooral schoenen van verschillende merken. Kijk bij het artikel.' },
  vanharen: { tekst: 'Vooral schoenen van verschillende merken. Kijk bij het artikel.' },
  bristol: { tekst: 'Schoenen en kleding van verschillende merken. Kijk bij het artikel.' }
};
const zelfde = (a, b) => !!a.dubbel === !!b.dubbel;
const STAPPEN = [[-1, '1 maat kleiner'], [0, 'Gewone maat'], [1, '1 maat groter'], [2, '2 maten groter']];
function winkelMatenBlok(k, winkels) {
  const voorbeeld = (c) => [k.kledingmaat && 'boven ' + kk.maatBij(k, 'boven', c), k.ondermaat && 'onder ' + kk.maatBij(k, 'onder', c), k.schoenmaat && 'schoen ' + kk.maatBij(k, 'schoen', c)].filter(Boolean).join(' · ');
  return `<section class="kaart vol"><h2>Maat per winkel</h2>
    <p class="klein">Valt een winkel klein of groot, of werkt hij met dubbele maten zoals 110/116? Stel het hier in. Groeit ${esc(k.naam)}, dan schuift dit vanzelf mee.</p>
    ${winkels.map((c) => {
      const w = kk.winkelInstelling(k, c);
      const g = GEWOONTE[c];
      return `<div class="winkelmaat"><b>${esc(WINKELS[c].naam)}</b>
        ${g ? `<p class="gewoonte">Meestal: ${esc(g.tekst)}${g.std && !zelfde(w, g.std) ? ` <button type="button" class="klein-knop" data-wmaatstd="${c}">Neem over</button>` : ''}</p>` : ''}
        <div class="rij">
          <label class="veld">Kleding<select data-volg="wmaat" data-winkel="${c}" data-veld="stap">${STAPPEN.map(([s, t]) => `<option value="${s}" ${(w.stap || 0) === s ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
          <label class="veld">Schoenen<select data-volg="wmaat" data-winkel="${c}" data-veld="schoen">${STAPPEN.slice(0, 3).map(([s, t]) => `<option value="${s}" ${(w.schoen || 0) === s ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
        </div>
        <label class="vink"><input type="checkbox" data-volg="wmaat" data-winkel="${c}" data-veld="dubbel" ${w.dubbel ? 'checked' : ''}> Dubbele maten (110/116)</label>
        ${voorbeeld(c) ? `<small>Hier: ${esc(voorbeeld(c))}</small>` : ''}</div>`;
    }).join('')}
  </section>`;
}
async function winkelMaatWijzig(el, k) {
  const c = el.dataset.winkel, veld = el.dataset.veld;
  if (!WINKELS[c] || !['stap', 'schoen', 'dubbel'].includes(veld)) return false;
  const alle = { ...(k.winkelmaten || {}) };
  const w = { ...(alle[c] || {}) };
  w[veld] = veld === 'dubbel' ? el.checked : Number(el.value);
  if (!w.stap) delete w.stap; if (!w.schoen) delete w.schoen; if (!w.dubbel) delete w.dubbel;
  if (Object.keys(w).length) alle[c] = w; else delete alle[c];
  await api.wijzig('kk_kinderen', 'id=eq.' + k.id, { winkelmaten: alle });
  k.winkelmaten = alle;
  return true;
}

export async function neemWinkelMaatOver(c) {
  const k = kk.alle().find((x) => x.id === kindKeuze);
  const g = GEWOONTE[c];
  if (!k || !g || !g.std) return;
  const alle = { ...(k.winkelmaten || {}) };
  alle[c] = { ...(alle[c] || {}), ...g.std };
  await api.wijzig('kk_kinderen', 'id=eq.' + k.id, { winkelmaten: alle });
  k.winkelmaten = alle;
}

/* ---------- Volgen ---------- */
export async function volgScherm(ctx) {
  const nr = ctx.nr();
  await Promise.all([kk.laad(), laadVolgen()]);
  if (nr !== ctx.nr()) return;
  const kinderen = kk.alle();
  if (!kinderen.length) {
    ctx.scherm.innerHTML = `<div class="kop"><h1>Volgen</h1></div><div class="kaart vol"><h2>Eerst een kind toevoegen</h2>
      <p class="klein">Voeg bij Kinderen jullie kinderen toe met hun maten. Daarna kies je hier wat je per kind wilt volgen.</p><a class="knop" href="#/kinderen">Naar Kinderen</a></div>`;
    return;
  }
  if (!kinderen.some((k) => k.id === kindKeuze)) kindKeuze = kinderen[0].id;
  const k = kinderen.find((x) => x.id === kindKeuze);
  const rij = (c) => volgen.find((v) => v.kind_id === k.id && v.categorie === c) || null;
  const mijnWinkels = (k.winkels || []).filter((w) => WINKELS[w]);
  ctx.scherm.innerHTML = `<div class="kop"><h1>Volgen</h1></div>
    ${kinderen.length > 1 ? `<div class="filters" role="group" aria-label="Kind">${kinderen.map((x) => `<button type="button" data-kkkind="${x.id}" aria-pressed="${x.id === k.id}">${esc(x.naam)}</button>`).join('')}</div>` : ''}
    <section class="kaart vol"><h2>Winkels voor ${esc(k.naam)}</h2>
      <div class="kiezers" role="group" aria-label="Winkels">${Object.entries(WINKELS).map(([c, w]) => `<button type="button" data-kkwinkel="${c}" aria-pressed="${mijnWinkels.includes(c)}">${esc(w.naam)}</button>`).join('')}</div></section>
    ${mijnWinkels.length ? winkelMatenBlok(k, mijnWinkels) : ''}
    <section class="kaart vol"><h2>Wat volgen?</h2>
      <p class="klein">Per categorie: vanaf hoeveel korting of onder welke prijs het voor jullie interessant is. ${k.kledingmaat || k.ondermaat || k.schoenmaat ? `Maat: ${[k.kledingmaat && 'boven ' + kk.bovenTekst(k), k.ondermaat && 'onder ' + kk.onderTekst(k), k.schoenmaat && 'schoenen ' + String(Number(k.schoenmaat)).replace('.', ',')].filter(Boolean).join(', ')}.` : ''}</p>
      ${CATEGORIEEN.map((cat) => {
        const [c, naam, woord] = cat;
        const v = rij(c);
        const aan = !!(v && v.actief);
        const maat = maatVoor(k, cat);
        return `<div class="volgrij${aan ? ' aan' : ''}">
          <label class="vink"><input type="checkbox" data-volg="actief" data-cat="${c}" ${aan ? 'checked' : ''}> ${esc(naam)}</label>
          ${aan ? `<div class="rij">
            <label class="veld">Minimaal korting<select data-volg="min_korting" data-cat="${c}">${KORTINGEN.map((p) => `<option value="${p}" ${Number(v.min_korting) === p ? 'selected' : ''}>${p ? p + '%' : 'Maakt niet uit'}</option>`).join('')}</select></label>
            <label class="veld">Of onder<input data-volg="max_prijs" data-cat="${c}" inputmode="decimal" placeholder="€ max" value="${v.max_prijs ? String(v.max_prijs).replace('.', ',') : ''}"></label>
          </div>
          ${mijnWinkels.length ? `<details class="zoeklinks"><summary>Nu zelf zoeken${maat ? ` in maat ${esc(maat)}` : ''}</summary>
            <p>${mijnWinkels.map((w) => { const m = maatVoor(k, cat, w); return `<a href="${esc(zoekLink(w, woord, m))}" target="_blank" rel="noopener">${esc(WINKELS[w].naam)}${m && m !== maat ? ` (${esc(m)})` : ''}</a>`; }).join('')}</p></details>` : ''}` : ''}
        </div>`;
      }).join('')}
    </section>
    <p class="klein uitleg">Koopje haalt kledingaanbiedingen niet zelf op. Met de zoeklinks kijk je meteen in de juiste maat; bewaar wat je mooi vindt op de wensenlijst.</p>`;
}

export async function volgWijzig(el) {
  const k = kk.alle().find((x) => x.id === kindKeuze);
  if (!k) return;
  if (el.dataset.volg === 'wmaat') return winkelMaatWijzig(el, k);
  const c = el.dataset.cat;
  const oud = volgen.find((v) => v.kind_id === k.id && v.categorie === c) || { kind_id: k.id, categorie: c, actief: false, min_korting: 30, max_prijs: null };
  const nieuw = { kind_id: k.id, categorie: c, actief: oud.actief, min_korting: oud.min_korting, max_prijs: oud.max_prijs, gewijzigd_op: new Date().toISOString() };
  if (el.dataset.volg === 'actief') nieuw.actief = el.checked;
  if (el.dataset.volg === 'min_korting') nieuw.min_korting = Number(el.value);
  if (el.dataset.volg === 'max_prijs') {
    const p = leesGetal(el.value);
    if (p !== null && !(p > 0 && p < 10000)) throw new Error('Maximumprijs: een bedrag, bijvoorbeeld 25.');
    nieuw.max_prijs = p === null ? null : Math.round(p * 100) / 100;
  }
  await api.bewaarRij('kk_volgen', nieuw, 'kind_id,categorie');
  volgen = [...volgen.filter((v) => !(v.kind_id === k.id && v.categorie === c)), nieuw];
  bewaar('kkVolgen', volgen);
  return el.dataset.volg === 'actief'; // opnieuw tekenen als er velden bij komen of weggaan
}

export async function kiesWinkel(code) {
  const k = kk.alle().find((x) => x.id === kindKeuze);
  if (!k) return;
  const nu = k.winkels || [];
  const nieuw = nu.includes(code) ? nu.filter((w) => w !== code) : [...nu, code];
  await api.wijzig('kk_kinderen', 'id=eq.' + k.id, { winkels: nieuw });
  k.winkels = nieuw;
}
export function kiesKind(id) { kindKeuze = id; bewaar('kkKind', id); }

/* ---------- Wensen ---------- */
function wensRegel(w) {
  const sub = [winkelVanUrl(w.url || ''), w.maat && 'maat ' + w.maat, w.prijs !== null && w.prijs !== undefined && euro(w.prijs),
    w.doelprijs && 'wacht op ' + euro(w.doelprijs) + ' of minder'].filter(Boolean).map(esc).join(' · ');
  const bekeken = w.bekeken_op ? `bekeken ${new Date(w.bekeken_op).toLocaleDateString('nl-NL', { day: 'numeric', month: 'short' })}` : 'nog niet bekeken';
  return `<div class="wens${w.gekocht ? ' af' : ''}">
    <div class="tekst"><b>${esc(w.titel)}</b>${sub ? `<small>${sub}</small>` : ''}${w.notitie ? `<small>${esc(w.notitie)}</small>` : ''}${w.gekocht ? '' : `<small class="zacht">${bekeken}</small>`}</div>
    <div class="wensknoppen">
      ${w.url && !w.gekocht ? `<a class="knop licht klein-knop" href="${esc(w.url)}" target="_blank" rel="noopener" data-wensbekijk="${w.id}">Bekijk</a>` : ''}
      ${w.gekocht ? '' : `<button class="knop klein-knop" data-wens="gekocht" data-id="${w.id}">Gekocht</button>`}
      <button class="meer" data-wens="bewerk" data-id="${w.id}" aria-label="${esc(w.titel)} wijzigen">⋯</button>
    </div></div>`;
}

export async function wensScherm(ctx) {
  const nr = ctx.nr();
  await Promise.all([kk.laad(), laadVolgen()]);
  if (nr !== ctx.nr()) return;
  const kinderen = kk.alle();
  const open = wensen.filter((w) => !w.gekocht);
  const gekocht = wensen.filter((w) => w.gekocht).slice(0, 20);
  const groepen = [...kinderen.map((k) => [k.naam, open.filter((w) => w.kind_id === k.id)]), ['Algemeen', open.filter((w) => !w.kind_id || !kinderen.some((k) => k.id === w.kind_id))]].filter(([, l]) => l.length);
  ctx.scherm.innerHTML = `<div class="kop"><h1>Wensen</h1></div>
    <button class="knop breed" data-wens="nieuw">+ Artikel bewaren</button>
    ${groepen.length ? groepen.map(([naam, l]) => `<h2 class="groepkop">${esc(naam)}</h2><div class="kaart">${l.map(wensRegel).join('')}</div>`).join('')
      : '<p class="leegte">Nog niets bewaard. Zie je online iets moois voor de kinderen? Bewaar het hier, met de prijs waarop je wilt wachten.</p>'}
    ${gekocht.length ? `<details class="uitklap ingeklapt"><summary>Gekocht (${gekocht.length})</summary><div class="kaart">${gekocht.map(wensRegel).join('')}</div></details>` : ''}
    <div class="kaart vol tip"><b>Tip:</b> deel een artikel vanuit Chrome of de app van een webshop naar Koopje (Delen › Koopje). Dan staat de link er meteen in.</div>
    <p class="klein uitleg">Koopje kan prijzen op webshops niet zelf uitlezen; dat mag meestal niet. Op zaterdag krijg je een melding om je wensen weer even te bekijken.</p>`;
}

export function wensVel(ctx, w, voorinvul = {}) {
  const nieuw = !w;
  const kinderen = kk.alle();
  w = w || { titel: voorinvul.titel || '', url: voorinvul.url || '', kind_id: voorinvul.kind_id || (kinderen.length === 1 ? kinderen[0].id : ''), maat: voorinvul.maat || '', prijs: null, doelprijs: null, notitie: '' };
  const bedrag = (n) => (n === null || n === undefined ? '' : String(n).replace('.', ','));
  ctx.vel.innerHTML = `<form data-form="wens" ${nieuw ? '' : `data-id="${w.id}"`} novalidate>
    <h2 id="velKop">${nieuw ? 'Artikel bewaren' : 'Wens wijzigen'}</h2>
    <label class="veld">Link<input name="url" type="url" inputmode="url" maxlength="1000" placeholder="https://…" value="${esc(w.url || '')}"></label>
    <label class="veld">Wat is het<input name="titel" required maxlength="120" placeholder="Winterjas blauw" value="${esc(w.titel)}"></label>
    <div class="rij">
      <label class="veld">Voor<select name="kind"><option value="">Algemeen</option>${kinderen.map((k) => `<option value="${k.id}" ${w.kind_id === k.id ? 'selected' : ''}>${esc(k.naam)}</option>`).join('')}</select></label>
      <label class="veld">Maat<input name="maat" maxlength="20" placeholder="128" value="${esc(w.maat || '')}"></label>
    </div>
    <div class="rij">
      <label class="veld">Prijs nu<input name="prijs" inputmode="decimal" placeholder="€" value="${bedrag(w.prijs)}"></label>
      <label class="veld">Wachten op<input name="doelprijs" inputmode="decimal" placeholder="€ (mag leeg)" value="${bedrag(w.doelprijs)}"></label>
    </div>
    <label class="veld">Notitie<input name="notitie" maxlength="200" value="${esc(w.notitie || '')}"></label>
    <p class="foutregel" role="alert"></p>
    <div class="knoppen"><button type="button" class="knop licht" data-doe="sluit">Annuleren</button><button class="knop">Opslaan</button></div>
    ${nieuw ? '' : `<div class="knoppen">${w.gekocht ? `<button type="button" class="knop licht" data-wens="terug" data-id="${w.id}">Toch niet gekocht</button>` : ''}<button type="button" class="knop gevaar" data-wens="wis" data-id="${w.id}">Verwijderen</button></div>`}
  </form>`;
  ctx.vel.showModal();
  // Maat alvast invullen met de maat van het gekozen kind.
  const f = ctx.vel.querySelector('form');
  const zetMaat = () => {
    const k = kinderen.find((x) => x.id === f.kind.value);
    if (!k || f.maat.value) return;
    const soort = /schoen|laars|sneaker|sandaal|slipper/i.test(f.titel?.value || '') ? 'schoen'
      : /broek|jeans|legging|short|joggingbroek/i.test(f.titel?.value || '') && k.ondermaat ? 'onder' : 'boven';
    const m = kk.maatBij(k, soort, winkelCode(f.url?.value || ''));
    if (m) f.maat.value = m;
  };
  f.kind.addEventListener('change', zetMaat);
  f.url?.addEventListener('change', zetMaat);
  if (nieuw) zetMaat();
}

// Titel raden uit de link (laatste deel van het adres), als je niets invult.
function titelUitUrl(u) {
  try {
    const delen = new URL(u).pathname.split('/').filter(Boolean).map((d) => decodeURIComponent(d).replace(/\.(html?|aspx?)$/, ''));
    const d = delen.reverse().find((x) => /[a-z]{3,}/i.test(x) && !/^\d+$/.test(x)) || '';
    const t = d.replace(/[-_]+/g, ' ').replace(/\b[a-z0-9]*\d[a-z0-9]*\b/gi, '').replace(/\s+/g, ' ').trim();
    return t ? (t[0].toUpperCase() + t.slice(1)).slice(0, 120) : '';
  } catch (e) { return ''; }
}

export async function bewaarWens(f) {
  const url = f.url.value.trim();
  if (url && !/^https?:\/\/\S+\.\S+/.test(url)) { f.url.focus(); throw new Error('Plak een volledige link, die begint met https://'); }
  const titel = f.titel.value.trim() || titelUitUrl(url);
  if (!titel) { f.titel.focus(); throw new Error('Vul in wat het is.'); }
  const prijs = leesGetal(f.prijs.value), doel = leesGetal(f.doelprijs.value);
  if (prijs !== null && !(prijs >= 0 && prijs < 10000)) { f.prijs.focus(); throw new Error('Prijs: een bedrag, bijvoorbeeld 29,99.'); }
  if (doel !== null && !(doel > 0 && doel < 10000)) { f.doelprijs.focus(); throw new Error('Wachten op: een bedrag, bijvoorbeeld 20.'); }
  const rij = { url: url || null, titel, kind_id: f.kind.value || null, maat: f.maat.value.trim() || null, prijs, doelprijs: doel, notitie: f.notitie.value.trim() || null };
  if (f.dataset.id) await api.wijzig('kk_wensen', 'id=eq.' + f.dataset.id, rij);
  else await api.voegToe('kk_wensen', rij);
}

export async function wensKlik(el, ctx) {
  const w = wensen.find((x) => x.id === el.dataset.id);
  const doe = el.dataset.wens;
  if (doe === 'nieuw') { wensVel(ctx, null); return false; }
  if (doe === 'bewerk' && w) { wensVel(ctx, w); return false; }
  if (!w) return false;
  if (doe === 'gekocht' || doe === 'terug') {
    await api.wijzig('kk_wensen', 'id=eq.' + w.id, { gekocht: doe === 'gekocht' });
    ctx.vel.open && ctx.vel.close();
    meld(doe === 'gekocht' ? 'Mooi! Staat nu bij Gekocht.' : 'Terug op de wensenlijst');
    return true;
  }
  if (doe === 'wis') {
    if (!confirm(`'${w.titel}' verwijderen?`)) return false;
    await api.verwijder('kk_wensen', 'id=eq.' + w.id);
    ctx.vel.close(); meld('Verwijderd');
    return true;
  }
  return false;
}

// Op 'Bekijk' tikken: onthouden wanneer, zonder het openen van de link te hinderen.
export function bekeken(id) {
  const w = wensen.find((x) => x.id === id);
  if (w) w.bekeken_op = new Date().toISOString();
  api.wijzig('kk_wensen', 'id=eq.' + id, { bekeken_op: new Date().toISOString() }).catch(() => {});
}

// Gedeeld vanuit een andere app (share target): link uit de tekst halen.
export function gedeeld(params) {
  const tekst = [params.get('tekst'), params.get('link')].filter(Boolean).join(' ');
  const url = (params.get('link') || (tekst.match(/https?:\/\/\S+/) || [])[0] || '').trim();
  const titel = (params.get('titel') || tekst.replace(url, '').trim()).slice(0, 120);
  return url || titel ? { url, titel } : null;
}

export function wis() { volgen = []; wensen = []; bewaar('kkVolgen', null); bewaar('kkWensen', null); }
