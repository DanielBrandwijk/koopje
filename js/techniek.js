// Techniek, stap T1: een volglijst met links en een doelprijs.
// Koopje kan webshops niet zelf uitlezen; jij vult de prijs in die je ziet. Op zaterdag een herinnering.
// Prijzen vul je zelf in (geen affiliatefeeds). Tip in de app: prijsalarm van Tweakers Pricewatch.
import * as api from './api.js';
import { esc, euro, meld, lees, bewaar, leesGetal, getalTekst } from './hulp.js';

let items = lees('techniek', []);
let geschiedenis = new Map(); // id → [{prijs, op}]
let bewerk = null;

const WINKELS = { 'coolblue.nl': 'Coolblue', 'coolblue.be': 'Coolblue', 'bol.com': 'bol', 'mediamarkt.nl': 'MediaMarkt', 'amazon.nl': 'Amazon',
  'tweakers.net': 'Tweakers', 'alternate.nl': 'Alternate', 'azerty.nl': 'Azerty', 'megekko.nl': 'Megekko', 'paradigit.nl': 'Paradigit',
  'belsimpel.nl': 'Belsimpel', 'gamma.nl': 'GAMMA', 'praxis.nl': 'Praxis', 'karwei.nl': 'Karwei', 'ikea.com': 'IKEA', 'blokker.nl': 'Blokker',
  'expert.nl': 'Expert', 'ep.nl': 'EP', 'wehkamp.nl': 'Wehkamp', 'apple.com': 'Apple', 'samsung.com': 'Samsung', 'action.com': 'Action',
  'kruidvat.nl': 'Kruidvat', 'hema.nl': 'HEMA', 'lidl.nl': 'Lidl', 'aldi.nl': 'Aldi', 'fonq.nl': 'fonQ', 'bcc.nl': 'BCC' };
export function winkelVan(url) {
  try {
    const host = new URL(url).hostname.replace(/^www\./, '');
    const sleutel = Object.keys(WINKELS).find((k) => host === k || host.endsWith('.' + k));
    if (sleutel) return WINKELS[sleutel];
    const naam = host.split('.').slice(-2, -1)[0] || '';
    return naam.charAt(0).toUpperCase() + naam.slice(1);
  } catch (e) { return ''; }
}

const dagenGeleden = (t) => (t ? Math.floor((Date.now() - Date.parse(t)) / 864e5) : null);
const geleden = (t) => { const d = dagenGeleden(t); return d === null ? '' : d === 0 ? 'vandaag' : d === 1 ? 'gisteren' : `${d} dagen geleden`; };

export async function laad() {
  try {
    items = await api.haal('kp_techniek', 'select=*&order=gekocht.asc,gemaakt_op.desc&limit=300');
    bewaar('techniek', items);
  } catch (e) { if (!e.offline) throw e; }
}
export const openAantal = () => items.filter((i) => !i.gekocht).length;
export const teControleren = () => items.filter((i) => !i.gekocht && (dagenGeleden(i.bekeken_op ?? i.gemaakt_op) ?? 0) >= 7).length;

function stand(i) {
  if (i.gekocht) return '<span class="label">Gekocht</span>';
  if (i.prijs === null) return '<span class="label let">Nog geen prijs ingevuld</span>';
  if (i.doelprijs !== null && Number(i.prijs) <= Number(i.doelprijs)) return `<span class="label goed">Onder je doelprijs!</span>`;
  if (i.doelprijs !== null) return `<span class="label">Nog ${euro(Number(i.prijs) - Number(i.doelprijs))} boven je doel</span>`;
  return '';
}

function rij(i) {
  const prijzen = [
    i.prijs !== null ? `<b>${euro(i.prijs)}</b>${i.prijs_op ? ` <small>(${geleden(i.prijs_op)})</small>` : ''}` : '',
    i.doelprijs !== null ? `doel ${euro(i.doelprijs)}` : '',
    i.laagste !== null && Number(i.laagste) < Number(i.prijs) ? `laagste ${euro(i.laagste)}` : '',
  ].filter(Boolean).join(' · ');
  return `<article class="apparaat${i.gekocht ? ' weg' : ''}">
    <h3>${esc(i.titel)}</h3>
    <p class="klein">${esc([i.winkel, i.categorie].filter(Boolean).join(' · '))}</p>
    ${prijzen ? `<p class="prijsregel">${prijzen}</p>` : ''}
    ${stand(i)}
    ${i.notitie ? `<p class="klein">${esc(i.notitie)}</p>` : ''}
    <div class="knoppen links">
      ${i.url ? `<a class="knop licht" href="${esc(i.url)}" target="_blank" rel="noopener" data-tech="bekijk" data-id="${i.id}">Bekijk</a>` : ''}
      ${i.gekocht ? '' : `<button class="knop licht" data-tech="prijs" data-id="${i.id}">Prijs invullen</button>
      <button class="knop licht" data-tech="gekocht" data-id="${i.id}">Gekocht</button>`}
      <button class="knop licht" data-tech="wijzig" data-id="${i.id}">Wijzigen</button></div>
  </article>`;
}

