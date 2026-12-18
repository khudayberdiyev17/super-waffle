/**
 * Ota-onaga xabarlar: absence, low marks and tuition debt.
 *
 * A background loop in the API looks at fresh journal data once a minute and queues one
 * Notification per guardian phone. The short delay (setting "delay", 10 minutes by default) lets a
 * teacher fix a wrong click before any message leaves; every message is checked again just before
 * it is sent and is cancelled when the reason has gone (the pupil was marked present, the mark changed).
 *
 * Channels:
 *  - TELEGRAM: a separate Telethon worker (apps/telegram) claims messages through
 *    /api/notify/worker/* with a shared token and sends them from the school's Telegram account.
 *    A phone that has no Telegram falls back to SMS.
 *  - SMS: sent from this process through Eskiz (notify.eskiz.uz), configured in
 *    Sozlamalar → Integratsiyalar (or the older ESKIZ_* environment variables).
 *
 * Message texts are templates the owner edits in Sozlamalar → Integratsiyalar (integrations.ts).
 *
 * Nothing is sent until the owner turns notifications on in Sozlamalar → Xabarnomalar.
 */
import { BadRequestException, Body, Controller, Get, NotFoundException, Param, Post, Query, Req, UnauthorizedException } from "@nestjs/common";
import type { Request } from "express";
import { current } from "./auth";
import { db } from "./database";
import { admin, fields } from "./academics";
import { audit } from "./learning";
import { today } from "./school-date";
import { maxMark, optText, pageOf } from "./school";
import { accrue, studentBalances } from "./finance";
import { gradeRule } from "./grades";
import { eskizCreds, notifyTemplates, render, sendSms, telegramApi, telegramSeen, telegramTokenSet, workerAuth, type TemplateKind } from "./integrations";

export type NotifySettings = {
  enabled: boolean;
  telegram: boolean;
  sms: boolean;
  absent: boolean;
  /** FIRST: one message for the first missed lesson of the day; EACH: one per missed lesson. */
  absentMode: "FIRST" | "EACH";
  lowMark: boolean;
  /** Marks up to and including this value count as low. */
  lowMarkMax: number;
  debt: boolean;
  /** Day of month from which a debt reminder goes out (once a month). */
  debtDay: number;
  /** Debts smaller than this (so‘m) are not reminded. */
  debtMin: number;
  /** Minutes to wait before sending, so a teacher can correct a mistake. */
  delay: number;
};
const DEFAULTS: NotifySettings = { enabled: false, telegram: false, sms: true, absent: true, absentMode: "FIRST", lowMark: true, lowMarkMax: 2, debt: true, debtDay: 10, debtMin: 100000, delay: 10 };
const MINUTE = 60000;
const iso = (d: Date) => d.toISOString().slice(0, 10);
const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
const MONTHS = ["yanvar", "fevral", "mart", "aprel", "may", "iyun", "iyul", "avgust", "sentabr", "oktabr", "noyabr", "dekabr"];
/** "10-dekabr" */
const uzDay = (d: Date) => `${d.getUTCDate()}-${MONTHS[d.getUTCMonth()]}`;
const money = (n: number) => n.toLocaleString("ru-RU").replace(/ /g, " ");

export async function notifySettings(): Promise<NotifySettings> {
  const s = await db.setting.findUnique({ where: { key: "notify" } });
  return { ...DEFAULTS, ...((s?.value ?? {}) as Partial<NotifySettings>) };
}
/** Digits only, Uzbek numbers as 998XXXXXXXXX; null when it is not a mobile number. */
export function normalPhone(v: string) {
  let d = v.replace(/\D/g, "");
  if (d.length === 9) d = "998" + d;
  return /^998\d{9}$/.test(d) ? d : null;
}
const firstName = (full: string) => full.split(" ").slice(1).join(" ") || full;

