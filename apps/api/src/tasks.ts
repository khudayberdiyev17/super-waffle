/**
 * Topshiriqlar: a teacher sets a task for a class (or study group) with a due date, pupils answer
 * with text and/or a file, the teacher checks each answer, gives a mark and a comment, and sees who
 * has not handed anything in. Parents follow their child's tasks read-only.
 *
 * Files are stored in the database (StoredFile) and are only served to people who may see the
 * task or answer they belong to.
 */
import { Body, ConflictException, HttpException, Controller, ForbiddenException, Get, NotFoundException, Param, Post, Query, Req, Res, BadRequestException } from "@nestjs/common";
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import type { Request, Response } from "express";
import type { Prisma } from "@prisma/client";
import { current } from "./auth";
import { db } from "./database";
import { fields, text, date } from "./academics";
import { assignment, audit, membership } from "./learning";
import { rosterWhere } from "./roster";
import { today } from "./school-date";
import { maxMark, optText } from "./school";
import { child, context } from "./cabinet";
import { FileRejected, screenUpload } from "./file-check";

type Tx = Prisma.TransactionClient;
const iso = (d: Date) => d.toISOString().slice(0, 10);
/** Multi-line text: keeps line breaks, trims, limits length. */
function body(v: unknown, max: number, required = false) {
  if (v === undefined || v === null || v === "") {
    if (required) throw new BadRequestException("Matn kiriting");
    return "";
  }
  if (typeof v !== "string") throw new BadRequestException("Matn kiriting");
  const s = v.replace(/\r\n/g, "\n").trim();
  if (s.length > max) throw new BadRequestException(`Matn ${max} belgidan oshmasin`);
  if (required && !s) throw new BadRequestException("Matn kiriting");
  return s;
}
function revisionOf(v: unknown) {
  if (typeof v !== "number" || !Number.isInteger(v) || v < 0) throw new BadRequestException("Versiya noto‘g‘ri");
  return v;
}
const fileMeta = { id: true, name: true, size: true, mime: true } as const;

/** Pupils a task is meant for: those in the class/group on the day it was set or on the due day. */
async function rosterOf(tx: Tx | typeof db, a: { classId: string; groupId: string | null }, h: { assignedOn: Date; dueOn: Date }) {
  const rows = await tx.enrollment.findMany({
    where: { ...rosterWhere(a), OR: [membership(h.assignedOn), membership(h.dueOn)] },
    select: { student: { select: { id: true, code: true, fullName: true } } },
    orderBy: { student: { fullName: "asc" } },
  });
  const seen = new Map<string, { id: string; code: string; fullName: string }>();
  for (const r of rows) seen.set(r.student.id, r.student);
  return [...seen.values()];
}

/** Status of one pupil's task, as both teacher and family see it. */
function stateOf(h: { dueOn: Date }, s: { status: string; submittedAt: Date } | null | undefined) {
  if (s) return s.status === "SUBMITTED" && iso(s.submittedAt) > iso(h.dueOn) ? "LATE" : s.status;
  return iso(h.dueOn) < today() ? "MISSING" : "OPEN";
}

async function taskOf(tx: Tx | typeof db, id: string) {
  const h = await tx.homework.findUnique({ where: { id }, include: { file: { select: fileMeta } } });
  if (!h) throw new NotFoundException("Topshiriq topilmadi");
  return h;
}

/** Signs short-lived download links. The key lives in memory only, so a restart voids all open links. */
const LINK_KEY = randomBytes(32);
const LINK_MS = 2 * 60 * 1000;
const signLink = (id: string, until: number) => createHmac("sha256", LINK_KEY).update(`${id}:${until}`).digest("hex");
function linkValid(id: string, until: unknown, sig: unknown) {
  if (typeof until !== "string" || !/^\d{13}$/.test(until) || typeof sig !== "string" || !/^[0-9a-f]{64}$/.test(sig)) return false;
  return Number(until) > Date.now() && timingSafeEqual(Buffer.from(sig, "hex"), Buffer.from(signLink(id, Number(until)), "hex"));
}

