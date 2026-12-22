// Pushmeldingen op deze telefoon: aan/uit en een testmelding.
// De meldingen zelf stuurt de server (functie koopje-melden), ook als de app dicht is.
import * as api from './api.js';

export const kan = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
export const geweigerd = () => kan() && Notification.permission === 'denied';

function sleutelBytes(b64) {
  const s = atob((b64 + '='.repeat((4 - (b64.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(s, (c) => c.charCodeAt(0));
}
const tekst64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

async function registratie() {
  return navigator.serviceWorker.ready;
}

export async function huidig() {
  if (!kan()) return null;
  const reg = await registratie();
  const sub = await reg.pushManager.getSubscription();
  return sub && Notification.permission === 'granted' ? sub : null;
}

async function bewaar(sub) {
  const merk = /Android/i.test(navigator.userAgent) ? 'Android' : /iPhone|iPad/i.test(navigator.userAgent) ? 'iPhone' : 'Computer';
  await api.bewaarRij('kp_push', {
    endpoint: sub.endpoint,
    gebruiker: api.mijnId(),
    p256dh: tekst64(sub.getKey('p256dh')),
    auth: tekst64(sub.getKey('auth')),
    apparaat: merk,
    fouten: 0
  }, 'endpoint');
}

export async function aanzetten() {
  if (!kan()) throw new Error('Deze browser kan geen meldingen ontvangen. Open Koopje in Chrome en zet hem op je telefoon.');
  const toestemming = await Notification.requestPermission();
  if (toestemming !== 'granted') throw new Error('Meldingen zijn niet toegestaan. Zet ze aan bij de instellingen van je telefoon (Apps › Koopje of Chrome › Meldingen).');
  const reg = await registratie();
  const sub = (await reg.pushManager.getSubscription()) ||
    (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: sleutelBytes(window.KP_CONFIG.vapid) }));
  await bewaar(sub);
}

export async function uitzetten() {
  const sub = await huidig();
  if (!sub) return;
  await api.verwijderStil('kp_push', 'endpoint=eq.' + encodeURIComponent(sub.endpoint));
  await sub.unsubscribe();
}

// Bij het openen: abonnement opnieuw doorgeven (bijvoorbeeld na opnieuw inloggen). Stil bij fouten.
export async function herstel() {
  try { const sub = await huidig(); if (sub) await bewaar(sub); } catch (e) { /* later opnieuw */ }
}

export async function test() {
  const { url, key } = api.adres();
  const token = await api.geldigToken();
  const r = await fetch(url + '/functions/v1/koopje-melden', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + token, apikey: key, 'Content-Type': 'application/json' },
    body: '{"test":true}'
  });
  if (!r.ok) throw new Error('De testmelding is niet verstuurd.');
  const { verstuurd } = await r.json();
  if (!verstuurd) throw new Error('Geen telefoon gevonden om naar te sturen. Zet meldingen eerst aan.');
  return verstuurd;
}
