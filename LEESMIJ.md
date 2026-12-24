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
- Koppelen: `kp_kandidaten()` zoekt per product op de woorden van de naam (of het zoekwoord) en het merk. Woorden met een min ervoor sluiten uit ('coca cola zero -cherry'). Met een zoekwoord zoekt hij alleen daarop, niet op alles van het merk. Wat je goedkeurt of afwijst staat in `kp_koppelingen`, per winkelartikel, en geldt ook de weken erna.
- Prijs per verpakking bij een actie = kassabedrag gedeeld door het aantal dat je moet kopen (1+1, 2e halve prijs, 3 voor € 5). Vergelijken gebeurt per kg, liter of stuk als beide formaten bekend zijn.

## Deze week
- Startscherm. Per product de goedkoopste goedgekeurde actie die nu loopt, gegroepeerd per winkel (AH eerst), met het verschil met AH: de AH-actie, of anders jullie normale prijs.
- Acties die niet goedkoper zijn dan jullie normale prijs staan ingeklapt onderaan. Komende acties staan onder Binnenkort.

## Boodschappenlijst
- Tabel `kp_lijst`. Afvinken gaat live naar de andere telefoon via Supabase Realtime (`js/live.js`, websocket; bij een wijziging wordt de lijst opnieuw opgehaald).
- Zonder bereik: wijzigingen gaan eerst in een wachtrij op de telefoon (localStorage) en worden verstuurd zodra er weer verbinding is.
- Voorstellen bovenaan: deze week goedkoper dan normaal en nog niet op de lijst. 'Niet nodig' geldt alleen op die telefoon.
- 'Afgevinkte opruimen' zet `klaar` aan: de regels blijven bewaard (met `prijs` en `normaal_prijs`) voor de besparing in stap 5.

## Bespaard en eigen acties
- Tab Bespaard: deze week, deze maand en dit jaar. Telt alleen afgevinkte regels in `kp_lijst`: (normaal_prijs − prijs) × aantal. Regels zonder prijs tellen niet mee. De prijs is aan te passen via ⋯ in de lijst.
- Eigen acties (`kp_eigen_acties`), bijvoorbeeld uit de Bonusbox: onderaan Deze week. Ze werken in de app net als een folderactie (weekoverzicht, voorstellen in de lijst).
- Klantenkaarten (`kp_instellingen`, sleutel `kaarten`, gedeeld): acties met een kaart tellen alleen mee als die kaart aan staat.

## Meldingen
- Webpush (VAPID). Openbare sleutel in `config.js`, de geheime in de vault (`koopje_vapid_prive`, alleen via `kp_vapid()` voor de server).
- `kp_push`: één rij per telefoon (eigen rijen per persoon). `kp_meldvoorkeur`: per persoon samenvatting aan/uit + uur, en direct (`alles`/`favorieten`/`uit`). `kp_gemeld`: wat al gemeld is, na 60 dagen opgeruimd.
- Edge function `koopje-melden`, elk uur om :05 gestart door pg_cron (`koopje.start_melden()`):
  - direct: onder koopprijs, 8:00-21:59, elke aanbieding één keer;
  - samenvatting: op het gekozen uur, alleen met nieuwe aanbiedingen.
- `stuurAan(gebruiker, melding)` in die functie is ook bedoeld voor Kinderkleding.
- Uitloggen zet de meldingen op die telefoon uit.

## Kinderkleding (K1)
- Schakelaar Supermarkt | Kinderkleding bovenin (`#onderdelen`). Koopje onthoudt het laatst gebruikte onderdeel (`koopje.onderdeel`) en opent daar.
- `kk_kinderen`: voornaam, kledingmaat (50-176), schoenmaat (halve maten mag), voorkeuren, `kleding_sinds`/`schoen_sinds`. Elke nieuwe maat komt via een trigger in `kk_maatlog`.
- Maatcontrole na 6 maanden (kleding) of 4 maanden (schoenen) dezelfde maat: in de app, en met een melding via `koopje-melden` op het uur van de eigen samenvatting.
- Code: `js/kinderen.js`.

