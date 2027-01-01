/**
 * NIS GAME: a pupil's own fortress. The page (apps/web/public/game) only draws; every number is
 * computed here from timestamps, so nothing can be gained by changing the page or the phone's clock.
 *
 * Gold lives inside the game. System coins enter it one way (donate, extra builders, high castle levels);
 * once a month a small, capped share of the gold collected in the previous month comes back as coins.
 * The cap keeps studying more rewarding than playing.
 *
 * Attacks: the page plays the battle and sends the list of drops; the server runs the same simulation
 * (public/game/battle.js) and only its own result counts.
 */
import { BadRequestException, Body, ConflictException, Controller, ForbiddenException, Get, HttpException, NotFoundException, Param, Post, Req, UnauthorizedException } from "@nestjs/common";
import { createHmac, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import type { Request } from "express";
import type { GameBase, GameBattle, GameBuilding, Prisma } from "@prisma/client";
import { type Drop, LEAGUES, LOOT_CAP, PRACTICE_LOOT, type Placed, battle, leagueOf, newNick, practiceBase, seasonCoins } from "./game-battle";
import { current } from "./auth";
import { db } from "./database";
import { admin, fields, text } from "./academics";
import { audit } from "./learning";
import { context } from "./cabinet";
import { balanceOf, flat, int, lockCoins, studentSelect, syncCoins } from "./coins";
import { nowMinute, today } from "./school-date";

type Tx = Prisma.TransactionClient;
const day = (s: string) => new Date(s + "T00:00:00Z");
const MINUTE = 60000;

/* ───────────── settings ───────────── */
const RULES = {
  dailyMinutes: { def: 45, min: 5, max: 300, label: "Kunlik o‘yin vaqti" },
  goldPerCoin: { def: 20, min: 1, max: 1000, label: "1 coin uchun oltin" },
  monthlyCap: { def: 30, min: 0, max: 1000, label: "Oylik qaytariladigan coin" },
  dailyAttacks: { def: 5, min: 0, max: 50, label: "Kunlik hujumlar soni" },
  seasonPrize: { def: 30, min: 0, max: 1000, label: "Mavsum birinchi o‘rni uchun coin" },
  /** Opening hours, in minutes after midnight. */
  opensAt: { def: 7 * 60, min: 0, max: 1439, label: "Ochilish vaqti" },
  closesAt: { def: 22 * 60, min: 1, max: 1439, label: "Yopilish vaqti" },
} as const;
type RuleKey = keyof typeof RULES;
type Rules = Record<RuleKey, number> & { enabled: boolean; lessonLock: boolean };
const KEYS = Object.keys(RULES) as RuleKey[];
/** Share of a month's collected gold that may return as coins. */
const SHARE = 0.05;

async function gameRules(tx: Tx | typeof db = db): Promise<Rules> {
  const s = await tx.setting.findUnique({ where: { key: "game" } });
  return { ...(Object.fromEntries(KEYS.map((k) => [k, RULES[k].def])) as Record<RuleKey, number>), enabled: true, lessonLock: true, ...((s?.value as object) ?? {}) };
}

/* ───────────── buildings ───────────── */
const GRID = 18;
const MAX_LEVEL = 6;
/** Index 0 is level 1. count: how many the castle level allows. */
type Kind = { name: string; about: string; size: number; count: number[]; gold: number[]; minutes: number[]; coins?: number[]; rate?: number[]; hold?: number[]; space?: number[]; levels?: number };
const KINDS: Record<string, Kind> = {
  castle: { name: "Qal’a", about: "Bazaning yuragi. Boshqa binolar qal’a darajasidan yuqori ko‘tarilmaydi.", size: 3, count: [1, 1, 1, 1, 1, 1], gold: [0, 500, 2000, 6000, 15000, 35000], minutes: [0, 10, 60, 240, 480, 1440], coins: [0, 0, 0, 20, 40, 60], space: [1000, 1500, 2000, 3000, 4000, 5000] },
  mine: { name: "Oltin koni", about: "Vaqt o‘tishi bilan oltin chiqaradi. To‘lib qolsa, to‘xtaydi.", size: 2, count: [1, 2, 3, 4, 5, 6], gold: [150, 400, 1200, 3500, 9000, 20000], minutes: [1, 15, 45, 120, 300, 600], rate: [60, 110, 180, 280, 400, 550], hold: [480, 880, 1440, 2240, 3200, 4400] },
  vault: { name: "Xazina", about: "Ko‘proq oltin saqlash imkonini beradi.", size: 2, count: [1, 1, 2, 2, 3, 3], gold: [200, 500, 1500, 4000, 10000, 22000], minutes: [2, 15, 45, 120, 300, 600], space: [1500, 3500, 8000, 18000, 38000, 60000] },
  hut: { name: "Usta uyi", about: "Har uyda bitta usta yashaydi. Usta ko‘p bo‘lsa, bir vaqtda ko‘p bino quriladi.", size: 2, count: [1, 2, 2, 3, 3, 3], gold: [0], minutes: [0], levels: 1 },
  tower: { name: "Qorovul minorasi", about: "Hujum qilganlarni uzoqdan otadi. Daraja oshgani sari kuchliroq.", size: 2, count: [1, 1, 2, 3, 4, 5], gold: [300, 800, 2400, 6500, 14000, 28000], minutes: [5, 20, 60, 180, 360, 720] },
  camp: { name: "Qo‘shin maydoni", about: "Shu yerdan hujumga chiqasan. Daraja oshsa, qo‘shin ko‘payadi va kuchayadi.", size: 2, count: [1, 1, 1, 1, 1, 1], gold: [150, 500, 1500, 4500, 11000, 24000], minutes: [1, 15, 45, 120, 300, 600] },
  wall: { name: "Devor", about: "Yo‘lni to‘sadi. Usta kerak emas, darhol quriladi.", size: 1, count: [10, 20, 35, 50, 70, 90], gold: [20, 80, 250, 700, 1800, 4000], minutes: [0, 0, 0, 0, 0, 0] },
};
/** School coins for the first, second and third builder. */
const HUT_COINS = [0, 50, 150];
const kindOf = (k: string) => {
  if (!Object.hasOwn(KINDS, k)) throw new BadRequestException("Bino turi noto‘g‘ri");
  return KINDS[k];
};

/** The level a building works at now. */
const working = (b: GameBuilding, now: Date) => (b.readyAt && b.readyAt > now ? b.level - 1 : b.level);
const hours = (from: Date, to: Date) => Math.max(0, to.getTime() - from.getTime()) / 3600000;
/** Gold in a mine: the old level until an upgrade was finished, the new one after it. */
function mined(b: GameBuilding, now: Date) {
  const k = KINDS[b.kind];
  if (!k.rate || !k.hold) return 0;
  const level = working(b, now);
  if (level < 1) return 0;
  const turn = b.readyAt && b.readyAt > b.countedAt ? (b.readyAt < now ? b.readyAt : now) : b.countedAt;
  const before = b.level > 1 ? k.rate[b.level - 2] : 0;
  // The old level could not hold more than its own limit before the upgrade was finished.
  const first = turn > b.countedAt ? Math.max(b.stored, Math.min(b.level > 1 ? k.hold[b.level - 2] : 0, b.stored + before * hours(b.countedAt, turn))) : b.stored;
  const after = !b.readyAt || b.readyAt <= now ? k.rate[b.level - 1] * hours(turn, now) : 0;
  return Math.floor(Math.max(b.stored, Math.min(k.hold[level - 1], first + after)));
}
const capacity = (list: GameBuilding[], now: Date) => list.reduce((n, b) => n + (KINDS[b.kind].space?.[working(b, now) - 1] ?? 0), 0);
const castleLevel = (list: GameBuilding[], now: Date) => working(list.find((b) => b.kind === "castle")!, now);
const builders = (list: GameBuilding[], now: Date) => ({ total: list.filter((b) => b.kind === "hut").length, busy: list.filter((b) => b.readyAt && b.readyAt > now).length });

function assertFree(list: GameBuilding[], size: number, x: number, y: number, except?: string) {
  if (x + size > GRID || y + size > GRID) throw new BadRequestException("Bu joy xaritadan tashqarida");
  for (const b of list) {
    const s = KINDS[b.kind].size;
    if (b.id !== except && x < b.x + s && b.x < x + size && y < b.y + s && b.y < y + size) throw new ConflictException("Bu joy band");
  }
}

/* ───────────── access ───────────── */
/**
 * The game opens in the phone's browser, which has no school session, so it gets its own token. It
 * reaches only the game routes. The key lives in memory: a restart closes open games.
 */
const TOKEN_KEY = randomBytes(32);
const TOKEN_MS = 3 * 3600000;
const sign = (v: string) => createHmac("sha256", TOKEN_KEY).update(v).digest("base64url");
const makeToken = (userId: string, studentId: string) => {
  const v = `${userId}.${studentId}.${Date.now() + TOKEN_MS}`;
  return `${v}.${sign(v)}`;
};
async function player(req: Request) {
  const m = /^Bearer ([0-9a-f-]{36})\.([0-9a-f-]{36})\.(\d{13})\.([\w-]{43})$/.exec(req.headers.authorization ?? "");
  if (!m || Number(m[3]) < Date.now() || !timingSafeEqual(Buffer.from(m[4]), Buffer.from(sign(`${m[1]}.${m[2]}.${m[3]}`)))) throw new UnauthorizedException("O‘yinni ilovadan qayta oching");
  const link = await db.studentLink.findFirst({
    where: { userId: m[1], studentId: m[2], kind: "STUDENT", user: { active: true, role: "STUDENT", reviewStatus: "APPROVED" }, student: { archivedAt: null } },
    select: { student: { select: { id: true, fullName: true } } },
  });
  if (!link) throw new UnauthorizedException("O‘yinni ilovadan qayta oching");
  return link.student;
}

type Lock = { reason: "OFF" | "NIGHT" | "LESSON" | "LIMIT"; message: string };
const clock = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
/** Closed at night, from the pupil's first lesson of the day to the last one, and after the daily limit. */
async function lockOf(studentId: string, rules: Rules, playSeconds: number): Promise<Lock | null> {
  if (!rules.enabled) return { reason: "OFF", message: "Maktab o‘yinni vaqtincha yopgan." };
  const minute = nowMinute();
  if (minute >= rules.closesAt || minute < rules.opensAt) return { reason: "NIGHT", message: `Hozir dam olish vaqti. O‘yin ${clock(rules.opensAt)} da ochiladi.` };
  if (rules.lessonLock) {
    const on = day(today());
    const inTerm = await db.term.count({ where: { startsOn: { lte: on }, endsOn: { gte: on } } });
    const c = inTerm ? await context(studentId, on) : null;
    const slots = c ? await db.timetableSlot.aggregate({ where: { active: true, weekday: on.getUTCDay() || 7, assignmentId: { in: c.assignments.map((a) => a.id) } }, _min: { startMinute: true }, _max: { endMinute: true } }) : null;
    const from = slots?._min.startMinute,
      to = slots?._max.endMinute;
    if (from != null && to != null && minute >= from && minute < to) return { reason: "LESSON", message: `Hozir dars vaqti. O‘yin ${clock(to)} da ochiladi.` };
  }
  if (playSeconds >= rules.dailyMinutes * 60) return { reason: "LIMIT", message: "Bugungi o‘yin vaqti tugadi. Konlar ishlayveradi, ertaga qaytib kel!" };
  return null;
}

/* ───────────── state ───────────── */
type World = { base: GameBase; list: GameBuilding[]; rules: Rules; now: Date; played: number };

const monthBefore = (month: string) => new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 2, 1)).toISOString().slice(0, 7);
/** A new month starts a new season; what was reached in the month just ended is kept for its rewards. */
function newMonth(base: GameBase, month: string) {
  if (base.month === month) return {};
  const kept = base.month === monthBefore(month);
  return { month, lastCollected: kept ? base.collected : 0, collected: 0, lastTrophies: kept ? base.trophies : 0, trophies: 0 };
}

