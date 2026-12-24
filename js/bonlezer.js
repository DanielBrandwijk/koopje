// Bon lezen op de telefoon zelf: tekstherkenning (Tesseract) voor foto's, pdf.js voor pdf's.
// Er gaat niets naar een andere dienst. Daarna haalt ontleed() winkel, datum, regels en totaal uit de tekst.
const BASIS = new URL('../vendor/', import.meta.url).href;

let werker = null;
let melder = null; // voortgang van de lopende klus
let opFout = null;  // fout in de achtergrond (bijv. bestand laadt niet): de lopende klus afbreken

// Nooit eindeloos wachten: na 'sec' seconden of bij een achtergrondfout stoppen met een duidelijke melding.
function bewaakt(belofte, sec, tekst) {
  let klok;
  return Promise.race([
    belofte,
    new Promise((_, fout) => {
      klok = setTimeout(() => fout(new Error(tekst)), sec * 1000);
      opFout = (e) => fout(new Error('De tekstherkenning liep vast (' + (e?.message || e) + '). Probeer het opnieuw.'));
    }),
  ]).finally(() => { clearTimeout(klok); opFout = null; });
}

async function laadScript(src) {
  await new Promise((ok, fout) => {
    const s = document.createElement('script');
    s.src = src; s.onload = ok;
    s.onerror = () => fout(new Error('De tekstherkenning kon niet laden. De eerste keer is internet nodig.'));
    document.head.append(s);
  });
}

async function tesseract() {
  if (werker) return werker;
  if (!window.Tesseract) await laadScript(BASIS + 'tesseract/tesseract.min.js');
  melder?.('Tekstherkenning klaarzetten (de eerste keer ongeveer 7 MB)…');
  try {
    const w = await bewaakt(window.Tesseract.createWorker('nld', 1, {
      workerPath: BASIS + 'tesseract/worker.min.js',
      corePath: BASIS + 'tesseract/core',
      langPath: BASIS + 'tesseract/lang',
      logger: (m) => { if (m.status === 'recognizing text' && melder) melder(null, m.progress); },
      errorHandler: (e) => { console.warn('tekstherkenning', e); opFout?.(e); },
    }), 120, 'De tekstherkenning laden duurt te lang. Heb je goed bereik? Probeer het opnieuw.');
    // Eén kolom tekst van wisselende grootte, spaties tussen kolommen bewaren.
    await w.setParameters({ tessedit_pageseg_mode: '4', preserve_interword_spaces: '1' });
    werker = w;
    return w;
  } catch (e) { stop(); throw e; }
}

// Foto voorbereiden: rechtop, grijs, meer contrast, niet te klein en niet te groot.
async function voorbereid(bron) {
  const beeld = bron instanceof Blob ? await createImageBitmap(bron, { imageOrientation: 'from-image' }) : bron;
  const { width: w, height: h } = beeld;
  const schaal = Math.min(4000 / Math.max(w, h), Math.max(1, 1400 / w));
  const c = document.createElement('canvas');
  c.width = Math.round(w * schaal); c.height = Math.round(h * schaal);
  const x = c.getContext('2d');
  x.filter = 'grayscale(1) contrast(1.4)';
  x.drawImage(beeld, 0, 0, c.width, c.height);
  if (bron instanceof Blob) beeld.close?.();
  return c;
}

async function leesBeeld(bron) {
  const w = await tesseract();
  let data;
  try {
    ({ data } = await bewaakt(w.recognize(await voorbereid(bron), {}, { text: true, blocks: true }), 150, 'Het lezen van deze foto duurt te lang. Probeer een kleinere of scherpere foto.'));
  } catch (e) { await stop(); throw e; } // volgende keer met een verse herkenner
  const lijnen = (data.blocks || []).flatMap((b) => (b.paragraphs || []).flatMap((p) => p.lines || []));
  if (lijnen.length) return lijnen.map((l) => ({ tekst: l.text.replace(/\s+$/, ''), zeker: l.confidence }));
  return String(data.text || '').split('\n').map((t) => ({ tekst: t, zeker: data.confidence }));
}

