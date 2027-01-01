/**
 * Coins: pupils earn them at school and spend them in the reward shop, the auction and NIS GAME.
 *
 * There are two kinds. ACADEMIC coins come from study (marks, conduct, attendance, teachers) and buy gifts.
 * SYSTEM coins come from everything else (daily visits, the game) and are spent in the game; an auction
 * bid may contain a limited share of them.
 *
 * Automatic coins (top marks, attendance streaks, excellent conduct, tuition paid on time) are never
 * written by the journal itself. syncCoins() compares the school records with the ledger and adds what is
 * missing or voids what no longer holds, so a corrected mark also corrects the coins, and running it
 * twice changes nothing. A pupil who has already spent such coins can end up below zero.
 */
import { BadRequestException, Body, ConflictException, Controller, ForbiddenException, Get, NotFoundException, Param, Post, Query, Req, Res } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import type { Request, Response } from "express";
import type { Prisma } from "@prisma/client";
import { current } from "./auth";
import { db } from "./database";
import { admin, date, fields, text } from "./academics";
import { audit, membership } from "./learning";
import { accrue } from "./finance";
import { child } from "./cabinet";
import { maxMark, optText, pageOf } from "./school";
import { rosterWhere } from "./roster";
import { today } from "./school-date";

type Tx = Prisma.TransactionClient;
type Db = Tx | typeof db;
const iso = (d: Date) => d.toISOString().slice(0, 10);
const day = (s: string) => new Date(s + "T00:00:00Z");
const tashkentDate = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: "Asia/Tashkent" });
const MONTHS = ["Yanvar", "Fevral", "Mart", "Aprel", "May", "Iyun", "Iyul", "Avgust", "Sentabr", "Oktabr", "Noyabr", "Dekabr"];
const AUTO = ["MARK", "STREAK", "CONDUCT", "PAYMENT"];
const PAGE = 25;

/** Every write to the ledger holds this lock until commit, so a balance cannot be spent twice. */
export const lockCoins = (tx: Tx) => tx.$executeRaw`SELECT pg_advisory_xact_lock(72030011)`;

/* ───────────── rules ───────────── */
/** Coins per event (0 switches the event off) and the limits that keep coins worth something. */
const RULES = {
  mark: { def: 5, min: 0, max: 1000, label: "A’lo baho" },
  marksPerDay: { def: 3, min: 1, max: 20, label: "Kunlik baho chegarasi" },
  streak: { def: 10, min: 0, max: 1000, label: "Davomat seriyasi" },
  streakDays: { def: 5, min: 2, max: 60, label: "Seriya uzunligi" },
  conduct: { def: 3, min: 0, max: 1000, label: "A’lo xulq" },
  conductPerDay: { def: 1, min: 1, max: 20, label: "Kunlik xulq chegarasi" },
  payment: { def: 20, min: 0, max: 1000, label: "O‘z vaqtida to‘lov" },
  teacherMonthly: { def: 200, min: 0, max: 100000, label: "O‘qituvchining oylik limiti" },
  teacherMax: { def: 10, min: 1, max: 1000, label: "Bir martalik coin" },
  visit: { def: 1, min: 0, max: 1000, label: "Har kungi kirish" },
  visitStreak: { def: 5, min: 0, max: 1000, label: "Kirish seriyasi" },
  visitDays: { def: 7, min: 2, max: 60, label: "Kirish seriyasi uzunligi" },
  auctionShare: { def: 20, min: 0, max: 100, label: "Auksionda tizim coin ulushi" },
} as const;
type RuleKey = keyof typeof RULES;
type Rules = Record<RuleKey, number> & { startsOn: string };

export async function coinRules(tx: Db = db): Promise<Rules> {
  const defaults = Object.fromEntries(Object.entries(RULES).map(([k, r]) => [k, r.def])) as Record<RuleKey, number>;
  const s =
    (await tx.setting.findUnique({ where: { key: "coins" } })) ??
    // Coins count from the month the module was first used; the owner can move the date.
    (await tx.setting.upsert({ where: { key: "coins" }, create: { key: "coins", value: { ...defaults, startsOn: today().slice(0, 8) + "01" } }, update: {} }));
  return { ...defaults, ...(s.value as object) } as Rules;
}

/** The mark that earns coins on the school's scale: 5 of 5, 9 of 10, 86 of 100. */
const topMark = (max: number) => (max === 5 ? 5 : max === 10 ? 9 : 86);

/* ───────────── automatic coins ───────────── */
type Entry = { id: string; studentId: string; source: string; key: string; onDate: Date; fromDate: Date | null; basis: number | null; voidedAt: Date | null; voidedById: string | null };
type Event = { key: string; studentId: string; on: string; value: number; reason: string };

