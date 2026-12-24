// Koopje: pushmeldingen. De database start dit elk uur (sleutel in vault).
// Per persoon: een dagelijkse samenvatting op het gekozen uur (alleen als er iets nieuws is),
// en meteen een melding als iets (of alleen een favoriet) onder de koopprijs komt (alleen overdag).
// Kinderkleding: op hetzelfde uur een maatcontrole (6 maanden boven- of ondermaat, 4 maanden schoenen dezelfde maat).
// Op zaterdag (zelfde uur): wensenlijst weer even bekijken, als er iets langer dan een week niet bekeken is.
// Techniek (zaterdag, zelfde uur): volglijst weer even bekijken, als iets langer dan een week niet bekeken is.
// Apparaten: een maand voor het einde van de garantie één melding (zelfde uur).
// Seizoenskalender (K4): bij het begin van een seizoen één melding om de maten van de kinderen te checken (zelfde uur).
// Bonfoto's waarvan de bewaartermijn voorbij is: elk uur weggooien.
// Een ingelogd lid kan met {test:true} een testmelding naar de eigen telefoons sturen.
// De verzendfunctie stuurAan() is ook bedoeld voor het onderdeel Kinderkleding.
import { createClient, SupabaseClient } from "npm:@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";

const URL_ = Deno.env.get("SUPABASE_URL")!;
const VAPID_PUBLIEK = "BIQOX0BJhUVQ9KvEX4oEKiacBAYV23f11OTYmfLBk-kO-m3gbki4f0oEgW-WlQKk4_AAm_FxOHLv8ts8wY-TfcU";
const APP = "https://danielbrandwijk.github.io/koopje/";
const WINKEL: Record<string, string> = { albert_heijn: "AH", jumbo: "Jumbo", dirk: "Dirk", aldi: "Aldi" };
const euro = (n: number) => "€ " + n.toFixed(2).replace(".", ",");

type Melding = { titel: string; tekst: string; url: string; tag: string };
type Seizoen = { id: string; naam: string; van: number; tot: number; categorieen: string[]; aan: boolean };
const SEIZOENEN: Seizoen[] = [
  { id: "winter", naam: "Winterjassen en laarzen", van: 8, tot: 10, categorieen: ["jassen", "laarzen", "schoenen"], aan: true },
  { id: "voorjaar", naam: "Regenjassen en zomerschoenen", van: 2, tot: 4, categorieen: ["regenkleding", "schoenen"], aan: true },
  { id: "zwemmen", naam: "Zwemkleding", van: 5, tot: 6, categorieen: ["zwemkleding"], aan: true },
];

function nlNu() {
  const d = new Date();
  const uur = Number(new Intl.DateTimeFormat("nl-NL", { timeZone: "Europe/Amsterdam", hour: "numeric", hourCycle: "h23" }).format(d));
  const datum = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Amsterdam" }).format(d);
  const dag = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Amsterdam", weekday: "short" }).format(d);
  return { uur, datum, zaterdag: dag === "Sat" };
}

async function stuurAan(db: SupabaseClient, gebruiker: string, m: Melding) {
  const { data: subs } = await db.from("kp_push").select("endpoint,p256dh,auth,fouten").eq("gebruiker", gebruiker);
  let gelukt = 0;
  for (const s of subs ?? []) {
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(m), { TTL: 6 * 3600, urgency: "normal", topic: m.tag.slice(0, 32).replace(/[^A-Za-z0-9_-]/g, "") });
      gelukt++;
      await db.from("kp_push").update({ laatst_gelukt: new Date().toISOString(), fouten: 0 }).eq("endpoint", s.endpoint);
    } catch (e) {
      const code = (e as { statusCode?: number }).statusCode ?? 0;
      // Weg of te vaak mislukt: abonnement opruimen.
      if (code === 404 || code === 410 || s.fouten >= 9) await db.from("kp_push").delete().eq("endpoint", s.endpoint);
      else await db.from("kp_push").update({ fouten: s.fouten + 1 }).eq("endpoint", s.endpoint);
      console.log("push mislukt", code, String(e).slice(0, 200));
    }
  }
  return gelukt;
}

