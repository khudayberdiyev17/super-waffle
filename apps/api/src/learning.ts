import {
  Controller,
  Get,
  Post,
  Req,
  Body,
  Query,
  BadRequestException,
  ForbiddenException,
  ConflictException,
  NotFoundException,
} from "@nestjs/common";
import type { Request } from "express";
import { Prisma } from "@prisma/client";
import { current } from "./auth";
import { admin, fields, text, date } from "./academics";
import { db } from "./database";
import { lockSchedule } from "./schedule-lock";
import { rosterWhere } from "./roster";
type Tx = Prisma.TransactionClient;
type Actor = { id: string; role: string };
export function membership(on: Date) {
  return {
    AND: [
      { OR: [{ startsOn: null }, { startsOn: { lte: on } }] },
      { OR: [{ endsOn: null }, { endsOn: { gte: on } }] },
    ],
  };
}
export async function assignment(tx: Tx, id: string, u: Actor) {
  if (!["ADMIN", "TEACHER"].includes(u.role)) throw new ForbiddenException();
  const a = await tx.teachingAssignment.findFirst({
    where: {
      id,
      ...(u.role === "TEACHER" ? { teacherId: u.id, active: true } : {}),
    },
    include: { schoolClass: { include: { year: true } }, subject: true },
  });
  if (!a) throw new ForbiddenException("Darsga ruxsat yo‘q");
  return a;
}
export async function audit(
  tx: Tx,
  u: Actor,
  action: string,
  entityId: string,
  details: Prisma.InputJsonObject,
) {
  await tx.academicAudit.create({
    data: { actorId: u.id, action, entityId, details },
  });
}
function revision(v: unknown) {
  if (typeof v !== "number" || !Number.isInteger(v) || v < 0)
    throw new BadRequestException("Versiya noto‘g‘ri");
  return v;
}
function inYear(d: Date, y: { startsOn: Date; endsOn: Date }) {
  if (d < y.startsOn || d > y.endsOn)
    throw new BadRequestException("Sana o‘quv yiliga mos emas");
}
export function averages(
  grades: {
    score: number;
    assessment: {
      term: { number: number; yearId: string };
      assignment: { subject: { id: string; name: string } };
    };
  }[],
) {
  const map = new Map<
    string,
    { subject: string; yearId: string; values: number[][] }
  >();
  for (const g of grades) {
    const a = g.assessment,
      k = a.term.yearId + ":" + a.assignment.subject.id;
    const r = map.get(k) ?? {
      subject: a.assignment.subject.name,
      yearId: a.term.yearId,
      values: [[], [], [], []],
    };
    r.values[a.term.number - 1].push(g.score);
    map.set(k, r);
  }
  return [...map.values()].map((r) => {
    const raw = r.values.map((v) =>
      v.length ? v.reduce((a, b) => a + b, 0) / v.length : null,
    );
    return {
      subject: r.subject,
      yearId: r.yearId,
      quarters: raw.map((v) => (v === null ? null : Math.round(v * 100) / 100)),
      counts: r.values.map((v) => v.length),
      annual: raw.every((v) => v !== null)
        ? Math.round(((raw as number[]).reduce((a, b) => a + b, 0) / 4) * 100) /
          100
        : null,
    };
  });
}
@Controller("api/learning")
export class LearningController {
  @Get("terms") async terms(
    @Req() req: Request,
    @Query("yearId") value: unknown,
  ) {
    const u = await current(req);
    if (!["ADMIN", "TEACHER"].includes(u.role)) throw new ForbiddenException();
    return db.term.findMany({
      where: { yearId: text(value) },
      orderBy: { number: "asc" },
    });
  }
  @Post("terms") async configure(@Req() req: Request, @Body() body: unknown) {
    const u = await admin(req),
      b = fields(body, ["yearId", "terms"]),
      yearId = text(b.yearId);
    if (!Array.isArray(b.terms) || b.terms.length !== 4)
      throw new BadRequestException("4 chorak kiriting");
    const terms = b.terms.map((raw, i) => {
      const t = fields(raw, ["startsOn", "endsOn"]);
      return {
        number: i + 1,
        startsOn: date(t.startsOn),
        endsOn: date(t.endsOn),
      };
    });
    return db.$transaction(async (tx) => {
      await lockSchedule(tx);
      const y = await tx.academicYear.findUnique({ where: { id: yearId } });
      if (!y) throw new NotFoundException();
      if ((await tx.assessment.count({ where: { term: { yearId } } })) || (await tx.term.count({ where: { yearId, closed: true } })))
        throw new ConflictException(
          "Baholash boshlangan: chorak sanalarini o‘zgartirib bo‘lmaydi",
        );
      await tx.term.deleteMany({ where: { yearId } });
      for (const [i, t] of terms.entries()) {
        inYear(t.startsOn, y);
        inYear(t.endsOn, y);
        if (
          t.startsOn > t.endsOn ||
          (i > 0 && terms[i - 1].endsOn >= t.startsOn)
        )
          throw new BadRequestException(
            "Choraklar ketma-ket va kesishmasdan bo‘lsin",
          );
        await tx.term.upsert({
          where: { yearId_number: { yearId, number: t.number } },
          create: { yearId, ...t },
          update: t,
        });
      }
      await audit(tx, u, "TERMS_CONFIGURED", yearId, {
        terms: terms.map((t) => ({
          number: t.number,
          startsOn: t.startsOn.toISOString(),
          endsOn: t.endsOn.toISOString(),
        })),
      });
      return { ok: true };
    });
  }
  @Get("journal") async journal(
    @Req() req: Request,
    @Query("assignmentId") value: unknown,
  ) {
    const u = await current(req);
    return db.$transaction(async (tx) => {
      const a = await assignment(tx, text(value), u);
      const assessments = await tx.assessment.findMany({
        where: { assignmentId: a.id },
        include: {
          term: true,
          grades: {
            include: {
              student: { select: { id: true, code: true, fullName: true } },
            },
          },
        },
        orderBy: [{ heldOn: "desc" }, { id: "asc" }],
      });
      const students = await tx.enrollment.findMany({
        where: rosterWhere(a),
        select: {
          student: { select: { id: true, fullName: true, code: true } },
          startsOn: true,
          endsOn: true,
        },
      });
      const grades = await tx.gradeEntry.findMany({
        where: {
          studentId: { in: students.map((s) => s.student.id) },
          assessment: {
            term: { yearId: a.schoolClass.yearId },
            assignment: { subjectId: a.subjectId },
          },
        },
        include: {
          assessment: {
            include: { term: true, assignment: { include: { subject: true } } },
          },
        },
      });
      return {
        assignment: a,
        students,
        assessments,
        summaries: [...new Set(students.map((s) => s.student.id))].map(
          (studentId) => ({
            studentId,
            results: averages(grades.filter((g) => g.studentId === studentId)),
          }),
        ),
      };
    });
  }
  @Post("assessments") async assessment(
    @Req() req: Request,
    @Body() body: unknown,
  ) {
    const u = await current(req),
      b = fields(body, ["assignmentId", "title", "kind", "heldOn"]),
      id = text(b.assignmentId),
      title = text(b.title),
      heldOn = date(b.heldOn);
    if (!["LESSON", "MONTHLY_EXAM", "FORMATIVE", "SUMMATIVE"].includes(String(b.kind)))
      throw new BadRequestException();
    return db.$transaction(async (tx) => {
      await lockSchedule(tx);
      const a = await assignment(tx, id, u);
      if (!a.active) throw new ConflictException("Biriktirish faol emas");
      inYear(heldOn, a.schoolClass.year);
      const term = await tx.term.findFirst({
        where: {
          yearId: a.schoolClass.yearId,
          startsOn: { lte: heldOn },
          endsOn: { gte: heldOn },
        },
      });
      if (!term)
        throw new BadRequestException("Avval chorak sanalarini sozlang");
      if (term.closed) throw new ConflictException("Chorak yopilgan");
      if (
        await tx.assessment.findFirst({
          where: { assignmentId: id, heldOn, title },
        })
      )
        throw new ConflictException("Bu baholash mavjud");
      const record = await tx.assessment.create({
        data: {
          assignmentId: id,
          title,
          heldOn,
          kind: String(b.kind),
          termId: term.id,
        },
      });
      await audit(tx, u, "ASSESSMENT_CREATED", record.id, {
        title,
        kind: record.kind,
      });
      return record;
    });
  }
  @Post("grade") async grade(@Req() req: Request, @Body() body: unknown) {
    const u = await current(req),
      b = fields(body, [
        "assessmentId",
        "studentId",
        "score",
        "revision",
        "note",
      ]);
    const assessmentId = text(b.assessmentId),
      studentId = text(b.studentId),
      rev = revision(b.revision);
    if (
      typeof b.score !== "number" ||
      !Number.isFinite(b.score) ||
      b.score < 0 ||
      b.score > 100
    )
      throw new BadRequestException("Ball 0–100");
    const score = b.score,
      note = typeof b.note === "string" ? b.note.trim() : "";
    if (note.length > 500 || (rev > 0 && note.length < 5))
      throw new BadRequestException("Tuzatish sababi kamida 5 belgi");
    return db.$transaction(async (tx) => {
      await lockSchedule(tx);
      const a = await tx.assessment.findUnique({ where: { id: assessmentId }, include: { term: true } });
      if (!a) throw new NotFoundException();
      if (a.term.closed) throw new ConflictException("Chorak yopilgan");
      const owner = await assignment(tx, a.assignmentId, u);
      if (!owner.active) throw new ConflictException();
      if (
        !(await tx.enrollment.findFirst({
          where: { studentId, ...rosterWhere(owner), ...membership(a.heldOn) },
        }))
      )
        throw new ForbiddenException(
          "O‘quvchi baholash sanasida bu sinfda bo‘lmagan",
        );
      const old = await tx.gradeEntry.findUnique({
        where: { assessmentId_studentId: { assessmentId, studentId } },
      });
      if ((old?.revision ?? 0) !== rev)
        throw new ConflictException("Baho yangilangan. Qayta yuklang.");
      const saved = old
        ? await tx.gradeEntry.update({
            where: { id: old.id },
            data: { score, note, revision: { increment: 1 } },
          })
        : await tx.gradeEntry.create({
            data: { assessmentId, studentId, score, note },
          });
      await audit(tx, u, "GRADE_SAVED", saved.id, {
        before: old ? { score: old.score, revision: old.revision } : null,
        after: { score, revision: saved.revision },
        note,
      });
      return saved;
    });
  }
  @Get("homework") async homework(
    @Req() req: Request,
    @Query("assignmentId") value: unknown,
  ) {
    const u = await current(req);
    return db.$transaction(async (tx) => {
      const a = await assignment(tx, text(value), u);
      return tx.homework.findMany({
        where: { assignmentId: a.id },
        include: {
          submissions: {
            include: { student: { select: { fullName: true, code: true } } },
          },
        },
        orderBy: { assignedOn: "desc" },
      });
    });
  }
  @Post("homework") async createHomework(
    @Req() req: Request,
    @Body() body: unknown,
  ) {
    const u = await current(req),
      b = fields(body, [
        "assignmentId",
        "title",
        "description",
        "assignedOn",
        "dueOn",
      ]),
      id = text(b.assignmentId),
      title = text(b.title),
      description = text(b.description, 5000),
      assignedOn = date(b.assignedOn),
      dueOn = date(b.dueOn);
    if (dueOn < assignedOn)
      throw new BadRequestException("Topshirish sanasini tekshiring");
    return db.$transaction(async (tx) => {
      await lockSchedule(tx);
      const a = await assignment(tx, id, u);
      if (!a.active) throw new ConflictException();
      inYear(assignedOn, a.schoolClass.year);
      inYear(dueOn, a.schoolClass.year);
      const h = await tx.homework.create({
        data: { assignmentId: id, title, description, assignedOn, dueOn },
      });
      await audit(tx, u, "HOMEWORK_CREATED", h.id, { title });
      return h;
    });
  }
  @Post("homework-review") async review(
    @Req() req: Request,
    @Body() body: unknown,
  ) {
    const u = await current(req),
      b = fields(body, ["submissionId", "feedback", "revision"]),
      id = text(b.submissionId),
      feedback = text(b.feedback, 2000),
      rev = revision(b.revision);
    return db.$transaction(async (tx) => {
      await lockSchedule(tx);
      const s = await tx.homeworkSubmission.findUnique({
        where: { id },
        include: { homework: true },
      });
      if (!s) throw new NotFoundException();
      const a = await assignment(tx, s.homework.assignmentId, u);
      if (!a.active || !s.homework.active) throw new ConflictException();
      if (s.revision !== rev)
        throw new ConflictException("Topshiriq yangilangan");
      const result = await tx.homeworkSubmission.update({
        where: { id },
        data: { feedback, reviewed: true, revision: { increment: 1 } },
      });
      await audit(tx, u, "HOMEWORK_REVIEWED", id, {
        feedback,
        revision: result.revision,
      });
      return result;
    });
  }
}
