/**
 * Teacher workspace: the signed-in teacher's own lessons, journal gaps, homeroom class and
 * monthly work report. Everything is scoped to the caller; nothing here edits data.
 */
import { Controller, Get, Query, Req, BadRequestException, ForbiddenException, NotFoundException } from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import type { Request } from "express";
import { current } from "./auth";
import { db } from "./database";
import { today } from "./school-date";
import { rosterWhere } from "./roster";
import { membership } from "./learning";
import { maxMark } from "./school";

const iso = (d: Date) => d.toISOString().slice(0, 10);
const day = (s: string) => new Date(s + "T00:00:00Z");
const addDays = (d: Date, n: number) => new Date(d.getTime() + n * 86400000);
const weekday = (d: Date) => d.getUTCDay() || 7;
const round1 = (n: number) => Math.round(n * 10) / 10;

async function teacher(req: Request) {
  const u = await current(req);
  if (u.role !== "TEACHER") throw new ForbiddenException();
  return u;
}
function dateParam(v: unknown) {
  if (v === undefined || v === "") return day(today());
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v) || Number.isNaN(day(v).getTime())) throw new BadRequestException("Sana noto‘g‘ri");
  return day(v);
}
function monthParam(v: unknown) {
  const s = v === undefined || v === "" ? today().slice(0, 7) : v;
  if (typeof s !== "string" || !/^\d{4}-(0[1-9]|1[0-2])$/.test(s)) throw new BadRequestException("Oy noto‘g‘ri");
  return day(s + "-01");
}

const assignmentSelect = {
  id: true,
  classId: true,
  groupId: true,
  active: true,
  schoolClass: { select: { id: true, name: true, grade: true, yearId: true, year: { select: { startsOn: true, endsOn: true } } } },
  subject: { select: { id: true, name: true, color: true, seasonal: true } },
  group: { select: { name: true } },
  lessons: { where: { active: true }, select: { id: true, weekday: true, startMinute: true, endMinute: true, room: { select: { name: true } } } },
} satisfies Prisma.TeachingAssignmentSelect;

/** The teacher's active assignments in the school year running on a date. */
function mine(userId: string, on: Date) {
  return db.teachingAssignment.findMany({
    where: { teacherId: userId, active: true, schoolClass: { year: { startsOn: { lte: on }, endsOn: { gte: on } } } },
    select: assignmentSelect,
    orderBy: [{ schoolClass: { grade: "asc" } }, { schoolClass: { name: "asc" } }, { subject: { name: "asc" } }],
  });
}
type Mine = Awaited<ReturnType<typeof mine>>[number];

/** Students each assignment teaches on a date (whole class, or the study group's members). */
async function rosterCounts(list: Mine[], on: Date) {
  const out = new Map<string, number>();
  for (const a of list) out.set(a.id, await db.enrollment.count({ where: { ...rosterWhere(a), ...membership(on) } }));
  return out;
}

