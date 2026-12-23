/** NIS GAME page: draws the base and sends taps to the server, which decides everything. */
import { TH, TW, drawBuilding, ground, iso, person, scaffold } from "./art.js";
import { CAMP } from "./battle.js";
import { createWar } from "./war.js";

const $ = (id) => document.getElementById(id);
const cv = $("map"), g = cv.getContext("2d");
const nf = (n) => String(Math.floor(n)).replace(/\B(?=(\d{3})+(?!\d))/g, " ");
const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;

/* ───── session ───── */
if (location.hash.length > 1) {
  sessionStorage.setItem("game", location.hash.slice(1));
  history.replaceState(null, "", location.pathname);
}
const token = sessionStorage.getItem("game");
let S = null, skew = 0, order = [], selected = null, placing = null, busy = false, land = null;
const now = () => Date.now() + skew;

async function call(path, body) {
  let r;
  try {
    r = await fetch("/api/game/" + path, {
      method: body ? "POST" : "GET",
      credentials: "omit",
      headers: { Authorization: "Bearer " + token, ...(body ? { "Content-Type": "application/json" } : {}) },
      body: body && JSON.stringify(body),
    });
  } catch {
    throw Object.assign(new Error("Internet yo‘q. Ulanishni tekshiring."), { status: 0 });
  }
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(typeof d.message === "string" ? d.message : "Xatolik yuz berdi"), { status: r.status });
  return d;
}
function cover(text, { retry = false, exit = true } = {}) {
  $("covertext").textContent = text;
  $("retry").hidden = !retry;
  $("coverexit").hidden = !exit;
  $("cover").hidden = false;
  closeSheet();
}
function failed(e) {
  if (e.status === 401) cover("O‘yinni ilovadagi “NIS GAME” bo‘limidan qayta oching.");
  else if (e.status === 423) void refresh();
  else if (!S) cover(e.message, { retry: true });
  else toast(e.message);
}
let toastTimer;
function toast(text) {
  $("toast").textContent = text;
  $("toast").classList.add("on");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $("toast").classList.remove("on"), 2800);
}
function apply(d) {
  S = d;
  skew = d.now - Date.now();
  land ??= ground(d.grid);
  for (const b of S.buildings) {
    b.size = S.kinds[b.kind].size;
    b.hold = S.kinds[b.kind].hold?.[b.level - 1] ?? 0;
    b.rate = S.kinds[b.kind].rate?.[b.level - 1] ?? 0;
    b.base = b.gold;
  }
  order = depth(S.buildings);
  // A battle that began in time may be finished.
  if (d.lock && !war.active()) cover(d.lock.message);
  else $("cover").hidden = true;
  hud();
  if (selected) {
    selected = S.buildings.find((b) => b.id === selected.id) ?? null;
    if (selected && !placing && !$("sheet").hidden) info(selected);
  }
}
let greeted = false;
async function refresh() {
  if (!token) return cover("O‘yinni ilovadagi “NIS GAME” bo‘limidan oching.");
  try {
    apply(await call("state"));
    if (!greeted) {
      greeted = true;
      void war.hello();
    }
  } catch (e) {
    failed(e);
  }
}
async function send(path, body, done) {
  if (busy) return false;
  busy = true;
  try {
    const d = await call(path, body);
    apply(d);
    if (done) toast(done);
    return d;
  } catch (e) {
    failed(e);
    return false;
  } finally {
    busy = false;
  }
}
/** Back-to-front order: a building is drawn after everything that stands behind it. */
function depth(list) {
  const behind = (a, b) => a.x + a.size <= b.x || a.y + a.size <= b.y;
  const left = [...list].sort((a, b) => a.x + a.y - b.x - b.y), out = [];
  while (left.length) {
    let i = left.findIndex((b) => !left.some((a) => a !== b && behind(a, b) && !behind(b, a)));
    if (i < 0) i = 0;
    out.push(...left.splice(i, 1));
  }
  return out;
}