export async function scherm(ctx) {
  const nr = ctx.nr();
  await laad();
  if (nr !== ctx.nr()) return;
  const open = items.filter((i) => !i.gekocht);
  const raak = open.filter((i) => i.prijs !== null && i.doelprijs !== null && Number(i.prijs) <= Number(i.doelprijs));
  const rest = open.filter((i) => !raak.includes(i));
  const gekocht = items.filter((i) => i.gekocht).slice(0, 20);
  ctx.scherm.innerHTML = `<div class="kop"><h1>Volglijst</h1></div>
    <button class="knop breed" data-tech="nieuw">+ Artikel volgen</button>
    ${raak.length ? `<h2 class="groepkop">Onder je doelprijs (${raak.length})</h2><section class="kaart">${raak.map(rij).join('')}</section>` : ''}
    ${rest.length ? `<h2 class="groepkop">Volgen (${rest.length})</h2><section class="kaart">${rest.map(rij).join('')}</section>` : ''}
    ${!open.length ? '<p class="leegte">Nog niets te volgen. Deel een link vanuit de app van de winkel (Delen › Koopje), of tik op + Artikel volgen.</p>' : ''}
    ${gekocht.length ? `<details class="kaart"><summary>Gekocht (${gekocht.length})</summary>${gekocht.map(rij).join('')}</details>` : ''}
    <p class="klein uitleg">Koopje kan prijzen op webshops niet zelf uitlezen; dat mag meestal niet. Kijk af en toe met Bekijk en vul de prijs in: Koopje onthoudt de laagste. Op zaterdag krijg je een herinnering. Tip: Tweakers Pricewatch kan je ook gratis mailen bij een prijsdaling.</p>`;
}

function vel(ctx, i) {
  bewerk = i;
  const nieuw = !i.id;
  ctx.vel.innerHTML = `<form data-form="techniek" novalidate>
    <h2 id="velKop">${nieuw ? 'Artikel volgen' : 'Wijzigen'}</h2>
    <label class="veld">Link<input name="url" type="url" maxlength="1000" value="${esc(i.url || '')}" placeholder="https://www.coolblue.nl/…"></label>
    <label class="veld">Wat is het?<input name="titel" maxlength="120" required value="${esc(i.titel || '')}" placeholder="Bijvoorbeeld Sony WH-1000XM5"></label>
    <div class="rij"><label class="veld">Winkel<input name="winkel" maxlength="60" value="${esc(i.winkel || '')}"></label>
      <label class="veld">Soort<input name="categorie" maxlength="40" list="techSoorten" value="${esc(i.categorie || '')}" placeholder="Koptelefoon"></label></div>
    <datalist id="techSoorten">${['Laptop', 'Telefoon', 'Tablet', 'Koptelefoon', 'Televisie', 'Monitor', 'Speaker', 'Camera', 'Spelcomputer', 'Keukenapparaat', 'Stofzuiger', 'Wasmachine', 'Gereedschap', 'Smartwatch', 'Printer', 'Router'].map((s) => `<option value="${s}">`).join('')}</datalist>
    <div class="rij"><label class="veld">Prijs nu<input name="prijs" inputmode="decimal" value="${i.prijs === null || i.prijs === undefined ? '' : esc(getalTekst(i.prijs))}" placeholder="0,00"></label>
      <label class="veld">Doelprijs<input name="doelprijs" inputmode="decimal" value="${i.doelprijs === null || i.doelprijs === undefined ? '' : esc(getalTekst(i.doelprijs))}" placeholder="0,00"></label></div>
    <p class="klein">Weet je niet wat een goede prijs is? Kies dan ongeveer 15% onder de prijs van nu.</p>
    <label class="veld">Notitie<textarea name="notitie" maxlength="300" rows="2">${esc(i.notitie || '')}</textarea></label>
    <p class="foutregel" role="alert"></p>
    <div class="knoppen"><button type="button" class="knop licht" data-doe="sluit">Annuleren</button><button class="knop">Opslaan</button></div>
    ${nieuw ? '' : `${i.gekocht ? `<button type="button" class="knop licht breed" data-tech="terug">Toch niet gekocht</button>` : ''}
      <button type="button" class="knop licht breed gevaar" data-tech="wis">Verwijderen</button>`}
  </form>`;
  ctx.vel.showModal();
  const f = ctx.vel.querySelector('form');
  // Link geplakt: winkel invullen.
  f.url.addEventListener('change', () => { if (!f.winkel.value) f.winkel.value = winkelVan(f.url.value.trim()); });
  // Prijs nu ingevuld, nog geen doel: 15% eronder voorstellen.
  f.prijs.addEventListener('change', () => {
    const p = leesGetal(f.prijs.value);
    if (!f.doelprijs.value && p > 0) f.doelprijs.value = getalTekst(Math.floor(p * 0.85));
  });
}
export const nieuwVel = (ctx, voorinvul = {}) => vel(ctx, { ...voorinvul, winkel: voorinvul.winkel || (voorinvul.url ? winkelVan(voorinvul.url) : '') });

