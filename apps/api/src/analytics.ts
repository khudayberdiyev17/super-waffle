import { Controller, Get, Req, Query, BadRequestException } from "@nestjs/common";
import type { Request } from "express";
import { Prisma } from "@prisma/client";
import { text, date } from "./academics";
import { db } from "./database";
import { enrolledOn, today } from "./school-date";
import { staff, optText, maxMark } from "./school";

const DAY = 86400000;
const iso = (d: Date) => d.toISOString().slice(0, 10);
const round = (v: number | null, p = 1) => (v === null || !Number.isFinite(v) ? null : Math.round(v * 10 ** p) / 10 ** p);
const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

function range(from: unknown, to: unknown, maxDays = 92) {
  const t = date(today());
  const end = to ? date(to) : t;
  const start = from ? date(from) : new Date(end.getTime() - 6 * DAY);
  if (start > end) throw new BadRequestException("Boshlanish sanasi tugashdan oldin bo‘lsin");
  if ((end.getTime() - start.getTime()) / DAY > maxDays) throw new BadRequestException(`Oraliq ${maxDays} kundan oshmasin`);
  return { start, end };
}
async function termRange(yearId: unknown, termId: unknown) {
  if (termId) {
    const t = await db.term.findUnique({ where: { id: text(termId) } });
    if (!t) throw new BadRequestException("Chorak topilmadi");
    return { start: t.startsOn, end: t.endsOn, yearId: t.yearId };
  }
  const y = yearId ? await db.academicYear.findUnique({ where: { id: text(yearId) } }) : await db.academicYear.findFirst({ where: { startsOn: { lte: date(today()) }, endsOn: { gte: date(today()) } } });
  if (!y) throw new BadRequestException("O‘quv yilini tanlang");
  return { start: y.startsOn, end: y.endsOn, yearId: y.id };
}
type Slot = Prisma.TimetableSlotGetPayload<{ include: { assignment: { include: { schoolClass: { include: { year: true } }; group: { include: { classes: true; members: true } } } } } }>;
/** Lesson occurrences (slot × date) between dates, capped at today. */
async function occurrences(where: Prisma.TimetableSlotWhereInput, start: Date, end: Date) {
  const slots: Slot[] = await db.timetableSlot.findMany({
    where: { active: true, assignment: { active: true }, ...where },
    include: { assignment: { include: { schoolClass: { include: { year: true } }, group: { include: { classes: true, members: true } } } } },
  });
  const last = new Date(Math.min(end.getTime(), date(today()).getTime()));
  const out: { slot: Slot; date: Date }[] = [];
  for (let t = start.getTime(); t <= last.getTime(); t += DAY) {
    const d = new Date(t),
      wd = d.getUTCDay() || 7;
    for (const s of slots) {
      const y = s.assignment.schoolClass.year;
      if (s.weekday === wd && d >= y.startsOn && d <= y.endsOn && s.createdAt.getTime() <= t + DAY) out.push({ slot: s, date: d });
    }
  }
  return out;
}
async function enrollmentsFor(classIds: string[], start: Date, end: Date) {
  return db.enrollment.findMany({
    where: { classId: { in: classIds }, AND: [{ OR: [{ startsOn: null }, { startsOn: { lte: end } }] }, { OR: [{ endsOn: null }, { endsOn: { gte: start } }] }] },
    select: { id: true, classId: true, studentId: true, startsOn: true, endsOn: true },
  });
}
function inLesson(slot: Slot, e: { classId: string; studentId: string; startsOn: Date | null; endsOn: Date | null }, d: Date) {
  if ((e.startsOn && e.startsOn > d) || (e.endsOn && e.endsOn < d)) return false;
  const g = slot.assignment.group;
  if (!g) return e.classId === slot.assignment.classId;
  return g.classes.some((c) => c.classId === e.classId) && g.members.some((m) => m.studentId === e.studentId);
}

