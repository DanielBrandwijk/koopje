// Aankopen, stap A1: overzicht van apparaten met garantie, handleiding en de bon als bewijs.
// Een aankoopbon maakt vanzelf een kaartje per apparaat; je kunt er ook zelf een toevoegen.
import * as api from './api.js';
import { esc, euro, meld, lees, bewaar, leesGetal, getalTekst, plat } from './hulp.js';

const OPSLAG = 'koopje-bonnen';
const BINNENKORT = 31; // dagen: dan staat het apparaat bovenaan en komt er een melding
const MERKEN = ['Philips', 'Samsung', 'LG', 'Sony', 'Bosch', 'Siemens', 'Miele', 'AEG', 'Apple', 'Lenovo', 'HP', 'Dell', 'Asus', 'Acer', 'Microsoft',
  'Logitech', 'JBL', 'Bose', 'Sennheiser', 'Tefal', 'Braun', 'Dyson', 'Inventum', 'Princess', 'Nespresso', 'DeLonghi', "De'Longhi", 'Krups', 'Senseo',
  'Whirlpool', 'Beko', 'Electrolux', 'Indesit', 'Bauknecht', 'Etna', 'Pelgrim', 'ATAG', 'Grundig', 'Panasonic', 'Canon', 'Nikon', 'Garmin', 'Fitbit',
  'Google', 'Xiaomi', 'OnePlus', 'Motorola', 'Nokia', 'Nintendo', 'PlayStation', 'Xbox', 'TP-Link', 'Netgear', 'Ring', 'Eufy', 'iRobot', 'Roborock',
  'Makita', 'DeWalt', 'Ryobi', 'Black+Decker', 'Einhell', 'Gardena', 'Kärcher', 'Karcher', 'Remington', 'Oral-B', 'Rowenta', 'Smeg', 'Severin', 'Ninja',
  'Tristar', 'Domo', 'HKoenig', 'Medion', 'Hisense', 'TCL', 'Sonos', 'Marshall', 'Epson', 'Brother', 'Kindle', 'Amazon', 'Ikea', 'Cecotec', 'Gaggia'];
// Geen apparaat: verzending, diensten en dergelijke.
const GEEN = /verzend|bezorg|levering|installatie|service|garantie|verzekering|retour|statiegeld|korting|tas\b|kabel|batterij|cadeau|inruil|recycling|verwijderingsbijdrage|toeslag/i;

let apparaten = lees('apparaten', []);
let bewerk = null; // apparaat in het formulier

const vandaag = () => new Date().toLocaleDateString('sv-SE');
const dagenTot = (d) => Math.round((Date.parse(d + 'T12:00') - Date.parse(vandaag() + 'T12:00')) / 864e5);
const datumKort = (d) => (d ? new Date(d + 'T12:00').toLocaleDateString('nl-NL', { day: 'numeric', month: 'short', year: 'numeric' }) : '');

export async function laad() {
  try {
    apparaten = await api.haal('kp_apparaten', 'select=*,kp_bonnen(fotos)&order=aankoopdatum.desc.nullslast,gemaakt_op.desc&limit=500');
    bewaar('apparaten', apparaten);
  } catch (e) { if (!e.offline) throw e; }
}
export const vind = (id) => apparaten.find((a) => a.id === id);
export const aantal = () => apparaten.filter((a) => !a.weg).length;
export const binnenkort = () => apparaten.filter((a) => !a.weg && a.garantie_tot && dagenTot(a.garantie_tot) >= 0 && dagenTot(a.garantie_tot) <= BINNENKORT).length;

// Merk en model raden uit een bonregel als "Philips Airfryer XL HD9270/90".
export function raad(tekst) {
  const woorden = String(tekst || '').replace(/^\d+\s?x\s+/i, '').split(/\s+/).filter(Boolean);
  const merk = MERKEN.find((m) => woorden.some((w) => plat(w) === plat(m))) || '';
  const model = woorden.filter((w) => /\d/.test(w) && /[a-z]/i.test(w) && w.length >= 4).join(' ').slice(0, 80);
  const naam = woorden.join(' ').slice(0, 120);
  return { naam, merk, model };
}

