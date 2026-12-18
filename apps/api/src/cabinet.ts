/**
 * Parent and student cabinet: read-only views of one linked student.
 *
 * Every endpoint takes a student id and checks it against the caller's own links, so a parent
 * sees only their children and a student only themself. Staff notes (pastoral cases, debt notes,
 * internal comments on payments) are never exposed here.
 */
import { Controller, Get, Param, Query, Req, BadRequestException, ForbiddenException, NotFoundException } from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import type { Request } from "express";
import { current } from "./auth";
import { db } from "./database";
import { today } from "./school-date";
import { accrue, studentBalances } from "./finance";
import { maxMark } from "./school";

const iso = (d: Date) => d.toISOString().slice(0, 10);
const day = (s: string) => new Date(s + "T00:00:00Z");
const addDays = (d: Date, n: number) => new Date(d.getTime() + n * 86400000);
const weekday = (d: Date) => d.getUTCDay() || 7;
const mondayOf = (d: Date) => addDays(d, 1 - weekday(d));
const SEASONAL = ["FORMATIVE", "SUMMATIVE"];

function dateParam(v: unknown, fallback: string) {
  if (v === undefined || v === "") return day(fallback);
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v) || Number.isNaN(day(v).getTime())) throw new BadRequestException("Sana noto‘g‘ri");
  return day(v);
}

async function viewer(req: Request) {
  const u = await current(req);
  if (u.role !== "PARENT" && u.role !== "STUDENT") throw new ForbiddenException();
  if (u.reviewStatus !== "APPROVED") throw new ForbiddenException("Akkaunt hali tasdiqlanmagan");
  return u;
}

/** The caller's linked student, or 404 so other ids reveal nothing. */
export async function child(req: Request, id: string) {
  const u = await viewer(req);
  const link = await db.studentLink.findFirst({ where: { userId: u.id, studentId: id, kind: u.role }, select: { studentId: true } });
  if (!link) throw new NotFoundException("O‘quvchi topilmadi");
  return { user: u, studentId: id };
}

const enrollmentSelect = {
  id: true,
  classId: true,
  yearId: true,
  startsOn: true,
  endsOn: true,
  year: { select: { id: true, name: true, startsOn: true, endsOn: true } },
  schoolClass: { select: { id: true, name: true, grade: true, homeroomTeacher: { select: { id: true, name: true } }, room: { select: { name: true } } } },
} satisfies Prisma.EnrollmentSelect;

/** Enrollment in force on a date; otherwise the most recent one (holidays, finished years). */
async function enrollmentOn(studentId: string, on: Date) {
  const inForce = await db.enrollment.findFirst({
    where: {
      studentId,
      year: { startsOn: { lte: on }, endsOn: { gte: on } },
      AND: [{ OR: [{ startsOn: null }, { startsOn: { lte: on } }] }, { OR: [{ endsOn: null }, { endsOn: { gte: on } }] }],
    },
    select: enrollmentSelect,
  });
  return inForce ?? db.enrollment.findFirst({ where: { studentId }, orderBy: [{ year: { startsOn: "desc" } }, { startsOn: "desc" }], select: enrollmentSelect });
}

/** Teaching assignments that include the student: whole-class ones, plus study groups they belong to. */
async function assignmentsOf(studentId: string, classId: string) {
  return db.teachingAssignment.findMany({
    where: {
      active: true,
      OR: [{ classId, groupId: null }, { group: { classes: { some: { classId } }, members: { some: { studentId } } } }],
    },
    select: {
      id: true,
      subject: { select: { id: true, name: true, color: true, seasonal: true } },
      teacher: { select: { id: true, name: true } },
      group: { select: { name: true } },
    },
    orderBy: { subject: { name: "asc" } },
  });
}
type Assignment = Awaited<ReturnType<typeof assignmentsOf>>[number];

const slotSelect = {
  id: true,
  weekday: true,
  startMinute: true,
  endMinute: true,
  assignmentId: true,
  room: { select: { name: true } },
} satisfies Prisma.TimetableSlotSelect;

