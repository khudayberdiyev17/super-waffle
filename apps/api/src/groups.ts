import { Controller, Get, Post, Req, Body, Param, Query, BadRequestException, ConflictException, NotFoundException } from "@nestjs/common";
import type { Request } from "express";
import { Prisma } from "@prisma/client";
import { randomUUID } from "node:crypto";
import { admin, fields, text, date } from "./academics";
import { db } from "./database";
import { enrolledOn, today } from "./school-date";
import { lockSchedule } from "./schedule-lock";
import { staff, optText } from "./school";

type Tx = Prisma.TransactionClient;
const LEVELS = ["HIGH", "MEDIUM", "BASIC", "NONE"];
function level(v: unknown) {
  if (v === undefined || v === null || v === "") return "NONE";
  if (typeof v !== "string" || !LEVELS.includes(v)) throw new BadRequestException("Guruh darajasi noto‘g‘ri");
  return v;
}
function ids(v: unknown, label: string, max = 500) {
  if (!Array.isArray(v) || v.length > max || v.some((x) => typeof x !== "string" || !x)) throw new BadRequestException(`${label} ro‘yxati noto‘g‘ri`);
  return [...new Set(v as string[])];
}
async function audit(tx: Tx, actorId: string, action: string, entityId: string, details: Prisma.InputJsonObject) {
  await tx.academicAudit.create({ data: { actorId, action, entityId, details } });
}
/** Students currently enrolled in the classes who are not yet in another active group of the same subject. */
async function free(tx: Tx, classIds: string[], subjectId: string | null, exceptSetKey?: string) {
  const on = date(today());
  const rows = await tx.enrollment.findMany({
    where: { classId: { in: classIds }, ...enrolledOn(on), student: { archivedAt: null } },
    select: { classId: true, student: { select: { id: true, fullName: true, groupMemberships: { where: { group: { active: true, subjectId } }, select: { group: { select: { setKey: true, name: true } } } } } } },
    orderBy: { student: { fullName: "asc" } },
  });
  return rows.map((r) => ({
    studentId: r.student.id,
    fullName: r.student.fullName,
    classId: r.classId,
    busyIn: r.student.groupMemberships.find((m) => m.group.setKey !== exceptSetKey)?.group.name ?? null,
    inSet: r.student.groupMemberships.some((m) => m.group.setKey === exceptSetKey),
  }));
}

@Controller("api/groups")
export class GroupsController {
  @Get() async list(@Req() req: Request, @Query("yearId") yearId: unknown, @Query("subjectId") subjectId: unknown, @Query("classId") classId: unknown, @Query("q") q: unknown) {
    await staff(req);
    const search = optText(q, 80);
    const groups = await db.studyGroup.findMany({
      where: {
        active: true,
        ...(subjectId ? { subjectId: subjectId === "general" ? null : text(subjectId) } : {}),
        classes: { some: { ...(classId ? { classId: text(classId) } : {}), ...(yearId ? { schoolClass: { yearId: text(yearId) } } : {}) } },
        ...(search ? { OR: [{ name: { contains: search, mode: "insensitive" } }, { subject: { name: { contains: search, mode: "insensitive" } } }, { classes: { some: { schoolClass: { name: { contains: search, mode: "insensitive" } } } } }] } : {}),
      },
      include: {
        subject: { select: { id: true, name: true, color: true } },
        classes: { select: { schoolClass: { select: { id: true, name: true, grade: true } } } },
        _count: { select: { members: true } },
        assignments: { where: { active: true }, select: { id: true, teacher: { select: { id: true, name: true } }, subject: { select: { name: true } } } },
      },
      orderBy: [{ createdAt: "asc" }, { name: "asc" }],
    });
    const sets = new Map<string, { setKey: string; subject: (typeof groups)[number]["subject"]; classes: { id: string; name: string; grade: number }[]; groups: unknown[]; members: number }>();
    for (const g of groups) {
      const s = sets.get(g.setKey) ?? { setKey: g.setKey, subject: g.subject, classes: g.classes.map((c) => c.schoolClass), groups: [], members: 0 };
      s.groups.push({ id: g.id, name: g.name, level: g.level, members: g._count.members, assignments: g.assignments });
      s.members += g._count.members;
      sets.set(g.setKey, s);
    }
    const on = date(today());
    const out = [];
    for (const s of sets.values()) {
      const roster = await db.enrollment.count({ where: { classId: { in: s.classes.map((c) => c.id) }, ...enrolledOn(on), student: { archivedAt: null } } });
      out.push({ ...s, roster, unassigned: Math.max(0, roster - s.members) });
    }
    return out;
  }

  @Get("candidates") async candidates(@Req() req: Request, @Query("classIds") raw: unknown, @Query("subjectId") subjectId: unknown) {
    await staff(req);
    const classIds = typeof raw === "string" && raw ? raw.split(",").slice(0, 20) : [];
    if (!classIds.length) return [];
    return free(db as unknown as Tx, classIds, optText(subjectId));
  }