/** Throws unless this account may see the file through a task or an answer. */
async function checkFileAccess(u: { id: string; role: string }, id: string) {
  const f = await db.storedFile.findUnique({ where: { id }, select: { createdById: true, homework: { select: { assignmentId: true } }, submissions: { select: { studentId: true, homework: { select: { assignmentId: true } } } } } });
  if (!f) throw new NotFoundException();
  const assignmentIds = [...f.homework.map((h) => h.assignmentId), ...f.submissions.map((s) => s.homework.assignmentId)];
  let ok = f.createdById === u.id;
  if (!ok && u.role === "ADMIN") ok = true;
  if (!ok && u.role === "TEACHER") ok = (await db.teachingAssignment.count({ where: { id: { in: assignmentIds }, teacherId: u.id } })) > 0;
  if (!ok && (u.role === "PARENT" || u.role === "STUDENT")) {
    const kids = (await db.studentLink.findMany({ where: { userId: u.id, kind: u.role }, select: { studentId: true } })).map((l) => l.studentId);
    // Answers: only the pupil's own. Task files: any pupil of the class or group.
    if (f.submissions.some((s) => kids.includes(s.studentId))) ok = true;
    else
      for (const kid of kids) {
        const ctx = await context(kid);
        if (ctx && f.homework.some((h) => ctx.assignments.some((a) => a.id === h.assignmentId))) ok = true;
      }
  }
  if (!ok) throw new NotFoundException();
}

@Controller("api/files")
export class FilesController {
  /** Raw upload (the body is the file itself); returns the stored file's id for a task or answer. */
  @Post() async upload(@Req() req: Request) {
    const u = await current(req);
    if (!["ADMIN", "TEACHER", "STUDENT"].includes(u.role)) throw new ForbiddenException();
    const data = req.body;
    if (!Buffer.isBuffer(data) || !data.length) throw new BadRequestException("Fayl bo‘sh");
    let raw = "";
    try {
      raw = decodeURIComponent(String(req.headers["x-file-name"] ?? ""));
    } catch {
      throw new BadRequestException("Fayl nomi noto‘g‘ri");
    }
    let name: string, mime: string;
    try {
      ({ name, mime } = screenUpload(raw, data));
    } catch (e) {
      if (e instanceof FileRejected) throw new BadRequestException(e.message);
      throw e;
    }
    // Flood guard: at most 20 uploads per account in 10 minutes.
    const recent = await db.storedFile.count({ where: { createdById: u.id, createdAt: { gte: new Date(Date.now() - 10 * 60 * 1000) } } });
    if (recent >= 20) throw new HttpException("Juda ko‘p fayl yuklandi. 10 daqiqadan keyin urinib ko‘ring.", 429);
    // Storage quota per account (files live in the database): pupils 300 MB, staff 3 GB.
    const used = await db.storedFile.aggregate({ where: { createdById: u.id }, _sum: { size: true } });
    const quota = (u.role === "STUDENT" ? 300 : 3072) * 1024 * 1024;
    if ((used._sum.size ?? 0) + data.length > quota) throw new ConflictException(u.role === "STUDENT" ? "Yuklash hajmi tugadi. O‘qituvchingizga murojaat qiling." : "Yuklash hajmi tugadi. Ma’muriyatga murojaat qiling.");
    return db.storedFile.create({ data: { name, mime, size: data.length, data: new Uint8Array(data), createdById: u.id }, select: fileMeta });
  }

  /**
   * A two-minute link for the mobile app: the phone's browser downloads the file and cannot send
   * the app's Bearer token. Access is checked here, before the link is signed.
   */
  @Post(":id/link") async link(@Req() req: Request, @Param("id") id: string) {
    await checkFileAccess(await current(req), id);
    const until = Date.now() + LINK_MS;
    return { path: `files/${encodeURIComponent(id)}?until=${until}&sig=${signLink(id, until)}` };
  }

  @Get(":id") async download(@Req() req: Request, @Res() res: Response, @Param("id") id: string, @Query("until") until?: string, @Query("sig") sig?: string) {
    if (!linkValid(id, until, sig)) await checkFileAccess(await current(req), id);
    const f = await db.storedFile.findUnique({ where: { id } });
    if (!f) throw new NotFoundException();
    res.setHeader("Content-Type", f.mime);
    res.setHeader("X-Content-Type-Options", "nosniff");
    // Never rendered in the school's origin: even if opened directly, the browser runs nothing in it.
    res.setHeader("Content-Security-Policy", "default-src 'none'; sandbox");
    res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
    res.setHeader("Content-Disposition", `attachment; filename*=UTF-8''${encodeURIComponent(f.name)}`);
    res.setHeader("Cache-Control", "private, no-store");
    res.send(Buffer.from(f.data));
  }
}

