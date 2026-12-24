// Inloggen en gegevens ophalen of opslaan.
import { lees, bewaar } from './hulp.js';

const { url, key } = window.KP_CONFIG;
let sessie = lees('sessie');

export const ingelogd = () => !!(sessie && sessie.refresh);
export const mijnId = () => sessie && sessie.id;
export const mijnMail = () => (sessie && sessie.mail) || '';

function zetSessie(j) {
  sessie = j && {
    token: j.access_token,
    refresh: j.refresh_token,
    tot: Date.now() + (Number(j.expires_in) || 3600) * 1000,
    id: j.user.id,
    mail: j.user.email
  };
  bewaar('sessie', sessie);
}

async function vraag(pad, { method = 'GET', body, bestand, headers = {}, token } = {}) {
  const h = { apikey: key, ...headers };
  if (body !== undefined) h['Content-Type'] = 'application/json';
  if (token) h.Authorization = 'Bearer ' + token;
  let res;
  try {
    res = await fetch(url + pad, { method, headers: h, body: bestand || (body === undefined ? undefined : JSON.stringify(body)) });
  } catch (e) {
    throw Object.assign(new Error('Geen internetverbinding.'), { offline: true });
  }
  const tekst = await res.text();
  let data = null;
  try { data = tekst ? JSON.parse(tekst) : null; } catch (e) { data = null; }
  if (!res.ok) {
    throw Object.assign(new Error((data && (data.fout || data.msg || data.message || data.error_description)) || 'Er ging iets mis (' + res.status + ').'),
      { status: res.status, code: data && (data.error_code || data.code) });
  }
  return data;
}

let vernieuwen = null;
export const adres = () => ({ url, key });
export async function geldigToken() {
  if (!sessie) throw Object.assign(new Error('Log opnieuw in.'), { uitgelogd: true });
  if (sessie.tot - Date.now() > 60000) return sessie.token;
  vernieuwen ??= (async () => {
    try {
      zetSessie(await vraag('/auth/v1/token?grant_type=refresh_token', { method: 'POST', body: { refresh_token: sessie.refresh } }));
    } catch (e) {
      if (e.status >= 400 && e.status < 500 && e.status !== 429) { zetSessie(null); e.uitgelogd = true; }
      throw e;
    } finally { vernieuwen = null; }
  })();
  await vernieuwen;
  return sessie.token;
}

export async function inloggen(mail, wachtwoord) {
  try {
    zetSessie(await vraag('/auth/v1/token?grant_type=password', { method: 'POST', body: { email: mail, password: wachtwoord } }));
  } catch (e) {
    if (e.code === 'invalid_credentials') e.message = 'E-mailadres of wachtwoord klopt niet.';
    else if (e.status === 429) e.message = 'Te vaak geprobeerd. Wacht een paar minuten.';
    throw e;
  }
}

export async function uitloggen() {
  try { await vraag('/auth/v1/logout?scope=local', { method: 'POST', token: await geldigToken() }); } catch (e) { /* lokaal uitloggen is genoeg */ }
  zetSessie(null);
}

// Tabellen, bijvoorbeeld: haal('kp_producten', 'select=*')
export async function haal(tabel, filter = 'select=*') {
  return vraag(`/rest/v1/${tabel}?${filter}`, { token: await geldigToken() });
}
// Bij een rij die al bestaat: 'merge-duplicates' werkt hem bij, 'ignore-duplicates' laat hem staan (en geeft niets terug).
export async function voegToe(tabel, rij, dubbel = '') {
  const Prefer = 'return=representation' + (dubbel ? ',resolution=' + dubbel : '');
  return (await vraag('/rest/v1/' + tabel, { method: 'POST', body: rij, headers: { Prefer }, token: await geldigToken() }))[0];
}
export async function verwijder(tabel, filter) {
  const r = await vraag(`/rest/v1/${tabel}?${filter}`, { method: 'DELETE', headers: { Prefer: 'return=representation' }, token: await geldigToken() });
  if (!r.length) throw new Error('Verwijderen is niet gelukt.');
}
export async function wijzig(tabel, filter, velden) {
  const r = await vraag(`/rest/v1/${tabel}?${filter}`, { method: 'PATCH', body: velden, headers: { Prefer: 'return=representation' }, token: await geldigToken() });
  if (!r.length) throw new Error('Opslaan is niet gelukt.');
  return r[0];
}
// Zonder fout als er niets te wijzigen of te verwijderen viel.
export async function verwijderStil(tabel, filter) {
  await vraag(`/rest/v1/${tabel}?${filter}`, { method: 'DELETE', token: await geldigToken() });
}
// Bijwerken als de rij al bestaat, volgens de kolommen in 'sleutel'.
export async function bewaarRij(tabel, rij, sleutel) {
  const Prefer = 'return=representation,resolution=merge-duplicates';
  return (await vraag(`/rest/v1/${tabel}?on_conflict=${sleutel}`, { method: 'POST', body: rij, headers: { Prefer }, token: await geldigToken() }))[0];
}
// Veel rijen tegelijk toevoegen (één verzoek).
export async function voegToeAlle(tabel, rijen) {
  await vraag('/rest/v1/' + tabel, { method: 'POST', body: rijen, headers: { Prefer: 'return=minimal' }, token: await geldigToken() });
}
// Afgeschermde bestanden: opslaan, een tijdelijke link om te bekijken, en weggooien.
export async function zetBestand(bak, pad, blob) {
  await vraag(`/storage/v1/object/${bak}/${pad.split('/').map(encodeURIComponent).join('/')}`, { method: 'POST', bestand: blob, headers: { 'Content-Type': blob.type || 'application/octet-stream' }, token: await geldigToken() });
}
export async function tekenBestand(bak, pad, seconden = 600) {
  const r = await vraag(`/storage/v1/object/sign/${bak}/${pad.split('/').map(encodeURIComponent).join('/')}`, { method: 'POST', body: { expiresIn: seconden }, token: await geldigToken() });
  return url + '/storage/v1' + r.signedURL;
}
export async function wisBestanden(bak, paden) {
  await vraag('/storage/v1/object/' + bak, { method: 'DELETE', body: { prefixes: paden }, token: await geldigToken() });
}
// Databasefuncties, bijvoorbeeld: rpc('kp_week', {})
export async function rpc(naam, args) {
  return vraag('/rest/v1/rpc/' + naam, { method: 'POST', body: args, token: await geldigToken() });
}