  @Post() async create(@Req() req: Request, @Body() body: unknown) {
    const u = await admin(req),
      b = fields(body, ["subjectId", "classIds", "groups", "mode"]);
    const subjectId = optText(b.subjectId),
      classIds = ids(b.classIds, "Sinflar", 20);
    if (!classIds.length) throw new BadRequestException("Kamida bitta sinf tanlang");
    if (!["ALPHA", "MARK", "MANUAL"].includes(String(b.mode))) throw new BadRequestException("Taqsimlash usulini tanlang");
    if (!Array.isArray(b.groups) || b.groups.length < 1 || b.groups.length > 8) throw new BadRequestException("1–8 ta guruh kiriting");
    const specs = b.groups.map((raw, i) => {
      const g = fields(raw, ["name", "level", "teacherId", "studentIds"]);
      return { name: optText(g.name, 80) ?? `${i + 1}-guruh`, level: level(g.level), teacherId: optText(g.teacherId), studentIds: g.studentIds === undefined ? null : ids(g.studentIds, "O‘quvchilar") };
    });
    return db.$transaction(async (tx) => {
      await lockSchedule(tx);
      const classes = await tx.schoolClass.findMany({ where: { id: { in: classIds } } });
      if (classes.length !== classIds.length) throw new NotFoundException("Sinf topilmadi");
      if (new Set(classes.map((c) => c.yearId)).size !== 1) throw new BadRequestException("Sinflar bitta o‘quv yilidan bo‘lsin");
      if (subjectId && !(await tx.subject.findUnique({ where: { id: subjectId } }))) throw new NotFoundException("Fan topilmadi");
      const setKey = randomUUID();
      const pool = (await free(tx, classIds, subjectId, setKey)).filter((p) => !p.busyIn);
      let buckets: string[][] = specs.map(() => []);
      if (b.mode === "MANUAL") {
        const allowed = new Set(pool.map((p) => p.studentId));
        buckets = specs.map((s) => (s.studentIds ?? []).filter((id) => allowed.has(id)));
        if (new Set(buckets.flat()).size !== buckets.flat().length) throw new BadRequestException("O‘quvchi ikki guruhga qo‘shilgan");
      } else {
        let order = pool.map((p) => p.studentId);
        if (b.mode === "MARK") {
          const avg = await tx.lessonMark.groupBy({ by: ["studentId"], where: { studentId: { in: order }, ...(subjectId ? { lesson: { slot: { assignment: { subjectId } } } } : {}) }, _avg: { mark: true }, orderBy: { studentId: "asc" } });
          const m = new Map(avg.map((a) => [a.studentId, a._avg.mark ?? 0]));
          order = [...order].sort((x, y) => (m.get(y) ?? 0) - (m.get(x) ?? 0));
          // Highest marks fill the first (strongest) group, then the next.
          const size = Math.ceil(order.length / specs.length);
          buckets = specs.map((_, i) => order.slice(i * size, (i + 1) * size));
        } else order.forEach((id, i) => buckets[i % specs.length].push(id));
      }
      const created = [];
      for (const [i, s] of specs.entries()) {
        const g = await tx.studyGroup.create({
          data: { name: s.name, level: s.level, subjectId, setKey, classes: { create: classIds.map((classId) => ({ classId })) }, members: { create: buckets[i].map((studentId) => ({ studentId })) } },
        });
        if (s.teacherId && subjectId) {
          if (!(await tx.user.findFirst({ where: { id: s.teacherId, role: "TEACHER", active: true } }))) throw new BadRequestException("Faol o‘qituvchini tanlang");
          await tx.teachingAssignment.create({ data: { classId: classIds[0], subjectId, teacherId: s.teacherId, groupId: g.id } });
        }
        created.push(g);
      }
      await audit(tx, u.id, "GROUPS_CREATED", setKey, { subjectId, classIds, groups: specs.length, mode: String(b.mode), distributed: buckets.flat().length });
      return { setKey, groups: created, distributed: buckets.flat().length, left: pool.length - buckets.flat().length };
    });
  }

  @Get(":id") async detail(@Req() req: Request, @Param("id") id: string) {
    await staff(req);
    const g = await db.studyGroup.findUnique({
      where: { id },
      include: {
        subject: { select: { id: true, name: true, color: true } },
        classes: { select: { schoolClass: { select: { id: true, name: true } } } },
        members: { select: { joinedAt: true, student: { select: { id: true, code: true, fullName: true } } }, orderBy: { student: { fullName: "asc" } } },
        assignments: { where: { active: true }, select: { id: true, teacher: { select: { id: true, name: true } }, subject: { select: { id: true, name: true } } } },
      },
    });
    if (!g) throw new NotFoundException();
    const siblings = await db.studyGroup.findMany({ where: { setKey: g.setKey, active: true }, select: { id: true, name: true, level: true, _count: { select: { members: true } } }, orderBy: { createdAt: "asc" } });
    const pool = await free(db as unknown as Tx, g.classes.map((c) => c.schoolClass.id), g.subjectId, g.setKey);
    const memberClass = new Map(pool.map((p) => [p.studentId, p.classId]));
    return {
      ...g,
      members: g.members.map((m) => ({ ...m.student, joinedAt: m.joinedAt, classId: memberClass.get(m.student.id) ?? null })),
      siblings,
      unassigned: pool.filter((p) => !p.inSet),
    };
  }

