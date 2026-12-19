# Loopafstanden naar restafvalcontainers in de gemeente Schagen

[Bekijk de website](https://afvalcontainers-warmenhuizen.nl/)

Deze statische webapp laat per adres binnen de bebouwde kom zien wat de berekende loopafstand is naar restafvalcontainers. De kaart vergelijkt de route via straten en paden met de door de gemeente Schagen genoemde richtafstand van ongeveer 275 meter.

Klik op een restafvalcontainer om twee hemelsbrede stralen te zien. De doorgetrokken lijn ligt op 150 meter van de container en de stippellijn op 275 meter. Tussen beide lijnen is de vulling lichter.

Open **Knelpunten op de kaart** in het linkermenu om adressen uit te lichten. Stel bij **Loopafstand** een minimum en maximum in met de schuifknoppen of de metervelden. Het bereik begint bij 100 meter en loopt standaard tot de langste berekende loopafstand in het dorp, naar boven afgerond. Je kunt ook filteren op meer dan 150 meter hemelsbreed, op omwegen bij een nabije container en op adressen zonder berekende looproute als die er zijn. Bij meerdere actieve filters telt het dashboard ieder adres één keer. Overige adressen blijven gedimd zichtbaar.

Met **Containers met meer dan 100 adressen** licht je de restafvalcontainers uit die voor meer dan 100 adressen het dichtstbij zijn op loopafstand. Boven elke uitgelichte pin staat het aantal adressen.

Met **Toon 150-metercirkels** zie je in hetzelfde menu de hemelsbrede straal rond alle openbare rest- en semi-restafvalcontainers van het gekozen dorp. De kaart zoomt zo nodig uit om alle cirkels in beeld te brengen. Je kunt deze kaartlaag combineren met de knelpuntenfilters.

De website publiceert momenteel analyses voor **Warmenhuizen, Tuitjenhorn en Waarland**. In `data/places.json` staan daarnaast alvast Dirkshorn, Sint Maarten, Burgerbrug, Oudesluis en Schagerbrug. Een geconfigureerd dorp verschijnt pas op de publieke website zodra alle benodigde runtime-data aanwezig is.

Actuele aantallen en verdelingen staan op de pagina [Analyses](https://afvalcontainers-warmenhuizen.nl/analyses/). Ze worden tijdens de build uit de gegenereerde datasets gelezen en daarom niet handmatig in deze README bijgehouden.

## Datastroom

```mermaid
flowchart LR
  M["Plaatsmanifest<br/>data/places.json"]
  C["Containerlocaties<br/>handmatig beheerde JSON"]
  BAG["PDOK BAG<br/>woonplaats, adressen<br/>en verblijfsobjecten"]
  BRT["PDOK BRT TOP10NL<br/>bebouwde kom"]

  M --> A["Adresselectie met woonfunctie<br/>binnen de bebouwde kom"]
  BAG --> A
  BRT --> A
  C --> K["Toegankelijke rest- en<br/>semi-restcontainers"]
  A --> P["6 hemelsbreed<br/>dichtste kandidaten"]
  K --> P
  P --> O["OSRM foot<br/>loopafstanden"]
  O --> R["Top 3 op loopafstand<br/>nummer 1 bepaalt kleur"]
  R --> H["house-coverage.json<br/>generatorcache"]
  H --> S["Gesplitste browserdata"]
  S --> W["Statische website"]
  W -. "ontbrekende routegeometrie" .-> F["Live OSRM<br/>alleen visuele fallback"]
```

Belangrijke nuances:

- BAG-adressen worden gekoppeld aan BAG-verblijfsobjecten. Nieuwe coverage-runs behouden alleen objecten waarvan `gebruiksdoel` de waarde `woonfunctie` bevat; gemengde functies tellen mee.
- Per adres worden eerst de zes hemelsbreed dichtste toegankelijke rest-/semi-restcontainers gekozen. Alleen deze kandidaten worden op OSRM-loopafstand gerangschikt.
- De beste drie routes worden opgeslagen. De beste daarvan bepaalt de afstandscategorie van het adres.
- Ontbrekende routegeometrie kan in de browser live via OSRM worden opgehaald. Dit wijzigt de vooraf berekende afstand, rangschikking en kleurcategorie niet.
- Een adres waarvoor geen looproute wordt gevonden krijgt de grijze status `unreachable`; hemelsbrede afstand vervangt de loopafstand niet.

Zie [Databronnen en berekening](docs/data-pipeline.md) voor de volledige methode, uitvoerbestanden en beperkingen.

## Afstandscategorieën

| Berekende loopafstand | Interne status | Kleur |
|---|---|---|
| 0–100 m | `within_100` | Groen |
| >100–125 m | `between_100_125` | Geel |
| >125–150 m | `between_125_150` | Oranje |
| >150–275 m | `between_150_275` | Rood |
| >275 m | `over_275` | Donkerrood |
| Geen route | `unreachable` | Grijs |

De grenzen zijn kaartcategorieën voor vergelijking en communicatie. Alleen 275 meter komt rechtstreeks uit de gemeentelijke richtafstand; de overige grenzen zijn mede geïnformeerd door evaluaties uit andere gemeenten. Zie [Onderzoeksbasis](docs/research-basis.md).

## Lokaal ontwikkelen

Vereisten: Node.js 24 of hoger en npm.

```sh
npm ci
npm run check
npm run serve
```

Open daarna <http://127.0.0.1:8000/>. `npm run check` voert syntax- en unittests uit, maakt de gesplitste runtime-data opnieuw aan, valideert de data en bouwt `dist/`.

Meer commando's, Playwright-instructies en de repositorystructuur staan in [Ontwikkelen en testen](docs/development.md).

## Documentatie

- [Documentatie-index](docs/README.md)
- [Databronnen en berekening](docs/data-pipeline.md)
- [Onderzoeksbasis](docs/research-basis.md)
- [Ontwikkelen en testen](docs/development.md)
- [Dorpskern toevoegen](docs/adding-a-place.md)
- [Genereren en deployen](docs/deployment.md)
- [Data- en bronlicenties](DATA-LICENSE.md)

## Repositorystructuur

- `src/`: HTML-template, modulaire CSS en browsercode voor Leaflet.
- `src/shared/`: gedeelde domeinlogica voor browsercode en Node-scripts.
- `data/places.json`: catalogus met alle geconfigureerde dorpen.
- `data/places/<plaats-id>/`: handmatige containerdata en gegenereerde analysedata per dorp.
- `scripts/`: generator-, validatie-, build- en hulpscripts.
- `tests/`: Node-unittests en Playwright-browsertests.
- `docs/`: onderhouds- en onderzoeksdocumentatie.
- `.github/workflows/`: controles, datageneratie en GitHub Pages-deployment.

`dist/` is gegenereerde buildoutput en wordt niet gecommit.

## Licenties en attributie

De broncode valt onder de [MIT-licentie](LICENSE). De eigen datasamenstelling en analyses worden, voor zover daarop rechten van de projectauteur rusten, beschikbaar gesteld onder [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Afgeleide brongegevens behouden hun eigen voorwaarden, waaronder OpenStreetMap onder ODbL.

Zie [DATA-LICENSE.md](DATA-LICENSE.md) voor de precieze afbakening en vereiste bronvermeldingen.

## Theoretische spreiding in Warmenhuizen

De [optimalisatiekaart](https://afvalcontainers-warmenhuizen.nl/optimalisatie/) gebruikt alle woonadressen uit `house-map.json` binnen de bebouwde kom. Bestaande openbare locaties voor restafval staan vast. Privécontainers en geplande locaties spelen geen rol. De uitkomst geldt voor 150 meter hemelsbreed op de bol van de dorpskaart. Looproutes, capaciteit en praktische plaatsbaarheid vallen buiten fase 1.

Voor een nieuwe berekening na wijzigingen in adressen of openbare locaties volstaat een lokale Python-omgeving met NumPy en SciPy. Getest met Python 3.12, NumPy 2.5.5 en SciPy 1.18.1.

```sh
npm run generate:coverage-split
OPENBLAS_NUM_THREADS=1 python3 scripts/optimize-warmenhuizen.py
npm run check
```

De generator projecteert de adrespunten loodrecht op een lokaal vlak. Dit kan afstanden alleen verkorten. Hij onderzoekt de snijpunten van alle paren cirkels om de nog ongedekte adressen, plus de adressen zelf. Elke haalbare groep past ook in een cirkel rond zo'n kandidaat. De verzameling mogelijke middelpunten is immers de doorsnede van de cirkels rond de adressen. Bij verschillende middelpunten heeft een niet-lege doorsnede van deze even grote schijven een randpunt waar twee cirkels elkaar raken of snijden.

Na het weglaten van deelverzamelingen zoekt een geheeltallig model het kleinste aantal cirkels. Het begint met een selectie van de adressen en voegt na elke stap alle gemiste punten toe. Daarna verschuift het de vrije middelpunten lokaal om de gemiddelde afstand te verkleinen. Het minimum geldt alleen voor het aantal locaties.

In `data/places/warmenhuizen/optimal-cover.json` staan de middelpunten en een onafhankelijk controleerbare ondergrens. Een lineair programma kent positieve gewichten toe aan een deel van de ongedekte adressen. Bij iedere build controleert `scripts/build/optimization.mjs` hoeveel gewicht één cirkel maximaal kan bevatten, ook als het middelpunt vrij wordt gekozen. Het totale gewicht gedeeld door dit maximum, naar boven afgerond, is een ondergrens voor het aantal nieuwe locaties. De build controleert ook dat de gekozen locaties op de bol daadwerkelijk elk adres dekken en dat hun aantal gelijk is aan die ondergrens. De gewone build heeft geen Python nodig.

## Onderzoekskaart Warmenhuizen

Via /optimalisatie/fases/ zijn de zeven fasen van het locatieonderzoek naast elkaar te bekijken. De onderbouwing van de 150-meterkaart blijft beschikbaar op /optimalisatie/. De lijst in data/research/locations.json bevat momentopnamen per fase en indeling. De eerste indeling van elke fase is de referentie in de tabel en bij het vergelijken met de vorige fase.

Elke locatie heeft een aantal toegewezen adressen bij vrije keuze (load) en na herverdeling (assigned). De bouwcontrole toetst de totalen en de capaciteitsberekening. Deze publicatie bevat alleen locaties en geaggregeerde uitkomsten voor de onderzoeksfasen. De keuze van de locaties en van maatwerk aan huis is een theoretische verkenning.