/** Locks the pupil's base for this transaction, creating it on the first visit, and counts time and months. */
async function open(tx: Tx, studentId: string): Promise<World> {
  const month = today().slice(0, 7),
    on = day(today());
  const made = await tx.gameBase.createMany({ data: { studentId, gold: 500, month, playedOn: on, nick: newNick(), shieldUntil: new Date(Date.now() + SHIELD.start * 3600000) }, skipDuplicates: true });
  await tx.$queryRaw`SELECT 1 FROM "GameBase" WHERE "studentId" = ${studentId} FOR UPDATE`;
  if (made.count)
    await tx.gameBuilding.createMany({
      data: [
        { studentId, kind: "castle", x: 7, y: 7 },
        { studentId, kind: "mine", x: 4, y: 8 },
        { studentId, kind: "vault", x: 11, y: 8 },
        { studentId, kind: "hut", x: 8, y: 11 },
      ],
    });
  const now = new Date();
  let base = await tx.gameBase.findUniqueOrThrow({ where: { studentId } });
  const sameDay = base.playedOn.getTime() === on.getTime();
  // The page calls at least every 30 seconds while it is on screen; a longer gap means it was closed.
  const gap = (now.getTime() - base.seenAt.getTime()) / 1000;
  const played = gap > 0 && gap <= 60 ? Math.round(gap) : 0;
  base = await tx.gameBase.update({
    where: { studentId },
    data: {
      seenAt: now,
      playedOn: on,
      ...(sameDay ? {} : { playSeconds: 0 }),
      ...newMonth(base, month),
      ...(base.nick ? {} : { nick: newNick() }),
    },
  });
  return { base, list: await tx.gameBuilding.findMany({ where: { studentId }, orderBy: [{ y: "asc" }, { x: "asc" }] }), rules: await gameRules(tx), now, played: sameDay ? played : 0 };
}