  @Post(":id/members") async members(@Req() req: Request, @Param("id") id: string, @Body() body: unknown) {
    const u = await admin(req),
      b = fields(body, ["add", "remove"]);
    const add = b.add === undefined ? [] : ids(b.add, "Qo‘shiladigan"),
      remove = b.remove === undefined ? [] : ids(b.remove, "Chiqariladigan");
    return db.$transaction(async (tx) => {
      await lockSchedule(tx);
      const g = await tx.studyGroup.findFirst({ where: { id, active: true }, include: { classes: true } });
      if (!g) throw new NotFoundException();
      if (add.length) {
        const pool = await free(tx, g.classes.map((c) => c.classId), g.subjectId, g.setKey);
        const blocked = add.filter((sid) => {
          const p = pool.find((x) => x.studentId === sid);
          return !p || p.busyIn || p.inSet;
        });
        if (blocked.length) throw new ConflictException(`${blocked.length} ta o‘quvchini qo‘shib bo‘lmaydi: sinfda emas yoki boshqa guruhda`);
        await tx.studyGroupMember.createMany({ data: add.map((studentId) => ({ groupId: id, studentId })) });
      }
      if (remove.length) await tx.studyGroupMember.deleteMany({ where: { groupId: id, studentId: { in: remove } } });
      await audit(tx, u.id, "GROUP_MEMBERS_CHANGED", id, { add, remove });
      return { ok: true };
    });
  }

  @Post(":id/transfer") async transfer(@Req() req: Request, @Param("id") id: string, @Body() body: unknown) {
    const u = await admin(req),
      b = fields(body, ["studentId", "toGroupId"]);
    const studentId = text(b.studentId),
      to = text(b.toGroupId);
    return db.$transaction(async (tx) => {
      await lockSchedule(tx);
      const [from, target] = await Promise.all([tx.studyGroup.findUnique({ where: { id } }), tx.studyGroup.findFirst({ where: { id: to, active: true } })]);
      if (!from || !target) throw new NotFoundException();
      if (from.setKey !== target.setKey) throw new BadRequestException("Faqat shu to‘plamdagi guruhga o‘tkazish mumkin");
      const r = await tx.studyGroupMember.deleteMany({ where: { groupId: id, studentId } });
      if (!r.count) throw new ConflictException("O‘quvchi bu guruhda emas");
      await tx.studyGroupMember.create({ data: { groupId: to, studentId } });
      await audit(tx, u.id, "GROUP_TRANSFER", studentId, { from: id, to });
      return { ok: true };
    });
  }

  @Post(":id/update") async update(@Req() req: Request, @Param("id") id: string, @Body() body: unknown) {
    const u = await admin(req),
      b = fields(body, ["name", "level"]);
    const data = { name: text(b.name, 80), level: level(b.level) };
    return db.$transaction(async (tx) => {
      const g = await tx.studyGroup.update({ where: { id }, data }).catch(() => {
        throw new NotFoundException();
      });
      await audit(tx, u.id, "GROUP_UPDATED", id, data);
      return g;
    });
  }

  @Post(":id/archive") async archive(@Req() req: Request, @Param("id") id: string) {
    const u = await admin(req);
    return db.$transaction(async (tx) => {
      await lockSchedule(tx);
      if (await tx.teachingAssignment.findFirst({ where: { groupId: id, active: true } }))
        throw new ConflictException("Guruhda faol o‘qituvchi biriktirilgan. Avval biriktirishni bekor qiling");
      const r = await tx.studyGroup.updateMany({ where: { id, active: true }, data: { active: false } });
      if (!r.count) throw new NotFoundException();
      await audit(tx, u.id, "GROUP_ARCHIVED", id, {});
      return { ok: true };
    });
  }

  @Post("sets/:setKey/add") async addToSet(@Req() req: Request, @Param("setKey") setKey: string, @Body() body: unknown) {
    const u = await admin(req),
      b = fields(body, ["name", "level"]);
    return db.$transaction(async (tx) => {
      const ref = await tx.studyGroup.findFirst({ where: { setKey, active: true }, include: { classes: true } });
      if (!ref) throw new NotFoundException();
      const count = await tx.studyGroup.count({ where: { setKey, active: true } });
      const g = await tx.studyGroup.create({
        data: { name: optText(b.name, 80) ?? `${count + 1}-guruh`, level: level(b.level), subjectId: ref.subjectId, setKey, classes: { create: ref.classes.map((c) => ({ classId: c.classId })) } },
      });
      await audit(tx, u.id, "GROUP_ADDED_TO_SET", g.id, { setKey });
      return g;
    });
  }
}