// Pdf: de tekst zit er meestal al in. Zo niet (gescand), dan de pagina als beeld lezen.
async function leesPdf(bestand) {
  const pdfjs = await import(BASIS + 'pdfjs/pdf.min.mjs');
  pdfjs.GlobalWorkerOptions.workerSrc = BASIS + 'pdfjs/pdf.worker.min.mjs';
  const doc = await pdfjs.getDocument({ data: await bestand.arrayBuffer() }).promise;
  const uit = [];
  for (let n = 1; n <= Math.min(doc.numPages, 4); n++) {
    const pagina = await doc.getPage(n);
    const { items } = await pagina.getTextContent();
    const stukken = items.filter((i) => i.str && i.str.trim()).map((i) => ({ x: i.transform[4], y: i.transform[5], s: i.str, b: i.width || 0 }));
    if (stukken.length < 5) {
      // Gescande pdf: tekenen en herkennen.
      const vp = pagina.getViewport({ scale: 2.5 });
      const c = document.createElement('canvas'); c.width = vp.width; c.height = vp.height;
      await pagina.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
      uit.push(...await leesBeeld(await createImageBitmap(c)));
      continue;
    }
    // Stukjes tekst met (bijna) dezelfde hoogte vormen één regel.
    stukken.sort((a, b) => b.y - a.y || a.x - b.x);
    const regels = [];
    for (const s of stukken) {
      const r = regels.find((r) => Math.abs(r.y - s.y) < 3);
      if (r) r.delen.push(s); else regels.push({ y: s.y, delen: [s] });
    }
    for (const r of regels.sort((a, b) => b.y - a.y)) {
      r.delen.sort((a, b) => a.x - b.x);
      let tekst = '', eind = null;
      for (const d of r.delen) { tekst += (eind !== null && d.x - eind > 6 ? '   ' : eind !== null ? ' ' : '') + d.s.trim(); eind = d.x + d.b; }
      uit.push({ tekst, zeker: 100 });
    }
  }
  return uit;
}

/* ---------- Delen van één bon aan elkaar plakken ---------- */
const plat = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
function lijkt(a, b) {
  a = plat(a); b = plat(b);
  if (!a || !b) return a === b;
  if (a === b) return true;
  const paren = (s) => { const m = new Map(); for (let i = 0; i < s.length - 1; i++) { const p = s.slice(i, i + 2); m.set(p, (m.get(p) || 0) + 1); } return m; };
  const pa = paren(a), pb = paren(b);
  let samen = 0;
  for (const [p, n] of pa) samen += Math.min(n, pb.get(p) || 0);
  return (2 * samen) / (Math.max(1, a.length - 1) + Math.max(1, b.length - 1)) > 0.75;
}
function plak(delen) {
  const uit = [...(delen[0] || [])];
  for (const deel of delen.slice(1)) {
    const nieuw = deel.filter((l) => l.tekst.trim());
    let overlap = 0;
    for (let n = Math.min(15, nieuw.length, uit.length); n > 0; n--) {
      if (nieuw.slice(0, n).every((l, i) => lijkt(l.tekst, uit[uit.length - n + i].tekst))) { overlap = n; break; }
    }
    uit.push(...nieuw.slice(overlap));
  }
  return uit;
}