/** Day-by-day lessons with topic, homework, the student's mark and attendance. */
async function diary(studentId: string, enrollmentId: string, assignments: Assignment[], from: Date, to: Date) {
  const byId = new Map(assignments.map((a) => [a.id, a]));
  const ids = [...byId.keys()];
  const [slots, lessons, marks, attendance] = await Promise.all([
    db.timetableSlot.findMany({ where: { assignmentId: { in: ids }, active: true }, select: slotSelect }),
    db.lesson.findMany({
      where: { slot: { assignmentId: { in: ids } }, lessonDate: { gte: from, lte: to } },
      select: { id: true, slotId: true, lessonDate: true, topic: true, homework: true, slot: { select: slotSelect } },
    }),
    db.lessonMark.findMany({ where: { studentId, lesson: { lessonDate: { gte: from, lte: to } } }, select: { lessonId: true, mark: true, comment: true } }),
    db.attendance.findMany({ where: { enrollmentId, lessonDate: { gte: from, lte: to } }, select: { slotId: true, lessonDate: true, status: true } }),
  ]);
  const markOf = new Map(marks.map((m) => [m.lessonId, m]));
  const attOf = new Map(attendance.map((a) => [`${a.slotId}|${iso(a.lessonDate)}`, a.status]));
  const lessonOf = new Map(lessons.map((l) => [`${l.slotId}|${iso(l.lessonDate)}`, l]));
  const days: { date: string; weekday: number; lessons: unknown[] }[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) {
    const date = iso(d),
      wd = weekday(d);
    // Planned slots for the weekday, plus any slot that actually had a lesson that day (since moved or removed).
    const daySlots = new Map(slots.filter((s) => s.weekday === wd).map((s) => [s.id, s]));
    for (const l of lessons) if (iso(l.lessonDate) === date) daySlots.set(l.slotId, l.slot);
    const rows = [...daySlots.values()]
      .sort((a, b) => a.startMinute - b.startMinute)
      .map((s) => {
        const a = byId.get(s.assignmentId);
        const l = lessonOf.get(`${s.id}|${date}`);
        const m = l ? markOf.get(l.id) : undefined;
        return {
          slotId: s.id,
          startMinute: s.startMinute,
          endMinute: s.endMinute,
          room: s.room?.name ?? null,
          subject: a?.subject ?? null,
          teacher: a?.teacher.name ?? null,
          group: a?.group?.name ?? null,
          topic: l?.topic || null,
          homework: l?.homework || null,
          mark: m?.mark ?? null,
          comment: m?.comment || null,
          attendance: attOf.get(`${s.id}|${date}`) ?? null,
        };
      });
    days.push({ date, weekday: wd, lessons: rows });
  }
  return days;
}

export async function context(studentId: string, on = day(today())) {
  const e = await enrollmentOn(studentId, on);
  if (!e) return null;
  return { enrollment: e, assignments: await assignmentsOf(studentId, e.classId) };
}

const round1 = (n: number) => Math.round(n * 10) / 10;

@Controller("api/cabinet")
export class CabinetController {
  /** Linked students with their current class (the parent's child switcher) and the mark scale. */
  @Get("children") async children(@Req() req: Request) {
    const u = await viewer(req);
    const links = await db.studentLink.findMany({
      where: { userId: u.id, kind: u.role },
      select: { student: { select: { id: true, code: true, fullName: true, birthDate: true, archivedAt: true } } },
      orderBy: { student: { fullName: "asc" } },
    });
    const now = day(today());
    const items = await Promise.all(
      links.map(async ({ student }) => {
        const e = await enrollmentOn(student.id, now);
        return {
          ...student,
          schoolClass: e ? { name: e.schoolClass.name, grade: e.schoolClass.grade, homeroomTeacher: e.schoolClass.homeroomTeacher?.name ?? null, year: e.year.name } : null,
        };
      }),
    );
    return { role: u.role, maxMark: await maxMark(), items };
  }