export async function syncCoins(ids?: string[]) {
  await accrue();
  await db.$transaction(
    async (tx) => {
      await lockCoins(tx);
      const rules = await coinRules(tx),
        top = topMark(await maxMark(tx)),
        now = today();
      const students = (await tx.student.findMany({ where: { archivedAt: null, ...(ids ? { id: { in: ids } } : {}) }, select: { id: true } })).map((s) => s.id);
      if (!students.length) return;
      const inStudents = { studentId: { in: students } };
      const entries: Entry[] = await tx.coinEntry.findMany({
        where: { ...inStudents, source: { in: AUTO } },
        select: { id: true, studentId: true, source: true, key: true, onDate: true, fromDate: true, basis: true, voidedAt: true, voidedById: true },
      });
      const add: Prisma.CoinEntryCreateManyInput[] = [],
        voids: string[] = [],
        restores: string[] = [];
      const of = (source: string) => entries.filter((e) => e.source === source);
      /** Records are read from the start date, or from the oldest coin that still has to be checked. */
      const since = (list: Entry[]) => day(list.reduce((d, e) => (iso(e.fromDate ?? e.onDate) < d ? iso(e.fromDate ?? e.onDate) : d), rules.startsOn));

      /** One coin row per event, at most perDay events a day. */
      const settle = (source: string, events: Event[], rate: number, perDay: number, atLeast: number) => {
        const byKey = new Map(events.map((e) => [e.key, e]));
        const mine = new Map(of(source).map((e) => [e.key, e]));
        const perDayCount = new Map<string, number>();
        const bump = (studentId: string, on: string) => perDayCount.set(`${studentId}|${on}`, (perDayCount.get(`${studentId}|${on}`) ?? 0) + 1);
        const holds = (e: Entry) => (byKey.get(e.key)?.value ?? -1) >= (e.basis ?? 0);
        for (const e of mine.values()) {
          if (e.voidedAt) continue;
          if (holds(e)) bump(e.studentId, iso(e.onDate));
          else voids.push(e.id);
        }
        for (const v of [...events].sort((a, b) => a.on.localeCompare(b.on) || a.key.localeCompare(b.key))) {
          const old = mine.get(v.key);
          if (old && (!old.voidedAt || old.voidedById || !holds(old))) continue;
          const on = old ? iso(old.onDate) : v.on;
          if ((perDayCount.get(`${v.studentId}|${on}`) ?? 0) >= perDay) continue;
          if (old) restores.push(old.id);
          else if (rate > 0 && v.on >= rules.startsOn && v.value >= atLeast) add.push({ studentId: v.studentId, source, key: v.key, amount: rate, reason: v.reason, onDate: day(v.on), basis: v.value });
          else continue;
          bump(v.studentId, on);
        }
      };

      /* Top marks: lesson marks and checked tasks. */
      const markRows = of("MARK"),
        markFrom = since(markRows),
        floor = markRows.reduce((m, e) => Math.min(m, e.basis ?? m), top);
      const subject = { select: { subject: { select: { name: true } } } };
      const [marks, answers] = await Promise.all([
        tx.lessonMark.findMany({ where: { ...inStudents, mark: { gte: floor }, lesson: { lessonDate: { gte: markFrom } } }, select: { id: true, studentId: true, mark: true, lesson: { select: { lessonDate: true, slot: { select: { assignment: subject } } } } } }),
        tx.homeworkSubmission.findMany({ where: { ...inStudents, status: "REVIEWED", mark: { gte: floor }, reviewedAt: { gte: new Date(markFrom.getTime() - 5 * 3600000) } }, select: { id: true, studentId: true, mark: true, reviewedAt: true, homework: { select: { title: true, assignment: subject } } } }),
      ]);
      settle(
        "MARK",
        [
          ...marks.map((m) => ({ key: `mark:${m.id}`, studentId: m.studentId, on: iso(m.lesson.lessonDate), value: m.mark, reason: `${m.lesson.slot.assignment.subject.name}: ${m.mark} baho` })),
          ...answers.map((a) => ({ key: `task:${a.id}`, studentId: a.studentId, on: tashkentDate(a.reviewedAt!), value: a.mark!, reason: `${a.homework.assignment.subject.name} topshirig‘i: ${a.mark} baho` })),
        ],
        rules.mark,
        rules.marksPerDay,
        top,
      );

      /* Excellent conduct in a lesson. */
      const conduct = await tx.conductMark.findMany({ where: { ...inStudents, mark: { gte: 5 }, lesson: { lessonDate: { gte: since(of("CONDUCT")) } } }, select: { id: true, studentId: true, mark: true, lesson: { select: { lessonDate: true, slot: { select: { assignment: subject } } } } } });
      settle(
        "CONDUCT",
        conduct.map((m) => ({ key: `conduct:${m.id}`, studentId: m.studentId, on: iso(m.lesson.lessonDate), value: m.mark, reason: `${m.lesson.slot.assignment.subject.name}: a’lo xulq` })),
        rules.conduct,
        rules.conductPerDay,
        5,
      );

      /* Attendance streaks. */
      const calendar = await attendanceDays(tx, students, since(of("STREAK")), now);
      for (const studentId of students) {
        const days = calendar.get(studentId) ?? [];
        const mine = of("STREAK").filter((e) => e.studentId === studentId);
        const holds = (e: Entry) => {
          const span = days.filter((d) => d.on >= iso(e.fromDate!) && d.on <= iso(e.onDate));
          return !span.some((d) => d.kind === "BAD") && span.filter((d) => d.kind === "GOOD").length >= (e.basis ?? 0);
        };
        const active = mine.filter((e) => !e.voidedAt && (holds(e) || (voids.push(e.id), false)));
        for (const e of mine.filter((x) => x.voidedAt && !x.voidedById && holds(x)))
          if (!active.some((a) => a.fromDate! <= e.onDate && e.fromDate! <= a.onDate)) {
            restores.push(e.id);
            active.push(e);
          }
        // A new streak starts after the last one that was paid (or that an administrator cancelled).
        const closed = [...active, ...mine.filter((e) => e.voidedById)].reduce((d, e) => (iso(e.onDate) > d ? iso(e.onDate) : d), "");
        if (!rules.streak) continue;
        let run: string[] = [];
        for (const d of days) {
          if (d.on <= closed || d.on < rules.startsOn || d.kind === "NEUTRAL") continue;
          run = d.kind === "BAD" ? [] : [...run, d.on];
          if (run.length < rules.streakDays) continue;
          // Dates are part of the key together with the length: a voided row of other dates never blocks a new one.
          const key = `streak:${studentId}:${run[0]}:${d.on}`;
          if (!mine.some((e) => e.key === key)) add.push({ studentId, source: "STREAK", key, amount: rules.streak, reason: `${rules.streakDays} kun ketma-ket darsda`, onDate: day(d.on), fromDate: day(run[0]), basis: rules.streakDays });
          run = [];
        }
      }

      /* Tuition: everything charged up to and including the month is paid before the month ends. */
      const [charges, payments] = await Promise.all([
        tx.studentCharge.findMany({ where: inStudents, select: { studentId: true, month: true, amount: true } }),
        tx.financeTransaction.findMany({ where: { ...inStudents, voidedAt: null, kind: { in: ["INCOME", "EXPENSE"] } }, select: { studentId: true, kind: true, amount: true, occurredOn: true } }),
      ]);
      const paid: Event[] = [];
      for (const studentId of students) {
        const mineC = charges.filter((c) => c.studentId === studentId),
          mineP = payments.filter((p) => p.studentId === studentId);
        for (const month of new Set(mineC.map((c) => iso(c.month)))) {
          const next = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 1));
          const due = mineC.reduce((n, c) => n + (iso(c.month) <= month ? c.amount : 0), 0);
          const before = mineP.filter((p) => p.occurredOn < next);
          if (before.reduce((n, p) => n + (p.kind === "INCOME" ? p.amount : -p.amount), 0) < due) continue;
          const last = before.filter((p) => p.kind === "INCOME").reduce((d, p) => (iso(p.occurredOn) > d ? iso(p.occurredOn) : d), month);
          paid.push({ key: `pay:${studentId}:${month.slice(0, 7)}`, studentId, on: last, value: 1, reason: `${MONTHS[Number(month.slice(5, 7)) - 1]} oyi to‘lovi o‘z vaqtida` });
        }
      }
      // The coin belongs to the month, so the month of the start date still counts.
      const firstMonth = rules.startsOn.slice(0, 7);
      settle("PAYMENT", paid.filter((p) => p.key.slice(-7) >= firstMonth || of("PAYMENT").some((e) => e.key === p.key)).map((p) => ({ ...p, on: p.on < rules.startsOn ? rules.startsOn : p.on })), rules.payment, 99, 1);

      if (voids.length) await tx.coinEntry.updateMany({ where: { id: { in: voids } }, data: { voidedAt: new Date(), voidReason: "Jurnal yoki to‘lov tuzatildi" } });
      if (restores.length) await tx.coinEntry.updateMany({ where: { id: { in: restores } }, data: { voidedAt: null, voidReason: "" } });
      if (add.length) await tx.coinEntry.createMany({ data: add, skipDuplicates: true });
    },
    { timeout: 60000, maxWait: 20000 },
  );
}