/** Guardian and parent-account phones of a pupil, without duplicates. */
async function recipients(studentId: string) {
  const [guardians, parents] = await Promise.all([
    db.guardianStudent.findMany({ where: { studentId }, select: { guardian: { select: { fullName: true, phone: true } } } }),
    db.studentLink.findMany({ where: { studentId, kind: "PARENT", user: { active: true } }, select: { user: { select: { name: true, phone: true } } } }),
  ]);
  const out = new Map<string, string>();
  for (const g of guardians) {
    const p = normalPhone(g.guardian.phone);
    if (p && !out.has(p)) out.set(p, g.guardian.fullName);
  }
  for (const l of parents) {
    const p = l.user.phone && normalPhone(l.user.phone);
    if (p && !out.has(p)) out.set(p, l.user.name);
  }
  return [...out.entries()].map(([phone, name]) => ({ phone, name }));
}

/** Queue one message per phone; an existing dedupe key means it was queued before. */
async function queue(s: NotifySettings, kind: string, studentId: string, key: string, text: string) {
  const channel = s.telegram ? "TELEGRAM" : s.sms ? "SMS" : null;
  if (!channel) return 0;
  let n = 0;
  for (const r of await recipients(studentId)) {
    const res = await db.notification.createMany({
      data: [{ kind, studentId, phone: r.phone, recipient: r.name, text, channel, dedupeKey: `${key}:${r.phone}` }],
      skipDuplicates: true,
    });
    n += res.count;
  }
  return n;
}

/* ───────────── Finding events ───────────── */

async function scanAbsences(s: NotifySettings, school: string, tpl: Record<TemplateKind, string>) {
  const on = new Date(today() + "T00:00:00Z");
  const settled = new Date(Date.now() - s.delay * MINUTE);
  const rows = await db.attendance.findMany({
    where: { lessonDate: on, status: "ABSENT", updatedAt: { lte: settled } },
    select: { id: true, slotId: true, enrollment: { select: { studentId: true, student: { select: { fullName: true } } } }, slot: { select: { startMinute: true, assignment: { select: { subject: { select: { name: true } } } } } } },
    orderBy: { slot: { startMinute: "asc" } },
  });
  for (const r of rows) {
    const st = r.enrollment.student;
    const key = s.absentMode === "FIRST" ? `ABSENT:${r.enrollment.studentId}:${iso(on)}` : `ABSENT:${r.id}`;
    const text = render(tpl.ABSENT, { oquvchi: st.fullName, sana: uzDay(on), vaqt: hhmm(r.slot.startMinute), fan: r.slot.assignment.subject.name, maktab: school });
    await queue(s, "ABSENT", r.enrollment.studentId, key, text);
  }
}

async function scanLowMarks(s: NotifySettings, school: string, tpl: Record<TemplateKind, string>) {
  const settled = new Date(Date.now() - s.delay * MINUTE);
  const since = new Date(Date.now() - 24 * 60 * MINUTE);
  const rows = await db.lessonMark.findMany({
    where: { mark: { lte: s.lowMarkMax }, updatedAt: { lte: settled, gte: since } },
    select: { id: true, mark: true, studentId: true, student: { select: { fullName: true } }, lesson: { select: { lessonDate: true, slot: { select: { assignment: { select: { subject: { select: { name: true } } } } } } } } },
  });
  const max = await maxMark();
  for (const r of rows) {
    if (iso(r.lesson.lessonDate) !== today()) continue; // only today's lessons, never old journal fixes
    const text = render(tpl.LOW_MARK, { oquvchi: r.student.fullName, sana: uzDay(r.lesson.lessonDate), fan: r.lesson.slot.assignment.subject.name, baho: r.mark, shkala: max, maktab: school });
    await queue(s, "LOW_MARK", r.studentId, `LOW_MARK:${r.id}`, text);
  }
}