@Controller("api/tasks")
export class TasksController {
  /* ───── Teacher and school staff ───── */

  /** Tasks of the teacher (or of one class-subject for staff), newest first, with hand-in counts. */
  @Get() async list(@Req() req: Request, @Query("assignmentId") assignmentId: unknown, @Query("status") status: unknown) {
    const u = await current(req);
    if (!["ADMIN", "TEACHER"].includes(u.role)) throw new ForbiddenException();
    const where: Prisma.HomeworkWhereInput = {
      ...(assignmentId ? { assignmentId: text(assignmentId) } : {}),
      ...(u.role === "TEACHER" ? { assignment: { teacherId: u.id } } : {}),
      ...(status === "active" ? { active: true } : status === "closed" ? { active: false } : {}),
    };
    const tasks = await db.homework.findMany({
      where,
      include: {
        file: { select: fileMeta },
        assignment: { select: { id: true, classId: true, groupId: true, schoolClass: { select: { name: true } }, subject: { select: { name: true, color: true } }, group: { select: { name: true } }, teacher: { select: { name: true } } } },
        submissions: { select: { status: true, submittedAt: true } },
      },
      orderBy: [{ dueOn: "desc" }, { createdAt: "desc" }],
      take: 300,
    });
    const items = await Promise.all(
      tasks.map(async (h) => {
        const roster = await db.enrollment.count({ where: { ...rosterWhere(h.assignment), OR: [membership(h.assignedOn), membership(h.dueOn)] } });
        const submitted = h.submissions.length,
          reviewed = h.submissions.filter((s) => s.status === "REVIEWED").length,
          waiting = h.submissions.filter((s) => s.status === "SUBMITTED").length;
        const { submissions, ...rest } = h;
        return { ...rest, assignedOn: iso(h.assignedOn), dueOn: iso(h.dueOn), counts: { roster, submitted, reviewed, waiting, missing: Math.max(0, roster - submitted) } };
      }),
    );
    return { items, maxMark: await maxMark() };
  }

  /** One task with every pupil of the class: their answer, file, mark, or that nothing came in. */
  @Get(":id") async detail(@Req() req: Request, @Param("id") id: string) {
    const u = await current(req);
    const h = await taskOf(db, id);
    const a = await db.$transaction((tx) => assignment(tx, h.assignmentId, u));
    const subs = await db.homeworkSubmission.findMany({ where: { homeworkId: h.id }, include: { file: { select: fileMeta } } });
    const roster = await rosterOf(db, a, h);
    const ids = new Set(roster.map((r) => r.id));
    // Pupils who answered and later left the class still show, so no work is lost.
    const extra = subs.filter((s) => !ids.has(s.studentId)).map((s) => s.studentId);
    const left = extra.length ? await db.student.findMany({ where: { id: { in: extra } }, select: { id: true, code: true, fullName: true } }) : [];
    return {
      task: { ...h, assignedOn: iso(h.assignedOn), dueOn: iso(h.dueOn), assignment: { id: a.id, active: a.active, schoolClass: { name: a.schoolClass.name }, subject: { name: a.subject.name, color: a.subject.color } } },
      maxMark: await maxMark(),
      canEdit: a.active,
      rows: [...roster, ...left].map((st) => {
        const s = subs.find((x) => x.studentId === st.id);
        return {
          student: st,
          state: stateOf(h, s),
          submission: s ? { id: s.id, answer: s.answer, file: s.file, submittedAt: s.submittedAt, status: s.status, mark: s.mark, feedback: s.feedback, revision: s.revision, reviewedAt: s.reviewedAt } : null,
        };
      }),
    };
  }

