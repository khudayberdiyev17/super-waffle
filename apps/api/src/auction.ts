/**
 * NIS auction: gifts go to the highest bid, live on the site and on a big screen in the hall.
 *
 * A bid takes the coins at once, so nobody can promise coins they do not have. When a higher bid comes,
 * the previous leader's coins return in the same transaction. Each pupil has at most two ledger rows per
 * auction (academic and system part), voided while they are not leading; every bid is kept in AuctionBid.
 */
import { BadRequestException, Body, ConflictException, Controller, ForbiddenException, Get, NotFoundException, Param, Post, Query, Req } from "@nestjs/common";
import type { Request } from "express";
import type { Prisma } from "@prisma/client";
import { db } from "./database";
import { admin, fields, text } from "./academics";
import { audit } from "./learning";
import { child } from "./cabinet";
import { optText, pageOf } from "./school";
import { today } from "./school-date";
import { balancesOf, checkImage, coinRules, dropImage, flat, int, lockCoins, studentSelect } from "./coins";

type Tx = Prisma.TransactionClient;
const PAGE = 20;
/** A bid in the last seconds moves the end, so the lot goes to the highest bid, not to the fastest finger. */
const OVERTIME = 30_000;
const MAX = 1_000_000;

/** System coins a bid may contain. */
const systemPart = (amount: number, share: number) => Math.floor((amount * share) / 100);
const minBid = (a: { leaderId: string | null; price: number; startPrice: number; step: number }) => (a.leaderId ? a.price + a.step : a.startPrice);

/** Closes lots whose time is over. The leader's coins are already taken, so only the status changes. */
export async function closeAuctions(tx: Tx | typeof db = db) {
  const over = { status: "OPEN", endsAt: { lte: new Date() } };
  await tx.auction.updateMany({ where: { ...over, leaderId: { not: null } }, data: { status: "SOLD" } });
  await tx.auction.updateMany({ where: { ...over, leaderId: null }, data: { status: "UNSOLD" } });
}

/** Holds the row, so a lot cannot close or be handed over while a bid or a cancellation is being written. */
async function lotForUpdate(tx: Tx, id: string) {
  await tx.$queryRaw`SELECT 1 FROM "Auction" WHERE "id" = ${id} FOR UPDATE`;
  return tx.auction.findUnique({ where: { id } });
}

const ledgerKey = (auctionId: string, studentId: string, kind: string) => `auction:${auctionId}:${studentId}:${kind}`;

async function release(tx: Tx, auctionId: string, studentId: string, why: string, byId: string | null = null) {
  await tx.coinEntry.updateMany({
    where: { key: { in: ["ACADEMIC", "SYSTEM"].map((k) => ledgerKey(auctionId, studentId, k)) }, voidedAt: null },
    data: { voidedAt: new Date(), voidedById: byId, voidReason: why },
  });
}

const lotInclude = () =>
  ({
    leader: { select: studentSelect() },
    bids: { orderBy: { amount: "desc" }, take: 8, select: { id: true, amount: true, createdAt: true, student: { select: studentSelect() } } },
    _count: { select: { bids: true } },
  }) satisfies Prisma.AuctionInclude;
type Lot = Prisma.AuctionGetPayload<{ include: ReturnType<typeof lotInclude> }>;

/** Everyone sees who bids, by name and class only. */
const bidder = (s: Parameters<typeof flat>[0]) => {
  const { id, fullName, className } = flat(s);
  return { id, fullName, className };
};

function view(a: Lot) {
  return {
    id: a.id,
    name: a.name,
    description: a.description,
    imageId: a.imageId,
    startPrice: a.startPrice,
    step: a.step,
    startsAt: a.startsAt,
    endsAt: a.endsAt,
    status: a.status,
    price: a.price,
    minBid: minBid(a),
    note: a.note,
    leader: a.leader ? bidder(a.leader) : null,
    bidCount: a._count.bids,
    bids: a.bids.map((b) => ({ id: b.id, amount: b.amount, createdAt: b.createdAt, student: bidder(b.student) })),
  };
}

@Controller("api/coins")
export class AuctionController {
  /* ───── Pupil and parent ───── */