async function scanDebts(s: NotifySettings, school: string, tpl: Record<TemplateKind, string>) {
  const now = today();
  if (Number(now.slice(8, 10)) < s.debtDay) return;
  const month = now.slice(0, 7);
  // Once a month: skip when this month's reminders were already queued.
  if (await db.notification.findFirst({ where: { kind: "DEBT", dedupeKey: { startsWith: `DEBT:${month}:` } } })) return;
  await accrue();
  const students = await db.student.findMany({ where: { archivedAt: null, contracts: { some: {} } }, select: { id: true, fullName: true } });
  const balances = await studentBalances(db, students.map((x) => x.id));
  for (const st of students) {
    const b = balances.get(st.id);
    if (!b || b.balance < Math.max(1, s.debtMin)) continue;
    const text = render(tpl.DEBT, { oquvchi: st.fullName, summa: money(b.balance), oy: MONTHS[Number(month.slice(5, 7)) - 1], maktab: school });
    await queue(s, "DEBT", st.id, `DEBT:${month}:${st.id}`, text);
  }
}

/** Is the reason for a queued message still true? (Teacher may have fixed the journal.) */
async function stillValid(n: { kind: string; dedupeKey: string; studentId: string | null }, s: NotifySettings) {
  if (!s.enabled) return false;
  const parts = n.dedupeKey.split(":");
  if (n.kind === "ABSENT") {
    if (parts.length === 4) return !!(await db.attendance.findFirst({ where: { enrollment: { studentId: parts[1] }, lessonDate: new Date(parts[2] + "T00:00:00Z"), status: "ABSENT" } }));
    return !!(await db.attendance.findFirst({ where: { id: parts[1], status: "ABSENT" } }));
  }
  if (n.kind === "LOW_MARK") return !!(await db.lessonMark.findFirst({ where: { id: parts[1], mark: { lte: s.lowMarkMax } } }));
  if (n.kind === "DEBT" && n.studentId) return ((await studentBalances(db, [n.studentId])).get(n.studentId)?.balance ?? 0) >= Math.max(1, s.debtMin);
  return true;
}

async function failOrRetry(id: string, attempts: number, error: string, fallbackSms: boolean) {
  if (fallbackSms) {
    await db.notification.update({ where: { id }, data: { channel: "SMS", status: "PENDING", error: error.slice(0, 300), claimedAt: null } });
    return;
  }
  const last = attempts >= 3;
  await db.notification.update({ where: { id }, data: { status: last ? "FAILED" : "PENDING", error: error.slice(0, 300), claimedAt: null, sendAfter: new Date(Date.now() + 5 * MINUTE * attempts) } });
}

async function sendPendingSms(s: NotifySettings) {
  const rows = await db.notification.findMany({ where: { status: "PENDING", channel: "SMS", sendAfter: { lte: new Date() } }, orderBy: { createdAt: "asc" }, take: 30 });
  for (const n of rows) {
    // Claim first so two API processes never send the same message.
    const claimed = await db.notification.updateMany({ where: { id: n.id, status: "PENDING" }, data: { status: "SENDING", claimedAt: new Date(), attempts: { increment: 1 } } });
    if (!claimed.count) continue;
    if (!(await stillValid(n, s))) {
      await db.notification.update({ where: { id: n.id }, data: { status: "CANCELLED", error: "Sabab bekor qilindi (jurnal tuzatildi yoki xabarlar o‘chirildi)" } });
      continue;
    }
    if (!s.sms && n.kind !== "TEST") {
      await db.notification.update({ where: { id: n.id }, data: { status: "FAILED", error: "SMS kanali o‘chirilgan" } });
      continue;
    }
    try {
      await sendSms(n.phone, n.text);
      await db.notification.update({ where: { id: n.id }, data: { status: "SENT", sentAt: new Date(), error: "" } });
    } catch (e) {
      await failOrRetry(n.id, n.attempts + 1, e instanceof Error ? e.message : String(e), false);
    }
  }
}

/* ───────────── Loop ───────────── */