/* ───── numbers at the top ───── */
function left(ms) {
  const s = Math.max(0, Math.ceil(ms / 1000)), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60);
  return h ? `${h} soat${m ? ` ${m} daq` : ""}` : m ? `${m} daq${s % 60 ? ` ${s % 60} s` : ""}` : `${s} s`;
}
const minutes = (m) => (m ? left(m * 60000) : "darhol");
function hud() {
  $("gold").textContent = nf(S.gold);
  $("cap").textContent = "/ " + nf(S.capacity);
  $("goldbar").style.width = Math.min(100, (S.gold / S.capacity) * 100) + "%";
  $("coins").textContent = nf(S.coins);
  $("builders").textContent = `${S.builders.total - S.builders.busy}/${S.builders.total}`;
  $("builders").parentElement.title = "Bo‘sh ustalar";
  $("trophies").textContent = nf(S.trophies);
  $("dot").hidden = !(S.news.attacks || (S.season.coins > 0 && !S.season.taken));
  $("shield").hidden = !S.shieldUntil;
  if (S.shieldUntil) $("shieldtime").textContent = Math.ceil((S.shieldUntil - now()) / 3600000) + " soat";
  $("time").textContent = Math.ceil(S.secondsLeft / 60) + " daq";
}

/* ───── sheet ───── */
function el(tag, props = {}, ...kids) {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...kids.filter((k) => k != null && k !== false));
  return e;
}
const goldTag = (n) => el("span", { className: "cost" }, el("i", { className: "ico-gold" }), nf(n));
const coinTag = (n) => el("span", { className: "cost" }, el("i", { className: "ico-coin", textContent: "N" }), nf(n));
const row = (name, value) => el("div", { className: "row" }, el("span", { textContent: name }), el("b", {}, value));
function sheet(title, ...kids) {
  $("stitle").textContent = title;
  $("sbody").replaceChildren(...kids.filter(Boolean));
  $("sheet").hidden = false;
  $("actions").hidden = true;
}
function closeSheet() {
  $("sheet").hidden = true;
  $("actions").hidden = !!placing || war.active();
  selected = null;
}
function info(b) {
  const k = S.kinds[b.kind], max = k.levels ?? S.maxLevel, title = max > 1 ? `${k.name}, ${b.level || 1}-daraja` : k.name;
  const rows = [];
  if (b.rate) rows.push(row("Soatiga", goldTag(b.rate)), row("Yig‘ilgan", `${nf(b.gold)} / ${nf(b.hold)}`));
  if (k.space && b.level) rows.push(row("Sig‘imi", goldTag(k.space[b.level - 1])));
  if (b.kind === "camp" && b.level) rows.push(row("Qo‘shin joyi", String(CAMP[b.level - 1])), b.level < S.maxLevel ? row("Keyingi daraja", String(CAMP[b.level])) : "");
  const next = b.level;
  let up = null;
  if (b.busy) rows.push(row(b.level ? "Ko‘tarilmoqda" : "Qurilmoqda", left(b.readyAt - now())));
  else if (next < max) {
    const coins = k.coins?.[next] ?? 0, blocked = b.kind !== "castle" && next >= S.castle;
    if (k.rate) rows.push(row("Keyingi daraja, soatiga", goldTag(k.rate[next])));
    if (k.space) rows.push(row("Keyingi daraja sig‘imi", goldTag(k.space[next])));
    rows.push(row("Qurilish vaqti", minutes(k.minutes[next])));
    up = el("button", { className: "big main", disabled: blocked || S.gold < k.gold[next] || S.coins < coins, onclick: () => void send("upgrade", { id: b.id }, k.minutes[next] ? "Usta ishga tushdi" : "Tayyor") }, blocked ? "Avval qal’ani ko‘taring" : S.gold < k.gold[next] ? "Oltin yetmaydi" : S.coins < coins ? "Coin yetmaydi" : "Ko‘tarish", !blocked && goldTag(k.gold[next]), !blocked && coins > 0 && coinTag(coins));
  } else if (max > 1) rows.push(row("Daraja", "eng yuqori"));
  sheet(title, el("p", { textContent: k.about }), el("div", { className: "rows" }, ...rows), el("div", { className: "btns" }, el("button", { className: "big", textContent: "Ko‘chirish", onclick: () => startPlace(b.kind, b) }), up));
}
function shop() {
  const items = Object.entries(S.kinds).filter(([id]) => id !== "castle").map(([id, k]) => {
    const have = S.buildings.filter((b) => b.kind === id).length, max = k.count[S.castle - 1];
    const coins = id === "hut" ? S.hutCoins[have] ?? 0 : 0, full = have >= max;
    const pic = el("canvas", { width: 144, height: 128 }), p = pic.getContext("2d");
    const f = k.size === 1 ? 1.5 : 1.15;
    p.scale(f, f);
    p.translate(72 / f, (k.size === 1 ? 60 : 52) / f + (k.size === 1 ? 4 : 8));
    drawBuilding(p, id, 0, 0, k.size, 1, 0);
    const more = k.count.findIndex((n) => n > have) + 1;
    return el("button", { className: "item", disabled: full || S.gold < k.gold[0] || S.coins < coins, onclick: () => startPlace(id) }, pic, el("div", {}, el("b", { textContent: k.name }), el("small", { textContent: full ? (more ? `Qal’a ${more}-darajada yana ochiladi` : "Hammasi qurilgan") : k.about }), el("small", { textContent: `${have} / ${max}` })), full ? null : coins ? coinTag(coins) : goldTag(k.gold[0]));
  });
  sheet("Nima quramiz?", ...items);
}
function exchange() {
  const m = S.monthly, room = Math.floor((S.capacity - S.gold) / S.goldPerCoin), most = Math.max(0, Math.min(room, S.coins));
  const input = el("input", { type: "text", inputMode: "numeric", value: String(Math.min(5, most)), ariaLabel: "Nechta coin" });
  const go = el("button", { className: "big main" });
  const show = () => {
    input.value = input.value.replace(/\D/g, "").slice(0, 5);
    const n = Number(input.value);
    go.disabled = n < 1 || n > most;
    go.textContent = n > S.coins ? "Coin yetmaydi" : n > room ? "Xazinaga sig‘maydi" : `${nf(n)} coin → ${nf(n * S.goldPerCoin)} oltin`;
  };
  const step = (d) => el("button", { className: "round", textContent: d > 0 ? "+" : "−", ariaLabel: d > 0 ? "Ko‘paytirish" : "Kamaytirish", onclick: () => { input.value = String(Math.max(0, Math.min(most, Number(input.value) + d))); show(); } });
  input.oninput = show;
  go.onclick = async () => { if (await send("donate", { coins: Number(input.value) }, "Oltin xazinaga tushdi")) exchange(); };
  show();
  sheet(
    "Coin va oltin",
    el("p", { textContent: `Maktabda yig‘ilgan coin oltinga aylanadi. Qaytarib bo‘lmaydi. Sizda ${nf(S.coins)} coin bor.` }),
    el("div", { className: "num" }, step(-5), input, step(5)),
    el("div", { className: "btns" }, go),
    el("h2", { textContent: "Oylik ulush" }),
    el("p", { textContent: `Oyda konlardan yig‘ilgan oltinning 5 foizi keyingi oyda maktab coiniga aylanadi, ko‘pi bilan ${m.cap} coin.` }),
    el("div", { className: "rows" }, row("Shu oyda yig‘ildi", goldTag(m.collected)), row("O‘tgan oyda", goldTag(m.lastCollected))),
    el("div", { className: "btns" }, el("button", { className: "big", disabled: m.taken || m.coins < 1, textContent: m.taken ? "Bu oy olingan" : m.coins ? `${m.coins} coin olish` : "Hozircha yo‘q", onclick: async () => { if (await send("cashout", {}, "Coin hisobingizga tushdi")) exchange(); } })),
  );
}