@Controller("api/teacher")
export class TeacherController {
  /** Home: one day's lessons with attendance/journal status, plus the week's unfinished journal entries. */
  @Get("today") async todayView(@Req() req: Request, @Query("on") raw: unknown) {
    const u = await teacher(req);
    const on = dateParam(raw);
    const list = await mine(u.id, on);
    const counts = await rosterCounts(list, on);
    const slots = list.flatMap((a) => a.lessons.filter((s) => s.weekday === weekday(on)).map((s) => ({ s, a })));
    const slotIds = slots.map((x) => x.s.id);
    const [lessons, att] = await Promise.all([
      db.lesson.findMany({ where: { slotId: { in: slotIds }, lessonDate: on }, select: { id: true, slotId: true, topic: true, homework: true, _count: { select: { marks: true } } } }),
      db.attendance.groupBy({ by: ["slotId"], where: { slotId: { in: slotIds }, lessonDate: on }, _count: true }),
    ]);
    const items = slots
      .sort((x, y) => x.s.startMinute - y.s.startMinute)
      .map(({ s, a }) => {
        const l = lessons.find((x) => x.slotId === s.id);
        return {
          slotId: s.id,
          assignmentId: a.id,
          startMinute: s.startMinute,
          endMinute: s.endMinute,
          room: s.room?.name ?? null,
          schoolClass: a.schoolClass.name,
          group: a.group?.name ?? null,
          subject: a.subject,
          students: counts.get(a.id) ?? 0,
          attendanceMarked: att.find((x) => x.slotId === s.id)?._count ?? 0,
          topic: l?.topic || null,
          homework: l?.homework || null,
          marks: l?._count.marks ?? 0,
        };
      });

    // Journal debt: lessons since Monday (up to the chosen day) with no topic recorded.
    const monday = addDays(on, 1 - weekday(on));
    const debt: { date: string; slotId: string; assignmentId: string; startMinute: number; schoolClass: string; subject: { name: string; color: string } }[] = [];
    const weekLessons = await db.lesson.findMany({
      where: { slotId: { in: list.flatMap((a) => a.lessons.map((s) => s.id)) }, lessonDate: { gte: monday, lte: on } },
      select: { slotId: true, lessonDate: true, topic: true },
    });
    for (let d = monday; d <= on; d = addDays(d, 1))
      for (const a of list)
        for (const s of a.lessons.filter((x) => x.weekday === weekday(d))) {
          const l = weekLessons.find((x) => x.slotId === s.id && iso(x.lessonDate) === iso(d));
          if (!l?.topic && d < on) debt.push({ date: iso(d), slotId: s.id, assignmentId: a.id, startMinute: s.startMinute, schoolClass: a.schoolClass.name, subject: a.subject });
        }
    const homerooms = await db.schoolClass.count({ where: { homeroomTeacherId: u.id, year: { startsOn: { lte: on }, endsOn: { gte: on } } } });
    return { date: iso(on), items, debt, totals: { assignments: list.length, classes: new Set(list.map((a) => a.classId)).size, weeklyLessons: list.reduce((n, a) => n + a.lessons.length, 0), homerooms } };
  }