// Na het lezen van een aankoopbon: een kaartje per artikel dat op een apparaat lijkt.
export async function vanBon(bon, regels) {
  const rijen = regels.filter((r) => r.soort === 'artikel' && Number(r.bedrag) >= 15 && !GEEN.test(r.omschrijving || r.bontekst || ''))
    .slice(0, 20).map((r) => ({
      ...raad(r.omschrijving || r.bontekst), winkel: bon.winkel || null, aankoopdatum: bon.datum || null,
      prijs: Math.round((Number(r.bedrag) / Math.max(1, Number(r.aantal) || 1)) * 100) / 100, bon_id: bon.id, regel_id: r.id,
    }));
  for (const r of rijen) { r.merk ||= null; r.model ||= null; }
  if (rijen.length) await api.voegToeAlle('kp_apparaten', rijen);
  return rijen.length;
}

function stand(a) {
  if (a.weg) return '<span class="label">Niet meer in gebruik</span>';
  if (!a.garantie_tot) return '<span class="label let">Aankoopdatum onbekend</span>';
  const d = dagenTot(a.garantie_tot);
  if (d < 0) return `<span class="label">Garantie verlopen (${datumKort(a.garantie_tot)})</span>`;
  if (d <= BINNENKORT) return `<span class="label let">Garantie loopt af op ${datumKort(a.garantie_tot)}${d <= 1 ? (d ? ' (morgen)' : ' (vandaag)') : ` (nog ${d} dagen)`}</span>`;
  return `<span class="label goed">Garantie tot ${datumKort(a.garantie_tot)}</span>`;
}

const zoekHandleiding = (a) => 'https://www.google.com/search?q=' + encodeURIComponent(`${a.merk || ''} ${a.model || a.naam} handleiding pdf`.trim());

function kaart(a) {
  const sub = [a.merk && !plat(a.naam).includes(plat(a.merk)) ? a.merk : '', a.model && !plat(a.naam).includes(plat(a.model)) ? a.model : '',
    a.winkel, datumKort(a.aankoopdatum), a.prijs !== null ? euro(a.prijs) : ''].filter(Boolean).join(' · ');
  const fotos = a.kp_bonnen?.fotos || [];
  return `<article class="apparaat${a.weg ? ' weg' : ''}">
    <h3>${esc(a.naam)}</h3>
    ${sub ? `<p class="klein">${esc(sub)}</p>` : ''}
    ${a.serienummer ? `<p class="klein">Serienummer: ${esc(a.serienummer)}</p>` : ''}
    ${stand(a)}
    ${a.notitie ? `<p class="klein">${esc(a.notitie)}</p>` : ''}
    <div class="knoppen links">
      ${fotos.length ? `<button class="knop licht" data-app="bon" data-pad="${esc(fotos[0])}">Bon bekijken</button>`
        : a.bon_id ? `<a class="knop licht" href="#/bon/${a.bon_id}">Naar de bon</a>` : ''}
      ${a.handleiding ? `<a class="knop licht" href="${esc(a.handleiding)}" target="_blank" rel="noopener">Handleiding</a>`
        : `<a class="knop licht" href="${esc(zoekHandleiding(a))}" target="_blank" rel="noopener">Handleiding zoeken</a>`}
      <button class="knop licht" data-app="wijzig" data-id="${a.id}">Wijzigen</button>
      ${!a.weg && a.garantie_tot && dagenTot(a.garantie_tot) < 0 ? `<button class="knop licht" data-app="opvolger" data-id="${a.id}">Opvolger volgen</button>` : ''}</div>
  </article>`;
}

