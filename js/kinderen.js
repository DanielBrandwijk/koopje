// Kinderkleding, deel K1: kinderprofielen, maat ophogen en maatherinnering.
import * as api from './api.js';
import { esc, meld, lees, bewaar, leesGetal } from './hulp.js';

export const KLEDINGMATEN = [50, 56, 62, 68, 74, 80, 86, 92, 98, 104, 110, 116, 122, 128, 134, 140, 146, 152, 158, 164, 170, 176];
const MAANDEN = { kleding: 6, onder: 6, schoen: 4 }; // na zoveel maanden dezelfde maat: vragen of het nog past

let kinderen = lees('kinderen', []);
export const alle = () => kinderen;

const vandaag = () => new Date().toLocaleDateString('sv-SE');
const datumLang = (d) => new Date(d + 'T12:00').toLocaleDateString('nl-NL', { day: 'numeric', month: 'long', year: 'numeric' });
const schoenTekst = (m) => String(Number(m)).replace('.', ',') ;
const volgendeKleding = (m) => KLEDINGMATEN.find((x) => x > Number(m)) ?? null;
// Maat van–t/m: 110 t/m 116 → "110/116" (zoals H&M), 110 t/m 122 → "110–122".
export function maatTekst(van, tot) {
  if (!van) return '';
  if (!tot || Number(tot) === Number(van)) return String(van);
  return `${van}${volgendeKleding(van) === Number(tot) ? '/' : '–'}${tot}`;
}
export const bovenTekst = (k) => maatTekst(k.kledingmaat, k.kledingmaat_tot);
export const onderTekst = (k) => maatTekst(k.ondermaat, k.ondermaat_tot);

// Maat per winkel (kk_kinderen.winkelmaten): { hm: { stap: 1, dubbel: true, schoen: 0 } }.
// stap = zoveel maten groter (+) of kleiner (-) kopen; dubbel = winkel werkt met 98/104, 110/116 …
const schuif = (m, stap) => { const i = KLEDINGMATEN.indexOf(Number(m)); return i < 0 ? Number(m) : KLEDINGMATEN[Math.min(KLEDINGMATEN.length - 1, Math.max(0, i + stap))]; };
const paar = (m) => { const i = KLEDINGMATEN.indexOf(Number(m)); if (i < 0) return String(m); const j = i - (i % 2); return `${KLEDINGMATEN[j]}/${KLEDINGMATEN[j + 1] ?? KLEDINGMATEN[j]}`; };
export const winkelInstelling = (k, winkel) => (winkel && k.winkelmaten && k.winkelmaten[winkel]) || {};
export function maatBij(k, soort, winkel) {
  const w = winkelInstelling(k, winkel);
  if (soort === 'schoen') {
    if (!k.schoenmaat) return '';
    return schoenTekst(Math.min(48, Math.max(15, Number(k.schoenmaat) + (w.schoen || 0))));
  }
  const [van, tot] = soort === 'onder' ? [k.ondermaat, k.ondermaat_tot] : [k.kledingmaat, k.kledingmaat_tot];
  if (!van) return '';
  const v = schuif(van, w.stap || 0), t = tot ? schuif(tot, w.stap || 0) : null;
  if (!w.dubbel) return maatTekst(v, t);
  const a = paar(v), b = t ? paar(t) : a;
  return a === b ? a : `${a}–${b}`;
}
// Eén maat verder; een bereik schuift helemaal op.
function verder(van, tot) {
  const nv = volgendeKleding(van);
  if (nv === null) return null;
  const nt = tot ? volgendeKleding(tot) ?? Number(tot) : null;
  return { van: nv, tot: nt && nt > nv ? nt : null };
}
const volgendeSchoen = (m) => (Number(m) + 1 <= 48 ? Number(m) + 1 : null);
function maandenSinds(d) {
  const a = new Date(d + 'T12:00'), b = new Date();
  return (b.getFullYear() - a.getFullYear()) * 12 + (b.getMonth() - a.getMonth()) - (b.getDate() < a.getDate() ? 1 : 0);
}