// Beste lopende aanbieding per product, met voordeel; volgens de klantenkaarten.
async function aanbiedingen(db: SupabaseClient, datum: string) {
  const [{ data: kand, error }, { data: prod }, { data: inst }] = await Promise.all([
    db.rpc("kp_kandidaten", { alleen_goed: true }),
    db.from("kp_producten").select("id,naam,variant,favoriet,actief"),
    db.from("kp_instellingen").select("waarde").eq("sleutel", "kaarten").maybeSingle(),
  ]);
  if (error) throw error;
  const kaarten: string[] = Array.isArray(inst?.waarde) ? inst!.waarde : ["Bonuskaart", "Jumbo"];
  const kaartOk = (a: { kaart: string | null }) => !a.kaart || kaarten.some((k) => a.kaart!.toLowerCase().includes(k.toLowerCase()));
  const producten = new Map((prod ?? []).filter((p) => p.actief).map((p) => [p.id, p]));
  const beste = new Map<string, Record<string, any>>();
  for (const a of (kand ?? []) as Record<string, any>[]) {
    if (a.keuze !== "goed" || !producten.has(a.product_id) || !kaartOk(a)) continue;
    if (a.status !== "active" || (a.geldig_van && a.geldig_van > datum)) continue;
    if (a.korting_pct !== null && a.korting_pct <= 0) continue;
    const huidig = beste.get(a.product_id);
    if (!huidig || (a.per_eenheid ?? 1e9) < (huidig.per_eenheid ?? 1e9)) beste.set(a.product_id, a);
  }
  return [...beste.values()].map((a) => ({ a, p: producten.get(a.product_id)! }))
    .sort((x, y) => (Number(y.a.onder_koopprijs) - Number(x.a.onder_koopprijs)) || ((y.a.korting_pct ?? 0) - (x.a.korting_pct ?? 0)));
}

const MAANDEN: Record<string, number> = { kleding: 6, onder: 6, schoen: 4 };
const MATEN = [50, 56, 62, 68, 74, 80, 86, 92, 98, 104, 110, 116, 122, 128, 134, 140, 146, 152, 158, 164, 170, 176];
// 110 t/m 116 → "110/116", 110 t/m 122 → "110–122".
const maat = (van: number | null, tot: number | null) =>
  !van ? "" : !tot || tot === van ? String(van) : `${van}${MATEN.find((m) => m > van) === tot ? "/" : "–"}${tot}`;
function maandenSinds(d: string, datum: string) {
  const [ay, am, ad] = d.split("-").map(Number), [by, bm, bd] = datum.split("-").map(Number);
  return (by - ay) * 12 + (bm - am) - (bd < ad ? 1 : 0);
}
async function maatControles(db: SupabaseClient, datum: string) {
  const { data } = await db.from("kk_kinderen").select("id,naam,kledingmaat,kledingmaat_tot,ondermaat,ondermaat_tot,schoenmaat,kleding_sinds,onder_sinds,schoen_sinds");
  const uit: { sleutel: string; tekst: string }[] = [];
  for (const k of data ?? []) {
    if (k.kledingmaat && maandenSinds(k.kleding_sinds, datum) >= MAANDEN.kleding)
      uit.push({ sleutel: `maat:${k.id}:kleding:${k.kleding_sinds}`, tekst: `Past bovenmaat ${maat(k.kledingmaat, k.kledingmaat_tot)} van ${k.naam} nog?` });
    if (k.ondermaat && maandenSinds(k.onder_sinds, datum) >= MAANDEN.onder)
      uit.push({ sleutel: `maat:${k.id}:onder:${k.onder_sinds}`, tekst: `Past ondermaat ${maat(k.ondermaat, k.ondermaat_tot)} van ${k.naam} nog?` });
    if (k.schoenmaat && maandenSinds(k.schoen_sinds, datum) >= MAANDEN.schoen)
      uit.push({ sleutel: `maat:${k.id}:schoen:${k.schoen_sinds}`, tekst: `Past schoenmaat ${String(Number(k.schoenmaat)).replace(".", ",")} van ${k.naam} nog?` });
  }
  return uit;
}

async function ruimFotosOp(db: SupabaseClient, datum: string) {
  const { data } = await db.from("kp_bonnen").select("id,fotos").lt("foto_tot", datum).neq("fotos", "{}").limit(200);
  for (const b of data ?? []) {
    const { error } = await db.storage.from("koopje-bonnen").remove(b.fotos);
    if (!error) await db.from("kp_bonnen").update({ fotos: [], foto_tot: null }).eq("id", b.id);
  }
  return (data ?? []).length;
}

