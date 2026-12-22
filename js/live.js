// Live meekijken met de boodschappenlijst via Supabase Realtime (websocket).
// Bij elke wijziging door de ander roepen we 'bijWijziging' aan; die haalt de lijst opnieuw op.
import * as api from './api.js';

let ws = null;
let hartslag = null;
let opnieuw = null;
let ref = 0;
let actief = false;
let bijWijziging = () => {};
const ONDERWERP = 'realtime:koopje-lijst';

function stuur(event, payload, topic = ONDERWERP) {
  if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ topic, event, payload, ref: String(++ref), join_ref: '1' }));
}

async function verbind() {
  if (!actief || (ws && ws.readyState <= WebSocket.OPEN)) return;
  let token;
  try { token = await api.geldigToken(); } catch (e) { return plan(); }
  const { url, key } = api.adres();
  ws = new WebSocket(url.replace(/^http/, 'ws') + '/realtime/v1/websocket?apikey=' + encodeURIComponent(key) + '&vsn=1.0.0');
  ws.onopen = () => {
    stuur('phx_join', {
      config: { broadcast: { self: false }, presence: { key: '' }, postgres_changes: [{ event: '*', schema: 'public', table: 'kp_lijst' }], private: false },
      access_token: token
    });
    clearInterval(hartslag);
    hartslag = setInterval(async () => {
      stuur('heartbeat', {}, 'phoenix');
      // Het inlogbewijs verloopt na een uur: tijdig een nieuw doorgeven.
      try { stuur('access_token', { access_token: await api.geldigToken() }); } catch (e) { /* volgende keer */ }
    }, 25000);
  };
  ws.onmessage = (m) => {
    let d;
    try { d = JSON.parse(m.data); } catch (e) { return; }
    if (d.event === 'postgres_changes') bijWijziging(d.payload && d.payload.data);
    // Na (her)verbinden kunnen we iets gemist hebben: dan ook ophalen.
    if (d.event === 'phx_reply' && d.payload && d.payload.status === 'ok' && d.payload.response && d.payload.response.postgres_changes) bijWijziging(null);
  };
  ws.onclose = () => { clearInterval(hartslag); ws = null; plan(); };
  ws.onerror = () => { try { ws.close(); } catch (e) { /* al dicht */ } };
}

function plan() {
  clearTimeout(opnieuw);
  if (actief) opnieuw = setTimeout(verbind, document.visibilityState === 'visible' ? 5000 : 30000);
}

export function start(fn) {
  bijWijziging = fn;
  actief = true;
  verbind();
}

export function stop() {
  actief = false;
  clearTimeout(opnieuw);
  clearInterval(hartslag);
  if (ws) { ws.onclose = null; ws.close(); ws = null; }
}

export const verbonden = () => !!(ws && ws.readyState === WebSocket.OPEN);

window.addEventListener('online', () => { if (actief) verbind(); });
document.addEventListener('visibilitychange', () => { if (actief && document.visibilityState === 'visible') verbind(); });