type SchoolDay = { on: string; kind: "GOOD" | "BAD" | "NEUTRAL" };
/**
 * Finished school days per pupil. One unexcused absence breaks the streak; a day with only excused
 * absences (illness) neither adds to it nor breaks it. Today is left out: its lessons are still running.
 */
async function attendanceDays(tx: Tx, students: string[], from: Date, now: string) {
  const enrollments = await tx.enrollment.findMany({ where: { studentId: { in: students } }, select: { id: true, studentId: true } });
  const owner = new Map(enrollments.map((e) => [e.id, e.studentId]));
  const rows = await tx.attendance.groupBy({ by: ["enrollmentId", "lessonDate", "status"], where: { enrollmentId: { in: [...owner.keys()] }, lessonDate: { gte: from, lt: day(now) } }, orderBy: { lessonDate: "asc" } });
  const out = new Map<string, SchoolDay[]>();
  for (const r of rows) {
    const id = owner.get(r.enrollmentId)!,
      on = iso(r.lessonDate);
    const list = out.get(id) ?? (out.set(id, []).get(id) as SchoolDay[]);
    let d = list.find((x) => x.on === on);
    if (!d) list.push((d = { on, kind: "NEUTRAL" }));
    if (r.status === "ABSENT") d.kind = "BAD";
    else if (r.status !== "EXCUSED" && d.kind === "NEUTRAL") d.kind = "GOOD";
  }
  return out;
}

/** Days of the streak a pupil is on now, counted after the last paid one. */
async function streakNow(studentId: string, rules: Rules) {
  const last = await db.coinEntry.findFirst({ where: { studentId, source: "STREAK", OR: [{ voidedAt: null }, { voidedById: { not: null } }] }, orderBy: { onDate: "desc" }, select: { onDate: true } });
  const after = last ? iso(last.onDate) : "";
  const days = (await db.$transaction((tx) => attendanceDays(tx, [studentId], day(rules.startsOn), today()))).get(studentId) ?? [];
  let n = 0;
  for (const d of days) if (d.on > after) n = d.kind === "BAD" ? 0 : d.kind === "GOOD" ? n + 1 : n;
  return n;
}

