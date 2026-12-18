import {
  Controller,
  Get,
  Post,
  Req,
  Body,
  Query,
  Param,
  BadRequestException,
  ForbiddenException,
  ConflictException,
} from "@nestjs/common";
import type { Request } from "express";
import { current } from "./auth";
import { db } from "./database";
import { lockSchedule } from "./schedule-lock";
function fields(body: unknown, allowed: string[]) {
  if (
    !body ||
    typeof body !== "object" ||
    Array.isArray(body) ||
    Object.keys(body).some((k) => !allowed.includes(k))
  )
    throw new BadRequestException("Maydonlar noto‘g‘ri");
  return body as Record<string, unknown>;
}
function text(v: unknown, max = 100) {
  if (typeof v !== "string" || !v.trim() || v.trim().length > max)
    throw new BadRequestException("Maydonni tekshiring");
  return v.trim();
}
function minute(v: unknown) {
  if (typeof v !== "string" || !/^([01]\d|2[0-3]):[0-5]\d$/.test(v))
    throw new BadRequestException("Vaqt HH:mm formatida bo‘lsin");
  const [h, m] = v.split(":").map(Number);
  return h * 60 + m;
}
async function admin(req: Request) {
  const u = await current(req);
  if (u.role !== "ADMIN") throw new ForbiddenException();
  return u;
}
const select = {
  id: true,
  active: true,
  weekday: true,
  startMinute: true,
  endMinute: true,
  room: { select: { id: true, name: true, building: true } },
  assignment: {
    select: {
      id: true,
      group: { select: { id: true, name: true, setKey: true } },
      schoolClass: {
        select: {
          id: true,
          name: true,
          year: {
            select: { id: true, name: true, startsOn: true, endsOn: true },
          },
        },
      },
      subject: { select: { id: true, name: true } },
      teacher: { select: { id: true, name: true } },
    },
  },
} as const;
@Controller("api/timetable")
export class TimetableController {
  @Get() async list(
    @Req() req: Request,
    @Query("classId") classId: unknown,
    @Query("archived") archived: unknown,
  ) {
    const user = await current(req);
    if (!["ADMIN", "TEACHER"].includes(user.role))
      throw new ForbiddenException();
    if (archived !== undefined && archived !== "true")
      throw new BadRequestException();
    if (archived && user.role !== "ADMIN") throw new ForbiddenException();
    return db.timetableSlot.findMany({
      where: {
        ...(archived ? {} : { active: true }),
        assignment: {
          ...(archived ? {} : { active: true }),
          ...(classId === undefined
            ? {}
            : {
                OR: [
                  { classId: text(classId) },
                  { group: { classes: { some: { classId: text(classId) } } } },
                ],
              }),
          ...(user.role === "TEACHER" ? { teacherId: user.id } : {}),
        },
      },
      select,
      orderBy: [{ weekday: "asc" }, { startMinute: "asc" }, { id: "asc" }],
    });
  }
  @Post() async create(@Req() req: Request, @Body() body: unknown) {
    const actor = await admin(req),
      b = fields(body, ["assignmentId", "weekday", "startsAt", "endsAt", "roomId"]);
    const assignmentId = text(b.assignmentId);
    const roomId = b.roomId === undefined || b.roomId === null || b.roomId === "" ? null : text(b.roomId);
    if (
      typeof b.weekday !== "number" ||
      !Number.isInteger(b.weekday) ||
      b.weekday < 1 ||
      b.weekday > 7
    )
      throw new BadRequestException("Hafta kuni 1–7 oralig‘ida bo‘lsin");
    const weekday = b.weekday,
      startMinute = minute(b.startsAt),
      endMinute = minute(b.endsAt);
    if (endMinute <= startMinute)
      throw new BadRequestException(
        "Dars tugashi boshlanishidan keyin bo‘lsin",
      );
    return db.$transaction(async (tx) => {
      await lockSchedule(tx);
      const a = await tx.teachingAssignment.findFirst({
        where: {
          id: assignmentId,
          active: true,
          teacher: { active: true, role: "TEACHER" },
        },
        include: { schoolClass: { include: { year: true } }, group: { include: { classes: true } } },
      });
      if (!a) throw new BadRequestException("Faol biriktirish topilmadi");
      if (roomId && !(await tx.room.findFirst({ where: { id: roomId, active: true } })))
        throw new BadRequestException("Xona topilmadi");
      const classIds = a.group ? a.group.classes.map((c) => c.classId) : [a.classId];
      // Groups of one set run in parallel; a whole-class lesson clashes with every group of that class.
      const classClash = a.group
        ? [
            { groupId: a.group.id },
            { groupId: null, classId: { in: classIds } },
            { group: { setKey: { not: a.group.setKey }, classes: { some: { classId: { in: classIds } } } } },
          ]
        : [{ classId: a.classId }, { group: { classes: { some: { classId: a.classId } } } }];
      const year = a.schoolClass.year;
      const clash = await tx.timetableSlot.findFirst({
        where: {
          active: true,
          weekday,
          startMinute: { lt: endMinute },
          endMinute: { gt: startMinute },
          assignment: {
            active: true,
            OR: [...classClash, { teacherId: a.teacherId }],
            schoolClass: {
              year: {
                startsOn: { lte: year.endsOn },
                endsOn: { gte: year.startsOn },
              },
            },
          },
        },
        select: { id: true },
      });
      if (clash)
        throw new ConflictException(
          "Bu vaqtda sinf yoki o‘qituvchining boshqa darsi bor.",
        );
      if (
        roomId &&
        (await tx.timetableSlot.findFirst({
          where: {
            active: true,
            roomId,
            weekday,
            startMinute: { lt: endMinute },
            endMinute: { gt: startMinute },
            assignment: { active: true },
          },
        }))
      )
        throw new ConflictException("Xona bu vaqtda band.");
      const result = await tx.timetableSlot.create({
        data: { assignmentId, weekday, startMinute, endMinute, roomId },
        select,
      });
      await tx.academicAudit.create({
        data: {
          actorId: actor.id,
          action: "LESSON_SCHEDULED",
          entityId: result.id,
          details: { assignmentId, weekday, startMinute, endMinute, roomId },
        },
      });
      return result;
    });
  }
  @Post(":id/cancel") async cancel(
    @Req() req: Request,
    @Param("id") id: string,
    @Body() body: unknown,
  ) {
    const actor = await admin(req),
      b = fields(body ?? {}, ["reason"]);
    // The timetable changes often, so a reason is optional; an empty one is recorded as "".
    if (b.reason !== undefined && (typeof b.reason !== "string" || b.reason.length > 500))
      throw new BadRequestException("Sabab 500 belgidan oshmasin");
    const reason = typeof b.reason === "string" ? b.reason.trim() : "";
    return db.$transaction(async (tx) => {
      await lockSchedule(tx);
      const result = await tx.timetableSlot.updateMany({
        where: { id, active: true },
        data: { active: false },
      });
      if (result.count !== 1)
        throw new ConflictException(
          "Dars allaqachon bekor qilingan yoki mavjud emas.",
        );
      await tx.academicAudit.create({
        data: {
          actorId: actor.id,
          action: "LESSON_CANCELLED",
          entityId: id,
          details: { reason },
        },
      });
      return { ok: true };
    });
  }
}
