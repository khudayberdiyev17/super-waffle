/**
 * Chorak va yillik baholar, xulq va tabel.
 *
 * The school rule (Setting "gradeRule") weighs three parts of a term: the average daily mark
 * (lesson marks, plus checked task marks when the rule says so), formative and summative scores
 * (0–100, converted to the mark scale). Parts with no data drop out and the rest are re-weighted.
 * The teacher sees the computed value, may change the mark (with a reason) and approves it.
 * The year mark is the average of the approved term marks. Behaviour works the same way per lesson
 * (optional ConductMark) and per term (ConductGrade, set by the homeroom teacher).
 */
import { BadRequestException, Body, ConflictException, Controller, ForbiddenException, Get, NotFoundException, Param, Post, Query, Req } from "@nestjs/common";
import type { Request } from "express";
import type { Prisma } from "@prisma/client";
import { current } from "./auth";
import { db } from "./database";
import { admin, fields, text } from "./academics";
import { assignment, audit, membership } from "./learning";
import { lessonContext } from "./journal";
import { rosterWhere } from "./roster";
import { maxMark, optText } from "./school";
import { child, context } from "./cabinet";
import { lockSchedule } from "./schedule-lock";

type Tx = Prisma.TransactionClient;
type Db = Tx | typeof db;
export type GradeRule = { daily: number; formative: number; summative: number; tasks: boolean; schoolName: string };
const DEFAULT_RULE: GradeRule = { daily: 50, formative: 20, summative: 30, tasks: true, schoolName: "" };
const CONDUCT = [5, 4, 3, 2];
const round2 = (n: number) => Math.round(n * 100) / 100;
const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

export async function gradeRule(tx: Db = db): Promise<GradeRule> {
  const s = await tx.setting.findUnique({ where: { key: "gradeRule" } });
  const v = (s?.value ?? {}) as Partial<GradeRule>;
  return { ...DEFAULT_RULE, ...v };
}
/** Weighted mark from the parts that have data; null when nothing was marked. */
function weigh(rule: GradeRule, parts: { daily: number | null; formative: number | null; summative: number | null }) {
  let sum = 0,
    w = 0;
  for (const k of ["daily", "formative", "summative"] as const) {
    const v = parts[k];
    if (v === null || !rule[k]) continue;
    sum += v * rule[k];
    w += rule[k];
  }
  return w ? round2(sum / w) : null;
}
const suggest = (v: number | null, max: number) => (v === null ? null : Math.min(max, Math.max(1, Math.round(v))));

function period(v: unknown) {
  const n = Number(v);
  if (!Number.isInteger(n) || n < 1 || n > 5) throw new BadRequestException("Chorakni tanlang");
  return n;
}
function revisionOf(v: unknown) {
  if (typeof v !== "number" || !Number.isInteger(v) || v < 0) throw new BadRequestException("Versiya noto‘g‘ri");
  return v;
}

/** Parts of the term mark for each pupil of one subject. */
async function termParts(tx: Db, subjectId: string, studentIds: string[], term: { id: string; startsOn: Date; endsOn: Date }, rule: GradeRule, max: number) {
  const range = { gte: term.startsOn, lte: term.endsOn };
  const [marks, tasks, exams] = await Promise.all([
    tx.lessonMark.findMany({ where: { studentId: { in: studentIds }, lesson: { lessonDate: range, slot: { assignment: { subjectId } } } }, select: { studentId: true, mark: true } }),
    rule.tasks
      ? tx.homeworkSubmission.findMany({ where: { studentId: { in: studentIds }, status: "REVIEWED", mark: { not: null }, homework: { dueOn: range, assignment: { subjectId } } }, select: { studentId: true, mark: true } })
      : Promise.resolve([] as { studentId: string; mark: number | null }[]),
    tx.gradeEntry.findMany({ where: { studentId: { in: studentIds }, assessment: { termId: term.id, kind: { in: ["FORMATIVE", "SUMMATIVE"] }, assignment: { subjectId } } }, select: { studentId: true, score: true, assessment: { select: { kind: true } } } }),
  ]);
  const out = new Map<string, { daily: number | null; dailyCount: number; tasks: number; formative: number | null; summative: number | null; computed: number | null }>();
  for (const id of studentIds) {
    const d = [...marks.filter((m) => m.studentId === id).map((m) => m.mark)];
    const t = tasks.filter((m) => m.studentId === id && m.mark !== null).map((m) => m.mark as number);
    const f = exams.filter((e) => e.studentId === id && e.assessment.kind === "FORMATIVE").map((e) => (e.score / 100) * max);
    const s = exams.filter((e) => e.studentId === id && e.assessment.kind === "SUMMATIVE").map((e) => (e.score / 100) * max);
    const daily = avg([...d, ...t]);
    const parts = { daily: daily === null ? null : round2(daily), formative: avg(f) === null ? null : round2(avg(f)!), summative: avg(s) === null ? null : round2(avg(s)!) };
    out.set(id, { ...parts, dailyCount: d.length, tasks: t.length, computed: weigh(rule, parts) });
  }
  return out;
}

