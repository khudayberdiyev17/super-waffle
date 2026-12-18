import {
  Controller,
  Get,
  Post,
  Req,
  Res,
  Body,
  UnauthorizedException,
  ForbiddenException,
  BadRequestException,
} from "@nestjs/common";
import { StaffRole, User } from "@prisma/client";
import type { Request, Response } from "express";
import { randomBytes, createHash } from "node:crypto";
import { db } from "./database";
import { hash, verify } from "./password";
const digest = (s: string) => createHash("sha256").update(s).digest("hex");
const dummy = hash("invalid-login-placeholder");
const MOBILE_DAYS = 30;
/** The session token: a Bearer header (mobile app) or the session cookie (web). */
function token(req: Request) {
  const h = req.headers.authorization;
  if (typeof h === "string" && h.startsWith("Bearer ")) return h.slice(7).trim();
  return (
    req.headers.cookie
      ?.split(";")
      .map((s) => s.trim())
      .find((s) => s.startsWith("edunis_session="))
      ?.slice(15) || ""
  );
}
type Account = User & { staffRole?: StaffRole | null };
function safe(u: Account) {
  // permissions: null means unrestricted (the school owner); a list limits a role-bound administrator.
  const limited = u.role === "ADMIN" && !!u.staffRoleId;
  return {
    id: u.id,
    name: u.name,
    email: u.email,
    phone: u.phone,
    role: u.role,
    approved: u.reviewStatus === "APPROVED",
    reviewStatus: u.reviewStatus,
    staffRole: limited && u.staffRole ? { id: u.staffRole.id, name: u.staffRole.name } : null,
    permissions: limited ? (u.staffRole?.permissions ?? []) : null,
  };
}
function object(body: unknown) {
  if (!body || typeof body !== "object" || Array.isArray(body))
    throw new BadRequestException("Ma’lumot formati noto‘g‘ri");
  return body as Record<string, unknown>;
}
export function phoneNumber(value: unknown) {
  if (
    typeof value !== "string" ||
    value.length > 30 ||
    !/^[+\d\s()-]+$/.test(value)
  )
    throw new BadRequestException("Telefonni +998 bilan kiriting");
  let n = value.replace(/[\s()-]/g, "");
  if (/^998\d{9}$/.test(n)) n = "+" + n;
  if (!/^\+998\d{9}$/.test(n))
    throw new BadRequestException("Telefonni +998 bilan kiriting");
  return n;
}
export async function current(req: Request) {
  const t = token(req);
  if (!t) throw new UnauthorizedException();
  const s = await db.session.findUnique({
    where: { tokenHash: digest(t) },
    include: { user: { include: { staffRole: true } } },
  });
  if (!s || s.expiresAt <= new Date() || !s.user.active)
    throw new UnauthorizedException();
  return s.user;
}
async function session(u: Account, req: Request, res: Response) {
  const t = randomBytes(32).toString("hex");
  const expiresAt = new Date(Date.now() + 8 * 3600000);
  await db.$transaction([
    db.session.deleteMany({ where: { tokenHash: digest(token(req)) } }),
    db.session.create({
      data: { tokenHash: digest(t), userId: u.id, expiresAt },
    }),
  ]);
  res.cookie("edunis_session", t, {
    httpOnly: true,
    sameSite: "strict",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires: expiresAt,
  });
  return safe(u);
}
@Controller("api")
export class AuthController {
  @Get("health") health() {
    return { status: "ok", service: "edunis-api" };
  }
  @Post("auth/login") async login(
    @Body() body: unknown,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    return session(await credentials(body), req, res);
  }
  /** Mobile sign-in: the app keeps the returned token in secure storage and sends it as a Bearer header. */
  @Post("auth/mobile/login") async mobileLogin(@Body() body: unknown) {
    const u = await credentials(body);
    const t = randomBytes(32).toString("hex");
    const expiresAt = new Date(Date.now() + MOBILE_DAYS * 86400000);
    await db.session.create({ data: { tokenHash: digest(t), userId: u.id, expiresAt } });
    return { token: t, expiresAt, user: safe(u) };
  }
  /** Change one's own password; every other session of the account is signed out. */
  @Post("auth/password") async password(@Req() req: Request, @Body() body: unknown) {
    const u = await current(req);
    const b = object(body);
    if (Object.keys(b).some((k) => !["current", "next"].includes(k)) || typeof b.current !== "string" || typeof b.next !== "string")
      throw new BadRequestException("Joriy va yangi parolni kiriting");
    if (b.next.length < 8 || b.next.length > 256) throw new BadRequestException("Yangi parol kamida 8 belgi bo‘lsin");
    if (!(await verify(b.current, u.passwordHash))) throw new BadRequestException("Joriy parol noto‘g‘ri");
    await db.$transaction([
      db.user.update({ where: { id: u.id }, data: { passwordHash: await hash(b.next) } }),
      db.session.deleteMany({ where: { userId: u.id, NOT: { tokenHash: digest(token(req)) } } }),
    ]);
    return { ok: true };
  }
  @Get("auth/me") async me(@Req() req: Request) {
    return safe(await current(req));
  }
  @Post("auth/logout") async logout(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    await db.session.deleteMany({ where: { tokenHash: digest(token(req)) } });
    res.clearCookie("edunis_session", { path: "/" });
    return { ok: true };
  }
  @Get("admin/overview") async overview(@Req() req: Request) {
    const u = await current(req);
    if (u.role !== "ADMIN") throw new ForbiddenException();
    return {
      modules: ["O‘quv", "Ma’naviy-ma’rifiy", "Yutuqlar", "Moliya", "Qabul"],
      stage: "foundation",
    };
  }
  @Get("portal/overview") async portal(@Req() req: Request) {
    const u = await current(req);
    if (
      !["PARENT", "STUDENT"].includes(u.role) ||
      u.reviewStatus !== "APPROVED"
    )
      throw new ForbiddenException("Maktab tasdig‘i kutilmoqda");
    return { stage: "not-configured", records: [] };
  }
}
/** Phone + password check shared by the web and the mobile sign-in. */
async function credentials(body: unknown) {
    const b = object(body);
    if (typeof b.password !== "string" || b.password.length > 256)
      throw new BadRequestException("Parolni kiriting");
    // Every account (staff and family) signs in with phone + password; accounts are created by an administrator.
    if (Object.keys(b).some((k) => !["phone", "password"].includes(k)))
      throw new BadRequestException("Telefon raqam va parolni kiriting");
    const u = await db.user.findUnique({ where: { phone: phoneNumber(b.phone) }, include: { staffRole: true } });
    const valid = await verify(b.password, u?.passwordHash || (await dummy));
    if (!u || !u.active || !valid)
      throw new UnauthorizedException("Kirish ma’lumotlari noto‘g‘ri");
    return u;
}
