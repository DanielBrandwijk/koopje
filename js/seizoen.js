// Kinderkleding, deel K4: seizoenskalender. Gedeeld en aan te passen (kp_instellingen, sleutel 'seizoenen').
// In een seizoen laat Koopje per kind de maat zien die je nodig hebt, met één tik naar de wensenlijst.
import * as api from './api.js';
import * as kk from './kinderen.js';
import { CATEGORIEEN } from './kleding.js';
import { esc, meld, lees, bewaar } from './hulp.js';

export const STANDAARD = [
  { id: 'winter', naam: 'Winterjassen en laarzen', van: 8, tot: 10, categorieen: ['jassen', 'laarzen', 'schoenen'], aan: true },
  { id: 'voorjaar', naam: 'Regenjassen en zomerschoenen', van: 2, tot: 4, categorieen: ['regenkleding', 'schoenen'], aan: true },
  { id: 'zwemmen', naam: 'Zwemkleding', van: 5, tot: 6, categorieen: ['zwemkleding'], aan: true },
];
const MAAND = ['januari', 'februari', 'maart', 'april', 'mei', 'juni', 'juli', 'augustus', 'september', 'oktober', 'november', 'december'];
const kort = (m) => MAAND[m - 1].slice(0, 3);
const TITEL = { jassen: 'Winterjas', laarzen: 'Laarzen', schoenen: 'Schoenen', regenkleding: 'Regenjas', zwemkleding: 'Zwemkleding' };
const catNaam = (c) => (CATEGORIEEN.find(([k]) => k === c) || [c, c])[1];
const schoen = (c) => !!(CATEGORIEEN.find(([k]) => k === c) || [])[3];

let seizoenen = lees('seizoenen', STANDAARD);

export async function laad() {
  try {
    const r = await api.haal('kp_instellingen', 'select=waarde&sleutel=eq.seizoenen');
    seizoenen = Array.isArray(r[0]?.waarde) ? r[0].waarde : STANDAARD;
    bewaar('seizoenen', seizoenen);
  } catch (e) { if (!e.offline) throw e; }
}
// Ook seizoenen over de jaarwisseling (bijvoorbeeld november tot januari).
export const binnen = (s, m) => (s.van <= s.tot ? m >= s.van && m <= s.tot : m >= s.van || m <= s.tot);
const deze = () => new Date().getMonth() + 1;
export const actief = () => seizoenen.filter((s) => s.aan && binnen(s, deze()));
const binnenkort = () => { const v = (deze() % 12) + 1; return seizoenen.filter((s) => s.aan && s.van === v && !binnen(s, deze())); };
const periode = (s) => (s.van === s.tot ? MAAND[s.van - 1] : `${kort(s.van)} – ${kort(s.tot)}`);

function maatVan(k, c) {
  if (schoen(c)) return k.schoenmaat ? 'maat ' + String(Number(k.schoenmaat)).replace('.', ',') : null;
  return k.kledingmaat ? 'maat ' + k.kledingmaat : null;
}

// Blok bovenaan het scherm Kinderen.
export function blok() {
  const kinderen = kk.alle();
  const nu = actief(), straks = binnenkort();
  if (!kinderen.length || (!nu.length && !straks.length)) {
    return `<p class="klein"><button type="button" class="linkknop" data-seizoen="aanpassen">Seizoenskalender</button>${nu.length || straks.length ? '' : ' · nu geen seizoen'}</p>`;
  }
  return `${nu.map((s) => `<section class="kaart vol seizoen">
      <h2>Seizoen: ${esc(s.naam)} <small>${periode(s)}</small></h2>
      <p class="klein">Past het nog? Zet wat nodig is op de wensenlijst, dan let je op korting.</p>
      ${kinderen.map((k) => `<div class="seizoenkind"><b>${esc(k.naam)}</b><span class="knoppen links">${s.categorieen.map((c) => {
        const m = maatVan(k, c);
        return `<button type="button" class="knop licht" data-seizoen="wens" data-kind="${k.id}" data-cat="${esc(c)}">${esc(TITEL[c] || catNaam(c))}${m ? ' ' + esc(m) : ''}</button>`;
      }).join('')}</span></div>`).join('')}
    </section>`).join('')}
    ${straks.map((s) => `<p class="klein seizoenstraks">Vanaf ${MAAND[s.van - 1]}: <b>${esc(s.naam)}</b>. Kijk alvast of de maten nog kloppen.</p>`).join('')}
    <p class="klein"><button type="button" class="linkknop" data-seizoen="aanpassen">Seizoenskalender aanpassen</button></p>`;
}