let running = false;
export async function notifyTick() {
  if (running) return;
  running = true;
  try {
    // Telegram claims left unanswered for 10 minutes (worker stopped) go back to the queue.
    await db.notification.updateMany({ where: { status: "SENDING", claimedAt: { lt: new Date(Date.now() - 10 * MINUTE) } }, data: { status: "PENDING", claimedAt: null } });
    const s = await notifySettings();
    if (s.enabled) {
      const school = (await gradeRule()).schoolName;
      const tpl = await notifyTemplates();
      if (s.absent) await scanAbsences(s, school, tpl);
      if (s.lowMark) await scanLowMarks(s, school, tpl);
      if (s.debt) await scanDebts(s, school, tpl);
    }
    await sendPendingSms(s);
  } catch (e) {
    console.error("notify:", e instanceof Error ? e.message : e);
  } finally {
    running = false;
  }
}
export function startNotifier() {
  if (process.env.NOTIFY_DISABLED === "1") return;
  setTimeout(() => void notifyTick(), 15000);
  setInterval(() => void notifyTick(), MINUTE).unref();
}

/* ───────────── HTTP ───────────── */


@Controller("api/notify")
export class NotifyController {
  @Get("settings") async settings(@Req() req: Request) {
    await admin(req);
    return {
      settings: await notifySettings(),
      status: await (async () => {
        const e = await eskizCreds();
        return { eskiz: !!e, eskizFrom: e?.from ?? "4546", telegramToken: await telegramTokenSet(), telegramSeen: telegramSeen() };
      })(),
    };
  }
  @Post("settings") async save(@Req() req: Request, @Body() raw: unknown) {
    const u = await admin(req),
      b = fields(raw, Object.keys(DEFAULTS));
    const bool = (k: keyof NotifySettings) => {
      if (typeof b[k] !== "boolean") throw new BadRequestException(`${k}: ha/yo‘q`);
      return b[k] as boolean;
    };
    const int = (k: keyof NotifySettings, lo: number, hi: number) => {
      const v = b[k];
      if (typeof v !== "number" || !Number.isInteger(v) || v < lo || v > hi) throw new BadRequestException(`${k}: ${lo}–${hi}`);
      return v;
    };
    if (b.absentMode !== "FIRST" && b.absentMode !== "EACH") throw new BadRequestException("absentMode");
    const s: NotifySettings = {
      enabled: bool("enabled"),
      telegram: bool("telegram"),
      sms: bool("sms"),
      absent: bool("absent"),
      absentMode: b.absentMode,
      lowMark: bool("lowMark"),
      lowMarkMax: int("lowMarkMax", 1, Math.max(1, (await maxMark()) - 1)),
      debt: bool("debt"),
      debtDay: int("debtDay", 1, 28),
      debtMin: int("debtMin", 0, 100_000_000),
      delay: int("delay", 0, 120),
    };
    if (s.enabled && !s.telegram && !s.sms) throw new BadRequestException("Kamida bitta kanalni yoqing");
    await db.$transaction(async (tx) => {
      await tx.setting.upsert({ where: { key: "notify" }, create: { key: "notify", value: s }, update: { value: s } });
      await audit(tx, u, "NOTIFY_SETTINGS_SAVED", "notify", s);
    });
    return s;
  }
  @Get("log") async log(@Req() req: Request, @Query("status") status: unknown, @Query("kind") kind: unknown, @Query("page") page: unknown) {
    await admin(req);
    const n = pageOf(page);
    const where = {
      ...(status && ["PENDING", "SENDING", "SENT", "FAILED", "CANCELLED"].includes(String(status)) ? { status: String(status) } : {}),
      ...(kind && ["ABSENT", "LOW_MARK", "DEBT", "TEST"].includes(String(kind)) ? { kind: String(kind) } : {}),
    };
    const [items, total, groups] = await db.$transaction([
      db.notification.findMany({ where, orderBy: { createdAt: "desc" }, skip: (n - 1) * 25, take: 25 }),
      db.notification.count({ where }),
      db.notification.groupBy({ by: ["status"], where: { createdAt: { gte: new Date(Date.now() - 7 * 24 * 60 * MINUTE) } }, _count: true, orderBy: { status: "asc" } }),
    ]);
    return { items, total, page: n, pageSize: 25, week: Object.fromEntries(groups.map((g) => [g.status, g._count])) };
  }
  /** Send a test message to a phone the owner types (their own), to check a channel. */
  @Post("test") async test(@Req() req: Request, @Body() raw: unknown) {
    const u = await admin(req),
      b = fields(raw, ["phone", "channel"]);
    const phone = normalPhone(String(b.phone ?? ""));
    if (!phone) throw new BadRequestException("Telefon raqami +998XXXXXXXXX ko‘rinishida bo‘lsin");
    if (b.channel !== "SMS" && b.channel !== "TELEGRAM") throw new BadRequestException("Kanalni tanlang");
    const n = await db.notification.create({
      data: { kind: "TEST", phone, recipient: u.name, text: render((await notifyTemplates()).TEST, { maktab: (await gradeRule()).schoolName }), channel: b.channel, dedupeKey: `TEST:${Date.now()}:${phone}` },
    });
    if (b.channel === "SMS") void notifyTick();
    return n;
  }
  @Post(":id/retry") async retry(@Req() req: Request, @Param("id") id: string) {
    await admin(req);
    const n = await db.notification.findUnique({ where: { id } });
    if (!n) throw new NotFoundException();
    if (!["FAILED", "CANCELLED"].includes(n.status)) throw new BadRequestException("Faqat yuborilmagan xabar qayta yuboriladi");
    return db.notification.update({ where: { id }, data: { status: "PENDING", attempts: 0, error: "", sendAfter: new Date(), claimedAt: null } });
  }