/* ---------- Tekst → bon ---------- */
const WINKELS = [
  ['albert_heijn', 'Albert Heijn', /albert\s*heijn|\bah\.nl\b|bonuskaart|\bah to go\b/i],
  ['jumbo', 'Jumbo', /jumbo/i], ['dirk', 'Dirk', /dirk van den broek|\bdirk\b/i], ['aldi', 'Aldi', /\baldi\b/i],
  ['lidl', 'Lidl', /\blidl\b/i], ['plus', 'Plus', /\bplus (supermarkt|retail)|\bplus\.nl\b/i], ['coop', 'Coop', /\bcoop\b/i],
  ['hoogvliet', 'Hoogvliet', /hoogvliet/i], ['spar', 'Spar', /\bspar\b/i], ['vomar', 'Vomar', /vomar/i], ['ekoplaza', 'Ekoplaza', /ekoplaza/i],
  ['kruidvat', 'Kruidvat', /kruidvat/i], ['etos', 'Etos', /\betos\b/i], ['action', 'Action', /\baction\b/i], ['hema', 'HEMA', /\bhema\b/i],
  ['coolblue', 'Coolblue', /coolblue/i], ['bol', 'bol', /\bbol\.com\b|\bbol\b/i], ['mediamarkt', 'MediaMarkt', /media\s*markt/i],
  ['ikea', 'IKEA', /\bikea\b/i], ['gamma', 'GAMMA', /\bgamma\b/i], ['praxis', 'Praxis', /\bpraxis\b/i], ['karwei', 'Karwei', /karwei/i],
  ['blokker', 'Blokker', /blokker/i],
];
export const winkelNaam = (code) => (WINKELS.find(([c]) => c === code) || [null, 'Overige winkel'])[1];
const AANKOOP_WINKELS = ['coolblue', 'bol', 'mediamarkt', 'ikea', 'gamma', 'praxis', 'karwei', 'blokker'];