/* ───── placing ───── */
const free = (kind, x, y, except) => {
  const s = S.kinds[kind].size;
  return x >= 0 && y >= 0 && x + s <= S.grid && y + s <= S.grid && !S.buildings.some((b) => b.id !== except && x < b.x + b.size && b.x < x + s && y < b.y + b.size && b.y < y + s);
};
/** Nearest free place to the middle of the screen, or to the last wall. */
function nearest(kind, cx, cy) {
  let best = null, far = 1e9;
  for (let x = 0; x < S.grid; x++) for (let y = 0; y < S.grid; y++) {
    const d = (x - cx) ** 2 + (y - cy) ** 2;
    if (d < far && free(kind, x, y)) [best, far] = [[x, y], d];
  }
  return best;
}
function startPlace(kind, b, near) {
  closeSheet();
  const mid = near ?? toTile(innerWidth / 2, innerHeight / 2);
  const at = b ? [b.x, b.y] : nearest(kind, ...mid);
  if (!at) return toast("Bo‘sh joy qolmadi");
  placing = { kind, id: b?.id, x: at[0], y: at[1], size: S.kinds[kind].size, level: b ? b.level : 1 };
  $("actions").hidden = true;
  $("place").hidden = false;
  hint();
}
const hint = () => {
  const ok = free(placing.kind, placing.x, placing.y, placing.id);
  $("placehint").textContent = ok ? "Xaritada joyini bosing yoki suring" : "Bu joy band";
  $("yes").disabled = !ok;
};
function stopPlace() {
  placing = null;
  $("place").hidden = true;
  $("actions").hidden = false;
}
$("no").onclick = stopPlace;
$("yes").onclick = async () => {
  const p = placing;
  if (!p) return;
  if (!(await send(p.id ? "move" : "build", p.id ? { id: p.id, x: p.x, y: p.y } : { kind: p.kind, x: p.x, y: p.y }))) return;
  stopPlace();
  // Walls come in rows, so keep going from the last one.
  const k = S.kinds[p.kind];
  if (!p.id && p.kind === "wall" && S.gold >= k.gold[0] && S.buildings.filter((b) => b.kind === "wall").length < k.count[S.castle - 1]) startPlace("wall", null, [p.x + 0.6, p.y + 0.1]);
};
$("shop").onclick = shop;
$("war").onclick = () => { if (S) war.openArmy(); };
$("cup").onclick = () => { if (S && !placing) void war.journal(); };
$("coinbtn").onclick = () => { if (S && !placing) exchange(); };
$("close").onclick = () => (war.fighting() ? $("sbody").querySelector("button.main")?.click() : closeSheet());
$("collect").onclick = () => {
  const n = S.buildings.reduce((s, b) => s + (b.rate ? b.gold : 0), 0);
  if (n < 1) return toast("Konlarda hali oltin yo‘q");
  void send("collect", {}, "Oltin yig‘ildi");
};
$("retry").onclick = () => void refresh();