export type CoinKind = "ACADEMIC" | "SYSTEM";
export async function balanceOf(tx: Db, studentId: string, kind: CoinKind) {
  const r = await tx.coinEntry.aggregate({ where: { studentId, kind, voidedAt: null }, _sum: { amount: true } });
  return r._sum.amount ?? 0;
}
export async function balancesOf(tx: Db, studentId: string) {
  const rows = await tx.coinEntry.groupBy({ by: ["kind"], where: { studentId, voidedAt: null }, _sum: { amount: true } });
  const of = (k: CoinKind) => rows.find((r) => r.kind === k)?._sum.amount ?? 0;
  return { academic: of("ACADEMIC"), system: of("SYSTEM") };
}

/** Counts today's visit of a pupil and pays for it; every visitDays-th day in a row brings the bonus. Runs once a day. */
async function visit(studentId: string) {
  const on = day(today()),
    key = `visit:${studentId}:${today()}`;
  if (await db.coinEntry.findUnique({ where: { key }, select: { id: true } })) return;
  const rules = await coinRules();
  if (!rules.visit && !rules.visitStreak) return;
  const yesterday = iso(new Date(on.getTime() - 86400000));
  const last = await db.coinEntry.findUnique({ where: { key: `visit:${studentId}:${yesterday}` }, select: { basis: true } });
  const days = (last?.basis ?? 0) + 1;
  const base = { studentId, kind: "SYSTEM", onDate: on, basis: days };
  const rows: Prisma.CoinEntryCreateManyInput[] = [{ ...base, source: "VISIT", key, amount: rules.visit, reason: "Bugun tizimga kirdi" }];
  if (rules.visitStreak && days % rules.visitDays === 0) rows.push({ ...base, source: "VISIT_STREAK", key: `visit-streak:${studentId}:${today()}`, amount: rules.visitStreak, reason: `${days} kun ketma-ket kirdi` });
  // Two tabs opened together: the unique key keeps one row.
  await db.coinEntry.createMany({ data: rows, skipDuplicates: true });
}

/** Days in a row up to today, or up to yesterday while today is not counted yet. */
async function visitsNow(studentId: string) {
  const on = day(today()).getTime();
  const rows = await db.coinEntry.findMany({ where: { studentId, source: "VISIT", onDate: { gte: new Date(on - 86400000) } }, orderBy: { onDate: "desc" }, take: 1, select: { basis: true } });
  return rows[0]?.basis ?? 0;
}

export function startCoins() {
  const tick = () => void syncCoins().catch((e) => console.error("Coin sync failed:", (e as Error).message));
  setTimeout(tick, 20000).unref();
  setInterval(tick, 10 * 60000).unref();
}

/* ───────────── HTTP ───────────── */
export function int(v: unknown, min: number, max: number, label: string) {
  if (typeof v !== "number" || !Number.isInteger(v) || v < min || v > max) throw new BadRequestException(`${label}: ${min}–${max} oralig‘ida butun son kiriting`);
  return v;
}
const monthStart = () => new Date(today().slice(0, 8) + "01T00:00:00+05:00");
const usedThisMonth = async (tx: Db, userId: string) => (await tx.coinEntry.aggregate({ where: { givenById: userId, source: "TEACHER", voidedAt: null, createdAt: { gte: monthStart() } }, _sum: { amount: true } }))._sum.amount ?? 0;
const entrySelect = { id: true, kind: true, source: true, amount: true, reason: true, onDate: true, createdAt: true, voidedAt: true, voidReason: true, givenBy: { select: { name: true } } } satisfies Prisma.CoinEntrySelect;
const rewardSelect = { id: true, name: true, description: true, price: true, stock: true, active: true, imageId: true } satisfies Prisma.RewardSelect;

/** Pupils a teacher may reward: those they teach, and their homeroom class. */
async function teacherGroups(userId: string) {
  const on = day(today());
  const year = { startsOn: { lte: on }, endsOn: { gte: on } };
  const [list, homerooms] = await Promise.all([
    db.teachingAssignment.findMany({ where: { teacherId: userId, active: true, schoolClass: { year } }, select: { id: true, classId: true, groupId: true, schoolClass: { select: { name: true } }, group: { select: { name: true } } } }),
    db.schoolClass.findMany({ where: { homeroomTeacherId: userId, year }, select: { id: true, name: true } }),
  ]);
  const units = new Map<string, { id: string; name: string; classId: string; groupId: string | null }>();
  for (const c of homerooms) units.set(c.id, { id: c.id, name: c.name, classId: c.id, groupId: null });
  for (const a of list) units.set(a.groupId ?? a.classId, { id: a.groupId ?? a.classId, name: a.group ? `${a.schoolClass.name} · ${a.group.name}` : a.schoolClass.name, classId: a.classId, groupId: a.groupId });
  return Promise.all(
    [...units.values()]
      .sort((a, b) => a.name.localeCompare(b.name, "uz", { numeric: true }))
      .map(async (g) => {
        const rows = await db.enrollment.findMany({ where: { AND: [rosterWhere(g), membership(on), { schoolClass: { year } }, { student: { archivedAt: null } }] }, select: { student: { select: { id: true, fullName: true } } }, orderBy: { student: { fullName: "asc" } } });
        return { id: g.id, name: g.name, students: rows.map((r) => r.student) };
      }),
  );
}