/** What last month's gold is worth in coins now, or null if it was already taken. */
async function monthly(tx: Tx, w: World) {
  const taken = await tx.coinEntry.count({ where: { key: `game-month:${w.base.studentId}:${w.base.month}` } });
  const coins = Math.min(w.rules.monthlyCap, Math.floor((w.base.lastCollected * SHARE) / w.rules.goldPerCoin), Math.floor(w.base.gold / w.rules.goldPerCoin));
  return { taken: taken > 0, coins, collected: w.base.collected, lastCollected: w.base.lastCollected, cap: w.rules.monthlyCap };
}

/** Place in the season that ended last month. Bases not opened since then still hold it in "trophies". */
async function lastSeason(tx: Tx, w: World) {
  const { month, lastTrophies: mine, studentId } = w.base;
  const taken = await tx.coinEntry.count({ where: { key: `game-season:${studentId}:${month}` } });
  if (mine < 1) return { trophies: 0, place: 0, coins: 0, taken: taken > 0 };
  const above = await tx.gameBase.count({ where: { OR: [{ month, lastTrophies: { gt: mine } }, { month: monthBefore(month), trophies: { gt: mine } }] } });
  return { trophies: mine, place: above + 1, coins: seasonCoins(w.rules.seasonPrize, above + 1, mine), taken: taken > 0 };
}
const attacksToday = (tx: Tx, id: string) => tx.gameBattle.count({ where: { attackerId: id, onDate: day(today()), startedAt: { not: null } } });
const campOf = (w: World) => {
  const b = w.list.find((i) => i.kind === "camp");
  return b ? working(b, w.now) : 0;
};

async function view(tx: Tx, w: World, name: string, lock: Lock | null) {
  const { now, list, base, rules } = w;
  const news = await tx.gameBattle.aggregate({ where: { defenderId: base.studentId, finishedAt: { not: null }, seen: false }, _count: true, _sum: { loot: true } });
  return {
    now: now.getTime(),
    name,
    lock,
    secondsLeft: Math.max(0, rules.dailyMinutes * 60 - base.playSeconds),
    grid: GRID,
    gold: base.gold,
    capacity: capacity(list, now),
    coins: await balanceOf(tx, base.studentId, "SYSTEM"),
    goldPerCoin: rules.goldPerCoin,
    monthly: await monthly(tx, w),
    castle: castleLevel(list, now),
    builders: builders(list, now),
    kinds: KINDS,
    hutCoins: HUT_COINS,
    maxLevel: MAX_LEVEL,
    nick: base.nick,
    trophies: base.trophies,
    league: LEAGUES[leagueOf(base.trophies)].name,
    shieldUntil: base.shieldUntil && base.shieldUntil > now ? base.shieldUntil.getTime() : null,
    camp: campOf(w),
    attacksLeft: Math.max(0, rules.dailyAttacks - (await attacksToday(tx, base.studentId))),
    season: await lastSeason(tx, w),
    news: { attacks: news._count, lost: news._sum.loot ?? 0 },
    buildings: list.map((b) => ({ id: b.id, kind: b.kind, x: b.x, y: b.y, level: working(b, now), busy: !!b.readyAt && b.readyAt > now, startedAt: b.startedAt?.getTime() ?? null, readyAt: b.readyAt?.getTime() ?? null, gold: mined(b, now) })),
  };
}