  /**
   * One lesson for the mobile app: roster with attendance, lesson mark and behaviour mark, the recorded
   * topic and homework, the term's plan topics and the class's open tasks. Writes go through the
   * existing attendance, journal, grades and tasks endpoints.
   */
  @Get("lesson") async lessonView(@Req() req: Request, @Query("slotId") slotId: unknown, @Query("date") raw: unknown) {
    const u = await teacher(req);
    const on = dateParam(raw);
    if (typeof slotId !== "string" || !slotId || slotId.length > 60) throw new BadRequestException("Dars tanlanmagan");
    const slot = await db.timetableSlot.findUnique({ where: { id: slotId }, select: { id: true, weekday: true, startMinute: true, endMinute: true, active: true, assignmentId: true, room: { select: { name: true } } } });
    const a = slot && (await db.teachingAssignment.findFirst({ where: { id: slot.assignmentId, teacherId: u.id }, select: assignmentSelect }));
    if (!slot || !a) throw new NotFoundException("Dars topilmadi");
    if (weekday(on) !== slot.weekday || on < a.schoolClass.year.startsOn || on > a.schoolClass.year.endsOn) throw new BadRequestException("Sana dars kuniga mos emas");
    const term = await db.term.findFirst({ where: { yearId: a.schoolClass.yearId, startsOn: { lte: on }, endsOn: { gte: on } }, select: { id: true, number: true, closed: true } });
    const [lesson, roster, topics, tasks, max] = await Promise.all([
      db.lesson.findUnique({
        where: { slotId_lessonDate: { slotId: slot.id, lessonDate: on } },
        select: { topic: true, topicId: true, homework: true, revision: true, marks: { select: { studentId: true, mark: true, comment: true, revision: true } }, conduct: { select: { studentId: true, mark: true } } },
      }),
      db.enrollment.findMany({
        where: { ...rosterWhere(a), ...membership(on) },
        select: { id: true, student: { select: { id: true, code: true, fullName: true } }, attendance: { where: { slotId: slot.id, lessonDate: on }, select: { status: true, note: true, revision: true } } },
        orderBy: [{ student: { fullName: "asc" } }, { id: "asc" }],
      }),
      term ? db.planTopic.findMany({ where: { assignmentId: a.id, termId: term.id }, select: { id: true, order: true, title: true, _count: { select: { lessons: true } } }, orderBy: { order: "asc" } }) : [],
      db.homework.findMany({
        where: { assignmentId: a.id, active: true, dueOn: { gte: addDays(on, -14) } },
        select: { id: true, title: true, assignedOn: true, dueOn: true, graded: true, submissions: { select: { status: true } } },
        orderBy: [{ dueOn: "asc" }, { createdAt: "asc" }],
        take: 30,
      }),
      maxMark(),
    ]);
    return {
      date: iso(on),
      today: today(),
      slot: { id: slot.id, startMinute: slot.startMinute, endMinute: slot.endMinute, room: slot.room?.name ?? null },
      assignment: { id: a.id, schoolClass: a.schoolClass.name, group: a.group?.name ?? null, subject: a.subject },
      term,
      editable: !!term && !term.closed && slot.active && a.active,
      maxMark: max,
      lesson: { topic: lesson?.topic ?? "", topicId: lesson?.topicId ?? null, homework: lesson?.homework ?? "", revision: lesson?.revision ?? 0 },
      students: roster.map((e) => {
        const m = lesson?.marks.find((x) => x.studentId === e.student.id);
        return {
          enrollmentId: e.id,
          student: e.student,
          attendance: e.attendance[0] ?? null,
          mark: m ? { mark: m.mark, comment: m.comment, revision: m.revision } : null,
          conduct: lesson?.conduct.find((x) => x.studentId === e.student.id)?.mark ?? null,
        };
      }),
      topics: topics.map((t) => ({ id: t.id, order: t.order, title: t.title, used: t._count.lessons })),
      tasks: tasks.map((h) => ({
        id: h.id,
        title: h.title,
        assignedOn: iso(h.assignedOn),
        dueOn: iso(h.dueOn),
        graded: h.graded,
        submitted: h.submissions.length,
        waiting: h.submissions.filter((s) => s.status === "SUBMITTED").length,
      })),
    };
  }

  /** "Mening darslarim": every assignment with roster size, weekly slots and term progress. */
  @Get("assignments") async assignments(@Req() req: Request) {
    const u = await teacher(req);
    const on = day(today());
    const list = await mine(u.id, on);
    const counts = await rosterCounts(list, on);
    const ids = list.map((a) => a.id);
    const [lessonCounts, markStats] = await Promise.all([
      db.$queryRaw<{ id: string; n: number; topics: number }[]>`
        SELECT s."assignmentId" AS id, COUNT(*)::int AS n, COUNT(*) FILTER (WHERE l.topic <> '')::int AS topics
        FROM "Lesson" l JOIN "TimetableSlot" s ON s.id = l."slotId"
        WHERE s."assignmentId" = ANY(${ids}::text[]) GROUP BY s."assignmentId"`,
      db.$queryRaw<{ id: string; n: number; avg: number | null }[]>`
        SELECT s."assignmentId" AS id, COUNT(m.id)::int AS n, AVG(m.mark)::float AS avg
        FROM "LessonMark" m JOIN "Lesson" l ON l.id = m."lessonId" JOIN "TimetableSlot" s ON s.id = l."slotId"
        WHERE s."assignmentId" = ANY(${ids}::text[]) GROUP BY s."assignmentId"`,
    ]);
    return {
      maxMark: await maxMark(),
      items: list.map((a) => {
        const lc = lessonCounts.find((x) => x.id === a.id),
          ms = markStats.find((x) => x.id === a.id);
        return {
          id: a.id,
          schoolClass: { id: a.schoolClass.id, name: a.schoolClass.name, grade: a.schoolClass.grade },
          subject: a.subject,
          group: a.group?.name ?? null,
          students: counts.get(a.id) ?? 0,
          slots: [...a.lessons].sort((x, y) => x.weekday - y.weekday || x.startMinute - y.startMinute).map((s) => ({ id: s.id, weekday: s.weekday, startMinute: s.startMinute, endMinute: s.endMinute, room: s.room?.name ?? null })),
          lessons: lc?.n ?? 0,
          withTopic: lc?.topics ?? 0,
          marks: ms?.n ?? 0,
          average: ms?.avg != null ? round1(ms.avg) : null,
        };
      }),
    };
  }