/** A gift or auction picture must be a small image this administrator has just uploaded. */
export async function checkImage(tx: Tx, id: string, userId: string) {
  const f = await tx.storedFile.findFirst({ where: { id, createdById: userId }, select: { mime: true, size: true } });
  if (!f || !["image/jpeg", "image/png", "image/webp"].includes(f.mime)) throw new BadRequestException("Rasm JPG, PNG yoki WEBP bo‘lsin");
  if (f.size > 3 * 1024 * 1024) throw new BadRequestException("Rasm 3 MB dan oshmasin");
}
/** Deletes a replaced picture unless something else still uses it. */
export const dropImage = (tx: Tx, id: string) => tx.storedFile.deleteMany({ where: { id, rewards: { none: {} }, auctions: { none: {} }, homework: { none: {} }, submissions: { none: {} } } });

/** Cancels an open order: the coins and the stock item go back. */
async function cancelOrder(tx: Tx, id: string, byId: string, note: string, studentId?: string) {
  await lockCoins(tx);
  const o = await tx.rewardOrder.findFirst({ where: { id, ...(studentId ? { studentId } : {}) } });
  if (!o) throw new NotFoundException("Buyurtma topilmadi");
  if (o.status !== "PENDING") throw new ConflictException("Buyurtma allaqachon yopilgan");
  await tx.coinEntry.update({ where: { key: `order:${o.id}` }, data: { voidedAt: new Date(), voidedById: byId, voidReason: "Buyurtma bekor qilindi" } });
  await tx.reward.updateMany({ where: { id: o.rewardId, stock: { not: null } }, data: { stock: { increment: 1 } } });
  return tx.rewardOrder.update({ where: { id: o.id }, data: { status: "CANCELLED", note, handledAt: new Date(), handledById: byId } });
}

@Controller("api/coins")
export class CoinsController {
  /* ───── Pupil and parent ───── */

  @Get("balance/:studentId") async balance(@Req() req: Request, @Param("studentId") id: string) {
    const { user } = await child(req, id);
    if (user.role === "STUDENT") await visit(id);
    await syncCoins([id]);
    const b = await balancesOf(db, id);
    // "balance" is what buys gifts; phone apps installed before the second kind existed read only that.
    return { balance: b.academic, ...b };
  }

  /** Balance, current streak, what earns coins, and every movement with its reason. */
  @Get("wallet/:studentId") async wallet(@Req() req: Request, @Param("studentId") id: string, @Query("page") p: unknown, @Query("kind") k: unknown) {
    const { user } = await child(req, id);
    const page = pageOf(p);
    if (user.role === "STUDENT") await visit(id);
    await syncCoins([id]);
    const rules = await coinRules(),
      where = { studentId: id, amount: { not: 0 }, ...(k === "ACADEMIC" || k === "SYSTEM" ? { kind: k } : {}) };
    const [items, total, sums, balances, streak, visits] = await Promise.all([
      db.coinEntry.findMany({ where, select: entrySelect, orderBy: [{ onDate: "desc" }, { createdAt: "desc" }, { id: "asc" }], skip: (page - 1) * PAGE, take: PAGE }),
      db.coinEntry.count({ where }),
      db.coinEntry.groupBy({ by: ["source"], where: { studentId: id, voidedAt: null }, _sum: { amount: true } }),
      balancesOf(db, id),
      streakNow(id, rules),
      visitsNow(id),
    ]);
    const sum = (f: (s: string) => boolean) => sums.filter((s) => f(s.source)).reduce((n, s) => n + (s._sum.amount ?? 0), 0);
    return {
      balance: balances.academic,
      ...balances,
      earned: sum((s) => s !== "SPEND"),
      spent: -sum((s) => s === "SPEND"),
      streak: { days: streak, goal: rules.streakDays, coins: rules.streak },
      visits: { days: visits, goal: rules.visitDays, coins: rules.visitStreak, daily: rules.visit },
      rules: { mark: rules.mark, topMark: topMark(await maxMark()), conduct: rules.conduct, payment: rules.payment, streak: rules.streak, streakDays: rules.streakDays },
      items: items.map((e) => ({ ...e, onDate: iso(e.onDate), givenBy: e.givenBy?.name ?? null })),
      total,
      page,
      pageSize: PAGE,
    };
  }

  @Get("shop/:studentId") async shop(@Req() req: Request, @Param("studentId") id: string) {
    const { user } = await child(req, id);
    await syncCoins([id]);
    const [balance, rewards, orders] = await Promise.all([
      balanceOf(db, id, "ACADEMIC"),
      db.reward.findMany({ where: { active: true }, select: rewardSelect, orderBy: [{ price: "asc" }, { name: "asc" }] }),
      db.rewardOrder.findMany({ where: { studentId: id }, select: { id: true, name: true, price: true, status: true, note: true, createdAt: true, handledAt: true }, orderBy: { createdAt: "desc" }, take: 50 }),
    ]);
    return { balance, canBuy: user.role === "STUDENT", rewards, orders };
  }