/** Runs one action on the player's base and answers with the new state. */
async function act(req: Request, fn?: (tx: Tx, w: World) => Promise<object | void>, opts: { whenLocked?: boolean; rival?: string | null } = {}) {
  const s = await player(req);
  let extra: object | void;
  return db.$transaction(
    async (tx) => {
      // Two bases change: always lock them in the same order, or two attacks could wait for each other.
      if (opts.rival) await tx.$queryRaw`SELECT 1 FROM "GameBase" WHERE "studentId" IN (${s.id}, ${opts.rival}) ORDER BY "studentId" FOR UPDATE`;
      let w = await open(tx, s.id);
      w = { ...w, base: await dropLost(tx, w) };
      let lock = await lockOf(s.id, w.rules, w.base.playSeconds);
      // Waiting on a closed screen costs no play time.
      if (!lock && w.played) {
        w = { ...w, base: await tx.gameBase.update({ where: { studentId: s.id }, data: { playSeconds: { increment: w.played } } }) };
        lock = await lockOf(s.id, w.rules, w.base.playSeconds);
      }
      if (fn) {
        if (lock && !opts.whenLocked) throw new HttpException({ message: lock.message }, 423);
        extra = await fn(tx, w);
        w = { ...w, base: await tx.gameBase.findUniqueOrThrow({ where: { studentId: s.id } }), list: await tx.gameBuilding.findMany({ where: { studentId: s.id }, orderBy: [{ y: "asc" }, { x: "asc" }] }) };
      }
      return { ...(await view(tx, w, s.fullName, lock)), ...(extra ?? {}) };
    },
    { timeout: 15000, maxWait: 10000 },
  );
}

/* ───────────── battles ───────────── */
/** Hours of peace: for a new base, after a lost defence, after a successful one. */
const SHIELD = { start: 48, lost: 12, held: 3 };
const FOUND_MS = 5 * MINUTE;
/** A battle lasts two minutes at most; the rest is for a slow connection. */
const FIGHT_MS = 5 * MINUTE;
const LOSS = 8;
type Rival = { nick: string; castle: number; trophies: number; buildings: Placed[]; gold: number };
type Army = Record<string, number>;
const armyGold = (army: Army, level: number) => Object.entries(army).reduce((n, [k, c]) => n + c * battle.unitGold(k, level), 0);

/** A battle that was started and never reported (page closed) counts as a defeat. */
async function dropLost(tx: Tx, w: World) {
  const { count } = await tx.gameBattle.updateMany({ where: { attackerId: w.base.studentId, startedAt: { lt: new Date(w.now.getTime() - FIGHT_MS) }, finishedAt: null }, data: { finishedAt: w.now, trophies: -LOSS } });
  return count ? tx.gameBase.update({ where: { studentId: w.base.studentId }, data: { trophies: Math.max(0, w.base.trophies - LOSS * count) } }) : w.base;
}
/** Gold an attack could take: part of what waits in the mines and a small part of the treasury. */
function exposed(gold: number, list: GameBuilding[], now: Date) {
  const mines = list.filter((b) => b.kind === "mine").map((b) => ({ b, all: mined(b, now) }));
  const cap = LOOT_CAP[castleLevel(list, now) - 1];
  const fromMines = Math.min(cap, Math.floor(mines.reduce((n, m) => n + m.all, 0) * 0.4));
  return { mines, fromMines, total: Math.min(cap, fromMines + Math.floor(gold * 0.15)) };
}
/** Half pay against a weaker castle: looking for small bases must not be worth it. */
const worth = (mine: number, theirs: number) => (theirs < mine ? 0.5 : 1);