  /** Open and coming lots, and those that ended in the last two weeks. */
  @Get("auctions/:studentId") async list(@Req() req: Request, @Param("studentId") id: string) {
    const { user } = await child(req, id);
    await closeAuctions();
    const [rules, balances, lots] = await Promise.all([
      coinRules(),
      balancesOf(db, id),
      db.auction.findMany({
        where: { OR: [{ status: "OPEN" }, { status: { in: ["SOLD", "GIVEN", "UNSOLD"] }, endsAt: { gte: new Date(Date.now() - 14 * 86400000) } }] },
        include: lotInclude(),
        orderBy: { endsAt: "asc" },
        take: 60,
      }),
    ]);
    const items = lots.map(view);
    return { now: new Date(), ...balances, share: rules.auctionShare, canBid: user.role === "STUDENT", items: [...items.filter((i) => i.status === "OPEN"), ...items.filter((i) => i.status !== "OPEN").reverse()] };
  }

  @Post("bid") async bid(@Req() req: Request, @Body() raw: unknown) {
    const b = fields(raw, ["studentId", "auctionId", "amount", "system"]);
    const studentId = text(b.studentId, 60),
      auctionId = text(b.auctionId, 60),
      amount = int(b.amount, 1, MAX, "Taklif"),
      system = int(b.system, 0, MAX, "Tizim coin");
    const { user } = await child(req, studentId);
    if (user.role !== "STUDENT") throw new ForbiddenException("Taklifni o‘quvchi o‘z akkauntidan beradi");
    return db.$transaction(async (tx) => {
      await lockCoins(tx);
      const now = new Date();
      const a = await lotForUpdate(tx, auctionId);
      if (!a) throw new NotFoundException("Auksion topilmadi");
      if (a.status !== "OPEN" || a.endsAt <= now) throw new ConflictException("Savdo tugagan");
      if (a.startsAt > now) throw new ConflictException("Savdo hali boshlanmagan");
      if (a.leaderId === studentId) throw new ConflictException("Hozir sizning taklifingiz eng yuqori");
      if (!(await tx.student.findFirst({ where: { id: studentId, archivedAt: null } }))) throw new ConflictException("O‘quvchi arxivda");
      if (amount < minBid(a)) throw new ConflictException(`Taklif kamida ${minBid(a)} coin bo‘lsin`);
      const { auctionShare } = await coinRules(tx);
      if (system > systemPart(amount, auctionShare)) throw new BadRequestException(`Tizim coin narxning ${auctionShare}% idan oshmaydi`);
      const have = await balancesOf(tx, studentId);
      if (have.system < system) throw new ConflictException("Tizim coin yetarli emas");
      if (have.academic < amount - system) throw new ConflictException("Akademik coin yetarli emas");

      if (a.leaderId) await release(tx, a.id, a.leaderId, "Undan yuqori taklif berildi");
      const onDate = new Date(today() + "T00:00:00Z");
      for (const [kind, n] of [["ACADEMIC", amount - system], ["SYSTEM", system]] as const) {
        if (!n) continue;
        const key = ledgerKey(a.id, studentId, kind);
        const data = { amount: -n, onDate, voidedAt: null, voidedById: null, voidReason: "" };
        await tx.coinEntry.upsert({ where: { key }, create: { ...data, key, kind, studentId, source: "SPEND", reason: `NIS auksion: ${a.name}` }, update: data });
      }
      await tx.auctionBid.create({ data: { auctionId: a.id, studentId, amount, system } });
      const end = new Date(now.getTime() + OVERTIME);
      await tx.auction.update({ where: { id: a.id }, data: { price: amount, leaderId: studentId, ...(a.endsAt < end ? { endsAt: end } : {}) } });
      return { ok: true, ...(await balancesOf(tx, studentId)) };
    });
  }

  /* ───── Administration ───── */

  @Get("admin/auctions") async all(@Req() req: Request, @Query("page") p: unknown) {
    await admin(req);
    await closeAuctions();
    const page = pageOf(p);
    const [lots, total, rules] = await Promise.all([db.auction.findMany({ include: lotInclude(), orderBy: [{ endsAt: "desc" }, { id: "asc" }], skip: (page - 1) * PAGE, take: PAGE }), db.auction.count(), coinRules()]);
    return { now: new Date(), share: rules.auctionShare, items: lots.map(view), total, page, pageSize: PAGE };
  }

  /** One lot for the big screen, asked every second. */
  @Get("admin/auctions/:id") async one(@Req() req: Request, @Param("id") id: string) {
    await admin(req);
    await closeAuctions();
    const a = await db.auction.findUnique({ where: { id }, include: lotInclude() });
    if (!a) throw new NotFoundException("Auksion topilmadi");
    return { now: new Date(), lot: view(a) };
  }

