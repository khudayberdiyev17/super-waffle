/** Attack screens: choosing an army, looking at a rival, the battle itself, its result, and the season table. */
import { UNITS, CAMP, TICKS, LIMIT, SIZE, EDGE, drop, inEdge, score, start, step, unitGold } from "./battle.js";
import { drawBuilding, iso, soldier } from "./art.js";

const PENDING = "game.finish";
const read = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
const write = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode: only the retry after a reload is lost */ } };

/** h: helpers of game.js. */
export function createWar(h) {
  const { $, el, row, sheet, goldTag, coinTag, nf } = h;
  let rival = null, B = null, drops = [], kind = null, order = [], clock = 0, effects = [], hold = null, sending = false;
  let army = read("game.army") ?? {};

  /* ───── army ───── */
  const known = (k, camp) => UNITS[k].unlock <= camp;
  const space = () => Object.entries(army).reduce((n, [k, c]) => n + c * UNITS[k].space, 0);
  const cost = (camp) => Object.entries(army).reduce((n, [k, c]) => n + c * unitGold(k, camp), 0);
  function fit(camp) {
    army = Object.fromEntries(Object.keys(UNITS).map((k) => [k, known(k, camp) ? Math.max(0, Math.floor(Number(army[k]) || 0)) : 0]));
    if (space() > CAMP[camp - 1] || !space()) army = { ...Object.fromEntries(Object.keys(UNITS).map((k) => [k, 0])), batir: CAMP[camp - 1] };
  }
  function openArmy() {
    const S = h.state(), camp = S.camp;
    if (!camp) {
      const building = S.buildings.some((b) => b.kind === "camp");
      return sheet("Hujum", el("p", { textContent: building ? "Qo‘shin maydoni qurilyapti. Tugashi bilan hujumga chiqasan." : "Avval qo‘shin maydonini qur. Botirlar shu yerda yig‘iladi." }), building ? null : el("div", { className: "btns" }, el("button", { className: "big main", textContent: "Qurish", onclick: () => h.build("camp") })));
    }
    fit(camp);
    const max = CAMP[camp - 1];
    const list = Object.keys(UNITS).map((k) => {
      const u = UNITS[k], open = known(k, camp);
      const pic = el("canvas", { width: 96, height: 96 }), p = pic.getContext("2d");
      p.scale(2.6, 2.6);
      p.translate(18, k === "ram" ? 28 : 32);
      soldier(p, 0, 0, 0, k);
      const add = (d) => {
        const free = max - space();
        army[k] = Math.max(0, army[k] + (d > 0 ? Math.min(d, Math.floor(free / u.space)) : d));
        write("game.army", army);
        openArmy();
      };
      return el("div", { className: "unit" }, pic, el("div", {}, el("b", { textContent: u.name }), el("small", { textContent: open ? u.about : `Qo‘shin maydoni ${u.unlock}-darajada ochiladi` }), open && el("small", {}, goldTag(unitGold(k, camp)), u.space > 1 ? `, ${u.space} joy oladi` : "")), open && el("div", { className: "count" }, el("button", { className: "round", textContent: "−", ariaLabel: `${u.name}: kamaytirish`, disabled: !army[k], onclick: () => add(-1) }), el("b", { textContent: army[k] }), el("button", { className: "round", textContent: "+", ariaLabel: `${u.name}: ko‘paytirish`, disabled: max - space() < u.space, onclick: () => add(1) })));
    });
    const poor = S.gold < cost(camp), none = S.attacksLeft < 1;
    sheet("Qo‘shin", el("p", { textContent: `Joy: ${space()} / ${max}. Bugun yana ${S.attacksLeft} ta hujum qoldi.` }), ...list, el("div", { className: "btns gap" }, el("button", { className: "big main", disabled: poor || none || !space(), onclick: () => void find() }, none ? "Bugungi hujumlar tugadi" : poor ? "Oltin yetmaydi" : "Raqib topish", !none && goldTag(cost(camp)))));
  }

  /* ───── looking at a rival ───── */
  async function find() {
    const d = await h.send("rival", {});
    if (!d) return;
    h.closeSheet();
    rival = d.rival;
    order = h.depth(rival.buildings);
    B = null;
    effects = [];
    h.lookAt();
    const S = h.state();
    $("rname").textContent = rival.nick;
    $("rinfo").replaceChildren(`Qal’a ${rival.castle}-daraja. Olish mumkin: `, goldTag(rival.gold));
    $("go").replaceChildren("Hujum", goldTag(cost(S.camp)));
    show("scout");
  }
  function show(mode) {
    for (const id of ["scout", "fight"]) $(id).hidden = mode !== id;
    $("fighttop").hidden = mode !== "fight";
    $("top").hidden = $("actions").hidden = mode !== null;
  }
  function leave() {
    rival = B = null;
    clearInterval(hold);
    show(null);
    h.lookAt();
    void h.refresh();
  }
  $("back").onclick = leave;
  $("next").onclick = () => void find();
  $("go").onclick = async () => {
    const d = await h.send("attack", { id: rival.id, army });
    if (!d) return;
    B = start(rival.buildings, d.battle.army, d.battle.camp);
    order = h.depth(B.bs);
    drops = [];
    clock = 0;
    kind = Object.keys(B.left).find((k) => B.left[k] > 0);
    show("fight");
    hud();
    cards();
    h.toast("Yashil chetga bosib qo‘shin tashla");
  };

  /* ───── battle ───── */
  function cards() {
    $("units").replaceChildren(...Object.keys(UNITS).filter((k) => k in B.left).map((k) => {
      const pic = el("canvas", { width: 80, height: 72 }), p = pic.getContext("2d");
      p.scale(2.1, 2.1);
      p.translate(19, k === "ram" ? 25 : 30);
      soldier(p, 0, 0, 0, k);
      const b = el("button", { className: "card2" + (k === kind ? " on" : ""), disabled: !B.left[k], ariaLabel: `${UNITS[k].name}: ${B.left[k]}`, onclick: () => { kind = k; cards(); } }, pic, el("b", { textContent: B.left[k] }));
      b.setAttribute("aria-pressed", String(k === kind));
      return b;
    }));
  }
  function hud() {
    const s = score(B), left = Math.ceil((LIMIT - B.tick) / TICKS);
    $("bstars").innerHTML = "";
    for (let i = 0; i < 3; i++) $("bstars").append(star(i < s.stars));
    $("bpercent").textContent = s.percent + "%";
    $("btime").textContent = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`;
    $("end").textContent = B.units.length ? "Tugatish" : "Taslim";
  }
  const star = (on) => el("i", { className: "star" + (on ? " on" : "") });
  function put(sx, sy, quiet) {
    if (!B || B.over) return;
    const [tx, ty] = h.toTile(sx, sy), x = Math.round(tx * 100) / 100, y = Math.round(ty * 100) / 100;
    if (!inEdge(x, y)) return quiet || h.toast("Qal’a chetidagi yashil maydonga tashla");
    if (!(B.left[kind] > 0)) kind = Object.keys(B.left).find((k) => B.left[k] > 0) ?? kind;
    if (!drop(B, kind, x, y)) return;
    drops.push([B.tick, kind, x, y]);
    cards();
    hud();
  }
  /** A finger held on the edge keeps dropping units; true tells the page not to move the map. */
  function press(sx, sy) {
    if (!B) return false;
    const [tx, ty] = h.toTile(sx, sy);
    if (!inEdge(tx, ty)) return false;
    const at = [sx, sy];
    put(...at);
    clearInterval(hold);
    let wait = 3;
    hold = setInterval(() => { if (wait-- <= 0) put(...at, true); }, 110);
    press.at = at;
    return true;
  }
  const drag = (sx, sy) => { press.at[0] = sx; press.at[1] = sy; };
  const release = () => clearInterval(hold);

  $("end").onclick = () => { if (B && !B.over) void report(); };
  async function report() {
    if (sending) return;
    sending = true;
    release();
    const end = B.tick;
    B.over = true;
    const body = { id: rival.id, end, drops: drops.filter((d) => d[0] < end) };
    write(PENDING, body);
    await deliver(body);
    sending = false;
  }
  async function deliver(body) {
    try {
      const d = await h.call("finish", body);
      write(PENDING, null);
      h.apply(d);
      result(d.result);
    } catch (e) {
      // Keep the record while the network is down; anything else will not improve by repeating.
      if (e.status !== 0) {
        write(PENDING, null);
        h.toast(e.message);
        return leave();
      }
      sheet("Internet uzildi", el("p", { textContent: "Jang saqlandi. Ulanish tiklangach yubor." }), el("div", { className: "btns" }, el("button", { className: "big main", textContent: "Yuborish", onclick: () => void deliver(body) })));
    }
  }
  function result(r) {
    const stars = el("div", { className: "stars" }, star(r.stars > 0), star(r.stars > 1), star(r.stars > 2));
    sheet(r.stars ? "G‘alaba!" : "Bu safar bo‘lmadi", stars, el("p", { className: "mid", textContent: r.stars ? "Raqib charchadi. Binolar buzilmaydi, tez orada o‘ziga keladi." : "Qo‘shinni boshqa tomondan tashlab ko‘r yoki uni kuchaytir." }), el("div", { className: "rows" }, row("Charchatildi", r.percent + "%"), row("O‘lja", goldTag(r.loot)), row("Kubok", (r.trophies > 0 ? "+" : "") + r.trophies), r.back ? row("Jangga chiqmaganlar puli", goldTag(r.back)) : ""), el("div", { className: "btns" }, el("button", { className: "big main", textContent: "Qal’amga qaytish", onclick: () => { h.closeSheet(); leave(); } })));
  }

  /* ───── season ───── */
  async function journal() {
    const d = await h.send("journal", {});
    if (!d) return;
    const j = d.journal, s = d.season, when = new Intl.DateTimeFormat("ru-RU", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
    sheet(
      "Oylik turnir",
      s.coins > 0 && !s.taken ? el("div", { className: "prize" }, el("b", { textContent: `O‘tgan mavsum: ${s.place}-o‘rin` }), el("button", { className: "big main", onclick: async () => { if (await h.send("season", {}, "Coin hisobingizga tushdi")) void journal(); } }, "Mukofotni olish", coinTag(s.coins))) : null,
      el("p", { textContent: `Sening qal’ang: ${d.nick}. Boshqalar faqat shu nomni ko‘radi.` }),
      el("div", { className: "rows" }, row("Liga", d.league), row("Kubok", nf(d.trophies)), row("O‘rning", d.trophies ? `${j.place} / ${j.players}` : "hali yo‘q")),
      el("h2", { textContent: "Eng yaxshilar" }),
      j.top.length ? el("div", { className: "rows" }, ...j.top.map((t, i) => { const r = row(`${i + 1}. ${t.nick}${t.me ? " (sen)" : ""}`, `${t.league}, ${nf(t.trophies)}`); if (t.me) r.classList.add("me"); return r; })) : el("p", { textContent: "Bu oy hali hech kim kubok olmagan. Birinchi bo‘l!" }),
      j.prize[0] ? el("h2", { textContent: "Oy oxirida mukofot" }) : null,
      j.prize[0] ? el("div", { className: "rows" }, ...j.prize.map((n, i) => row(`${i + 1}-o‘rin`, coinTag(n))), ...j.leagues.filter((l) => l.coins).map((l) => row(`${l.name} liga, ${l.from}+ kubok`, coinTag(l.coins)))) : null,
      el("h2", { textContent: "Janglar" }),
      j.battles.length ? el("div", { className: "rows" }, ...j.battles.map((b) => {
        const good = b.mine ? b.stars > 0 : b.stars < 1;
        return el("div", { className: "fightrow" + (good ? " good" : "") }, el("div", {}, el("b", { textContent: b.mine ? `Sen → ${b.nick}` : `${b.nick} → sen` }), el("small", { textContent: `${when.format(b.at)}, ${b.stars} yulduz, ${b.percent}%` })), el("div", {}, el("b", {}, (b.mine ? "+" : b.loot ? "−" : ""), goldTag(b.loot)), el("small", { textContent: `kubok ${b.trophies > 0 ? "+" : ""}${b.trophies}` })));
      })) : el("p", { textContent: "Hali jang bo‘lmagan." }),
    );
  }
  /** On opening the game: an unsent battle first, then news. */
  async function hello() {
    const p = read(PENDING), S = h.state();
    if (p) {
      write(PENDING, null);
      try { const d = await h.call("finish", p); h.apply(d); return result(d.result); } catch { /* too late: the server counted it as lost */ }
    }
    if (S.lock) return;
    if (S.news.attacks) sheet("Sen yo‘qligingda", el("p", { textContent: `Qal’angga ${S.news.attacks} marta hujum bo‘ldi. Binolaring butun, qalqon yoqilgan bo‘lsa, hozircha hech kim tegmaydi.` }), el("div", { className: "rows" }, row("Olib ketilgan oltin", goldTag(S.news.lost))), el("div", { className: "btns" }, el("button", { className: "big main", textContent: "Batafsil", onclick: () => void journal() })));
    else if (S.season.coins > 0 && !S.season.taken) void journal();
  }

  /* ───── drawing ───── */
  /** real: time since the last frame, so the battle keeps its pace on a slow phone. */
  function frame(g, dt, time, real) {
    if (B && !B.over) {
      clock += real;
      while (clock >= 1000 / TICKS && !B.over) {
        clock -= 1000 / TICKS;
        for (const u of B.units) [u.px, u.py] = [u.x, u.y];
        step(B);
        for (const e of B.events) {
          if (e.shot) effects.push({ ...e, age: 0, life: 220, from: [e.shot.x + e.shot.size / 2, e.shot.y + e.shot.size / 2], to: [e.unit.x, e.unit.y] });
          else if (e.hit) (e.hit.swing = 260), e.hit.kind === "archer" && effects.push({ arrow: true, age: 0, life: 200, from: [e.hit.x, e.hit.y], to: [e.foe.x + e.foe.size / 2, e.foe.y + e.foe.size / 2] });
          else if (e.down) effects.push({ puff: true, age: 0, life: 700, to: [e.down.x + e.down.size / 2, e.down.y + e.down.size / 2] });
        }
        if (B.tick % 5 === 0) hud();
      }
      if (B.over) { hud(); void report(); }
    }
    if (B && !B.over) {
      // Where units may be dropped.
      g.fillStyle = "#D9FF7A55";
      for (const [x, y, w, d] of [[-EDGE, -EDGE, SIZE + EDGE * 2, EDGE], [-EDGE, SIZE, SIZE + EDGE * 2, EDGE], [-EDGE, 0, EDGE, SIZE], [SIZE, 0, EDGE, SIZE]]) {
        g.beginPath();
        g.moveTo(...iso(x, y)); g.lineTo(...iso(x + w, y)); g.lineTo(...iso(x + w, y + d)); g.lineTo(...iso(x, y + d));
        g.fill();
      }
    }
    const k = Math.min(1, clock / (1000 / TICKS));
    const units = (B?.units ?? []).filter((u) => !u.away).map((u) => {
      const px = u.px ?? u.x, py = u.py ?? u.y;
      return { u, x: px + (u.x - px) * k, y: py + (u.y - py) * k, moving: px !== u.x || py !== u.y };
    }).sort((a, b) => a.x + a.y - b.x - b.y);
    let i = 0;
    const unit = (p) => {
      p.u.swing = Math.max(0, (p.u.swing ?? 0) - dt);
      const [sx, sy] = iso(p.x, p.y);
      soldier(g, sx, sy, p.moving ? time + p.u.n * 70 : 0, p.u.kind, p.u.swing / 260);
      if (p.u.hp < p.u.max) h.meter(g, sx, sy - (p.u.kind === "ram" ? 27 : 34), 18, p.u.hp / p.u.max, "#5FD08A");
    };
    for (const b of order) {
      while (i < units.length && units[i].x + units[i].y < b.x + b.y + b.size) unit(units[i++]);
      g.globalAlpha = b.down ? 0.4 : 1;
      drawBuilding(g, b.kind, b.x, b.y, b.size, b.level, b.down ? 0 : time, { gold: 1, hold: 2 });
      g.globalAlpha = 1;
    }
    while (i < units.length) unit(units[i++]);
    for (const b of order) {
      const [cx, cy] = iso(b.x + b.size / 2, b.y + b.size / 2);
      if (b.down && b.kind !== "wall") h.label("z z z", cx, cy - 26 - Math.sin(time / 400 + b.x) * 3);
      else if (b.max && b.hp < b.max && !b.down) h.meter(g, cx, cy - (b.kind === "wall" ? 24 : 40 + b.size * 12), b.size * 16, b.hp / b.max, "#F2A71B");
    }
    effects = effects.filter((e) => (e.age += dt) < e.life);
    for (const e of effects) {
      const p = e.age / e.life;
      if (e.puff) {
        const [x, y] = iso(...e.to, 14);
        g.fillStyle = `rgba(255,248,236,${0.8 * (1 - p)})`;
        for (let n = 0; n < 6; n++) { g.beginPath(); g.arc(x + Math.cos(n) * 34 * p, y + Math.sin(n) * 17 * p - 10 * p, 9 * (1 - p) + 2, 0, 7); g.fill(); }
        continue;
      }
      const high = e.arrow ? 14 : 58, a = iso(...e.from, high), b = iso(...e.to, 12);
      const x = a[0] + (b[0] - a[0]) * p, y = a[1] + (b[1] - a[1]) * p - Math.sin(p * Math.PI) * 10;
      g.fillStyle = e.arrow ? "#5B3A1C" : "#FFF3D6";
      g.strokeStyle = "#5B3A1C";
      g.lineWidth = 1;
      g.beginPath();
      g.arc(x, y, e.arrow ? 2.2 : 4.5, 0, 7);
      g.fill();
      if (!e.arrow) g.stroke();
    }
  }
  return { openArmy, journal, hello, frame, press, drag, release, tap: (x, y) => put(x, y), active: () => !!rival, fighting: () => !!B };
}