// Bedragen: 1,39  -1,25  1,25-  € 4,98. Niet: 0,842 (gewicht), 23.12.26 (datum).
const GELD = /(-\s?)?€?\s?(\d{1,4})\s?[,.](\d{2})(?![\d,.])(\s?-)?/g;
const DATUM = /\b(\d{1,2})[-./](\d{1,2})[-./](20\d{2}|\d{2})\b/;
const TIJD = /\b([01]?\d|2[0-3]):([0-5]\d)\b/;
const TOTAAL = /^\W*(totaal|te betalen|total|totaalbedrag|totaal bedrag|te voldoen)\b/i;
const BETALING = /\b(pin|pinnen|betaald|bankpas|betaling|contant|wisselgeld|maestro|v ?pay|mastercard|visa|creditcard|cadeaukaart)\b/i;
const NIET = /sub\s?totaal|aantal artikelen|\bartikelen\b|\bbtw\b|\bbtw%|\bover\b|spaarpunten|gespaard|air ?miles|\bpunten\b|\bkassa\b|\bbon ?nr|kassier|medewerker|filiaal|\bkvk\b|\btel\b|tel\.|www\.|bedankt|tot ziens|uw voordeel|totaal voordeel|bonus ?box|u heeft|bespaard/i;
const VOORDEEL = /uw voordeel|totaal voordeel|bespaard|u heeft .* bespaard/i;
const KORTING = /bonus|korting|actie|voordeel|gratis|2e halve|halve prijs|prijsvoordeel|aanbieding|zegel ?korting/i;
const STATIEGELD = /statieg|statgeld|emballage|leeggoed|retour|inlever/i;
const RETOUR = /retour|inlever|leeggoed|ingeleverd/i;
// Betaal- en klantgegevens: deze regels nooit bewaren.
const GEVOELIG = /\b[A-Z]{2}\d{2}\s?[A-Z]{4}(\s?\d){10}\b|(\*{3,}|x{4,})\s?\d{2,4}|\d{8,}|\b\d{4}[\s-]\d{4}[\s-]\d{4}\b|\b(terminal|autorisatie|transactie|merchant|klantnr|klantnummer|kaartnr|kaartnummer|poi|token)\b|\b(bonuskaart|extra'?s|air ?miles)\b.*\d{4,}/i;

const r2 = (n) => Math.round(n * 100) / 100;
const getal = (s) => Number(String(s).replace(/\s/g, '').replace(',', '.'));

// Veelgemaakte herkenningsfouten in bedragen: O→0, l/I→1, S→5, B→8.
function herstelBedragen(t) {
  let hersteld = false;
  const uit = t.replace(/([0-9OoIlSB|]{1,4})\s?[,.]\s?([0-9OoIlSB|]{2})(\s?-)?\s*[A-Z]?$/, (m) => {
    const n = m.replace(/[Oo]/g, '0').replace(/[Il|]/g, '1').replace(/S/g, '5').replace(/B(?=.*[,.])/g, '8');
    if (n !== m) hersteld = true;
    return n;
  });
  return { tekst: uit, hersteld };
}

function bedragen(t) {
  const uit = [];
  for (const m of t.matchAll(GELD)) uit.push({ waarde: (m[1] || m[4] ? -1 : 1) * getal(m[2] + '.' + m[3]), index: m.index, lengte: m[0].length });
  return uit;
}

function netjes(s) {
  s = s.replace(/\s{2,}/g, ' ').replace(/^[\s\W]+|[\s*:=\-_.|]+$/g, '').trim();
  if (s === s.toUpperCase() && /[A-Z]/.test(s)) s = s.charAt(0) + s.slice(1).toLowerCase();
  return s.replace(/\bAh\b/g, 'AH').replace(/\bah\b/g, 'AH').slice(0, 120);
}

function ontleedRegel(lijn) {
  const { tekst: t0, hersteld } = herstelBedragen(lijn.tekst.replace(/\s+/g, ' ').trim());
  const t = t0.replace(/\s[A-D]$/, ''); // btw-letter achteraan (Aldi, Lidl)
  // Een prijs na "x" of "@" is een stuk- of kiloprijs, geen bedrag van de regel.
  const bs = bedragen(t.replace(/[xX×*@]\s?€?\s?\d{1,4}[,.]\d{2}(\s?(eur)?\s?\/?\s?(kg|st|stuk))?/gi, (m) => ' '.repeat(m.length)));
  const kg = t.match(/(\d+[,.]\d{3})\s?kg/i);
  const maal = t.match(/(?:^|\s)(\d{1,3})\s?[xX×*]\s?€?\s?(\d{1,4}[,.]\d{2})/);
  const per = t.match(/[xX×*@]\s?€?\s?(\d{1,4}[,.]\d{2})\s?(?:eur)?\s?\/?\s?kg/i) || t.match(/[xX×*@]\s?€?\s?(\d{1,4}[,.]\d{2})/);
  let omschrijving = (bs.length ? t.slice(0, bs[0].index) : t);
  // Getallen die bij aantal of gewicht horen, horen niet in de omschrijving.
  omschrijving = omschrijving.replace(/(\d+[,.]\d{3})\s?kg.*$/i, '').replace(/(?:^|\s)\d{1,3}\s?[xX×*]\s?€?\s?(\d{1,4}[,.]\d{2}(\s?(eur)?\s?\/?\s?(kg|st|stuk))?)?\s*$/i, '');
  let aantal = 1, eenheid = 'st', eenheidsprijs = null;
  const vooraan = omschrijving.match(/^(\d{1,3})\s?[xX×]?\s+(?=\D{2})/); // AH: "2 COCA COLA", webshop: "1x Airfryer"
  if (vooraan) { aantal = Number(vooraan[1]) || 1; omschrijving = omschrijving.slice(vooraan[0].length); }
  if (kg) { aantal = getal(kg[1]); eenheid = 'kg'; eenheidsprijs = per ? getal(per[1]) : null; }
  else if (maal) { aantal = Number(maal[1]); eenheidsprijs = getal(maal[2]); }
  else if (bs.length >= 2 && aantal > 1) eenheidsprijs = Math.abs(bs[bs.length - 2].waarde);
  const bedrag = bs.length ? bs[bs.length - 1].waarde : null;
  return { tekst: t, omschrijving: omschrijving.trim(), bedrag, aantal, eenheid, eenheidsprijs, info: !!(kg || maal), twijfel: hersteld || (lijn.zeker ?? 100) < 70 };
}

function zoekDatum(teksten) {
  const nu = Date.now();
  for (const t of teksten) {
    const m = t.match(DATUM);
    if (!m) continue;
    const [d, mnd] = [Number(m[1]), Number(m[2])];
    let j = Number(m[3]); if (j < 100) j += 2000;
    if (d < 1 || d > 31 || mnd < 1 || mnd > 12) continue;
    const datum = `${j}-${String(mnd).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    const ms = Date.parse(datum + 'T12:00');
    if (!(ms < nu + 2 * 864e5 && ms > nu - 3 * 365 * 864e5)) continue;
    const tijd = t.match(TIJD);
    return { datum, tijd: tijd ? `${tijd[1].padStart(2, '0')}:${tijd[2]}` : null };
  }
  return { datum: null, tijd: null };
}

/* ---------- Factuur van een online bestelling (AH bezorgen) ----------
   Kolommen: Omschrijving | Aantal | Btw | Exclusief btw | Btw-bedrag | Inclusief btw.
   De prijzen zijn al na korting; alleen de specificatie telt, adres en betaling niet. */
const MAANDEN = ['januari', 'februari', 'maart', 'april', 'mei', 'juni', 'juli', 'augustus', 'september', 'oktober', 'november', 'december'];
const DATUM_WOORD = new RegExp(`\\b(\\d{1,2})\\s+(${MAANDEN.join('|')})\\s+(20\\d{2})\\b`, 'i');
const FACTUURREGEL = /^(.+?)\s+(?:(\d{1,4})\s+)?(\d{1,2}\s?%|geen)\s+(-?\d{1,5},\d{2})\s+(-?\d{1,5},\d{2})\s+(-?\d{1,5},\d{2})$/i;
const KOPJES = /^(overig|statiegeld|statiegeld retour|verpakkingsmateriaal|verpakkingsmateriaal retour|verrekeningen|bezorging|kosten)$/i;
const isFactuur = (alles) => /\bfactuur\b/i.test(alles) && /^\s*specificatie\b/im.test(alles) && /inclusief btw/i.test(alles);

function factuurDatum(teksten) {
  const kies = teksten.find((t) => /^\s*afleverdatum/i.test(t) && DATUM_WOORD.test(t)) || teksten.find((t) => DATUM_WOORD.test(t));
  if (!kies) return null;
  const m = kies.match(DATUM_WOORD);
  return `${m[3]}-${String(MAANDEN.indexOf(m[2].toLowerCase()) + 1).padStart(2, '0')}-${String(Number(m[1])).padStart(2, '0')}`;
}

function ontleedFactuur(lijnen, w) {
  const teksten = lijnen.map((l) => l.tekst.replace(/\s+/g, ' ').trim());
  const datum = factuurDatum(teksten);
  let totaal = null, voordeel = null;
  for (const t of teksten) {
    if (totaal === null && /^totaal inclusief btw/i.test(t)) { const bs = bedragen(t); if (bs.length) totaal = Math.abs(bs[bs.length - 1].waarde); }
    if (voordeel === null && /uw voordeel/i.test(t)) { const bs = bedragen(t); if (bs.length) voordeel = Math.abs(bs[0].waarde); }
  }
  const regels = [];
  let binnen = false, kopje = '';
  for (const t of teksten) {
    if (/^specificatie\b/i.test(t)) { binnen = true; continue; }
    if (!binnen) continue;
    if (/^betaald$/i.test(t)) break;
    if (/^totaal\b/i.test(t)) { const bs = bedragen(t); if (bs.length && totaal === null) totaal = Math.abs(bs[bs.length - 1].waarde); break; }
    if (KOPJES.test(t)) { kopje = t.toLowerCase(); continue; }
    if (GEVOELIG.test(t)) continue;
    const m = t.match(FACTUURREGEL);
    if (!m) continue; // kopregel, paginanummer, adres, groepsnaam zonder bedrag
    const bedrag = r2(getal(m[6]));
    if (!bedrag) continue; // bezorgkosten 0,00
    const naam = m[1].replace(/\s+BONUS$/i, '').trim();
    const aantal = Number(m[2]) || 1;
    let soort = 'artikel';
    if (/statiegeld retour/.test(kopje)) soort = 'retour';
    else if (/statiegeld/.test(kopje)) soort = 'statiegeld';
    else if (/verpakking|verrekening|kosten|bezorging/.test(kopje) || /koopzegel|bezorgkosten|servicekosten|tasje/i.test(naam)) soort = 'overig';
    regels.push({
      soort, bontekst: naam.slice(0, 120), omschrijving: netjes(naam),
      aantal: aantal < 10000 ? aantal : 1, eenheid: 'st', eenheidsprijs: aantal > 1 ? r2(Math.abs(bedrag) / aantal) : null,
      bedrag: soort === 'retour' ? -Math.abs(bedrag) : bedrag, hoort_bij: null, twijfel: false,
    });
  }
  const som = r2(regels.reduce((s, r) => s + r.bedrag, 0));
  const klopt = totaal !== null && Math.abs(som - totaal) < 0.005;
  const opmerking = !regels.length ? 'Geen artikelen gevonden in de specificatie van de factuur.'
    : totaal === null ? 'Het totaal is niet gevonden. Vul het in bij Gegevens.'
    : !klopt ? 'De regels en het totaal van de factuur verschillen. Kijk de regels na.'
    : voordeel ? `Factuur van een bestelling. Je voordeel van ${voordeel.toFixed(2).replace('.', ',')} euro zit al in de prijzen.` : null;
  return { soort: AANKOOP_WINKELS.includes(w[0]) ? 'aankoop' : 'boodschappen', winkel: w[1], winkel_code: w[0], datum, tijd: null, totaal, regels, opmerking, klopt, som };
}

export function ontleed(lijnen) {
  lijnen = lijnen.filter((l) => l.tekst && l.tekst.trim());
  const teksten = lijnen.map((l) => l.tekst);
  const alles = teksten.join('\n');
  const w = WINKELS.find(([, , re]) => re.test(alles)) || ['overig', '', null];
  if (isFactuur(alles)) { const f = ontleedFactuur(lijnen, w); if (f.regels.length) return f; }
  const { datum, tijd } = zoekDatum(teksten);

  // Het totaal: de eerste "TOTAAL"-regel met een bedrag; alles daarna (betaling, btw) telt niet mee.
  let totaal = null, eind = lijnen.length;
  for (let i = 0; i < lijnen.length; i++) {
    if (TOTAAL.test(teksten[i]) && !/sub/i.test(teksten[i])) {
      const bs = bedragen(herstelBedragen(teksten[i]).tekst);
      if (bs.length) { totaal = Math.abs(bs[bs.length - 1].waarde); eind = i; break; }
    }
  }
  if (totaal === null) {
    const i = teksten.findIndex((t) => BETALING.test(t) && bedragen(t).length);
    if (i >= 0) { const bs = bedragen(teksten[i]); totaal = Math.abs(bs[bs.length - 1].waarde); eind = i; }
  }

  const regels = [];
  const voordeel = [];
  let wacht = null; // omschrijving zonder bedrag (bedrag staat op de volgende regel)
  for (const lijn of lijnen.slice(0, eind)) {
    if (GEVOELIG.test(lijn.tekst) || DATUM.test(lijn.tekst) || BETALING.test(lijn.tekst)) { wacht = null; continue; }
    const r = ontleedRegel(lijn);
    if (VOORDEEL.test(r.tekst) && r.bedrag !== null) { voordeel.push(r); continue; }
    if (NIET.test(r.tekst)) { wacht = null; continue; }
    const vorige = [...regels].reverse().find((x) => x.soort === 'artikel');
    if (r.bedrag === null) {
      // "0,842 kg x 1,99" of "2 x 2,49" onder een artikel: aantal en prijs bij dat artikel.
      if (r.info && vorige && vorige.aantal === 1) { vorige.aantal = r.aantal; vorige.eenheid = r.eenheid; vorige.eenheidsprijs = r.eenheidsprijs; continue; }
      if (r.omschrijving.replace(/[^a-z]/gi, '').length >= 3) wacht = r.omschrijving; else wacht = null;
      continue;
    }
    let omschrijving = r.omschrijving;
    if (!omschrijving.replace(/[^a-z]/gi, '') && wacht) { omschrijving = wacht; }
    else if (!omschrijving.replace(/[^a-z]/gi, '') && r.info && vorige && Math.abs(vorige.bedrag - (r.eenheidsprijs ?? -1)) < 0.005) {
      // "2 x 2,49  4,98" onder "COLA ZERO 2,49": het artikel is twee keer gekocht.
      vorige.aantal = r.aantal; vorige.eenheid = r.eenheid; vorige.eenheidsprijs = r.eenheidsprijs; vorige.bedrag = r2(r.bedrag);
      wacht = null; continue;
    }
    wacht = null;
    let soort = 'artikel', bedrag = r2(r.bedrag);
    if (STATIEGELD.test(r.tekst)) { soort = RETOUR.test(r.tekst) || bedrag < 0 ? 'retour' : 'statiegeld'; bedrag = soort === 'retour' ? -Math.abs(bedrag) : Math.abs(bedrag); }
    else if (bedrag < 0 || KORTING.test(r.tekst)) { soort = 'korting'; bedrag = -Math.abs(bedrag); }
    const kaal = omschrijving.replace(/[^a-z]/gi, '');
    regels.push({
      soort, bontekst: (omschrijving || r.tekst).slice(0, 120), omschrijving: netjes(omschrijving || r.tekst),
      aantal: r.aantal > 0 && r.aantal < 10000 ? r.aantal : 1, eenheid: r.eenheid, eenheidsprijs: r.eenheidsprijs, bedrag,
      hoort_bij: soort === 'korting' && vorige ? regels.indexOf(vorige) : null,
      twijfel: r.twijfel || kaal.length < 3,
    });
  }
  // Alleen een totaalregel "UW VOORDEEL" en geen losse kortingen: die dan als korting meetellen.
  if (!regels.some((r) => r.soort === 'korting') && voordeel.length) {
    const v = voordeel[0];
    regels.push({ soort: 'korting', bontekst: v.tekst.slice(0, 120), omschrijving: 'Korting', aantal: 1, eenheid: 'st', eenheidsprijs: null, bedrag: -Math.abs(r2(v.bedrag)), hoort_bij: null, twijfel: true });
  }

  const som = r2(regels.reduce((s, r) => s + r.bedrag, 0));
  const klopt = totaal !== null && Math.abs(som - totaal) < 0.005;
  const soort = AANKOOP_WINKELS.includes(w[0]) ? 'aankoop' : 'boodschappen';
  const opmerking = !regels.length ? 'Geen regels met een bedrag gevonden. Probeer een scherpere, rechte foto met goed licht.'
    : totaal === null ? 'Het totaal is niet gevonden. Vul het in bij Gegevens.'
    : !klopt ? 'De regels en het totaal verschillen. Kijk vooral de oranje regels na.' : null;
  return { soort, winkel: w[1], winkel_code: w[0], datum, tijd, totaal, regels, opmerking, klopt, som };
}

// Bestanden lezen. voortgang(tekst, deel) houdt het scherm bij.
export async function lees(bestanden, voortgang) {
  const delen = [];
  for (const [i, f] of bestanden.entries()) {
    const wie = bestanden.length > 1 ? ` (deel ${i + 1} van ${bestanden.length})` : '';
    melder = (tekst, deel) => voortgang(tekst || `Tekst lezen${wie}…`, deel);
    melder(null, 0);
    delen.push(f.type === 'application/pdf' ? await leesPdf(f) : await leesBeeld(f));
  }
  melder = null;
  return ontleed(plak(delen));
}

// Na een tijdje niet gebruiken: geheugen vrijgeven.
export async function stop() { if (werker) { const w = werker; werker = null; try { await w.terminate(); } catch (e) { /* al weg */ } } }
