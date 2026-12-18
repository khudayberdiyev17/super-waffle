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
} from "@nestjs/common";
import type { Request } from "express";
import { AttendanceStatus, Prisma } from "@prisma/client";
import { db } from "./database";
import { current } from "./auth";
import { lockSchedule } from "./schedule-lock";
import { rosterWhere } from "./roster";
import { assertLessonStarted } from "./school-date";
function date(v: unknown) {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v))
    throw new BadRequestException("Sana noto‘g‘ri");
  const d = new Date(v + "T00:00:00Z");
  if (!Number.isFinite(d.getTime()) || d.toISOString().slice(0, 10) !== v)
    throw new BadRequestException("Sana noto‘g‘ri");
  return d;
}
async function context(
  tx: Prisma.TransactionClient,
  slotId: unknown,
  lessonDate: Date,
  user: { id: string; role: string },
) {
  if (!["ADMIN", "TEACHER"].includes(user.role)) throw new ForbiddenException();
  if (typeof slotId !== "string") throw new BadRequestException();
  const slot = await tx.timetableSlot.findFirst({
    where: {
      id: slotId,
      assignment: {
        ...(user.role === "TEACHER"
          ? { teacherId: user.id, active: true }
          : {}),
      },
    },
    include: {
      assignment: { include: { schoolClass: { include: { year: true } } } },
    },
  });
  if (!slot) throw new ForbiddenException("Bu darsga ruxsat yo‘q");
  const year = slot.assignment.schoolClass.year;
  if (
    (lessonDate.getUTCDay() || 7) !== slot.weekday ||
    lessonDate < year.startsOn ||
    lessonDate > year.endsOn
  )
    throw new BadRequestException("Sana dars kuni yoki o‘quv yiliga mos emas");
  return slot;
}

