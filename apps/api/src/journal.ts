import { Controller, Get, Post, Req, Body, Param, Query, BadRequestException, ConflictException, ForbiddenException, NotFoundException } from "@nestjs/common";
import type { Request } from "express";
import { Prisma } from "@prisma/client";
import { current } from "./auth";
import { admin, fields, text, date } from "./academics";
import { db } from "./database";
import { assertLessonStarted, today } from "./school-date";
import { lockSchedule } from "./schedule-lock";
import { assignment, audit, membership } from "./learning";
import { rosterWhere } from "./roster";
import { staff, optText, pageOf, maxMark } from "./school";

type Tx = Prisma.TransactionClient;
type Actor = { id: string; role: string };
const DAY = 86400000;
const iso = (d: Date) => d.toISOString().slice(0, 10);

function dates(from: Date, to: Date) {
  const out: Date[] = [];
  for (let t = from.getTime(); t <= to.getTime(); t += DAY) out.push(new Date(t));
  return out;
}
async function termFor(tx: Tx, yearId: string, termId: unknown) {
  if (termId) {
    const t = await tx.term.findFirst({ where: { id: text(termId), yearId } });
    if (!t) throw new NotFoundException("Chorak topilmadi");
    return t;
  }
  const on = date(today());
  return (
    (await tx.term.findFirst({ where: { yearId, startsOn: { lte: on }, endsOn: { gte: on } } })) ??
    (await tx.term.findFirst({ where: { yearId, startsOn: { gt: on } }, orderBy: { number: "asc" } })) ??
    (await tx.term.findFirst({ where: { yearId }, orderBy: { number: "desc" } }))
  );
}
/** Resolve a timetable slot + date the actor may write to, with the open term covering it. */
export async function lessonContext(tx: Tx, slotId: unknown, raw: unknown, u: Actor) {
  const lessonDate = date(raw);
  const slot = await tx.timetableSlot.findUnique({ where: { id: text(slotId) } });
  if (!slot) throw new NotFoundException("Dars topilmadi");
  const a = await assignment(tx, slot.assignmentId, u);
  const y = a.schoolClass.year;
  if ((lessonDate.getUTCDay() || 7) !== slot.weekday || lessonDate < y.startsOn || lessonDate > y.endsOn)
    throw new BadRequestException("Sana dars kuniga mos emas");
  const term = await tx.term.findFirst({ where: { yearId: a.schoolClass.yearId, startsOn: { lte: lessonDate }, endsOn: { gte: lessonDate } } });
  if (!term) throw new BadRequestException("Bu sana hech bir chorakka kirmaydi");
  if (term.closed) throw new ConflictException("Chorak yopilgan");
  assertLessonStarted(lessonDate, slot.startMinute);
  return { slot, a, lessonDate, term };
}
function revisionOf(v: unknown) {
  if (typeof v !== "number" || !Number.isInteger(v) || v < 0) throw new BadRequestException("Versiya noto‘g‘ri");
  return v;
}
const band = (grade: number) => (grade <= 4 ? "PRIMARY" : "SECONDARY");

@Controller("api/journal")
export class JournalController {
  /** Journal index: every class/group-subject pair the user may open. */
  @Get("index") async index(@Req() req: Request, @Query("yearId") yearId: unknown) {
    const u = await staff(req);
    const rows = await db.teachingAssignment.findMany({
      where: { active: true, ...(u.role === "TEACHER" ? { teacherId: u.id } : {}), ...(yearId ? { schoolClass: { yearId: text(yearId) } } : {}) },
      select: {
        id: true,
        schoolClass: { select: { id: true, name: true, grade: true, language: true, homeroomTeacher: { select: { name: true } } } },
        subject: { select: { id: true, name: true, color: true, seasonal: true } },
        teacher: { select: { id: true, name: true } },
        group: { select: { id: true, name: true, level: true, classes: { select: { schoolClass: { select: { id: true, name: true } } } } } },
        _count: { select: { lessons: { where: { active: true } } } },
      },
      orderBy: [{ schoolClass: { grade: "asc" } }, { schoolClass: { name: "asc" } }, { subject: { name: "asc" } }],
    });
    return rows.map((r) => ({ ...r, weeklyLessons: r._count.lessons }));
  }