  @Post("buy") async buy(@Req() req: Request, @Body() raw: unknown) {
    const b = fields(raw, ["studentId", "rewardId", "price"]);
    const studentId = text(b.studentId, 60),
      rewardId = text(b.rewardId, 60);
    const { user } = await child(req, studentId);
    if (user.role !== "STUDENT") throw new ForbiddenException("Sovg‘ani o‘quvchi o‘z akkauntidan oladi");
    await syncCoins([studentId]);
    return db.$transaction(async (tx) => {
      await lockCoins(tx);
      if (!(await tx.student.findFirst({ where: { id: studentId, archivedAt: null } }))) throw new ConflictException("O‘quvchi arxivda");
      const r = await tx.reward.findFirst({ where: { id: rewardId, active: true } });
      if (!r) throw new NotFoundException("Sovg‘a topilmadi");
      if (r.price !== b.price) throw new ConflictException("Narx o‘zgargan. Sahifani yangilang.");
      if (r.stock !== null && r.stock < 1) throw new ConflictException("Sovg‘a tugagan");
      if ((await balanceOf(tx, studentId, "ACADEMIC")) < r.price) throw new ConflictException("Akademik coin yetarli emas");
      if (r.stock !== null) await tx.reward.update({ where: { id: r.id }, data: { stock: { decrement: 1 } } });
      const order = await tx.rewardOrder.create({ data: { rewardId: r.id, studentId, name: r.name, price: r.price } });
      await tx.coinEntry.create({ data: { studentId, source: "SPEND", key: `order:${order.id}`, amount: -r.price, reason: `Sovg‘a: ${r.name}`, onDate: day(today()) } });
      return { id: order.id, balance: await balanceOf(tx, studentId, "ACADEMIC") };
    });
  }

  @Post("orders/:id/cancel") async cancelMine(@Req() req: Request, @Param("id") id: string, @Body() raw: unknown) {
    const studentId = text(fields(raw, ["studentId"]).studentId, 60);
    const { user } = await child(req, studentId);
    if (user.role !== "STUDENT") throw new ForbiddenException();
    await db.$transaction((tx) => cancelOrder(tx, id, user.id, "O‘quvchi bekor qildi", studentId));
    return { ok: true };
  }

  /** Gift picture. Open to anyone who has its random id (an <img> cannot send the app's token); only files used by a gift or an auction are served. */
  @Get("image/:id") async image(@Res() res: Response, @Param("id") id: string) {
    const f = await db.storedFile.findFirst({ where: { id, OR: [{ rewards: { some: {} } }, { auctions: { some: {} } }] } });
    if (!f || !f.mime.startsWith("image/")) throw new NotFoundException();
    res.setHeader("Content-Type", f.mime);
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Content-Security-Policy", "default-src 'none'; sandbox");
    res.setHeader("Cache-Control", "public, max-age=2592000, immutable");
    res.send(Buffer.from(f.data));
  }

  /* ───── Teacher ───── */

  @Get("teacher") async teacher(@Req() req: Request) {
    const u = await current(req);
    if (u.role !== "TEACHER") throw new ForbiddenException();
    const rules = await coinRules();
    const [groups, used, recent] = await Promise.all([
      teacherGroups(u.id),
      usedThisMonth(db, u.id),
      db.coinEntry.findMany({ where: { givenById: u.id, source: "TEACHER" }, select: { ...entrySelect, student: { select: { fullName: true } } }, orderBy: { createdAt: "desc" }, take: 30 }),
    ]);
    return { groups, limit: rules.teacherMonthly, used, maxOnce: rules.teacherMax, recent: recent.map(({ givenBy: _g, ...e }) => ({ ...e, onDate: iso(e.onDate), student: e.student.fullName })) };
  }

  /** Coins by hand. A teacher has a monthly limit, rewards only pupils they teach and gives academic coins; an administrator has no limit and picks the kind. */
  @Post("give") async give(@Req() req: Request, @Body() raw: unknown) {
    const u = await current(req);
    if (u.role !== "TEACHER" && u.role !== "ADMIN") throw new ForbiddenException();
    const b = fields(raw, ["studentIds", "amount", "reason", "kind"]);
    const kind: CoinKind = b.kind === "SYSTEM" ? "SYSTEM" : "ACADEMIC";
    if (b.kind !== undefined && b.kind !== kind) throw new BadRequestException("Coin turini tanlang");
    if (kind === "SYSTEM" && u.role !== "ADMIN") throw new ForbiddenException("O‘qituvchi faqat akademik coin beradi");
    const reason = text(b.reason, 150);
    if (reason.length < 3) throw new BadRequestException("Sababini yozing");
    if (!Array.isArray(b.studentIds) || !b.studentIds.length || b.studentIds.length > 60) throw new BadRequestException("O‘quvchini tanlang");
    const ids = [...new Set(b.studentIds.map((x) => text(x, 60)))];
    const rules = await coinRules();
    const teacher = u.role === "TEACHER";
    const amount = int(b.amount, 1, teacher ? rules.teacherMax : 1000, "Coin");
    if (teacher) {
      const mine = new Set((await teacherGroups(u.id)).flatMap((g) => g.students.map((s) => s.id)));
      if (ids.some((id) => !mine.has(id))) throw new ForbiddenException("Faqat o‘zingiz dars beradigan o‘quvchiga coin bera olasiz");
    }
    return db.$transaction(async (tx) => {
      await lockCoins(tx);
      if ((await tx.student.count({ where: { id: { in: ids }, archivedAt: null } })) !== ids.length) throw new NotFoundException("O‘quvchi topilmadi");
      if (teacher) {
        const left = rules.teacherMonthly - (await usedThisMonth(tx, u.id));
        if (amount * ids.length > left) throw new ConflictException(`Oylik limitingizdan ${Math.max(0, left)} coin qoldi`);
      }
      await tx.coinEntry.createMany({ data: ids.map((studentId) => ({ studentId, kind, source: "TEACHER", key: `give:${randomUUID()}`, amount, reason, onDate: day(today()), givenById: u.id })) });
      await audit(tx, u, "COINS_GIVEN", ids.length === 1 ? ids[0] : "many", { amount, reason, kind, students: ids.length });
      return { ok: true, count: ids.length };
    });
  }