@Controller("api/analytics")
export class AnalyticsController {
  /** O‘zlashtirish: per student × subject — lesson marks, formative, summative, total (all as %). */
  @Get("performance") async performance(
    @Req() req: Request,
    @Query("yearId") yearId: unknown,
    @Query("termId") termId: unknown,
    @Query("classId") classId: unknown,
    @Query("subjectId") subjectId: unknown,
    @Query("q") q: unknown,
    @Query("page") page: unknown,
  ) {
    const u = await staff(req);
    const { start, end, yearId: y } = await termRange(yearId, termId);
    const scope: Prisma.TeachingAssignmentWhereInput = {
      schoolClass: { yearId: y },
      ...(classId ? { OR: [{ classId: text(classId) }, { group: { classes: { some: { classId: text(classId) } } } }] } : {}),
      ...(subjectId ? { subjectId: text(subjectId) } : {}),
      ...(u.role === "TEACHER" ? { teacherId: u.id } : {}),
    };
    const max = await maxMark();
    const [marks, grades] = await Promise.all([
      db.lessonMark.findMany({ where: { lesson: { lessonDate: { gte: start, lte: end }, slot: { assignment: scope } } }, select: { studentId: true, mark: true, lesson: { select: { slot: { select: { assignment: { select: { subjectId: true } } } } } } } }),
      db.gradeEntry.findMany({ where: { assessment: { heldOn: { gte: start, lte: end }, kind: { in: ["FORMATIVE", "SUMMATIVE", "MONTHLY_EXAM"] }, assignment: scope } }, select: { studentId: true, score: true, assessment: { select: { kind: true, assignment: { select: { subjectId: true } } } } } }),
    ]);
    const rows = new Map<string, { studentId: string; subjectId: string; lesson: number[]; formative: number[]; summative: number[] }>();
    const row = (s: string, sub: string) => {
      const k = s + ":" + sub;
      const r = rows.get(k) ?? { studentId: s, subjectId: sub, lesson: [], formative: [], summative: [] };
      rows.set(k, r);
      return r;
    };
    marks.forEach((m) => row(m.studentId, m.lesson.slot.assignment.subjectId).lesson.push((m.mark / max) * 100));
    grades.forEach((g) => row(g.studentId, g.assessment.assignment.subjectId)[g.assessment.kind === "FORMATIVE" ? "formative" : "summative"].push(g.score));
    const studentIds = [...new Set([...rows.values()].map((r) => r.studentId))];
    const search = optText(q, 80);
    const [students, subjects] = await Promise.all([
      db.student.findMany({ where: { id: { in: studentIds }, ...(search ? { fullName: { contains: search, mode: "insensitive" } } : {}) }, select: { id: true, fullName: true, enrollments: { where: { yearId: y }, orderBy: { startsOn: "desc" }, take: 1, select: { schoolClass: { select: { name: true } } } } } }),
      db.subject.findMany({ select: { id: true, name: true, color: true } }),
    ]);
    const sMap = new Map(students.map((s) => [s.id, s]));
    const out = [...rows.values()]
      .filter((r) => sMap.has(r.studentId))
      .map((r) => {
        const l = avg(r.lesson),
          f = avg(r.formative),
          s = avg(r.summative);
        const parts = [l, f, s].filter((x): x is number => x !== null);
        const st = sMap.get(r.studentId)!;
        return {
          studentId: r.studentId,
          fullName: st.fullName,
          className: st.enrollments[0]?.schoolClass.name ?? "—",
          subject: subjects.find((x) => x.id === r.subjectId),
          lessonAverage: round(l),
          lessonMarks: r.lesson.length,
          formative: round(f),
          summative: round(s),
          total: round(avg(parts)),
        };
      })
      .sort((a, b) => (b.total ?? -1) - (a.total ?? -1));
    const n = page ? Math.max(1, Number(page) || 1) : 1;
    const totals = out.map((o) => o.total).filter((x): x is number => x !== null);
    return {
      items: out.slice((n - 1) * 25, n * 25),
      total: out.length,
      page: n,
      pageSize: 25,
      summary: { average: round(avg(totals)), excellent: totals.filter((t) => t >= 86).length, good: totals.filter((t) => t >= 71 && t < 86).length, satisfactory: totals.filter((t) => t >= 56 && t < 71).length, weak: totals.filter((t) => t < 56).length },
    };
  }

