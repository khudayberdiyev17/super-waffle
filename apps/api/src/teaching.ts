import {
  Controller,
  Get,
  Post,
  Req,
  Body,
  Param,
  Query,
  BadRequestException,
  ForbiddenException,
  ConflictException,
} from "@nestjs/common";
import type { Request } from "express";
import { Prisma } from "@prisma/client";
import { current, phoneNumber } from "./auth";
import { db } from "./database";
import { lockSchedule } from "./schedule-lock";
import { hash } from "./password";
import { date } from "./academics";
import { enrolledOn, today } from "./school-date";
import { rosterWhere } from "./roster";
async function admin(req: Request) {
  const u = await current(req);
  if (u.role !== "ADMIN") throw new ForbiddenException();
  return u;
}
function fields(body: unknown, keys: string[]) {
  if (
    !body ||
    typeof body !== "object" ||
    Array.isArray(body) ||
    Object.keys(body).some((k) => !keys.includes(k))
  )
    throw new BadRequestException("Maydonlar noto‘g‘ri");
  return body as Record<string, unknown>;
}
function text(v: unknown, max = 100) {
  if (typeof v !== "string" || !v.trim() || v.trim().length > max)
    throw new BadRequestException("Maydon qiymatini tekshiring");
  return v.trim();
}
const teacherFields = {
  id: true,
  name: true,
  email: true,
  phone: true,
  active: true,
} as const;
const assignmentFields = {
  id: true,
  active: true,
  schoolClass: {
    select: {
      id: true,
      name: true,
      year: { select: { id: true, name: true } },
    },
  },
  subject: { select: { id: true, name: true, color: true } },
  teacher: { select: { id: true, name: true } },
  group: { select: { id: true, name: true, level: true } },
} as const;
async function write<T>(fn: () => Promise<T>) {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError) {
      if (e.code === "P2002")
        throw new ConflictException(
          "Bu telefon raqam yoki sinf–fan biriktirishi allaqachon mavjud.",
        );
      if (e.code === "P2003")
        throw new BadRequestException("Sinf yoki fan topilmadi.");
    }
    throw e;
  }
}
@Controller("api/teaching")
export class TeachingController {
  /** Teacher directory: subjects, classes, weekly load and homeroom per teacher for one year. */
  @Get("overview") async overview(@Req() req: Request, @Query("yearId") yearId: unknown) {
    await admin(req);
    const y = yearId ? text(yearId) : undefined;
    const year = y ? { schoolClass: { yearId: y } } : {};
    const teachers = await db.user.findMany({
      where: { role: "TEACHER", active: true },
      select: {
        id: true,
        name: true,
        email: true,
        phone: true,
        createdAt: true,
        homerooms: { where: y ? { yearId: y } : {}, select: { id: true, name: true } },
        teachingAssignments: {
          where: { active: true, ...year },
          select: {
            ...assignmentFields,
            lessons: { where: { active: true }, select: { weekday: true, startMinute: true, endMinute: true } },
          },
          orderBy: [{ schoolClass: { grade: "asc" } }, { schoolClass: { name: "asc" } }],
        },
      },
      orderBy: [{ name: "asc" }, { id: "asc" }],
    });
    return teachers.map(({ teachingAssignments: assignments, homerooms, ...t }) => ({
      ...t,
      homerooms,
      assignments: assignments.map(({ lessons, ...a }) => ({ ...a, weeklyLessons: lessons.length, slots: lessons })),
      weeklyLessons: assignments.reduce((n, a) => n + a.lessons.length, 0),
    }));
  }
  @Get("teachers") async teachers(@Req() req: Request) {
    await admin(req);
    return db.user.findMany({
      where: { role: "TEACHER", active: true },
      select: teacherFields,
      orderBy: [{ name: "asc" }, { id: "asc" }],
    });
  }
  @Post("teachers") async createTeacher(
    @Req() req: Request,
    @Body() body: unknown,
  ) {
    const actor = await admin(req),
      b = fields(body, ["name", "phone", "password"]);
    const name = text(b.name),
      phone = phoneNumber(b.phone);
    if (typeof b.password !== "string" || b.password.length < 8 || b.password.length > 128)
      throw new BadRequestException("Telefon raqam va 8–128 belgili parol kiriting");
    const passwordHash = await hash(b.password);
    return write(() =>
      db.$transaction(async (tx) => {
        const teacher = await tx.user.create({
          data: { name, phone, passwordHash, role: "TEACHER", reviewStatus: "APPROVED" },
          select: teacherFields,
        });
        await tx.academicAudit.create({
          data: {
            actorId: actor.id,
            action: "TEACHER_CREATED",
            entityId: teacher.id,
            details: {},
          },
        });
        return teacher;
      }),
    );
  }
  @Get("assignments") async assignments(
    @Req() req: Request,
    @Query("classId") classId: unknown,
  ) {
    const user = await current(req);
    if (!["ADMIN", "TEACHER"].includes(user.role))
      throw new ForbiddenException();
    const filter = classId === undefined ? {} : { classId: text(classId) };
    return db.teachingAssignment.findMany({
      where: {
        ...filter,
        active: true,
        ...(user.role === "TEACHER" ? { teacherId: user.id } : {}),
      },
      select: assignmentFields,
      orderBy: [{ createdAt: "desc" }, { id: "asc" }],
    });
  }
  @Post("assignments") async assign(
    @Req() req: Request,
    @Body() body: unknown,
  ) {
    const actor = await admin(req),
      b = fields(body, ["classId", "subjectId", "teacherId", "groupId"]);
    const subjectId = text(b.subjectId),
      teacherId = text(b.teacherId),
      groupId = b.groupId === undefined || b.groupId === null ? null : text(b.groupId);
    let classId = b.classId === undefined && groupId ? "" : text(b.classId);
    return write(() =>
      db.$transaction(async (tx) => {
        if (
          !(await tx.user.findFirst({
            where: { id: teacherId, role: "TEACHER", active: true },
          }))
        )
          throw new BadRequestException("Faol o‘qituvchini tanlang");
        if (groupId) {
          const g = await tx.studyGroup.findFirst({ where: { id: groupId, active: true }, include: { classes: true } });
          if (!g) throw new BadRequestException("Guruh topilmadi");
          if (g.subjectId && g.subjectId !== subjectId) throw new BadRequestException("Guruh boshqa fanga tegishli");
          if (!classId) classId = g.classes[0]?.classId ?? "";
          if (!g.classes.some((c) => c.classId === classId)) throw new BadRequestException("Sinf guruhga tegishli emas");
          if (await tx.teachingAssignment.findFirst({ where: { groupId, subjectId, active: true } }))
            throw new ConflictException("Bu guruhga shu fan bo‘yicha o‘qituvchi biriktirilgan");
        }
        const data = await tx.teachingAssignment.create({
          data: { classId, subjectId, teacherId, groupId },
          select: assignmentFields,
        });
        await tx.academicAudit.create({
          data: {
            actorId: actor.id,
            action: "TEACHER_ASSIGNED",
            entityId: data.id,
            details: { classId, subjectId, teacherId, groupId },
          },
        });
        return data;
      }),
    );
  }
  @Post("assignments/:id/revoke") async revoke(
    @Req() req: Request,
    @Param("id") id: string,
    @Body() body: unknown,
  ) {
    const actor = await admin(req),
      b = fields(body, ["reason"]),
      reason = text(b.reason, 500);
    if (reason.length < 5)
      throw new BadRequestException("Izoh kamida 5 belgi bo‘lsin");
    return db.$transaction(async (tx) => {
      await lockSchedule(tx);
      const result = await tx.teachingAssignment.updateMany({
        where: { id, active: true },
        data: { active: false },
      });
      if (result.count !== 1)
        throw new ConflictException(
          "Biriktirish faol emas. Ro‘yxatni yangilang.",
        );
      const cancelled = await tx.timetableSlot.updateMany({
        where: { assignmentId: id, active: true },
        data: { active: false },
      });
      await tx.academicAudit.create({
        data: {
          actorId: actor.id,
          action: "TEACHER_ASSIGNMENT_REVOKED",
          entityId: id,
          details: { reason, cancelledLessons: cancelled.count },
        },
      });
      return { ok: true };
    });
  }
  @Get("assignments/:id/roster") async roster(
    @Req() req: Request,
    @Param("id") id: string,
    @Query("page") page: unknown,
    @Query("on") on: unknown,
  ) {
    const user = await current(req);
    if (!["ADMIN", "TEACHER"].includes(user.role))
      throw new ForbiddenException();
    if (
      page !== undefined &&
      (typeof page !== "string" || !/^\d{1,6}$/.test(page) || Number(page) < 1)
    )
      throw new BadRequestException("Sahifa noto‘g‘ri");
    const n = page === undefined ? 1 : Number(page);
    const assignment = await db.teachingAssignment.findFirst({
      where: {
        id,
        active: true,
        ...(user.role === "TEACHER" ? { teacherId: user.id } : {}),
      },
      select: { classId: true, groupId: true },
    });
    if (!assignment)
      throw new ForbiddenException("Bu sinfga kirish huquqi yo‘q");
    const [items, total] = await db.$transaction([
      db.enrollment.findMany({
        where: { ...rosterWhere(assignment), ...enrolledOn(date(on ?? today())) },
        select: {
          id: true,
          student: { select: { id: true, code: true, fullName: true } },
        },
        orderBy: [{ student: { fullName: "asc" } }, { id: "asc" }],
        skip: (n - 1) * 25,
        take: 25,
      }),
      db.enrollment.count({ where: { ...rosterWhere(assignment), ...enrolledOn(date(on ?? today())) } }),
    ]);
    return { items, total, page: n, pageSize: 25 };
  }
}