export async function scherm(ctx) {
  const nr = ctx.nr();
  await laad();
  if (nr !== ctx.nr()) return;
  const actief = apparaten.filter((a) => !a.weg);
  const bijna = actief.filter((a) => a.garantie_tot && dagenTot(a.garantie_tot) >= 0 && dagenTot(a.garantie_tot) <= BINNENKORT);
  const met = actief.filter((a) => !bijna.includes(a) && (!a.garantie_tot || dagenTot(a.garantie_tot) >= 0));
  const zonder = actief.filter((a) => a.garantie_tot && dagenTot(a.garantie_tot) < 0);
  const weg = apparaten.filter((a) => a.weg);
  const groep = (kop, l) => (l.length ? `<h2 class="groepkop">${kop} (${l.length})</h2><section class="kaart">${l.map(kaart).join('')}</section>` : '');
  ctx.scherm.innerHTML = `<div class="kop"><h1>Apparaten</h1><a class="knop licht" href="#/bonnen">Bonnen</a></div>
    <section class="kaart vol">
      <p class="klein">Lees je een bon van bijvoorbeeld Coolblue, bol of MediaMarkt in, dan komt het apparaat hier vanzelf bij. Een maand voor het einde van de garantie krijg je een melding.</p>
      <div class="knoppen"><button class="knop" data-app="nieuw">+ Apparaat toevoegen</button></div>
    </section>
    ${groep('Garantie loopt bijna af', bijna)}${groep('Met garantie', met)}${groep('Garantie verlopen', zonder)}
    ${weg.length ? `<details class="kaart"><summary>Niet meer in gebruik (${weg.length})</summary>${weg.map(kaart).join('')}</details>` : ''}
    ${!apparaten.length ? '<p class="leegte">Nog geen apparaten. Lees een aankoopbon in of voeg er zelf een toe.</p>' : ''}`;
}

// Blokje op het scherm van een aankoopbon.
export async function bonBlok(bon, regels) {
  if (bon.soort !== 'aankoop') return '';
  let eigen = [];
  try { eigen = await api.haal('kp_apparaten', 'select=id,naam,regel_id,garantie_tot,weg&bon_id=eq.' + bon.id); } catch (e) { if (!e.offline) throw e; }
  const gekoppeld = new Set(eigen.map((a) => a.regel_id));
  const los = regels.filter((r) => r.soort === 'artikel' && !gekoppeld.has(r.id) && Number(r.bedrag) > 0);
  return `<h2 class="groepkop">Apparaten van deze bon</h2><section class="kaart">
    ${eigen.map((a) => `<a class="bonrij" href="#/apparaten"><span class="tekst"><b>${esc(a.naam)}</b>${stand(a)}</span></a>`).join('') || '<p class="klein">Nog geen apparaat van deze bon bewaard.</p>'}
    ${los.length ? `<p class="klein">Bewaren als apparaat:</p><div class="knoppen links">${los.slice(0, 10).map((r) => `<button class="knop licht" data-app="vanregel" data-regel="${r.id}">+ ${esc((r.omschrijving || r.bontekst).slice(0, 40))}</button>`).join('')}</div>` : ''}
  </section>`;
}

const GARANTIES = [[0, 'Geen'], [6, '6 maanden'], [12, '1 jaar'], [24, '2 jaar'], [36, '3 jaar'], [48, '4 jaar'], [60, '5 jaar'], [120, '10 jaar']];

function vel(ctx, a) {
  bewerk = a;
  const nieuw = !a.id;
  const g = Number(a.garantie_maanden ?? 24);
  const opties = GARANTIES.some(([m]) => m === g) ? GARANTIES : [...GARANTIES, [g, `${g} maanden`]].sort((x, y) => x[0] - y[0]);
  ctx.vel.innerHTML = `<form data-form="apparaat" novalidate>
    <h2 id="velKop">${nieuw ? 'Apparaat toevoegen' : 'Apparaat wijzigen'}</h2>
    <label class="veld">Naam<input name="naam" maxlength="120" required value="${esc(a.naam || '')}" placeholder="Bijvoorbeeld wasmachine"></label>
    <div class="rij"><label class="veld">Merk<input name="merk" maxlength="60" value="${esc(a.merk || '')}"></label>
      <label class="veld">Model<input name="model" maxlength="80" value="${esc(a.model || '')}"></label></div>
    <label class="veld">Serienummer<input name="serienummer" maxlength="80" value="${esc(a.serienummer || '')}" placeholder="Staat vaak op een sticker achterop"></label>
    <div class="rij"><label class="veld">Winkel<input name="winkel" maxlength="60" value="${esc(a.winkel || '')}"></label>
      <label class="veld">Prijs<input name="prijs" inputmode="decimal" value="${a.prijs === null || a.prijs === undefined ? '' : esc(getalTekst(a.prijs))}" placeholder="0,00"></label></div>
    <div class="rij"><label class="veld">Gekocht op<input name="aankoopdatum" type="date" max="${vandaag()}" value="${esc(a.aankoopdatum || '')}"></label>
      <label class="veld">Garantie<select name="garantie">${opties.map(([m, t]) => `<option value="${m}" ${m === g ? 'selected' : ''}>${t}</option>`).join('')}</select></label></div>
    <p class="klein">In Nederland heb je recht op garantie zolang een apparaat redelijkerwijs mee hoort te gaan, vaak langer dan 2 jaar. Kies wat de winkel of fabrikant belooft.</p>
    <label class="veld">Link naar de handleiding<input name="handleiding" type="url" maxlength="500" value="${esc(a.handleiding || '')}" placeholder="https://…"></label>
    <label class="veld">Notitie<textarea name="notitie" maxlength="500" rows="2">${esc(a.notitie || '')}</textarea></label>
    ${nieuw ? '' : `<label class="vink"><input type="checkbox" name="weg" ${a.weg ? 'checked' : ''}> Niet meer in gebruik (geen garantiemelding meer)</label>`}
    <p class="foutregel" role="alert"></p>
    <div class="knoppen"><button type="button" class="knop licht" data-doe="sluit">Annuleren</button><button class="knop">Opslaan</button></div>
    ${nieuw ? '' : '<button type="button" class="knop licht breed gevaar" data-app="wis">Apparaat verwijderen</button>'}
  </form>`;
  ctx.vel.showModal();
}