async function findRival(tx: Tx, w: World): Promise<{ id: string | null; rival: Rival }> {
  const me = w.base.studentId,
    castle = castleLevel(w.list, w.now),
    ago = (ms: number) => new Date(w.now.getTime() - ms);
  const recent = await tx.gameBattle.findMany({ where: { attackerId: me, defenderId: { not: null }, OR: [{ startedAt: { gt: ago(24 * 60 * MINUTE) } }, { startedAt: null }] }, select: { defenderId: true } });
  const list = await tx.gameBase.findMany({
    where: {
      studentId: { notIn: [me, ...recent.map((r) => r.defenderId!)] },
      student: { archivedAt: null },
      // Not while its owner is playing, and not a base left alone for weeks.
      seenAt: { lt: ago(2 * MINUTE), gt: ago(21 * 24 * 60 * MINUTE) },
      OR: [{ shieldUntil: null }, { shieldUntil: { lte: w.now } }],
      buildings: { some: { kind: "castle", level: { gte: castle - 1, lte: castle + 2 } } },
      defences: { none: { startedAt: { gt: ago(FIGHT_MS) }, finishedAt: null } },
    },
    include: { buildings: true },
    take: 300,
  });
  const fit = list.filter((b) => Math.abs(castleLevel(b.buildings, w.now) - castle) <= 1);
  const same = fit.filter((b) => castleLevel(b.buildings, w.now) === castle);
  const pool = same.length ? same : fit;
  const pick = pool[Math.floor(Math.random() * pool.length)];
  if (!pick) return { id: null, rival: { nick: "Mashq qal’asi", castle, trophies: 0, buildings: practiceBase(castle, Object.fromEntries(Object.entries(KINDS).map(([k, v]) => [k, v.count])), GRID), gold: PRACTICE_LOOT[castle - 1] } };
  const theirs = castleLevel(pick.buildings, w.now);
  return {
    id: pick.studentId,
    rival: {
      nick: pick.nick,
      castle: theirs,
      trophies: pick.month === w.base.month ? pick.trophies : 0,
      buildings: pick.buildings.map((b) => ({ kind: b.kind, x: b.x, y: b.y, size: KINDS[b.kind].size, level: working(b, w.now) })).filter((b) => b.level > 0),
      gold: Math.floor(exposed(pick.gold, pick.buildings, w.now).total * worth(castle, theirs)),
    },
  };
}
function readArmy(raw: unknown, camp: number): Army {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new BadRequestException("Qo‘shin noto‘g‘ri");
  const army: Army = {};
  let space = 0;
  for (const [k, n] of Object.entries(raw)) {
    if (!Object.hasOwn(battle.UNITS, k)) throw new BadRequestException("Qo‘shin noto‘g‘ri");
    const count = int(n, 0, 100, battle.UNITS[k].name);
    if (!count) continue;
    if (battle.UNITS[k].unlock > camp) throw new ConflictException(`${battle.UNITS[k].name} uchun qo‘shin maydonini ${battle.UNITS[k].unlock}-darajaga ko‘taring`);
    space += count * battle.UNITS[k].space;
    army[k] = count;
  }
  if (!space) throw new BadRequestException("Qo‘shin tanlang");
  if (space > battle.CAMP[camp - 1]) throw new ConflictException("Qo‘shin maydoniga sig‘maydi");
  return army;
}
function readDrops(raw: unknown): Drop[] {
  if (!Array.isArray(raw) || raw.length > 100) throw new BadRequestException("Jang yozuvi noto‘g‘ri");
  let last = 0;
  return raw.map((d) => {
    if (!Array.isArray(d) || d.length !== 4 || !Number.isInteger(d[0]) || d[0] < last || d[0] > battle.LIMIT || typeof d[1] !== "string" || !Object.hasOwn(battle.UNITS, d[1]) || !Number.isFinite(d[2]) || !Number.isFinite(d[3])) throw new BadRequestException("Jang yozuvi noto‘g‘ri");
    last = d[0];
    return [d[0], d[1], d[2], d[3]];
  });
}
/** Moves gold and trophies after a real battle and gives the defender a shield. */
async function settle(tx: Tx, w: World, b: GameBattle, percent: number, stars: number) {
  const rival = b.rival as unknown as Rival,
    mine = castleLevel(w.list, w.now),
    k = worth(mine, rival.castle),
    room = Math.max(0, capacity(w.list, w.now) - w.base.gold);
  let loot = 0,
    defenderTrophies = 0;
  const gain = stars ? Math.round(stars * 10 * k * (b.defenderId ? 1 : 0.5)) : -LOSS;
  if (!b.defenderId) loot = Math.min(room, Math.floor((rival.gold * percent) / 100));
  else {
    const base = await tx.gameBase.findUniqueOrThrow({ where: { studentId: b.defenderId }, include: { buildings: true } });
    const open = exposed(base.gold, base.buildings, w.now);
    // Never more than was shown before the attack.
    loot = Math.min(room, Math.floor((Math.min(rival.gold, open.total * k) * percent) / 100));
    let rest = Math.min(loot, open.fromMines);
    const gold = loot - rest;
    for (const m of open.mines) {
      const take = Math.min(rest, m.all);
      if (!take) continue;
      rest -= take;
      await tx.gameBuilding.update({ where: { id: m.b.id }, data: { stored: m.all - take, countedAt: w.now } });
    }
    const fresh = newMonth(base, w.base.month);
    const had = "trophies" in fresh ? 0 : base.trophies;
    defenderTrophies = stars ? -Math.min(had, stars * 4) : 6;
    await tx.gameBase.update({ where: { studentId: base.studentId }, data: { ...fresh, gold: base.gold - gold, trophies: had + defenderTrophies, shieldUntil: new Date(w.now.getTime() + (stars ? SHIELD.lost : SHIELD.held) * 3600000) } });
  }
  const trophies = Math.max(-w.base.trophies, gain);
  return { loot, trophies, defenderTrophies };
}

/** Takes gold and school coins for one step. */
async function pay(tx: Tx, w: World, gold: number, coins: number, reason: string) {
  if (w.base.gold < gold) throw new ConflictException("Oltin yetarli emas");
  if (coins) {
    await lockCoins(tx);
    if ((await balanceOf(tx, w.base.studentId, "SYSTEM")) < coins) throw new ConflictException("Tizim coin yetarli emas");
    await tx.coinEntry.create({ data: { studentId: w.base.studentId, kind: "SYSTEM", source: "SPEND", key: `game:${randomUUID()}`, amount: -coins, reason, onDate: day(today()) } });
  }
  if (gold) await tx.gameBase.update({ where: { studentId: w.base.studentId }, data: { gold: { decrement: gold } } });
}
const needBuilder = (w: World) => {
  const b = builders(w.list, w.now);
  if (b.busy >= b.total) throw new ConflictException("Hamma usta band. Birortasi bo‘shashini kuting.");
};
const coord = (v: unknown) => int(v, 0, GRID - 1, "Joy");

@Controller("api/game")
export class GameController {
  /** A signed-in pupil gets a link to their game. */
  @Post("ticket") async ticket(@Req() req: Request) {
    const u = await current(req);
    if (u.role !== "STUDENT" || u.reviewStatus !== "APPROVED") throw new ForbiddenException("O‘yin faqat o‘quvchilar uchun");
    const link = await db.studentLink.findFirst({ where: { userId: u.id, kind: "STUDENT", student: { archivedAt: null } }, select: { studentId: true } });
    if (!link) throw new NotFoundException("Profil biriktirilmagan");
    await syncCoins([link.studentId]);
    // After "#" the token never reaches server logs or other sites.
    return { path: `/game/#${makeToken(u.id, link.studentId)}` };
  }

  @Get("state") state(@Req() req: Request) {
    return act(req);
  }

