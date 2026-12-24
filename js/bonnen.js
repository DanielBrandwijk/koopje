// Bonnen, stap B1: bon fotograferen of delen, op de telefoon zelf lezen, nakijken en verbeteren.
// Stap B2: afkortingen per winkel onthouden en bonregels aan je producten koppelen.
// Foto's van boodschappenbonnen verlaten de telefoon niet; bonnen van aankopen gaan als garantiebewijs naar de afgeschermde opslag.
import * as api from './api.js';
import * as lezer from './bonlezer.js';
import * as ap from './apparaten.js';
import { esc, euro, meld, lees, bewaar, leesGetal, getalTekst, plat } from './hulp.js';

const MAX_DELEN = 10;     // zoveel stukken mag één bon zijn
const GARANTIE_ZIJDE = 2200; // garantiebewijs: scherp genoeg, niet te groot
const OPSLAG = 'koopje-bonnen';

let bonnen = lees('bonnen', []);
let bon = null, regels = [];
let wachtend = [];         // gekozen bestanden, nog niet uitgelezen
let lokaal = { id: null, bestanden: [] }; // foto's van de laatst gelezen bon, alleen op deze telefoon
let bezig = false;

const plusDagen = (n) => new Date(Date.now() + n * 864e5).toLocaleDateString('sv-SE');
const datumLang = (d) => (d ? new Date(d + 'T12:00').toLocaleDateString('nl-NL', { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' }) : 'datum onbekend');
const maandNaam = (d) => (d ? new Date(d + 'T12:00').toLocaleDateString('nl-NL', { month: 'long', year: 'numeric' }) : 'Zonder datum');
const SOORT = { artikel: 'Artikel', korting: 'Korting', statiegeld: 'Statiegeld', retour: 'Statiegeld ingeleverd', overig: 'Overig' };
const producten = () => lees('producten', []);
const productNaam = (id) => { const p = producten().find((x) => x.id === id); return p ? p.naam + (p.variant ? ' ' + p.variant : '') : null; };
const kanLeren = (r) => r && r.sleutel && bon && bon.winkel_code && bon.winkel_code !== 'overig';

// Welke producten lijken op deze bonregel? Bonnen korten af ("HV MELK"), dus ook woordbegin telt.
const woorden = (t) => plat(t).split(/[^a-z0-9]+/).filter((w) => w.length >= 2);
export function suggesties(tekst, max = 5) {
  const bw = [...new Set(woorden(tekst))].filter((w) => !/^\d+$/.test(w));
  if (!bw.length) return [];
  return producten().filter((p) => p.actief !== false).map((p) => {
    const pw = woorden([p.naam, p.variant, p.merk, p.zoekterm].filter(Boolean).join(' '));
    let score = 0;
    for (const w of bw) {
      if (pw.includes(w)) score += 2;
      else if (pw.some((x) => (w.length >= 2 && x.startsWith(w)) || (x.length >= 3 && w.startsWith(x)))) score += 1;
    }
    return { p, score: score / Math.sqrt(pw.length || 1) };
  }).filter((x) => x.score >= 0.9).sort((a, b) => b.score - a.score).slice(0, max).map((x) => x.p);
}
const verschil = (b) => (b.totaal === null ? null : Math.round((Number(b.som_regels) - Number(b.totaal)) * 100) / 100);

/* ---------- Lijst met bonnen ---------- */
export async function laad() {
  try {
    bonnen = await api.haal('kp_bonnen', 'select=id,soort,winkel,datum,tijd,totaal,som_regels,klopt,status,korting,statiegeld&order=datum.desc.nullsfirst,gemaakt_op.desc&limit=300');
    bewaar('bonnen', bonnen);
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
  ap.laad().catch(() => {}).then(() => { const n = document.getElementById('apparatenTeller'); if (n) n.textContent = ap.aantal() ? `(${ap.aantal()})` : ''; });
  ctx.scherm.innerHTML = `<div class="kop"><h1>Bonnen</h1><span class="knoppen"><a class="knop licht" href="#/prijzen">Prijzen</a><a class="knop licht" href="#/apparaten">Apparaten <span id="apparatenTeller">${ap.aantal() ? `(${ap.aantal()})` : ''}</span></a></span></div>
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
    <p class="klein">De bon wordt op deze telefoon gelezen; de foto gaat nergens heen. Koopje bewaart alleen winkel, datum en de regels, nooit betaal- of klantgegevens. Bonnen van aankopen bewaart Koopje als garantiebewijs.</p>`;
}

/* ---------- Bestanden kiezen en uitlezen ---------- */
export function gekozen(lijst, ctx, waarvoor = 'kies') {
  if (waarvoor === 'garantie') return garantieErbij([...lijst][0]);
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
      <p class="klein">Tip: leg de bon plat op een donkere ondergrond, met goed licht en zonder schaduw.</p>
      <label class="knop licht">+ Nog een foto<input type="file" accept="image/*" capture="environment" data-bonkies="erbij" hidden></label>`}
    <p class="foutregel" role="alert"></p>
    <div class="knoppen"><button type="button" class="knop licht" data-bon="annuleer">Annuleren</button>
      <button type="button" class="knop" data-bon="lees" ${wachtend.length ? '' : 'disabled'}>Uitlezen</button></div>`;
  if (!ctx.vel.open) ctx.vel.showModal();
}

// Verkleinde jpeg (voor het garantiebewijs).
async function verklein(f) {
  if (f.type === 'application/pdf') return f;
  const beeld = await createImageBitmap(f, { imageOrientation: 'from-image' });
  const schaal = Math.min(1, GARANTIE_ZIJDE / Math.max(beeld.width, beeld.height));
  const c = document.createElement('canvas');
  c.width = Math.round(beeld.width * schaal); c.height = Math.round(beeld.height * schaal);
  c.getContext('2d').drawImage(beeld, 0, 0, c.width, c.height);
  beeld.close?.();
  return new Promise((r) => c.toBlob(r, 'image/jpeg', 0.85));
}
async function sha(tekst) {
  const b = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(tekst)));
  return Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
}
async function bewaarGarantie(bonId, bestanden) {
  const paden = [];
  for (const [i, f] of bestanden.entries()) {
    const blob = await verklein(f);
    const pad = `${bonId}/${Date.now()}-${i + 1}.${f.type === 'application/pdf' ? 'pdf' : 'jpg'}`;
    await api.zetBestand(OPSLAG, pad, blob);
    paden.push(pad);
  }
  return paden;
}

async function leesBon(ctx, tochBewaren = false) {
  if (bezig) return;
  bezig = true;
  const pdf = wachtend[0]?.type === 'application/pdf';
  const bron = pdf ? 'pdf' : wachtend.every((f) => f.type === 'image/png') ? 'schermafbeelding' : 'foto';
  ctx.vel.innerHTML = `<h2 id="velKop">Bon wordt gelezen…</h2><div class="laden" aria-hidden="true"></div>
    <p class="klein" role="status" id="leesStand">Even geduld…</p><progress id="leesBalk" max="1" value="0"></progress>
    <p class="klein">Dit gebeurt op je telefoon. Laat Koopje open.</p>`;
  const stand = (tekst, deel) => {
    const t = ctx.vel.querySelector('#leesStand'), b = ctx.vel.querySelector('#leesBalk');
    if (t && tekst) t.textContent = tekst;
    if (b && deel !== undefined) b.value = deel;
  };
  try {
    const u = await lezer.lees(wachtend, stand);
    stand('Bon bewaren…');
    // Dubbele bon? Zelfde winkel, dag, tijd en totaal.
    const vingerafdruk = u.datum && u.totaal !== null ? await sha([u.winkel_code, u.datum, u.tijd || '', u.totaal.toFixed(2)].join('|')) : null;
    if (vingerafdruk && !tochBewaren) {
      const al = await api.haal('kp_bonnen', `select=id,winkel,datum,totaal&winkel_code=eq.${u.winkel_code}&datum=eq.${u.datum}&totaal=eq.${u.totaal}` + (u.tijd ? `&or=(tijd.is.null,tijd.eq.${u.tijd})` : '') + '&limit=1');
      if (al.length) { bezig = false; return dubbelVel(ctx, al[0]); }
    }
    const id = crypto.randomUUID();
    await api.voegToe('kp_bonnen', {
      id, soort: u.soort, winkel: u.winkel.slice(0, 60), winkel_code: u.winkel_code, datum: u.datum, tijd: u.tijd, totaal: u.totaal,
      bron, status: 'controle', vingerafdruk: tochBewaren ? null : vingerafdruk, opmerking: u.opmerking
    });
    let rijen = [];
    try {
      const ids = u.regels.map(() => crypto.randomUUID());
      rijen = u.regels.slice(0, 400).map((r, i) => ({
        id: ids[i], bon_id: id, volgorde: i, soort: r.soort, bontekst: r.bontekst, omschrijving: r.omschrijving,
        aantal: r.aantal, eenheid: r.eenheid, eenheidsprijs: r.eenheidsprijs, bedrag: r.bedrag, twijfel: r.twijfel,
        hoort_bij: r.hoort_bij !== null && r.hoort_bij < i ? ids[r.hoort_bij] : null
      }));
      if (rijen.length) await api.voegToeAlle('kp_bonregels', rijen);
    } catch (e) { await api.verwijderStil('kp_bonnen', 'id=eq.' + id); throw e; }
    if (u.soort === 'aankoop') {
      stand('Garantiebewijs bewaren…');
      try { await api.wijzig('kp_bonnen', 'id=eq.' + id, { fotos: await bewaarGarantie(id, wachtend) }); }
      catch (e) { meld('De bon is gelezen, maar het garantiebewijs kon niet worden opgeslagen. Voeg het later toe.', true); }
      // Een kaartje per apparaat op de bon (zie Apparaten).
      await ap.vanBon({ id, winkel: u.winkel, datum: u.datum }, rijen).catch((e) => console.warn('apparaten', e));
    }
    lokaal.bestanden.forEach((x) => URL.revokeObjectURL(x.url));
    lokaal = { id, bestanden: wachtend.map((f) => ({ url: URL.createObjectURL(f), pdf: f.type === 'application/pdf' })) };
    wachtend = [];
    ctx.vel.close();
    meld(u.klopt ? 'Bon gelezen. Het totaal klopt.' : 'Bon gelezen. Kijk de regels even na.');
    location.hash = '#/bon/' + id;
  } catch (e) {
    if (e.uitgelogd) throw e;
    if (e.status === 409) { bezig = false; return dubbelVel(ctx, { id: null, winkel: 'Deze bon', datum: null, totaal: null }); }
    kiesVel(ctx);
    const msg = e.offline ? 'Geen internetverbinding om de bon te bewaren. Probeer het straks opnieuw; de foto’s blijven klaarstaan.' : e.message;
    const fr = ctx.vel.querySelector('.foutregel');
    if (fr) fr.textContent = msg; else meld(msg, true);
  } finally {
    bezig = false;
  }
}

async function garantieErbij(f) {
  if (!f || !bon) return;
  if (!/^image\//.test(f.type) && f.type !== 'application/pdf') return meld('Kies een foto of een pdf.', true);
  meld('Garantiebewijs opslaan…');
  const paden = await bewaarGarantie(bon.id, [f]);
  await api.wijzig('kp_bonnen', 'id=eq.' + bon.id, { fotos: [...bon.fotos, ...paden].slice(0, 10), foto_tot: null });
  meld('Garantiebewijs bewaard');
  window.dispatchEvent(new HashChangeEvent('hashchange'));
}

function dubbelVel(ctx, d) {
  ctx.vel.innerHTML = `<h2 id="velKop">Deze bon staat er al in</h2>
    <p>${esc(d.winkel)} · ${datumLang(d.datum)} · ${euro(d.totaal)}</p>
    <p class="klein">Zelfde winkel, dag, tijd en totaal. Is het echt een andere bon (bijvoorbeeld twee keer hetzelfde gekocht)? Bewaar hem dan toch.</p>
    <div class="knoppen">${d.id ? `<a class="knop licht" href="#/bon/${d.id}" data-bon="annuleer">Bekijk de bon</a>` : '<button type="button" class="knop licht" data-bon="annuleer">Annuleren</button>'}
      <button type="button" class="knop" data-bon="toch">Toch bewaren</button></div>`;
}

/* ---------- Eén bon nakijken ---------- */
async function laadBon(id) {
  const [b] = await api.haal('kp_bonnen', 'select=*&id=eq.' + encodeURIComponent(id));
  if (!b) throw new Error('Deze bon bestaat niet (meer).');
  bon = b;
  regels = await api.haal('kp_bonregels', 'select=*&bon_id=eq.' + b.id + '&order=volgorde.asc');
}
export const huidig = () => ({ bon, regels });

function hoeveelheid(r) {
  if (r.eenheid === 'kg') return `${getalTekst(r.aantal, 3)} kg${r.eenheidsprijs ? ` × ${euro(r.eenheidsprijs)}/kg` : ''}`;
  if (r.eenheid === 'l') return `${getalTekst(r.aantal, 3)} l${r.eenheidsprijs ? ` × ${euro(r.eenheidsprijs)}/l` : ''}`;
  return Number(r.aantal) !== 1 ? `${getalTekst(r.aantal)} × ${r.eenheidsprijs ? euro(r.eenheidsprijs) : ''}` : '';
}

function regelKnop(r) {
  const sub = [r.bontekst && r.bontekst !== r.omschrijving ? r.bontekst : '', hoeveelheid(r)].filter(Boolean).join(' · ');
  const label = r.soort === 'statiegeld' || r.soort === 'retour' ? `<span class="label blauw">${SOORT[r.soort]}</span>` : r.soort === 'overig' ? '<span class="label let">Overig</span>' : '';
  return `<button class="bonregel ${r.soort}${r.twijfel ? ' twijfel' : ''}" data-bon="regel" data-id="${r.id}">
    <span class="tekst"><b>${esc(r.omschrijving || r.bontekst)}</b>${sub ? `<small>${esc(sub)}</small>` : ''}${label}${r.product_id && productNaam(r.product_id) ? `<small class="gekoppeld">✓ ${esc(productNaam(r.product_id))}</small>` : ''}${r.twijfel ? '<small class="twijfeltekst">Niet zeker gelezen: klopt dit?</small>' : ''}</span>
    <span class="bedrag">${euro(r.bedrag)}</span></button>`;
}

export async function bonScherm(ctx) {
  const id = location.hash.split('/')[2];
  const nr = ctx.nr();
  await laadBon(id);
  const apparatenBlok = await ap.bonBlok(bon, regels);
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
        ${bon.fotos.map((p, i) => `<button class="knop licht" data-bon="foto" data-pad="${esc(p)}">${p.endsWith('.pdf') ? 'Pdf' : 'Bon'}${bon.fotos.length > 1 ? ' ' + (i + 1) : ''} bekijken</button>`).join('')}
        ${!bon.fotos.length && lokaal.id === bon.id ? lokaal.bestanden.map((x, i) => `<a class="knop licht" href="${x.url}" target="_blank" rel="noopener">${x.pdf ? 'Pdf' : 'Foto'}${lokaal.bestanden.length > 1 ? ' ' + (i + 1) : ''} bekijken</a>`).join('') : ''}
        ${bon.soort === 'aankoop' ? `<label class="knop licht">${bon.fotos.length ? '+ Nog een bewijs' : 'Bon bewaren als garantiebewijs'}<input type="file" accept="image/*,application/pdf" data-bonkies="garantie" hidden></label>` : ''}</div>
    </section>
    <h2 class="groepkop">${regels.length} regels</h2>
    ${koppelStand()}
    <section class="kaart">${regels.map(regelKnop).join('') || '<p class="leegte">Geen regels gelezen.</p>'}
      <button class="knop licht breed" data-bon="nieuweregel">+ Regel toevoegen</button></section>
    ${apparatenBlok}
    ${bon.status === 'controle' ? '<button class="knop breed" data-bon="klaar">Klaar met nakijken</button>' : '<p class="klein">Nagekeken.</p>'}
    <button class="knop licht breed gevaar" data-bon="wis">Bon verwijderen</button>`;
}

function koppelStand() {
  const art = regels.filter((r) => r.soort === 'artikel');
  if (!art.length || bon.soort === 'aankoop') return '';
  const n = art.filter((r) => r.product_id).length;
  return `<p class="klein">${n} van ${art.length} artikelen gekoppeld aan je producten.${n < art.length ? ' Tik op een regel om hem te koppelen; Koopje onthoudt het voor ' + esc(lezer.winkelNaam(bon.winkel_code)) + '.' : ''}</p>`;
}

function productKeuze(r) {
  const alle = producten().filter((p) => p.actief !== false || p.id === r.product_id).slice().sort((a, b) => a.naam.localeCompare(b.naam, 'nl'));
  if (!alle.length) return '';
  const tip = suggesties([r.omschrijving, r.bontekst].join(' ')).filter((p) => p.id !== r.product_id);
  const naam = (p) => esc(p.naam + (p.variant ? ' ' + p.variant : ''));
  const huidig = r.product_id ? alle.find((p) => p.id === r.product_id) : null;
  return `<label class="veld">Hoort bij product<select name="product">
      <option value="">Geen (geen vast product)</option>
      ${huidig ? `<option value="${huidig.id}" selected>${naam(huidig)}</option>` : ''}
      ${tip.length ? `<optgroup label="Lijkt op">${tip.map((p) => `<option value="${p.id}">${naam(p)}</option>`).join('')}</optgroup>` : ''}
      <optgroup label="Alle producten">${alle.filter((p) => p.id !== r.product_id).map((p) => `<option value="${p.id}">${naam(p)}</option>`).join('')}</optgroup>
    </select><small>Zo telt deze aankoop mee in de prijsgeschiedenis van het product.</small></label>`;
}

function regelVel(ctx, r) {
  const nieuw = !r;
  r ||= { soort: 'artikel', omschrijving: '', bontekst: '', aantal: 1, eenheid: 'st', bedrag: '' };
  const neg = r.soort === 'korting' || r.soort === 'retour';
  ctx.vel.innerHTML = `<form data-form="bonregel" data-id="${nieuw ? '' : r.id}" novalidate>
    <h2 id="velKop">${nieuw ? 'Regel toevoegen' : 'Regel nakijken'}</h2>
    ${r.bontekst ? `<p class="klein">Op de bon: <b>${esc(r.bontekst)}</b></p>` : ''}
    <label class="veld">Omschrijving<input name="omschrijving" required maxlength="120" value="${esc(r.omschrijving)}"></label>
    ${productKeuze(r)}
    <label class="veld">Soort<select name="soort">${Object.entries(SOORT).map(([k, l]) => `<option value="${k}" ${r.soort === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
    <div class="rij">
      <label class="veld">Aantal<input name="aantal" inputmode="decimal" value="${esc(getalTekst(r.aantal, 3))}"></label>
      <label class="veld">Per<select name="eenheid">${[['st', 'stuk'], ['kg', 'kilo'], ['l', 'liter']].map(([k, l]) => `<option value="${k}" ${r.eenheid === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
    </div>
    <label class="veld">Bedrag van de regel<input name="bedrag" inputmode="decimal" required value="${r.bedrag === '' ? '' : esc(getalTekst(Math.abs(r.bedrag)))}" placeholder="0,00">
      <small>${neg ? 'Korting en ingeleverd statiegeld tellen vanzelf als min.' : 'Bij korting of ingeleverd statiegeld telt het vanzelf als min.'}</small></label>
    ${!nieuw && kanLeren(r) ? `<label class="vink"><input type="checkbox" name="onthoud" checked> Onthoud voor ${esc(lezer.winkelNaam(bon.winkel_code))}: „${esc(r.bontekst)}” is voortaan deze omschrijving${producten().length ? ' en dit product' : ''}</label>` : ''}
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
    const oud = regels.find((x) => x.id === f.dataset.id);
    let omschrijving = f.omschrijving.value.trim();
    // Net gekoppeld en de gelezen omschrijving niet aangepast: dan de naam van het product gebruiken.
    if (oud && !oud.product_id && f.product?.value && omschrijving === oud.omschrijving) omschrijving = productNaam(f.product.value) || omschrijving;
    const soort = f.soort.value;
    const aantal = leesGetal(f.aantal.value) ?? 1;
    let bedrag = leesGetal(f.bedrag.value);
    if (!omschrijving) throw new Error('Vul een omschrijving in.');
    if (!(aantal > 0) || aantal >= 10000) throw new Error('Het aantal klopt niet.');
    if (bedrag === null || Number.isNaN(bedrag) || Math.abs(bedrag) >= 100000) throw new Error('Vul het bedrag in, bijvoorbeeld 2,49.');
    bedrag = soort === 'korting' || soort === 'retour' ? -Math.abs(bedrag) : Math.abs(bedrag);
    const eenheid = f.eenheid.value;
    const product_id = f.product ? f.product.value || null : undefined;
    const velden = { omschrijving, soort, aantal, eenheid, bedrag, twijfel: false, eenheidsprijs: aantal !== 1 && soort === 'artikel' ? Math.round((bedrag / aantal) * 1000) / 1000 : null };
    if (product_id !== undefined) velden.product_id = product_id;
    if (!f.dataset.id) {
      await api.voegToe('kp_bonregels', { ...velden, bon_id: bon.id, bontekst: '', volgorde: regels.reduce((m, r) => Math.max(m, r.volgorde), 0) + 1 });
      return;
    }
    await api.wijzig('kp_bonregels', 'id=eq.' + f.dataset.id, velden);
    const r = regels.find((x) => x.id === f.dataset.id);
    if (f.onthoud?.checked && kanLeren(r)) {
      const al = await api.haal('kp_afkortingen', `select=keer&winkel_code=eq.${bon.winkel_code}&sleutel=eq.${encodeURIComponent(r.sleutel)}`);
      await api.bewaarRij('kp_afkortingen', { winkel_code: bon.winkel_code, sleutel: r.sleutel, omschrijving, product_id: velden.product_id ?? r.product_id ?? null, soort, keer: (al[0]?.keer || 0) + 1 }, 'winkel_code,sleutel');
      return `Onthouden voor ${lezer.winkelNaam(bon.winkel_code)}`;
    }
    return;
  }
  if (f.dataset.form === 'bonkop') {
    const totaal = leesGetal(f.totaal.value);
    if (Number.isNaN(totaal)) throw new Error('Het totaal klopt niet, bijvoorbeeld 48,73.');
    const soort = f.soort.value;
    const velden = { winkel: f.winkel.value.trim().slice(0, 60), datum: f.datum.value || null, tijd: f.tijd.value || null, totaal, soort };
    // Geen aankoop meer: het bewaarde bewijs gaat morgen weg.
    if (soort !== bon.soort) velden.foto_tot = soort === 'aankoop' ? null : plusDagen(0);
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
  if (wat === 'afkortingen') { await afkortingenVel(ctx); return false; }
  if (wat === 'afkwis') {
    await api.verwijder('kp_afkortingen', `winkel_code=eq.${encodeURIComponent(el.dataset.w)}&sleutel=eq.${encodeURIComponent(el.dataset.s)}`);
    meld('Vergeten'); await afkortingenVel(ctx); return false;
  }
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

/* ---------- Geleerde afkortingen ---------- */
async function afkortingenVel(ctx) {
  const lijst = await api.haal('kp_afkortingen', 'select=winkel_code,sleutel,omschrijving,product_id,keer&order=winkel_code.asc,sleutel.asc&limit=2000');
  const per = new Map();
  for (const a of lijst) per.set(a.winkel_code, [...(per.get(a.winkel_code) || []), a]);
  ctx.vel.innerHTML = `<h2 id="velKop">Geleerde afkortingen</h2>
    ${lijst.length ? '' : '<p class="leegte">Nog niets geleerd. Verbeter een regel op een bon en laat "Onthoud" aan staan.</p>'}
    ${[...per].map(([w, l]) => `<h3>${esc(lezer.winkelNaam(w))} (${l.length})</h3>
      <div class="afklijst">${l.map((a) => `<div class="afkrij"><span class="tekst"><b>${esc(a.sleutel.toUpperCase())}</b>
        <small>→ ${esc(a.omschrijving)}${a.product_id && productNaam(a.product_id) ? ' · ✓ ' + esc(productNaam(a.product_id)) : ''}</small></span>
        <button type="button" class="knop-rond" data-bon="afkwis" data-w="${esc(w)}" data-s="${esc(a.sleutel)}" aria-label="${esc(a.sleutel)} vergeten">✕</button></div>`).join('')}</div>`).join('')}
    <p class="klein">Vergeten verandert eerdere bonnen niet; nieuwe bonnen worden dan weer gewoon gelezen.</p>
    <div class="knoppen"><button type="button" class="knop" data-doe="sluit">Sluiten</button></div>`;
  if (!ctx.vel.open) ctx.vel.showModal();
}

/* ---------- Instelling ---------- */
export function instellingBlok() {
  return `<section class="kaart vol"><h2>Bonnen</h2>
    <p class="klein">Koopje onthoudt per winkel wat afkortingen op de bon betekenen en bij welk product ze horen.</p>
    <button type="button" class="knop licht" data-bon="afkortingen">Geleerde afkortingen</button>
    <p class="klein">Bonnen worden op je telefoon gelezen: foto's van boodschappenbonnen gaan nergens heen. Bonnen van aankopen (apparaten en dergelijke) bewaart Koopje in een afgeschermde opslag als garantiebewijs. Betaal- en klantgegevens worden nooit bewaard.</p></section>`;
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

export function wis() { bonnen = []; bon = null; regels = []; wachtend = []; lokaal = { id: null, bestanden: [] }; bewaar('bonnen', null); lezer.stop(); }

function icoon(naam) {
  if (naam === 'camera') return '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg>';
  return '';
}
