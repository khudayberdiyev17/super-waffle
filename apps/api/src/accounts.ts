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
import { Prisma, ReviewStatus } from "@prisma/client";
import type { Request } from "express";
import { current, phoneNumber } from "./auth";
import { hash } from "./password";
import { isBoss } from "./permissions";
import { db } from "./database";
async function admin(req: Request) {
  const user = await current(req);
  if (user.role !== "ADMIN") throw new ForbiddenException();
  return user;
}
function pageNumber(page: unknown) {
  if (page === undefined) return 0;
  if (typeof page !== "string" || !/^\d{1,6}$/.test(page) || Number(page) < 1)
    throw new BadRequestException("Sahifa noto‘g‘ri");
  return Number(page) - 1;
}
const publicFields = {
  id: true,
  name: true,
  phone: true,
  role: true,
  reviewStatus: true,
  createdAt: true,
} as const;
@Controller("api/admin/accounts")
export class AccountsController {
  @Get() async list(
    @Req() req: Request,
    @Query("status") status: unknown,
    @Query("page") page: unknown,
  ) {
    await admin(req);
    const offset = pageNumber(page);
    if (
      typeof status !== "string" ||
      !["PENDING", "APPROVED", "REJECTED"].includes(status)
    )
      throw new BadRequestException("Holatni tanlang");
    const where = {
      role: { in: ["PARENT", "STUDENT"] as ("PARENT" | "STUDENT")[] },
      active: true,
      reviewStatus: status as ReviewStatus,
    };
    const [items, total] = await db.$transaction([
      db.user.findMany({
        where,
        select: publicFields,
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
        skip: offset * 20,
        take: 20,
      }),
      db.user.count({ where }),
    ]);
    return { items, total, page: offset + 1, pageSize: 20 };
  }
  @Get("history") async history(
    @Req() req: Request,
    @Query("page") page: unknown,
  ) {
    await admin(req);
    const offset = pageNumber(page);
    const [items, total] = await db.$transaction([
      db.accountReview.findMany({
        select: {
          id: true,
          decision: true,
          reason: true,
          createdAt: true,
          actor: { select: { id: true, name: true } },
          target: { select: { id: true, name: true, phone: true, role: true } },
        },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        skip: offset * 20,
        take: 20,
      }),
      db.accountReview.count(),
    ]);
    return { items, total, page: offset + 1, pageSize: 20 };
  }
  @Post(":id/review") async review(
    @Req() req: Request,
    @Param("id") id: string,
    @Body() body: unknown,
  ) {
    const actor = await admin(req);
    if (!body || typeof body !== "object" || Array.isArray(body))
      throw new BadRequestException();
    const b = body as Record<string, unknown>;
    if (
      Object.keys(b).some((k) => !["decision", "reason"].includes(k)) ||
      typeof b.decision !== "string" ||
      !["APPROVED", "REJECTED"].includes(b.decision) ||
      typeof b.reason !== "string" ||
      b.reason.trim().length < 5 ||
      b.reason.trim().length > 500
    )
      throw new BadRequestException("Qaror va 5–500 belgili izoh kiriting");
    const decision = b.decision as "APPROVED" | "REJECTED",
      reason = b.reason.trim();
    return db.$transaction(async (tx) => {
      // Compare-and-set prevents two administrators from reviewing the same pending account.
      const changed = await tx.user.updateMany({
        where: {
          id,
          role: { in: ["PARENT", "STUDENT"] },
          active: true,
          reviewStatus: "PENDING",
        },
        data: { reviewStatus: decision },
      });
      if (changed.count !== 1)
        throw new ConflictException(
          "Akkaunt allaqachon ko‘rib chiqilgan yoki ko‘rib chiqish uchun mavjud emas. Ro‘yxatni yangilang.",
        );
      await tx.accountReview.create({
        data: { actorId: actor.id, targetId: id, decision, reason },
      });
      return tx.user.findUniqueOrThrow({ where: { id }, select: publicFields });
    });
  }
}