const naarTekst = (van, tot) => { const v = verder(van, tot); return v ? maatTekst(v.van, v.tot) : null; };
// Welke maten zijn aan een controle toe?
export function herinneringen() {
  const uit = [];
  for (const k of kinderen) {
    if (k.kledingmaat && maandenSinds(k.kleding_sinds) >= MAANDEN.kleding) uit.push({ k, soort: 'kleding', maat: bovenTekst(k), volgende: naarTekst(k.kledingmaat, k.kledingmaat_tot), maanden: maandenSinds(k.kleding_sinds) });
    if (k.ondermaat && maandenSinds(k.onder_sinds) >= MAANDEN.onder) uit.push({ k, soort: 'onder', maat: onderTekst(k), volgende: naarTekst(k.ondermaat, k.ondermaat_tot), maanden: maandenSinds(k.onder_sinds) });
    if (k.schoenmaat && maandenSinds(k.schoen_sinds) >= MAANDEN.schoen) uit.push({ k, soort: 'schoen', maat: k.schoenmaat, volgende: volgendeSchoen(k.schoenmaat), maanden: maandenSinds(k.schoen_sinds) });
  }
  return uit;
}

export async function laad() {
  try {
    kinderen = await api.haal('kk_kinderen', 'select=*&order=volgorde.asc,gemaakt_op.asc');
    bewaar('kinderen', kinderen); bewaar('kinderen_op', Date.now());
    return null;
  } catch (e) {
    if (e.offline) return lees('kinderen_op');
    throw e;
  }
}

const NAAM = { kleding: 'bovenmaat', onder: 'ondermaat', schoen: 'schoenmaat' };
function herinneringBlok(h) {
  const schoen = h.soort === 'schoen';
  const wat = schoen ? `schoenmaat ${schoenTekst(h.maat)}` : `${h.soort === 'onder' ? 'ondermaat' : 'bovenmaat'} ${h.maat}`;
  const naar = h.volgende === null ? '' : schoen ? `Naar ${schoenTekst(h.volgende)}` : `Naar ${h.volgende}`;
  return `<div class="herinnering" role="group" aria-label="Maatcontrole ${esc(h.k.naam)}">
    <p><b>Past ${wat} nog?</b><br><span class="klein">Al ${h.maanden} maanden dezelfde ${NAAM[h.soort]}.</span></p>
    <div class="knoppen"><button class="knop licht" data-kk="past" data-id="${h.k.id}" data-soort="${h.soort}">Ja, past nog</button>
    ${naar ? `<button class="knop" data-kk="op" data-id="${h.k.id}" data-soort="${h.soort}">${naar}</button>` : ''}</div>
  </div>`;
}

function kindKaart(k, hs) {
  const voork = [k.kleuren && `Kleuren: ${k.kleuren}`, k.stijl && `Stijl: ${k.stijl}`, k.merken && `Merken: ${k.merken}`, k.liever_niet && `Liever niet: ${k.liever_niet}`].filter(Boolean);
  const vk = naarTekst(k.kledingmaat, k.kledingmaat_tot), vo = naarTekst(k.ondermaat, k.ondermaat_tot), vs = k.schoenmaat ? volgendeSchoen(k.schoenmaat) : null;
  return `<section class="kaart vol kind">
    <div class="kop"><h2>${esc(k.naam)}</h2><button class="knop licht klein-knop" data-kk="bewerk" data-id="${k.id}" aria-label="${esc(k.naam)} wijzigen">Wijzigen</button></div>
    ${hs.map(herinneringBlok).join('')}
    <div class="maten">
      <div class="maat"><small>Boven</small><b>${k.kledingmaat ? `maat ${bovenTekst(k)}` : '–'}</b>
        <small>${k.kledingmaat ? `sinds ${datumLang(k.kleding_sinds)}` : 'nog niet ingevuld'}</small>
        ${k.kledingmaat && vk ? `<button class="knop licht" data-kk="op" data-id="${k.id}" data-soort="kleding" aria-label="Bovenmaat van ${esc(k.naam)} naar ${vk}">Naar ${vk}</button>` : ''}</div>
      <div class="maat"><small>Onder</small><b>${k.ondermaat ? `maat ${onderTekst(k)}` : '–'}</b>
        <small>${k.ondermaat ? `sinds ${datumLang(k.onder_sinds)}` : 'nog niet ingevuld'}</small>
        ${k.ondermaat && vo ? `<button class="knop licht" data-kk="op" data-id="${k.id}" data-soort="onder" aria-label="Ondermaat van ${esc(k.naam)} naar ${vo}">Naar ${vo}</button>` : ''}</div>
      <div class="maat"><small>Schoenen</small><b>${k.schoenmaat ? `maat ${schoenTekst(k.schoenmaat)}` : '–'}</b>
        <small>${k.schoenmaat ? `sinds ${datumLang(k.schoen_sinds)}` : 'nog niet ingevuld'}</small>
        ${k.schoenmaat && vs ? `<button class="knop licht" data-kk="op" data-id="${k.id}" data-soort="schoen" aria-label="Schoenmaat van ${esc(k.naam)} naar ${schoenTekst(vs)}">Naar ${schoenTekst(vs)}</button>` : ''}</div>
    </div>
    ${voork.length ? `<p class="klein voorkeuren">${voork.map(esc).join('<br>')}</p>` : ''}
  </section>`;
}