  @Post("build") build(@Req() req: Request, @Body() raw: unknown) {
    const b = fields(raw, ["kind", "x", "y"]);
    const kind = text(b.kind, 20),
      k = kindOf(kind),
      x = coord(b.x),
      y = coord(b.y);
    return act(req, async (tx, w) => {
      const have = w.list.filter((i) => i.kind === kind).length;
      if (have >= k.count[castleLevel(w.list, w.now) - 1]) throw new ConflictException("Ko‘proq qurish uchun qal’ani ko‘taring");
      assertFree(w.list, k.size, x, y);
      if (k.minutes[0]) needBuilder(w);
      await pay(tx, w, k.gold[0], kind === "hut" ? HUT_COINS[have] : 0, `NIS GAME: ${have + 1}-usta`);
      await tx.gameBuilding.create({ data: { studentId: w.base.studentId, kind, x, y, countedAt: w.now, startedAt: w.now, readyAt: k.minutes[0] ? new Date(w.now.getTime() + k.minutes[0] * MINUTE) : null } });
    });
  }

  @Post("upgrade") upgrade(@Req() req: Request, @Body() raw: unknown) {
    const id = text(fields(raw, ["id"]).id, 60);
    return act(req, async (tx, w) => {
      const b = w.list.find((i) => i.id === id);
      if (!b) throw new NotFoundException("Bino topilmadi");
      const k = KINDS[b.kind];
      if (b.readyAt && b.readyAt > w.now) throw new ConflictException("Bino hali qurilyapti");
      if (b.level >= (k.levels ?? MAX_LEVEL)) throw new ConflictException("Eng yuqori daraja");
      if (b.kind !== "castle" && b.level >= castleLevel(w.list, w.now)) throw new ConflictException("Avval qal’ani ko‘taring");
      if (k.minutes[b.level]) needBuilder(w);
      await pay(tx, w, k.gold[b.level], k.coins?.[b.level] ?? 0, `NIS GAME: qal’a ${b.level + 1}-daraja`);
      // Settle a mine first, so gold already produced keeps the old rate.
      await tx.gameBuilding.update({ where: { id }, data: { stored: mined(b, w.now), countedAt: w.now, level: b.level + 1, startedAt: w.now, readyAt: k.minutes[b.level] ? new Date(w.now.getTime() + k.minutes[b.level] * MINUTE) : null } });
    });
  }

  @Post("move") move(@Req() req: Request, @Body() raw: unknown) {
    const b = fields(raw, ["id", "x", "y"]);
    const id = text(b.id, 60),
      x = coord(b.x),
      y = coord(b.y);
    return act(req, async (tx, w) => {
      const item = w.list.find((i) => i.id === id);
      if (!item) throw new NotFoundException("Bino topilmadi");
      assertFree(w.list, KINDS[item.kind].size, x, y, id);
      await tx.gameBuilding.update({ where: { id }, data: { x, y } });
    });
  }

  /** Empties the mines into the treasury, as far as there is room. */
  @Post("collect") collect(@Req() req: Request, @Body() raw: unknown) {
    fields(raw, []);
    return act(req, async (tx, w) => {
      let room = Math.max(0, capacity(w.list, w.now) - w.base.gold),
        got = 0;
      if (!room) throw new ConflictException("Xazina to‘la. Oltinni sarflang yoki xazinani kattalashtiring.");
      for (const b of w.list.filter((i) => i.kind === "mine")) {
        const all = mined(b, w.now),
          take = Math.min(all, room);
        if (!take) continue;
        room -= take;
        got += take;
        await tx.gameBuilding.update({ where: { id: b.id }, data: { stored: all - take, countedAt: w.now } });
      }
      if (got) await tx.gameBase.update({ where: { studentId: w.base.studentId }, data: { gold: { increment: got }, collected: { increment: got } } });
    });
  }

  /** School coins to gold. There is no way back except the monthly share. */
  @Post("donate") donate(@Req() req: Request, @Body() raw: unknown) {
    const coins = int(fields(raw, ["coins"]).coins, 1, 10000, "Coin");
    return act(req, async (tx, w) => {
      const gold = coins * w.rules.goldPerCoin;
      if (w.base.gold + gold > capacity(w.list, w.now)) throw new ConflictException("Xazinaga sig‘maydi. Kamroq coin kiriting.");
      await pay(tx, w, 0, coins, "NIS GAME: oltinga almashtirildi");
      await tx.gameBase.update({ where: { studentId: w.base.studentId }, data: { gold: { increment: gold } } });
    });
  }

  @Post("cashout") cashout(@Req() req: Request, @Body() raw: unknown) {
    fields(raw, []);
    return act(req, async (tx, w) => {
      const m = await monthly(tx, w);
      if (m.taken) throw new ConflictException("Bu oy coin olingan. Keyingi oy qaytib keling.");
      if (m.coins < 1) throw new ConflictException("Hozircha coinga almashtiradigan oltin yo‘q");
      await lockCoins(tx);
      await tx.gameBase.update({ where: { studentId: w.base.studentId }, data: { gold: { decrement: m.coins * w.rules.goldPerCoin } } });
      await tx.coinEntry.create({ data: { studentId: w.base.studentId, kind: "SYSTEM", source: "GAME", key: `game-month:${w.base.studentId}:${w.base.month}`, amount: m.coins, reason: "NIS GAME: oylik ulush", onDate: day(today()) } });
    });
  }
}

@Controller("api/game")
export class GameBattleController {
  /** Shows a base to attack. Nothing is paid yet. */
  @Post("rival") rival(@Req() req: Request, @Body() raw: unknown) {
    fields(raw, []);
    return act(req, async (tx, w) => {
      if (!campOf(w)) throw new ConflictException("Avval qo‘shin maydonini quring");
      if ((await attacksToday(tx, w.base.studentId)) >= w.rules.dailyAttacks) throw new ConflictException("Bugungi hujumlar tugadi. Ertaga davom etasiz.");
      const found = await findRival(tx, w);
      await tx.gameBattle.deleteMany({ where: { attackerId: w.base.studentId, startedAt: null } });
      const b = await tx.gameBattle.create({ data: { attackerId: w.base.studentId, defenderId: found.id, rival: found.rival, onDate: day(today()), createdAt: w.now } });
      return { rival: { id: b.id, practice: !found.id, ...found.rival } };
    });
  }