  @Get() async grid(@Req() req: Request, @Query("assignmentId") assignmentId: unknown, @Query("termId") termId: unknown) {
    const u = await current(req);
    return db.$transaction(async (tx) => {
      const a = await assignment(tx, text(assignmentId), u);
      const terms = await tx.term.findMany({ where: { yearId: a.schoolClass.yearId }, orderBy: { number: "asc" } });
      const term = await termFor(tx, a.schoolClass.yearId, termId);
      const group = a.groupId ? await tx.studyGroup.findUnique({ where: { id: a.groupId }, select: { id: true, name: true, level: true } }) : null;
      const base = { assignment: { id: a.id, active: a.active, schoolClass: { id: a.schoolClass.id, name: a.schoolClass.name, grade: a.schoolClass.grade }, subject: { id: a.subject.id, name: a.subject.name, color: a.subject.color }, group }, terms, maxMark: await maxMark(tx), canEdit: a.active };
      if (!term) return { ...base, term: null, students: [], lessons: [], marks: [], attendance: [], topics: [], assessments: [] };
      const slots = await tx.timetableSlot.findMany({ where: { assignmentId: a.id }, orderBy: [{ weekday: "asc" }, { startMinute: "asc" }] });
      const slotIds = slots.map((s) => s.id);
      const range = { gte: term.startsOn, lte: term.endsOn };
      const [records, enrollments, topics, assessments] = await Promise.all([
        tx.lesson.findMany({ where: { slotId: { in: slotIds }, lessonDate: range } }),
        tx.enrollment.findMany({
          where: { ...rosterWhere(a), AND: [{ OR: [{ startsOn: null }, { startsOn: { lte: term.endsOn } }] }, { OR: [{ endsOn: null }, { endsOn: { gte: term.startsOn } }] }] },
          select: { id: true, startsOn: true, endsOn: true, student: { select: { id: true, code: true, fullName: true } } },
          orderBy: [{ student: { fullName: "asc" } }, { startsOn: "asc" }],
        }),
        tx.planTopic.findMany({ where: { assignmentId: a.id, termId: term.id }, orderBy: { order: "asc" } }),
        tx.assessment.findMany({ where: { assignmentId: a.id, termId: term.id, kind: { in: ["FORMATIVE", "SUMMATIVE", "MONTHLY_EXAM"] } }, include: { grades: { select: { studentId: true, score: true } } }, orderBy: { heldOn: "asc" } }),
      ]);
      const hasRecord = new Set(records.map((r) => r.slotId + iso(r.lessonDate)));
      const attendance = await tx.attendance.findMany({ where: { slotId: { in: slotIds }, lessonDate: range, enrollmentId: { in: enrollments.map((e) => e.id) } }, select: { slotId: true, lessonDate: true, enrollmentId: true, status: true, note: true, revision: true } });
      attendance.forEach((x) => hasRecord.add(x.slotId + iso(x.lessonDate)));
      const lessons = [];
      for (const d of dates(term.startsOn, term.endsOn)) {
        const wd = d.getUTCDay() || 7;
        for (const s of slots) {
          if (s.weekday !== wd || (!s.active && !hasRecord.has(s.id + iso(d)))) continue;
          const r = records.find((x) => x.slotId === s.id && x.lessonDate.getTime() === d.getTime());
          lessons.push({ slotId: s.id, date: iso(d), startMinute: s.startMinute, endMinute: s.endMinute, cancelled: !s.active, lessonId: r?.id ?? null, topic: r?.topic ?? "", topicId: r?.topicId ?? null, homework: r?.homework ?? "", revision: r?.revision ?? 0 });
        }
      }
      const marks = await tx.lessonMark.findMany({ where: { lessonId: { in: records.map((r) => r.id) } }, select: { lessonId: true, studentId: true, mark: true, comment: true, revision: true } });
      const students = new Map<string, { studentId: string; code: string; fullName: string; enrollments: { id: string; startsOn: Date | null; endsOn: Date | null }[] }>();
      for (const e of enrollments) {
        const s = students.get(e.student.id) ?? { studentId: e.student.id, code: e.student.code, fullName: e.student.fullName, enrollments: [] };
        s.enrollments.push({ id: e.id, startsOn: e.startsOn, endsOn: e.endsOn });
        students.set(e.student.id, s);
      }
      return {
        ...base,
        term,
        students: [...students.values()],
        lessons,
        marks,
        attendance: attendance.map((x) => ({ ...x, lessonDate: iso(x.lessonDate) })),
        topics,
        assessments: assessments.map((x) => ({ id: x.id, title: x.title, kind: x.kind, heldOn: iso(x.heldOn), grades: x.grades })),
      };
    });
  }