  /** Sinflar reytingi: per class × subject average. */
  @Get("classes") async classes(@Req() req: Request, @Query("yearId") yearId: unknown, @Query("termId") termId: unknown, @Query("subjectId") subjectId: unknown) {
    await staff(req);
    const { start, end, yearId: y } = await termRange(yearId, termId);
    const max = await maxMark();
    const scope: Prisma.TeachingAssignmentWhereInput = { schoolClass: { yearId: y }, ...(subjectId ? { subjectId: text(subjectId) } : {}) };
    const [marks, grades, classes] = await Promise.all([
      db.lessonMark.findMany({ where: { lesson: { lessonDate: { gte: start, lte: end }, slot: { assignment: scope } } }, select: { mark: true, lesson: { select: { slot: { select: { assignment: { select: { classId: true, subjectId: true } } } } } } } }),
      db.gradeEntry.findMany({ where: { assessment: { heldOn: { gte: start, lte: end }, kind: "SUMMATIVE", assignment: scope } }, select: { score: true, assessment: { select: { assignment: { select: { classId: true, subjectId: true } } } } } }),
      db.schoolClass.findMany({ where: { yearId: y }, select: { id: true, name: true, grade: true } }),
    ]);
    const map = new Map<string, { classId: string; subjectId: string; marks: number[]; summative: number[] }>();
    const get = (c: string, s: string) => {
      const k = c + ":" + s;
      const r = map.get(k) ?? { classId: c, subjectId: s, marks: [], summative: [] };
      map.set(k, r);
      return r;
    };
    marks.forEach((m) => get(m.lesson.slot.assignment.classId, m.lesson.slot.assignment.subjectId).marks.push((m.mark / max) * 100));
    grades.forEach((g) => get(g.assessment.assignment.classId, g.assessment.assignment.subjectId).summative.push(g.score));
    const subjects = await db.subject.findMany({ select: { id: true, name: true, color: true } });
    const items = [...map.values()].map((r) => {
      const a = avg(r.marks),
        s = avg(r.summative);
      const parts = [a, s].filter((x): x is number => x !== null);
      return { schoolClass: classes.find((c) => c.id === r.classId), subject: subjects.find((x) => x.id === r.subjectId), averageMark: round(a), marks: r.marks.length, summative: round(s), score: round(avg(parts)) };
    });
    items.sort((a, b) => (b.score ?? -1) - (a.score ?? -1));
    const byClass = classes
      .map((c) => {
        const own = items.filter((i) => i.schoolClass?.id === c.id).map((i) => i.score).filter((x): x is number => x !== null);
        return { schoolClass: c, score: round(avg(own)), subjects: own.length };
      })
      .filter((c) => c.subjects)
      .sort((a, b) => (b.score ?? 0) - (a.score ?? 0));
    return { items, byClass };
  }

