/** The part of NIS GAME battles that needs no database: the shared simulation, practice bases and numbers. */
import { existsSync } from "node:fs";
import { join } from "node:path";

export type Placed = { kind: string; x: number; y: number; size: number; level: number };
export type Drop = [tick: number, kind: string, x: number, y: number];
type Lib = {
  UNITS: Record<string, { name: string; space: number; unlock: number }>;
  CAMP: number[];
  TICKS: number;
  LIMIT: number;
  unitGold(kind: string, level: number): number;
  replay(buildings: Placed[], army: Record<string, number>, level: number, drops: Drop[], end: number): { percent: number; stars: number; left: Record<string, number>; tick: number } | null;
};
// The page and the server must run the very same file, or a fair victory could be refused.
const built = process.env.WEB_DIST ? join(process.env.WEB_DIST, "game", "battle.js") : "";
// eslint-disable-next-line @typescript-eslint/no-require-imports
export const battle: Lib = require(built && existsSync(built) ? built : join(__dirname, "../../web/public/game/battle.js"));

export const LEAGUES = [
  { name: "Bronza", from: 0, share: 0 },
  { name: "Kumush", from: 150, share: 0.1 },
  { name: "Oltin", from: 400, share: 0.25 },
  { name: "Olmos", from: 900, share: 0.5 },
];
export const leagueOf = (trophies: number) => LEAGUES.filter((l) => trophies >= l.from).length - 1;
/** Coins at the end of a season: the league's share of the first prize, or the prize for a top place. */
export const seasonCoins = (first: number, place: number, trophies: number) =>
  trophies < 1 ? 0 : Math.max(Math.round(first * ([1, 0.7, 0.5][place - 1] ?? 0)), Math.round(first * LEAGUES[leagueOf(trophies)].share));

/** Most gold one attack can take, by the defender's castle level. */
export const LOOT_CAP = [400, 800, 1600, 3000, 5000, 8000];
export const PRACTICE_LOOT = [200, 400, 800, 1500, 2600, 4000];

/** Fortress names shown to others. A pupil's own name never is: a quarrel in the game must stay in the game. */
const NICKS = ["Lochin", "Burgut", "Arslon", "Yo‘lbars", "Chaqmoq", "Bahor", "Quyosh", "Tulpor", "Sarbon", "Dovon", "Ziyo", "Qoplon", "Shamol", "Yulduz", "Buloq", "Marvarid", "Humo", "Zafar", "Anor", "Chinor"];
export const newNick = () => `${NICKS[Math.floor(Math.random() * NICKS.length)]} ${10 + Math.floor(Math.random() * 990)}`;

/** A practice base for when nobody suitable can be attacked. */
export function practiceBase(level: number, counts: Record<string, number[]>, grid: number): Placed[] {
  const list: Placed[] = [{ kind: "castle", x: 7, y: 7, size: 3, level }];
  const free = (x: number, y: number, s: number) => x >= 1 && y >= 1 && x + s < grid && y + s < grid && !list.some((b) => x < b.x + b.size && b.x < x + s && y < b.y + b.size && b.y < y + s);
  const spots = [[5, 5], [10, 10], [10, 5], [5, 10], [7, 4], [7, 11], [4, 7], [11, 7], [3, 3], [12, 12], [12, 3], [3, 12], [7, 13], [13, 7], [2, 7], [7, 2], [13, 10], [10, 13]];
  const [mx, my] = [Math.random() < 0.5, Math.random() < 0.5];
  // Slightly weaker than a finished base of the same level, so a beginner can win.
  const soft = Math.max(1, level - 1);
  for (const kind of ["tower", "vault", "mine", "camp", "hut"])
    // No tower at the first level: the first battle should be won.
    for (let i = kind === "tower" && level === 1 ? 1 : 0; i < counts[kind][level - 1]; i++) {
      const at = spots.map(([x, y]) => [mx ? 15 - x : x, my ? 15 - y : y]).find(([x, y]) => free(x, y, 2));
      if (at) list.push({ kind, x: at[0], y: at[1], size: 2, level: kind === "hut" ? 1 : i % 2 ? soft : level });
    }
  let walls = counts.wall[level - 1];
  const [a, b] = level < 3 ? [5, 11] : level < 5 ? [3, 13] : [1, 15];
  for (let i = a; i <= b; i++) for (const [x, y] of [[i, a], [i, b], [a, i], [b, i]]) if (walls && free(x, y, 1)) (list.push({ kind: "wall", x, y, size: 1, level: soft }), walls--);
  return list;
}