  /** Classes the teacher leads as homeroom teacher. */
  @Get("homeroom") async homerooms(@Req() req: Request) {
    const u = await teacher(req);
    const on = day(today());
    return db.schoolClass.findMany({
      where: { homeroomTeacherId: u.id, year: { startsOn: { lte: on }, endsOn: { gte: on } } },
      select: { id: true, name: true, grade: true, year: { select: { name: true } } },
      orderBy: { name: "asc" },
    });
  }

  /** One homeroom class: students with today's attendance, month attendance, average mark and guardian contacts. */
  @Get("homeroom/class") async homeroom(@Req() req: Request, @Query("classId") classId: unknown) {
    const u = await teacher(req);
    if (typeof classId !== "string" || !classId) throw new BadRequestException("Sinfni tanlang");
    const on = day(today());
    const c = await db.schoolClass.findFirst({ where: { id: classId, homeroomTeacherId: u.id }, select: { id: true, name: true, grade: true, yearId: true, year: { select: { name: true } }, room: { select: { name: true } } } });
    if (!c) throw new NotFoundException("Sinf topilmadi");
    const monthStart = day(today().slice(0, 8) + "01");
    const roster = await db.enrollment.findMany({
      where: { classId: c.id, ...membership(on) },
      select: {
        id: true,
        student: {
          select: {
            id: true,
            code: true,
            fullName: true,
            gender: true,
            birthDate: true,
            // A homeroom teacher needs the family contacts of their own class.
            guardians: { select: { guardian: { select: { fullName: true, phone: true, relation: true } } } },
          },
        },
      },
      orderBy: { student: { fullName: "asc" } },
    });
    const enrollmentIds = roster.map((r) => r.id),
      studentIds = roster.map((r) => r.student.id);
    const [todayAtt, monthAtt, marks, slotsToday] = await Promise.all([
      db.attendance.findMany({ where: { enrollmentId: { in: enrollmentIds }, lessonDate: on }, select: { enrollmentId: true, status: true } }),
      db.attendance.groupBy({ by: ["enrollmentId", "status"], where: { enrollmentId: { in: enrollmentIds }, lessonDate: { gte: monthStart, lte: on } }, _count: true }),
      db.lessonMark.groupBy({ by: ["studentId"], where: { studentId: { in: studentIds }, lesson: { slot: { assignment: { classId: c.id } } } }, _avg: { mark: true }, _count: true }),
      db.timetableSlot.count({ where: { active: true, weekday: weekday(on), assignment: { active: true, classId: c.id } } }),
    ]);
    const students = roster.map((r) => {
      const t = todayAtt.filter((a) => a.enrollmentId === r.id);
      const m = monthAtt.filter((a) => a.enrollmentId === r.id);
      const total = m.reduce((n, a) => n + a._count, 0),
        present = m.filter((a) => a.status === "PRESENT" || a.status === "LATE").reduce((n, a) => n + a._count, 0),
        absent = m.filter((a) => a.status === "ABSENT").reduce((n, a) => n + a._count, 0);
      const mk = marks.find((x) => x.studentId === r.student.id);
      const { guardians, ...student } = r.student;
      return {
        ...student,
        birthDate: student.birthDate ? iso(student.birthDate) : null,
        guardians: guardians.map((g) => g.guardian),
        today: { absent: t.filter((a) => a.status === "ABSENT").length, late: t.filter((a) => a.status === "LATE").length, excused: t.filter((a) => a.status === "EXCUSED").length, marked: t.length },
        month: { total, rate: total ? Math.round((present / total) * 100) : null, absent },
        average: mk?._avg.mark != null ? round1(mk._avg.mark) : null,
        marks: mk?._count ?? 0,
      };
    });
    return {
      schoolClass: { id: c.id, name: c.name, grade: c.grade, year: c.year.name, room: c.room?.name ?? null },
      maxMark: await maxMark(),
      lessonsToday: slotsToday,
      students,
    };
  }

