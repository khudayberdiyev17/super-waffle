/**
 * The battle itself. The page runs it while the pupil plays, and the server runs this same file again
 * with the recorded drops to decide the result. So it must give the same answer everywhere: no random
 * numbers, no clock, and only + - * / and sqrt, which every engine rounds alike.
 *
 * Nothing is destroyed: a building whose strength runs out is "tired" and rests until the battle ends.
 */
export const SIZE = 18;
/** Width of the strip around the base where units may be dropped. */
export const EDGE = 3;
export const TICKS = 10; // per second
export const LIMIT = 120 * TICKS;
const W = SIZE + EDGE * 2;

export const UNITS = {
  batir: { name: "Botir", about: "Yaqindan urishadi, chidamli.", space: 1, gold: 12, unlock: 1, hp: 75, hit: 12, range: 0.7, speed: 0.17, wall: 1 },
  archer: { name: "Kamonchi", about: "Devor ortidan ham otadi, lekin nozik.", space: 1, gold: 16, unlock: 2, hp: 42, hit: 11, range: 3.2, speed: 0.17, wall: 1 },
  ram: { name: "Qo‘chqor", about: "Devorni tez yorib o‘tadi.", space: 4, gold: 50, unlock: 3, hp: 360, hit: 34, range: 0.8, speed: 0.15, wall: 6 },
};
/** Army places by camp level. */
export const CAMP = [8, 11, 15, 20, 28, 38];
/** Strength by level. Everything not listed uses "other". */
const HP = { castle: [420, 720, 1100, 1600, 2250, 3000], tower: [230, 360, 540, 780, 1080, 1450], wall: [70, 130, 230, 370, 560, 800], other: [170, 270, 400, 580, 800, 1080] };
const GUARD = { castle: { hit: [14, 19, 23, 26, 29, 31], range: 5 }, tower: { hit: [26, 36, 40, 45, 49, 54], range: 5.5 } };
const grow = (level) => 1 + 0.24 * (level - 1);
export const unitGold = (kind, level) => Math.round(UNITS[kind].gold * [0.6, 0.9, 1.4, 2.2, 3.5, 5][level - 1]);
export const inEdge = (x, y) => x >= -EDGE && y >= -EDGE && x < SIZE + EDGE && y < SIZE + EDGE && !(x >= 0 && y >= 0 && x < SIZE && y < SIZE);

/** buildings: [{ kind, x, y, size, level }]; army: { batir: 5, … }; level: the attacker's camp level. */
export function start(buildings, army, level) {
  const bs = buildings.filter((b) => b.level > 0).map((b, i) => {
    const hp = (HP[b.kind] ?? HP.other)[b.level - 1];
    return { ...b, i, hp, max: hp, down: false, cool: (i * 3) % TICKS };
  });
  const b = { tick: 0, bs, units: [], left: { ...army }, level, version: 0, fields: new Map(), events: [], over: false, tiles: null };
  tiles(b);
  return b;
}
const at = (x, y) => (Math.floor(x) + EDGE) * W + Math.floor(y) + EDGE;
function tiles(b) {
  b.tiles = new Int16Array(W * W).fill(-1);
  for (const s of b.bs) if (!s.down) for (let x = s.x; x < s.x + s.size; x++) for (let y = s.y; y < s.y + s.size; y++) b.tiles[at(x, y)] = s.i;
}

export function drop(b, kind, x, y) {
  if (b.over || !(b.left[kind] > 0) || !inEdge(x, y)) return false;
  b.left[kind]--;
  const hp = UNITS[kind].hp * grow(b.level);
  b.units.push({ kind, x, y, hp, max: hp, cool: 0, target: -1, away: false, n: b.units.length });
  return true;
}

/** Distance from a point to the nearest side of a building. */
function reach(u, s) {
  const dx = u.x < s.x ? s.x - u.x : u.x > s.x + s.size ? u.x - s.x - s.size : 0;
  const dy = u.y < s.y ? s.y - u.y : u.y > s.y + s.size ? u.y - s.y - s.size : 0;
  return Math.sqrt(dx * dx + dy * dy);
}
/** Walking cost from every tile to one building. Walls and other buildings can be passed, at a price. */
function field(b, target, ram) {
  const key = target * 2 + (ram ? 1 : 0);
  const old = b.fields.get(key);
  if (old) return old;
  const cost = new Int32Array(W * W).fill(1e9), s = b.bs[target];
  // Buckets by cost: every step costs a whole number, so this is a plain and fast Dijkstra.
  const buckets = [];
  const put = (i, c) => {
    if (c >= cost[i]) return;
    cost[i] = c;
    (buckets[c] ??= []).push(i);
  };
  for (let x = s.x; x < s.x + s.size; x++) for (let y = s.y; y < s.y + s.size; y++) put(at(x, y), 0);
  for (let c = 0; c < buckets.length; c++) {
    const list = buckets[c];
    if (!list) continue;
    for (let k = 0; k < list.length; k++) {
      const i = list[k];
      if (cost[i] !== c) continue;
      const x = Math.floor(i / W), y = i % W, on = b.tiles[i];
      const leave = on < 0 || on === target ? 0 : b.bs[on].kind === "wall" ? (ram ? 12 : 55) : 90;
      for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
        const nx = x + dx, ny = y + dy;
        if ((!dx && !dy) || nx < 0 || ny < 0 || nx >= W || ny >= W) continue;
        // No squeezing diagonally between two occupied tiles.
        if (dx && dy && (b.tiles[nx * W + y] >= 0 || b.tiles[x * W + ny] >= 0)) continue;
        put(nx * W + ny, c + leave + (dx && dy ? 14 : 10));
      }
    }
  }
  b.fields.set(key, cost);
  return cost;
}
function hurt(b, s, n) {
  s.hp -= n;
  if (s.hp > 0 || s.down) return;
  s.hp = 0;
  s.down = true;
  b.version++;
  b.fields.clear();
  tiles(b);
  b.events.push({ down: s });
}

