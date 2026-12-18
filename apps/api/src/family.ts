import {
  Controller,
  Get,
  Post,
  Req,
  Query,
  Body,
  ForbiddenException,
  BadRequestException,
  ConflictException,
  NotFoundException,
} from "@nestjs/common";
import type { Request } from "express";
import { current } from "./auth";
import { admin, fields, text } from "./academics";
import { db } from "./database";
import { rosterWhere } from "./roster";
import { audit, averages, membership } from "./learning";
import { lockSchedule } from "./schedule-lock";
@Controller("api/family")
export class FamilyController {
  @Get("links") async links(
    @Req() req: Request,
    @Query("studentId") value: unknown,
  ) {
    await admin(req);
    return db.studentLink.findMany({
      where: { studentId: text(value) },
      select: {
        id: true,
        kind: true,
        user: {
          select: { id: true, name: true, phone: true, reviewStatus: true },
        },
      },
    });
  }
  @Post("link") async link(@Req() req: Request, @Body() body: unknown) {
    const u = await admin(req),
      b = fields(body, ["studentId", "phone", "reason"]),
      studentId = text(b.studentId),
      phone = text(b.phone),
      reason = text(b.reason, 500);
    if (!/^\+998\d{9}$/.test(phone) || reason.length < 5)
      throw new BadRequestException("Telefon va tekshirish asosini kiriting");
    return db.$transaction(async (tx) => {
      await lockSchedule(tx);
      const account = await tx.user.findUnique({ where: { phone } });
      if (
        !account ||
        !account.active ||
        account.reviewStatus !== "APPROVED" ||
        !["PARENT", "STUDENT"].includes(account.role)
      )
        throw new BadRequestException(
          "Tasdiqlangan ota-ona/o‘quvchi akkaunti topilmadi",
        );
      if (!(await tx.student.findUnique({ where: { id: studentId } })))
        throw new NotFoundException();
      const existing = await tx.studentLink.findFirst({
        where: { userId: account.id, studentId },
      });
      if (existing) throw new ConflictException("Bog‘lanish mavjud");
      if (
        account.role === "STUDENT" &&
        (await tx.studentLink.findFirst({
          where: {
            kind: "STUDENT",
            OR: [{ userId: account.id }, { studentId }],
          },
        }))
      )
        throw new ConflictException("O‘quvchi akkaunti allaqachon bog‘langan");
      const record = await tx.studentLink.create({
        data: { userId: account.id, studentId, kind: account.role },
      });
      await audit(tx, u, "STUDENT_ACCOUNT_LINKED", record.id, {
        userId: account.id,
        studentId,
        kind: account.role,
        reason,
      });
      return record;
    });
  }
  @Post("unlink") async unlink(@Req() req: Request, @Body() body: unknown) {
    const u = await admin(req),
      b = fields(body, ["id", "reason"]),
      id = text(b.id),
      reason = text(b.reason, 500);
    if (reason.length < 5) throw new BadRequestException();
    return db.$transaction(async (tx) => {
      await lockSchedule(tx);
      const old = await tx.studentLink.findUnique({ where: { id } });
      if (!old) throw new NotFoundException();
      await tx.studentLink.delete({ where: { id } });
      await audit(tx, u, "STUDENT_ACCOUNT_UNLINKED", id, {
        studentId: old.studentId,
        userId: old.userId,
        reason,
      });
      return { ok: true };
    });
  }
  @Get() async portal(@Req() req: Request) {
    const u = await current(req);
    if (
      !["PARENT", "STUDENT"].includes(u.role) ||
      u.reviewStatus !== "APPROVED"
    )
      throw new ForbiddenException("Maktab tasdig‘i kerak");
    return db.$transaction(async (tx) => {
      const links = await tx.studentLink.findMany({
        where: { userId: u.id, kind: u.role },
        include: {
          student: { select: { id: true, code: true, fullName: true } },
        },
      });
      const children = [];
      for (const l of links) {
        const studentId = l.studentId;
        const enrollments = await tx.enrollment.findMany({
          where: { studentId },
          include: {
            schoolClass: { select: { name: true } },
            year: { select: { name: true } },
          },
        });
        const grades = await tx.gradeEntry.findMany({
          where: { studentId },
          include: {
            assessment: {
              include: {
                term: true,
                assignment: { include: { subject: true } },
              },
            },
          },
          orderBy: { assessment: { heldOn: "desc" } },
        });
        const attendance = await tx.attendance.findMany({
          where: { enrollment: { studentId } },
          select: {
            lessonDate: true,
            status: true,
            slot: {
              select: {
                assignment: { select: { subject: { select: { name: true } } } },
              },
            },
          },
          orderBy: { lessonDate: "desc" },
          take: 100,
        });
        const homework = await tx.homework.findMany({
          where: {
            active: true,
            OR: enrollments.map((e) => ({
              assignment: { classId: e.classId },
              assignedOn: {
                gte: e.startsOn ?? undefined,
                lte: e.endsOn ?? undefined,
              },
            })),
          },
          include: {
            assignment: { select: { subject: { select: { name: true } } } },
            submissions: { where: { studentId } },
          },
          orderBy: { dueOn: "desc" },
          take: 100,
        });
        children.push({
          student: l.student,
          enrollments: enrollments.map((e) => ({
            className: e.schoolClass.name,
            year: e.year.name,
            startsOn: e.startsOn,
            endsOn: e.endsOn,
          })),
          grades: grades.map((g) => ({
            id: g.id,
            title: g.assessment.title,
            subject: g.assessment.assignment.subject.name,
            heldOn: g.assessment.heldOn,
            kind: g.assessment.kind,
            score: g.score,
            quarter: g.assessment.term.number,
          })),
          summary: averages(grades),
          attendance,
          homework,
        });
      }
      return children;
    });
  }
  @Post("submit") async submit(@Req() req: Request, @Body() body: unknown) {
    const u = await current(req);
    if (u.role !== "STUDENT" || u.reviewStatus !== "APPROVED")
      throw new ForbiddenException();
    const b = fields(body, ["homeworkId", "answer", "revision"]),
      homeworkId = text(b.homeworkId),
      answer = text(b.answer, 5000);
    if (
      typeof b.revision !== "number" ||
      !Number.isInteger(b.revision) ||
      b.revision < 0
    )
      throw new BadRequestException();
    const rev = b.revision;
    return db.$transaction(async (tx) => {
      await lockSchedule(tx);
      const link = await tx.studentLink.findFirst({
        where: { userId: u.id, kind: "STUDENT" },
      });
      const h = await tx.homework.findUnique({
        where: { id: homeworkId },
        include: { assignment: true },
      });
      if (!link || !h || !h.active || !h.assignment.active)
        throw new ForbiddenException();
      if (
        !(await tx.enrollment.findFirst({
          where: {
            studentId: link.studentId,
            ...rosterWhere(h.assignment),
            ...membership(h.assignedOn),
          },
        }))
      )
        throw new ForbiddenException();
      const key = { homeworkId, studentId: link.studentId };
      const old = await tx.homeworkSubmission.findUnique({
        where: { homeworkId_studentId: key },
      });
      if ((old?.revision ?? 0) !== rev || old?.reviewed)
        throw new ConflictException("Topshiriq yangilangan yoki tekshirilgan");
      const result = old
        ? await tx.homeworkSubmission.update({
            where: { id: old.id },
            data: {
              answer,
              revision: { increment: 1 },
              submittedAt: new Date(),
            },
          })
        : await tx.homeworkSubmission.create({ data: { ...key, answer } });
      await audit(tx, u, "HOMEWORK_SUBMITTED", result.id, {
        homeworkId,
        studentId: link.studentId,
        revision: result.revision,
      });
      return result;
    });
  }
}