  /* ───── Administration ───── */

  @Get("admin/overview") async overview(@Req() req: Request) {
    await admin(req);
    await syncCoins();
    const [bySource, pending] = await Promise.all([
      db.coinEntry.groupBy({ by: ["source", "kind"], where: { voidedAt: null, student: { archivedAt: null } }, _sum: { amount: true } }),
      db.rewardOrder.count({ where: { status: "PENDING" } }),
    ]);
    const sum = (f: (s: { source: string; kind: string }) => boolean) => bySource.filter(f).reduce((n, s) => n + (s._sum.amount ?? 0), 0);
    return { earned: sum((s) => s.source !== "SPEND"), spent: -sum((s) => s.source === "SPEND"), academic: sum((s) => s.kind === "ACADEMIC"), system: sum((s) => s.kind === "SYSTEM"), pending, rules: await coinRules(), limits: RULES, topMark: topMark(await maxMark()) };
  }

  @Post("admin/rules") async saveRules(@Req() req: Request, @Body() raw: unknown) {
    const u = await admin(req);
    const keys = Object.keys(RULES) as RuleKey[];
    const b = fields(raw, [...keys, "startsOn"]);
    const startsOn = iso(date(b.startsOn));
    if (startsOn > today()) throw new BadRequestException("Boshlanish sanasi bugundan keyin bo‘lmasin");
    const value = { ...Object.fromEntries(keys.map((k) => [k, int(b[k], RULES[k].min, RULES[k].max, RULES[k].label)])), startsOn };
    await db.$transaction(async (tx) => {
      await tx.setting.upsert({ where: { key: "coins" }, create: { key: "coins", value }, update: { value } });
      await audit(tx, u, "COIN_RULES_SAVED", "coins", value);
    });
    return coinRules();
  }

  @Get("admin/rewards") async rewards(@Req() req: Request) {
    await admin(req);
    const items = await db.reward.findMany({ select: { ...rewardSelect, _count: { select: { orders: { where: { status: { not: "CANCELLED" } } } } } }, orderBy: [{ active: "desc" }, { price: "asc" }, { name: "asc" }] });
    return { items: items.map(({ _count, ...r }) => ({ ...r, ordered: _count.orders })) };
  }

  @Post("admin/rewards") createReward(@Req() req: Request, @Body() raw: unknown) {
    return this.saveReward(req, null, raw);
  }
  @Post("admin/rewards/:id") updateReward(@Req() req: Request, @Param("id") id: string, @Body() raw: unknown) {
    return this.saveReward(req, id, raw);
  }
  private async saveReward(req: Request, id: string | null, raw: unknown) {
    const u = await admin(req);
    const b = fields(raw, ["name", "description", "price", "stock", "active", "imageId"]);
    if (typeof b.active !== "boolean") throw new BadRequestException("Holatni tanlang");
    const data = {
      name: text(b.name, 80),
      description: optText(b.description, 400) ?? "",
      price: int(b.price, 1, 1000000, "Narx"),
      stock: b.stock === null ? null : int(b.stock, 0, 100000, "Soni"),
      active: b.active,
      imageId: optText(b.imageId, 60),
    };
    return db.$transaction(async (tx) => {
      await lockCoins(tx);
      const old = id ? await tx.reward.findUnique({ where: { id } }) : null;
      if (id && !old) throw new NotFoundException("Sovg‘a topilmadi");
      if (data.imageId && data.imageId !== old?.imageId) await checkImage(tx, data.imageId, u.id);
      const saved = id ? await tx.reward.update({ where: { id }, data, select: rewardSelect }) : await tx.reward.create({ data, select: rewardSelect });
      if (old?.imageId && old.imageId !== data.imageId) await dropImage(tx, old.imageId);
      await audit(tx, u, id ? "REWARD_UPDATED" : "REWARD_CREATED", saved.id, { name: data.name, price: data.price, stock: data.stock, active: data.active });
      return saved;
    });
  }