  /** Davomat analitikasi: by lesson hour and by class. */
  @Get("attendance") async attendance(@Req() req: Request, @Query("from") from: unknown, @Query("to") to: unknown, @Query("classId") classId: unknown, @Query("grade") grade: unknown, @Query("subjectId") subjectId: unknown, @Query("teacherId") teacherId: unknown) {
    const u = await staff(req);
    const { start, end } = range(from, to, 31);
    const occ = await occurrences(
      {
        assignment: {
          active: true,
          ...(classId ? { OR: [{ classId: text(classId) }, { group: { classes: { some: { classId: text(classId) } } } }] } : {}),
          ...(grade ? { schoolClass: { grade: Number(grade) } } : {}),
          ...(subjectId ? { subjectId: text(subjectId) } : {}),
          ...(u.role === "TEACHER" ? { teacherId: u.id } : teacherId ? { teacherId: text(teacherId) } : {}),
        },
      },
      start,
      end,
    );
    const classIds = [...new Set(occ.flatMap((o) => (o.slot.assignment.group ? o.slot.assignment.group.classes.map((c) => c.classId) : [o.slot.assignment.classId])))];
    const [enrollments, marks, periods, classes] = await Promise.all([
      enrollmentsFor(classIds, start, end),
      db.attendance.findMany({ where: { slotId: { in: [...new Set(occ.map((o) => o.slot.id))] }, lessonDate: { gte: start, lte: end } }, select: { slotId: true, lessonDate: true, enrollmentId: true, status: true } }),
      db.lessonPeriod.findMany({ orderBy: { number: "asc" } }),
      db.schoolClass.findMany({ where: { id: { in: classIds } }, select: { id: true, name: true } }),
    ]);
    const markKey = new Map(marks.map((m) => [m.slotId + iso(m.lessonDate) + m.enrollmentId, m.status]));
    type Bucket = { students: number; present: number; absent: number; excused: number; late: number; unchecked: number };
    const empty = (): Bucket => ({ students: 0, present: 0, absent: 0, excused: 0, late: 0, unchecked: 0 });
    const byHour = new Map<string, Bucket & { label: string; order: number }>();
    const byClass = new Map<string, Bucket & { name: string }>();
    const total = empty();
    for (const o of occ) {
      const p = periods.find((x) => x.startMinute === o.slot.startMinute) ?? periods.find((x) => o.slot.startMinute >= x.startMinute && o.slot.startMinute < x.endMinute);
      const hk = p ? `P${p.number}` : `T${o.slot.startMinute}`;
      const hb = byHour.get(hk) ?? { ...empty(), label: p ? `${p.number}-soat` : `${String(Math.floor(o.slot.startMinute / 60)).padStart(2, "0")}:${String(o.slot.startMinute % 60).padStart(2, "0")}`, order: p ? p.number : 100 + o.slot.startMinute };
      byHour.set(hk, hb);
      for (const e of enrollments) {
        if (!inLesson(o.slot, e, o.date)) continue;
        const status = markKey.get(o.slot.id + iso(o.date) + e.id);
        const cb = byClass.get(e.classId) ?? { ...empty(), name: classes.find((c) => c.id === e.classId)?.name ?? "—" };
        byClass.set(e.classId, cb);
        for (const b of [hb, cb, total]) {
          b.students++;
          if (!status) b.unchecked++;
          else if (status === "PRESENT") b.present++;
          else if (status === "LATE") {
            b.present++;
            b.late++;
          } else if (status === "EXCUSED") b.excused++;
          else b.absent++;
        }
      }
    }
    const pct = (b: Bucket) => ({ ...b, presentPercent: b.students ? round((b.present / b.students) * 100) : null, absentPercent: b.students ? round(((b.absent + b.excused) / b.students) * 100) : null, uncheckedPercent: b.students ? round((b.unchecked / b.students) * 100) : null });
    return {
      from: iso(start),
      to: iso(end),
      lessons: occ.length,
      total: pct(total),
      byHour: [...byHour.values()].sort((a, b) => a.order - b.order).map(pct),
      byClass: [...byClass.values()].sort((a, b) => a.name.localeCompare(b.name)).map(pct),
    };
  }

  /** O‘qituvchi ish hisoboti. */
  @Get("teachers") async teachers(@Req() req: Request, @Query("from") from: unknown, @Query("to") to: unknown, @Query("teacherId") teacherId: unknown) {
    const u = await staff(req);
    const { start, end } = range(from, to);
    const tid = u.role === "TEACHER" ? u.id : optText(teacherId);
    const occ = await occurrences({ assignment: { active: true, ...(tid ? { teacherId: tid } : {}) } }, start, end);
    const slotIds = [...new Set(occ.map((o) => o.slot.id))];
    const [lessons, att, homework, teachers] = await Promise.all([
      db.lesson.findMany({ where: { slotId: { in: slotIds }, lessonDate: { gte: start, lte: end } }, select: { slotId: true, lessonDate: true, topic: true, homework: true, _count: { select: { marks: true } } } }),
      db.attendance.groupBy({ by: ["slotId", "lessonDate"], where: { slotId: { in: slotIds }, lessonDate: { gte: start, lte: end } }, _count: true, orderBy: { slotId: "asc" } }),
      db.homework.groupBy({ by: ["assignmentId"], where: { assignedOn: { gte: start, lte: end } }, _count: true, orderBy: { assignmentId: "asc" } }),
      db.user.findMany({ where: { role: "TEACHER", ...(tid ? { id: tid } : {}) }, select: { id: true, name: true, active: true } }),
    ]);
    const lessonKey = new Map(lessons.map((l) => [l.slotId + iso(l.lessonDate), l]));
    const attKey = new Set(att.map((a) => a.slotId + iso(a.lessonDate)));
    const rows = new Map<string, { planned: number; conducted: number; homework: number; topics: number; marked: number; assignments: Set<string> }>();
    for (const o of occ) {
      const t = o.slot.assignment.teacherId;
      const r = rows.get(t) ?? { planned: 0, conducted: 0, homework: 0, topics: 0, marked: 0, assignments: new Set<string>() };
      rows.set(t, r);
      r.assignments.add(o.slot.assignmentId);
      r.planned++;
      const k = o.slot.id + iso(o.date),
        l = lessonKey.get(k);
      const done = attKey.has(k) || !!l?.topic;
      if (done) r.conducted++;
      if (l?.topic) r.topics++;
      if (l?.homework) r.homework++;
      if (done && l && l._count.marks) r.marked++;
    }
    return teachers
      .filter((t) => rows.has(t.id) || tid)
      .map((t) => {
        const r = rows.get(t.id) ?? { planned: 0, conducted: 0, homework: 0, topics: 0, marked: 0, assignments: new Set<string>() };
        const extraHomework = homework.filter((h) => r.assignments.has(h.assignmentId)).reduce((s, h) => s + (h._count as number), 0);
        return {
          teacher: t,
          planned: r.planned,
          conducted: r.conducted,
          missed: r.planned - r.conducted,
          homework: r.homework + extraHomework,
          topics: r.topics,
          markedPercent: r.conducted ? round((r.marked / r.conducted) * 100) : null,
          conductedPercent: r.planned ? round((r.conducted / r.planned) * 100) : null,
        };
      })
      .sort((a, b) => a.teacher.name.localeCompare(b.teacher.name));
  }