/** Homeroom teacher of the class, or school staff. */
async function homeroomOrAdmin(req: Request, classId: string) {
  const u = await current(req);
  const c = await db.schoolClass.findUnique({ where: { id: classId }, include: { year: true, homeroomTeacher: { select: { id: true, name: true } } } });
  if (!c) throw new NotFoundException("Sinf topilmadi");
  if (u.role === "ADMIN" || (u.role === "TEACHER" && c.homeroomTeacherId === u.id)) return { u, c };
  throw new ForbiddenException("Faqat sinf rahbari");
}
async function classRoster(tx: Db, classId: string, from: Date, to: Date) {
  const rows = await tx.enrollment.findMany({
    where: { classId, AND: [{ OR: [{ startsOn: null }, { startsOn: { lte: to } }] }, { OR: [{ endsOn: null }, { endsOn: { gte: from } }] }] },
    select: { student: { select: { id: true, code: true, fullName: true } } },
    orderBy: { student: { fullName: "asc" } },
  });
  return [...new Map(rows.map((r) => [r.student.id, r.student])).values()];
}

/** Whole tabel for a set of pupils of one class and year: approved marks, behaviour, attendance. */
async function reportCards(yearId: string, classId: string, students: { id: string; code: string; fullName: string }[]) {
  const ids = students.map((s) => s.id);
  const [year, cls, terms, finals, conduct, attendance, rule, subjects] = await Promise.all([
    db.academicYear.findUnique({ where: { id: yearId } }),
    db.schoolClass.findUnique({ where: { id: classId }, select: { name: true, grade: true, homeroomTeacher: { select: { name: true } } } }),
    db.term.findMany({ where: { yearId }, orderBy: { number: "asc" } }),
    db.finalGrade.findMany({ where: { yearId, studentId: { in: ids } } }),
    db.conductGrade.findMany({ where: { yearId, studentId: { in: ids } } }),
    db.attendance.findMany({ where: { enrollment: { studentId: { in: ids }, yearId } }, select: { status: true, lessonDate: true, enrollment: { select: { studentId: true } } } }),
    gradeRule(),
    db.teachingAssignment.findMany({ where: { OR: [{ classId }, { group: { classes: { some: { classId } } } }] }, select: { subject: { select: { id: true, name: true } } } }),
  ]);
  const subjectList = [...new Map(subjects.map((s) => [s.subject.id, s.subject])).values()].sort((a, b) => a.name.localeCompare(b.name));
  const termOf = (d: Date) => terms.find((t) => t.startsOn <= d && t.endsOn >= d)?.number ?? null;
  return {
    schoolName: rule.schoolName,
    year: year?.name ?? "",
    className: cls?.name ?? "",
    homeroomTeacher: cls?.homeroomTeacher?.name ?? null,
    terms: terms.map((t) => ({ number: t.number, closed: t.closed })),
    cards: students.map((st) => {
      const mine = finals.filter((f) => f.studentId === st.id);
      const att = attendance.filter((a) => a.enrollment.studentId === st.id);
      const attBy = [1, 2, 3, 4, 5].map((p) => {
        const rows = p === 5 ? att : att.filter((a) => termOf(a.lessonDate) === p);
        return { absent: rows.filter((r) => r.status === "ABSENT").length, excused: rows.filter((r) => r.status === "EXCUSED").length, late: rows.filter((r) => r.status === "LATE").length };
      });
      return {
        student: st,
        subjects: subjectList
          .map((s) => ({ name: s.name, marks: [1, 2, 3, 4, 5].map((p) => mine.find((f) => f.subjectId === s.id && f.period === p)?.mark ?? null) }))
          .filter((s) => s.marks.some((m) => m !== null) || subjectList.length <= 25),
        conduct: [1, 2, 3, 4, 5].map((p) => conduct.find((c) => c.studentId === st.id && c.period === p)?.mark ?? null),
        attendance: attBy,
      };
    }),
  };
}

