// Koopje: haalt de aanbiedingen van één winkel op bij PrijsProfeet en zet ze in kp_aanbiedingen.
// Alleen de database start dit (sleutel in vault). Meerdere winkels gaan na elkaar: na elke winkel
// start de functie zichzelf opnieuw voor de volgende, zodat we binnen de limiet van 30 verzoeken per minuut blijven.
import { createClient } from "npm:@supabase/supabase-js@2";

const API = "https://www.prijsprofeet.nl/api/v1/products/promotional/all";
const WINKELS = ["albert_heijn", "jumbo", "dirk", "aldi"];
const KOP = { "User-Agent": "Koopje/1.0 (gezinsapp)", Accept: "application/json" };
const TUSSEN = 2100; // ms tussen verzoeken: 30 per minuut zonder sleutel

const wacht = (ms: number) => new Promise((r) => setTimeout(r, ms));
const antwoord = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const getal = (s: string) => Number(s.replace(",", "."));
const rond = (n: number, d = 3) => Math.round(n * 10 ** d) / 10 ** d;

const EENHEID: Record<string, [string, number]> = {
  mg: ["kg", 0.000001], g: ["kg", 0.001], gr: ["kg", 0.001], gram: ["kg", 0.001], kg: ["kg", 1], kilo: ["kg", 1],
  ml: ["l", 0.001], cl: ["l", 0.01], dl: ["l", 0.1], l: ["l", 1], lt: ["l", 1], liter: ["l", 1],
  st: ["stuk", 1], stk: ["stuk", 1], stuk: ["stuk", 1], stuks: ["stuk", 1], rol: ["stuk", 1], rollen: ["stuk", 1],
  zakjes: ["stuk", 1], tabs: ["stuk", 1], tabletten: ["stuk", 1], capsules: ["stuk", 1], pads: ["stuk", 1],
  doekjes: ["stuk", 1], luiers: ["stuk", 1], wasbeurt: ["wasbeurt", 1], wasbeurten: ["wasbeurt", 1], wb: ["wasbeurt", 1],
};
const API_EENHEID: Record<string, string> = { kg: "kg", L: "l", l: "l", stuk: "stuk" };

// "300 ml" -> [0.3, "l"], "20 x 2 g" -> [0.04, "kg"], "per kilo" -> [1, "kg"]
function hoeveelheid(q: string | null, unit: string | null, prijs: number, eenheidsprijs: number | null): [number | null, string | null] {
  const t = (q ?? "").toLowerCase().replace(/ca\.?\s*/g, "").trim();
  let uit: [number | null, string | null] = [null, null];
  if (/per\s*(kilo|kg)/.test(t)) uit = [1, "kg"];
  else if (/^(per\s*)?(stuk|bos|tros|doos)$/.test(t)) uit = [1, "stuk"];
  else {
    let m = t.match(/(\d+(?:[.,]\d+)?)\s*x\s*(\d+(?:[.,]\d+)?)\s*([a-z]+)/);
    if (m && EENHEID[m[3]]) uit = [getal(m[1]) * getal(m[2]) * EENHEID[m[3]][1], EENHEID[m[3]][0]];
    else {
      m = t.match(/(\d+(?:[.,]\d+)?)\s*([a-z]+)/);
      if (m && EENHEID[m[2]]) uit = [getal(m[1]) * EENHEID[m[2]][1], EENHEID[m[2]][0]];
    }
  }
  // Niet te lezen, of een andere eenheid dan de prijs per kg/liter: afleiden uit de eenheidsprijs.
  const e = unit ? API_EENHEID[unit] : undefined;
  if (e && (e === "kg" || e === "l") && uit[1] !== e && eenheidsprijs && eenheidsprijs > 0 && prijs > 0) {
    uit = [rond(prijs / eenheidsprijs, 4), e];
  }
  return uit[0] && uit[0] > 0 ? [rond(uit[0], 4), uit[1]] : [null, null];
}

// deno-lint-ignore no-explicit-any
function zetOm(r: any, nu: string) {
  const prijs = Number(r.price);
  const mbq = Number(r.multi_buy_quantity) || 0;
  const mbp = Number(r.multi_buy_price) || 0;
  const multi = mbq > 1 && mbp > 0;
  const [h, e] = hoeveelheid(r.quantity, r.unit, prijs, r.unit_price ? Number(r.unit_price) : null);
  return {
    id: String(r.product_id),
    basis_id: String(r.base_product_id ?? r.product_id),
    winkel: r.retailer,
    naam: String(r.name).slice(0, 300),
    merk: r.brand ?? null,
    huismerk: !!r.private_label,
    categorie: r.unified_category ?? null,
    afbeelding: r.image_url ?? null,
    link: r.product_url ?? null,
    prijs,
    vanprijs: r.original_price ?? null,
    per_stuk: multi ? rond(mbp / mbq) : prijs, // wat één verpakking je kost als je de actie gebruikt
    aantal_nodig: multi ? Math.min(mbq, 99) : 1,
    actie_totaal: multi ? mbp : null,
    hoeveelheid: h,
    eenheid: e,
    formaat: r.quantity ?? null,
    actie_tekst: Array.isArray(r.promotional_keywords) && r.promotional_keywords.length ? String(r.promotional_keywords[0]).slice(0, 100) : null,
    actie_soort: r.promotion_type ?? null,
    kaart: r.card_required ?? null,
    max_per_klant: r.max_per_customer ? Math.min(Number(r.max_per_customer), 999) : null,
    status: r.promotion_status,
    geldig_van: r.valid_from ?? null,
    geldig_tot: r.valid_until ?? null,
    opgehaald_op: nu,
  };
}

