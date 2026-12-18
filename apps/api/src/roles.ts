import { Controller, Get, Post, Req, Body, Param, BadRequestException, ConflictException, ForbiddenException, NotFoundException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import type { Request } from "express";
import { current } from "./auth";
import { db } from "./database";
import { fields, text } from "./academics";
import { optText } from "./school";
import { CATALOG, cleanPermissions, isBoss } from "./permissions";

/** Only the school owner (an administrator without a staff role) manages roles. */
export async function boss(req: Request) {
  const u = await current(req);
  if (!isBoss(u)) throw new ForbiddenException("Rollarni faqat maktab rahbari boshqaradi");
  return u;
}

function roleData(raw: unknown) {
  const b = fields(raw, ["name", "description", "permissions"]);
  const permissions = cleanPermissions(b.permissions);
  if (!permissions) throw new BadRequestException("Ruxsatlar ro‘yxati noto‘g‘ri");
  if (!permissions.length) throw new BadRequestException("Kamida bitta ruxsat belgilang");
  return { name: text(b.name, 60), description: optText(b.description, 300), permissions };
}
function known<T>(fn: () => Promise<T>) {
  return fn().catch((e) => {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") throw new ConflictException("Bu nomli rol allaqachon bor");
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2025") throw new NotFoundException("Rol topilmadi");
    throw e;
  });
}

@Controller("api/roles")
export class RolesController {
  @Get() async list(@Req() req: Request) {
    await boss(req);
    const roles = await db.staffRole.findMany({
      orderBy: { name: "asc" },
      include: { users: { where: { active: true }, select: { id: true, name: true, phone: true }, orderBy: { name: "asc" } } },
    });
    return { catalog: CATALOG, items: roles };
  }

  @Post() async create(@Req() req: Request, @Body() raw: unknown) {
    const actor = await boss(req),
      data = roleData(raw);
    return known(() =>
      db.$transaction(async (tx) => {
        const r = await tx.staffRole.create({ data });
        await tx.academicAudit.create({ data: { actorId: actor.id, action: "ROLE_CREATED", entityId: r.id, details: { name: r.name, permissions: r.permissions } } });
        return r;
      }),
    );
  }

  @Post(":id/update") async update(@Req() req: Request, @Param("id") id: string, @Body() raw: unknown) {
    const actor = await boss(req),
      data = roleData(raw);
    return known(() =>
      db.$transaction(async (tx) => {
        const r = await tx.staffRole.update({ where: { id }, data });
        await tx.academicAudit.create({ data: { actorId: actor.id, action: "ROLE_UPDATED", entityId: id, details: { name: r.name, permissions: r.permissions } } });
        return r;
      }),
    );
  }

  @Post(":id/delete") async remove(@Req() req: Request, @Param("id") id: string) {
    const actor = await boss(req);
    return known(() =>
      db.$transaction(async (tx) => {
        const used = await tx.user.count({ where: { staffRoleId: id } });
        // Removing the role would silently give its holders full access, so it must be emptied first.
        if (used) throw new ConflictException(`Bu rol ${used} ta xodimga biriktirilgan. Avval ularni boshqa rolga o‘tkazing.`);
        const r = await tx.staffRole.delete({ where: { id } });
        await tx.academicAudit.create({ data: { actorId: actor.id, action: "ROLE_DELETED", entityId: id, details: { name: r.name } } });
        return { ok: true };
      }),
    );
  }
}
