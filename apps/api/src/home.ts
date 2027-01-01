import { BadRequestException, Body, Controller, Get, Post, Req } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import type { Request } from "express";
import { current } from "./auth";
import { db } from "./database";

const MAX = 100;
const WIDGET = /^[a-z][a-z0-9-]{1,39}$/;

/**
 * The home page layout of the signed-in account: widget ids in order. The web app owns the catalogue and
 * skips ids it does not know or the account may no longer see; the data behind a widget is guarded by its own route.
 */
@Controller("api/home")
export class HomeController {
  @Get() async get(@Req() req: Request) {
    const u = await current(req);
    return { widgets: u.homeWidgets };
  }

  /** widgets: null goes back to the default set. */
  @Post() async save(@Req() req: Request, @Body() raw: unknown) {
    const u = await current(req);
    const b = raw as { widgets?: unknown } | null;
    if (!b || typeof b !== "object" || Array.isArray(b) || Object.keys(b).some((k) => k !== "widgets") || b.widgets === undefined)
      throw new BadRequestException("Ma’lumot formati noto‘g‘ri");
    const w = b.widgets;
    if (w !== null) {
      if (!Array.isArray(w) || w.length > MAX || w.some((x) => typeof x !== "string" || !WIDGET.test(x))) throw new BadRequestException("Vidjetlar ro‘yxati noto‘g‘ri");
      if (new Set(w).size !== w.length) throw new BadRequestException("Vidjet takrorlangan");
    }
    await db.user.update({ where: { id: u.id }, data: { homeWidgets: w === null ? Prisma.DbNull : (w as string[]) } });
    return { widgets: w };
  }
}