  @Get("admin/orders") async orders(@Req() req: Request, @Query("status") status: unknown, @Query("page") p: unknown) {
    await admin(req);
    const page = pageOf(p);
    const where = status === "PENDING" || status === "GIVEN" || status === "CANCELLED" ? { status } : {};
    const [items, total] = await Promise.all([
      db.rewardOrder.findMany({ where, include: { student: { select: studentSelect() }, reward: { select: { imageId: true } } }, orderBy: { createdAt: status === "PENDING" ? "asc" : "desc" }, skip: (page - 1) * PAGE, take: PAGE }),
      db.rewardOrder.count({ where }),
    ]);
    return { items: items.map(({ student, reward, ...o }) => ({ ...o, imageId: reward.imageId, student: flat(student) })), total, page, pageSize: PAGE };
  }

  @Post("admin/orders/:id/give") async giveOrder(@Req() req: Request, @Param("id") id: string) {
    const u = await admin(req);
    return db.$transaction(async (tx) => {
      const r = await tx.rewardOrder.updateMany({ where: { id, status: "PENDING" }, data: { status: "GIVEN", handledAt: new Date(), handledById: u.id } });
      if (!r.count) throw new ConflictException("Buyurtma allaqachon yopilgan");
      await audit(tx, u, "REWARD_GIVEN", id, {});
      return { ok: true };
    });
  }

  @Post("admin/orders/:id/cancel") async cancelOrder(@Req() req: Request, @Param("id") id: string, @Body() raw: unknown) {
    const u = await admin(req);
    const note = text(fields(raw, ["note"]).note, 200);
    await db.$transaction(async (tx) => {
      await cancelOrder(tx, id, u.id, note);
      await audit(tx, u, "REWARD_CANCELLED", id, { note });
    });
    return { ok: true };
  }

  /** Pupils by academic coins, richest first. */
  @Get("admin/students") async students(@Req() req: Request, @Query("q") q: unknown, @Query("page") p: unknown) {
    await admin(req);
    const page = pageOf(p),
      search = optText(q, 100);
    const [list, sums] = await Promise.all([
      db.student.findMany({ where: { archivedAt: null, ...(search ? { OR: [{ fullName: { contains: search, mode: "insensitive" } }, { code: { contains: search, mode: "insensitive" } }] } : {}) }, select: studentSelect() }),
      db.coinEntry.groupBy({ by: ["studentId", "source", "kind"], where: { voidedAt: null }, _sum: { amount: true } }),
    ]);
    const totals = new Map<string, { earned: number; spent: number; academic: number; system: number }>();
    for (const s of sums) {
      const t = totals.get(s.studentId) ?? { earned: 0, spent: 0, academic: 0, system: 0 };
      t[s.kind === "SYSTEM" ? "system" : "academic"] += s._sum.amount ?? 0;
      if (s.source === "SPEND") t.spent -= s._sum.amount ?? 0;
      else t.earned += s._sum.amount ?? 0;
      totals.set(s.studentId, t);
    }
    const rows = list
      .map((s) => ({ ...flat(s), ...(totals.get(s.id) ?? { earned: 0, spent: 0, academic: 0, system: 0 }) }))
      .sort((a, b) => b.academic - a.academic || b.system - a.system || a.fullName.localeCompare(b.fullName));
    return { items: rows.slice((page - 1) * PAGE, page * PAGE), total: rows.length, page, pageSize: PAGE };
  }

  @Get("admin/students/:id") async studentEntries(@Req() req: Request, @Param("id") id: string) {
    await admin(req);
    const s = await db.student.findUnique({ where: { id }, select: studentSelect() });
    if (!s) throw new NotFoundException("O‘quvchi topilmadi");
    const items = await db.coinEntry.findMany({ where: { studentId: id, amount: { not: 0 } }, select: entrySelect, orderBy: [{ onDate: "desc" }, { createdAt: "desc" }], take: 200 });
    return { student: flat(s), ...(await balancesOf(db, id)), items: items.map((e) => ({ ...e, onDate: iso(e.onDate), givenBy: e.givenBy?.name ?? null })) };
  }

  @Post("admin/entries/:id/void") async voidEntry(@Req() req: Request, @Param("id") id: string, @Body() raw: unknown) {
    const u = await admin(req);
    const reason = text(fields(raw, ["reason"]).reason, 200);
    return db.$transaction(async (tx) => {
      await lockCoins(tx);
      const e = await tx.coinEntry.findUnique({ where: { id } });
      if (!e) throw new NotFoundException();
      if (e.source === "SPEND") throw new BadRequestException("Sarflangan coin bu yerda bekor qilinmaydi. Sovg‘a buyurtmasini yoki auksionni o‘z bo‘limida bekor qiling.");
      if (e.voidedAt) throw new ConflictException("Allaqachon bekor qilingan");
      await tx.coinEntry.update({ where: { id }, data: { voidedAt: new Date(), voidedById: u.id, voidReason: reason } });
      await audit(tx, u, "COINS_VOIDED", id, { amount: e.amount, reason });
      return { ok: true };
    });
  }
}

/** A pupil with their class today. */
export function studentSelect() {
  const on = day(today());
  return { id: true, code: true, fullName: true, enrollments: { where: { ...membership(on), year: { startsOn: { lte: on }, endsOn: { gte: on } } }, select: { schoolClass: { select: { name: true } } }, take: 1 } } satisfies Prisma.StudentSelect;
}
export const flat = (s: { id: string; code: string; fullName: string; enrollments: { schoolClass: { name: string } }[] }) => ({ id: s.id, code: s.code, fullName: s.fullName, className: s.enrollments[0]?.schoolClass.name ?? null });