  @Get(":id/overview") async overview(@Req() req: Request, @Param("id") id: string) {
    const { user, studentId } = await child(req, id);
    const now = day(today());
    const ctx = await context(studentId, now);
    const monthStart = day(today().slice(0, 8) + "01");
    const [marks, att, balance] = await Promise.all([
      db.lessonMark.findMany({
        where: { studentId },
        orderBy: [{ lesson: { lessonDate: "desc" } }, { createdAt: "desc" }],
        take: 8,
        select: { id: true, mark: true, comment: true, lesson: { select: { lessonDate: true, slot: { select: { assignment: { select: { subject: { select: { name: true, color: true } } } } } } } } },
      }),
      ctx
        ? db.attendance.groupBy({ by: ["status"], where: { enrollment: { studentId }, lessonDate: { gte: monthStart, lte: now } }, _count: true })
        : Promise.resolve([] as { status: string; _count: number }[]),
      // Money is a parent's matter; a student's own cabinet does not show the family's debt.
      user.role === "PARENT" ? accrue().then(() => studentBalances(db, [studentId]).then((m) => m.get(studentId) ?? { charged: 0, paid: 0, balance: 0 })) : Promise.resolve(null),
    ]);
    const todayLessons = ctx ? (await diary(studentId, ctx.enrollment.id, ctx.assignments, now, now))[0].lessons : [];
    const homeworkFrom = addDays(now, -6);
    const homework = ctx
      ? await db.lesson.findMany({
          where: { slot: { assignmentId: { in: ctx.assignments.map((a) => a.id) } }, lessonDate: { gte: homeworkFrom, lte: now }, homework: { not: "" } },
          orderBy: { lessonDate: "desc" },
          take: 6,
          select: { id: true, lessonDate: true, homework: true, slot: { select: { assignment: { select: { subject: { select: { name: true, color: true } } } } } } },
        })
      : [];
    const counts = Object.fromEntries(att.map((a) => [a.status, a._count])) as Record<string, number>;
    const total = Object.values(counts).reduce((s, n) => s + n, 0);
    return {
      schoolClass: ctx ? { name: ctx.enrollment.schoolClass.name, homeroomTeacher: ctx.enrollment.schoolClass.homeroomTeacher?.name ?? null, year: ctx.enrollment.year.name } : null,
      today: todayLessons,
      marks: marks.map((m) => ({ id: m.id, mark: m.mark, comment: m.comment || null, date: iso(m.lesson.lessonDate), subject: m.lesson.slot.assignment.subject })),
      average: marks.length ? round1(marks.reduce((s, m) => s + m.mark, 0) / marks.length) : null,
      attendance: { total, present: counts.PRESENT ?? 0, late: counts.LATE ?? 0, absent: counts.ABSENT ?? 0, excused: counts.EXCUSED ?? 0 },
      homework: homework.map((h) => ({ id: h.id, date: iso(h.lessonDate), text: h.homework, subject: h.slot.assignment.subject })),
      balance,
    };
  }

  /** One week of the electronic diary (Monday to Sunday). */
  @Get(":id/diary") async diaryWeek(@Req() req: Request, @Param("id") id: string, @Query("week") week: unknown) {
    const { studentId } = await child(req, id);
    const from = mondayOf(dateParam(week, today())),
      to = addDays(from, 6);
    // Use the class the student was in during that week (today when it is the current week).
    const t = day(today());
    const ctx = await context(studentId, t < from ? from : t > to ? to : t);
    if (!ctx) return { from: iso(from), to: iso(to), days: [] };
    return { from: iso(from), to: iso(to), days: await diary(studentId, ctx.enrollment.id, ctx.assignments, from, to) };
  }

  @Get(":id/timetable") async timetable(@Req() req: Request, @Param("id") id: string) {
    const { studentId } = await child(req, id);
    const ctx = await context(studentId);
    if (!ctx) return { periods: [], slots: [] };
    const byId = new Map(ctx.assignments.map((a) => [a.id, a]));
    const [slots, periods] = await Promise.all([
      db.timetableSlot.findMany({ where: { assignmentId: { in: [...byId.keys()] }, active: true }, select: slotSelect, orderBy: [{ weekday: "asc" }, { startMinute: "asc" }] }),
      db.lessonPeriod.findMany({ orderBy: { number: "asc" } }),
    ]);
    return {
      periods,
      slots: slots.map((s) => {
        const a = byId.get(s.assignmentId)!;
        return { id: s.id, weekday: s.weekday, startMinute: s.startMinute, endMinute: s.endMinute, room: s.room?.name ?? null, subject: a.subject, teacher: a.teacher.name, group: a.group?.name ?? null };
      }),
    };
  }

