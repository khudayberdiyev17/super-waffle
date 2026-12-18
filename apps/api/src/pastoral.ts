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
  NotFoundException,
} from "@nestjs/common";
import type { Request } from "express";
import { current } from "./auth";
import { admin, fields, text, date } from "./academics";
import { db } from "./database";
import { lockSchedule } from "./schedule-lock";
const kinds = ["EVENT", "TASK", "CASE"],
  statuses = ["OPEN", "IN_PROGRESS", "DONE", "CANCELLED"];
async function staff(req: Request) {
  const u = await current(req);
  if (!["ADMIN", "TEACHER"].includes(u.role)) throw new ForbiddenException();
  return u;
}
@Controller("api/pastoral")
export class PastoralController {
  @Get("owners") async owners(@Req() req: Request) {
    await admin(req);
    return db.user.findMany({
      where: { active: true, role: { in: ["ADMIN", "TEACHER"] } },
      select: { id: true, name: true, role: true },
      orderBy: { name: "asc" },
    });
  }
  @Get() async list(
    @Req() req: Request,
    @Query("kind") kind: unknown,
    @Query("status") status: unknown,
    @Query("page") page: unknown,
  ) {
    const u = await staff(req);
    if (
      typeof kind !== "string" ||
      !kinds.includes(kind) ||
      (status !== undefined &&
        (typeof status !== "string" || !statuses.includes(status))) ||
      (page !== undefined &&
        (typeof page !== "string" ||
          !/^\d{1,6}$/.test(page) ||
          Number(page) < 1))
    )
      throw new BadRequestException();
    const n = page === undefined ? 1 : Number(page),
      where = {
        kind,
        ...(typeof status === "string" ? { status } : {}),
        ...(u.role === "ADMIN" ? {} : { ownerId: u.id }),
      };
    const [items, total] = await db.$transaction([
      db.pastoralItem.findMany({
        where,
        select: {
          id: true,
          kind: true,
          title: true,
          status: true,
          startsOn: true,
          dueOn: true,
          revision: true,
          owner: { select: { name: true } },
          student: { select: { code: true, fullName: true } },
        },
        orderBy: [{ dueOn: "asc" }, { id: "asc" }],
        skip: (n - 1) * 20,
        take: 20,
      }),
      db.pastoralItem.count({ where }),
    ]);
    return { items, total, page: n };
  }
  @Get(":id") async detail(@Req() req: Request, @Param("id") id: string) {
    const u = await staff(req);
    const item = await db.pastoralItem.findFirst({
      where: { id, ...(u.role === "ADMIN" ? {} : { ownerId: u.id }) },
      include: {
        owner: { select: { name: true } },
        student: { select: { code: true, fullName: true } },
        logs: {
          include: { actor: { select: { name: true } } },
          orderBy: [{ createdAt: "desc" }, { id: "desc" }],
          take: 50,
        },
      },
    });
    if (!item) throw new NotFoundException();
    return item;
  }
  @Post() async create(@Req() req: Request, @Body() body: unknown) {
    const u = await admin(req),
      b = fields(body, [
        "kind",
        "title",
        "description",
        "evidenceType",
        "ownerId",
        "studentCode",
        "startsOn",
        "dueOn",
      ]);
    if (typeof b.kind !== "string" || !kinds.includes(b.kind))
      throw new BadRequestException();
    const kind = b.kind,
      title = text(b.title, 150),
      description = text(b.description, 5000),
      ownerId = text(b.ownerId),
      startsOn = date(b.startsOn),
      dueOn = date(b.dueOn);
    const evidenceType = kind === "CASE" ? text(b.evidenceType) : "FACT";
    if (
      !["FACT", "OBSERVATION", "UNVERIFIED"].includes(evidenceType) ||
      dueOn < startsOn
    )
      throw new BadRequestException("Sana yoki ma’lumot turini tekshiring");
    const code = b.studentCode ? text(b.studentCode, 30).toUpperCase() : null;
    if (kind === "CASE" && !code)
      throw new BadRequestException("O‘quvchi kodi kerak");
    return db.$transaction(async (tx) => {
      await lockSchedule(tx);
      if (
        !(await tx.user.findFirst({
          where: {
            id: ownerId,
            active: true,
            role: { in: ["ADMIN", "TEACHER"] },
          },
        }))
      )
        throw new BadRequestException("Faol mas’ul topilmadi");
      const student = code
        ? await tx.student.findUnique({ where: { code } })
        : null;
      if (code && !student)
        throw new BadRequestException("O‘quvchi kodi topilmadi");
      const item = await tx.pastoralItem.create({
        data: {
          kind,
          title,
          description,
          evidenceType,
          ownerId,
          studentId: student?.id,
          startsOn,
          dueOn,
        },
      });
      await tx.pastoralLog.create({
        data: {
          itemId: item.id,
          actorId: u.id,
          afterStatus: "OPEN",
          note: "Yaratildi",
        },
      });
      return item;
    });
  }
  @Post(":id/update") async update(
    @Req() req: Request,
    @Param("id") id: string,
    @Body() body: unknown,
  ) {
    const u = await staff(req),
      b = fields(body, ["revision", "status", "note", "dueOn", "ownerId"]);
    if (
      typeof b.revision !== "number" ||
      !Number.isInteger(b.revision) ||
      b.revision < 1 ||
      typeof b.status !== "string" ||
      !statuses.includes(b.status)
    )
      throw new BadRequestException();
    const revision = b.revision,
      status = b.status,
      note = text(b.note, 2000);
    if (note.length < 5) throw new BadRequestException("Izoh kamida 5 belgi");
    if (
      u.role !== "ADMIN" &&
      (b.dueOn !== undefined || b.ownerId !== undefined)
    )
      throw new ForbiddenException();
    return db.$transaction(async (tx) => {
      await lockSchedule(tx);
      const old = await tx.pastoralItem.findFirst({
        where: { id, ...(u.role === "ADMIN" ? {} : { ownerId: u.id }) },
      });
      if (!old) throw new NotFoundException();
      if (old.revision !== revision)
        throw new ConflictException("Yozuv yangilangan. Qayta oching.");
      if (
        u.role !== "ADMIN" &&
        (status === "CANCELLED" || ["DONE", "CANCELLED"].includes(old.status))
      )
        throw new ForbiddenException(
          "Yopishdan keyingi o‘zgarishni admin bajaradi",
        );
      const dueOn = b.dueOn === undefined ? old.dueOn : date(b.dueOn),
        ownerId = b.ownerId === undefined ? old.ownerId : text(b.ownerId);
      if (dueOn < old.startsOn)
        throw new BadRequestException("Muddat boshlanishdan oldin");
      if (
        b.ownerId !== undefined &&
        !(await tx.user.findFirst({
          where: {
            id: ownerId,
            active: true,
            role: { in: ["ADMIN", "TEACHER"] },
          },
        }))
      )
        throw new BadRequestException("Faol mas’ul topilmadi");
      const item = await tx.pastoralItem.update({
        where: { id },
        data: { status, dueOn, ownerId, revision: { increment: 1 } },
      });
      await tx.pastoralLog.create({
        data: {
          itemId: id,
          actorId: u.id,
          beforeStatus: old.status,
          afterStatus: status,
          note:
            note +
            (ownerId !== old.ownerId ? " [Mas’ul almashtirildi]" : "") +
            (dueOn.getTime() !== old.dueOn.getTime()
              ? ` [Muddat: ${old.dueOn.toISOString().slice(0, 10)} → ${dueOn.toISOString().slice(0, 10)}]`
              : ""),
        },
      });
      return item;
    });
  }
}