export async function scherm(ctx) {
  const nr = ctx.nr();
  if (!kinderen.length) ctx.scherm.innerHTML = '<p class="leegte">Even laden…</p>';
  const [oud] = await Promise.all([laad(), ctx.seizoenLaad ? ctx.seizoenLaad().catch(() => {}) : null]);
  if (nr !== ctx.nr()) return;
  const hs = herinneringen();
  ctx.scherm.innerHTML = `<div class="kop"><h1>Kinderen</h1></div>
    ${ctx.seizoen ? ctx.seizoen() : ''}
    ${kinderen.length ? kinderen.map((k) => kindKaart(k, hs.filter((h) => h.k.id === k.id))).join('')
      : '<div class="kaart vol"><h2>Nog geen kinderen</h2><p class="klein">Voeg jullie kinderen toe met hun maten (boven, onder en schoenen). Daarna houdt Koopje bij wanneer een maat misschien niet meer past.</p></div>'}
    <button class="knop breed" data-kk="nieuw">+ Kind toevoegen</button>
    <p class="klein uitleg" style="margin-top:14px">Na ${MAANDEN.kleding} maanden dezelfde boven- of ondermaat of ${MAANDEN.schoen} maanden dezelfde schoenmaat vraagt Koopje of het nog past, hier en met een melding. Alleen de voornaam en maten worden bewaard.</p>
    ${oud ? `<p class="stand">Geen verbinding. Dit is de stand van ${new Date(oud).toLocaleString('nl-NL', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}.</p>` : ''}`;
}

const opties = (waarde) => KLEDINGMATEN.map((m) => `<option value="${m}" ${Number(waarde) === m ? 'selected' : ''}>${m}</option>`).join('');
const maatVelden = (label, naam, van, tot, uitleg) => `<div class="rij">
      <label class="veld">${label}<select name="${naam}"><option value="">Weet ik niet</option>${opties(van)}</select><small>${uitleg}</small></label>
      <label class="veld">t/m<select name="${naam}_tot"><option value="">Alleen deze maat</option>${opties(tot)}</select></label>
    </div>`;

export function vel(ctx, k) {
  const nieuw = !k;
  k = k || { naam: '', kledingmaat: null, ondermaat: null, schoenmaat: null, kleuren: '', stijl: '', merken: '', liever_niet: '' };
  ctx.vel.innerHTML = `<form data-form="kind" ${nieuw ? '' : `data-id="${k.id}"`} novalidate>
    <h2 id="velKop">${nieuw ? 'Kind toevoegen' : esc(k.naam) + ' wijzigen'}</h2>
    <label class="veld">Voornaam of bijnaam<input name="naam" required maxlength="30" autocomplete="off" value="${esc(k.naam)}"></label>
    ${maatVelden('Bovenmaat', 'kledingmaat', k.kledingmaat, k.kledingmaat_tot, 'Shirts, truien, jassen')}
    ${maatVelden('Ondermaat', 'ondermaat', k.ondermaat, k.ondermaat_tot, 'Broeken')}
    <p class="klein" style="margin:-4px 0 10px">Tussen twee maten in, zoals 110/116? Kies 110 t/m 116.</p>
    <div class="rij">
      <label class="veld">Schoenmaat<input name="schoenmaat" inputmode="decimal" maxlength="4" placeholder="31" value="${k.schoenmaat ? schoenTekst(k.schoenmaat) : ''}"><small>Halve maten mag: 31,5</small></label>
    </div>
    <p class="hint">Voorkeuren (mag leeg)</p>
    <label class="veld">Kleuren<input name="kleuren" maxlength="100" placeholder="blauw, groen" value="${esc(k.kleuren || '')}"></label>
    <label class="veld">Stijl<input name="stijl" maxlength="100" placeholder="sportief" value="${esc(k.stijl || '')}"></label>
    <label class="veld">Merken<input name="merken" maxlength="150" placeholder="HEMA, Name it" value="${esc(k.merken || '')}"></label>
    <label class="veld">Liever niet<input name="liever_niet" maxlength="150" placeholder="glitters, knopen" value="${esc(k.liever_niet || '')}"></label>
    <p class="foutregel" role="alert"></p>
    <div class="knoppen"><button type="button" class="knop licht" data-doe="sluit">Annuleren</button><button class="knop">Opslaan</button></div>
    ${nieuw ? '' : `<button type="button" class="knop gevaar breed" data-kk="wis" data-id="${k.id}" style="margin-top:12px">${esc(k.naam)} verwijderen</button>`}
  </form>`;
  ctx.vel.showModal();
}

export async function bewaarKind(f) {
  const naam = f.naam.value.trim();
  if (!naam) { f.naam.focus(); throw new Error('Vul een voornaam of bijnaam in.'); }
  const km = f.kledingmaat.value ? Number(f.kledingmaat.value) : null;
  const om = f.ondermaat.value ? Number(f.ondermaat.value) : null;
  const tot = (veld, van) => {
    const t = f[veld + '_tot'].value ? Number(f[veld + '_tot'].value) : null;
    if (t === null || van === null || t === van) return null;
    if (t < van) { f[veld + '_tot'].focus(); throw new Error('De maat bij t/m moet groter zijn dan de eerste maat.'); }
    return t;
  };
  const kt = tot('kledingmaat', km), ot = tot('ondermaat', om);
  const sm = leesGetal(f.schoenmaat.value);
  if (sm !== null && !(sm >= 15 && sm <= 48 && Number.isInteger(sm * 2))) { f.schoenmaat.focus(); throw new Error('Schoenmaat: tussen 15 en 48, eventueel met ,5.'); }
  const rij = {
    naam, kledingmaat: km, kledingmaat_tot: kt, ondermaat: om, ondermaat_tot: ot, schoenmaat: sm,
    kleuren: f.kleuren.value.trim() || null, stijl: f.stijl.value.trim() || null,
    merken: f.merken.value.trim() || null, liever_niet: f.liever_niet.value.trim() || null
  };
  const oud = kinderen.find((x) => x.id === f.dataset.id);
  if (oud) {
    // Andere maat: de klok voor de maatcontrole begint opnieuw.
    if (Number(oud.kledingmaat) !== Number(km) || Number(oud.kledingmaat_tot) !== Number(kt)) rij.kleding_sinds = vandaag();
    if (Number(oud.ondermaat) !== Number(om) || Number(oud.ondermaat_tot) !== Number(ot)) rij.onder_sinds = vandaag();
    if (Number(oud.schoenmaat) !== Number(sm)) rij.schoen_sinds = vandaag();
    await api.wijzig('kk_kinderen', 'id=eq.' + oud.id, rij);
  } else {
    rij.volgorde = kinderen.length;
    await api.voegToe('kk_kinderen', rij);
  }
}

const VELD = { kleding: ['kledingmaat', 'kleding_sinds', 'boven'], onder: ['ondermaat', 'onder_sinds', 'onder'], schoen: ['schoenmaat', 'schoen_sinds', 'schoenen'] };
// Knoppen met data-kk. Geeft true terug als het scherm opnieuw getekend moet worden.
export async function klik(el, ctx) {
  const k = kinderen.find((x) => x.id === el.dataset.id);
  const doe = el.dataset.kk;
  if (doe === 'nieuw') { vel(ctx, null); return false; }
  if (doe === 'bewerk' && k) { vel(ctx, k); return false; }
  if (!k) return false;
  el.disabled = true;
  try {
    if (doe === 'op') {
      const s = el.dataset.soort, v = VELD[s];
      if (s === 'schoen') {
        const naar = volgendeSchoen(k.schoenmaat);
        if (naar === null) return false;
        await api.wijzig('kk_kinderen', 'id=eq.' + k.id, { schoenmaat: naar, schoen_sinds: vandaag() });
        meld(`${k.naam}: schoenen nu maat ${schoenTekst(naar)}`);
        return true;
      }
      const n = verder(k[v[0]], k[v[0] + '_tot']);
      if (!n) return false;
      await api.wijzig('kk_kinderen', 'id=eq.' + k.id, { [v[0]]: n.van, [v[0] + '_tot']: n.tot, [v[1]]: vandaag() });
      meld(`${k.naam}: ${v[2]} nu maat ${maatTekst(n.van, n.tot)}`);
      return true;
    }
    if (doe === 'past') {
      await api.wijzig('kk_kinderen', 'id=eq.' + k.id, { [VELD[el.dataset.soort][1]]: vandaag() });
      meld(`Genoteerd. Koopje vraagt het over ${MAANDEN[el.dataset.soort]} maanden weer.`);
      return true;
    }
    if (doe === 'wis') {
      if (!confirm(`${k.naam} verwijderen, met alle maten en voorkeuren?`)) return false;
      await api.verwijder('kk_kinderen', 'id=eq.' + k.id);
      ctx.vel.close();
      meld('Verwijderd');
      return true;
    }
  } finally { el.disabled = false; }
  return false;
}

export function wis() { kinderen = []; bewaar('kinderen', null); }