async function haalPagina(winkel: string, pagina: number) {
  for (let poging = 0; ; poging++) {
    const r = await fetch(`${API}?retailer=${winkel}&page_size=100&page=${pagina}`, { headers: KOP });
    if ((r.status === 429 || r.status >= 500) && poging < 3) { await wacht(20000); continue; }
    if (!r.ok) throw new Error(`PrijsProfeet gaf ${r.status} bij pagina ${pagina}`);
    return await r.json();
  }
}

// deno-lint-ignore no-explicit-any
async function haalWinkel(db: any, winkel: string) {
  const { data: log } = await db.from("kp_ophaallog").insert({ winkel }).select("id").single();
  const nu = new Date().toISOString();
  const vandaag = nu.slice(0, 10);
  try {
    // deno-lint-ignore no-explicit-any
    const rijen = new Map<string, any>();
    let totaal = Infinity, gezien = 0;
    for (let pagina = 1; gezien < totaal; pagina++) {
      if (pagina > 80) throw new Error("Te veel pagina's");
      if (pagina > 1) await wacht(TUSSEN);
      const d = await haalPagina(winkel, pagina);
      totaal = Number(d.total) || 0;
      const p = d.products ?? [];
      if (!p.length) break;
      gezien += p.length;
      for (const r of p) {
        if (!["active", "upcoming"].includes(r.promotion_status) || r.price == null) continue;
        if (r.valid_until && r.valid_until < vandaag) continue;
        rijen.set(String(r.product_id), zetOm(r, nu));
      }
    }
    if (gezien < totaal * 0.95) throw new Error(`Onvolledig: ${gezien} van ${totaal}`);
    if (totaal > 0 && rijen.size === 0) throw new Error("Geen bruikbare aanbiedingen ontvangen");
    const lijst = [...rijen.values()];
    for (let i = 0; i < lijst.length; i += 500) {
      const { error } = await db.from("kp_aanbiedingen").upsert(lijst.slice(i, i + 500), { onConflict: "id" });
      if (error) throw new Error("Opslaan: " + error.message);
    }
    // Alles van deze winkel dat niet meer in de lijst staat, is afgelopen.
    await db.from("kp_aanbiedingen").delete().eq("winkel", winkel).lt("opgehaald_op", nu);
    await db.from("kp_aanbiedingen").delete().lt("geldig_tot", vandaag);
    await db.from("kp_ophaallog").update({ klaar: new Date().toISOString(), aantal: lijst.length }).eq("id", log.id);
  } catch (e) {
    console.error(winkel, e);
    await db.from("kp_ophaallog").update({ klaar: new Date().toISOString(), fout: String(e instanceof Error ? e.message : e).slice(0, 500) }).eq("id", log.id);
  }
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return antwoord({ fout: "Alleen POST." }, 405);
  const sleutel = req.headers.get("x-koopje-sleutel") ?? "";
  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  const { data: ok } = await db.rpc("kp_ophaal_sleutel_ok", { p: sleutel });
  if (!ok) return antwoord({ fout: "Geen toegang." }, 401);

  const body = await req.json().catch(() => ({}));
  const winkels: string[] = (Array.isArray(body.winkels) ? body.winkels : []).filter((w: string) => WINKELS.includes(w));
  if (!winkels.length) return antwoord({ fout: "Geen winkel." }, 400);
  const [deze, ...rest] = winkels;

  const werk = (async () => {
    await haalWinkel(db, deze);
    if (rest.length) {
      await wacht(15000); // de limiet per minuut eerst laten zakken
      await fetch(Deno.env.get("SUPABASE_URL") + "/functions/v1/koopje-ophalen", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-koopje-sleutel": sleutel },
        body: JSON.stringify({ winkels: rest }),
      }).catch((e) => console.error("volgende winkel", e));
    }
  })();
  // @ts-ignore: EdgeRuntime bestaat in Supabase
  EdgeRuntime.waitUntil(werk);
  return antwoord({ bezig: deze, daarna: rest });
});