  @Post() async create(@Req() req: Request, @Body() raw: unknown) {
    const u = await current(req),
      b = fields(raw, ["assignmentId", "title", "description", "assignedOn", "dueOn", "graded", "fileId"]);
    const title = text(b.title, 150),
      description = body(b.description, 5000),
      assignedOn = date(b.assignedOn ?? today()),
      dueOn = date(b.dueOn),
      fileId = optText(b.fileId, 60);
    if (dueOn < assignedOn) throw new BadRequestException("Topshirish muddati berilgan kundan oldin bo‘lmasin");
    if (b.graded !== undefined && typeof b.graded !== "boolean") throw new BadRequestException();
    return db.$transaction(async (tx) => {
      const a = await assignment(tx, text(b.assignmentId), u);
      if (!a.active) throw new ConflictException("Biriktirish faol emas");
      const y = a.schoolClass.year;
      if (assignedOn < y.startsOn || dueOn > y.endsOn) throw new BadRequestException("Sanalar o‘quv yili ichida bo‘lsin");
      if (fileId && !(await tx.storedFile.findFirst({ where: { id: fileId, createdById: u.id } }))) throw new BadRequestException("Fayl topilmadi");
      const h = await tx.homework.create({ data: { assignmentId: a.id, title, description, assignedOn, dueOn, graded: b.graded !== false, fileId, createdById: u.id } });
      await audit(tx, u, "HOMEWORK_CREATED", h.id, { title, dueOn: iso(dueOn) });
      return h;
    });
  }

  @Post(":id/update") async update(@Req() req: Request, @Param("id") id: string, @Body() raw: unknown) {
    const u = await current(req),
      b = fields(raw, ["title", "description", "dueOn", "graded", "fileId", "active"]);
    return db.$transaction(async (tx) => {
      const h = await taskOf(tx, id);
      const a = await assignment(tx, h.assignmentId, u);
      if (!a.active) throw new ConflictException("Biriktirish faol emas");
      const data: Prisma.HomeworkUpdateInput = {};
      if (b.title !== undefined) data.title = text(b.title, 150);
      if (b.description !== undefined) data.description = body(b.description, 5000);
      if (b.dueOn !== undefined) {
        const due = date(b.dueOn);
        if (due < h.assignedOn || due > a.schoolClass.year.endsOn) throw new BadRequestException("Muddat noto‘g‘ri");
        data.dueOn = due;
      }
      if (b.graded !== undefined) {
        if (typeof b.graded !== "boolean") throw new BadRequestException();
        data.graded = b.graded;
      }
      if (b.active !== undefined) {
        if (typeof b.active !== "boolean") throw new BadRequestException();
        data.active = b.active;
      }
      if (b.fileId !== undefined) {
        const f = optText(b.fileId, 60);
        if (f && !(await tx.storedFile.findFirst({ where: { id: f, createdById: u.id } }))) throw new BadRequestException("Fayl topilmadi");
        data.file = f ? { connect: { id: f } } : { disconnect: true };
      }
      const saved = await tx.homework.update({ where: { id }, data });
      await audit(tx, u, "HOMEWORK_UPDATED", id, { fields: Object.keys(data) });
      return saved;
    });
  }

  /** Teacher checks an answer: accept with a mark, or send it back for rework. */
  @Post("review") async review(@Req() req: Request, @Body() raw: unknown) {
    const u = await current(req),
      b = fields(raw, ["submissionId", "status", "mark", "feedback", "revision"]);
    const feedback = body(b.feedback, 2000),
      rev = revisionOf(b.revision);
    if (b.status !== "REVIEWED" && b.status !== "RETURNED") throw new BadRequestException("Holatni tanlang");
    if (b.status === "RETURNED" && feedback.length < 3) throw new BadRequestException("Qaytarish sababini yozing");
    return db.$transaction(async (tx) => {
      const s = await tx.homeworkSubmission.findUnique({ where: { id: text(b.submissionId) }, include: { homework: true } });
      if (!s) throw new NotFoundException();
      const a = await assignment(tx, s.homework.assignmentId, u);
      if (!a.active) throw new ConflictException("Biriktirish faol emas");
      if (s.revision !== rev) throw new ConflictException("Javob yangilangan. Qayta yuklang.");
      let mark: number | null = null;
      if (b.status === "REVIEWED" && s.homework.graded) {
        const max = await maxMark(tx);
        if (b.mark !== null && b.mark !== undefined) {
          if (typeof b.mark !== "number" || !Number.isInteger(b.mark) || b.mark < 1 || b.mark > max) throw new BadRequestException(`Baho 1–${max}`);
          mark = b.mark;
        }
      }
      const saved = await tx.homeworkSubmission.update({
        where: { id: s.id },
        data: { status: b.status as string, mark, feedback, reviewed: b.status === "REVIEWED", reviewedAt: new Date(), reviewedById: u.id, revision: { increment: 1 } },
      });
      await audit(tx, u, "HOMEWORK_REVIEWED", s.id, { status: b.status as string, before: { mark: s.mark, status: s.status }, after: { mark } });
      return saved;
    });
  }

