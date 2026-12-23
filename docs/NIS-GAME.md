# NIS GAME: design notes

Status: not built. The coin system (`apps/api/src/coins.ts`) is built and is the only link the game needs.

## Look

- An original game with its own name, characters, buildings and map. It borrows the genre (build a base,
  attack other bases), not the art, names or screens of Clash of Clans.
- Simple, flat, toy-like fortresses made of clay and wood blocks. Uzbek feeling comes from colour and
  ornament (turquoise, sand, ikat patterns), never from a recognisable monument. Children must not be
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
- Game gold to school coin: once a month, 5% of what was collected in that month, with a fixed cap set by
  the administrator. The cap matters more than the percentage: production grows with base level, and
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

- A canvas game served as a page, opened in the browser and in the app through a WebView.
- The server owns the state: production is computed from timestamps, battles are simulated on the server
  from the attacker's moves. The client only draws.
- Transfers to and from the game are ordinary `CoinEntry` rows with their own `source` values.
