import {
  Controller,
  Get,
  Post,
  Req,
  Body,
  Param,
  Query,
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from "@nestjs/common";
import type { Request } from "express";
import { Prisma } from "@prisma/client";
import { current, current as currentUser, phoneNumber } from "./auth";
import { admin, fields, text, date } from "./academics";
import { db } from "./database";
import { enrolledOn, today } from "./school-date";
import { lockSchedule } from "./schedule-lock";

type Tx = Prisma.TransactionClient;
const PAGE = 25;

export async function staff(req: Request) {
  const u = await current(req);
  if (!["ADMIN", "TEACHER"].includes(u.role)) throw new ForbiddenException();
  return u;
}
export function pageOf(v: unknown) {
  if (v === undefined || v === "") return 1;
  if (typeof v !== "string" || !/^\d{1,6}$/.test(v) || Number(v) < 1)
    throw new BadRequestException("Sahifa noto‘g‘ri");
  return Number(v);
}
export function optText(v: unknown, max = 100) {
  if (v === undefined || v === null || (typeof v === "string" && !v.trim())) return null;
  return text(v, max);
}
function optInt(v: unknown, min: number, max: number, label: string) {
  if (v === undefined || v === null || v === "") return null;
  if (typeof v !== "number" || !Number.isInteger(v) || v < min || v > max)
    throw new BadRequestException(`${label} ${min}–${max} oralig‘ida bo‘lsin`);
  return v;
}
function bool(v: unknown, label: string) {
  if (typeof v !== "boolean") throw new BadRequestException(`${label} noto‘g‘ri`);
  return v;
}
function minute(v: unknown) {
  if (typeof v !== "string" || !/^([01]\d|2[0-3]):[0-5]\d$/.test(v))
    throw new BadRequestException("Vaqt HH:mm formatida bo‘lsin");
  const [h, m] = v.split(":").map(Number);
  return h * 60 + m;
}
const LANGS = ["uz", "ru", "en"];
function lang(v: unknown) {
  if (v === undefined || v === null || v === "") return "uz";
  if (typeof v !== "string" || !LANGS.includes(v)) throw new BadRequestException("Ta’lim tilini tanlang");
  return v;
}
function color(v: unknown) {
  if (v === undefined) return undefined;
  if (typeof v !== "string" || !/^#[0-9a-fA-F]{6}$/.test(v)) throw new BadRequestException("Rang #RRGGBB formatida bo‘lsin");
  return v.toUpperCase();
}
async function audit(tx: Tx, actorId: string, action: string, entityId: string, details: Prisma.InputJsonObject) {
  await tx.academicAudit.create({ data: { actorId, action, entityId, details } });
}
function known<T>(fn: () => Promise<T>) {
  return fn().catch((e) => {
    if (e instanceof Prisma.PrismaClientKnownRequestError) {
      if (e.code === "P2002") throw new ConflictException("Bunday yozuv allaqachon mavjud");
      if (e.code === "P2003") throw new BadRequestException("Bog‘langan yozuv topilmadi");
      if (e.code === "P2025") throw new NotFoundException("Yozuv topilmadi");
    }
    throw e;
  });
}

export async function maxMark(tx: Tx | typeof db = db) {
  const s = await tx.setting.findUnique({ where: { key: "maxMark" } });
  return typeof s?.value === "number" ? s.value : 5;
}

/* ───────────── School setup: rooms, lesson periods, settings, class & subject edits ───────────── */
@Controller("api/school")
export class SchoolController {
  @Get("rooms") async rooms(@Req() req: Request) {
    await staff(req);
    return db.room.findMany({
      where: { active: true },
      include: { _count: { select: { slots: { where: { active: true } }, classes: true } } },
      orderBy: [{ building: "asc" }, { name: "asc" }],
    });
  }
  @Post("rooms") async createRooms(@Req() req: Request, @Body() body: unknown) {
    const u = await admin(req),
      b = fields(body, ["name", "building", "capacity", "count"]);
    const building = optText(b.building, 60) ?? "",
      capacity = optInt(b.capacity, 1, 500, "Sig‘im");
    const count = optInt(b.count, 1, 200, "Xona soni");
    return known(() =>
      db.$transaction(async (tx) => {
        let names: string[];
        if (count) {
          const existing = await tx.room.findMany({ where: { building }, select: { name: true } });
          const top = Math.max(0, ...existing.map((r) => Number(r.name)).filter(Number.isFinite));
          names = Array.from({ length: count }, (_, i) => String(top + i + 1));
        } else names = [text(b.name, 40)];
        const created = [];
        for (const name of names)
          created.push(
            await tx.room.upsert({
              where: { building_name: { building, name } },
              create: { name, building, capacity },
              update: { active: true, capacity },
            }),
          );
        await audit(tx, u.id, "ROOMS_CREATED", created[0].id, { building, names });
        return created;
      }),
    );
  }
  @Post("rooms/:id/update") async updateRoom(@Req() req: Request, @Param("id") id: string, @Body() body: unknown) {
    const u = await admin(req),
      b = fields(body, ["name", "building", "capacity"]);
    const data = { name: text(b.name, 40), building: optText(b.building, 60) ?? "", capacity: optInt(b.capacity, 1, 500, "Sig‘im") };
    return known(() =>
      db.$transaction(async (tx) => {
        const r = await tx.room.update({ where: { id }, data });
        await audit(tx, u.id, "ROOM_UPDATED", id, data);
        return r;
      }),
    );
  }
  @Post("rooms/:id/delete") async deleteRoom(@Req() req: Request, @Param("id") id: string) {
    const u = await admin(req);
    return db.$transaction(async (tx) => {
      await lockSchedule(tx);
      if (await tx.timetableSlot.findFirst({ where: { roomId: id, active: true } }))
        throw new ConflictException("Xonada faol darslar bor. Avval jadvaldan olib tashlang");
      const r = await tx.room.updateMany({ where: { id, active: true }, data: { active: false } });
      if (!r.count) throw new NotFoundException();
      await tx.schoolClass.updateMany({ where: { roomId: id }, data: { roomId: null } });
      await audit(tx, u.id, "ROOM_ARCHIVED", id, {});
      return { ok: true };
    });
  }

  @Get("periods") async periods(@Req() req: Request) {
    await current(req);
    return db.lessonPeriod.findMany({ orderBy: { number: "asc" } });
  }
  @Post("periods") async setPeriods(@Req() req: Request, @Body() body: unknown) {
    const u = await admin(req),
      b = fields(body, ["periods"]);
    if (!Array.isArray(b.periods) || b.periods.length < 1 || b.periods.length > 14)
      throw new BadRequestException("1–14 ta dars soati kiriting");
    const rows = b.periods.map((raw, i) => {
      const r = fields(raw, ["startsAt", "endsAt"]);
      const startMinute = minute(r.startsAt),
        endMinute = minute(r.endsAt);
      if (endMinute <= startMinute) throw new BadRequestException(`${i + 1}-soat: tugash vaqti boshlanishdan keyin bo‘lsin`);
      return { number: i + 1, startMinute, endMinute };
    });
    rows.forEach((r, i) => {
      if (i && rows[i - 1].endMinute > r.startMinute) throw new BadRequestException(`${i + 1}-soat oldingi soat bilan kesishyapti`);
    });
    return db.$transaction(async (tx) => {
      await tx.lessonPeriod.deleteMany({});
      await tx.lessonPeriod.createMany({ data: rows });
      await audit(tx, u.id, "PERIODS_CONFIGURED", "periods", { count: rows.length });
      return tx.lessonPeriod.findMany({ orderBy: { number: "asc" } });
    });
  }

  @Get("settings") async settings(@Req() req: Request) {
    await current(req);
    return { maxMark: await maxMark() };
  }
  @Post("settings") async saveSettings(@Req() req: Request, @Body() body: unknown) {
    const u = await admin(req),
      b = fields(body, ["maxMark"]);
    if (b.maxMark !== 5 && b.maxMark !== 10 && b.maxMark !== 100) throw new BadRequestException("Maksimal baho 5, 10 yoki 100 bo‘lsin");
    return db.$transaction(async (tx) => {
      if (await tx.lessonMark.count({ where: { mark: { gt: b.maxMark as number } } }))
        throw new ConflictException("Jurnalda bu chegaradan katta baholar bor");
      await tx.setting.upsert({ where: { key: "maxMark" }, create: { key: "maxMark", value: b.maxMark as number }, update: { value: b.maxMark as number } });
      await audit(tx, u.id, "SETTINGS_SAVED", "maxMark", { maxMark: b.maxMark as number });
      return { maxMark: b.maxMark };
    });
  }

  @Post("classes/:id/update") async updateClass(@Req() req: Request, @Param("id") id: string, @Body() body: unknown) {
    const u = await admin(req),
      b = fields(body, ["name", "grade", "language", "maxStudents", "roomId", "homeroomTeacherId"]);
    const grade = optInt(b.grade, 0, 11, "Sinf darajasi");
    if (grade === null) throw new BadRequestException("Sinf darajasini tanlang");
    const data = {
      name: text(b.name, 30).toUpperCase(),
      grade,
      language: lang(b.language),
      maxStudents: optInt(b.maxStudents, 1, 60, "O‘quvchi soni"),
      roomId: optText(b.roomId),
      homeroomTeacherId: optText(b.homeroomTeacherId),
    };
    return known(() =>
      db.$transaction(async (tx) => {
        if (data.homeroomTeacherId && !(await tx.user.findFirst({ where: { id: data.homeroomTeacherId, role: "TEACHER", active: true } })))
          throw new BadRequestException("Sinf rahbari faol o‘qituvchi bo‘lsin");
        const c = await tx.schoolClass.update({ where: { id }, data: { ...data, revision: { increment: 1 } } });
        await audit(tx, u.id, "CLASS_UPDATED", id, data);
        return c;
      }),
    );
  }
  @Post("classes/:id/delete") async deleteClass(@Req() req: Request, @Param("id") id: string) {
    const u = await admin(req);
    return db.$transaction(async (tx) => {
      await lockSchedule(tx);
      if ((await tx.enrollment.count({ where: { classId: id } })) || (await tx.teachingAssignment.count({ where: { classId: id } })))
        throw new ConflictException("Sinfda o‘quvchi yoki darslar bor — o‘chirib bo‘lmaydi");
      await tx.studyGroupClass.deleteMany({ where: { classId: id } });
      await known(() => tx.schoolClass.delete({ where: { id } }));
      await audit(tx, u.id, "CLASS_DELETED", id, {});
      return { ok: true };
    });
  }

  @Get("subjects") async subjects(@Req() req: Request) {
    await staff(req);
    return db.subject.findMany({
      include: { _count: { select: { assignments: { where: { active: true } }, checklistItems: { where: { active: true } } } } },
      orderBy: { name: "asc" },
    });
  }
  @Post("subjects") async createSubject(@Req() req: Request, @Body() body: unknown) {
    const u = await admin(req),
      b = fields(body, ["name", "color", "active", "seasonal"]);
    const data = {
      name: text(b.name, 80),
      color: color(b.color) ?? "#2563EB",
      active: b.active === undefined ? true : bool(b.active, "Holat"),
      seasonal: b.seasonal === undefined ? true : bool(b.seasonal, "Mavsumiy baholash"),
    };
    return known(() =>
      db.$transaction(async (tx) => {
        const s = await tx.subject.create({ data });
        await audit(tx, u.id, "SUBJECT_CREATED", s.id, data);
        return s;
      }),
    );
  }
  @Post("subjects/:id/update") async updateSubject(@Req() req: Request, @Param("id") id: string, @Body() body: unknown) {
    const u = await admin(req),
      b = fields(body, ["name", "color", "active", "seasonal"]);
    const data = { name: text(b.name, 80), color: color(b.color), active: bool(b.active, "Holat"), seasonal: bool(b.seasonal, "Mavsumiy baholash") };
    return known(() =>
      db.$transaction(async (tx) => {
        const s = await tx.subject.update({ where: { id }, data });
        await audit(tx, u.id, "SUBJECT_UPDATED", id, { ...data, color: data.color ?? null });
        return s;
      }),
    );
  }
  @Post("subjects/:id/delete") async deleteSubject(@Req() req: Request, @Param("id") id: string) {
    const u = await admin(req);
    return db.$transaction(async (tx) => {
      if ((await tx.teachingAssignment.count({ where: { subjectId: id } })) || (await tx.certificate.count({ where: { subjectId: id } })))
        throw new ConflictException("Fan darslarda ishlatilgan — o‘chirish o‘rniga nofaol qiling");
      await tx.studyGroup.updateMany({ where: { subjectId: id }, data: { active: false } });
      await known(() => tx.subject.delete({ where: { id } }));
      await audit(tx, u.id, "SUBJECT_DELETED", id, {});
      return { ok: true };
    });
  }
}

/* ───────────── Students registry ───────────── */
const studentFields = ["fullName", "gender", "birthDate", "phone", "address", "language", "note"] as const;
function studentData(b: Record<string, unknown>) {
  if (b.gender !== undefined && b.gender !== null && b.gender !== "M" && b.gender !== "F") throw new BadRequestException("Jinsni tanlang");
  return {
    fullName: text(b.fullName, 120),
    gender: (b.gender as string | null | undefined) ?? null,
    birthDate: b.birthDate ? date(b.birthDate) : null,
    phone: b.phone ? phoneNumber(b.phone) : null,
    address: optText(b.address, 300) ?? "",
    language: lang(b.language),
    note: optText(b.note, 1000) ?? "",
  };
}
function guardianRows(v: unknown) {
  if (v === undefined) return [];
  if (!Array.isArray(v) || v.length > 6) throw new BadRequestException("Yaqinlar ro‘yxati noto‘g‘ri");
  return v.map((raw) => {
    const g = fields(raw, ["fullName", "phone", "relation", "email"]);
    return guardianData(g);
  });
}
const RELATIONS = ["FATHER", "MOTHER", "GUARDIAN", "BROTHER", "SISTER", "GRANDPARENT", "OTHER", "PARENT"];
function guardianData(g: Record<string, unknown>) {
  if (g.relation !== undefined && (typeof g.relation !== "string" || !RELATIONS.includes(g.relation)))
    throw new BadRequestException("Qarindoshlikni tanlang");
  const email = optText(g.email, 254);
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new BadRequestException("Email noto‘g‘ri");
  return { fullName: text(g.fullName, 120), phone: phoneNumber(g.phone), relation: (g.relation as string) ?? "PARENT", email: email?.toLowerCase() ?? null };
}
async function newCode(tx: Tx) {
  const year = new Date().getFullYear() % 100;
  const prefix = `E${year}`;
  const last = await tx.student.findFirst({ where: { code: { startsWith: prefix } }, orderBy: { code: "desc" }, select: { code: true } });
  const n = last ? Number(last.code.slice(prefix.length)) + 1 : 1;
  return prefix + String(Number.isFinite(n) ? n : Date.now() % 100000).padStart(5, "0");
}
async function linkGuardian(tx: Tx, studentId: string, g: ReturnType<typeof guardianData>) {
  const existing = await tx.guardian.findFirst({ where: { phone: g.phone, fullName: g.fullName } });
  const guardian = existing ?? (await tx.guardian.create({ data: g }));
  await tx.guardianStudent.upsert({
    where: { guardianId_studentId: { guardianId: guardian.id, studentId } },
    create: { guardianId: guardian.id, studentId },
    update: {},
  });
  return guardian;
}

@Controller("api/students")
export class StudentsController {
  @Get() async list(
    @Req() req: Request,
    @Query("q") q: unknown,
    @Query("status") status: unknown,
    @Query("classId") classId: unknown,
    @Query("grade") grade: unknown,
    @Query("page") page: unknown,
  ) {
    // Finance staff search students to take payments and draw up contracts.
    const viewer = await currentUser(req);
    if (!["ADMIN", "TEACHER", "FINANCE"].includes(viewer.role)) throw new ForbiddenException();
    const n = pageOf(page),
      on = date(today()),
      search = optText(q, 100);
    if (status !== undefined && !["active", "archived", "noclass"].includes(String(status))) throw new BadRequestException();
    const current = enrolledOn(on);
    // A teacher sees only the pupils of classes they teach or lead, never the whole school's contacts.
    const own: Prisma.StudentWhereInput =
      viewer.role === "TEACHER"
        ? {
            enrollments: {
              some: {
                ...current,
                schoolClass: { OR: [{ homeroomTeacherId: viewer.id }, { assignments: { some: { teacherId: viewer.id, active: true } } }] },
              },
            },
          }
        : {};
    const where: Prisma.StudentWhereInput = {
      AND: [own],
      archivedAt: status === "archived" ? { not: null } : null,
      ...(status === "noclass" ? { enrollments: { none: current } } : {}),
      ...(classId ? { enrollments: { some: { ...current, classId: text(classId) } } } : {}),
      ...(grade ? { enrollments: { some: { ...current, schoolClass: { grade: Number(grade) } } } } : {}),
      ...(search
        ? {
            OR: [
              { fullName: { contains: search, mode: "insensitive" } },
              { code: { contains: search, mode: "insensitive" } },
              { phone: { contains: search } },
              { guardians: { some: { guardian: { phone: { contains: search } } } } },
            ],
          }
        : {}),
    };
    const [items, total, counts] = await db.$transaction([
      db.student.findMany({
        where,
        select: {
          id: true,
          code: true,
          fullName: true,
          gender: true,
          birthDate: true,
          phone: true,
          language: true,
          archivedAt: true,
          archiveReason: true,
          createdAt: true,
          enrollments: {
            orderBy: { startsOn: "desc" },
            take: 1,
            select: {
              id: true,
              startsOn: true,
              endsOn: true,
              schoolClass: { select: { id: true, name: true, grade: true, homeroomTeacher: { select: { name: true } } } },
            },
          },
          guardians: { select: { guardian: { select: { id: true, fullName: true, phone: true, relation: true } } } },
        },
        orderBy: status === "archived" ? [{ archivedAt: "desc" }, { id: "asc" }] : [{ fullName: "asc" }, { id: "asc" }],
        skip: (n - 1) * PAGE,
        take: PAGE,
      }),
      db.student.count({ where }),
      db.student.groupBy({ by: ["archivedAt"], _count: true, orderBy: { archivedAt: "asc" } }),
    ]);
    const noClass = await db.student.count({ where: { archivedAt: null, enrollments: { none: current } } });
    const archived = counts.filter((c) => c.archivedAt).reduce((a, c) => a + (c._count as number), 0);
    const all = counts.reduce((a, c) => a + (c._count as number), 0);
    return {
      items: items.map(({ enrollments, guardians, ...s }) => {
        const e = enrollments[0];
        const active = e && (!e.startsOn || e.startsOn <= on) && (!e.endsOn || e.endsOn >= on);
        return { ...s, currentClass: active ? e.schoolClass : null, lastClass: e?.schoolClass ?? null, guardians: guardians.map((g) => g.guardian) };
      }),
      total,
      page: n,
      pageSize: PAGE,
      counts: { active: all - archived, archived, noClass },
    };
  }

  @Post() async create(@Req() req: Request, @Body() body: unknown) {
    const u = await admin(req),
      b = fields(body, [...studentFields, "classId", "startsOn", "guardians", "code"]);
    const data = studentData(b),
      guardians = guardianRows(b.guardians),
      classId = optText(b.classId);
    const code = optText(b.code, 30)?.toUpperCase();
    if (code && !/^[A-Z0-9-]+$/.test(code)) throw new BadRequestException("Kod faqat lotin harflari, raqam va tire");
    return known(() =>
      db.$transaction(async (tx) => {
        await lockSchedule(tx);
        const student = await tx.student.create({ data: { ...data, code: code ?? (await newCode(tx)) } });
        for (const g of guardians) await linkGuardian(tx, student.id, g);
        if (classId) {
          const c = await tx.schoolClass.findUnique({ where: { id: classId }, include: { year: true, _count: { select: { enrollments: { where: enrolledOn(date(today())) } } } } });
          if (!c) throw new NotFoundException("Sinf topilmadi");
          if (c.maxStudents && c._count.enrollments >= c.maxStudents) throw new ConflictException("Sinf to‘lgan");
          const startsOn = b.startsOn ? date(b.startsOn) : new Date(Math.max(c.year.startsOn.getTime(), date(today()).getTime()));
          if (startsOn < c.year.startsOn || startsOn > c.year.endsOn) throw new BadRequestException("Sana o‘quv yiliga mos emas");
          await tx.enrollment.create({ data: { studentId: student.id, classId, yearId: c.yearId, startsOn, endsOn: c.year.endsOn } });
        }
        await audit(tx, u.id, "STUDENT_CREATED", student.id, { code: student.code, classId, guardians: guardians.length });
        return student;
      }),
    );
  }

  @Get(":id") async profile(@Req() req: Request, @Param("id") id: string) {
    await staff(req);
    const s = await db.student.findUnique({
      where: { id },
      include: {
        enrollments: {
          orderBy: { startsOn: "desc" },
          include: { schoolClass: { select: { id: true, name: true, grade: true, homeroomTeacher: { select: { name: true } } } }, year: { select: { id: true, name: true } } },
        },
        guardians: { include: { guardian: true } },
        groupMemberships: { include: { group: { select: { id: true, name: true, level: true, subject: { select: { name: true } } } } } },
        certificates: { include: { subject: { select: { name: true } }, type: { select: { name: true } } }, orderBy: { issuedOn: "desc" } },
      },
    });
    if (!s) throw new NotFoundException();
    const enrollmentIds = s.enrollments.map((e) => e.id);
    const [att, marks, recent] = await db.$transaction([
      db.attendance.groupBy({ by: ["status"], where: { enrollmentId: { in: enrollmentIds } }, _count: true, orderBy: { status: "asc" } }),
      db.lessonMark.aggregate({ where: { studentId: id }, _avg: { mark: true }, _count: true }),
      db.lessonMark.findMany({
        where: { studentId: id },
        orderBy: { lesson: { lessonDate: "desc" } },
        take: 30,
        select: {
          id: true,
          mark: true,
          comment: true,
          lesson: { select: { lessonDate: true, topic: true, slot: { select: { assignment: { select: { subject: { select: { name: true, color: true } }, teacher: { select: { name: true } } } } } } } },
        },
      }),
    ]);
    const attendance = Object.fromEntries(att.map((a) => [a.status, a._count as number]));
    return {
      ...s,
      guardians: s.guardians.map((g) => g.guardian),
      groups: s.groupMemberships.map((m) => m.group),
      stats: { attendance, marksCount: marks._count, averageMark: marks._avg.mark, maxMark: await maxMark() },
      recentMarks: recent.map((m) => ({
        id: m.id,
        mark: m.mark,
        comment: m.comment,
        date: m.lesson.lessonDate,
        topic: m.lesson.topic,
        subject: m.lesson.slot.assignment.subject,
        teacher: m.lesson.slot.assignment.teacher.name,
      })),
    };
  }

  @Post(":id/update") async update(@Req() req: Request, @Param("id") id: string, @Body() body: unknown) {
    const u = await admin(req),
      b = fields(body, [...studentFields]);
    const data = studentData(b);
    return known(() =>
      db.$transaction(async (tx) => {
        const s = await tx.student.update({ where: { id }, data });
        await audit(tx, u.id, "STUDENT_UPDATED", id, { fullName: data.fullName });
        return s;
      }),
    );
  }

  @Post(":id/archive") async archive(@Req() req: Request, @Param("id") id: string, @Body() body: unknown) {
    const u = await admin(req),
      b = fields(body, ["reason", "on"]);
    const reason = text(b.reason, 300),
      on = b.on ? date(b.on) : date(today());
    return db.$transaction(async (tx) => {
      await lockSchedule(tx);
      const s = await tx.student.findUnique({ where: { id } });
      if (!s) throw new NotFoundException();
      if (s.archivedAt) throw new ConflictException("O‘quvchi allaqachon arxivda");
      const open = await tx.enrollment.findMany({ where: { studentId: id, OR: [{ endsOn: null }, { endsOn: { gte: on } }] } });
      for (const e of open) {
        if (e.startsOn && e.startsOn > on) await tx.enrollment.delete({ where: { id: e.id } }).catch(() => {
          throw new ConflictException("Kelajakdagi a’zolikda davomat bor");
        });
        else await tx.enrollment.update({ where: { id: e.id }, data: { endsOn: on } });
      }
      await tx.studyGroupMember.deleteMany({ where: { studentId: id } });
      const result = await tx.student.update({ where: { id }, data: { archivedAt: new Date(), archiveReason: reason } });
      await audit(tx, u.id, "STUDENT_ARCHIVED", id, { reason, on: on.toISOString().slice(0, 10), closedEnrollments: open.length });
      return result;
    });
  }

  @Post(":id/restore") async restore(@Req() req: Request, @Param("id") id: string) {
    const u = await admin(req);
    return db.$transaction(async (tx) => {
      const r = await tx.student.updateMany({ where: { id, archivedAt: { not: null } }, data: { archivedAt: null, archiveReason: null } });
      if (!r.count) throw new ConflictException("O‘quvchi arxivda emas");
      await audit(tx, u.id, "STUDENT_RESTORED", id, {});
      return { ok: true };
    });
  }

  @Post(":id/guardians") async addGuardian(@Req() req: Request, @Param("id") id: string, @Body() body: unknown) {
    const u = await admin(req),
      g = guardianData(fields(body, ["fullName", "phone", "relation", "email"]));
    return known(() =>
      db.$transaction(async (tx) => {
        if (!(await tx.student.findUnique({ where: { id } }))) throw new NotFoundException();
        const guardian = await linkGuardian(tx, id, g);
        await audit(tx, u.id, "GUARDIAN_LINKED", guardian.id, { studentId: id });
        return guardian;
      }),
    );
  }
}

/* ───────────── Guardians (Ota-onalar) ───────────── */
@Controller("api/guardians")
export class GuardiansController {
  @Get() async list(@Req() req: Request, @Query("q") q: unknown, @Query("classId") classId: unknown, @Query("relation") relation: unknown, @Query("page") page: unknown) {
    await staff(req);
    const n = pageOf(page),
      search = optText(q, 100),
      on = date(today());
    const where: Prisma.GuardianWhereInput = {
      ...(search ? { OR: [{ fullName: { contains: search, mode: "insensitive" } }, { phone: { contains: search } }, { students: { some: { student: { fullName: { contains: search, mode: "insensitive" } } } } }] } : {}),
      ...(relation ? { relation: text(relation, 20) } : {}),
      ...(classId ? { students: { some: { student: { enrollments: { some: { classId: text(classId), ...enrolledOn(on) } } } } } } : {}),
    };
    const [items, total] = await db.$transaction([
      db.guardian.findMany({
        where,
        include: {
          students: {
            select: {
              student: {
                select: { id: true, fullName: true, archivedAt: true, enrollments: { where: enrolledOn(on), take: 1, select: { schoolClass: { select: { name: true } } } } },
              },
            },
          },
        },
        orderBy: [{ fullName: "asc" }, { id: "asc" }],
        skip: (n - 1) * PAGE,
        take: PAGE,
      }),
      db.guardian.count({ where }),
    ]);
    const phones = items.map((g) => g.phone);
    const accounts = await db.user.findMany({ where: { phone: { in: phones }, role: "PARENT" }, select: { phone: true, reviewStatus: true } });
    return {
      items: items.map((g) => ({
        ...g,
        account: accounts.find((a) => a.phone === g.phone)?.reviewStatus ?? null,
        students: g.students.map((s) => ({ id: s.student.id, fullName: s.student.fullName, archived: !!s.student.archivedAt, className: s.student.enrollments[0]?.schoolClass.name ?? null })),
      })),
      total,
      page: n,
      pageSize: PAGE,
    };
  }
  @Post() async create(@Req() req: Request, @Body() body: unknown) {
    const u = await admin(req),
      b = fields(body, ["fullName", "phone", "relation", "email", "studentIds"]);
    const data = guardianData(b),
      ids = studentIds(b.studentIds);
    return known(() =>
      db.$transaction(async (tx) => {
        const g = await tx.guardian.create({ data });
        if (ids.length) await tx.guardianStudent.createMany({ data: ids.map((studentId) => ({ guardianId: g.id, studentId })) });
        await audit(tx, u.id, "GUARDIAN_CREATED", g.id, { students: ids });
        return g;
      }),
    );
  }
  @Post(":id/update") async update(@Req() req: Request, @Param("id") id: string, @Body() body: unknown) {
    const u = await admin(req),
      b = fields(body, ["fullName", "phone", "relation", "email", "studentIds"]);
    const data = guardianData(b),
      ids = studentIds(b.studentIds);
    return known(() =>
      db.$transaction(async (tx) => {
        const g = await tx.guardian.update({ where: { id }, data });
        await tx.guardianStudent.deleteMany({ where: { guardianId: id } });
        if (ids.length) await tx.guardianStudent.createMany({ data: ids.map((studentId) => ({ guardianId: id, studentId })) });
        await audit(tx, u.id, "GUARDIAN_UPDATED", id, { students: ids });
        return g;
      }),
    );
  }
  @Post(":id/delete") async remove(@Req() req: Request, @Param("id") id: string) {
    const u = await admin(req);
    return known(() =>
      db.$transaction(async (tx) => {
        await tx.guardian.delete({ where: { id } });
        await audit(tx, u.id, "GUARDIAN_DELETED", id, {});
        return { ok: true };
      }),
    );
  }
}
function studentIds(v: unknown) {
  if (v === undefined) return [];
  if (!Array.isArray(v) || v.length > 10 || v.some((x) => typeof x !== "string")) throw new BadRequestException("Farzandlar ro‘yxati noto‘g‘ri");
  return [...new Set(v as string[])];
}

/* ───────────── Certificates ───────────── */
@Controller("api/certificates")
export class CertificatesController {
  @Get() async list(@Req() req: Request, @Query("q") q: unknown, @Query("page") page: unknown) {
    await staff(req);
    const n = pageOf(page),
      search = optText(q, 100);
    const where: Prisma.CertificateWhereInput = search
      ? { OR: [{ student: { fullName: { contains: search, mode: "insensitive" } } }, { number: { contains: search, mode: "insensitive" } }, { type: { name: { contains: search, mode: "insensitive" } } }] }
      : {};
    const [items, total] = await db.$transaction([
      db.certificate.findMany({
        where,
        include: { student: { select: { id: true, fullName: true } }, subject: { select: { id: true, name: true } }, type: { select: { id: true, name: true } }, teacher: { select: { id: true, name: true } } },
        orderBy: [{ issuedOn: "desc" }, { id: "asc" }],
        skip: (n - 1) * PAGE,
        take: PAGE,
      }),
      db.certificate.count({ where }),
    ]);
    return { items, total, page: n, pageSize: PAGE };
  }
  @Post() async create(@Req() req: Request, @Body() body: unknown) {
    const u = await staff(req),
      b = fields(body, ["studentId", "subjectId", "typeId", "number", "score", "issuedOn", "expiresOn", "teacherId", "comment", "fileUrl"]);
    if (b.score !== undefined && b.score !== null && (typeof b.score !== "number" || !Number.isFinite(b.score) || b.score < 0 || b.score > 10000))
      throw new BadRequestException("Ball noto‘g‘ri");
    const fileUrl = optText(b.fileUrl, 500) ?? "";
    if (fileUrl && !/^https?:\/\//.test(fileUrl)) throw new BadRequestException("Fayl havolasi http(s) bilan boshlansin");
    const data = {
      studentId: text(b.studentId),
      subjectId: text(b.subjectId),
      typeId: text(b.typeId),
      number: optText(b.number, 60) ?? "",
      score: (b.score as number | null | undefined) ?? null,
      issuedOn: date(b.issuedOn),
      expiresOn: date(b.expiresOn),
      teacherId: optText(b.teacherId),
      comment: optText(b.comment, 500) ?? "",
      fileUrl,
    };
    if (data.expiresOn < data.issuedOn) throw new BadRequestException("Amal qilish muddati berilgan sanadan keyin bo‘lsin");
    return known(() =>
      db.$transaction(async (tx) => {
        const c = await tx.certificate.create({ data });
        await audit(tx, u.id, "CERTIFICATE_CREATED", c.id, { studentId: data.studentId, typeId: data.typeId });
        return c;
      }),
    );
  }
  @Post(":id/delete") async remove(@Req() req: Request, @Param("id") id: string) {
    const u = await admin(req);
    return known(() =>
      db.$transaction(async (tx) => {
        await tx.certificate.delete({ where: { id } });
        await audit(tx, u.id, "CERTIFICATE_DELETED", id, {});
        return { ok: true };
      }),
    );
  }
  @Get("types") async types(@Req() req: Request) {
    await staff(req);
    return db.certificateType.findMany({ orderBy: { name: "asc" } });
  }
  @Post("types") async createType(@Req() req: Request, @Body() body: unknown) {
    const u = await admin(req),
      b = fields(body, ["name", "isSat"]);
    const data = { name: text(b.name, 60), isSat: b.isSat === undefined ? false : bool(b.isSat, "SAT") };
    return known(() =>
      db.$transaction(async (tx) => {
        const t = await tx.certificateType.create({ data });
        await audit(tx, u.id, "CERTIFICATE_TYPE_CREATED", t.id, data);
        return t;
      }),
    );
  }
}
