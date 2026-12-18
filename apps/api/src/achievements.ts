import { Controller, Get, Post, Req, Body, Query, Param, BadRequestException, ForbiddenException, ConflictException, NotFoundException } from "@nestjs/common";
import type { Request } from "express";
import { Prisma, AchievementStatus } from "@prisma/client";
import { current } from "./auth";
import { admin, fields, text, date } from "./academics";
import { db } from "./database";
import { audit } from "./learning";
import { lockSchedule } from "./schedule-lock";
const statuses = Object.values(AchievementStatus);
const studentSelect = { id: true, code: true, fullName: true };
@Controller("api/achievements")
export class AchievementsController {
  @Get() async list(@Req() req: Request, @Query("page") rawPage = "1", @Query("status") status?: string) {
    const u = await current(req), page = Number(rawPage);
    if (!Number.isSafeInteger(page) || page < 1 || page > 100000 || (status && !statuses.includes(status as AchievementStatus))) throw new BadRequestException();
    const family = ["PARENT", "STUDENT"].includes(u.role);
    if (!["ADMIN", "TEACHER"].includes(u.role) && !(family && u.reviewStatus === "APPROVED")) throw new ForbiddenException();
    const where: Prisma.AchievementWhereInput = family
      ? { status: "APPROVED", members: { some: { student: { links: { some: { userId: u.id } } } } } }
      : { ...(u.role === "TEACHER" ? { createdById: u.id } : {}), ...(status ? { status: status as AchievementStatus } : {}) };
    const [items, total] = await db.$transaction([
      db.achievement.findMany({ where, orderBy: [{ achievedOn: "desc" }, { id: "desc" }], skip: (page - 1) * 20, take: 20,
        include: { members: { where: family ? { student: { links: { some: { userId: u.id } } } } : {}, select: { student: { select: studentSelect } } } } }),
      db.achievement.count({ where }),
    ]);
    return { items, total, page };
  }
  @Post() async create(@Req() req: Request, @Body() body: unknown) {
    const u = await current(req);
    if (!["ADMIN", "TEACHER"].includes(u.role)) throw new ForbiddenException();
    const b = fields(body, ["title", "description", "category", "organizer", "award", "achievedOn", "certificateNumber", "certificateUrl", "studentCodes"]);
    const achievedOn = date(b.achievedOn);
    if (achievedOn > date(new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Tashkent" }))) throw new BadRequestException("Kelajakdagi yutuqni kiritib bo‘lmaydi");
    if (!Array.isArray(b.studentCodes) || b.studentCodes.length < 1 || b.studentCodes.length > 100) throw new BadRequestException("1–100 o‘quvchi kodi kerak");
    const codes = b.studentCodes.map(c => text(c, 30).toUpperCase());
    if (new Set(codes).size !== codes.length) throw new BadRequestException("Kodlar takrorlangan");
    const certificateUrl = b.certificateUrl === "" || b.certificateUrl === undefined ? "" : text(b.certificateUrl, 2000);
    if (certificateUrl) {
      let url: URL;
      try { url = new URL(certificateUrl); } catch { throw new BadRequestException("Sertifikat havolasi noto‘g‘ri"); }
      if (url.protocol !== "https:" || url.username || url.password) throw new BadRequestException("Sertifikat uchun HTTPS havola kiriting");
    }
    const data = { title: text(b.title, 150), description: text(b.description, 3000), category: text(b.category, 80), organizer: text(b.organizer, 150), award: text(b.award, 150), achievedOn, certificateUrl,
      certificateNumber: b.certificateNumber ? text(b.certificateNumber, 100) : "", createdById: u.id };
    return db.$transaction(async tx => {
      await lockSchedule(tx);
      const students = await tx.student.findMany({ where: { code: { in: codes } }, select: { id: true } });
      if (students.length !== codes.length) throw new BadRequestException("O‘quvchi kodi topilmadi");
      if (u.role === "TEACHER") {
        const count = await tx.student.count({ where: { id: { in: students.map(s => s.id) }, enrollments: { some: { schoolClass: { assignments: { some: { teacherId: u.id, active: true } } } } } } });
        if (count !== students.length) throw new ForbiddenException("Faqat biriktirilgan sinf o‘quvchilari uchun kiriting");
      }
      const item = await tx.achievement.create({ data: { ...data, members: { create: students.map(s => ({ studentId: s.id })) } } });
      await audit(tx, u, "ACHIEVEMENT_CREATED", item.id, { status: item.status, studentIds: students.map(s => s.id) });
      return item;
    });
  }
  @Get(":id/history") async history(@Req() req: Request, @Param("id") id: string) {
    const u = await current(req);
    if (!["ADMIN", "TEACHER"].includes(u.role)) throw new ForbiddenException();
    const item = await db.achievement.findFirst({ where: { id, ...(u.role === "TEACHER" ? { createdById: u.id } : {}) } });
    if (!item) throw new NotFoundException();
    return db.academicAudit.findMany({ where: { entityId: id, action: { startsWith: "ACHIEVEMENT_" } }, select: { id: true, createdAt: true, details: true, actor: { select: { name: true } } }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 50 });
  }
  @Post(":id/review") async review(@Req() req: Request, @Param("id") id: string, @Body() body: unknown) {
    const u = await admin(req), b = fields(body, ["revision", "status", "note"]);
    const status = b.status as AchievementStatus, note = text(b.note, 500);
    if (!statuses.includes(status) || !Number.isInteger(b.revision) || note.length < 5) throw new BadRequestException();
    return db.$transaction(async tx => {
      await lockSchedule(tx);
      const item = await tx.achievement.findUnique({ where: { id } });
      if (!item) throw new NotFoundException();
      if (item.revision !== b.revision) throw new ConflictException("Yozuv yangilangan. Ro‘yxatni yangilang");
      const allowed: Record<AchievementStatus, AchievementStatus[]> = { PENDING: ["APPROVED", "REJECTED"], APPROVED: ["REVOKED"], REJECTED: ["PENDING"], REVOKED: ["PENDING"] };
      if (!allowed[item.status].includes(status)) throw new BadRequestException("Holat o‘zgarishi mumkin emas");
      const updated = await tx.achievement.update({ where: { id }, data: { status, revision: { increment: 1 } } });
      await audit(tx, u, "ACHIEVEMENT_REVIEWED", id, { before: item.status, after: status, note, revision: updated.revision });
      return updated;
    });
  }
}