/* ───── camera and touch ───── */
const cam = { x: 0, y: 0, z: 1 };
let dpr = 1;
function resize() {
  dpr = Math.min(2, devicePixelRatio || 1);
  cv.width = innerWidth * dpr;
  cv.height = innerHeight * dpr;
}
addEventListener("resize", resize);
resize();
cam.z = Math.max(0.55, Math.min(1, innerWidth / 760));
cam.y = 9 * TH;
const toWorld = (sx, sy) => [(sx - innerWidth / 2) / cam.z + cam.x, (sy - innerHeight / 2) / cam.z + cam.y];
function toTile(sx, sy) {
  const [wx, wy] = toWorld(sx, sy), a = wx / (TW / 2), b = wy / (TH / 2);
  return [(a + b) / 2, (b - a) / 2];
}
function zoom(k, sx, sy) {
  const [wx, wy] = toWorld(sx, sy);
  cam.z = Math.max(0.4, Math.min(2.2, cam.z * k));
  const [nx, ny] = toWorld(sx, sy);
  cam.x += wx - nx;
  cam.y += wy - ny;
  clamp();
}
function clamp() {
  const n = S?.grid ?? 18;
  cam.x = Math.max(-n * 28, Math.min(n * 28, cam.x));
  cam.y = Math.max(0, Math.min(n * TH, cam.y));
}
const touches = new Map();
let moved = 0, dragGhost = false, dropping = false, pinch = 0;
cv.addEventListener("pointerdown", (e) => {
  cv.setPointerCapture(e.pointerId);
  touches.set(e.pointerId, [e.clientX, e.clientY]);
  if (touches.size === 1) {
    moved = 0;
    dropping = war.press(e.clientX, e.clientY);
    const [tx, ty] = toTile(e.clientX, e.clientY);
    dragGhost = !!placing && tx >= placing.x - 0.5 && ty >= placing.y - 0.5 && tx < placing.x + placing.size + 0.5 && ty < placing.y + placing.size + 0.5;
  } else {
    dragGhost = dropping = false;
    war.release();
    moved = 99;
    pinch = 0;
  }
});
cv.addEventListener("pointermove", (e) => {
  const p = touches.get(e.pointerId);
  if (!p) return;
  const dx = e.clientX - p[0], dy = e.clientY - p[1];
  touches.set(e.pointerId, [e.clientX, e.clientY]);
  if (touches.size === 2) {
    const [a, b] = [...touches.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]);
    if (pinch) zoom(d / pinch, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
    pinch = d;
    return;
  }
  moved += Math.abs(dx) + Math.abs(dy);
  if (dropping) return war.drag(e.clientX, e.clientY);
  if (dragGhost) return putGhost(e.clientX, e.clientY);
  if (moved < 6) return;
  cam.x -= dx / cam.z;
  cam.y -= dy / cam.z;
  clamp();
});
function putGhost(sx, sy) {
  const [tx, ty] = toTile(sx, sy), h = placing.size / 2, lim = S.grid - placing.size;
  placing.x = Math.max(0, Math.min(lim, Math.round(tx - h)));
  placing.y = Math.max(0, Math.min(lim, Math.round(ty - h)));
  hint();
}
const release = (e) => {
  war.release();
  const was = dropping;
  dropping = false;
  if (!touches.delete(e.pointerId) || was || e.type === "pointercancel" || moved >= 6 || !S || S.lock) return;
  if (war.fighting()) return war.tap(e.clientX, e.clientY);
  if (war.active()) return;
  if (placing) return putGhost(e.clientX, e.clientY);
  const hit = pick(e.clientX, e.clientY);
  if (!hit) return closeSheet();
  if (hit.rate && hit.gold >= Math.max(1, hit.hold * 0.1) && selected !== hit) {
    // A tap on a mine with gold collects it; the panel still opens.
    void send("collect", {}, "Oltin yig‘ildi");
  }
  selected = hit;
  info(hit);
};
cv.addEventListener("pointerup", release);
cv.addEventListener("pointercancel", release);
cv.addEventListener("wheel", (e) => { e.preventDefault(); zoom(e.deltaY < 0 ? 1.12 : 0.89, e.clientX, e.clientY); }, { passive: false });
addEventListener("keydown", (e) => { if (e.key === "Escape" && !war.active()) placing ? stopPlace() : closeSheet(); });
/** The front building under the finger; tall ones can be tapped on their upper part too. */
function pick(sx, sy) {
  const [tx, ty] = toTile(sx, sy);
  const under = S.buildings.find((b) => tx >= b.x && ty >= b.y && tx < b.x + b.size && ty < b.y + b.size);
  if (under) return under;
  const [wx, wy] = toWorld(sx, sy);
  return [...order].reverse().find((b) => {
    const [cx, cy] = iso(b.x + b.size / 2, b.y + b.size / 2), up = { castle: 85, tower: 80, hut: 46, vault: 36, mine: 30, camp: 34, wall: 14 }[b.kind];
    return Math.abs(wx - cx) < b.size * 20 && wy < cy && wy > cy - up;
  });
}