  @Post("lesson") async lesson(@Req() req: Request, @Body() body: unknown) {
    const u = await current(req),
      b = fields(body, ["slotId", "date", "topic", "topicId", "homework", "revision"]);
    const topic = optText(b.topic, 300) ?? "",
      homework = typeof b.homework === "string" ? b.homework.trim().slice(0, 3000) : "",
      topicId = optText(b.topicId),
      rev = revisionOf(b.revision);
    return db.$transaction(async (tx) => {
      await lockSchedule(tx);
      const { slot, a, lessonDate, term } = await lessonContext(tx, b.slotId, b.date, u);
      if (!a.active) throw new ConflictException("Biriktirish faol emas");
      if (topicId && !(await tx.planTopic.findFirst({ where: { id: topicId, assignmentId: a.id, termId: term.id } }))) throw new BadRequestException("Mavzu ish rejada topilmadi");
      const old = await tx.lesson.findUnique({ where: { slotId_lessonDate: { slotId: slot.id, lessonDate } } });
      if ((old?.revision ?? 0) !== rev) throw new ConflictException("Dars ma’lumoti yangilangan. Qayta yuklang.");
      const saved = old
        ? await tx.lesson.update({ where: { id: old.id }, data: { topic, topicId, homework, revision: { increment: 1 } } })
        : await tx.lesson.create({ data: { slotId: slot.id, lessonDate, topic, topicId, homework } });
      await audit(tx, u, "LESSON_RECORD_SAVED", saved.id, { before: old ? { topic: old.topic, homework: old.homework } : null, after: { topic, homework } });
      return saved;
    });
  }

  @Post("mark") async mark(@Req() req: Request, @Body() body: unknown) {
    const u = await current(req),
      b = fields(body, ["slotId", "date", "studentId", "mark", "comment", "revision"]);
    const studentId = text(b.studentId),
      comment = optText(b.comment, 500) ?? "",
      rev = revisionOf(b.revision);
    if (String(b.date) > today()) throw new BadRequestException("Kelajakdagi darsga baho qo‘yilmaydi");
    return db.$transaction(async (tx) => {
      await lockSchedule(tx);
      const { slot, a, lessonDate } = await lessonContext(tx, b.slotId, b.date, u);
      if (!a.active || !slot.active) throw new ConflictException("Dars yoki biriktirish bekor qilingan");
      const max = await maxMark(tx);
      if (b.mark !== null && (typeof b.mark !== "number" || !Number.isInteger(b.mark) || b.mark < 1 || b.mark > max)) throw new BadRequestException(`Baho 1–${max} oralig‘ida bo‘lsin`);
      const enrollment = await tx.enrollment.findFirst({ where: { studentId, ...rosterWhere(a), ...membership(lessonDate) } });
      if (!enrollment) throw new ForbiddenException("O‘quvchi bu sanada guruhda emas");
      const att = await tx.attendance.findUnique({ where: { slotId_lessonDate_enrollmentId: { slotId: slot.id, lessonDate, enrollmentId: enrollment.id } } });
      if (b.mark !== null && att && (att.status === "ABSENT" || att.status === "EXCUSED")) throw new ConflictException("Darsda bo‘lmagan o‘quvchiga baho qo‘yilmaydi");
      const lesson = (await tx.lesson.findUnique({ where: { slotId_lessonDate: { slotId: slot.id, lessonDate } } })) ?? (await tx.lesson.create({ data: { slotId: slot.id, lessonDate } }));
      const old = await tx.lessonMark.findUnique({ where: { lessonId_studentId: { lessonId: lesson.id, studentId } } });
      if ((old?.revision ?? 0) !== rev) throw new ConflictException("Baho yangilangan. Qayta yuklang.");
      let saved = null;
      if (b.mark === null) {
        if (old) await tx.lessonMark.delete({ where: { id: old.id } });
      } else
        saved = old
          ? await tx.lessonMark.update({ where: { id: old.id }, data: { mark: b.mark as number, comment, revision: { increment: 1 } } })
          : await tx.lessonMark.create({ data: { lessonId: lesson.id, studentId, mark: b.mark as number, comment, createdById: u.id } });
      await audit(tx, u, old ? (saved ? "LESSON_MARK_EDITED" : "LESSON_MARK_DELETED") : "LESSON_MARK_CREATED", lesson.id, { studentId, before: old ? { mark: old.mark, comment: old.comment } : null, after: saved ? { mark: saved.mark, comment } : null });
      return { lessonId: lesson.id, lessonRevision: lesson.revision, mark: saved };
    });
  }