type Row = { enrollmentId: string; status: AttendanceStatus; note: string; revision: number };
function parseRow(v: unknown): Row {
  if (!v || typeof v !== "object" || Array.isArray(v)) throw new BadRequestException("Davomat maydonlarini tekshiring");
  const b = v as Record<string, unknown>;
  if (
    Object.keys(b).some((k) => !["enrollmentId", "status", "note", "revision"].includes(k)) ||
    typeof b.enrollmentId !== "string" ||
    typeof b.status !== "string" ||
    !Object.values(AttendanceStatus).includes(b.status as AttendanceStatus) ||
    typeof b.note !== "string" ||
    b.note.length > 500 ||
    typeof b.revision !== "number" ||
    !Number.isInteger(b.revision) ||
    b.revision < 0
  )
    throw new BadRequestException("Davomat maydonlarini tekshiring");
  const note = b.note.trim();
  if ((b.revision > 0 || b.status === "EXCUSED") && note.length < 5)
    throw new BadRequestException("Tuzatish yoki sababli holat uchun kamida 5 belgili izoh kerak");
  return { enrollmentId: b.enrollmentId, status: b.status as AttendanceStatus, note, revision: b.revision };
}
function checkDay(day: string) {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Tashkent", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  if (day > today) throw new BadRequestException("Kelajakdagi darsga davomat qo‘yilmaydi");
}
type Slot = Awaited<ReturnType<typeof context>>;
async function save(tx: Prisma.TransactionClient, actorId: string, slot: Slot, lessonDate: Date, day: string, row: Row) {
  const { enrollmentId, status, note, revision } = row;
  if (!slot.active || !slot.assignment.active) throw new ConflictException("Dars yoki biriktirish bekor qilingan");
  if (
    !(await tx.enrollment.findFirst({
      where: {
        id: enrollmentId,
        ...rosterWhere(slot.assignment),
        AND: [
          { OR: [{ startsOn: null }, { startsOn: { lte: lessonDate } }] },
          { OR: [{ endsOn: null }, { endsOn: { gte: lessonDate } }] },
        ],
      },
    }))
  )
    throw new ForbiddenException("O‘quvchi bu sinfga tegishli emas");
  const key = { slotId: slot.id, lessonDate, enrollmentId };
  const old = await tx.attendance.findUnique({ where: { slotId_lessonDate_enrollmentId: key } });
  if ((old?.revision || 0) !== revision)
    throw new ConflictException("Davomat boshqa foydalanuvchi tomonidan yangilangan. Ro‘yxatni yangilang.");
  if (old && old.status === status && old.note === note) return { status: old.status, note: old.note, revision: old.revision };
  const saved = old
    ? await tx.attendance.update({ where: { id: old.id }, data: { status, note, revision: { increment: 1 } } })
    : await tx.attendance.create({ data: { ...key, status, note } });
  await tx.academicAudit.create({
    data: {
      actorId,
      action: old ? "ATTENDANCE_CORRECTED" : "ATTENDANCE_MARKED",
      entityId: saved.id,
      details: {
        slotId: slot.id,
        enrollmentId,
        date: day,
        before: old ? { status: old.status, note: old.note, revision: old.revision } : null,
        after: { status, note, revision: saved.revision },
      },
    },
  });
  return { status: saved.status, note: saved.note, revision: saved.revision };
}
@Controller("api/attendance")
export class AttendanceController {
  @Get() async list(
    @Req() req: Request,
    @Query("slotId") slotId: unknown,
    @Query("date") value: unknown,
  ) {
    const user = await current(req),
      lessonDate = date(value);
    return db.$transaction(async (tx) => {
      const slot = await context(tx, slotId, lessonDate, user);
      const items = await tx.enrollment.findMany({
        where: {
          ...rosterWhere(slot.assignment),
          AND: [
            { OR: [{ startsOn: null }, { startsOn: { lte: lessonDate } }] },
            { OR: [{ endsOn: null }, { endsOn: { gte: lessonDate } }] },
          ],
        },
        select: {
          id: true,
          student: { select: { id: true, code: true, fullName: true } },
          attendance: {
            where: { slotId: slot.id, lessonDate },
            select: { status: true, note: true, revision: true },
          },
        },
        orderBy: [{ student: { fullName: "asc" } }, { id: "asc" }],
      });
      const summary = {
        total: items.length,
        PRESENT: 0,
        ABSENT: 0,
        LATE: 0,
        EXCUSED: 0,
        UNMARKED: 0,
      };
      for (const item of items) {
        const status = item.attendance[0]?.status;
        if (status) summary[status]++;
        else summary.UNMARKED++;
      }
      return { items, summary, active: slot.active && slot.assignment.active };
    });
  }
  @Get("history") async history(
    @Req() req: Request,
    @Query("slotId") slotId: unknown,
    @Query("date") value: unknown,
    @Query("enrollmentId") enrollmentId: unknown,
    @Query("page") page: unknown,
  ) {
    const user = await current(req),
      lessonDate = date(value);
    if (
      typeof enrollmentId !== "string" ||
      (page !== undefined &&
        (typeof page !== "string" ||
          !/^\d{1,6}$/.test(page) ||
          Number(page) < 1))
    )
      throw new BadRequestException("So‘rov noto‘g‘ri");
    const n = page === undefined ? 1 : Number(page);
    return db.$transaction(async (tx) => {
      const slot = await context(tx, slotId, lessonDate, user);
      if (
        !(await tx.enrollment.findFirst({
          where: {
            id: enrollmentId,
            ...rosterWhere(slot.assignment),
            AND: [
              { OR: [{ startsOn: null }, { startsOn: { lte: lessonDate } }] },
              { OR: [{ endsOn: null }, { endsOn: { gte: lessonDate } }] },
            ],
          },
        }))
      )
        throw new ForbiddenException("O‘quvchi bu sinfga tegishli emas");
      const record = await tx.attendance.findUnique({
        where: {
          slotId_lessonDate_enrollmentId: {
            slotId: slot.id,
            lessonDate,
            enrollmentId,
          },
        },
      });
      if (!record) return { items: [], total: 0, page: n };
      const where = {
        entityId: record.id,
        action: { in: ["ATTENDANCE_MARKED", "ATTENDANCE_CORRECTED"] },
      };
      const total = await tx.academicAudit.count({ where });
      const items = await tx.academicAudit.findMany({
        where,
        select: {
          id: true,
          createdAt: true,
          actor: { select: { name: true } },
          details: true,
        },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        skip: (n - 1) * 20,
        take: 20,
      });
      return {
        items: items.map((item) => {
          const details = item.details as Prisma.JsonObject;
          return {
            id: item.id,
            createdAt: item.createdAt,
            actor: item.actor.name,
            before: details.before,
            after: details.after,
          };
        }),
        total,
        page: n,
      };
    });
  }
  @Post() async mark(@Req() req: Request, @Body() body: unknown) {
    const user = await current(req);
    if (!["ADMIN", "TEACHER"].includes(user.role))
      throw new ForbiddenException();
    if (!body || typeof body !== "object" || Array.isArray(body))
      throw new BadRequestException();
    const b = body as Record<string, unknown>;
    if (
      Object.keys(b).some(
        (k) =>
          ![
            "slotId",
            "date",
            "enrollmentId",
            "status",
            "note",
            "revision",
          ].includes(k),
      ) ||
      typeof b.enrollmentId !== "string" ||
      typeof b.status !== "string" ||
      !Object.values(AttendanceStatus).includes(b.status as AttendanceStatus) ||
      typeof b.note !== "string" ||
      b.note.length > 500 ||
      typeof b.revision !== "number" ||
      !Number.isInteger(b.revision) ||
      b.revision < 0
    )
      throw new BadRequestException("Davomat maydonlarini tekshiring");
    const lessonDate = date(b.date),
      { status, note, revision, enrollmentId } = parseRow({ enrollmentId: b.enrollmentId, status: b.status, note: b.note, revision: b.revision });
    checkDay(String(b.date));
    return db.$transaction(async (tx) => {
      await lockSchedule(tx);
      const slot = await context(tx, b.slotId, lessonDate, user);
      assertLessonStarted(lessonDate, slot.startMinute);
      return save(tx, user.id, slot, lessonDate, String(b.date), { enrollmentId, status, note, revision });
    });
  }
  /** Saves a whole lesson's attendance in one transaction; the same rules apply to every row. */
  @Post("bulk") async bulk(@Req() req: Request, @Body() body: unknown) {
    const user = await current(req);
    if (!["ADMIN", "TEACHER"].includes(user.role)) throw new ForbiddenException();
    if (!body || typeof body !== "object" || Array.isArray(body)) throw new BadRequestException();
    const b = body as Record<string, unknown>;
    if (Object.keys(b).some((k) => !["slotId", "date", "items"].includes(k)) || !Array.isArray(b.items) || !b.items.length || b.items.length > 200)
      throw new BadRequestException("Davomat maydonlarini tekshiring");
    const lessonDate = date(b.date);
    checkDay(String(b.date));
    const rows = b.items.map(parseRow);
    if (new Set(rows.map((r) => r.enrollmentId)).size !== rows.length) throw new BadRequestException("O‘quvchi takrorlangan");
    return db.$transaction(async (tx) => {
      await lockSchedule(tx);
      const slot = await context(tx, b.slotId, lessonDate, user);
      assertLessonStarted(lessonDate, slot.startMinute);
      const out: { enrollmentId: string; status: AttendanceStatus; note: string; revision: number }[] = [];
      for (const r of rows) out.push({ enrollmentId: r.enrollmentId, ...(await save(tx, user.id, slot, lessonDate, String(b.date), r)) });
      return { items: out };
    });
  }
}