/** One tenth of a second. b.events tells the page what to draw. */
export function step(b) {
  if (b.over) return;
  b.events = [];
  for (const u of b.units) {
    if (u.away) continue;
    const k = UNITS[u.kind];
    if (u.cool > 0) u.cool--;
    if (u.target < 0 || b.bs[u.target].down) {
      let best = 1e9;
      u.target = -1;
      for (const s of b.bs) {
        if (s.down || s.kind === "wall") continue;
        const d = reach(u, s);
        if (d < best) [best, u.target] = [d, s.i];
      }
      if (u.target < 0) break;
    }
    let foe = b.bs[u.target];
    if (reach(u, foe) > k.range) {
      const cost = field(b, u.target, u.kind === "ram"), here = at(u.x, u.y), x = Math.floor(here / W), y = here % W;
      let best = 1e9, to = here;
      for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
        const nx = x + dx, ny = y + dy;
        if ((!dx && !dy) || nx < 0 || ny < 0 || nx >= W || ny >= W) continue;
        if (dx && dy && (b.tiles[nx * W + y] >= 0 || b.tiles[x * W + ny] >= 0)) continue;
        const i = nx * W + ny, on = b.tiles[i];
        const c = cost[i] + (dx && dy ? 14 : 10) + (on < 0 || on === u.target ? 0 : b.bs[on].kind === "wall" ? (u.kind === "ram" ? 12 : 55) : 90);
        if (c < best) [best, to] = [c, i];
      }
      const on = b.tiles[to];
      if (on >= 0 && on !== u.target && b.tiles[here] !== on) foe = b.bs[on];
      else {
        const tx = Math.floor(to / W) - EDGE + 0.5, ty = (to % W) - EDGE + 0.5, dx = tx - u.x, dy = ty - u.y, d = Math.sqrt(dx * dx + dy * dy);
        if (d > 0) {
          const s = d < k.speed ? 1 : k.speed / d;
          u.x += dx * s;
          u.y += dy * s;
        }
        continue;
      }
      if (reach(u, foe) > k.range) {
        // Step up to the obstacle first.
        const cx = foe.x + foe.size / 2 - u.x, cy = foe.y + foe.size / 2 - u.y, d = Math.sqrt(cx * cx + cy * cy);
        u.x += (cx / d) * k.speed;
        u.y += (cy / d) * k.speed;
        continue;
      }
    }
    if (u.cool > 0) continue;
    u.cool = TICKS;
    b.events.push({ hit: u, foe });
    hurt(b, foe, k.hit * grow(b.level) * (foe.kind === "wall" ? k.wall : 1));
  }
  for (const s of b.bs) {
    const g = GUARD[s.kind];
    if (!g || s.down) continue;
    if (s.cool > 0) {
      s.cool--;
      continue;
    }
    let near = null, best = g.range + s.size / 2;
    const cx = s.x + s.size / 2, cy = s.y + s.size / 2;
    for (const u of b.units) {
      if (u.away) continue;
      const dx = u.x - cx, dy = u.y - cy, d = Math.sqrt(dx * dx + dy * dy);
      if (d < best) [best, near] = [d, u];
    }
    if (!near) continue;
    s.cool = TICKS - 1;
    near.hp -= g.hit[s.level - 1];
    b.events.push({ shot: s, unit: near });
    if (near.hp <= 0) near.away = true;
  }
  b.tick++;
  const waiting = Object.values(b.left).some((n) => n > 0);
  if (b.tick >= LIMIT || b.bs.every((s) => s.down || s.kind === "wall") || (!waiting && b.units.every((u) => u.away))) b.over = true;
}

export function score(b) {
  const list = b.bs.filter((s) => s.kind !== "wall"), down = list.filter((s) => s.down).length;
  const percent = list.length ? Math.floor((down * 100) / list.length) : 0;
  const stars = (percent >= 50 ? 1 : 0) + (list.some((s) => s.kind === "castle" && s.down) ? 1 : 0) + (percent === 100 ? 1 : 0);
  return { percent, stars };
}

/** Runs a recorded battle. drops: [[tick, kind, x, y]] in order; end: the tick at which the pupil stopped. */
export function replay(buildings, army, level, drops, end) {
  const b = start(buildings, army, level);
  let i = 0;
  while (!b.over && b.tick < end) {
    while (i < drops.length && drops[i][0] <= b.tick) {
      if (!drop(b, drops[i][1], drops[i][2], drops[i][3])) return null;
      i++;
    }
    step(b);
  }
  return i < drops.length ? null : { ...score(b), left: b.left, tick: b.tick };
}