  /* ───── Ish reja (lesson plan topics) ───── */
  @Get("plan") async plan(@Req() req: Request, @Query("assignmentId") assignmentId: unknown, @Query("termId") termId: unknown) {
    const u = await current(req);
    return db.$transaction(async (tx) => {
      const a = await assignment(tx, text(assignmentId), u);
      const term = await termFor(tx, a.schoolClass.yearId, termId);
      if (!term) return { term: null, topics: [] };
      const topics = await tx.planTopic.findMany({ where: { assignmentId: a.id, termId: term.id }, include: { _count: { select: { lessons: true } } }, orderBy: { order: "asc" } });
      return { term, topics };
    });
  }
  @Post("plan") async savePlan(@Req() req: Request, @Body() body: unknown) {
    const u = await current(req),
      b = fields(body, ["assignmentId", "termId", "topics"]);
    if (!Array.isArray(b.topics) || b.topics.length > 200) throw new BadRequestException("0–200 ta mavzu kiriting");
    const topics = b.topics.map((raw, i) => {
      const t = fields(raw, ["title", "hours"]);
      if (t.hours !== undefined && (typeof t.hours !== "number" || !Number.isInteger(t.hours) || t.hours < 1 || t.hours > 20)) throw new BadRequestException(`${i + 1}-mavzu: soat 1–20`);
      return { order: i + 1, title: text(t.title, 300), hours: (t.hours as number) ?? 1 };
    });
    return db.$transaction(async (tx) => {
      const a = await assignment(tx, text(b.assignmentId), u);
      const term = await tx.term.findFirst({ where: { id: text(b.termId), yearId: a.schoolClass.yearId } });
      if (!term) throw new NotFoundException("Chorak topilmadi");
      if (term.closed) throw new ConflictException("Chorak yopilgan");
      for (const t of topics)
        await tx.planTopic.upsert({ where: { assignmentId_termId_order: { assignmentId: a.id, termId: term.id, order: t.order } }, create: { assignmentId: a.id, termId: term.id, ...t }, update: t });
      await tx.planTopic.deleteMany({ where: { assignmentId: a.id, termId: term.id, order: { gt: topics.length } } });
      await audit(tx, u, "LESSON_PLAN_SAVED", a.id, { termId: term.id, topics: topics.length });
      return tx.planTopic.findMany({ where: { assignmentId: a.id, termId: term.id }, orderBy: { order: "asc" } });
    });
  }