## Kinderkleding (K2)
- Tabs Kinderen / Volgen / Wensen. Code: `js/kleding.js`.
- Volgen:
  - per kind de winkels (`kk_kinderen.winkels`, codes in `WINKELS`);
  - per categorie (`kk_volgen`): aan/uit, minimale korting of maximumprijs;
  - zoeklinks in de juiste maat: Vinted-zoekopdracht, of Google met site:-zoeken (geen uitlezen van webshops).
- Wensen (`kk_wensen`): een link plakken, of delen vanuit een andere app (share_target in het manifest, `?titel=&tekst=&link=`). Op zaterdag een melding als iets langer dan een week niet bekeken is.

## Bonnen (B1)
- Knop met bonnetje bovenin → `#/bonnen`. Foto maken, foto's of pdf kiezen, of delen vanuit een andere app (Delen → Koopje).
- **Lezen gebeurt op de telefoon zelf** (`js/bonlezer.js`), zonder API of sleutel:
  - foto's: tekstherkenning Tesseract (Nederlands), eerst grijs en met extra contrast;
  - pdf's: pdf.js haalt de tekst eruit; een gescande pdf wordt als beeld gelezen;
  - meerdere foto's van één lange bon worden aan elkaar geplakt (overlap valt weg).
- De eerste keer laadt de telefoon ongeveer 7 MB (herkenner + Nederlandse taal); daarna staat het in de cache.
- Na 120 s laden of 150 s lezen stopt het met een duidelijke melding, zodat het nooit blijft hangen.
- De ontleder haalt winkel, datum/tijd, regels (aantal, kilo's, stukprijs), korting, statiegeld en het totaal eruit en controleert of het klopt. Betaal- en klantgegevens worden overgeslagen. Twijfelregels zijn oranje.
- Dubbele bon: zelfde winkel, dag, tijd en totaal (vingerafdruk sha-256) → "Deze bon staat er al in", met "Toch bewaren".
- Foto's van boodschappenbonnen verlaten de telefoon niet. Bonnen van winkels voor apparaten (Coolblue, bol, MediaMarkt, IKEA, GAMMA, Praxis, Karwei, Blokker) worden "Aankoop" en gaan als garantiebewijs naar de afgeschermde opslag `koopje-bonnen`. Bij elke aankoop kun je er later nog een bewijs bij zetten.
- Bibliotheken staan in `vendor/` (zie `vendor/LEESMIJ.md`, Apache-2.0).
- De oude serverfunctie `koopje-bon` geeft alleen nog "niet meer in gebruik" (410).

## Apparaten (A1)
- Bonnen › **Apparaten** (`#/apparaten`, `js/apparaten.js`, tabel `kp_apparaten`).
- Lees je een aankoopbon in (Coolblue, bol, MediaMarkt, IKEA, GAMMA, Praxis, Karwei, Blokker), dan komt elk artikel vanaf € 15 er vanzelf bij als apparaat. Verzending, kabels, diensten en dergelijke worden overgeslagen. Merk en model raadt Koopje uit de bontekst.
- Op het scherm van een aankoopbon staat "Apparaten van deze bon", met knoppen om overgeslagen regels alsnog toe te voegen.
- Per apparaat: naam, merk, model, serienummer, winkel, prijs, aankoopdatum, garantie (standaard 2 jaar), link naar de handleiding (of "Handleiding zoeken"), notitie, "niet meer in gebruik". De garantie-einddatum rekent de database zelf uit.
- Groepen: garantie loopt bijna af (binnen 31 dagen), met garantie, verlopen, niet meer in gebruik.
- Melding: `koopje-melden` (v6) stuurt op je eigen meldingsuur één melding per apparaat zodra de garantie binnen 31 dagen afloopt (sleutel `garantie:<id>:<datum>`).

## Techniek (T1)
- Derde onderdeel bovenin: **Techniek**, met tabbladen **Volglijst** (`#/techniek`, `js/techniek.js`) en **Apparaten** (`#/apparaten`).
- Volglijst (`kp_techniek`): link, titel, winkel (raadt Koopje uit de link), soort, prijs nu, doelprijs (voorstel: 15% onder de prijs van nu), notitie.
- **Prijs invullen** zet een nieuwe prijs; de database bewaart elke prijs in `kp_techniek_prijzen` en houdt de laagste bij (trigger `koopje.techniek_prijs`).
- Onder de doelprijs → bovenaan in "Onder je doelprijs". **Gekocht** opent meteen het formulier om het als apparaat (met garantie) te bewaren.
- Bij een verlopen apparaat staat **Opvolger volgen**.
- Delen van een link met Koopje vraagt nu: Techniek volgen of Wens kinderkleding.
- Op zaterdag (eigen meldingsuur) een herinnering voor artikelen die een week niet bekeken zijn (`koopje-melden` v7, sleutel `techniek:<datum>`).
- Prijzen worden niet automatisch opgehaald: dat komt met T2 (feeds van Coolblue/bol), na goedkeuring bij de affiliatenetwerken.

## Bonnen: afkortingen en koppelen (B2)
- Tik op een bonregel: kies bij **Hoort bij product** een van je producten (bovenaan staan de producten die erop lijken).
- Laat **Onthoud voor <winkel>** aan: Koopje onthoudt dan wat die tekst op de bon betekent. Op volgende bonnen van die winkel is de regel meteen goed ingevuld en gekoppeld, en eerdere bonnen worden ook bijgewerkt.
- Staat er door een leesfoutje bijna dezelfde tekst, dan vult Koopje hem ook in, maar oranje, zodat je even controleert.
- Bovenaan de regels staat hoeveel artikelen al gekoppeld zijn.
- Instellingen › Bonnen › **Geleerde afkortingen**: bekijken en vergeten (✕).

## Prijzen: wat je betaalde (B3)
- Bonnen › **Prijzen**: alle producten die je op bonnen kocht, met hoe vaak en de laagste prijs.
- Tik op een product (of in het product op **Wat je betaalde**): laatst betaald, laagste, gemiddeld, laatste 3 maanden, per winkel (goedkoopste eerst) en alle aankopen.
- Korting op die regel gaat er al af. Waar het kan rekent Koopje per kilo of liter: bij gewogen artikelen vanzelf, anders als bij het product de verpakking is ingevuld (bijvoorbeeld 1,5 liter).
- Alleen bonregels die aan een product gekoppeld zijn tellen mee (zie B2).

## Echt bespaard en echt goedkoper (B4)
- **Bespaard › Volgens je bonnen**: de korting die echt op je bonnen stond, deze week, maand en jaar, plus een schatting per jaar.
- Daaronder: hoeveel je dit jaar onder en boven je normale prijs kocht (gekoppelde bonregels), en welke producten je vooral te duur kocht.
- Het oude blok (afgevinkte lijst) staat eronder.
- **Deze week**: bij een aanbieding staat "Echt goedkoper: je betaalt meestal € …" of "Niet goedkoper dan je meestal betaalt". Meestal = de middelste prijs van je bonnen in het laatste halfjaar, vanaf 2 aankopen.

## Voorstellen uit je bonnen (B5)
- Bonnen › Prijzen (en een melding bovenaan Producten): **Voorstellen uit je bonnen**.
- **Normale prijs**: na 3 aankopen in 3 maanden stelt Koopje de middelste prijs voor, als die meer dan 5% afwijkt. Overnemen past de normale prijs aan; de koopprijs is dan vanzelf 30% lager (een zelf ingevulde koopprijs blijft).
- **Nieuw vast product**: iets dat op 3 of meer bonnen in 3 maanden staat en nog niet gekoppeld is. Product maken opent het formulier al ingevuld; na opslaan zijn die bonregels gekoppeld en onthoudt Koopje de tekst per winkel.
- Nee = dat voorstel niet meer tonen (op deze telefoon).

## Seizoenskalender (K4)
- Kinderkleding › Kinderen: in een seizoen staat bovenaan een kaart met per kind de maat die nodig is (bijvoorbeeld "Winterjas maat 110", "Laarzen maat 29"). Tik erop: het artikel staat meteen klaar voor de wensenlijst, met kind en maat ingevuld.
- Een maand ervoor: "Vanaf september: …".
- Standaard: winterjassen en laarzen (aug–okt), regenjassen en zomerschoenen (feb–apr), zwemkleding (mei–jun). Aanpassen via **Seizoenskalender aanpassen**: naam, maanden, soorten kleding, aan/uit, toevoegen en verwijderen. Gedeeld met elkaar.
- Melding aan het begin van elk seizoen (eigen meldingsuur), met de maten van de kinderen.
- Aanbiedingen van kleding worden niet automatisch opgehaald (geen openbare site, dus geen affiliatefeeds).