export async function formulier(f) {
  const naam = f.naam.value.trim();
  if (!naam) throw new Error('Vul een naam in.');
  const prijs = leesGetal(f.prijs.value);
  if (Number.isNaN(prijs) || (prijs !== null && (prijs < 0 || prijs >= 1000000))) throw new Error('De prijs klopt niet, bijvoorbeeld 129,00.');
  const handleiding = f.handleiding.value.trim();
  if (handleiding && !/^https?:\/\/\S+$/i.test(handleiding)) throw new Error('De link naar de handleiding moet met https:// beginnen.');
  const leeg = (s) => s.trim() || null;
  const velden = {
    naam, merk: leeg(f.merk.value), model: leeg(f.model.value), serienummer: leeg(f.serienummer.value), winkel: leeg(f.winkel.value),
    prijs, aankoopdatum: f.aankoopdatum.value || null, garantie_maanden: Number(f.garantie.value), handleiding: handleiding || null, notitie: leeg(f.notitie.value),
  };
  if (f.weg) velden.weg = f.weg.checked;
  if (bewerk?.id) await api.wijzig('kp_apparaten', 'id=eq.' + bewerk.id, velden);
  else await api.voegToe('kp_apparaten', { ...velden, bon_id: bewerk?.bon_id || null, regel_id: bewerk?.regel_id || null });
}

// Klikken op data-app. Geeft true als het scherm opnieuw getekend moet worden.
export async function klik(el, ctx, bonInfo) {
  const wat = el.dataset.app;
  if (wat === 'nieuw') { vel(ctx, { garantie_maanden: 24, aankoopdatum: vandaag() }); return false; }
  if (wat === 'wijzig') { vel(ctx, apparaten.find((a) => a.id === el.dataset.id) || {}); return false; }
  if (wat === 'vanregel') {
    const { bon, regels } = bonInfo();
    const r = regels.find((x) => x.id === el.dataset.regel);
    if (!bon || !r) return false;
    vel(ctx, { ...raad(r.omschrijving || r.bontekst), winkel: bon.winkel, aankoopdatum: bon.datum, garantie_maanden: 24,
      prijs: Math.round((Number(r.bedrag) / Math.max(1, Number(r.aantal) || 1)) * 100) / 100, bon_id: bon.id, regel_id: r.id });
    return false;
  }
  if (wat === 'bon') {
    const venster = window.open('', '_blank'); // meteen openen, anders blokkeert de browser het
    try { const u = await api.tekenBestand(OPSLAG, el.dataset.pad); if (venster) venster.location = u; else location.href = u; }
    catch (e) { venster?.close(); throw e; }
    return false;
  }
  if (wat === 'wis') {
    if (!bewerk?.id || !confirm(`${bewerk.naam} verwijderen? De bon zelf blijft bewaard.`)) return false;
    await api.verwijder('kp_apparaten', 'id=eq.' + bewerk.id);
    ctx.vel.close(); meld('Apparaat verwijderd');
    return true;
  }
  return false;
}

export const nieuwVel = (ctx, a) => vel(ctx, a);

export function wis() { apparaten = []; bewerk = null; bewaar('apparaten', null); }
