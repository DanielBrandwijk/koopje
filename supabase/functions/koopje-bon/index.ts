// Koopje: een kassabon uitlezen (foto's, schermafbeelding of pdf).
// Alleen voor leden. Bewaart de bon en de regels, nooit betaal- of klantgegevens.
// Foto's: aankopen altijd (garantiebewijs); boodschappen tot de bon is nagekeken (hooguit 2 dagen) of 7 dagen (instelling).
import { createClient, SupabaseClient } from "npm:@supabase/supabase-js@2";

const URL_ = Deno.env.get("SUPABASE_URL")!;
const MODEL = "claude-haiku-5-5";
const MODEL_ZWAAR = "claude-sonnet-5-6"; // tweede poging als de som niet klopt
const MAX_BESTANDEN = 10;
const MAX_BYTES = 14 * 1024 * 1024;

const WINKELS = ["albert_heijn", "jumbo", "dirk", "aldi", "lidl", "plus", "coop", "hoogvliet", "spar", "vomar", "ekoplaza",
  "kruidvat", "etos", "action", "hema", "coolblue", "bol", "mediamarkt", "ikea", "gamma", "praxis", "karwei", "blokker", "overig"];

const SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["soort", "winkel", "winkel_code", "datum", "tijd", "totaal", "regels", "opmerking"],
  properties: {
    soort: { type: "string", enum: ["boodschappen", "aankoop"] },
    winkel: { type: "string", description: "Naam van de winkel, met plaats als die op de bon staat" },
    winkel_code: { type: "string", enum: WINKELS },
    datum: { type: ["string", "null"], format: "date" },
    tijd: { type: ["string", "null"], description: "HH:MM" },
    totaal: { type: ["number", "null"], description: "Het te betalen totaal van de bon" },
    opmerking: { type: ["string", "null"], description: "Kort, alleen als iets niet leesbaar was of ontbreekt" },
    regels: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["soort", "bontekst", "omschrijving", "aantal", "eenheid", "eenheidsprijs", "bedrag", "hoort_bij", "twijfel"],
        properties: {
          soort: { type: "string", enum: ["artikel", "korting", "statiegeld", "retour", "overig"] },
          bontekst: { type: "string", description: "Precies zoals op de bon" },
          omschrijving: { type: "string", description: "Voluit en begrijpelijk, bijv. 'Halfvolle melk 1,5 liter'" },
          aantal: { type: "number" },
          eenheid: { type: "string", enum: ["st", "kg", "l"] },
          eenheidsprijs: { type: ["number", "null"] },
          bedrag: { type: "number", description: "Bedrag van de regel; negatief bij korting en ingeleverd statiegeld" },
          hoort_bij: { type: ["integer", "null"], description: "Bij korting/statiegeld: index (vanaf 0) van het artikel in deze lijst" },
          twijfel: { type: "boolean", description: "true als je deze regel niet zeker kon lezen" },
        },
      },
    },
  },
};

const OPDRACHT = `Je leest een Nederlandse kassabon uit. De afbeeldingen zijn delen van één bon, van boven naar beneden (of één pdf/schermafbeelding).
Regels:
- Neem ALLE regels op die het totaal vormen: artikelen, kortingen (Bonus, actie, 2e halve prijs, zegels-korting, "uw voordeel" per artikel), statiegeld en ingeleverd statiegeld (retour, negatief), tasjes, koopzegels.
- Neem NIET op: subtotalen, totaalregels, btw-overzichten, betaalwijze, pinbon, wisselgeld, spaarpunten, het aantal artikelen.
- Een samenvattende regel als "UW VOORDEEL" of "BONUS TOTAAL" alleen opnemen als de losse kortingen er niet al per artikel staan. Tel nooit dubbel.
- Gewogen artikelen: aantal = gewicht in kg, eenheid "kg". Bij "2 x 1,29": aantal 2, eenheidsprijs 1.29.
- Korting en retour hebben een negatief bedrag. hoort_bij wijst naar het artikel waar de korting bij hoort (index), anders null.
- Schrijf GEEN betaal- of klantgegevens over: geen kaartnummers, IBAN, naam, klantnummer, Bonuskaart- of Extra's-nummer, transactie- of terminalnummers.
- soort "aankoop" voor apparatuur, gereedschap, meubels, elektronica en dergelijke (meestal 1-3 regels, vaak met garantie); anders "boodschappen".
- De som van alle bedragen hoort precies het totaal te zijn. Lukt dat niet, zet twijfel op de regels waar je niet zeker van bent en zeg kort in opmerking wat er mist.`;

type Bestand = { type: string; data: string };
type Uitslag = { soort: string; winkel: string; winkel_code: string; datum: string | null; tijd: string | null; totaal: number | null; opmerking: string | null;
  regels: { soort: string; bontekst: string; omschrijving: string; aantal: number; eenheid: string; eenheidsprijs: number | null; bedrag: number; hoort_bij: number | null; twijfel: boolean }[] };