@Controller("api/grades")
export class GradesController {
  /* ───── School rule ───── */
  @Get("rule") async rule(@Req() req: Request) {
    await current(req);
    return { ...(await gradeRule()), maxMark: await maxMark() };
  }
  @Post("rule") async saveRule(@Req() req: Request, @Body() raw: unknown) {
    const u = await admin(req),
      b = fields(raw, ["daily", "formative", "summative", "tasks", "schoolName"]);
    const pct = (v: unknown, label: string) => {
      if (typeof v !== "number" || !Number.isInteger(v) || v < 0 || v > 100) throw new BadRequestException(`${label}: 0–100%`);
      return v;
    };
    const rule: GradeRule = { daily: pct(b.daily, "Kunlik"), formative: pct(b.formative, "Formativ"), summative: pct(b.summative, "Summativ"), tasks: b.tasks !== false, schoolName: optText(b.schoolName, 150) ?? "" };
    if (rule.daily + rule.formative + rule.summative !== 100) throw new BadRequestException("Ulushlar yig‘indisi 100% bo‘lsin");
    await db.$transaction(async (tx) => {
      await tx.setting.upsert({ where: { key: "gradeRule" }, create: { key: "gradeRule", value: rule }, update: { value: rule } });
      await audit(tx, u, "GRADE_RULE_SAVED", "gradeRule", rule);
    });
    return rule;
  }

  /* ───── Term and year marks for one class-subject ───── */
  @Get("sheet") async sheet(@Req() req: Request, @Query("assignmentId") assignmentId: unknown, @Query("period") p: unknown) {
    const u = await current(req),
      per = period(p);
    return db.$transaction(async (tx) => {
      const a = await assignment(tx, text(assignmentId, 60), u);
      const terms = await tx.term.findMany({ where: { yearId: a.schoolClass.yearId }, orderBy: { number: "asc" } });
      if (terms.length !== 4) throw new ConflictException("Avval choraklarni sozlang");
      const [rule, max] = [await gradeRule(tx), await maxMark(tx)];
      const from = per === 5 ? terms[0].startsOn : terms[per - 1].startsOn,
        to = per === 5 ? terms[3].endsOn : terms[per - 1].endsOn;
      const roster = await tx.enrollment.findMany({
        where: { ...rosterWhere(a), AND: [{ OR: [{ startsOn: null }, { startsOn: { lte: to } }] }, { OR: [{ endsOn: null }, { endsOn: { gte: from } }] }] },
        select: { student: { select: { id: true, code: true, fullName: true } } },
        orderBy: { student: { fullName: "asc" } },
      });
      const students = [...new Map(roster.map((r) => [r.student.id, r.student])).values()];
      const ids = students.map((s) => s.id);
      const finals = await tx.finalGrade.findMany({ where: { yearId: a.schoolClass.yearId, subjectId: a.subjectId, studentId: { in: ids } } });
      const approvers = await tx.user.findMany({ where: { id: { in: [...new Set(finals.map((f) => f.approvedById))] } }, select: { id: true, name: true } });
      const nameOf = new Map(approvers.map((x) => [x.id, x.name]));
      const parts = per === 5 ? null : await termParts(tx, a.subjectId, ids, terms[per - 1], rule, max);
      // Year mark: average of the approved term marks.
      const locked = per === 5 ? terms[3].closed : terms[per - 1].closed;
      return {
        assignment: { id: a.id, active: a.active, schoolClass: { name: a.schoolClass.name }, subject: { name: a.subject.name, color: a.subject.color } },
        period: per,
        terms: terms.map((t) => ({ number: t.number, closed: t.closed, startsOn: t.startsOn, endsOn: t.endsOn })),
        rule,
        maxMark: max,
        canEdit: a.active && !locked,
        rows: students.map((st) => {
          const termMarks = [1, 2, 3, 4].map((n) => finals.find((f) => f.studentId === st.id && f.period === n)?.mark ?? null);
          const pt = parts?.get(st.id) ?? null;
          const known = termMarks.filter((m): m is number => m !== null);
          const computed = per === 5 ? (known.length ? round2(avg(known)!) : null) : pt!.computed;
          const f = finals.find((x) => x.studentId === st.id && x.period === per);
          return {
            student: st,
            parts: pt,
            termMarks,
            computed,
            suggested: suggest(computed, max),
            final: f ? { mark: f.mark, note: f.note, revision: f.revision, approvedBy: nameOf.get(f.approvedById) ?? "", approvedAt: f.approvedAt } : null,
          };
        }),
      };
    });
  }

