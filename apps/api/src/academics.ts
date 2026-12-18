import {
  Controller,
  Get,
  Post,
  Req,
  Body,
  Query,
  BadRequestException,
  ForbiddenException,
  NotFoundException,
  ConflictException,
} from "@nestjs/common";
import { Prisma } from "@prisma/client";
import type { Request } from "express";
import { current } from "./auth";
import { db } from "./database";
import { lockSchedule } from "./schedule-lock";
import { enrolledOn, today } from "./school-date";
export async function admin(req: Request) {
  const u = await current(req);
  if (u.role !== "ADMIN") throw new ForbiddenException();
  return u;
}
/** Read-only access for pages the finance role shares with administrators (years, classes). */
export async function adminOrFinance(req: Request) {
  const u = await current(req);
  if (u.role !== "ADMIN" && u.role !== "FINANCE") throw new ForbiddenException();
  return u;
}
export function fields(body: unknown, keys: string[]) {
  if (
    !body ||
    typeof body !== "object" ||
    Array.isArray(body) ||
    Object.keys(body).some((k) => !keys.includes(k))
  )
    throw new BadRequestException("Maydonlar noto‘g‘ri");
  return body as Record<string, unknown>;
}
export function text(value: unknown, max = 100) {
  if (typeof value !== "string") throw new BadRequestException("Matn kiriting");
  const s = value.trim().replace(/\s+/g, " ");
  if (!s || s.length > max)
    throw new BadRequestException(`Matn 1–${max} belgi bo‘lishi kerak`);
  return s;
}
export function date(value: unknown) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value))
    throw new BadRequestException("Sana YYYY-MM-DD formatida bo‘lsin");
  const d = new Date(value + "T00:00:00Z");
  if (!Number.isFinite(d.getTime()) || d.toISOString().slice(0, 10) !== value)
    throw new BadRequestException("Sana noto‘g‘ri");
  return d;
}
async function write<T>(
  actorId: string,
  action: string,
  fn: (
    tx: Prisma.TransactionClient,
  ) => Promise<{ id: string; data: T; details: Prisma.InputJsonObject }>,
) {
  try {
    return await db.$transaction(async (tx) => {
      await lockSchedule(tx);
      const result = await fn(tx);
      await tx.academicAudit.create({
        data: { actorId, action, entityId: result.id, details: result.details },
      });
      return result.data;
    });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError) {
      if (e.code === "P2002")
        throw new ConflictException(
          "Bu yozuv mavjud yoki o‘quvchi shu o‘quv yilida allaqachon sinfga biriktirilgan.",
        );
      if (e.code === "P2003")
        throw new BadRequestException("Bog‘langan yozuv topilmadi.");
    }
    throw e;
  }
}
@Controller("api/academics")
export class AcademicsController {
  @Get("setup") async setup(@Req() req: Request) {
    await adminOrFinance(req);
    const [years, subjects] = await db.$transaction([
      db.academicYear.findMany({ orderBy: { startsOn: "desc" } }),
      db.subject.findMany({ orderBy: { name: "asc" } }),
    ]);
    return { years, subjects };
  }
  @Get("classes") async classes(
    @Req() req: Request,
    @Query("yearId") yearId: unknown,
    @Query("on") on: unknown,
  ) {
    await adminOrFinance(req);
    const id = text(yearId);
    return db.schoolClass.findMany({
      where: { yearId: id },
      include: {
        _count: { select: { enrollments: { where: enrolledOn(date(on ?? today())) } } },
        homeroomTeacher: { select: { id: true, name: true } },
        room: { select: { id: true, name: true, building: true } },
      },
      orderBy: [{ grade: "asc" }, { name: "asc" }],
    });
  }
  @Get("roster") async roster(
    @Req() req: Request,
    @Query("classId") classId: unknown,
    @Query("page") page: unknown,
    @Query("q") q: unknown,
    @Query("on") on: unknown,
    @Query("history") history: unknown,
  ) {
    await admin(req);
    const id = text(classId);
    if (
      page !== undefined &&
      (typeof page !== "string" || !/^\d{1,6}$/.test(page) || Number(page) < 1)
    )
      throw new BadRequestException("Sahifa noto‘g‘ri");
    const n = page === undefined ? 1 : Number(page);
    const search = q === undefined || q === "" ? "" : text(q);
    if (history !== undefined && history !== "true" && history !== "false") throw new BadRequestException();
    const selectedDate = date(on ?? today());
    const where: Prisma.EnrollmentWhereInput = {
      classId: id,
      ...(history === "true" ? {} : enrolledOn(selectedDate)),
      ...(search
        ? {
            student: {
              OR: [
                { fullName: { contains: search, mode: "insensitive" } },
                { code: { contains: search, mode: "insensitive" } },
              ],
            },
          }
        : {}),
    };
    if (!(await db.schoolClass.findUnique({ where: { id } })))
      throw new NotFoundException("Sinf topilmadi");
    const [items, total] = await db.$transaction([
      db.enrollment.findMany({
        where,
        select: {
          id: true,
          startsOn: true,
          endsOn: true,
          student: { select: { id: true, code: true, fullName: true } },
        },
        orderBy: [{ student: { fullName: "asc" } }, { id: "asc" }],
        skip: (n - 1) * 25,
        take: 25,
      }),
      db.enrollment.count({ where }),
    ]);
    return { items, total, page: n, pageSize: 25 };
  }
  @Post("years") async year(@Req() req: Request, @Body() body: unknown) {
    const u = await admin(req),
      b = fields(body, ["name", "startsOn", "endsOn"]);
    const name = text(b.name, 40),
      startsOn = date(b.startsOn),
      endsOn = date(b.endsOn);
    if (startsOn >= endsOn)
      throw new BadRequestException(
        "Tugash sanasi boshlanishdan keyin bo‘lishi kerak",
      );
    return write(u.id, "YEAR_CREATED", async (tx) => {
      const data = await tx.academicYear.create({
        data: { name, startsOn, endsOn },
      });
      return { id: data.id, data, details: { name } };
    });
  }
  @Post("classes") async schoolClass(
    @Req() req: Request,
    @Body() body: unknown,
  ) {
    const u = await admin(req),
      b = fields(body, ["yearId", "name", "grade", "language", "maxStudents", "roomId", "homeroomTeacherId"]);
    const yearId = text(b.yearId),
      name = text(b.name, 30).toUpperCase();
    if (
      typeof b.grade !== "number" ||
      !Number.isInteger(b.grade) ||
      b.grade < 0 ||
      b.grade > 11
    )
      throw new BadRequestException("Sinf bosqichi 0–11 oralig‘ida bo‘lsin");
    const grade = b.grade;
    if (b.language !== undefined && !["uz", "ru", "en"].includes(String(b.language)))
      throw new BadRequestException("Ta’lim tilini tanlang");
    if (b.maxStudents !== undefined && b.maxStudents !== null && (typeof b.maxStudents !== "number" || !Number.isInteger(b.maxStudents) || b.maxStudents < 1 || b.maxStudents > 60))
      throw new BadRequestException("O‘quvchi soni 1–60");
    const extra = {
      language: (b.language as string | undefined) ?? "uz",
      maxStudents: (b.maxStudents as number | null | undefined) ?? null,
      roomId: b.roomId ? text(b.roomId) : null,
      homeroomTeacherId: b.homeroomTeacherId ? text(b.homeroomTeacherId) : null,
    };
    return write(u.id, "CLASS_CREATED", async (tx) => {
      if (extra.homeroomTeacherId && !(await tx.user.findFirst({ where: { id: extra.homeroomTeacherId, role: "TEACHER", active: true } })))
        throw new BadRequestException("Faol o‘qituvchini tanlang");
      const data = await tx.schoolClass.create({
        data: { yearId, name, grade, ...extra },
      });
      return { id: data.id, data, details: { yearId, name, grade } };
    });
  }
  @Post("subjects") async subject(@Req() req: Request, @Body() body: unknown) {
    const u = await admin(req),
      b = fields(body, ["name"]),
      name = text(b.name, 80);
    return write(u.id, "SUBJECT_CREATED", async (tx) => {
      const data = await tx.subject.create({ data: { name } });
      return { id: data.id, data, details: { name } };
    });
  }
  @Post("enrollments") async enroll(
    @Req() req: Request,
    @Body() body: unknown,
  ) {
    const u = await admin(req),
      b = fields(body, ["classId", "code", "fullName", "mode", "startsOn"]);
    const classId = text(b.classId),
      code = text(b.code, 30).toUpperCase();
    if (
      !/^[A-Z0-9-]+$/.test(code) ||
      !["NEW", "EXISTING"].includes(String(b.mode)) ||
      typeof b.mode !== "string"
    )
      throw new BadRequestException(
        "Kod faqat lotin harflari, raqam va tirelardan iborat bo‘lsin; rejimni tanlang",
      );
    const fullName = b.mode === "NEW" ? text(b.fullName) : undefined;
    if (b.mode === "EXISTING" && b.fullName !== undefined)
      throw new BadRequestException("Mavjud o‘quvchi uchun ism yuborilmaydi");
    return write(u.id, "STUDENT_ENROLLED", async (tx) => {
      const schoolClass = await tx.schoolClass.findUnique({
        where: { id: classId },
        include: { year: true },
      });
      if (!schoolClass) throw new NotFoundException("Sinf topilmadi");
      const student = fullName
        ? await tx.student.create({ data: { code, fullName } })
        : await tx.student.findUnique({ where: { code } });
      if (!student) throw new NotFoundException("Bu kodli o‘quvchi topilmadi");
      const startsOn = b.startsOn
        ? date(b.startsOn)
        : schoolClass.year.startsOn;
      if (
        startsOn < schoolClass.year.startsOn ||
        startsOn > schoolClass.year.endsOn
      )
        throw new BadRequestException("Sana o‘quv yiliga mos emas");
      if (
        await tx.enrollment.findFirst({
          where: {
            studentId: student.id,
            yearId: schoolClass.yearId,
            OR: [{ endsOn: null }, { endsOn: { gte: startsOn } }],
          },
        })
      )
        throw new ConflictException("O‘quvchi shu davrda sinfga biriktirilgan");
      const data = await tx.enrollment.create({
        data: {
          studentId: student.id,
          classId,
          yearId: schoolClass.yearId,
          startsOn,
          endsOn: schoolClass.year.endsOn,
        },
        include: { student: true },
      });
      return {
        id: data.id,
        data,
        details: { studentId: student.id, classId, yearId: schoolClass.yearId },
      };
    });
  }
}