function prijsVel(ctx, i) {
  bewerk = i;
  ctx.vel.innerHTML = `<form data-form="techprijs" novalidate>
    <h2 id="velKop">Prijs van ${esc(i.titel)}</h2>
    ${i.url ? `<p><a href="${esc(i.url)}" target="_blank" rel="noopener" data-tech="bekijk" data-id="${i.id}">Open de winkel</a> en vul de prijs in die je ziet.</p>` : ''}
    <label class="veld">Prijs nu<input name="prijs" inputmode="decimal" autofocus value="" placeholder="${i.prijs === null ? '0,00' : esc(getalTekst(i.prijs))}"></label>
    <div id="techGeschiedenis" class="klein"></div>
    <p class="foutregel" role="alert"></p>
    <div class="knoppen"><button type="button" class="knop licht" data-doe="sluit">Annuleren</button><button class="knop">Opslaan</button></div>
  </form>`;
  ctx.vel.showModal();
  api.haal('kp_techniek_prijzen', 'select=prijs,op&techniek_id=eq.' + i.id + '&order=op.desc&limit=8').then((l) => {
    const d = ctx.vel.querySelector('#techGeschiedenis');
    if (d && l.length) d.innerHTML = 'Eerder: ' + l.map((p) => `${euro(p.prijs)} <small>(${new Date(p.op).toLocaleDateString('nl-NL', { day: 'numeric', month: 'short' })})</small>`).join(' · ');
  }).catch(() => {});
}

export async function formulier(f) {
  const prijs = leesGetal(f.prijs.value);
  if (Number.isNaN(prijs) || (prijs !== null && (prijs < 0 || prijs >= 1000000))) throw new Error('De prijs klopt niet, bijvoorbeeld 249,00.');
  if (f.dataset.form === 'techprijs') {
    if (prijs === null) throw new Error('Vul de prijs in.');
    await api.wijzig('kp_techniek', 'id=eq.' + bewerk.id, { prijs, bekeken_op: new Date().toISOString() });
    return Number(bewerk.doelprijs) && prijs <= Number(bewerk.doelprijs) ? 'Onder je doelprijs! Tijd om te kopen?' : 'Prijs bewaard';
  }
  const titel = f.titel.value.trim();
  const url = f.url.value.trim();
  if (url && !/^https?:\/\/\S+$/i.test(url)) throw new Error('De link moet met https:// beginnen.');
  if (!titel) throw new Error('Vul in wat het is.');
  const doelprijs = leesGetal(f.doelprijs.value);
  if (Number.isNaN(doelprijs) || (doelprijs !== null && (doelprijs <= 0 || doelprijs >= 1000000))) throw new Error('De doelprijs klopt niet.');
  const rij = { titel, url: url || null, winkel: f.winkel.value.trim() || (url ? winkelVan(url) : null) || null, categorie: f.categorie.value.trim() || null,
    doelprijs, notitie: f.notitie.value.trim() || null };
  if (prijs !== null) rij.prijs = prijs;
  if (bewerk?.id) await api.wijzig('kp_techniek', 'id=eq.' + bewerk.id, rij);
  else await api.voegToe('kp_techniek', { ...rij, apparaat_id: bewerk?.apparaat_id || null, bekeken_op: new Date().toISOString() });
  return 'Opgeslagen';
}

// Klikken op data-tech. Geeft true als het scherm opnieuw getekend moet worden.
export async function klik(el, ctx, apparaatVel) {
  const i = items.find((x) => x.id === el.dataset.id) || bewerk;
  const wat = el.dataset.tech;
  if (wat === 'nieuw') { vel(ctx, {}); return false; }
  if (wat === 'wijzig' && i) { vel(ctx, i); return false; }
  if (wat === 'prijs' && i) { prijsVel(ctx, i); return false; }
  if (wat === 'bekijk' && i) { api.wijzig('kp_techniek', 'id=eq.' + i.id, { bekeken_op: new Date().toISOString() }).catch(() => {}); return false; }
  if (wat === 'gekocht' && i) {
    await api.wijzig('kp_techniek', 'id=eq.' + i.id, { gekocht: true });
    await scherm(ctx);
    // Meteen bij de apparaten zetten, met garantie.
    apparaatVel({ naam: i.titel, winkel: i.winkel, prijs: i.prijs, garantie_maanden: 24, aankoopdatum: new Date().toLocaleDateString('sv-SE') });
    meld('Gekocht! Bewaar het meteen bij je apparaten.');
    return false;
  }
  if (wat === 'terug' && i) { await api.wijzig('kp_techniek', 'id=eq.' + i.id, { gekocht: false }); ctx.vel.close(); meld('Terug op de volglijst'); return true; }
  if (wat === 'wis' && i) {
    if (!confirm(`${i.titel} niet meer volgen?`)) return false;
    await api.verwijder('kp_techniek', 'id=eq.' + i.id);
    ctx.vel.close(); meld('Verwijderd');
    return true;
  }
  return false;
}

export function wis() { items = []; bewerk = null; bewaar('techniek', null); }