  /* ───── Pupil and parent ───── */

  /** Tasks for one linked pupil, with their own status. */
  @Get("student/:studentId") async forStudent(@Req() req: Request, @Param("studentId") studentId: string) {
    await child(req, studentId);
    const ctx = await context(studentId);
    if (!ctx) return { items: [], maxMark: await maxMark() };
    const tasks = await db.homework.findMany({
      where: { assignmentId: { in: ctx.assignments.map((a) => a.id) }, active: true, assignedOn: { lte: new Date(today() + "T00:00:00Z") } },
      include: { file: { select: fileMeta }, submissions: { where: { studentId }, include: { file: { select: fileMeta } } } },
      orderBy: [{ dueOn: "desc" }, { createdAt: "desc" }],
      take: 200,
    });
    const byId = new Map(ctx.assignments.map((a) => [a.id, a]));
    return {
      maxMark: await maxMark(),
      items: tasks.map(({ submissions, ...h }) => {
        const s = submissions[0];
        const a = byId.get(h.assignmentId)!;
        return {
          ...h,
          assignedOn: iso(h.assignedOn),
          dueOn: iso(h.dueOn),
          subject: a.subject,
          teacher: a.teacher.name,
          state: stateOf(h, s),
          submission: s ? { id: s.id, answer: s.answer, file: s.file, submittedAt: s.submittedAt, status: s.status, mark: s.mark, feedback: s.feedback, revision: s.revision } : null,
        };
      }),
    };
  }

  /** A pupil hands in (or re-sends) an answer. Parents only watch; the pupil answers from their own account. */
  @Post("submit") async submit(@Req() req: Request, @Body() raw: unknown) {
    const b = fields(raw, ["homeworkId", "studentId", "answer", "fileId", "revision"]);
    const studentId = text(b.studentId, 60);
    const { user: u } = await child(req, studentId);
    if (u.role !== "STUDENT") throw new ForbiddenException("Javobni o‘quvchi o‘z akkauntidan yuboradi");
    const answer = body(b.answer, 5000),
      fileId = optText(b.fileId, 60),
      rev = revisionOf(b.revision);
    if (!answer && !fileId) throw new BadRequestException("Javob yozing yoki fayl biriktiring");
    return db.$transaction(async (tx) => {
      const h = await taskOf(tx, text(b.homeworkId, 60));
      if (!h.active) throw new ConflictException("Topshiriq yopilgan");
      if (iso(h.assignedOn) > today()) throw new NotFoundException("Topshiriq topilmadi");
      const ctx = await context(studentId);
      if (!ctx?.assignments.some((a) => a.id === h.assignmentId)) throw new NotFoundException("Topshiriq topilmadi");
      if (fileId && !(await tx.storedFile.findFirst({ where: { id: fileId, createdById: u.id } }))) throw new BadRequestException("Fayl topilmadi");
      const old = await tx.homeworkSubmission.findUnique({ where: { homeworkId_studentId: { homeworkId: h.id, studentId } } });
      if ((old?.revision ?? 0) !== rev) throw new ConflictException("Javob yangilangan. Sahifani yangilang.");
      if (old?.status === "REVIEWED") throw new ConflictException("Javob tekshirilgan, endi o‘zgartirib bo‘lmaydi");
      const data = { answer, fileId, status: "SUBMITTED", submittedAt: new Date(), submittedById: u.id, reviewed: false };
      const saved = old
        ? await tx.homeworkSubmission.update({ where: { id: old.id }, data: { ...data, revision: { increment: 1 } } })
        : await tx.homeworkSubmission.create({ data: { ...data, homeworkId: h.id, studentId } });
      await audit(tx, u, "HOMEWORK_SUBMITTED", saved.id, { homeworkId: h.id, resend: !!old });
      return saved;
    });
  }
}