  /* ───── Cheklist ───── */
  @Get("checklist/items") async items(@Req() req: Request) {
    await staff(req);
    const subjects = await db.subject.findMany({ where: { active: true }, select: { id: true, name: true, color: true, checklistItems: { where: { active: true }, orderBy: { order: "asc" } } }, orderBy: { name: "asc" } });
    return subjects;
  }
  @Post("checklist/items") async saveItems(@Req() req: Request, @Body() body: unknown) {
    const u = await admin(req),
      b = fields(body, ["subjectId", "band", "items"]);
    const subjectId = text(b.subjectId);
    if (b.band !== "PRIMARY" && b.band !== "SECONDARY") throw new BadRequestException("Sinflar oralig‘ini tanlang");
    if (!Array.isArray(b.items) || b.items.length > 4) throw new BadRequestException("0–4 ta band kiriting");
    const items = b.items.map((raw, i) => {
      const it = fields(raw, ["code", "name", "description"]);
      const code = text(it.code, 4).toUpperCase();
      return { code, name: text(it.name, 80), description: optText(it.description, 300) ?? "", order: i + 1 };
    });
    if (new Set(items.map((i) => i.code)).size !== items.length) throw new BadRequestException("Kodlar takrorlanmasin");
    return db.$transaction(async (tx) => {
      if (!(await tx.subject.findUnique({ where: { id: subjectId } }))) throw new NotFoundException();
      const old = await tx.checklistItem.findMany({ where: { subjectId, band: b.band as string, active: true }, include: { _count: { select: { marks: true } } } });
      // Items with marks are retired (kept for history); new rules apply to later topics.
      for (const o of old) {
        if (o._count.marks) await tx.checklistItem.update({ where: { id: o.id }, data: { active: false } });
        else await tx.checklistItem.delete({ where: { id: o.id } });
      }
      if (items.length) await tx.checklistItem.createMany({ data: items.map((i) => ({ ...i, subjectId, band: b.band as string })) });
      await audit(tx, u, "CHECKLIST_ITEMS_SAVED", subjectId, { band: b.band as string, items: items.map((i) => i.code) });
      return tx.checklistItem.findMany({ where: { subjectId, active: true }, orderBy: [{ band: "asc" }, { order: "asc" }] });
    });
  }
  @Get("checklist") async checklist(@Req() req: Request, @Query("assignmentId") assignmentId: unknown, @Query("termId") termId: unknown) {
    const u = await current(req);
    return db.$transaction(async (tx) => {
      const a = await assignment(tx, text(assignmentId), u);
      const term = await termFor(tx, a.schoolClass.yearId, termId);
      if (!term) return { term: null, items: [], topics: [], students: [], marks: [] };
      const lessons = await tx.lesson.findMany({
        where: { slot: { assignmentId: a.id }, lessonDate: { gte: term.startsOn, lte: term.endsOn }, topic: { not: "" } },
        orderBy: [{ lessonDate: "asc" }, { slot: { startMinute: "asc" } }],
        select: { id: true, lessonDate: true, topic: true },
      });
      const marks = await tx.checklistMark.findMany({ where: { lessonId: { in: lessons.map((l) => l.id) } }, select: { lessonId: true, studentId: true, itemId: true, value: true, comment: true, updatedAt: true } });
      const usedItems = [...new Set(marks.map((m) => m.itemId))];
      const items = await tx.checklistItem.findMany({ where: { subjectId: a.subjectId, band: band(a.schoolClass.grade), OR: [{ active: true }, { id: { in: usedItems } }] }, orderBy: [{ active: "desc" }, { order: "asc" }] });
      const roster = await tx.enrollment.findMany({ where: { ...rosterWhere(a), ...membership(date(today()) > term.endsOn ? term.endsOn : date(today())) }, select: { student: { select: { id: true, fullName: true } } }, orderBy: { student: { fullName: "asc" } } });
      const activeItems = items.filter((i) => i.active);
      const perTopic = activeItems.length || 1;
      const students = roster.map((r) => {
        const own = marks.filter((m) => m.studentId === r.student.id && activeItems.some((i) => i.id === m.itemId));
        const total = own.reduce((s, m) => s + m.value, 0);
        const possible = lessons.length * perTopic;
        return { id: r.student.id, fullName: r.student.fullName, total, percent: possible ? Math.round((total / possible) * 1000) / 10 : null };
      });
      const ranked = [...students].sort((x, y) => (y.percent ?? -1) - (x.percent ?? -1));
      const withRank = students.map((s) => ({ ...s, rank: s.percent === null ? null : ranked.findIndex((r) => r.id === s.id) + 1 }));
      const vals = withRank.map((s) => s.percent).filter((p): p is number => p !== null);
      return {
        term,
        band: band(a.schoolClass.grade),
        canEdit: a.active && !term.closed,
        items,
        topics: lessons.map((l, i) => ({ lessonId: l.id, order: i + 1, date: iso(l.lessonDate), topic: l.topic })),
        students: withRank,
        marks,
        groupAverage: vals.length ? Math.round((vals.reduce((x, y) => x + y, 0) / vals.length) * 10) / 10 : null,
        below70: vals.filter((v) => v < 70).length,
      };
    });
  }
  @Post("checklist/mark") async checklistMark(@Req() req: Request, @Body() body: unknown) {
    const u = await current(req),
      b = fields(body, ["lessonId", "studentId", "itemId", "value", "comment"]);
    const lessonId = text(b.lessonId),
      studentId = text(b.studentId),
      itemId = text(b.itemId),
      comment = optText(b.comment, 300) ?? "";
    if (b.value !== null && b.value !== 0 && b.value !== 1) throw new BadRequestException("Qiymat 0 yoki 1 bo‘lsin");
    return db.$transaction(async (tx) => {
      const lesson = await tx.lesson.findUnique({ where: { id: lessonId }, include: { slot: true } });
      if (!lesson) throw new NotFoundException();
      const a = await assignment(tx, lesson.slot.assignmentId, u);
      const term = await tx.term.findFirst({ where: { yearId: a.schoolClass.yearId, startsOn: { lte: lesson.lessonDate }, endsOn: { gte: lesson.lessonDate } } });
      if (!a.active || !term || term.closed) throw new ConflictException("Chorak yopilgan yoki biriktirish faol emas");
      const item = await tx.checklistItem.findFirst({ where: { id: itemId, subjectId: a.subjectId, active: true } });
      if (!item) throw new BadRequestException("Band topilmadi");
      if (!(await tx.enrollment.findFirst({ where: { studentId, ...rosterWhere(a), ...membership(lesson.lessonDate) } }))) throw new ForbiddenException("O‘quvchi guruhda emas");
      const key = { lessonId_studentId_itemId: { lessonId, studentId, itemId } };
      if (b.value === null) {
        await tx.checklistMark.deleteMany({ where: { lessonId, studentId, itemId } });
        return { ok: true, mark: null };
      }
      const mark = await tx.checklistMark.upsert({ where: key, create: { lessonId, studentId, itemId, value: b.value as number, comment }, update: { value: b.value as number, comment } });
      return { ok: true, mark };
    });
  }
  @Get("checklist/overview") async overview(@Req() req: Request, @Query("yearId") yearId: unknown, @Query("q") q: unknown) {
    await admin(req);
    const search = optText(q, 80);
    const assignments = await db.teachingAssignment.findMany({
      where: {
        active: true,
        subject: { checklistItems: { some: { active: true } } },
        ...(yearId ? { schoolClass: { yearId: text(yearId) } } : {}),
        ...(search ? { OR: [{ schoolClass: { name: { contains: search, mode: "insensitive" } } }, { subject: { name: { contains: search, mode: "insensitive" } } }, { teacher: { name: { contains: search, mode: "insensitive" } } }] } : {}),
      },
      include: { schoolClass: { select: { name: true, grade: true, yearId: true } }, subject: { select: { id: true, name: true, color: true, checklistItems: { where: { active: true }, select: { id: true, band: true } } } }, teacher: { select: { name: true } }, group: { select: { name: true } } },
    });
    const on = date(today());
    const out = [];
    for (const a of assignments) {
      const term = await db.term.findFirst({ where: { yearId: a.schoolClass.yearId, startsOn: { lte: on }, endsOn: { gte: on } } });
      if (!term) continue;
      const items = a.subject.checklistItems.filter((i) => i.band === band(a.schoolClass.grade));
      if (!items.length) continue;
      const lessons = await db.lesson.findMany({ where: { slot: { assignmentId: a.id }, lessonDate: { gte: term.startsOn, lte: term.endsOn }, topic: { not: "" } }, select: { id: true } });
      const marks = await db.checklistMark.findMany({ where: { lessonId: { in: lessons.map((l) => l.id) }, itemId: { in: items.map((i) => i.id) } }, select: { studentId: true, value: true, updatedAt: true } });
      const roster = await db.enrollment.count({ where: { ...rosterWhere(a), ...membership(on) } });
      const by = new Map<string, number>();
      marks.forEach((m) => by.set(m.studentId, (by.get(m.studentId) ?? 0) + m.value));
      const possible = lessons.length * items.length;
      const percents = [...by.values()].map((v) => (possible ? (v / possible) * 100 : 0));
      const last = marks.reduce<Date | null>((x, m) => (!x || m.updatedAt > x ? m.updatedAt : x), null);
      out.push({
        assignmentId: a.id,
        name: a.group ? `${a.group.name} · ${a.subject.name}` : `${a.schoolClass.name} · ${a.subject.name}`,
        subject: a.subject,
        teacher: a.teacher.name,
        topics: lessons.length,
        students: roster,
        lastEntry: last,
        average: percents.length ? Math.round((percents.reduce((x, y) => x + y, 0) / percents.length) * 10) / 10 : null,
        below70: percents.filter((p) => p < 70).length,
      });
    }
    const avgs = out.map((o) => o.average).filter((x): x is number => x !== null);
    return {
      items: out,
      summary: {
        groups: out.length,
        subjects: new Set(out.map((o) => o.subject.id)).size,
        average: avgs.length ? Math.round((avgs.reduce((x, y) => x + y, 0) / avgs.length) * 10) / 10 : null,
        below70: out.reduce((s, o) => s + o.below70, 0),
        stale: out.filter((o) => !o.lastEntry || Date.now() - o.lastEntry.getTime() > 7 * DAY).length,
      },
    };
  }
}