  @Post("admin/auctions") create(@Req() req: Request, @Body() raw: unknown) {
    return this.save(req, null, raw);
  }
  @Post("admin/auctions/:id") update(@Req() req: Request, @Param("id") id: string, @Body() raw: unknown) {
    return this.save(req, id, raw);
  }
  private async save(req: Request, id: string | null, raw: unknown) {
    const u = await admin(req);
    const b = fields(raw, ["name", "description", "imageId", "startPrice", "step", "startsAt", "endsAt"]);
    const when = (v: unknown, label: string) => {
      const d = typeof v === "string" && /^\d{4}-\d\d-\d\dT\d\d:\d\d/.test(v) ? new Date(v) : new Date(NaN);
      if (Number.isNaN(d.getTime())) throw new BadRequestException(`${label}ni tanlang`);
      return d;
    };
    const data = {
      name: text(b.name, 80),
      description: optText(b.description, 400) ?? "",
      imageId: optText(b.imageId, 60),
      startPrice: int(b.startPrice, 1, MAX, "Boshlang‘ich narx"),
      step: int(b.step, 1, 10000, "Narx qadami"),
      startsAt: when(b.startsAt, "Boshlanish vaqti"),
      endsAt: when(b.endsAt, "Tugash vaqti"),
    };
    if (data.endsAt <= new Date()) throw new BadRequestException("Tugash vaqti o‘tib ketgan");
    if (data.endsAt.getTime() - data.startsAt.getTime() < 60000) throw new BadRequestException("Savdo kamida 1 daqiqa davom etsin");
    return db.$transaction(async (tx) => {
      await lockCoins(tx);
      await closeAuctions(tx);
      const old = id ? await tx.auction.findUnique({ where: { id }, include: { _count: { select: { bids: true } } } }) : null;
      if (id && !old) throw new NotFoundException("Auksion topilmadi");
      if (old && old.status !== "OPEN") throw new ConflictException("Tugagan savdo o‘zgartirilmaydi");
      if (old?._count.bids) throw new ConflictException("Taklif tushgan savdo o‘zgartirilmaydi. Kerak bo‘lsa bekor qiling.");
      if (data.imageId && data.imageId !== old?.imageId) await checkImage(tx, data.imageId, u.id);
      const saved = id ? await tx.auction.update({ where: { id }, data }) : await tx.auction.create({ data });
      if (old?.imageId && old.imageId !== data.imageId) await dropImage(tx, old.imageId);
      await audit(tx, u, id ? "AUCTION_UPDATED" : "AUCTION_CREATED", saved.id, { name: data.name, startPrice: data.startPrice, step: data.step, endsAt: data.endsAt.toISOString() });
      return { id: saved.id };
    });
  }

  @Post("admin/auctions/:id/give") async give(@Req() req: Request, @Param("id") id: string) {
    const u = await admin(req);
    await closeAuctions();
    return db.$transaction(async (tx) => {
      const r = await tx.auction.updateMany({ where: { id, status: "SOLD" }, data: { status: "GIVEN", handledAt: new Date(), handledById: u.id } });
      if (!r.count) throw new ConflictException("Bu savdoda topshiriladigan sovg‘a yo‘q");
      await audit(tx, u, "AUCTION_GIVEN", id, {});
      return { ok: true };
    });
  }

  /** Stops an open lot or takes back a sold one that was not handed over; the leader's coins return. */
  @Post("admin/auctions/:id/cancel") async cancel(@Req() req: Request, @Param("id") id: string, @Body() raw: unknown) {
    const u = await admin(req);
    const note = text(fields(raw, ["note"]).note, 200);
    return db.$transaction(async (tx) => {
      await lockCoins(tx);
      const a = await lotForUpdate(tx, id);
      if (!a) throw new NotFoundException("Auksion topilmadi");
      if (a.status !== "OPEN" && a.status !== "SOLD") throw new ConflictException("Bu savdo allaqachon yopilgan");
      if (a.leaderId) await release(tx, a.id, a.leaderId, "Auksion bekor qilindi", u.id);
      await tx.auction.update({ where: { id }, data: { status: "CANCELLED", note, handledAt: new Date(), handledById: u.id } });
      await audit(tx, u, "AUCTION_CANCELLED", id, { note });
      return { ok: true };
    });
  }
}