  /** Teacher approves term (1–4) or year (5) marks. A mark that differs from the rule needs a reason. */
  @Post("approve") async approve(@Req() req: Request, @Body() raw: unknown) {
    const u = await current(req),
      b = fields(raw, ["assignmentId", "period", "rows"]),
      per = period(b.period);
    if (!Array.isArray(b.rows) || !b.rows.length || b.rows.length > 300) throw new BadRequestException("Ro‘yxat bo‘sh");
    const rows = b.rows.map((r) => {
      const x = fields(r, ["studentId", "mark", "note", "revision"]);
      return { studentId: text(x.studentId, 60), mark: x.mark, note: optText(x.note, 300) ?? "", revision: revisionOf(x.revision) };
    });
    return db.$transaction(async (tx) => {
      await lockSchedule(tx);
      const a = await assignment(tx, text(b.assignmentId, 60), u);
      if (!a.active) throw new ConflictException("Biriktirish faol emas");
      const terms = await tx.term.findMany({ where: { yearId: a.schoolClass.yearId }, orderBy: { number: "asc" } });
      if (terms.length !== 4) throw new ConflictException("Avval choraklarni sozlang");
      const term = terms[(per === 5 ? 4 : per) - 1];
      if (term.closed) throw new ConflictException("Chorak yopilgan. Baholarni o‘zgartirish uchun ma’muriyat chorakni ochishi kerak.");
      const [rule, max] = [await gradeRule(tx), await maxMark(tx)];
      const from = per === 5 ? terms[0].startsOn : term.startsOn,
        to = term.endsOn;
      const members = await tx.enrollment.findMany({
        where: { ...rosterWhere(a), studentId: { in: rows.map((r) => r.studentId) }, AND: [{ OR: [{ startsOn: null }, { startsOn: { lte: to } }] }, { OR: [{ endsOn: null }, { endsOn: { gte: from } }] }] },
        select: { studentId: true },
      });
      const allowed = new Set(members.map((m) => m.studentId));
      const parts = per === 5 ? null : await termParts(tx, a.subjectId, [...allowed], term, rule, max);
      let saved = 0;
      for (const r of rows) {
        if (!allowed.has(r.studentId)) throw new ForbiddenException("Ro‘yxatda boshqa sinf o‘quvchisi bor");
        if (typeof r.mark !== "number" || !Number.isInteger(r.mark) || r.mark < 1 || r.mark > max) throw new BadRequestException(`Baho 1–${max}`);
        let computed: number | null;
        if (per === 5) {
          const known = (await tx.finalGrade.findMany({ where: { yearId: a.schoolClass.yearId, subjectId: a.subjectId, studentId: r.studentId, period: { lte: 4 } } })).map((f) => f.mark);
          computed = known.length ? round2(avg(known)!) : null;
        } else computed = parts!.get(r.studentId)!.computed;
        if (computed !== null && suggest(computed, max) !== r.mark && r.note.length < 5) throw new BadRequestException("Qoidadan farqli bahoga sabab yozing (kamida 5 belgi)");
        const key = { yearId_studentId_subjectId_period: { yearId: a.schoolClass.yearId, studentId: r.studentId, subjectId: a.subjectId, period: per } };
        const old = await tx.finalGrade.findUnique({ where: key });
        if ((old?.revision ?? 0) !== r.revision) throw new ConflictException("Baholar yangilangan. Qayta yuklang.");
        if (old && old.mark === r.mark && old.note === r.note && old.computed === computed) continue;
        const g = old
          ? await tx.finalGrade.update({ where: { id: old.id }, data: { mark: r.mark, note: r.note, computed, approvedById: u.id, approvedAt: new Date(), revision: { increment: 1 } } })
          : await tx.finalGrade.create({ data: { yearId: a.schoolClass.yearId, studentId: r.studentId, subjectId: a.subjectId, period: per, mark: r.mark, note: r.note, computed, approvedById: u.id } });
        await audit(tx, u, "FINAL_GRADE_APPROVED", g.id, { period: per, subjectId: a.subjectId, studentId: r.studentId, before: old ? old.mark : null, after: r.mark, computed, note: r.note });
        saved++;
      }
      return { saved };
    });
  }