/* ───── drawing ───── */
const walkers = ["#2F7FB8", "#C8452D"].map((c, i) => ({ c, x: 6 + i * 6, y: 12, to: [6 + i * 6, 12], wait: 0 }));
function walk(w, dt) {
  const dx = w.to[0] - w.x, dy = w.to[1] - w.y, d = Math.hypot(dx, dy);
  if (d < 0.05) {
    if ((w.wait -= dt) > 0) return false;
    const x = Math.floor(Math.random() * S.grid), y = Math.floor(Math.random() * S.grid);
    // Along a straight line without buildings, so nobody walks through a wall.
    const clear = Array.from({ length: 21 }, (_, i) => i / 20).every((k) => free("wall", Math.floor(w.x + (x + 0.5 - w.x) * k), Math.floor(w.y + (y + 0.5 - w.y) * k)));
    if (clear) w.to = [x + 0.5, y + 0.5];
    w.wait = 1200;
    return false;
  }
  const s = Math.min(d, dt * 0.0011);
  w.x += (dx / d) * s;
  w.y += (dy / d) * s;
  return true;
}
function bar(x, y, w, part, text) {
  g.fillStyle = "#3B2A1Acc";
  g.beginPath();
  g.roundRect(x - w / 2 - 2, y - 2, w + 4, 11, 5);
  g.fill();
  g.fillStyle = "#5FD08A";
  g.beginPath();
  g.roundRect(x - w / 2, y, Math.max(6, w * part), 7, 3.5);
  g.fill();
  label(text, x, y - 7);
}
function meter(g, x, y, w, part, colour) {
  g.fillStyle = "#3B2A1Acc";
  g.fillRect(x - w / 2 - 1, y - 1, w + 2, 5);
  g.fillStyle = colour;
  g.fillRect(x - w / 2, y, w * Math.max(0, part), 3);
}
function lookAt() {
  cam.z = Math.max(war.active() ? 0.5 : 0.55, Math.min(1, innerWidth / (war.active() ? 1100 : 760)));
  cam.x = 0;
  cam.y = 9 * TH;
}
const war = createWar({ $, el, row, sheet, goldTag, coinTag, nf, toast, call, send, apply, refresh, depth, toTile, closeSheet, meter, label, lookAt, state: () => S, build: (kind) => startPlace(kind) });
function label(text, x, y) {
  g.font = "800 13px 'Segoe UI', Roboto, sans-serif";
  g.textAlign = "center";
  g.lineWidth = 4;
  g.lineJoin = "round";
  g.strokeStyle = "#3B2A1A";
  g.strokeText(text, x, y);
  g.fillStyle = "#fff";
  g.fillText(text, x, y);
}
let last = 0, asked = 0;
function frame(t) {
  requestAnimationFrame(frame);
  if (!S || !land || t - last < 32) return;
  const gone = t - last, dt = Math.min(100, gone);
  last = t;
  const time = calm ? 0 : t, at = now();
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.fillStyle = "#79BCC9";
  g.fillRect(0, 0, innerWidth, innerHeight);
  g.setTransform(cam.z * dpr, 0, 0, cam.z * dpr, (innerWidth / 2 - cam.x * cam.z) * dpr, (innerHeight / 2 - cam.y * cam.z) * dpr);
  g.drawImage(land.cv, land.x, land.y, land.w, land.h);
  if (war.active()) return war.frame(g, dt, time, Math.min(1000, gone));

  if (placing) {
    g.strokeStyle = "#FFFFFF66";
    g.lineWidth = 1;
    for (let i = 0; i <= S.grid; i++) {
      g.beginPath();
      g.moveTo(...iso(i, 0)); g.lineTo(...iso(i, S.grid));
      g.moveTo(...iso(0, i)); g.lineTo(...iso(S.grid, i));
      g.stroke();
    }
  }
  const mark = selected ?? placing;
  if (mark) {
    const ok = !placing || free(placing.kind, placing.x, placing.y, placing.id), s = mark.size;
    g.fillStyle = placing ? (ok ? "#2FBF71AA" : "#E5484DAA") : "#FFFFFF88";
    g.beginPath();
    g.moveTo(...iso(mark.x, mark.y)); g.lineTo(...iso(mark.x + s, mark.y)); g.lineTo(...iso(mark.x + s, mark.y + s)); g.lineTo(...iso(mark.x, mark.y + s));
    g.fill();
  }
  const people = calm ? [] : walkers.map((w) => ({ w, going: walk(w, dt) }));
  const shown = placing?.id ? order.filter((b) => b.id !== placing.id) : order;
  let due = false;
  for (const b of shown) {
    for (const p of people) if (!p.drawn && p.w.x + p.w.y < b.x + b.y + b.size) { p.drawn = true; person(g, p.w.x, p.w.y, p.going ? time : 0, p.w.c); }
    if (b.rate && !b.busy) b.gold = Math.max(b.base, Math.min(b.hold, b.base + (b.rate * (at - S.now)) / 3600000));
    drawBuilding(g, b.kind, b.x, b.y, b.size, b.level, time, b);
    if (b.busy) scaffold(g, b.x, b.y, b.size, time);
    if (b.busy && b.readyAt <= at) due = true;
  }
  for (const p of people) if (!p.drawn) person(g, p.w.x, p.w.y, p.going ? time : 0, p.w.c);
  if (placing) {
    g.globalAlpha = 0.8;
    drawBuilding(g, placing.kind, placing.x, placing.y, placing.size, Math.max(1, placing.level), time);
    g.globalAlpha = 1;
  }
  for (const b of shown) {
    const [cx, cy] = iso(b.x + b.size / 2, b.y + b.size / 2);
    if (b.busy) bar(cx, cy - 62 - b.size * 8, 58, Math.min(1, (at - b.startedAt) / (b.readyAt - b.startedAt)), left(b.readyAt - at));
    else if (b.rate && b.gold >= Math.max(1, b.hold * 0.1)) {
      const y = cy - 58 + Math.sin(time / 380 + b.x) * 3;
      g.fillStyle = b.gold >= b.hold ? "#FFE1DC" : "#FFF8EC";
      g.beginPath();
      g.arc(cx, y, 16, 0, 7);
      g.moveTo(cx - 6, y + 13); g.lineTo(cx, y + 23); g.lineTo(cx + 6, y + 13);
      g.fill();
      g.fillStyle = "#F2A71B";
      g.beginPath();
      g.moveTo(cx - 6, y - 5); g.lineTo(cx + 6, y - 5); g.lineTo(cx + 10, y + 6); g.lineTo(cx - 10, y + 6);
      g.fill();
    }
  }
  // Something was finished: ask the server once, not on every frame.
  if (due && t - asked > 2000) { asked = t; void refresh(); }
}
requestAnimationFrame(frame);

/* ───── clock ───── */
// The server counts play time from these calls, so they stop while the page is hidden.
setInterval(() => { if (!document.hidden && token) void refresh(); }, 30000);
setInterval(() => { if (selected?.busy && !$("sheet").hidden) info(selected); }, 1000);
document.addEventListener("visibilitychange", () => { if (!document.hidden) void refresh(); });
void refresh();
