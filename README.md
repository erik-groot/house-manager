# Thuis 🏡

Samen het huis op orde. Een web-app voor het hele gezin om terugkerende huishoudelijke klusjes te plannen, af te vinken en bij te houden. Hij draait op je eigen Mac mini en is via Tailscale bereikbaar.

- **Twee soorten planning**
  - **Vaste dag**: hangt aan de kalender. Bijvoorbeeld *restafval elke 3 weken op dinsdag*. Mis je hem, dan is hij gemist en blijft de volgende keer gewoon staan. Je kunt hem wel vooraf afvinken (de avond ervoor buitenzetten telt voor dinsdag).
  - **Vanaf laatst gedaan**: de teller begint opnieuw zodra je afvinkt. Bijvoorbeeld *wc elke 3 weken*: een dag later is niet erg, en de volgende keer is 3 weken na het moment dat het echt gedaan is.
- **Standaard of eigen frequenties**: elke dag, week, om de week, elke 3 weken, maandelijks, per kwartaal, half jaar, jaar of iets eigens ("elke 10 dagen", "elke 2e dinsdag van de maand").
- **Plek**: per kamer, per verdieping of voor het hele huis.
- **Toewijzen**: iedereen, één of meer personen, of *om de beurt*. Bij afvinken wordt gelogd wie het deed, en je kunt ook afvinken namens iemand anders.
- **Meldingen** (web push): een dag- of weekoverzicht per persoon, en per klus een eigen herinnering (op de dag zelf of de dag ervoor, met een eigen tijd).
- **Samen, niet tegen elkaar**: gamification is coöperatief. Er is een gezamenlijke weekvoortgang ("18 gedaan, nog 6 te gaan") en een samen-reeks. De standaardweergaven gaan over de klussen; wie wat deed staat achter de schakelaar **Per persoon** in Agenda en Inzicht.
- **Agenda**: een maandkalender met wat wanneer gedaan is, wat gepland staat en wat gemist is.
- **Inzicht**: activiteit per dag of maand, meest gedane klussen, per kamer, vaste klussen op tijd. Met *Per persoon* zie je ook wie wat deed (gewogen naar moeite), reeksen en specialisten.
- **Huis-versheid**: per kamer zie je hoe fris het is, geïnspireerd op Tody.
- **Live sync**: vinkt de een iets af, dan ziet de ander het direct.
- **Licht en donker**, Nederlands, ontworpen voor de iPhone (safe areas, swipe om af te vinken, haptics, sheets).

## Installeren op de Mac mini

Vereisten: Node.js 20 of nieuwer (`brew install node`) en Tailscale met MagicDNS en HTTPS-certificaten aan.

```bash
git clone https://github.com/erik-groot/house-manager.git
cd house-manager
./scripts/install-macos.sh
```

Het script:

1. installeert de afhankelijkheden en bouwt de frontend;
2. maakt een launchd-dienst (`nl.thuis.house-manager`) die bij het opstarten start en bij een crash herstart;
3. zet `tailscale serve` op **poort 8443**, zodat het niet botst met andere apps op 443. Wil je een andere poort, gebruik dan `HTTPS_PORT=443 ./scripts/install-macos.sh`;
4. toont de link, bijvoorbeeld `https://mac-mini.jouw-tailnet.ts.net:8443`.

Bijwerken doe je met `./scripts/update-macos.sh`. Het logboek staat in `~/Library/Logs/thuis.log`.

Alle gegevens staan in één SQLite-bestand in `data/`. Elke dag wordt er een back-up gemaakt in `data/backups/`; de laatste 14 worden bewaard. Via *Instellingen → Back-up downloaden* krijg je een JSON-export.

## Op de iPhone

1. Zet Tailscale aan en open de link in **Safari**.
2. Tik op **Deel ↑ → Zet op beginscherm**.
3. Open Thuis vanaf het beginscherm, kies wie je bent en zet bij **Instellingen → Meldingen** de meldingen aan.

Doe dit op elke telefoon (die van jou, je partner, de kinderen). Meldingen komen via Apple binnen, dus ook als Tailscale op dat moment uit staat. Voor het openen van de app moet Tailscale wel aan staan.

## Ontwikkelen

```bash
npm install
npm run dev        # API op :4321 + Vite op :5173 (met proxy)
npm test           # planningslogica (vitest)
npm run typecheck
```

### Opbouw

```
shared/      Domeinlogica, gedeeld door server en app
  schedule.ts  Vaste vs. flexibele planning, versheid, om-de-beurt
  describe.ts  Nederlandse labels ("Elke 3 weken op dinsdag")
  templates.ts Kamers en standaardklussen
server/      Fastify + SQLite (better-sqlite3)
  index.ts     REST-API, live updates via Server-Sent Events, statische frontend
  scheduler.ts Dag-/weekoverzichten en herinneringen per klus, dagelijkse back-up
  push.ts      Web push (VAPID-sleutels worden automatisch aangemaakt)
src/         React-app (Vite, motion, lucide)
  screens/     Vandaag, Huis, Agenda, Inzicht, klusdetail/-editor, instellingen, onboarding
public/      PWA-manifest, service worker, iconen
scripts/     Installatie op macOS, iconen genereren
docs/        Marktonderzoek en ontwerpkeuzes
```

Er is geen login. De app is alleen bereikbaar binnen je tailnet, en elke telefoon onthoudt wie je bent.

Zie [docs/onderzoek-en-ontwerp.md](docs/onderzoek-en-ontwerp.md) voor het marktonderzoek en de ontwerpkeuzes.