  @Post("attack") async attack(@Req() req: Request, @Body() raw: unknown) {
    const f = fields(raw, ["id", "army"]);
    const b = await this.mine(req, f.id);
    return act(
      req,
      async (tx, w) => {
        const camp = campOf(w),
          army = readArmy(f.army, camp);
        if ((await attacksToday(tx, w.base.studentId)) >= w.rules.dailyAttacks) throw new ConflictException("Bugungi hujumlar tugadi. Ertaga davom etasiz.");
        const defender = b.defenderId ? await tx.gameBase.findUnique({ where: { studentId: b.defenderId } }) : null;
        const fighting = b.defenderId ? await tx.gameBattle.count({ where: { defenderId: b.defenderId, startedAt: { gt: new Date(w.now.getTime() - FIGHT_MS) }, finishedAt: null } }) : 0;
        if (fighting || (defender?.shieldUntil && defender.shieldUntil > w.now)) throw new ConflictException("Bu qal’a hozir himoyada. Boshqa raqib tanlang.");
        await pay(tx, w, armyGold(army, camp), 0, "");
        const { count } = await tx.gameBattle.updateMany({ where: { id: b.id, startedAt: null, createdAt: { gt: new Date(w.now.getTime() - FOUND_MS) } }, data: { startedAt: w.now, onDate: day(today()), army, campLevel: camp } });
        if (!count) throw new ConflictException("Vaqt o‘tib ketdi. Raqibni qayta qidiring.");
        // Whoever attacks a pupil steps out from behind their own shield.
        if (b.defenderId) await tx.gameBase.update({ where: { studentId: w.base.studentId }, data: { shieldUntil: null } });
        return { battle: { id: b.id, army, camp } };
      },
      { rival: b.defenderId },
    );
  }

  /** The page reports where and when units were dropped; the result is computed here. */
  @Post("finish") async finish(@Req() req: Request, @Body() raw: unknown) {
    const f = fields(raw, ["id", "drops", "end"]);
    const drops = readDrops(f.drops),
      end = int(f.end, 0, battle.LIMIT, "Jang vaqti");
    const found = await this.mine(req, f.id);
    return act(
      req,
      async (tx, w) => {
        const b = await tx.gameBattle.findUnique({ where: { id: found.id } });
        if (!b?.startedAt || b.finishedAt) throw new ConflictException("Bu jang yakunlangan");
        if (end / battle.TICKS > (w.now.getTime() - b.startedAt.getTime()) / 1000 + 3) throw new BadRequestException("Jang vaqti noto‘g‘ri");
        const army = b.army as Army;
        const r = battle.replay((b.rival as unknown as Rival).buildings, army, b.campLevel, drops, end);
        if (!r) throw new BadRequestException("Jang yozuvi noto‘g‘ri");
        const s = await settle(tx, w, b, r.percent, r.stars);
        // Units that never went out come home, and their gold with them.
        const back = armyGold(r.left, b.campLevel);
        await tx.gameBase.update({ where: { studentId: w.base.studentId }, data: { gold: { increment: s.loot + back }, trophies: { increment: s.trophies } } });
        await tx.gameBattle.update({ where: { id: b.id }, data: { finishedAt: w.now, percent: r.percent, stars: r.stars, ...s } });
        return { result: { percent: r.percent, stars: r.stars, back, ...s } };
      },
      // Lessons or the daily limit may begin in the middle of a battle.
      { rival: found.defenderId, whenLocked: true },
    );
  }

  /** Recent battles and the season table. */
  @Post("journal") journal(@Req() req: Request, @Body() raw: unknown) {
    fields(raw, []);
    return act(req, async (tx, w) => {
      const me = w.base.studentId,
        month = w.base.month;
      const [battles, top, above, players] = await Promise.all([
        tx.gameBattle.findMany({ where: { finishedAt: { not: null }, OR: [{ attackerId: me }, { defenderId: me }] }, orderBy: { finishedAt: "desc" }, take: 20, include: { attacker: { select: { nick: true } } } }),
        tx.gameBase.findMany({ where: { month, trophies: { gt: 0 } }, orderBy: [{ trophies: "desc" }, { createdAt: "asc" }], take: 10, select: { studentId: true, nick: true, trophies: true } }),
        tx.gameBase.count({ where: { month, trophies: { gt: w.base.trophies } } }),
        tx.gameBase.count({ where: { month } }),
      ]);
      await tx.gameBattle.updateMany({ where: { defenderId: me, finishedAt: { not: null }, seen: false }, data: { seen: true } });
      return {
        journal: {
          place: above + 1,
          players,
          leagues: LEAGUES.map((l) => ({ name: l.name, from: l.from, coins: Math.round(w.rules.seasonPrize * l.share) })),
          prize: [1, 2, 3].map((p) => seasonCoins(w.rules.seasonPrize, p, 1)),
          top: top.map((t) => ({ nick: t.nick, trophies: t.trophies, league: LEAGUES[leagueOf(t.trophies)].name, me: t.studentId === me })),
          battles: battles.map((b) => {
            const mine = b.attackerId === me;
            return { mine, nick: mine ? (b.rival as unknown as Rival).nick : b.attacker.nick, at: b.finishedAt!.getTime(), stars: b.stars, percent: b.percent, loot: b.loot, trophies: mine ? b.trophies : b.defenderTrophies };
          }),
        },
      };
    });
  }

  /** Coins for the season that ended last month. */
  @Post("season") season(@Req() req: Request, @Body() raw: unknown) {
    fields(raw, []);
    return act(req, async (tx, w) => {
      const s = await lastSeason(tx, w);
      if (s.taken || s.coins < 1) throw new ConflictException("Mavsum mukofoti yo‘q yoki olingan");
      await lockCoins(tx);
      await tx.coinEntry.create({ data: { studentId: w.base.studentId, kind: "SYSTEM", source: "GAME", key: `game-season:${w.base.studentId}:${w.base.month}`, amount: s.coins, reason: `NIS GAME: mavsumda ${s.place}-o‘rin`, onDate: day(today()) } });
    });
  }