  /* ───── Telegram worker (token auth, no browser session) ───── */
  @Post("worker/claim") async claim(@Req() req: Request, @Body() raw: unknown) {
    await workerAuth(req);
    const b = fields(raw ?? {}, ["limit"]);
    const limit = typeof b.limit === "number" && b.limit > 0 && b.limit <= 20 ? b.limit : 5;
    const s = await notifySettings();
    // With the Telegram channel off, only admin test messages go out (to check the worker before switching it on).
    const rows = await db.notification.findMany({ where: { status: "PENDING", channel: "TELEGRAM", sendAfter: { lte: new Date() }, ...(s.telegram ? {} : { kind: "TEST" }) }, orderBy: { createdAt: "asc" }, take: limit });
    const items = [];
    for (const n of rows) {
      const c = await db.notification.updateMany({ where: { id: n.id, status: "PENDING" }, data: { status: "SENDING", claimedAt: new Date(), attempts: { increment: 1 } } });
      if (!c.count) continue;
      if (n.kind !== "TEST" && !(await stillValid(n, s))) {
        await db.notification.update({ where: { id: n.id }, data: { status: "CANCELLED", error: "Sabab bekor qilindi (jurnal tuzatildi yoki xabarlar o‘chirildi)" } });
        continue;
      }
      items.push({ id: n.id, phone: "+" + n.phone, text: n.text, name: n.recipient });
    }
    return { items };
  }
  /** Telegram API credentials for the worker, when the owner saved them in Integratsiyalar. */
  @Post("worker/config") async workerConfig(@Req() req: Request) {
    await workerAuth(req);
    return { telegram: await telegramApi() };
  }
  @Post("worker/result") async result(@Req() req: Request, @Body() raw: unknown) {
    await workerAuth(req);
    const b = fields(raw, ["id", "ok", "error", "noTelegram"]);
    const n = await db.notification.findUnique({ where: { id: String(b.id ?? "") } });
    if (!n || n.status !== "SENDING") throw new NotFoundException();
    if (b.ok === true) {
      await db.notification.update({ where: { id: n.id }, data: { status: "SENT", sentAt: new Date(), error: "" } });
      return { ok: true };
    }
    const s = await notifySettings();
    const error = optText(b.error, 300) ?? "Telegram xatosi";
    // No Telegram account on that number (or it hides from strangers): SMS instead, when allowed.
    await failOrRetry(n.id, n.attempts, error, b.noTelegram === true && s.sms);
    if (b.noTelegram === true && !s.sms) await db.notification.update({ where: { id: n.id }, data: { status: "FAILED" } });
    return { ok: true };
  }
}