  /* ───── Behaviour in one lesson (optional) ───── */
  @Get("conduct") async lessonConduct(@Req() req: Request, @Query("slotId") slotId: unknown, @Query("date") on: unknown) {
    const u = await current(req);
    return db.$transaction(async (tx) => {
      const slot = await tx.timetableSlot.findUnique({ where: { id: text(slotId, 60) } });
      if (!slot) throw new NotFoundException();
      await assignment(tx, slot.assignmentId, u);
      const lesson = await tx.lesson.findUnique({ where: { slotId_lessonDate: { slotId: slot.id, lessonDate: new Date(String(on) + "T00:00:00Z") } } });
      if (!lesson) return { items: [] };
      return { items: await tx.conductMark.findMany({ where: { lessonId: lesson.id }, select: { studentId: true, mark: true, comment: true, revision: true } }) };
    });
  }
  @Post("conduct") async saveConduct(@Req() req: Request, @Body() raw: unknown) {
    const u = await current(req),
      b = fields(raw, ["slotId", "date", "items"]);
    if (!Array.isArray(b.items) || b.items.length > 200) throw new BadRequestException();
    const items = b.items.map((r) => {
      const x = fields(r, ["studentId", "mark", "comment"]);
      if (x.mark !== null && !CONDUCT.includes(x.mark as number)) throw new BadRequestException("Xulq bahosi 2–5");
      return { studentId: text(x.studentId, 60), mark: x.mark as number | null, comment: optText(x.comment, 300) ?? "" };
    });
    return db.$transaction(async (tx) => {
      await lockSchedule(tx);
      const { slot, a, lessonDate } = await lessonContext(tx, b.slotId, b.date, u);
      if (!a.active || !slot.active) throw new ConflictException("Dars bekor qilingan");
      const members = await tx.enrollment.findMany({ where: { ...rosterWhere(a), ...membership(lessonDate), studentId: { in: items.map((i) => i.studentId) } }, select: { studentId: true } });
      const allowed = new Set(members.map((m) => m.studentId));
      const lesson = (await tx.lesson.findUnique({ where: { slotId_lessonDate: { slotId: slot.id, lessonDate } } })) ?? (await tx.lesson.create({ data: { slotId: slot.id, lessonDate } }));
      let saved = 0;
      for (const i of items) {
        if (!allowed.has(i.studentId)) throw new ForbiddenException("O‘quvchi bu sinfda emas");
        const old = await tx.conductMark.findUnique({ where: { lessonId_studentId: { lessonId: lesson.id, studentId: i.studentId } } });
        if (i.mark === null) {
          if (old) await tx.conductMark.delete({ where: { id: old.id } });
          continue;
        }
        if (old && old.mark === i.mark && old.comment === i.comment) continue;
        if (old) await tx.conductMark.update({ where: { id: old.id }, data: { mark: i.mark, comment: i.comment, revision: { increment: 1 } } });
        else await tx.conductMark.create({ data: { lessonId: lesson.id, studentId: i.studentId, mark: i.mark, comment: i.comment, createdById: u.id } });
        saved++;
      }
      if (saved) await audit(tx, u, "CONDUCT_SAVED", lesson.id, { saved });
      return { saved };
    });
  }

