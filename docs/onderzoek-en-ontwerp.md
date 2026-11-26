# Marktonderzoek en ontwerpkeuzes

*November 2026*

## Wat er al is

| App | Sterk | Zwak / waarom niet genoeg | Wat we overnemen |
|---|---|---|---|
| **Tody** | Kamer-voor-kamer, met een "vuilheids"-indicator die van groen naar rood loopt. Taken op basis van *werkelijke nood* in plaats van vaste data. Rustig, minimalistisch ontwerp met een eigen kleur en illustratie per kamer. | Geen echte toewijzing (een "stille onderhoudstracker" voor stellen die zelf al verdelen). Sommige gebruikers vinden het rood worden stressvol. | Versheidsbalk per klus en per kamer, een huisscore, kleur per kamer, en een "laatst gedaan"-vraag bij het aanmaken. Rood betekent bij ons alléén *te laat*. |
| **Sweepy** | Kamers met een frequentie per taak, sorteren op kamer/frequentie/laatst gedaan, en een scorebord met punten voor het gezin. | Setup wordt "overweldigend" genoemd. Per persoon toewijzen is beperkt, en kinderen kunnen alles bewerken. | Moeite-niveau per klus (telt mee in de verdeling) en sjablonen per kamer. Bewust géén competitief scorebord tussen partners. |
| **Flatastic** | Automatische rotatie, logt wie wat wanneer deed, en herinneringen als je aan de beurt bent. | Gericht op studentenhuizen. Advertenties bij afvinken, en gebruikers melden verschuivende taakdagen. | *Om de beurt* (wie het laatst deed, geeft de beurt door) en een historie per klus. |
| **OurHome** | Punten en beloningen voor kinderen, plus een gezinsagenda. | Minder nuttig voor stellen. Een bug waarbij de rotatie vastloopt als een kind overslaat. | Rollen (volwassene/kind) als voorbereiding op een latere kinderlaag. Onze rotatie hangt aan wie het werkelijk deed, dus overslaan blokkeert niets. |
| **Donetick** (open source) | Self-hosted, adaptieve planning, invoer in gewone taal. | Meer een takenbeheerder dan een huishoud-app. Functioneel ontwerp. | Self-hosted en zonder account, met eigen data op je eigen Mac mini. |
| **ReDo Loop / Complete / Choreissimo** | Bieden *relaxed* (na afvinken) en *fixed* (vaste data) naast elkaar. | Geen kamers, gezin of statistieken. | Precies jouw twee modi, met een duidelijke uitleg in de editor: **Vanaf laatst gedaan** vs. **Vaste dag**. |

Bronnen: App Store-pagina's en reviews (Apartment Therapy, MobileSyrup, Common Sense Media, Cubby), vergelijkingsblogs uit 2026 (onehaus, tidywell, homsy en alpacto; let op: vaak geschreven door concurrenten), Donetick-README, en een DEV-artikel over planning die vanaf voltooiing telt.

### Conclusie

Geen enkele app combineert **(1)** beide planningsmodi, **(2)** kamer-, verdieping- én huisniveau, **(3)** echte toewijzing en rotatie met logging van wie het deed, **(4)** een historische agenda, en **(5)** een rustig, iOS-eigen ontwerp zonder advertenties of abonnement. Dat is het gat dat Thuis vult.

## Ontwerpprincipes

1. **Vandaag eerst.** Het openingsscherm beantwoordt in één blik: *wat moet ik vandaag doen?* Er is een voortgangsring, dan te laat, vandaag, morgen en later deze week. Gedane klussen klappen in.
2. **Afvinken moet een fijn moment zijn.** Het vinkje wordt getekend in de kleur van wie het deed, met een haptische tik (iOS 18-switch-truc) en confetti als alles voor vandaag af is. Overal is er een *ongedaan maken*. Vegen werkt ook, maar er is altijd een zichtbare knop (vegen alleen is slecht vindbaar).
3. **Kleur heeft betekenis.**
   - Kamers hebben een eigen kleur (identiteit).
   - Personen hebben een eigen kleur. Dat palet is getest op kleurenblindheid (CVD ΔE ≥ 8) in licht én donker.
   - Statuskleuren zijn gereserveerd: groen = fris, oker = binnenkort/vandaag, rood = *te laat*. Ze staan nooit zonder tekstlabel.
4. **Onboarding onder de minuut.** Vier stappen (wie, indeling, klusjes, wie ben jij) met verstandige standaarden. De eerste keer van elke klus wordt over de komende periode gespreid, zodat je niet op dag één twintig dingen moet doen. Dit is een les uit Sweepy ("overweldigend") en de Daily.dew-casestudy (te lange onboarding).
5. **Vertel wat er gaat gebeuren.** De editor toont live de komende datums ("Komende keren: di 15 dec · di 5 jan · di 26 jan"), en elke planningssoort heeft een uitleg van één zin.
6. **Samen, geen scorebord.** Gamification is coöperatief: een gezamenlijke weekvoortgang en een samen-reeks (dagen op rij dat iemand in huis iets deed). Hoeveel de een deed ten opzichte van de ander staat nergens in de standaardweergave. Het staat achter de schakelaar *Per persoon* in Agenda en Inzicht, die bij een nieuwe sessie weer uit staat. Punten en beloningen voor kinderen kunnen later als extra laag.
7. **Native gevoel in een web-app.** Grote titels die bij scrollen een compacte balk tonen, een tabbalk met blur, sheets die je naar beneden kunt vegen, safe areas, SF Pro Rounded voor koppen, en een eigen donker thema (geen automatische inversie).

## Planningslogica in het kort

- **Vanaf laatst gedaan**: `volgende = laatst gedaan + interval` (uitstellen schuift die datum op). Wordt het later dan dat, dan is de klus *te laat*: zichtbaar, maar zonder drama.
- **Vaste dag**: de geplande data volgen uit het anker (de eerste keer) plus het ritme: elke N dagen, elke N weken op bepaalde weekdagen, of elke N maanden op dezelfde datum of n-de weekdag. De eerste geplande datum vanaf vandaag die nog niet is afgehandeld, is "de volgende keer". Een datum in het verleden zonder afvinken is *gemist*: die wordt kort getoond (met "toch gedaan") maar telt niet als te laat.
- **Om de beurt**: de volgende in de lijst na wie het laatst echt afvinkte.

Alle logica staat in `shared/schedule.ts` en is getest in `tests/schedule.test.ts`, met jouw voorbeelden: kliko elke 3 weken op dinsdag, en wc elke 3 weken vanaf het moment dat het gedaan is.

## Ideeën voor later

- Kinderlaag: eenvoudige weergave, punten en beloningen, en ouders die keuren.
- Widgets en Siri-snelkoppelingen (zou een native schil vragen).
- Afvalkalender automatisch ophalen (mijnafvalwijzer).
- Vakantiemodus: alles X dagen pauzeren.