const regel = ({ a, p }: { a: Record<string, any>; p: Record<string, any> }) =>
  `${p.naam}: ${WINKEL[a.winkel]} ${euro(Number(a.per_stuk))}${a.aantal_nodig > 1 ? ` (bij ${a.aantal_nodig})` : ""}`;

async function ronde(db: SupabaseClient, forceer = false) {
  const { uur, datum, zaterdag } = nlNu();
  const [{ data: subs }, { data: voork }] = await Promise.all([
    db.from("kp_push").select("gebruiker"),
    db.from("kp_meldvoorkeur").select("*"),
  ]);
  const mensen = [...new Set((subs ?? []).map((s) => s.gebruiker))];
  if (!mensen.length) return { uur, mensen: 0 };
  const over31 = new Date(Date.parse(datum + "T12:00:00Z") + 31 * 864e5).toISOString().slice(0, 10);
  const [lijst, controles, { data: wensen }, { data: garanties }, { data: techniek }] = await Promise.all([aanbiedingen(db, datum), maatControles(db, datum),
    db.from("kk_wensen").select("titel,bekeken_op").eq("gekocht", false),
    db.from("kp_apparaten").select("id,naam,winkel,garantie_tot").eq("weg", false).gte("garantie_tot", datum).lte("garantie_tot", over31).order("garantie_tot"),
    db.from("kp_techniek").select("titel,bekeken_op,gemaakt_op").eq("gekocht", false)]);
  // Seizoen dat deze maand begint (alleen als er kinderen zijn).
  const [{ data: inst }, { data: kids }] = await Promise.all([
    db.from("kp_instellingen").select("waarde").eq("sleutel", "seizoenen").maybeSingle(),
    db.from("kk_kinderen").select("naam,kledingmaat,kledingmaat_tot,ondermaat,ondermaat_tot,schoenmaat")]);
  const maand = Number(datum.slice(5, 7)), jaar = datum.slice(0, 4);
  const kalender: Seizoen[] = Array.isArray(inst?.waarde) ? inst!.waarde as Seizoen[] : SEIZOENEN;
  const beginnend = (kids ?? []).length ? kalender.filter((s) => s.aan && s.van === maand) : [];
  const datumNl = (d: string) => new Date(d + "T12:00:00Z").toLocaleDateString("nl-NL", { day: "numeric", month: "long", timeZone: "UTC" });
  const weekGeleden = Date.now() - 7 * 864e5;
  const teBekijken = (wensen ?? []).filter((w) => !w.bekeken_op || Date.parse(w.bekeken_op) < weekGeleden);
  const techTeBekijken = (techniek ?? []).filter((t) => Date.parse(t.bekeken_op ?? t.gemaakt_op) < weekGeleden);
  const verslag: Record<string, unknown>[] = [];
  for (const g of mensen) {
    const v = (voork ?? []).find((x) => x.gebruiker === g) ?? { samenvatting: true, uur: 19, direct: "alles" };
    const { data: gemeld } = await db.from("kp_gemeld").select("sleutel").eq("gebruiker", g);
    const al = new Set((gemeld ?? []).map((r) => r.sleutel));
    const nieuw: { gebruiker: string; sleutel: string }[] = [];
    const uit: Record<string, unknown> = { g: g.slice(0, 8) };

    // Meteen: onder koopprijs (alles of alleen favorieten), 8:00 tot 21:59.
    if (v.direct !== "uit" && (forceer || (uur >= 8 && uur <= 21))) {
      const fav = lijst.filter((r) => (v.direct === "alles" || r.p.favoriet) && r.a.onder_koopprijs && !al.has("direct:" + r.a.aanbieding));
      if (fav.length) {
        const m: Melding = fav.length === 1
          ? { titel: `Koopje! ${fav[0].p.naam}`, tekst: `${regel(fav[0])}${fav[0].a.actie_tekst ? " · " + fav[0].a.actie_tekst : ""}. Onder jullie koopprijs.`, url: "#/", tag: "koopje-direct" }
          : { titel: `Koopje! ${fav.length} producten onder koopprijs`, tekst: fav.slice(0, 4).map(regel).join("\n"), url: "#/", tag: "koopje-direct" };
        uit.direct = await stuurAan(db, g, m);
        fav.forEach((r) => nieuw.push({ gebruiker: g, sleutel: "direct:" + r.a.aanbieding }));
      }
    }

    // Dagelijkse samenvatting op het gekozen uur, alleen met iets nieuws.
    if (v.samenvatting && (forceer || uur === v.uur) && !al.has("dag:" + datum)) {
      const nieuwe = lijst.filter((r) => !al.has("gezien:" + r.a.aanbieding));
      if (nieuwe.length) {
        const onder = lijst.filter((r) => r.a.onder_koopprijs).length;
        const m: Melding = {
          titel: `${nieuwe.length} ${nieuwe.length === 1 ? "nieuwe aanbieding" : "nieuwe aanbiedingen"} voor jullie`,
          tekst: nieuwe.slice(0, 4).map(regel).join("\n") + (nieuwe.length > 4 ? `\nen nog ${nieuwe.length - 4}` : "") +
            `\nIn totaal ${lijst.length} in de aanbieding${onder ? `, ${onder} onder koopprijs` : ""}.`,
          url: "#/", tag: "koopje-dag",
        };
        uit.dag = await stuurAan(db, g, m);
      }
      nieuw.push({ gebruiker: g, sleutel: "dag:" + datum });
      lijst.forEach((r) => { if (!al.has("gezien:" + r.a.aanbieding)) nieuw.push({ gebruiker: g, sleutel: "gezien:" + r.a.aanbieding }); });
    }
    // Maatcontrole kinderen: op het eigen uur, elke controle één keer.
    if (forceer || uur === v.uur) {
      const open = controles.filter((c) => !al.has(c.sleutel));
      if (open.length) {
        uit.maat = await stuurAan(db, g, {
          titel: open.length === 1 ? open[0].tekst : `${open.length} maten om te controleren`,
          tekst: open.length === 1 ? "Tik om de maat bij te werken of te bevestigen." : open.map((c) => c.tekst).join("\n"),
          url: "#/kinderen", tag: "koopje-maat",
        });
        open.forEach((c) => nieuw.push({ gebruiker: g, sleutel: c.sleutel }));
      }
    }
    // Garantie loopt binnen een maand af: per apparaat één keer.
    if (forceer || uur === v.uur) {
      const open = (garanties ?? []).filter((a) => !al.has(`garantie:${a.id}:${a.garantie_tot}`));
      if (open.length) {
        uit.garantie = await stuurAan(db, g, {
          titel: open.length === 1 ? `Garantie ${open[0].naam} loopt bijna af` : `Garantie van ${open.length} apparaten loopt bijna af`,
          tekst: open.length === 1
            ? `Nog tot ${datumNl(open[0].garantie_tot)}${open[0].winkel ? ` (${open[0].winkel})` : ""}. Werkt alles nog goed? Anders nu melden.`
            : open.slice(0, 4).map((a) => `${a.naam}: tot ${datumNl(a.garantie_tot)}`).join("\n"),
          url: "#/apparaten", tag: "koopje-garantie",
        });
        open.forEach((a) => nieuw.push({ gebruiker: g, sleutel: `garantie:${a.id}:${a.garantie_tot}` }));
      }
    }
    // Begin van een seizoen: per seizoen per jaar één keer.
    if (forceer || uur === v.uur) {
      for (const s of beginnend.filter((s) => !al.has(`seizoen:${s.id}:${jaar}`))) {
        const schoen = s.categorieen.some((c) => c === "schoenen" || c === "laarzen");
        const onder = s.categorieen.includes("broeken");
        const kleding = s.categorieen.some((c) => c !== "schoenen" && c !== "laarzen" && c !== "broeken");
        const maten = (kids ?? []).map((k) => `${k.naam}: ${[kleding && k.kledingmaat ? (onder ? "boven " : "maat ") + maat(k.kledingmaat, k.kledingmaat_tot) : "", onder && k.ondermaat ? "onder " + maat(k.ondermaat, k.ondermaat_tot) : "", schoen && k.schoenmaat ? "schoen " + String(Number(k.schoenmaat)).replace(".", ",") : ""].filter(Boolean).join(", ") || "maat nog leeg"}`);
        uit["seizoen_" + s.id] = await stuurAan(db, g, {
          titel: `Seizoen: ${s.naam}`,
          tekst: `Past het nog?\n${maten.slice(0, 4).join("\n")}\nZet wat nodig is op de wensenlijst.`,
          url: "#/kinderen", tag: "koopje-seizoen",
        });
        nieuw.push({ gebruiker: g, sleutel: `seizoen:${s.id}:${jaar}` });
      }
    }
    // Zaterdag: wensenlijst.
    if ((forceer || (zaterdag && uur === v.uur)) && teBekijken.length && !al.has("wensen:" + datum)) {
      uit.wensen = await stuurAan(db, g, {
        titel: `Wensenlijst: ${teBekijken.length} ${teBekijken.length === 1 ? "artikel" : "artikelen"} om te bekijken`,
        tekst: teBekijken.slice(0, 3).map((w) => w.titel).join("\n") + (teBekijken.length > 3 ? `\nen nog ${teBekijken.length - 3}` : "") + "\nMisschien is er nu korting.",
        url: "#/wensen", tag: "koopje-wensen",
      });
      nieuw.push({ gebruiker: g, sleutel: "wensen:" + datum });
    }
    // Zaterdag: techniek-volglijst.
    if ((forceer || (zaterdag && uur === v.uur)) && techTeBekijken.length && !al.has("techniek:" + datum)) {
      uit.techniek = await stuurAan(db, g, {
        titel: `Techniek: ${techTeBekijken.length} ${techTeBekijken.length === 1 ? "artikel" : "artikelen"} om de prijs te checken`,
        tekst: techTeBekijken.slice(0, 3).map((t) => t.titel).join("\n") + (techTeBekijken.length > 3 ? `\nen nog ${techTeBekijken.length - 3}` : "") + "\nOnder je doelprijs? Vul de prijs in.",
        url: "#/techniek", tag: "koopje-techniek",
      });
      nieuw.push({ gebruiker: g, sleutel: "techniek:" + datum });
    }
    if (nieuw.length) await db.from("kp_gemeld").upsert(nieuw, { onConflict: "gebruiker,sleutel", ignoreDuplicates: true });
    verslag.push(uit);
  }
  return { uur, datum, aanbiedingen: lijst.length, controles: controles.length, garanties: (garanties ?? []).length, techniek: techTeBekijken.length, seizoenen: beginnend.length, verslag };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors() });
  const db = createClient(URL_, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  const { data: prive } = await db.rpc("kp_vapid");
  webpush.setVapidDetails(APP, VAPID_PUBLIEK, prive as string);

  const sleutel = req.headers.get("x-koopje-sleutel");
  if (sleutel) {
    const { data: ok } = await db.rpc("kp_ophaal_sleutel_ok", { p: sleutel });
    if (!ok) return new Response("Geen toegang", { status: 401 });
    try {
      const body = await req.json().catch(() => ({}));
      const opgeruimd = await ruimFotosOp(db, nlNu().datum).catch((e) => { console.log("opruimen mislukt", String(e)); return 0; });
      const r = { ...(await ronde(db, body?.forceer === true)), opgeruimd };
      console.log(JSON.stringify(r));
      return Response.json(r);
    } catch (e) {
      console.log("ronde mislukt", String(e));
      return new Response("Fout", { status: 500 });
    }
  }

  // Testmelding door een ingelogd lid.
  const jwt = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  const { data: wie } = await db.auth.getUser(jwt);
  if (!wie?.user) return new Response("Geen toegang", { status: 401, headers: cors() });
  const alsLid = createClient(URL_, Deno.env.get("SUPABASE_ANON_KEY")!, { auth: { persistSession: false }, global: { headers: { Authorization: "Bearer " + jwt } } });
  const { data: lid } = await alsLid.rpc("kp_ik_lid");
  if (!lid) return new Response("Geen toegang", { status: 403, headers: cors() });
  const n = await stuurAan(db, wie.user.id, { titel: "Koopje", tekst: "Testmelding: meldingen werken op deze telefoon.", url: "#/instellingen", tag: "koopje-test" });
  return Response.json({ verstuurd: n }, { headers: cors() });
});

function cors() {
  return { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
}
