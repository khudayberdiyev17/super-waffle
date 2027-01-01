/** NIS GAME page: shows the base and sends taps to the server, which decides everything. */
import { CAMP } from "./battle.js";
import { createFolk } from "./folk.js";
import { createWorld } from "./scene.js";
import { createWar } from "./war.js";

const $ = (id) => document.getElementById(id);
// The world is drawn on #map; bars and labels lie over it on #over.
const cv = $("map"), over = $("over"), g = over.getContext("2d");
const nf = (n) => String(Math.floor(n)).replace(/\B(?=(\d{3})+(?!\d))/g, " ");
const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;

/* ───── session ───── */
if (location.hash.length > 1) {
  sessionStorage.setItem("game", location.hash.slice(1));
  history.replaceState(null, "", location.pathname);
}
const token = sessionStorage.getItem("game");
let S = null, skew = 0, selected = null, placing = null, busy = false, world = null, folk = null;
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
let toastTimer, opening = null;
function toast(text) {
  $("toast").textContent = text;
  $("toast").classList.add("on");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $("toast").classList.remove("on"), 2800);
}
function apply(d) {
  S = d;
  skew = d.now - Date.now();
  for (const b of S.buildings) {
    b.size = S.kinds[b.kind].size;
    b.hold = S.kinds[b.kind].hold?.[b.level - 1] ?? 0;
    b.rate = S.kinds[b.kind].rate?.[b.level - 1] ?? 0;
    b.base = b.gold;
  }
  showBase();
  // A battle that began in time may be finished.
  if (d.lock && !war.active()) cover(d.lock.message);
  else if (world) $("cover").hidden = true;
  hud();
  if (selected) {
    selected = S.buildings.find((b) => b.id === selected.id) ?? null;
    if (selected && !placing && !$("sheet").hidden) info(selected);
  }
}
function showBase() {
  if (!world || !S || war.active()) return;
  world.setBase(S.buildings);
  folk.set(S.buildings, S.builders.total);
}
let greeted = false;
async function refresh() {
  if (!token) return cover("O‘yinni ilovadagi “NIS GAME” bo‘limidan oching.");
  try {
    if (!world) {
      try {
        await (opening ??= createWorld(cv, 18, { calm }).then((w) => {
          world = w;
          folk = createFolk(w, { calm });
          resize();
          lookAt();
        }));
      } catch (e) {
        opening = null;
        console.error(e);
        return cover("O‘yin rasmlari yuklanmadi. Internetni tekshiring yoki brauzerni yangilang.", { retry: true });
      }
    }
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
const coinTag = (n) => el("span", { className: "cost" }, el("i", { className: "ico-coin", textContent: "T" }), nf(n));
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
    up = el("button", { className: "big main", disabled: blocked || S.gold < k.gold[next] || S.coins < coins, onclick: () => void send("upgrade", { id: b.id }, k.minutes[next] ? "Usta ishga tushdi" : "Tayyor") }, blocked ? "Avval qal’ani ko‘taring" : S.gold < k.gold[next] ? "Oltin yetmaydi" : S.coins < coins ? "Tizim coin yetmaydi" : "Ko‘tarish", !blocked && goldTag(k.gold[next]), !blocked && coins > 0 && coinTag(coins));
  } else if (max > 1) rows.push(row("Daraja", "eng yuqori"));
  sheet(title, el("p", { textContent: k.about }), el("div", { className: "rows" }, ...rows), el("div", { className: "btns" }, el("button", { className: "big", textContent: "Ko‘chirish", onclick: () => startPlace(b.kind, b) }), up));
}
function shop() {
  const items = Object.entries(S.kinds).filter(([id]) => id !== "castle").map(([id, k]) => {
    const have = S.buildings.filter((b) => b.kind === id).length, max = k.count[S.castle - 1];
    const coins = id === "hut" ? S.hutCoins[have] ?? 0 : 0, full = have >= max;
    const more = k.count.findIndex((n) => n > have) + 1;
    return el("button", { className: "item", disabled: full || S.gold < k.gold[0] || S.coins < coins, onclick: () => startPlace(id) }, world.photo(id), el("div", {}, el("b", { textContent: k.name }), el("small", { textContent: full ? (more ? `Qal’a ${more}-darajada yana ochiladi` : "Hammasi qurilgan") : k.about }), el("small", { textContent: `${have} / ${max}` })), full ? null : coins ? coinTag(coins) : goldTag(k.gold[0]));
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
    go.textContent = n > S.coins ? "Tizim coin yetmaydi" : n > room ? "Xazinaga sig‘maydi" : `${nf(n)} coin → ${nf(n * S.goldPerCoin)} oltin`;
  };
  const step = (d) => el("button", { className: "round", textContent: d > 0 ? "+" : "−", ariaLabel: d > 0 ? "Ko‘paytirish" : "Kamaytirish", onclick: () => { input.value = String(Math.max(0, Math.min(most, Number(input.value) + d))); show(); } });
  input.oninput = show;
  go.onclick = async () => { if (await send("donate", { coins: Number(input.value) }, "Oltin xazinaga tushdi")) exchange(); };
  show();
  sheet(
    "Coin va oltin",
    el("p", { textContent: `Tizim coin oltinga aylanadi. Qaytarib bo‘lmaydi. Sizda ${nf(S.coins)} tizim coin bor. Ular har kuni kirganda yig‘iladi.` }),
    el("div", { className: "num" }, step(-5), input, step(5)),
    el("div", { className: "btns" }, go),
    el("h2", { textContent: "Oylik ulush" }),
    el("p", { textContent: `Oyda konlardan yig‘ilgan oltinning 5 foizi keyingi oyda tizim coiniga aylanadi, ko‘pi bilan ${m.cap} coin.` }),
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
  const mid = near ?? world.toTile(innerWidth / 2, innerHeight / 2);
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
let dpr = 1;
function resize() {
  dpr = Math.min(2, devicePixelRatio || 1);
  over.width = innerWidth * dpr;
  over.height = innerHeight * dpr;
  world?.resize();
}
addEventListener("resize", resize);
resize();
const touches = new Map();
let moved = 0, dragGhost = false, dropping = false, turning = false, pinch = null;
cv.addEventListener("pointerdown", (e) => {
  if (!world) return;
  cv.setPointerCapture(e.pointerId);
  touches.set(e.pointerId, [e.clientX, e.clientY]);
  if (touches.size === 1) {
    moved = 0;
    turning = e.button === 2;
    dropping = !turning && war.press(e.clientX, e.clientY);
    const [tx, ty] = world.toTile(e.clientX, e.clientY);
    dragGhost = !!placing && !turning && tx >= placing.x - 0.5 && ty >= placing.y - 0.5 && tx < placing.x + placing.size + 0.5 && ty < placing.y + placing.size + 0.5;
  } else {
    dragGhost = dropping = turning = false;
    war.release();
    moved = 99;
    pinch = null;
  }
});
cv.addEventListener("pointermove", (e) => {
  const p = touches.get(e.pointerId);
  if (!p) return;
  const dx = e.clientX - p[0], dy = e.clientY - p[1];
  touches.set(e.pointerId, [e.clientX, e.clientY]);
  if (touches.size === 2) {
    // Two fingers: move, spread and twist.
    const [a, b] = [...touches.values()], n = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), turn: Math.atan2(b[1] - a[1], b[0] - a[0]), at: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] };
    if (pinch) {
      world.pan(pinch.at, n.at);
      world.zoom(n.d / pinch.d, ...n.at);
      world.view.yaw += Math.atan2(Math.sin(n.turn - pinch.turn), Math.cos(n.turn - pinch.turn));
    }
    pinch = n;
    return;
  }
  moved += Math.abs(dx) + Math.abs(dy);
  if (turning) {
    world.view.yaw -= dx * 0.006;
    world.view.pitch += dy * 0.004;
    return;
  }
  if (dropping) return war.drag(e.clientX, e.clientY);
  if (dragGhost) return putGhost(e.clientX, e.clientY);
  if (moved < 6) return;
  world.pan(p, [e.clientX, e.clientY]);
});
function putGhost(sx, sy) {
  const [tx, ty] = world.toTile(sx, sy), h = placing.size / 2, lim = S.grid - placing.size;
  if (Number.isNaN(tx)) return;
  placing.x = Math.max(0, Math.min(lim, Math.round(tx - h)));
  placing.y = Math.max(0, Math.min(lim, Math.round(ty - h)));
  hint();
}
const release = (e) => {
  war.release();
  const was = dropping || turning;
  dropping = turning = false;
  if (!touches.delete(e.pointerId) || was || e.type === "pointercancel" || moved >= 6 || !S || S.lock) return;
  if (war.fighting()) return war.tap(e.clientX, e.clientY);
  if (war.active()) return;
  if (placing) return putGhost(e.clientX, e.clientY);
  const hit = world.pick(e.clientX, e.clientY, S.buildings);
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
cv.addEventListener("contextmenu", (e) => e.preventDefault());
cv.addEventListener("wheel", (e) => { e.preventDefault(); world?.zoom(e.deltaY < 0 ? 1.12 : 0.89, e.clientX, e.clientY); }, { passive: false });
addEventListener("keydown", (e) => { if (e.key === "Escape" && !war.active()) placing ? stopPlace() : closeSheet(); });
/* ───── drawing ───── */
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
  g.beginPath();
  g.roundRect(x - w / 2 - 2, y - 2, w + 4, 9, 4.5);
  g.fill();
  g.fillStyle = colour;
  g.beginPath();
  g.roundRect(x - w / 2, y, Math.max(4, w * part), 5, 2.5);
  g.fill();
}
const lookAt = () => world?.fit(war.active());
const war = createWar({ $, el, row, sheet, goldTag, coinTag, nf, toast, call, send, apply, refresh, closeSheet, meter, label, lookAt, world: () => world, clearFolk: () => folk.clear(), rebuild: showBase, state: () => S, build: (kind) => startPlace(kind) });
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
  if (!S || !world || t - last < 14) return;
  const gone = t - last, dt = Math.min(100, gone) / 1000, time = calm ? 0 : t, at = now();
  last = t;
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, innerWidth, innerHeight);
  if (war.active()) return war.frame(g, dt, time, Math.min(1000, gone));

  world.place(placing, !!placing && free(placing.kind, placing.x, placing.y, placing.id), S.buildings);
  if (!placing) world.show(selected);
  folk.step(dt);
  world.render(dt);
  let due = false;
  for (const b of S.buildings) {
    if (b.busy && b.readyAt <= at) due = true;
    if (b.rate && !b.busy) b.gold = Math.max(b.base, Math.min(b.hold, b.base + (b.rate * (at - S.now)) / 3600000));
    if (b.id === placing?.id || b.kind === "wall") continue;
    const [x, y] = world.toScreen(b.x + b.size / 2, b.y + b.size / 2, world.HIGH[b.kind]);
    if (b.busy) bar(x, y - 8, 58, Math.min(1, (at - b.startedAt) / (b.readyAt - b.startedAt)), left(b.readyAt - at));
    else if (b.rate && b.gold >= Math.max(1, b.hold * 0.1)) bubble(x, y - 24 + Math.sin(time / 380 + b.x) * 3, b.gold >= b.hold);
  }
  // Something was finished: ask the server once, not on every frame.
  if (due && t - asked > 2000) { asked = t; void refresh(); }
}
/** Gold is waiting in this mine; full: it has stopped. */
function bubble(x, y, full) {
  g.fillStyle = full ? "#FFE1DC" : "#FFF8EC";
  g.beginPath();
  g.arc(x, y, 16, 0, 7);
  g.moveTo(x - 6, y + 13); g.lineTo(x, y + 23); g.lineTo(x + 6, y + 13);
  g.fill();
  g.fillStyle = "#F2A71B";
  g.beginPath();
  g.moveTo(x - 6, y - 5); g.lineTo(x + 6, y - 5); g.lineTo(x + 10, y + 6); g.lineTo(x - 10, y + 6);
  g.fill();
}
requestAnimationFrame(frame);

/* ───── clock ───── */
// The server counts play time from these calls, so they stop while the page is hidden.
setInterval(() => { if (!document.hidden && token) void refresh(); }, 30000);
setInterval(() => { if (selected?.busy && !$("sheet").hidden) info(selected); }, 1000);
document.addEventListener("visibilitychange", () => { if (!document.hidden) void refresh(); });
void refresh();
