/** Builders of a base: the busy ones hammer at a building site, the others stroll around. */
export function createFolk(world, { calm = false } = {}) {
  const grid = world.grid;
  let list = [], folk = [], taken = new Set();
  const key = (x, y) => x * grid + y, free = (x, y) => x >= 0 && y >= 0 && x < grid && y < grid && !taken.has(key(x, y));
  /** Shortest way over free tiles, or nothing. */
  function path(from, to) {
    const prev = new Map([[key(...from), null]]), queue = [from];
    for (let i = 0; i < queue.length; i++) {
      const [x, y] = queue[i];
      if (x === to[0] && y === to[1]) break;
      for (const [dx, dy] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) if (free(x + dx, y + dy) && !prev.has(key(x + dx, y + dy))) { prev.set(key(x + dx, y + dy), [x, y]); queue.push([x + dx, y + dy]); }
    }
    const way = [];
    for (let at = prev.has(key(...to)) ? to : null; at; at = prev.get(key(...at))) way.unshift(at);
    return way;
  }
  function spot(near) {
    for (let i = 0; i < 60; i++) {
      const c = near ?? { x: grid / 2 - 1, y: grid / 2 - 1, size: 2 }, wide = near ? 1 : 5;
      const p = [c.x - wide + Math.floor(Math.random() * (c.size + wide * 2)), c.y - wide + Math.floor(Math.random() * (c.size + wide * 2))];
      if (free(...p)) return p;
    }
    return null;
  }
  function clear() {
    folk.forEach((w) => world.removePerson(w.id));
    folk = [];
  }
  /** count: builders in all. */
  function set(buildings, count) {
    list = buildings;
    taken = new Set();
    for (const b of list) for (let x = b.x; x < b.x + b.size; x++) for (let y = b.y; y < b.y + b.size; y++) taken.add(key(x, y));
    const sites = list.filter((b) => b.busy);
    while (folk.length > count) world.removePerson(folk.pop().id);
    while (folk.length < count) {
      const i = folk.length, at = spot(sites[i]) ?? spot();
      if (!at) return;
      const id = "folk" + i;
      folk.push({ id, p: world.person(id, "builder"), x: at[0] + 0.5, y: at[1] + 0.5, way: [], rest: i * 1.3, site: null });
    }
    folk.forEach((w, i) => {
      if (w.site?.id !== sites[i]?.id) { w.way = []; w.rest = 0; }
      w.site = sites[i] ?? null;
      if (!free(Math.floor(w.x), Math.floor(w.y))) { const at = spot(w.site) ?? spot(); if (at) [w.x, w.y, w.way] = [at[0] + 0.5, at[1] + 0.5, []]; }
    });
  }
  const beside = (w, s) => w.x > s.x - 1 && w.y > s.y - 1 && w.x < s.x + s.size + 1 && w.y < s.y + s.size + 1;
  function step(dt) {
    for (const w of folk) {
      if (w.site && beside(w, w.site)) {
        const s = w.site;
        w.p.play("1H_Melee_Attack_Chop", { speed: 0.8 });
        w.p.to(w.x, w.y, Math.atan2(s.x + s.size / 2 - w.x, s.y + s.size / 2 - w.y));
        continue;
      }
      if (calm || (w.rest -= dt) > 0) {
        if (w.p.now !== "Interact") w.p.play("Idle");
        w.p.to(w.x, w.y, w.face);
        continue;
      }
      if (!w.way.length) {
        const to = spot(w.site);
        w.way = to ? path([Math.floor(w.x), Math.floor(w.y)], to) : [];
        if (w.way.length < 2) { w.way = []; w.rest = 0.5; w.p.play("Idle"); w.p.to(w.x, w.y, w.face); continue; }
      }
      const [tx, ty] = w.way[0], dx = tx + 0.5 - w.x, dy = ty + 0.5 - w.y, d = Math.hypot(dx, dy), s = dt * (w.site ? 1.9 : 1.05);
      if (d <= s) {
        [w.x, w.y] = [tx + 0.5, ty + 0.5];
        w.way.shift();
        if (!w.way.length && !w.site) { w.rest = 1.5 + Math.random() * 3; w.p.play(Math.random() < 0.6 ? "Interact" : "Idle"); }
        continue;
      }
      w.x += (dx / d) * s;
      w.y += (dy / d) * s;
      w.face = Math.atan2(dx, dy);
      w.p.play(w.site ? "Running_A" : "Walking_A", { speed: 1.1 });
      w.p.to(w.x, w.y, w.face);
    }
  }
  return { set, step, clear };
}