  /** Daily marks and seasonal results per subject for one term (or the whole year). */
  @Get(":id/marks") async marks(@Req() req: Request, @Param("id") id: string, @Query("termId") termId: unknown) {
    const { studentId } = await child(req, id);
    const ctx = await context(studentId);
    if (!ctx) return { terms: [], term: null, subjects: [] };
    const terms = await db.term.findMany({ where: { yearId: ctx.enrollment.yearId }, orderBy: { number: "asc" }, select: { id: true, number: true, startsOn: true, endsOn: true, closed: true } });
    const now = today();
    const pick =
      typeof termId === "string" && termId
        ? terms.find((t) => t.id === termId)
        : terms.find((t) => iso(t.startsOn) <= now && iso(t.endsOn) >= now) ?? terms.filter((t) => iso(t.startsOn) <= now).at(-1) ?? terms[0];
    if (typeof termId === "string" && termId && !pick) throw new BadRequestException("Chorak topilmadi");
    const from = pick?.startsOn ?? ctx.enrollment.year.startsOn,
      to = pick?.endsOn ?? ctx.enrollment.year.endsOn;
    const [daily, seasonal] = await Promise.all([
      db.lessonMark.findMany({
        where: { studentId, lesson: { lessonDate: { gte: from, lte: to } } },
        orderBy: { lesson: { lessonDate: "asc" } },
        select: { id: true, mark: true, comment: true, lesson: { select: { lessonDate: true, topic: true, slot: { select: { assignment: { select: { subject: { select: { id: true } } } } } } } } },
      }),
      db.gradeEntry.findMany({
        where: { studentId, assessment: { kind: { in: SEASONAL }, ...(pick ? { termId: pick.id } : { term: { yearId: ctx.enrollment.yearId } }) } },
        orderBy: { assessment: { heldOn: "asc" } },
        select: { id: true, score: true, assessment: { select: { title: true, kind: true, heldOn: true, assignment: { select: { subject: { select: { id: true } } } } } } },
      }),
    ]);
    const subjects = new Map<string, { subject: Assignment["subject"]; teacher: string | null; marks: unknown[]; seasonal: unknown[]; sum: number; count: number }>();
    for (const a of ctx.assignments) if (!subjects.has(a.subject.id)) subjects.set(a.subject.id, { subject: a.subject, teacher: a.teacher.name, marks: [], seasonal: [], sum: 0, count: 0 });
    for (const m of daily) {
      const s = subjects.get(m.lesson.slot.assignment.subject.id);
      if (!s) continue;
      s.marks.push({ id: m.id, mark: m.mark, comment: m.comment || null, date: iso(m.lesson.lessonDate), topic: m.lesson.topic || null });
      s.sum += m.mark;
      s.count++;
    }
    for (const g of seasonal) {
      const s = subjects.get(g.assessment.assignment.subject.id);
      if (s) s.seasonal.push({ id: g.id, score: g.score, title: g.assessment.title, kind: g.assessment.kind, date: iso(g.assessment.heldOn) });
    }
    return {
      terms: terms.map((t) => ({ id: t.id, number: t.number, startsOn: iso(t.startsOn), endsOn: iso(t.endsOn), closed: t.closed })),
      term: pick ? pick.id : null,
      subjects: [...subjects.values()].map(({ sum, count, ...s }) => ({ ...s, average: count ? round1(sum / count) : null })),
    };
  }

  /** Attendance for the current school year: totals, by month and the missed lessons. */
  @Get(":id/attendance") async attendance(@Req() req: Request, @Param("id") id: string) {
    const { studentId } = await child(req, id);
    const ctx = await context(studentId);
    if (!ctx) return { total: 0, counts: {}, months: [], items: [] };
    const rows = await db.attendance.findMany({
      where: { enrollment: { studentId, yearId: ctx.enrollment.yearId } },
      orderBy: [{ lessonDate: "desc" }],
      select: { id: true, lessonDate: true, status: true, note: true, slot: { select: { startMinute: true, assignment: { select: { subject: { select: { name: true, color: true } } } } } } },
    });
    const counts: Record<string, number> = { PRESENT: 0, LATE: 0, ABSENT: 0, EXCUSED: 0 };
    const months = new Map<string, Record<string, number>>();
    for (const r of rows) {
      counts[r.status]++;
      const k = iso(r.lessonDate).slice(0, 7);
      const m = months.get(k) ?? { PRESENT: 0, LATE: 0, ABSENT: 0, EXCUSED: 0 };
      m[r.status]++;
      months.set(k, m);
    }
    return {
      total: rows.length,
      counts,
      months: [...months.entries()].sort(([a], [b]) => (a < b ? -1 : 1)).map(([month, c]) => ({ month, ...c })),
      // Staff notes stay internal; families see the date, lesson and status.
      items: rows.filter((r) => r.status !== "PRESENT").map((r) => ({ id: r.id, date: iso(r.lessonDate), status: r.status, startMinute: r.slot.startMinute, subject: r.slot.assignment.subject })),
    };
  }