/* ───────────── Mavsumiy baholash (formative / summative) ───────────── */
const KINDS = ["FORMATIVE", "SUMMATIVE"];
@Controller("api/seasonal")
export class SeasonalController {
  @Get() async list(
    @Req() req: Request,
    @Query("yearId") yearId: unknown,
    @Query("termId") termId: unknown,
    @Query("classId") classId: unknown,
    @Query("subjectId") subjectId: unknown,
    @Query("kind") kind: unknown,
    @Query("q") q: unknown,
    @Query("page") page: unknown,
  ) {
    const u = await staff(req);
    const n = pageOf(page),
      search = optText(q, 80);
    if (kind !== undefined && kind !== "" && !KINDS.includes(String(kind))) throw new BadRequestException();
    const where: Prisma.GradeEntryWhereInput = {
      assessment: {
        kind: kind ? String(kind) : { in: KINDS },
        ...(termId ? { termId: text(termId) } : yearId ? { term: { yearId: text(yearId) } } : {}),
        assignment: {
          ...(classId ? { classId: text(classId) } : {}),
          ...(subjectId ? { subjectId: text(subjectId) } : {}),
          ...(u.role === "TEACHER" ? { teacherId: u.id } : {}),
        },
      },
      ...(search ? { student: { fullName: { contains: search, mode: "insensitive" } } } : {}),
    };
    const [items, total] = await db.$transaction([
      db.gradeEntry.findMany({
        where,
        select: {
          id: true,
          score: true,
          note: true,
          revision: true,
          student: { select: { id: true, fullName: true } },
          assessment: { select: { id: true, title: true, kind: true, heldOn: true, term: { select: { number: true, closed: true } }, assignment: { select: { id: true, schoolClass: { select: { name: true } }, subject: { select: { name: true, color: true } }, group: { select: { name: true } } } } } },
        },
        orderBy: [{ assessment: { heldOn: "desc" } }, { student: { fullName: "asc" } }],
        skip: (n - 1) * 25,
        take: 25,
      }),
      db.gradeEntry.count({ where }),
    ]);
    return { items, total, page: n, pageSize: 25 };
  }