async function leesUit(sleutel: string, bestanden: Bestand[], model: string): Promise<Uitslag> {
  const inhoud: unknown[] = bestanden.map((b) => b.type === "application/pdf"
    ? { type: "document", source: { type: "base64", media_type: "application/pdf", data: b.data } }
    : { type: "image", source: { type: "base64", media_type: b.type, data: b.data } });
  inhoud.push({ type: "text", text: "Lees deze bon uit." });
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: "Bearer " + sleutel, "anthropic-version": "2026-10-21" },
    body: JSON.stringify({
      model, max_tokens: 12000, system: OPDRACHT,
      messages: [{ role: "user", content: inhoud }],
      output_config: { format: { type: "json_schema", schema: SCHEMA } },
    }),
  });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error("uitlezen " + res.status + " " + JSON.stringify(j).slice(0, 300)), { status: res.status });
  if (j.stop_reason !== "end_turn") throw new Error("uitlezen gestopt: " + j.stop_reason);
  const tekst = (j.content ?? []).filter((c: { type: string }) => c.type === "text").map((c: { text: string }) => c.text).join("");
  return JSON.parse(tekst);
}

// Betaal- en klantgegevens eruit, ook als die toch in een regel terechtkwamen.
// (Woorden als "Bonuskaart" alleen met een nummer erbij: "BONUSKAART KORTING" is gewoon een kortingsregel.)
const GEVOELIG = /\b[A-Z]{2}\d{2}\s?[A-Z]{4}(\s?\d){10}\b|(\*{3,}|x{4,})\s?\d{2,4}|\d{8,}|\b\d{4}[\s-]\d{4}[\s-]\d{4}\b|\b(pin|pinnen|maestro|v ?pay|mastercard|visa|terminal|autorisatie|transactie|merchant|klantnr|klantnummer|kaartnr|kaartnummer)\b|\b(bonuskaart|extra'?s|air ?miles)\b.*\d{4,}/i;
const schoon = (s: unknown, max = 120) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const r2 = (n: unknown) => Math.round(Number(n) * 100) / 100;

function controleer(u: Uitslag) {
  const regels = (u.regels ?? []).filter((r) => Number.isFinite(Number(r.bedrag)) && !GEVOELIG.test(r.bontekst + " " + r.omschrijving));
  const som = r2(regels.reduce((s, r) => s + r2(r.bedrag), 0));
  const verschil = u.totaal === null ? null : r2(som - Number(u.totaal));
  return { regels, som, verschil, klopt: verschil === 0 };
}

async function sha(s: string) {
  const b = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)));
  return Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
}

