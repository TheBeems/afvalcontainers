# Lokale proefversie Warmenhuizen

Start na een herstart vanuit de map preview met `npm run preview`. Open http://127.0.0.1:8027/. De server luistert alleen op dit apparaat en toont de laatste build uit dist. Maak na wijzigingen eerst een nieuwe build met `npm run check`. De lokale site is een zelfstandige kopie. Pushen naar main kan de openbare website publiceren.

## Proefronde

1. Zoek een woning in Warmenhuizen. Open de bezwaarhulp vanuit het adres. Controleer de gekozen locatie tegen de officiële tekening.
2. Probeer ook /bezwaar/wh18/ zonder adres. Selecteer eventueel WH22-1 als tweede locatie. Schrijf in één tekst wat de gekozen plekken voor je betekenen. Verwijder of voeg locaties toe via de locatiekaart.
3. Open Andere plek voorstellen, markeer een punt en beschrijf de gevolgen. Voeg een testfoto toe. Bewaar en heropen een concept.
4. Controleer de tekst met één vinkje. Kies daarna Digitaal met DigiD. Vergelijk de vier velden met het gemeentelijke formulier. Verzend geen testbezwaar.
5. Download het PDF-dossier. Probeer de papieren route met fictieve persoonsgegevens. Controleer de ondertekenruimte.
6. Wis de gegevens. Verwijder zelf eventueel gedownloade persoonlijke bestanden en klembordinhoud.

## Databronnen en grenzen

De officiële bekendmaking staat op https://zoek.officielebekendmakingen.nl/gmb-2026-592636.html. De 24 definitieve tekeningen komen uit bijlage exb-2026-44716. De getoonde coördinaten zijn schattingen. Bij verschillen is de gemeentelijke tekening leidend. WH22 blijft de interne code voor WH22-1.

De website gebruikt de bestaande OSRM-onderzoekstabel van 2.581 adressen. De afzonderlijke vergelijking van varianten sloot zeven adressen bij De Huisweid uit. Op de kaart staan 24 nieuwe plekken, 9 bestaande openbare en 2 particuliere restafvalvoorzieningen. Twee aanvullende locaties hebben alleen andere afvalstromen.

Voor de bezwaarhulp berekent `npm run generate:objection-routes` met OSRM foot per adrespunt de loopafstand naar elk van de 24 nieuwe plekken. De rijen in `data/objection-routes.json` volgen de volgorde van de adressen in house-coverage.json, de kolommen die van de nieuwe locaties in decision.js. De build controleert de volgorde en coördinaten en geeft per adres alleen de drie kortste afstanden door aan de browser. Het opzoeken van je adres doet geen aanvraag bij OSRM.

Het lokale wegennet in data/walkways.json is afgeleid van netwerk.json uit het dossier van 19 december 2026, fase 6. © OpenStreetMap-bijdragers, ODbL, https://www.openstreetmap.org/copyright. De kaarttegels voor Warmenhuizen zijn BRT © Kadaster via PDOK, CC BY 4.0. De routeschets gebruikt een kortste pad over het doorlopende netwerk en rechte aansluitingen van maximaal 125 meter per uiteinde. Controleer de toegang, obstakels, start aan de perceelgrens en feitelijke inworp ter plaatse. De schets is geen nieuwe officiële meting. Andere dorpen gebruiken de bestaande externe kaart- en routediensten.

Bij Zelf schrijven blijft de invoer lokaal. Bij Concept maken met OpenAI gaan alleen de eigen toelichting en de gekozen codes via de lokale server naar OpenAI. Alles wat de bezoeker zelf in de toelichting zet wordt daarbij meegestuurd. De adresselectie gaat eenmalig via sessionStorage naar de hulp. Concepten zijn leesbare JSON-bestanden. Voor digitale indiening opent de bezoeker zelf het gemeentelijke formulier. De server gebruikt OPENAI_API_KEY uit de procesomgeving. De lokale starter wijst via OBJECTION_ENV_FILE naar een afzonderlijk bestand buiten OneDrive. npm run preview zonder deze instelling kan ook een lokale .env.local lezen. Gebruik bij voorkeur de procesomgeving, want de projectmap staat in OneDrive. Bewaar geen sleutel in de webbestanden. De server gebruikt de Responses API met store uit en standaard gpt-5.4-mini. Er is een limiet van 4 aanvragen per minuut en 30 per uur per lokaal proces. Zonder API of bij fouten blijft eigen tekst bewerkbaar. De lokale server accepteert alleen verzoeken vanaf de eigen 127.0.0.1-origin. GitHub Pages is statisch. Voor livegang met OpenAI is een afzonderlijke beveiligde serverfunctie met bezoekerslimieten, kostenbewaking en privacytoelichting nodig.

## Voor publicatie

- Bevestig bij Schagen of een ander kenmerk nodig is dan het publicatienummer. Controleer de actuele veldlengtes en uploadlimieten achter DigiD. Het concept vermeldt de onzekerheid.
- Controleer pasrechten bij HVC. De kaart kent geen individuele toewijzingen.
- Lees de samenvattingen van de zienswijzen na, vooral de verwijzing van WH08 naar WH28. De hulp geeft geen individuele juridische beoordeling.
- Test op fysieke iOS- en Android-toestellen. De lokale browserproeven gebruiken Edge met meerdere venstergroottes.
- Controleer datum, eventuele rectificaties en het gemeentelijk formulier voor livegang. De hulp sluit na 2 februari 2027 volgens de Nederlandse tijd op het apparaat.

## Controles

Gebruik `npm run check`, `npm run audit:objections` en met de lokale server actief `npx playwright test --config=local.config.js --workers=2`. Het auditprogramma vergelijkt codes en straatnamen met de 24 PDF-pagina’s en controleert de coördinaten in de routetabel. De bewaarde tests van de oude varianten staan buiten de actieve testmap.