  /* ───── Term behaviour grade (homeroom teacher) ───── */
  @Get("conduct-sheet") async conductSheet(@Req() req: Request, @Query("classId") classId: unknown, @Query("period") p: unknown) {
    const per = period(p);
    const { c } = await homeroomOrAdmin(req, text(classId, 60));
    const terms = await db.term.findMany({ where: { yearId: c.yearId }, orderBy: { number: "asc" } });
    if (terms.length !== 4) throw new ConflictException("Avval choraklarni sozlang");
    const from = per === 5 ? terms[0].startsOn : terms[per - 1].startsOn,
      to = per === 5 ? terms[3].endsOn : terms[per - 1].endsOn;
    const students = await classRoster(db, c.id, from, to);
    const ids = students.map((s) => s.id);
    const [marks, grades] = await Promise.all([
      db.conductMark.findMany({ where: { studentId: { in: ids }, lesson: { lessonDate: { gte: from, lte: to } } }, select: { studentId: true, mark: true } }),
      db.conductGrade.findMany({ where: { yearId: c.yearId, studentId: { in: ids } } }),
    ]);
    return {
      schoolClass: { id: c.id, name: c.name },
      period: per,
      canEdit: !(per === 5 ? terms[3].closed : terms[per - 1].closed),
      terms: terms.map((t) => ({ number: t.number, closed: t.closed })),
      rows: students.map((st) => {
        const termGrades = [1, 2, 3, 4].map((n) => grades.find((g) => g.studentId === st.id && g.period === n)?.mark ?? null);
        const lessonMarks = marks.filter((m) => m.studentId === st.id).map((m) => m.mark);
        const known = termGrades.filter((m): m is number => m !== null);
        const computed = per === 5 ? (known.length ? round2(avg(known)!) : null) : lessonMarks.length ? round2(avg(lessonMarks)!) : null;
        const g = grades.find((x) => x.studentId === st.id && x.period === per);
        return {
          student: st,
          lessonMarks: lessonMarks.length,
          low: lessonMarks.filter((m) => m <= 3).length,
          termGrades,
          computed,
          suggested: computed === null ? 5 : Math.min(5, Math.max(2, Math.round(computed))),
          final: g ? { mark: g.mark, note: g.note, revision: g.revision } : null,
        };
      }),
    };
  }
  @Post("conduct-approve") async conductApprove(@Req() req: Request, @Body() raw: unknown) {
    const b = fields(raw, ["classId", "period", "rows"]),
      per = period(b.period);
    const { u, c } = await homeroomOrAdmin(req, text(b.classId, 60));
    if (!Array.isArray(b.rows) || !b.rows.length || b.rows.length > 300) throw new BadRequestException("Ro‘yxat bo‘sh");
    return db.$transaction(async (tx) => {
      await lockSchedule(tx);
      const terms = await tx.term.findMany({ where: { yearId: c.yearId }, orderBy: { number: "asc" } });
      if (terms.length !== 4) throw new ConflictException("Avval choraklarni sozlang");
      const term = terms[(per === 5 ? 4 : per) - 1];
      if (term.closed) throw new ConflictException("Chorak yopilgan");
      const roster = new Set((await classRoster(tx, c.id, per === 5 ? terms[0].startsOn : term.startsOn, term.endsOn)).map((s) => s.id));
      let saved = 0;
      for (const raw of b.rows as unknown[]) {
        const x = fields(raw, ["studentId", "mark", "note", "revision"]);
        const studentId = text(x.studentId, 60),
          note = optText(x.note, 300) ?? "",
          rev = revisionOf(x.revision);
        if (!roster.has(studentId)) throw new ForbiddenException("Ro‘yxatda boshqa sinf o‘quvchisi bor");
        if (!CONDUCT.includes(x.mark as number)) throw new BadRequestException("Xulq bahosi 2–5");
        const mark = x.mark as number;
        if (mark <= 3 && note.length < 5) throw new BadRequestException("Past xulq bahosiga sabab yozing");
        const key = { yearId_studentId_period: { yearId: c.yearId, studentId, period: per } };
        const old = await tx.conductGrade.findUnique({ where: key });
        if ((old?.revision ?? 0) !== rev) throw new ConflictException("Baholar yangilangan. Qayta yuklang.");
        if (old && old.mark === mark && old.note === note) continue;
        const g = old
          ? await tx.conductGrade.update({ where: { id: old.id }, data: { mark, note, approvedById: u.id, approvedAt: new Date(), revision: { increment: 1 } } })
          : await tx.conductGrade.create({ data: { yearId: c.yearId, studentId, period: per, mark, note, approvedById: u.id } });
        await audit(tx, u, "CONDUCT_GRADE_APPROVED", g.id, { period: per, studentId, before: old?.mark ?? null, after: mark });
        saved++;
      }
      return { saved };
    });
  }

  /* ───── Tabel (report card) ───── */
  @Get("report-card") async classCards(@Req() req: Request, @Query("classId") classId: unknown, @Query("studentId") studentId: unknown) {
    const { c } = await homeroomOrAdmin(req, text(classId, 60));
    const students = await classRoster(db, c.id, c.year.startsOn, c.year.endsOn);
    const pick = studentId ? students.filter((s) => s.id === studentId) : students;
    if (studentId && !pick.length) throw new NotFoundException("O‘quvchi topilmadi");
    return reportCards(c.yearId, c.id, pick);
  }
  @Get("report-card/student/:id") async myCard(@Req() req: Request, @Param("id") id: string) {
    const { studentId } = await child(req, id);
    const ctx = await context(studentId);
    if (!ctx) throw new NotFoundException("Sinf topilmadi");
    const st = await db.student.findUnique({ where: { id: studentId }, select: { id: true, code: true, fullName: true } });
    return reportCards(ctx.enrollment.yearId, ctx.enrollment.classId, [st!]);
  }
}
