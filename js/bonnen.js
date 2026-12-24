// Bonnen, stap B1: bon fotograferen of delen, laten uitlezen, nakijken en verbeteren.
import * as api from './api.js';
import { esc, euro, meld, lees, bewaar, leesGetal, getalTekst } from './hulp.js';

const MAX_DELEN = 10;     // zoveel stukken mag één bon zijn
const LANGE_ZIJDE = 2576;  // groter heeft geen zin voor het uitlezen
const OPSLAG = 'koopje-bonnen';

let bonnen = lees('bonnen', []);
let bon = null, regels = [];
let wachtend = [];         // gekozen bestanden, nog niet uitgelezen
let bonfoto = lees('bonfoto', 'nooit');
let bezig = false;

const plusDagen = (n) => new Date(Date.now() + n * 864e5).toLocaleDateString('sv-SE');
const datumLang = (d) => (d ? new Date(d + 'T12:00').toLocaleDateString('nl-NL', { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' }) : 'datum onbekend');
const maandNaam = (d) => (d ? new Date(d + 'T12:00').toLocaleDateString('nl-NL', { month: 'long', year: 'numeric' }) : 'Zonder datum');
const SOORT = { artikel: 'Artikel', korting: 'Korting', statiegeld: 'Statiegeld', retour: 'Statiegeld ingeleverd', overig: 'Overig' };
const verschil = (b) => (b.totaal === null ? null : Math.round((Number(b.som_regels) - Number(b.totaal)) * 100) / 100);

/* ---------- Lijst met bonnen ---------- */
export async function laad() {
  try {
    const [b, inst] = await Promise.all([
      api.haal('kp_bonnen', 'select=id,soort,winkel,datum,tijd,totaal,som_regels,klopt,status,korting,statiegeld&order=datum.desc.nullsfirst,gemaakt_op.desc&limit=300'),
      api.haal('kp_instellingen', 'select=waarde&sleutel=eq.bonfoto')
    ]);
    bonnen = b; bewaar('bonnen', bonnen);
    if (inst[0]) { bonfoto = inst[0].waarde; bewaar('bonfoto', bonfoto); }
  } catch (e) { if (!e.offline) throw e; }
}
export const naTeKijken = () => bonnen.filter((b) => b.status === 'controle').length;

function bonRij(b) {
  const v = verschil(b);
  const stand = b.klopt ? '<span class="label">Klopt</span>' : `<span class="label let">${v === null ? 'Totaal onbekend' : `Verschil ${euro(Math.abs(v))}`}</span>`;
  return `<a class="bonrij" href="#/bon/${b.id}">
    <span class="tekst"><b>${esc(b.winkel || 'Onbekende winkel')}</b>
      <small>${datumLang(b.datum)}${Number(b.korting) > 0 ? ` · ${euro(b.korting)} korting` : ''}</small>
      ${b.soort === 'aankoop' ? '<span class="label blauw">Aankoop</span>' : ''}${b.status === 'controle' ? stand : ''}</span>
    <span class="bedrag">${euro(b.totaal ?? b.som_regels)}</span></a>`;
}

export async function scherm(ctx) {
  const nr = ctx.nr();
  await laad();
  if (nr !== ctx.nr()) return;
  const controle = bonnen.filter((b) => b.status === 'controle');
  const klaar = bonnen.filter((b) => b.status === 'klaar');
  const perMaand = new Map();
  for (const b of klaar) { const m = maandNaam(b.datum); perMaand.set(m, [...(perMaand.get(m) || []), b]); }
  ctx.scherm.innerHTML = `<div class="kop"><h1>Bonnen</h1></div>
    <section class="kaart vol">
      <p class="klein">Maak een foto van een kassabon, of deel een bon vanuit de app van de winkel of een pdf uit je mail (Delen › Koopje).</p>
      <div class="knoppen">
        <label class="knop">${icoon('camera')} Foto maken<input type="file" accept="image/*" capture="environment" data-bonkies="foto" hidden></label>
        <label class="knop licht">Foto's of pdf kiezen<input type="file" accept="image/*,application/pdf" multiple data-bonkies="kies" hidden></label>
      </div>
    </section>
    ${controle.length ? `<h2 class="groepkop">Nakijken (${controle.length})</h2><section class="kaart">${controle.map(bonRij).join('')}</section>` : ''}
    ${[...perMaand].map(([m, l]) => `<h2 class="groepkop">${esc(m)}</h2><section class="kaart">${l.map(bonRij).join('')}</section>`).join('')}
    ${!bonnen.length ? '<p class="leegte">Nog geen bonnen. Begin met je volgende boodschappen.</p>' : ''}
    <p class="klein">Koopje bewaart winkel, datum en de regels van de bon. Betaal- en klantgegevens worden niet bewaard. Foto's van boodschappenbonnen gaan weg zodra je de bon hebt nagekeken (uiterlijk na 2 dagen), of na 7 dagen (Instellingen). Bonnen van aankopen blijven bewaard als garantiebewijs.</p>`;
}

/* ---------- Bestanden kiezen en uitlezen ---------- */
export function gekozen(lijst, ctx) {
  const nieuw = [...lijst].filter((f) => /^image\//.test(f.type) || f.type === 'application/pdf');
  if (!nieuw.length) return meld('Kies een foto of een pdf.', true);
  if (nieuw.some((f) => f.type === 'application/pdf') || wachtend.some((f) => f.type === 'application/pdf')) wachtend = nieuw.slice(0, 1);
  else wachtend = [...wachtend, ...nieuw].slice(0, MAX_DELEN);
  kiesVel(ctx);
}

function kiesVel(ctx) {
  const pdf = wachtend[0]?.type === 'application/pdf';
  document.querySelectorAll('img[data-voorbeeld]').forEach((i) => URL.revokeObjectURL(i.src));
  ctx.vel.innerHTML = `<h2 id="velKop">Bon uitlezen</h2>
    ${pdf ? `<p>📄 ${esc(wachtend[0].name || 'bon.pdf')}</p>`
      : `<div class="voorbeelden">${wachtend.map((f, i) => `<figure><img data-voorbeeld src="${URL.createObjectURL(f)}" alt="Deel ${i + 1}">
        <button type="button" class="knop-rond" data-bon="weg" data-i="${i}" aria-label="Deel ${i + 1} weghalen">✕</button></figure>`).join('')}</div>
      <p class="klein">Lange bon? Maak meerdere foto's van boven naar beneden, met een stukje overlap.</p>
      <label class="knop licht">+ Nog een foto<input type="file" accept="image/*" capture="environment" data-bonkies="erbij" hidden></label>`}
    <p class="foutregel" role="alert"></p>
    <div class="knoppen"><button type="button" class="knop licht" data-bon="annuleer">Annuleren</button>
      <button type="button" class="knop" data-bon="lees" ${wachtend.length ? '' : 'disabled'}>Uitlezen</button></div>`;
  if (!ctx.vel.open) ctx.vel.showModal();
}

// Foto verkleinen; een heel lange schermafbeelding in stukken knippen zodat de tekst leesbaar blijft.
async function maakKlaar(f) {
  if (f.type === 'application/pdf') {
    if (f.size > 8 * 1024 * 1024) throw new Error('Deze pdf is te groot (max 8 MB).');
    return [{ type: f.type, data: await base64(f) }];
  }
  const beeld = await createImageBitmap(f, { imageOrientation: 'from-image' }).catch(() => { throw new Error('Deze foto kan ik niet openen.'); });
  const { width: w, height: h } = beeld;
  const stukH = h / w > 2.6 ? Math.round(w * 2) : h;
  const uit = [];
  for (let y = 0; y < h; y += stukH - (stukH < h ? Math.round(w * 0.1) : 0)) {
    const hoog = Math.min(stukH, h - y);
    const schaal = Math.min(1, LANGE_ZIJDE / Math.max(w, hoog));
    const c = document.createElement('canvas');
    c.width = Math.round(w * schaal); c.height = Math.round(hoog * schaal);
    c.getContext('2d').drawImage(beeld, 0, y, w, hoog, 0, 0, c.width, c.height);
    const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.86));
    uit.push({ type: 'image/jpeg', data: await base64(blob) });
    if (y + hoog >= h) break;
  }
  beeld.close?.();
  return uit;
}
const base64 = (blob) => new Promise((ok, fout) => {
  const r = new FileReader();
  r.onload = () => ok(String(r.result).split(',')[1]);
  r.onerror = () => fout(new Error('Bestand lezen lukte niet.'));
  r.readAsDataURL(blob);
});

async function leesBon(ctx, tochBewaren = false) {
  if (bezig) return;
  bezig = true;
  const pdf = wachtend[0]?.type === 'application/pdf';
  const bron = pdf ? 'pdf' : wachtend.every((f) => f.type === 'image/png') ? 'schermafbeelding' : 'foto';
  ctx.vel.innerHTML = `<h2 id="velKop">Bon wordt gelezen…</h2><div class="laden" aria-hidden="true"></div>
    <p class="klein" role="status">Dit duurt meestal 10 tot 40 seconden. Laat Koopje open.</p>`;
  try {
    const bestanden = [];
    for (const f of wachtend) bestanden.push(...await maakKlaar(f));
    if (bestanden.length > MAX_DELEN) throw new Error(`Te veel delen. Gebruik hooguit ${MAX_DELEN} foto's.`);
    const r = await api.functie('koopje-bon', { bestanden, bron, tochBewaren });
    if (r.dubbel) { bezig = false; return dubbelVel(ctx, r.dubbel); }
    wachtend = [];
    ctx.vel.close();
    meld(r.klopt ? 'Bon gelezen. Het totaal klopt.' : 'Bon gelezen. Kijk de oranje regels even na.');
    location.hash = '#/bon/' + r.id;
  } catch (e) {
    if (e.uitgelogd) throw e;
    kiesVel(ctx);
    const msg = e.code === 'niet_ingesteld' ? 'Bon uitlezen is nog niet ingesteld. Vraag Daniël de sleutel toe te voegen.'
      : e.offline ? 'Geen internetverbinding. Probeer het straks opnieuw; de foto\'s blijven klaarstaan.' : e.message;
    const fr = ctx.vel.querySelector('.foutregel');
    if (fr) fr.textContent = msg; else meld(msg, true);
  } finally {
    bezig = false;
  }
}

function dubbelVel(ctx, d) {
  ctx.vel.innerHTML = `<h2 id="velKop">Deze bon staat er al in</h2>
    <p>${esc(d.winkel)} · ${datumLang(d.datum)} · ${euro(d.totaal)}</p>
    <p class="klein">Zelfde winkel, dag, tijd en totaal. Is het echt een andere bon (bijvoorbeeld twee keer hetzelfde gekocht)? Bewaar hem dan toch.</p>
    <div class="knoppen"><a class="knop licht" href="#/bon/${d.id}" data-bon="annuleer">Bekijk de bon</a>
      <button type="button" class="knop" data-bon="toch">Toch bewaren</button></div>`;
}

/* ---------- Eén bon nakijken ---------- */
async function laadBon(id) {
  const [b] = await api.haal('kp_bonnen', 'select=*&id=eq.' + encodeURIComponent(id));
  if (!b) throw new Error('Deze bon bestaat niet (meer).');
  bon = b;
  regels = await api.haal('kp_bonregels', 'select=*&bon_id=eq.' + b.id + '&order=volgorde.asc');
}

function hoeveelheid(r) {
  if (r.eenheid === 'kg') return `${getalTekst(r.aantal, 3)} kg${r.eenheidsprijs ? ` × ${euro(r.eenheidsprijs)}/kg` : ''}`;
  if (r.eenheid === 'l') return `${getalTekst(r.aantal, 3)} l${r.eenheidsprijs ? ` × ${euro(r.eenheidsprijs)}/l` : ''}`;
  return Number(r.aantal) !== 1 ? `${getalTekst(r.aantal)} × ${r.eenheidsprijs ? euro(r.eenheidsprijs) : ''}` : '';
}

function regelKnop(r) {
  const sub = [r.bontekst && r.bontekst !== r.omschrijving ? r.bontekst : '', hoeveelheid(r)].filter(Boolean).join(' · ');
  const label = r.soort === 'statiegeld' || r.soort === 'retour' ? `<span class="label blauw">${SOORT[r.soort]}</span>` : r.soort === 'overig' ? '<span class="label let">Overig</span>' : '';
  return `<button class="bonregel ${r.soort}${r.twijfel ? ' twijfel' : ''}" data-bon="regel" data-id="${r.id}">
    <span class="tekst"><b>${esc(r.omschrijving || r.bontekst)}</b>${sub ? `<small>${esc(sub)}</small>` : ''}${label}${r.twijfel ? '<small class="twijfeltekst">Niet zeker gelezen: klopt dit?</small>' : ''}</span>
    <span class="bedrag">${euro(r.bedrag)}</span></button>`;
}

export async function bonScherm(ctx) {
  const id = location.hash.split('/')[2];
  const nr = ctx.nr();
  await laadBon(id);
  if (nr !== ctx.nr()) return;
  const v = verschil(bon);
  const controle = bon.klopt
    ? `<p class="bonstand goed">✓ De regels samen zijn precies het totaal van de bon.</p>`
    : `<p class="bonstand let">${v === null ? 'Het totaal van de bon kon niet gelezen worden. Vul het in bij Gegevens.' : `De regels samen zijn ${euro(bon.som_regels)}, de bon zegt ${euro(bon.totaal)}: ${euro(Math.abs(v))} ${v > 0 ? 'te veel' : 'te weinig'}. Kijk de oranje regels na of voeg een regel toe.`}</p>`;
  ctx.scherm.innerHTML = `<div class="kop"><h1>${esc(bon.winkel || 'Bon')}</h1><a class="knop licht" href="#/bonnen">Terug</a></div>
    <section class="kaart vol">
      <p><b>${datumLang(bon.datum)}${bon.tijd ? ', ' + bon.tijd.slice(0, 5) : ''}</b>${bon.soort === 'aankoop' ? ' <span class="label blauw">Aankoop</span>' : ''}</p>
      <dl class="bontotalen">
        <div><dt>Totaal op de bon</dt><dd>${bon.totaal === null ? '–' : euro(bon.totaal)}</dd></div>
        ${Number(bon.korting) ? `<div><dt>Korting</dt><dd class="koop">${euro(bon.korting)}</dd></div>` : ''}
        ${Number(bon.statiegeld) ? `<div><dt>Statiegeld (netto)</dt><dd>${euro(bon.statiegeld)}</dd></div>` : ''}
      </dl>
      ${controle}
      ${bon.opmerking ? `<p class="klein">Bij het lezen: ${esc(bon.opmerking)}</p>` : ''}
      <div class="knoppen links"><button class="knop licht" data-bon="kop">Gegevens</button>
        ${bon.fotos.map((p, i) => `<button class="knop licht" data-bon="foto" data-pad="${esc(p)}">${p.endsWith('.pdf') ? 'Pdf' : 'Foto'}${bon.fotos.length > 1 ? ' ' + (i + 1) : ''} bekijken</button>`).join('')}</div>
    </section>
    <h2 class="groepkop">${regels.length} regels</h2>
    <section class="kaart">${regels.map(regelKnop).join('') || '<p class="leegte">Geen regels gelezen.</p>'}
      <button class="knop licht breed" data-bon="nieuweregel">+ Regel toevoegen</button></section>
    ${bon.status === 'controle' ? '<button class="knop breed" data-bon="klaar">Klaar met nakijken</button>' : '<p class="klein">Nagekeken.</p>'}
    <button class="knop licht breed gevaar" data-bon="wis">Bon verwijderen</button>`;
}

function regelVel(ctx, r) {
  const nieuw = !r;
  r ||= { soort: 'artikel', omschrijving: '', bontekst: '', aantal: 1, eenheid: 'st', bedrag: '' };
  const neg = r.soort === 'korting' || r.soort === 'retour';
  ctx.vel.innerHTML = `<form data-form="bonregel" data-id="${nieuw ? '' : r.id}" novalidate>
    <h2 id="velKop">${nieuw ? 'Regel toevoegen' : 'Regel nakijken'}</h2>
    ${r.bontekst ? `<p class="klein">Op de bon: <b>${esc(r.bontekst)}</b></p>` : ''}
    <label class="veld">Omschrijving<input name="omschrijving" required maxlength="120" value="${esc(r.omschrijving)}"></label>
    <label class="veld">Soort<select name="soort">${Object.entries(SOORT).map(([k, l]) => `<option value="${k}" ${r.soort === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
    <div class="rij">
      <label class="veld">Aantal<input name="aantal" inputmode="decimal" value="${esc(getalTekst(r.aantal, 3))}"></label>
      <label class="veld">Per<select name="eenheid">${[['st', 'stuk'], ['kg', 'kilo'], ['l', 'liter']].map(([k, l]) => `<option value="${k}" ${r.eenheid === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
    </div>
    <label class="veld">Bedrag van de regel<input name="bedrag" inputmode="decimal" required value="${r.bedrag === '' ? '' : esc(getalTekst(Math.abs(r.bedrag)))}" placeholder="0,00">
      <small>${neg ? 'Korting en ingeleverd statiegeld tellen vanzelf als min.' : 'Bij korting of ingeleverd statiegeld telt het vanzelf als min.'}</small></label>
    <p class="foutregel" role="alert"></p>
    <div class="knoppen"><button type="button" class="knop licht" data-doe="sluit">Annuleren</button>
      ${nieuw ? '' : '<button type="button" class="knop licht gevaar" data-bon="regelwis">Verwijderen</button>'}<button class="knop">Opslaan</button></div>
  </form>`;
  ctx.vel.showModal();
}

function kopVel(ctx) {
  ctx.vel.innerHTML = `<form data-form="bonkop" novalidate>
    <h2 id="velKop">Gegevens van de bon</h2>
    <label class="veld">Winkel<input name="winkel" maxlength="60" value="${esc(bon.winkel)}"></label>
    <div class="rij"><label class="veld">Datum<input name="datum" type="date" value="${esc(bon.datum || '')}"></label>
      <label class="veld">Tijd<input name="tijd" type="time" value="${esc((bon.tijd || '').slice(0, 5))}"></label></div>
    <label class="veld">Totaal op de bon<input name="totaal" inputmode="decimal" value="${bon.totaal === null ? '' : esc(getalTekst(bon.totaal))}" placeholder="0,00"></label>
    <fieldset class="keuzes"><legend>Soort bon</legend>
      <label><input type="radio" name="soort" value="boodschappen" ${bon.soort === 'boodschappen' ? 'checked' : ''}> Boodschappen</label>
      <label><input type="radio" name="soort" value="aankoop" ${bon.soort === 'aankoop' ? 'checked' : ''}> Aankoop (apparaat, gereedschap…): bon blijft bewaard als garantiebewijs</label></fieldset>
    <p class="foutregel" role="alert"></p>
    <div class="knoppen"><button type="button" class="knop licht" data-doe="sluit">Annuleren</button><button class="knop">Opslaan</button></div>
  </form>`;
  ctx.vel.showModal();
}

export async function formulier(f) {
  if (f.dataset.form === 'bonregel') {
    const omschrijving = f.omschrijving.value.trim();
    const soort = f.soort.value;
    const aantal = leesGetal(f.aantal.value) ?? 1;
    let bedrag = leesGetal(f.bedrag.value);
    if (!omschrijving) throw new Error('Vul een omschrijving in.');
    if (!(aantal > 0) || aantal >= 10000) throw new Error('Het aantal klopt niet.');
    if (bedrag === null || Number.isNaN(bedrag) || Math.abs(bedrag) >= 100000) throw new Error('Vul het bedrag in, bijvoorbeeld 2,49.');
    bedrag = soort === 'korting' || soort === 'retour' ? -Math.abs(bedrag) : Math.abs(bedrag);
    const eenheid = f.eenheid.value;
    const velden = { omschrijving, soort, aantal, eenheid, bedrag, twijfel: false, eenheidsprijs: aantal !== 1 && soort === 'artikel' ? Math.round((bedrag / aantal) * 1000) / 1000 : null };
    if (f.dataset.id) await api.wijzig('kp_bonregels', 'id=eq.' + f.dataset.id, velden);
    else await api.voegToe('kp_bonregels', { ...velden, bon_id: bon.id, bontekst: '', volgorde: regels.reduce((m, r) => Math.max(m, r.volgorde), 0) + 1 });
    return;
  }
  if (f.dataset.form === 'bonkop') {
    const totaal = leesGetal(f.totaal.value);
    if (Number.isNaN(totaal)) throw new Error('Het totaal klopt niet, bijvoorbeeld 48,73.');
    const soort = f.soort.value;
    const velden = { winkel: f.winkel.value.trim().slice(0, 60), datum: f.datum.value || null, tijd: f.tijd.value || null, totaal, soort };
    if (soort !== bon.soort) velden.foto_tot = soort === 'aankoop' ? null : plusDagen(bonfoto === '7' ? 7 : bon.status === 'klaar' ? 0 : 2);
    await api.wijzig('kp_bonnen', 'id=eq.' + bon.id, velden);
  }
}

async function fotosWeg() {
  if (!bon.fotos.length) return;
  await api.wisBestanden(OPSLAG, bon.fotos);
  await api.wijzig('kp_bonnen', 'id=eq.' + bon.id, { fotos: [], foto_tot: null });
}

// Klikken op data-bon. Geeft true als het scherm opnieuw getekend moet worden.
export async function klik(el, ctx) {
  const wat = el.dataset.bon;
  if (wat === 'weg') { wachtend.splice(Number(el.dataset.i), 1); kiesVel(ctx); return false; }
  if (wat === 'annuleer') { wachtend = []; ctx.vel.close(); return false; }
  if (wat === 'lees') { await leesBon(ctx); return false; }
  if (wat === 'toch') { await leesBon(ctx, true); return false; }
  if (wat === 'regel') { regelVel(ctx, regels.find((r) => r.id === el.dataset.id)); return false; }
  if (wat === 'nieuweregel') { regelVel(ctx, null); return false; }
  if (wat === 'kop') { kopVel(ctx); return false; }
  if (wat === 'foto') {
    const venster = window.open('', '_blank'); // meteen openen, anders blokkeert de browser het
    try { const u = await api.tekenBestand(OPSLAG, el.dataset.pad); if (venster) venster.location = u; else location.href = u; }
    catch (e) { venster?.close(); throw e; }
    return false;
  }
  if (wat === 'regelwis') {
    const id = el.closest('form').dataset.id;
    await api.verwijder('kp_bonregels', 'id=eq.' + id);
    ctx.vel.close(); meld('Regel verwijderd');
    return true;
  }
  if (wat === 'klaar') {
    if (!bon.klopt && !confirm('Het totaal klopt nog niet. Toch klaar met nakijken?')) return false;
    el.disabled = true;
    await api.wijzig('kp_bonnen', 'id=eq.' + bon.id, { status: 'klaar' });
    if (bon.soort === 'boodschappen' && bonfoto !== '7') await fotosWeg().catch(() => { /* de server ruimt hem later op */ });
    meld('Bon nagekeken');
    location.hash = '#/bonnen';
    return false;
  }
  if (wat === 'wis') {
    if (!confirm(`Bon van ${bon.winkel || 'onbekende winkel'} (${datumLang(bon.datum)}) verwijderen? Dit kan niet ongedaan worden.`)) return false;
    el.disabled = true;
    await fotosWeg().catch(() => { /* de server ruimt hem later op */ });
    await api.verwijder('kp_bonnen', 'id=eq.' + bon.id);
    meld('Bon verwijderd');
    location.hash = '#/bonnen';
    return false;
  }
  return false;
}

/* ---------- Instelling ---------- */
export function instellingBlok() {
  return `<section class="kaart vol"><h2>Bonnen</h2>
    <p class="klein">Bonnen van aankopen (apparaten en dergelijke) blijven altijd bewaard als garantiebewijs. Voor boodschappenbonnen kies je zelf:</p>
    <div class="keuzes">${[['nooit', 'Foto weggooien zodra de bon is nagekeken (uiterlijk na 2 dagen)'], ['7', 'Foto 7 dagen bewaren']].map(([k, l]) => `<label><input type="radio" name="bonfoto" data-bonfoto value="${k}" ${bonfoto === k ? 'checked' : ''}> ${l}</label>`).join('')}</div>
    <p class="klein">Betaal- en klantgegevens worden nooit bewaard. Geldt voor jullie allebei.</p></section>`;
}
export async function zetBonfoto(waarde) {
  await api.bewaarRij('kp_instellingen', { sleutel: 'bonfoto', waarde, gewijzigd_op: new Date().toISOString() }, 'sleutel');
  bonfoto = waarde; bewaar('bonfoto', bonfoto);
}

/* ---------- Gedeeld vanuit een andere app ---------- */
export async function gedeeldeBestanden() {
  if (!('caches' in window)) return [];
  const c = await caches.open('koopje.gedeeld');
  const sleutels = await c.keys();
  const uit = [];
  for (const k of sleutels.sort((a, b) => a.url.localeCompare(b.url, 'en', { numeric: true }))) {
    const r = await c.match(k);
    const blob = await r.blob();
    uit.push(new File([blob], decodeURIComponent(r.headers.get('X-Naam') || 'bon'), { type: blob.type || r.headers.get('Content-Type') }));
    await c.delete(k);
  }
  return uit;
}

export function wis() { bonnen = []; bon = null; regels = []; wachtend = []; bewaar('bonnen', null); bewaar('bonfoto', null); }

function icoon(naam) {
  if (naam === 'camera') return '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg>';
  return '';
}