  /** Baholar tahlili: by teacher or by student. */
  @Get("marks") async marks(@Req() req: Request, @Query("from") from: unknown, @Query("to") to: unknown, @Query("view") view: unknown, @Query("classId") classId: unknown, @Query("subjectId") subjectId: unknown, @Query("teacherId") teacherId: unknown) {
    const u = await staff(req);
    const { start, end } = range(from, to, 366);
    const where: Prisma.LessonMarkWhereInput = {
      lesson: {
        lessonDate: { gte: start, lte: end },
        slot: {
          assignment: {
            ...(classId ? { OR: [{ classId: text(classId) }, { group: { classes: { some: { classId: text(classId) } } } }] } : {}),
            ...(subjectId ? { subjectId: text(subjectId) } : {}),
            ...(u.role === "TEACHER" ? { teacherId: u.id } : teacherId ? { teacherId: text(teacherId) } : {}),
          },
        },
      },
    };
    const rows = await db.lessonMark.findMany({ where, select: { mark: true, comment: true, studentId: true, lesson: { select: { lessonDate: true, slot: { select: { assignment: { select: { teacherId: true } } } } } } } });
    const max = await maxMark();
    const key = view === "students" ? (r: (typeof rows)[number]) => r.studentId : (r: (typeof rows)[number]) => r.lesson.slot.assignment.teacherId;
    const map = new Map<string, { count: number; sum: number; comments: number; last: Date | null; dist: number[] }>();
    for (const r of rows) {
      const k = key(r);
      const m = map.get(k) ?? { count: 0, sum: 0, comments: 0, last: null, dist: Array(max + 1).fill(0) };
      m.count++;
      m.sum += r.mark;
      if (r.comment) m.comments++;
      if (!m.last || r.lesson.lessonDate > m.last) m.last = r.lesson.lessonDate;
      if (max <= 10) m.dist[r.mark]++;
      map.set(k, m);
    }
    const ids = [...map.keys()];
    const names =
      view === "students"
        ? await db.student.findMany({ where: { id: { in: ids } }, select: { id: true, fullName: true, enrollments: { where: enrolledOn(date(today())), take: 1, select: { schoolClass: { select: { name: true } } } } } })
        : await db.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } });
    return {
      maxMark: max,
      items: ids
        .map((id) => {
          const m = map.get(id)!;
          const n = names.find((x) => x.id === id) as { id: string; name?: string; fullName?: string; enrollments?: { schoolClass: { name: string } }[] } | undefined;
          return { id, name: n?.name ?? n?.fullName ?? "—", className: n?.enrollments?.[0]?.schoolClass.name ?? null, count: m.count, average: round(m.sum / m.count, 2), comments: m.comments, lastMark: m.last ? iso(m.last) : null, distribution: max <= 10 ? m.dist.slice(1) : [] };
        })
        .sort((a, b) => b.count - a.count),
    };
  }
}
