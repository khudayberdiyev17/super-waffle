import { Controller, Get, Post, Req, Query, Body, BadRequestException, ForbiddenException, NotFoundException, ConflictException } from "@nestjs/common";
import type { Request } from "express";
import { Prisma } from "@prisma/client";
import { db } from "./database";
import { current } from "./auth";
import { admin, fields, text, date } from "./academics";
import { enrolledOn, today } from "./school-date";
import { audit, assignment, membership } from "./learning";
import { lockSchedule } from "./schedule-lock";
import { rosterWhere } from "./roster";
@Controller("api/academic-operations")
export class AcademicOperationsController {
  @Post("term-state") async termState(@Req() req: Request, @Body() body: unknown) {
    const u = await admin(req), b = fields(body, ["termId", "closed", "revision", "reason"]), id = text(b.termId), reason = text(b.reason, 500);
    if (typeof b.closed !== "boolean" || typeof b.revision !== "number" || !Number.isInteger(b.revision) || reason.length < 5) throw new BadRequestException();
    const closed = b.closed;
    return db.$transaction(async tx => {
      await lockSchedule(tx);
      const term = await tx.term.findUnique({ where: { id } });
      if (!term) throw new NotFoundException();
      if (term.revision !== b.revision || term.closed === closed) throw new ConflictException("Chorak holati yangilangan");
      const result = await tx.term.update({ where: { id }, data: { closed, revision: { increment: 1 } } });
      await audit(tx, u, "TERM_STATE_CHANGED", id, { before: term.closed, after: closed, reason });
      return result;
    });
  }
  @Post("exam-import") async examImport(@Req() req: Request, @Body() body: unknown) {
    const u = await current(req), b = fields(body, ["assessmentId", "rows", "commit"]), id = text(b.assessmentId);
    if (!Array.isArray(b.rows) || !b.rows.length || b.rows.length > 200 || typeof b.commit !== "boolean") throw new BadRequestException("1–200 qator kiriting");
    const rows = b.rows.map((raw, i) => {
      const r = fields(raw, ["code", "score"]);
      if (typeof r.score !== "number" || !Number.isFinite(r.score) || r.score < 0 || r.score > 100) throw new BadRequestException(`${i + 1}-qator: ball 0–100 bo‘lsin`);
      return { code: text(r.code, 30).toUpperCase(), score: r.score };
    });
    if (new Set(rows.map(r => r.code)).size !== rows.length) throw new BadRequestException("O‘quvchi kodi takrorlangan");
    return db.$transaction(async tx => {
      await lockSchedule(tx);
      const exam = await tx.assessment.findUnique({ where: { id }, include: { term: true } });
      if (!exam) throw new NotFoundException();
      const a = await assignment(tx, exam.assignmentId, u);
      if (!a.active || exam.term.closed) throw new ConflictException("Biriktirish faol emas yoki chorak yopilgan");
      if (exam.kind !== "MONTHLY_EXAM") throw new BadRequestException("Oylik imtihonni tanlang");
      const members = await tx.enrollment.findMany({ where: { ...rosterWhere(a), ...membership(exam.heldOn), student: { code: { in: rows.map(r => r.code) } } }, include: { student: true } });
      const existing = await tx.gradeEntry.findMany({ where: { assessmentId: id } });
      const errors: string[] = [];
      const prepared = rows.map((r, i) => {
        const member = members.find(m => m.student.code === r.code);
        if (!member) errors.push(`${i + 1}-qator: ${r.code} imtihon sanasida sinfda emas`);
        const old = existing.find(g => g.studentId === member?.studentId);
        if (old && old.score !== r.score) errors.push(`${i + 1}-qator: mavjud ball boshqa. Jurnalda sabab bilan tahrirlang`);
        return { ...r, studentId: member?.studentId, skip: !!old };
      });
      if (b.commit && errors.length) throw new BadRequestException(errors.join("; "));
      if (b.commit) {
        for (const r of prepared.filter(r => !r.skip)) {
          const grade = await tx.gradeEntry.create({ data: { assessmentId: id, studentId: r.studentId!, score: r.score, note: "Imtihon importi" } });
          await audit(tx, u, "GRADE_SAVED", grade.id, { before: null, after: { score: r.score, revision: 1 }, note: "Imtihon importi" });
        }
      }
      return { errors, added: prepared.filter(r => !r.skip).length, skipped: prepared.filter(r => r.skip).length, committed: b.commit };
    });
  }
  @Get("classes") async classes(@Req() req: Request) {
    const u = await current(req);
    if (!["ADMIN", "TEACHER"].includes(u.role)) throw new ForbiddenException();
    return db.schoolClass.findMany({ where: u.role === "TEACHER" ? { homeroomTeacherId: u.id } : {},
      include: { year: true, homeroomTeacher: { select: { id: true, name: true } } }, orderBy: [{ year: { startsOn: "desc" } }, { name: "asc" }] });
  }
  @Post("homeroom") async homeroom(@Req() req: Request, @Body() body: unknown) {
    const u = await admin(req), b = fields(body, ["classId", "teacherId", "revision", "reason"]);
    const id = text(b.classId), teacherId = b.teacherId === null ? null : text(b.teacherId), reason = text(b.reason, 500);
    if (reason.length < 5 || typeof b.revision !== "number" || !Number.isInteger(b.revision)) throw new BadRequestException();
    return db.$transaction(async tx => {
      await lockSchedule(tx);
      const c = await tx.schoolClass.findUnique({ where: { id } });
      if (!c) throw new NotFoundException();
      if (c.revision !== b.revision) throw new ConflictException("Sinf yangilangan, qayta yuklang");
      if (teacherId && !(await tx.user.findFirst({ where: { id: teacherId, role: "TEACHER", active: true } }))) throw new BadRequestException("Faol o‘qituvchi topilmadi");
      const result = await tx.schoolClass.update({ where: { id }, data: { homeroomTeacherId: teacherId, revision: { increment: 1 } } });
      await audit(tx, u, "HOMEROOM_CHANGED", id, { before: c.homeroomTeacherId, after: teacherId, reason });
      return result;
    });
  }
  @Get("daily") async daily(@Req() req: Request, @Query("on") raw: unknown, @Query("classId") classId?: string) {
    const u = await current(req), on = date(raw ?? today());
    if (!["ADMIN", "TEACHER", "PARENT", "STUDENT"].includes(u.role)) throw new ForbiddenException();
    const family = ["PARENT", "STUDENT"].includes(u.role);
    if (family && u.reviewStatus !== "APPROVED") throw new ForbiddenException();
    const scope: Prisma.TeachingAssignmentWhereInput = u.role === "ADMIN" ? {} : u.role === "TEACHER"
      ? { OR: [{ teacherId: u.id }, { schoolClass: { homeroomTeacherId: u.id } }] }
      : { schoolClass: { enrollments: { some: { ...enrolledOn(on), student: { links: { some: { userId: u.id } } } } } } };
    const slots = await db.timetableSlot.findMany({ where: { active: true, weekday: on.getUTCDay() || 7,
      assignment: { AND: [scope, { active: true, ...(classId ? { classId: text(classId) } : {}), schoolClass: { year: { startsOn: { lte: on }, endsOn: { gte: on } } } }] } },
      include: { assignment: { include: { schoolClass: { select: { id: true, name: true } }, teacher: { select: { name: true } }, subject: { select: { name: true } } } } }, orderBy: [{ startMinute: "asc" }, { id: "asc" }], take: 501 });
    if (slots.length > 500) throw new BadRequestException("Sinf filtrini tanlang");
    const groupIds = [...new Set(slots.map(s => s.assignment.groupId).filter((g): g is string => !!g))];
    const groups = await db.studyGroup.findMany({ where: { id: { in: groupIds } }, select: { id: true, members: { select: { studentId: true } }, classes: { select: { classId: true } } } });
    const classIds = [...new Set([...slots.map(s => s.assignment.classId), ...groups.flatMap(g => g.classes.map(c => c.classId))])];
    const roster = await db.enrollment.findMany({ where: { classId: { in: classIds }, ...enrolledOn(on), ...(family ? { student: { links: { some: { userId: u.id } } } } : {}) }, select: { id: true, classId: true, student: { select: { id: true, fullName: true } } } });
    const inSlot = (s: (typeof slots)[number], r: (typeof roster)[number]) => {
      if (!s.assignment.groupId) return r.classId === s.assignment.classId;
      const g = groups.find(x => x.id === s.assignment.groupId);
      return !!g && g.classes.some(c => c.classId === r.classId) && g.members.some(m => m.studentId === r.student.id);
    };
    const marks = await db.attendance.findMany({ where: { slotId: { in: slots.map(s => s.id) }, lessonDate: on, enrollmentId: { in: roster.map(r => r.id) } }, select: { slotId: true, enrollmentId: true, status: true } });
    return slots.map(s => {
      const members = roster.filter(r => inSlot(s, r)), entries = marks.filter(m => m.slotId === s.id);
      const present = entries.filter(m => m.status === "PRESENT" || m.status === "LATE").length;
      return { id: s.id, startMinute: s.startMinute, endMinute: s.endMinute, schoolClass: s.assignment.schoolClass, subject: s.assignment.subject.name, teacher: s.assignment.teacher.name,
        total: members.length, marked: entries.length, unmarked: members.length - entries.length, present,
        attendancePercent: members.length && entries.length === members.length ? Math.round(present / members.length * 10000) / 100 : null,
        canEdit: !family && (u.role === "ADMIN" || s.assignment.teacherId === u.id),
        ...(family ? { children: members.map(m => ({ name: m.student.fullName, status: entries.find(e => e.enrollmentId === m.id)?.status || "UNMARKED" })) } : {}) };
    });
  }
}