  @Get("sheet") async sheet(@Req() req: Request, @Query("assignmentId") assignmentId: unknown, @Query("kind") kind: unknown, @Query("heldOn") heldOn: unknown, @Query("title") title: unknown) {
    const u = await current(req);
    if (!KINDS.includes(String(kind))) throw new BadRequestException("Turini tanlang");
    const on = date(heldOn);
    return db.$transaction(async (tx) => {
      const a = await assignment(tx, text(assignmentId), u);
      const label = optText(title, 100) ?? (kind === "FORMATIVE" ? "Formativ baholash" : "Summativ baholash");
      const exam = await tx.assessment.findFirst({ where: { assignmentId: a.id, heldOn: on, title: label, kind: String(kind) }, include: { grades: true, term: true } });
      const term = exam?.term ?? (await tx.term.findFirst({ where: { yearId: a.schoolClass.yearId, startsOn: { lte: on }, endsOn: { gte: on } } }));
      const roster = await tx.enrollment.findMany({ where: { ...rosterWhere(a), ...membership(on) }, select: { student: { select: { id: true, code: true, fullName: true } } }, orderBy: { student: { fullName: "asc" } } });
      return {
        assessment: exam ? { id: exam.id, title: exam.title } : null,
        title: label,
        term,
        canEdit: a.active && !!term && !term.closed,
        rows: roster.map((r) => {
          const g = exam?.grades.find((x) => x.studentId === r.student.id);
          return { student: r.student, score: g?.score ?? null, note: g?.note ?? "", revision: g?.revision ?? 0 };
        }),
      };
    });
  }