  private async mine(req: Request, id: unknown) {
    const s = await player(req);
    const b = await db.gameBattle.findFirst({ where: { id: text(id, 60), attackerId: s.id } });
    if (!b) throw new NotFoundException("Jang topilmadi");
    return b;
  }
}

/** Under api/coins/admin, so the "coins" permission covers it. */
@Controller("api/coins/admin/game")
export class GameRulesController {
  @Get() async get(@Req() req: Request) {
    await admin(req);
    const [players, today_, battles] = await Promise.all([db.gameBase.count(), db.gameBase.count({ where: { playedOn: day(today()) } }), db.gameBattle.count({ where: { onDate: day(today()), startedAt: { not: null } } })]);
    return { rules: await gameRules(), players, today: today_, battles };
  }

  /** Every pupil with their system coins and their game, the strongest first; "started: false" has never opened it. */
  @Get("players") async players(@Req() req: Request) {
    await admin(req);
    const now = new Date(),
      month = today().slice(0, 7),
      on = day(today());
    const [students, sums, bases, wins] = await Promise.all([
      db.student.findMany({ where: { archivedAt: null }, select: studentSelect() }),
      db.coinEntry.groupBy({ by: ["studentId"], where: { kind: "SYSTEM", voidedAt: null }, _sum: { amount: true } }),
      db.gameBase.findMany({ include: { buildings: true } }),
      db.gameBattle.groupBy({ by: ["attackerId"], where: { finishedAt: { not: null }, stars: { gt: 0 }, onDate: { gte: day(`${month}-01`) } }, _count: true }),
    ]);
    const coins = new Map(sums.map((s) => [s.studentId, s._sum.amount ?? 0])),
      won = new Map(wins.map((w) => [w.attackerId, w._count])),
      games = new Map(bases.map((b) => [b.studentId, b]));
    const items = students.map((s) => {
      const b = games.get(s.id),
        trophies = b?.month === month ? b.trophies : 0;
      return {
        ...flat(s),
        coins: coins.get(s.id) ?? 0,
        started: !!b,
        nick: b?.nick ?? "",
        gold: b?.gold ?? 0,
        castle: b ? castleLevel(b.buildings, now) : 0,
        power: b ? b.buildings.reduce((n, i) => n + Math.max(0, working(i, now)), 0) : 0,
        trophies,
        league: LEAGUES[leagueOf(trophies)].name,
        wins: won.get(s.id) ?? 0,
        seenAt: b?.seenAt ?? null,
        minutesToday: b && b.playedOn.getTime() === on.getTime() ? Math.round(b.playSeconds / 60) : 0,
      };
    });
    items.sort((a, b) => Number(b.started) - Number(a.started) || b.trophies - a.trophies || b.castle - a.castle || b.power - a.power || a.fullName.localeCompare(b.fullName));
    return { items };
  }

  /** One pupil's base as it stands now. Only reads: looking must not count as playing. */
  @Get("players/:id") async base(@Req() req: Request, @Param("id") id: string) {
    await admin(req);
    const now = new Date();
    const s = await db.student.findUnique({ where: { id }, select: studentSelect() });
    const b = await db.gameBase.findUnique({ where: { studentId: id }, include: { buildings: true } });
    if (!s || !b) throw new NotFoundException("Bu o‘quvchi hali o‘ynamagan");
    const name = { select: { student: { select: { fullName: true } } } };
    const battles = await db.gameBattle.findMany({ where: { finishedAt: { not: null }, OR: [{ attackerId: id }, { defenderId: id }] }, orderBy: { finishedAt: "desc" }, take: 10, include: { attacker: name, defender: name } });
    return {
      student: flat(s),
      nick: b.nick,
      gold: b.gold,
      capacity: capacity(b.buildings, now),
      grid: GRID,
      buildings: b.buildings.map((i) => ({ id: i.id, kind: i.kind, name: KINDS[i.kind].name, x: i.x, y: i.y, size: KINDS[i.kind].size, level: working(i, now), busy: !!i.readyAt && i.readyAt > now, gold: mined(i, now), hold: KINDS[i.kind].hold?.[working(i, now) - 1] ?? 0 })),
      battles: battles.map((g) => {
        const mine = g.attackerId === id;
        return { id: g.id, mine, rival: (mine ? g.defender : g.attacker)?.student.fullName ?? "Mashq qal’asi", at: g.finishedAt, stars: g.stars, percent: g.percent, loot: g.loot, trophies: mine ? g.trophies : g.defenderTrophies };
      }),
    };
  }

  @Post() async save(@Req() req: Request, @Body() raw: unknown) {
    const u = await admin(req);
    const b = fields(raw, [...KEYS, "enabled", "lessonLock"]);
    if (typeof b.enabled !== "boolean" || typeof b.lessonLock !== "boolean") throw new BadRequestException("Holatni tanlang");
    const value = { ...Object.fromEntries(KEYS.map((k) => [k, int(b[k], RULES[k].min, RULES[k].max, RULES[k].label)])), enabled: b.enabled, lessonLock: b.lessonLock };
    if ((value as unknown as Rules).opensAt >= (value as unknown as Rules).closesAt) throw new BadRequestException("Yopilish vaqti ochilish vaqtidan keyin bo‘lsin");
    await db.$transaction(async (tx) => {
      await tx.setting.upsert({ where: { key: "game" }, create: { key: "game", value }, update: { value } });
      await audit(tx, u, "GAME_RULES_SAVED", "game", value);
    });
    return gameRules();
  }
}
