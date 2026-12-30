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

// Inspreken met de spraakherkenning van de telefoon. Zonder ondersteuning verschijnt er geen knop.
const Spraak = window.SpeechRecognition || window.webkitSpeechRecognition;
export const kanDicteren = !!Spraak;
let luister = null;
// Stoppen zonder dat er daarna nog tekst in het veld komt (bijvoorbeeld na Toevoegen).
export function stopDicteren() { if (luister) { luister.negeer = true; luister.abort(); } }
export function dicteer(knop, veld) {
  if (luister) { luister.stop(); return; }
  const r = new Spraak();
  r.lang = 'nl-NL';
  r.interimResults = true;
  r.continuous = false; // per zin; tik nog eens om verder te praten
  const begin = veld.value.trim() ? veld.value.trim().replace(/,$/, '') + ', ' : '';
  let vast = '';
  r.onresult = (e) => {
    if (r.negeer) return;
    let tussen = '';
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const t = e.results[i][0].transcript;
      if (e.results[i].isFinal) vast += t; else tussen += t;
    }
    veld.value = (begin + vast + tussen).slice(0, veld.maxLength > 0 ? veld.maxLength : 400);
  };
  r.onerror = (e) => {
    if (e.error === 'not-allowed' || e.error === 'service-not-allowed') meld('Geef de app toestemming om de microfoon te gebruiken.', true);
    else if (e.error === 'network') meld('Inspreken werkt alleen met internet.', true);
    else if (e.error !== 'no-speech' && e.error !== 'aborted') meld('Inspreken lukte niet. Probeer het nog eens.', true);
  };
  const stand = (aan) => { knop.classList.toggle('aan', aan); knop.setAttribute('aria-pressed', String(aan)); };
  r.onend = () => { luister = null; stand(false); };
  luister = r;
  stand(true);
  try { r.start(); } catch (e) { luister = null; stand(false); meld('Inspreken lukte niet.', true); }
}