  /** Monthly work report: lessons held vs scheduled, journal completeness and pay (if a salary rule exists). */
  @Get("work") async work(@Req() req: Request, @Query("month") m: unknown) {
    const u = await teacher(req);
    const m0 = monthParam(m),
      m1 = new Date(Date.UTC(m0.getUTCFullYear(), m0.getUTCMonth() + 1, 1));
    const last = addDays(m1, -1),
      now = day(today()),
      until = last < now ? last : now;
    const list = await db.teachingAssignment.findMany({
      where: { teacherId: u.id, schoolClass: { year: { startsOn: { lte: last }, endsOn: { gte: m0 } } } },
      select: { ...assignmentSelect, lessons: { select: { id: true, weekday: true, startMinute: true, endMinute: true, active: true, createdAt: true, room: { select: { name: true } } } } },
    });
    const slotIds = list.flatMap((a) => a.lessons.map((s) => s.id));
    const [held, rule, adj, paid] = await Promise.all([
      db.lesson.findMany({ where: { slotId: { in: slotIds }, lessonDate: { gte: m0, lt: m1 } }, select: { slotId: true, lessonDate: true, topic: true, homework: true } }),
      db.salaryRule.findUnique({ where: { userId: u.id } }),
      db.payrollAdjustment.findMany({ where: { userId: u.id, month: m0, voidedAt: null }, select: { id: true, kind: true, amount: true, reason: true }, orderBy: { createdAt: "asc" } }),
      db.financeTransaction.aggregate({ where: { employeeId: u.id, voidedAt: null, kind: "EXPENSE", payrollMonth: m0 }, _sum: { amount: true } }),
    ]);
    // Scheduled = occurrences of currently active slots from the month start to today (or month end).
    const rows = list.map((a) => {
      let scheduled = 0;
      for (let d = m0; d <= until; d = addDays(d, 1)) {
        const y = a.schoolClass.year;
        if (d < y.startsOn || d > y.endsOn) continue;
        scheduled += a.lessons.filter((s) => s.active && s.weekday === weekday(d)).length;
      }
      const mineHeld = held.filter((h) => a.lessons.some((s) => s.id === h.slotId));
      return {
        id: a.id,
        schoolClass: a.schoolClass.name,
        group: a.group?.name ?? null,
        subject: a.subject,
        scheduled,
        held: mineHeld.length,
        withTopic: mineHeld.filter((h) => h.topic).length,
        withHomework: mineHeld.filter((h) => h.homework).length,
      };
    });
    const heldTotal = rows.reduce((n, r) => n + r.held, 0);
    const base = !rule ? null : rule.type === "FIXED" ? rule.amount : rule.amount * heldTotal;
    const bonus = adj.filter((a) => a.kind === "BONUS").reduce((n, a) => n + a.amount, 0),
      penalty = adj.filter((a) => a.kind === "PENALTY").reduce((n, a) => n + a.amount, 0);
    const total = base === null ? null : Math.max(0, base + bonus - penalty);
    const got = paid._sum.amount ?? 0;
    return {
      month: iso(m0).slice(0, 7),
      rows: rows.filter((r) => r.scheduled || r.held),
      totals: { scheduled: rows.reduce((n, r) => n + r.scheduled, 0), held: heldTotal, withTopic: rows.reduce((n, r) => n + r.withTopic, 0) },
      pay: { rule: rule ? { type: rule.type, amount: rule.amount } : null, base, bonus, penalty, adjustments: adj, total, paid: got, remaining: total === null ? null : total - got },
    };
  }
}
