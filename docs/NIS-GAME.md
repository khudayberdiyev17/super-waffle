# NIS GAME: design notes

Status: built. The base, mines, builders, walls, coin exchange and limits (stage 2), and attacks, matching,
shields, leagues and monthly seasons (stage 3).

- Rules and numbers: `apps/api/src/game.ts` (building table `KINDS`, limits, access token).
- Page: `apps/web/public/game/`, served at `/game/` on every host. `scene.js` is the 3D world (models, camera, people,
  battle effects) and knows no rules; `folk.js` walks the builders; `game.js` and `war.js` are the screens. The
  dashboard's base viewer (`apps/web/src/school/Game.tsx`) uses `scene.js` and `folk.js` too.
- Entry: the pupil's "NIS GAME" menu item in the app and the dashboard. The page has its own 3-hour token, valid
  only for the game routes. It opens in the phone's browser, so no new APK is needed.
- Settings: Coin > NIS GAME, which also lists every pupil's coins, progress and activity and shows their base. A pupil's game is closed from the first to the last lesson of the day
  and outside the opening hours (07:00 to 22:00 by default).

## Attacks

- `apps/web/public/game/battle.js` is the battle. The page plays it and the server (`game-battle.ts`) runs the same
  file again with the recorded drops; only the server's result counts. Keep it free of random numbers, clocks and
  functions other than + - * / and sqrt, or a fair victory could be refused.
- Steps: `rival` (found, free, valid for 5 minutes), `attack` (army paid, clock starts), `finish` (drops and end).
  A battle not reported within 5 minutes is a defeat. Units that were not dropped are refunded.
- Rivals: castle level within one, preferring the same level; not shielded, not playing now, seen within 21 days,
  and not attacked by the same pupil in the last 24 hours. If there is none, a generated practice base.
- Others see a fortress name ("Lochin 27"), never the pupil's name, so a quarrel in the game stays in the game.
  There is no revenge button for the same reason.
- Loot: at most 40% of what waits in the mines and 15% of the treasury, capped by castle level, times the percent
  reached; half against a weaker castle. Loot is moved, not created, and does not count towards the monthly share.
- Shields: 48 hours for a new base, 12 after a lost defence, 3 after a held one. Attacking a pupil ends one's own.
- A season is a calendar month: trophies start from zero, and last month's place or league pays coins once.

## Look

- An original game with its own name, characters, buildings and map. It borrows the genre (build a base,
  attack other bases), not the art, names or screens of Clash of Clans.
- Bright toy-like 3D fortresses. An own base has blue roofs, a rival's has red ones. Never a recognisable monument. Children must not be
  asked to destroy Registan, Ichan-Qala or anything that looks like them.
- An attack does not ruin a building. Defences are "tired" and recover, so the picture is a contest and
  not destruction.

## Two currencies

| | School coin | Game gold |
| --- | --- | --- |
| Earned by | marks, attendance, conduct, tuition on time, teachers | buildings in the game, attacks |
| Spent on | gifts, or donated to the game | building, upgrades, walls |
| Can be lost in an attack | never | part of what is unprotected |

- School coin to game gold: any time, one way.
- Game gold to school coin: once a month, 5% of what was collected in the previous month, at the same exchange
  rate and with a fixed cap set by the administrator. The cap matters more than the percentage: production grows with base level, and
  without a cap playing would pay better than studying.
- The strongest upgrades need school coins, so good study makes a stronger base than long play.

## Psychology

- Loss is small and visible: an attack takes a limited share of unprotected gold, then a shield follows.
- Opponents are matched by base level. Attacking a much weaker base pays almost nothing.
- Several leagues, so most pupils can win something. No public list of the weakest.
- No play during lessons (the timetable is known) or at night, and a daily time limit.
- No purchases with real money, no random paid boxes. Tuition coins reward the family's punctuality; a
  pupil whose family pays late must still be able to compete, so this source stays small.
- A streak is not broken by an excused absence.

## Technical outline

- Models: KayKit "Adventurers" and "Medieval Hexagon" by Kay Lousberg, CC0 (`models/LICENSE.txt`). They were packed by
  `scripts/pack-game-models.py`; to add a building part, name it in `TOWN` there, run it on the unpacked packs and
  use it in `LOOK` in `scene.js`. The ram is our own, built in code in `scene.js`.
- `three.js` is a bundle of three 0.188.0 (MIT) with only the classes `scene.js` uses. The page's security policy
  allows no inline scripts and no `blob:` images, which is why textures are separate PNG files.
- A device that cannot keep up loses the shadows and some sharpness by itself (`edunis.game.lite` in localStorage).
  WebGL 2 is required.
- A WebGL game served as a page and opened in the browser. A WebView inside the app would need a new APK.
- The server owns the state: production is computed from timestamps, battles are simulated on the server
  from the attacker's moves. The client only draws.
- Transfers to and from the game are ordinary `CoinEntry` rows with their own `source` values.