  @Post() async save(@Req() req: Request, @Body() body: unknown) {
    const u = await current(req),
      b = fields(body, ["assignmentId", "kind", "heldOn", "title", "rows"]);
    if (!KINDS.includes(String(b.kind))) throw new BadRequestException("Turini tanlang");
    const heldOn = date(b.heldOn),
      kind = String(b.kind),
      title = optText(b.title, 100) ?? (kind === "FORMATIVE" ? "Formativ baholash" : "Summativ baholash");
    if (iso(heldOn) > today()) throw new BadRequestException("Kelajak sanaga baho qo‘yilmaydi");
    if (!Array.isArray(b.rows) || !b.rows.length || b.rows.length > 300) throw new BadRequestException("Ro‘yxat bo‘sh");
    const rows = b.rows.map((raw, i) => {
      const r = fields(raw, ["studentId", "score", "note"]);
      if (r.score !== null && (typeof r.score !== "number" || !Number.isFinite(r.score) || r.score < 0 || r.score > 100)) throw new BadRequestException(`${i + 1}-qator: ball 0–100`);
      return { studentId: text(r.studentId), score: r.score as number | null, note: optText(r.note, 300) ?? "" };
    });
    return db.$transaction(async (tx) => {
      await lockSchedule(tx);
      const a = await assignment(tx, text(b.assignmentId), u);
      if (!a.active) throw new ConflictException("Biriktirish faol emas");
      if (!a.subject.seasonal) throw new BadRequestException("Bu fan mavsumiy baholanmaydi");
      const term = await tx.term.findFirst({ where: { yearId: a.schoolClass.yearId, startsOn: { lte: heldOn }, endsOn: { gte: heldOn } } });
      if (!term) throw new BadRequestException("Avval chorak sanalarini sozlang");
      if (term.closed) throw new ConflictException("Chorak yopilgan");
      const exam =
        (await tx.assessment.findFirst({ where: { assignmentId: a.id, heldOn, title } })) ??
        (await tx.assessment.create({ data: { assignmentId: a.id, termId: term.id, title, kind, heldOn } }));
      if (exam.kind !== kind) throw new ConflictException("Shu nomdagi boshqa turdagi baholash mavjud");
      const members = await tx.enrollment.findMany({ where: { ...rosterWhere(a), ...membership(heldOn), studentId: { in: rows.map((r) => r.studentId) } }, select: { studentId: true } });
      const allowed = new Set(members.map((m) => m.studentId));
      let saved = 0;
      for (const r of rows) {
        if (!allowed.has(r.studentId)) throw new ForbiddenException("Ro‘yxatda guruhga tegishli bo‘lmagan o‘quvchi bor");
        const old = await tx.gradeEntry.findUnique({ where: { assessmentId_studentId: { assessmentId: exam.id, studentId: r.studentId } } });
        if (r.score === null) {
          if (old) await tx.gradeEntry.delete({ where: { id: old.id } });
          continue;
        }
        if (old && old.score === r.score && old.note === r.note) continue;
        const g = old
          ? await tx.gradeEntry.update({ where: { id: old.id }, data: { score: r.score, note: r.note, revision: { increment: 1 } } })
          : await tx.gradeEntry.create({ data: { assessmentId: exam.id, studentId: r.studentId, score: r.score, note: r.note } });
        await audit(tx, u, "GRADE_SAVED", g.id, { before: old ? { score: old.score, revision: old.revision } : null, after: { score: r.score, revision: g.revision }, note: r.note });
        saved++;
      }
      return { assessmentId: exam.id, saved };
    });
  }

  @Post(":id/delete") async remove(@Req() req: Request, @Param("id") id: string) {
    const u = await current(req);
    return db.$transaction(async (tx) => {
      const g = await tx.gradeEntry.findUnique({ where: { id }, include: { assessment: { include: { term: true } } } });
      if (!g) throw new NotFoundException();
      const a = await assignment(tx, g.assessment.assignmentId, u);
      if (!a.active || g.assessment.term.closed) throw new ConflictException("Chorak yopilgan");
      await tx.gradeEntry.delete({ where: { id } });
      await audit(tx, u, "GRADE_DELETED", id, { score: g.score });
      return { ok: true };
    });
  }
}