const NL_DATUM = () => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Amsterdam" }).format(new Date());
const plusDagen = (d: string, n: number) => new Date(Date.parse(d) + n * 864e5).toISOString().slice(0, 10);
const bytes = (b64: string) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors() });
  const antwoord = (data: unknown, status = 200) => Response.json(data, { status, headers: cors() });
  try {
    // Wie vraagt het? Alleen leden.
    const jwt = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
    const db = createClient(URL_, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
    const { data: wie } = await db.auth.getUser(jwt);
    if (!wie?.user) return antwoord({ fout: "Log opnieuw in." }, 401);
    const alsLid = createClient(URL_, Deno.env.get("SUPABASE_ANON_KEY")!, { auth: { persistSession: false }, global: { headers: { Authorization: "Bearer " + jwt } } });
    const { data: lid } = await alsLid.rpc("kp_ik_lid");
    if (!lid) return antwoord({ fout: "Geen toegang." }, 403);

    const sleutel = Deno.env.get("KOOPJE_ANTHROPIC");
    if (!sleutel) return antwoord({ fout: "Bon uitlezen is nog niet ingesteld.", code: "niet_ingesteld" }, 503);

    const body = await req.json().catch(() => null);
    const bestanden: Bestand[] = Array.isArray(body?.bestanden) ? body.bestanden : [];
    const bron = ["foto", "schermafbeelding", "pdf"].includes(body?.bron) ? body.bron : "foto";
    if (!bestanden.length || bestanden.length > MAX_BESTANDEN) return antwoord({ fout: `Kies 1 tot ${MAX_BESTANDEN} foto's.` }, 400);
    let totaalBytes = 0;
    for (const b of bestanden) {
      if (!["image/jpeg", "image/png", "image/webp", "application/pdf"].includes(b?.type) || typeof b.data !== "string") return antwoord({ fout: "Alleen foto's of een pdf." }, 400);
      totaalBytes += b.data.length * 0.75;
    }
    if (totaalBytes > MAX_BYTES) return antwoord({ fout: "De bestanden zijn te groot." }, 413);

    // Uitlezen; klopt de som niet, dan één keer met het zwaardere model.
    let u = await leesUit(sleutel, bestanden, MODEL);
    let c = controleer(u);
    let tweede = false;
    if (!c.klopt) {
      try {
        const u2 = await leesUit(sleutel, bestanden, MODEL_ZWAAR);
        const c2 = controleer(u2);
        tweede = true;
        if (c2.klopt || (c2.verschil !== null && (c.verschil === null || Math.abs(c2.verschil) < Math.abs(c.verschil)))) { u = u2; c = c2; }
      } catch (e) { console.log("tweede poging mislukt", String(e).slice(0, 200)); }
    }

    const datum = /^\d{4}-\d{2}-\d{2}$/.test(u.datum ?? "") ? u.datum : null;
    const tijd = /^\d{1,2}:\d{2}/.test(u.tijd ?? "") ? u.tijd!.slice(0, 5) : null;
    const code = WINKELS.includes(u.winkel_code) ? u.winkel_code : "overig";
    const totaal = u.totaal === null || !Number.isFinite(Number(u.totaal)) ? null : r2(u.totaal);

    // Dubbele bon? Zelfde winkel, dag, tijd en totaal.
    const vingerafdruk = datum && totaal !== null ? await sha([code, datum, tijd ?? "", totaal.toFixed(2)].join("|")) : null;
    if (vingerafdruk && !body?.tochBewaren) {
      let q = db.from("kp_bonnen").select("id,winkel,datum,totaal").eq("winkel_code", code).eq("datum", datum!).eq("totaal", totaal!);
      if (tijd) q = q.or(`tijd.is.null,tijd.eq.${tijd}`);
      const { data: al } = await q.limit(1);
      if (al?.length) return antwoord({ dubbel: al[0] });
    }

    const { data: inst } = await db.from("kp_instellingen").select("waarde").eq("sleutel", "bonfoto").maybeSingle();
    const zevenDagen = inst?.waarde === "7";
    const vandaag = NL_DATUM();
    const soort = u.soort === "aankoop" ? "aankoop" : "boodschappen";
    const { data: bon, error } = await db.from("kp_bonnen").insert({
      soort, winkel: schoon(u.winkel, 60), winkel_code: code, datum, tijd, totaal, bron, status: "controle",
      vingerafdruk: body?.tochBewaren ? null : vingerafdruk, opmerking: u.opmerking ? schoon(u.opmerking, 300) : null,
      foto_tot: soort === "aankoop" ? null : plusDagen(vandaag, zevenDagen ? 7 : 2),
      gemaakt_door: wie.user.id, gewijzigd_door: wie.user.id,
    }).select("id").single();
    if (error) throw error;

    // Regels, met kortingen gekoppeld aan hun artikel.
    const ids = c.regels.map(() => crypto.randomUUID());
    const rijen = c.regels.slice(0, 400).map((r, i) => ({
      id: ids[i], bon_id: bon.id, volgorde: i,
      soort: ["artikel", "korting", "statiegeld", "retour", "overig"].includes(r.soort) ? r.soort : "artikel",
      bontekst: schoon(r.bontekst), omschrijving: schoon(r.omschrijving || r.bontekst),
      aantal: Number(r.aantal) > 0 && Number(r.aantal) < 10000 ? Number(r.aantal) : 1,
      eenheid: ["st", "kg", "l"].includes(r.eenheid) ? r.eenheid : "st",
      eenheidsprijs: Number.isFinite(Number(r.eenheidsprijs)) && r.eenheidsprijs !== null ? Number(r.eenheidsprijs) : null,
      bedrag: r2(r.bedrag),
      hoort_bij: Number.isInteger(r.hoort_bij) && r.hoort_bij! >= 0 && r.hoort_bij! < i ? ids[r.hoort_bij!] : null,
      twijfel: !!r.twijfel,
    }));
    // Eerst zonder koppeling (verwijzing moet al bestaan), daarna de koppelingen.
    if (rijen.length) {
      const { error: e1 } = await db.from("kp_bonregels").insert(rijen.map((r) => ({ ...r, hoort_bij: null })));
      if (e1) throw e1;
      for (const r of rijen.filter((r) => r.hoort_bij)) await db.from("kp_bonregels").update({ hoort_bij: r.hoort_bij }).eq("id", r.id);
    }

    // Foto's of pdf bewaren in de afgeschermde opslag (zie bovenaan wanneer ze weer weg gaan).
    const paden: string[] = [];
    for (const [i, b] of bestanden.entries()) {
      const ext = b.type === "application/pdf" ? "pdf" : b.type.split("/")[1].replace("jpeg", "jpg");
      const pad = `${bon.id}/${i + 1}.${ext}`;
      const { error: e2 } = await db.storage.from("koopje-bonnen").upload(pad, bytes(b.data), { contentType: b.type, upsert: true });
      if (!e2) paden.push(pad); else console.log("opslaan mislukt", e2.message);
    }
    if (paden.length) await db.from("kp_bonnen").update({ fotos: paden }).eq("id", bon.id);

    console.log(JSON.stringify({ bon: bon.id, regels: rijen.length, klopt: c.klopt, verschil: c.verschil, tweede }));
    return antwoord({ id: bon.id, klopt: c.klopt, verschil: c.verschil, regels: rijen.length });
  } catch (e) {
    console.log("bon mislukt", String(e).slice(0, 500));
    const status = (e as { status?: number }).status;
    return antwoord({ fout: status === 429 || status === 529 ? "Het uitlezen is even te druk. Probeer het over een minuut opnieuw." : "Uitlezen is niet gelukt. Probeer een scherpere foto." }, 500);
  }
});

function cors() {
  return { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
}