/* ───────────── Admin-managed accounts (phone + password for every role) ───────────── */
const ROLES = ["ADMIN", "TEACHER", "FINANCE", "PARENT", "STUDENT"] as const;
type AccountRole = (typeof ROLES)[number];
const userFields = {
  id: true,
  name: true,
  phone: true,
  role: true,
  active: true,
  reviewStatus: true,
  createdAt: true,
  studentLinks: { select: { id: true, kind: true, student: { select: { id: true, code: true, fullName: true } } } },
  staffRole: { select: { id: true, name: true } },
} as const;
/** Staff accounts (administrators, accountants) can only be created or changed by the school owner. */
const PRIVILEGED = ["ADMIN", "FINANCE"];
function ownerOnly(actor: { role: string; staffRoleId: string | null }, targetRole: string) {
  if (PRIVILEGED.includes(targetRole) && !isBoss(actor)) throw new ForbiddenException("Xodim akkauntlarini faqat maktab rahbari boshqaradi");
}
async function target(tx: Prisma.TransactionClient | typeof db, actor: { role: string; staffRoleId: string | null }, id: string) {
  const u = await tx.user.findUnique({ where: { id }, select: { role: true } });
  if (!u) throw new BadRequestException("Akkaunt topilmadi");
  ownerOnly(actor, u.role);
  return u;
}
/** undefined: leave unchanged; null: full access; a string: an existing staff role id. */
async function staffRoleId(v: unknown) {
  if (v === undefined) return undefined;
  if (v === null || v === "") return null;
  if (typeof v !== "string" || !(await db.staffRole.findUnique({ where: { id: v }, select: { id: true } }))) throw new BadRequestException("Rol topilmadi");
  return v;
}
function body(raw: unknown, keys: string[]) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new BadRequestException();
  const b = raw as Record<string, unknown>;
  if (Object.keys(b).some((k) => !keys.includes(k))) throw new BadRequestException("Ruxsat etilmagan maydon");
  return b;
}
function personName(v: unknown) {
  if (typeof v !== "string" || v.trim().length < 2 || v.trim().length > 100) throw new BadRequestException("F.I.Sh. 2–100 belgi bo‘lsin");
  return v.trim();
}
function password(v: unknown) {
  if (typeof v !== "string" || v.length < 8 || v.length > 128) throw new BadRequestException("Parol 8–128 belgi bo‘lsin");
  return v;
}
function studentIds(v: unknown) {
  if (v === undefined) return [];
  if (!Array.isArray(v) || v.length > 20 || v.some((x) => typeof x !== "string")) throw new BadRequestException("O‘quvchilar ro‘yxati noto‘g‘ri");
  return [...new Set(v as string[])];
}
function taken(e: unknown): never {
  if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") throw new ConflictException("Bu telefon raqam bilan akkaunt allaqachon bor");
  throw e;
}
/** Link students to a family account; a student account may represent exactly one student. */
async function linkStudents(tx: Prisma.TransactionClient, userId: string, role: AccountRole, ids: string[]) {
  if (!ids.length) return;
  if (role !== "PARENT" && role !== "STUDENT") throw new BadRequestException("Faqat ota-ona va o‘quvchi akkaunti o‘quvchiga bog‘lanadi");
  if (role === "STUDENT" && ids.length > 1) throw new BadRequestException("O‘quvchi akkaunti bitta o‘quvchiga bog‘lanadi");
  const found = await tx.student.count({ where: { id: { in: ids } } });
  if (found !== ids.length) throw new BadRequestException("O‘quvchi topilmadi");
  if (role === "STUDENT") {
    const other = await tx.studentLink.findFirst({ where: { kind: "STUDENT", OR: [{ studentId: ids[0] }, { userId }] } });
    if (other) throw new ConflictException("Bu o‘quvchining akkaunti allaqachon bor");
  }
  await tx.studentLink.createMany({ data: ids.map((studentId) => ({ userId, studentId, kind: role })), skipDuplicates: true });
}

@Controller("api/admin/users")
export class UsersController {
  @Get() async list(@Req() req: Request, @Query("role") role: unknown, @Query("q") q: unknown, @Query("status") status: unknown, @Query("page") page: unknown) {
    await admin(req);
    const offset = pageNumber(page);
    if (role !== undefined && role !== "" && !ROLES.includes(role as AccountRole)) throw new BadRequestException("Rolni tanlang");
    const search = typeof q === "string" ? q.trim().slice(0, 80) : "";
    const digits = search.replace(/\D/g, "");
    const where: Prisma.UserWhereInput = {
      ...(role ? { role: role as AccountRole } : {}),
      ...(status === "inactive" ? { active: false } : status === "pending" ? { active: true, reviewStatus: "PENDING" } : { active: true }),
      ...(search ? { OR: [{ name: { contains: search, mode: "insensitive" } }, ...(digits.length >= 3 ? [{ phone: { contains: digits } }] : []), { studentLinks: { some: { student: { fullName: { contains: search, mode: "insensitive" } } } } }] } : {}),
    };
    const [items, total, counts] = await db.$transaction([
      db.user.findMany({ where, select: userFields, orderBy: [{ createdAt: "desc" }, { id: "asc" }], skip: offset * 25, take: 25 }),
      db.user.count({ where }),
      db.user.groupBy({ by: ["role"], where: { active: true }, _count: true, orderBy: { role: "asc" } }),
    ]);
    return { items, total, page: offset + 1, pageSize: 25, counts: Object.fromEntries(counts.map((c) => [c.role, c._count as number])) };
  }