  /** Approved achievements and certificates. */
  @Get(":id/achievements") async achievements(@Req() req: Request, @Param("id") id: string) {
    const { studentId } = await child(req, id);
    const [achievements, certificates] = await Promise.all([
      db.achievementMember.findMany({
        where: { studentId, achievement: { status: "APPROVED" } },
        orderBy: { achievement: { achievedOn: "desc" } },
        select: { achievement: { select: { id: true, title: true, description: true, category: true, organizer: true, award: true, achievedOn: true } } },
      }),
      db.certificate.findMany({
        where: { studentId },
        orderBy: { issuedOn: "desc" },
        select: { id: true, number: true, score: true, issuedOn: true, expiresOn: true, subject: { select: { name: true, color: true } }, type: { select: { name: true } } },
      }),
    ]);
    return {
      achievements: achievements.map(({ achievement: a }) => ({ ...a, achievedOn: iso(a.achievedOn) })),
      certificates: certificates.map((c) => ({ ...c, issuedOn: iso(c.issuedOn), expiresOn: iso(c.expiresOn) })),
    };
  }

  @Get(":id/teachers") async teachers(@Req() req: Request, @Param("id") id: string) {
    const { studentId } = await child(req, id);
    const ctx = await context(studentId);
    if (!ctx) return { homeroom: null, items: [] };
    return {
      homeroom: ctx.enrollment.schoolClass.homeroomTeacher?.name ?? null,
      items: ctx.assignments.map((a) => ({ id: a.id, subject: a.subject, teacher: a.teacher.name, group: a.group?.name ?? null })),
    };
  }

  /** Tuition for parents: contracts, monthly charges and payments, without staff notes. */
  @Get(":id/payments") async payments(@Req() req: Request, @Param("id") id: string) {
    const { user, studentId } = await child(req, id);
    if (user.role !== "PARENT") throw new ForbiddenException("To‘lovlar faqat ota-onaga ko‘rinadi");
    await accrue();
    const [contracts, charges, pays, balances] = await Promise.all([
      db.studentContract.findMany({ where: { studentId }, orderBy: { startsOn: "desc" }, select: { id: true, number: true, monthlyFee: true, discount: true, startsOn: true, endsOn: true, closedAt: true, year: { select: { name: true } } } }),
      db.studentCharge.findMany({ where: { studentId }, orderBy: { month: "asc" }, select: { id: true, month: true, amount: true } }),
      db.financeTransaction.findMany({
        where: { studentId, voidedAt: null, kind: { in: ["INCOME", "EXPENSE"] } },
        orderBy: [{ occurredOn: "asc" }, { createdAt: "asc" }],
        select: { id: true, kind: true, amount: true, occurredOn: true, account: { select: { type: true } } },
      }),
      studentBalances(db, [studentId]),
    ]);
    const entries = [
      ...charges.map((c) => ({ id: c.id, date: iso(c.month), type: "CHARGE" as const, month: iso(c.month).slice(0, 7), amount: c.amount, method: null as string | null })),
      ...pays.map((p) => ({ id: p.id, date: iso(p.occurredOn), type: p.kind === "INCOME" ? ("PAYMENT" as const) : ("REFUND" as const), month: null, amount: p.amount, method: p.account.type })),
    ].sort((a, b) => (a.date === b.date ? (a.type === "CHARGE" ? -1 : 1) : a.date < b.date ? -1 : 1));
    let running = 0;
    const withBalance = entries.map((e) => {
      running += e.type === "PAYMENT" ? -e.amount : e.amount;
      return { ...e, balance: running };
    });
    return {
      contracts: contracts.map((c) => ({ ...c, startsOn: iso(c.startsOn).slice(0, 7), endsOn: iso(c.endsOn).slice(0, 7), closedAt: c.closedAt ? iso(c.closedAt) : null })),
      summary: balances.get(studentId) ?? { charged: 0, paid: 0, balance: 0 },
      entries: withBalance.reverse(),
    };
  }
}
