# Koopje

Onze vaste boodschappen en waar ze deze week in de aanbieding zijn. Gemaakt door Daniël Brandwijk.

- App: gewone HTML en JavaScript, installeerbaar op Android (PWA).
- Gegevens: Supabase, tabellen `kp_*`. Alleen accounts in `koopje.leden` kunnen erbij (zelfde accounts als Leeshoek).
- Lokaal bekijken: start de server `koopje` (poort 8180).
- Na een wijziging: `CACHE` in `sw.js` ophogen, zodat telefoons de nieuwe versie krijgen.

## Prijzen
- Normale prijs en koopprijs gelden per verpakking. De verpakking wordt bewaard per kg, liter, stuk of wasbeurt.
- Is de koopprijs leeg, dan is hij 30% lager dan de normale prijs.

## Aanbiedingen
- Bron: PrijsProfeet (gratis, zonder sleutel: 30 verzoeken per minuut). Bronvermelding met link staat op elk scherm met hun gegevens.
- Ophalen: edge function `koopje-ophalen` (code in `supabase/functions/`). pg_cron start hem elke ochtend om 06:10 UTC voor AH, Jumbo, Dirk en Aldi, na elkaar. Om 11:25 UTC volgt een herkansing voor winkels die mislukten. De knop in de app doet hetzelfde.
- Alleen huidige en komende acties worden bewaard (`kp_aanbiedingen`); afgelopen acties worden gewist. Er wordt geen prijsgeschiedenis opgeslagen.
- Koppelen: `kp_kandidaten()` zoekt per product op de woorden van de naam (of het zoekwoord) en het merk. Wat je goedkeurt of afwijst staat in `kp_koppelingen`, per winkelartikel, en geldt ook de weken erna.
- Prijs per verpakking bij een actie = kassabedrag gedeeld door het aantal dat je moet kopen (1+1, 2e halve prijs, 3 voor € 5). Vergelijken gebeurt per kg, liter of stuk als beide formaten bekend zijn.