  @Post() async create(@Req() req: Request, @Body() raw: unknown) {
    const actor = await admin(req),
      b = body(raw, ["role", "name", "phone", "password", "studentIds", "staffRoleId"]);
    if (!ROLES.includes(b.role as AccountRole)) throw new BadRequestException("Rolni tanlang");
    ownerOnly(actor, b.role as string);
    const roleId = await staffRoleId(b.staffRoleId);
    if (roleId && b.role !== "ADMIN") throw new BadRequestException("Rol faqat ma’muriyat xodimiga biriktiriladi");
    const role = b.role as AccountRole,
      name = personName(b.name),
      phone = phoneNumber(b.phone),
      ids = studentIds(b.studentIds),
      passwordHash = await hash(password(b.password));
    try {
      return await db.$transaction(async (tx) => {
        const u = await tx.user.create({ data: { role, name, phone, passwordHash, reviewStatus: "APPROVED", staffRoleId: roleId ?? null } });
        await linkStudents(tx, u.id, role, ids);
        await tx.academicAudit.create({ data: { actorId: actor.id, action: "ACCOUNT_CREATED", entityId: u.id, details: { role, students: ids, staffRoleId: roleId ?? null } } });
        return tx.user.findUniqueOrThrow({ where: { id: u.id }, select: userFields });
      });
    } catch (e) {
      taken(e);
    }
  }

  @Post(":id/update") async update(@Req() req: Request, @Param("id") id: string, @Body() raw: unknown) {
    const actor = await admin(req),
      b = body(raw, ["name", "phone", "staffRoleId"]);
    const roleId = await staffRoleId(b.staffRoleId);
    const data = { name: personName(b.name), phone: phoneNumber(b.phone), ...(roleId !== undefined ? { staffRoleId: roleId } : {}) };
    try {
      return await db.$transaction(async (tx) => {
        const t = await target(tx, actor, id);
        if (roleId !== undefined) {
          if (t.role !== "ADMIN") throw new BadRequestException("Rol faqat ma’muriyat xodimiga biriktiriladi");
          if (id === actor.id) throw new BadRequestException("O‘z rolingizni o‘zgartira olmaysiz");
        }
        const u = await tx.user.update({ where: { id }, data, select: userFields });
        // A changed role takes effect on the next request; sessions stay valid.
        await tx.academicAudit.create({ data: { actorId: actor.id, action: "ACCOUNT_UPDATED", entityId: id, details: roleId !== undefined ? { staffRoleId: roleId } : {} } });
        return u;
      });
    } catch (e) {
      taken(e);
    }
  }

  @Post(":id/password") async setPassword(@Req() req: Request, @Param("id") id: string, @Body() raw: unknown) {
    const actor = await admin(req),
      b = body(raw, ["password"]);
    const passwordHash = await hash(password(b.password));
    await target(db, actor, id);
    await db.$transaction(async (tx) => {
      await tx.user.update({ where: { id }, data: { passwordHash } });
      // Old sessions end so a leaked password stops working immediately.
      if (id !== actor.id) await tx.session.deleteMany({ where: { userId: id } });
      await tx.academicAudit.create({ data: { actorId: actor.id, action: "ACCOUNT_PASSWORD_RESET", entityId: id, details: {} } });
    });
    return { ok: true };
  }

  @Post(":id/status") async setStatus(@Req() req: Request, @Param("id") id: string, @Body() raw: unknown) {
    const actor = await admin(req),
      b = body(raw, ["active"]);
    if (typeof b.active !== "boolean") throw new BadRequestException();
    if (id === actor.id && !b.active) throw new BadRequestException("O‘z akkauntingizni o‘chira olmaysiz");
    await target(db, actor, id);
    return db.$transaction(async (tx) => {
      const u = await tx.user.update({ where: { id }, data: { active: b.active as boolean, ...(b.active ? { reviewStatus: "APPROVED" as const } : {}) }, select: userFields });
      if (!b.active) await tx.session.deleteMany({ where: { userId: id } });
      await tx.academicAudit.create({ data: { actorId: actor.id, action: b.active ? "ACCOUNT_ACTIVATED" : "ACCOUNT_DEACTIVATED", entityId: id, details: {} } });
      return u;
    });
  }

  @Post(":id/students") async students(@Req() req: Request, @Param("id") id: string, @Body() raw: unknown) {
    const actor = await admin(req),
      b = body(raw, ["add", "remove"]);
    const add = studentIds(b.add),
      remove = studentIds(b.remove);
    return db.$transaction(async (tx) => {
      const u = await tx.user.findUnique({ where: { id } });
      if (!u) throw new BadRequestException("Akkaunt topilmadi");
      if (remove.length) await tx.studentLink.deleteMany({ where: { userId: id, studentId: { in: remove } } });
      await linkStudents(tx, id, u.role as AccountRole, add);
      await tx.academicAudit.create({ data: { actorId: actor.id, action: "ACCOUNT_STUDENTS_CHANGED", entityId: id, details: { add, remove } } });
      return tx.user.findUniqueOrThrow({ where: { id }, select: userFields });
    });
  }
}