/* ---------- Aanpassen ---------- */
function rij(s, i) {
  const opties = (w) => MAAND.map((m, j) => `<option value="${j + 1}" ${w === j + 1 ? 'selected' : ''}>${m}</option>`).join('');
  return `<fieldset class="seizoenrij" data-i="${i}" data-id="${esc(s.id)}">
    <label class="vink"><input type="checkbox" name="aan" ${s.aan ? 'checked' : ''}><span>Aan</span></label>
    <label class="veld">Naam<input name="naam" maxlength="60" value="${esc(s.naam)}" required></label>
    <div class="rij"><label class="veld">Van<select name="van">${opties(s.van)}</select></label><label class="veld">Tot en met<select name="tot">${opties(s.tot)}</select></label></div>
    <div class="keuzes">${CATEGORIEEN.map(([c, n]) => `<label><input type="checkbox" name="cat" value="${c}" ${s.categorieen.includes(c) ? 'checked' : ''}><span>${esc(n)}</span></label>`).join('')}</div>
    <button type="button" class="knop licht gevaar" data-seizoen="weg" data-i="${i}">Seizoen verwijderen</button>
  </fieldset>`;
}
export function vel(ctx, lijst = seizoenen) {
  ctx.vel.innerHTML = `<form data-form="seizoenen" novalidate>
    <h2 id="velKop">Seizoenskalender</h2>
    <p class="klein">In een seizoen staat bij Kinderen per kind de maat die je nodig hebt. Aan het begin krijg je een melding.</p>
    ${lijst.map(rij).join('')}
    <button type="button" class="knop licht breed" data-seizoen="erbij">+ Seizoen toevoegen</button>
    <button type="button" class="knop licht breed" data-seizoen="standaard">Terug naar de standaard</button>
    <p class="foutregel" role="alert"></p>
    <div class="knoppen"><button type="button" class="knop licht" data-doe="sluit">Annuleren</button><button class="knop">Opslaan</button></div>
  </form>`;
  if (!ctx.vel.open) ctx.vel.showModal();
}
function uitFormulier(f) {
  return [...f.querySelectorAll('.seizoenrij')].map((fs, i) => ({
    id: fs.dataset.id || 's' + Date.now().toString(36) + i,
    naam: fs.querySelector('[name=naam]').value.trim().slice(0, 60),
    van: Number(fs.querySelector('[name=van]').value), tot: Number(fs.querySelector('[name=tot]').value),
    categorieen: [...fs.querySelectorAll('[name=cat]:checked')].map((x) => x.value),
    aan: fs.querySelector('[name=aan]').checked,
  }));
}
export async function bewaarFormulier(f) {
  const lijst = uitFormulier(f);
  for (const s of lijst) {
    if (!s.naam) throw new Error('Geef elk seizoen een naam.');
    if (!s.categorieen.length) throw new Error(`Kies bij "${s.naam}" minstens één soort kleding.`);
  }
  await api.bewaarRij('kp_instellingen', { sleutel: 'seizoenen', waarde: lijst, gewijzigd_op: new Date().toISOString() }, 'sleutel');
  seizoenen = lijst; bewaar('seizoenen', lijst);
}

// Klikken op data-seizoen. wensVel komt uit kleding.js (via app.js).
export function klik(el, ctx, wensVel) {
  const wat = el.dataset.seizoen;
  if (wat === 'aanpassen') return vel(ctx);
  if (wat === 'wens') {
    const k = kk.alle().find((x) => x.id === el.dataset.kind);
    const c = el.dataset.cat;
    const maat = k && (schoen(c) ? (k.schoenmaat ? String(Number(k.schoenmaat)).replace('.', ',') : '') : (k.kledingmaat ? String(k.kledingmaat) : ''));
    return wensVel(ctx, null, { titel: `${TITEL[c] || catNaam(c)}${k ? ' voor ' + k.naam : ''}`, kind_id: k?.id, maat });
  }
  const f = ctx.vel.querySelector('form[data-form="seizoenen"]');
  const lijst = f ? uitFormulier(f) : [...seizoenen];
  if (wat === 'erbij') { lijst.push({ id: 's' + Date.now().toString(36), naam: '', van: deze(), tot: deze(), categorieen: [], aan: true }); return vel(ctx, lijst); }
  if (wat === 'weg') { lijst.splice(Number(el.dataset.i), 1); return vel(ctx, lijst); }
  if (wat === 'standaard') { meld('Standaard ingevuld. Tik Opslaan om te bewaren.'); return vel(ctx, STANDAARD.map((s) => ({ ...s }))); }
}

export function wis() { seizoenen = STANDAARD; bewaar('seizoenen', null); }
