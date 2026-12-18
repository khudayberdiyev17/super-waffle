import {
  Controller,
  Post,
  Req,
  Body,
  BadRequestException,
  ConflictException,
  NotFoundException,
} from "@nestjs/common";
import type { Request } from "express";
import { Prisma } from "@prisma/client";
import { admin, fields, text, date } from "./academics";
import { db } from "./database";
import { lockSchedule } from "./schedule-lock";

async function audit(
  tx: Prisma.TransactionClient,
  actorId: string,
  action: string,
  entityId: string,
  details: Prisma.InputJsonObject,
) {
  await tx.academicAudit.create({
    data: { actorId, action, entityId, details },
  });
}
@Controller("api/registry")
export class RegistryController {
  @Post("transfer") async transfer(@Req() req: Request, @Body() body: unknown) {
    const u = await admin(req),
      b = fields(body, ["enrollmentId", "classId", "startsOn", "reason"]);
    const id = text(b.enrollmentId),
      classId = text(b.classId),
      startsOn = date(b.startsOn),
      reason = text(b.reason, 500);
    if (reason.length < 5)
      throw new BadRequestException("Sabab kamida 5 belgi");
    return db.$transaction(async (tx) => {
      await lockSchedule(tx);
      const old = await tx.enrollment.findUnique({
        where: { id },
        include: { year: true },
      });
      const target = await tx.schoolClass.findUnique({
        where: { id: classId },
      });
      if (!old || !target) throw new NotFoundException();
      if (target.yearId !== old.yearId || target.id === old.classId)
        throw new BadRequestException(
          "Shu o‘quv yilidagi boshqa sinfni tanlang",
        );
      if (
        startsOn <= (old.startsOn ?? old.year.startsOn) ||
        startsOn > (old.endsOn ?? old.year.endsOn)
      )
        throw new ConflictException(
          "Ko‘chirish sanasi joriy a’zolik davriga mos emas",
        );
      if (
        await tx.attendance.findFirst({
          where: { enrollmentId: id, lessonDate: { gte: startsOn } },
        })
      )
        throw new ConflictException(
          "Bu sanadan keyin eski sinfda davomat bor. Avval tarixni tekshiring.",
        );
      if (
        (await tx.gradeEntry.findFirst({
          where: {
            studentId: old.studentId,
            assessment: {
              assignment: { classId: old.classId },
              heldOn: { gte: startsOn },
            },
          },
        })) ||
        (await tx.homeworkSubmission.findFirst({
          where: {
            studentId: old.studentId,
            homework: {
              assignment: { classId: old.classId },
              assignedOn: { gte: startsOn },
            },
          },
        }))
      )
        throw new ConflictException(
          "Bu sanadan keyin eski sinfda baho yoki topshirilgan vazifa bor",
        );
      const endsOn = old.endsOn ?? old.year.endsOn;
      await tx.enrollment.update({
        where: { id },
        data: { endsOn: new Date(startsOn.getTime() - 86400000) },
      });
      const next = await tx.enrollment.create({
        data: {
          studentId: old.studentId,
          yearId: old.yearId,
          classId,
          startsOn,
          endsOn,
        },
      });
      await audit(tx, u.id, "STUDENT_TRANSFERRED", id, {
        studentId: old.studentId,
        fromClassId: old.classId,
        toClassId: classId,
        startsOn: startsOn.toISOString().slice(0, 10),
        newEnrollmentId: next.id,
        reason,
      });
      return next;
    });
  }
  @Post("edit") async edit(@Req() req: Request, @Body() body: unknown) {
    const u = await admin(req),
      b = fields(body, ["kind", "id", "name", "previousName", "reason"]);
    const id = text(b.id),
      name = text(
        b.name,
        b.kind === "class" ? 30 : b.kind === "subject" ? 80 : 100,
      ),
      previousName = text(b.previousName),
      reason = text(b.reason, 500);
    if (
      !["student", "class", "subject"].includes(String(b.kind)) ||
      reason.length < 5
    )
      throw new BadRequestException();
    try {
      return await db.$transaction(async (tx) => {
        await lockSchedule(tx);
        const old =
          b.kind === "student"
            ? await tx.student.findUnique({ where: { id } })
            : b.kind === "class"
              ? await tx.schoolClass.findUnique({ where: { id } })
              : await tx.subject.findUnique({ where: { id } });
        if (!old) throw new NotFoundException();
        const before = "fullName" in old ? old.fullName : old.name;
        if (before !== previousName)
          throw new ConflictException("Yozuv o‘zgargan. Ro‘yxatni yangilang.");
        const saved =
          b.kind === "student"
            ? await tx.student.update({
                where: { id },
                data: { fullName: name },
              })
            : b.kind === "class"
              ? await tx.schoolClass.update({
                  where: { id },
                  data: { name: name.toUpperCase() },
                })
              : await tx.subject.update({ where: { id }, data: { name } });
        await audit(tx, u.id, "REGISTRY_EDITED", id, {
          kind: String(b.kind),
          before,
          after: "fullName" in saved ? saved.fullName : saved.name,
          reason,
        });
        return saved;
      });
    } catch (e) {
      if (
        e instanceof Prisma.PrismaClientKnownRequestError &&
        e.code === "P2002"
      )
        throw new ConflictException("Bu nom mavjud");
      throw e;
    }
  }
  @Post("import") async importRows(@Req() req: Request, @Body() body: unknown) {
    const u = await admin(req),
      b = fields(body, ["classId", "startsOn", "rows", "commit"]);
    const classId = text(b.classId),
      startsOn = date(b.startsOn);
    if (
      typeof b.commit !== "boolean" ||
      !Array.isArray(b.rows) ||
      b.rows.length < 1 ||
      b.rows.length > 200
    )
      throw new BadRequestException("1–200 qator yuboring");
    const rows = b.rows.map((raw, index) => {
      const r = fields(raw, ["code", "fullName"]);
      const code = text(r.code, 30).toUpperCase(),
        fullName = text(r.fullName);
      if (!/^[A-Z0-9-]+$/.test(code))
        throw new BadRequestException(`${index + 1}-qatorda kod noto‘g‘ri`);
      return { code, fullName };
    });
    return db.$transaction(
      async (tx) => {
        await lockSchedule(tx);
        const c = await tx.schoolClass.findUnique({
          where: { id: classId },
          include: { year: true },
        });
        if (!c) throw new NotFoundException();
        if (startsOn < c.year.startsOn || startsOn > c.year.endsOn)
          throw new BadRequestException("Sana o‘quv yiliga mos emas");
        const errors: string[] = [],
          seen = new Set<string>();
        let skipped = 0;
        const plan: { code: string; fullName: string; studentId?: string }[] =
          [];
        for (const [i, r] of rows.entries()) {
          if (seen.has(r.code)) {
            errors.push(`${i + 1}: takror kod ${r.code}`);
            continue;
          }
          seen.add(r.code);
          const student = await tx.student.findUnique({
            where: { code: r.code },
            include: { enrollments: { where: { yearId: c.yearId } } },
          });
          if (student && student.fullName !== r.fullName) {
            errors.push(`${i + 1}: ${r.code} ismi reyestrga mos emas`);
            continue;
          }
          const overlaps =
            student?.enrollments.filter(
              (e) => !e.endsOn || e.endsOn >= startsOn,
            ) ?? [];
          if (overlaps.length) {
            if (
              overlaps.length === 1 &&
              overlaps[0].classId === classId &&
              (overlaps[0].startsOn ?? c.year.startsOn).getTime() ===
                startsOn.getTime()
            )
              skipped++;
            else
              errors.push(
                `${i + 1}: ${r.code} shu davrda allaqachon biriktirilgan`,
              );
            continue;
          }
          plan.push({ ...r, studentId: student?.id });
        }
        if (!b.commit || errors.length)
          return {
            committed: false,
            created: 0,
            planned: plan.length,
            skipped,
            errors,
          };
        for (const r of plan) {
          const studentId =
            r.studentId ??
            (
              await tx.student.create({
                data: { code: r.code, fullName: r.fullName },
              })
            ).id;
          const e = await tx.enrollment.create({
            data: {
              studentId,
              classId,
              yearId: c.yearId,
              startsOn,
              endsOn: c.year.endsOn,
            },
          });
          await audit(tx, u.id, "STUDENT_IMPORTED", e.id, {
            studentId,
            classId,
            code: r.code,
            startsOn: startsOn.toISOString().slice(0, 10),
          });
        }
        return {
          committed: true,
          created: plan.length,
          planned: plan.length,
          skipped,
          errors,
        };
      },
      { timeout: 30000 },
    );
  }
}
