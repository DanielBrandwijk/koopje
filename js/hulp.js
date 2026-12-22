// Kleine hulpjes voor alle schermen.
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Bedragen: '€ 2,49'. Invoer mag met komma of punt.
const EURO = new Intl.NumberFormat('nl-NL', { style: 'currency', currency: 'EUR' });
export const euro = (n) => (n === null || n === undefined || n === '' ? '' : EURO.format(Number(n)));
export function leesGetal(tekst) {
  const s = String(tekst ?? '').trim().replace(/[€\s]/g, '').replace(',', '.');
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : NaN;
}
export const getalTekst = (n, max = 2) => (n === null || n === undefined ? '' : Number(n).toLocaleString('nl-NL', { maximumFractionDigits: max, useGrouping: false }));

let klok;
export function meld(tekst, fout = false) {
  const el = document.getElementById('melding');
  el.textContent = tekst;
  el.classList.toggle('fout', fout);
  el.classList.add('zichtbaar');
  clearTimeout(klok);
  klok = setTimeout(() => el.classList.remove('zichtbaar'), fout ? 6000 : 3000);
}

// Eigen voorvoegsel: andere apps staan op hetzelfde adres.
export function lees(sleutel, anders = null) {
  try { return JSON.parse(localStorage.getItem('koopje.' + sleutel)) ?? anders; } catch (e) { return anders; }
}
export function bewaar(sleutel, waarde) {
  try {
    if (waarde === null) localStorage.removeItem('koopje.' + sleutel);
    else localStorage.setItem('koopje.' + sleutel, JSON.stringify(waarde));
  } catch (e) { /* opslag vol of uitgeschakeld */ }
}

// Zoeken zonder op hoofdletters of accenten te letten.
export const plat = (s) => String(s ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
