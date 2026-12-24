// Koopje leest bonnen sinds 24-12-2026 op de telefoon zelf (js/bonlezer.js). Deze functie doet niets meer.
Deno.serve(() => Response.json({ fout: "Bon lezen gebeurt nu in de app zelf. Werk Koopje bij." }, { status: 410, headers: { "Access-Control-Allow-Origin": "*" } }));
