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
import { Prisma, type MoneyKind } from "@prisma/client";
import { current } from "./auth";
import { fields, text, date } from "./academics";
import { optText, pageOf } from "./school";
import { db } from "./database";
import { today } from "./school-date";

type Tx = Prisma.TransactionClient | typeof db;
const PAGE = 25;
const MAX_AMOUNT = 2_000_000_000;
const ACCOUNT_TYPES = ["CASH", "CARD", "BANK", "ONLINE"] as const;

/* ───────────── guards & parsers ───────────── */
/** Finance is open to administrators and the dedicated finance role. */
async function finance(req: Request) {
  const u = await current(req);
  if (!["ADMIN", "FINANCE"].includes(u.role)) throw new ForbiddenException();
  return u;
}
function money(v: unknown, label = "Summa", min = 1) {
  if (typeof v !== "number" || !Number.isInteger(v) || v < min || v > MAX_AMOUNT)
    throw new BadRequestException(`${label} ${min.toLocaleString("ru-RU")}–${MAX_AMOUNT.toLocaleString("ru-RU")} so‘m oralig‘ida butun son bo‘lsin`);
  return v;
}
/** "YYYY-MM" → first day of that month (UTC date). */
function month(v: unknown, label = "Oy") {
  if (typeof v !== "string" || !/^\d{4}-(0[1-9]|1[0-2])$/.test(v)) throw new BadRequestException(`${label} YYYY-MM formatida bo‘lsin`);
  return new Date(v + "-01T00:00:00Z");
}
const monthKey = (d: Date) => d.toISOString().slice(0, 7);
const dayKey = (d: Date) => d.toISOString().slice(0, 10);
const addMonths = (d: Date, n: number) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + n, 1));
const monthsBetween = (a: Date, b: Date) => (b.getUTCFullYear() - a.getUTCFullYear()) * 12 + b.getUTCMonth() - a.getUTCMonth();
const thisMonth = () => month(today().slice(0, 7));
function optId(v: unknown) {
  if (v === undefined || v === null || v === "") return null;
  if (typeof v !== "string" || v.length > 60) throw new BadRequestException("Identifikator noto‘g‘ri");
  return v;
}
function oneOf<T extends string>(v: unknown, list: readonly T[], label: string): T {
  if (typeof v !== "string" || !list.includes(v as T)) throw new BadRequestException(`${label} noto‘g‘ri`);
  return v as T;
}
/** Serialises every money-moving write so balance checks cannot race. */
async function lock(tx: Prisma.TransactionClient) {
  await tx.$queryRaw`SELECT pg_advisory_xact_lock(81726354)::text`;
}
async function audit(tx: Prisma.TransactionClient, actorId: string, action: string, entityId: string, details: Prisma.InputJsonObject) {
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

/* ───────────── shared calculations ───────────── */
/** Balance of every cash account, optionally counting only operations before a date. */
async function accountBalances(tx: Tx, before?: Date) {
  const on = before ? { occurredOn: { lt: before } } : {};
  const [own, incoming] = await Promise.all([
    tx.financeTransaction.groupBy({ by: ["accountId", "kind"], where: { voidedAt: null, ...on }, _sum: { amount: true } }),
    tx.financeTransaction.groupBy({ by: ["toAccountId"], where: { voidedAt: null, kind: "TRANSFER", ...on }, _sum: { amount: true } }),
  ]);
  const map = new Map<string, number>();
  const add = (id: string, n: number) => map.set(id, (map.get(id) ?? 0) + n);
  for (const r of own) add(r.accountId, (r.kind === "INCOME" ? 1 : -1) * (r._sum.amount ?? 0));
  for (const r of incoming) if (r.toAccountId) add(r.toAccountId, r._sum.amount ?? 0);
  return map;
}
async function balanceOf(tx: Tx, accountId: string) {
  return (await accountBalances(tx)).get(accountId) ?? 0;
}

/**
 * Creates the monthly tuition charges of every contract up to the current month.
 * Charges are stored (not derived) so a later fee change never rewrites history.
 */
export async function accrue(tx: Tx = db) {
  const cur = thisMonth();
  const contracts = await tx.studentContract.findMany({
    where: { startsOn: { lte: cur } },
    select: { id: true, studentId: true, monthlyFee: true, discount: true, startsOn: true, endsOn: true, _count: { select: { charges: true } } },
  });
  const rows: Prisma.StudentChargeCreateManyInput[] = [];
  for (const c of contracts) {
    const last = c.endsOn < cur ? c.endsOn : cur;
    const expected = monthsBetween(c.startsOn, last) + 1;
    if (c._count.charges >= expected) continue;
    for (let i = 0; i < expected; i++) rows.push({ contractId: c.id, studentId: c.studentId, month: addMonths(c.startsOn, i), amount: c.monthlyFee - c.discount });
  }
  if (rows.length) await tx.studentCharge.createMany({ data: rows, skipDuplicates: true });
}

/** Charged / paid / balance per student (positive balance = debt). */
export async function studentBalances(tx: Tx, ids?: string[]) {
  const sw = ids ? { studentId: { in: ids } } : {};
  const [charges, pays] = await Promise.all([
    tx.studentCharge.groupBy({ by: ["studentId"], where: sw, _sum: { amount: true } }),
    tx.financeTransaction.groupBy({
      by: ["studentId", "kind"],
      where: { voidedAt: null, kind: { in: ["INCOME", "EXPENSE"] }, ...(ids ? { studentId: { in: ids } } : { studentId: { not: null } }) },
      _sum: { amount: true },
    }),
  ]);
  const map = new Map<string, { charged: number; paid: number; balance: number }>();
  const get = (id: string) => map.get(id) ?? (map.set(id, { charged: 0, paid: 0, balance: 0 }).get(id) as { charged: number; paid: number; balance: number });
  for (const c of charges) get(c.studentId).charged += c._sum.amount ?? 0;
  for (const p of pays) if (p.studentId) get(p.studentId).paid += (p.kind === "INCOME" ? 1 : -1) * (p._sum.amount ?? 0);
  for (const v of map.values()) v.balance = v.charged - v.paid;
  return map;
}

const txSelect = {
  id: true,
  kind: true,
  amount: true,
  occurredOn: true,
  note: true,
  createdAt: true,
  voidedAt: true,
  voidReason: true,
  payrollMonth: true,
  account: { select: { id: true, name: true, type: true } },
  toAccount: { select: { id: true, name: true, type: true } },
  category: { select: { id: true, name: true, system: true } },
  student: { select: { id: true, fullName: true, code: true } },
  employee: { select: { id: true, name: true } },
  createdBy: { select: { id: true, name: true } },
} satisfies Prisma.FinanceTransactionSelect;

/** Shared write path for every money movement (manual entries, tuition payments, salaries). */
async function createTransaction(
  tx: Prisma.TransactionClient,
  actorId: string,
  d: {
    kind: MoneyKind;
    amount: number;
    occurredOn: Date;
    accountId: string;
    toAccountId?: string | null;
    categoryId?: string | null;
    studentId?: string | null;
    employeeId?: string | null;
    payrollMonth?: Date | null;
    note?: string;
  },
) {
  await lock(tx);
  if (dayKey(d.occurredOn) > today()) throw new BadRequestException("Kelajakdagi sana bilan amal kiritib bo‘lmaydi");
  const account = await tx.cashAccount.findUnique({ where: { id: d.accountId } });
  if (!account?.active) throw new BadRequestException("Kassani tanlang");
  if (d.kind === "TRANSFER") {
    if (!d.toAccountId || d.toAccountId === d.accountId) throw new BadRequestException("Qabul qiluvchi boshqa kassani tanlang");
    const to = await tx.cashAccount.findUnique({ where: { id: d.toAccountId } });
    if (!to?.active) throw new BadRequestException("Qabul qiluvchi kassa topilmadi");
    if (d.categoryId || d.studentId || d.employeeId) throw new BadRequestException("O‘tkazmada kategoriya bo‘lmaydi");
  } else {
    if (d.toAccountId) throw new BadRequestException("Faqat o‘tkazmada ikkinchi kassa bo‘ladi");
    const cat = d.categoryId ? await tx.financeCategory.findUnique({ where: { id: d.categoryId } }) : null;
    if (!cat || cat.kind !== d.kind || !cat.active) throw new BadRequestException("Kategoriyani tanlang");
    if (d.studentId && !(await tx.student.findUnique({ where: { id: d.studentId }, select: { id: true } }))) throw new BadRequestException("O‘quvchi topilmadi");
    if (d.employeeId) {
      if (d.kind !== "EXPENSE") throw new BadRequestException("Xodim faqat chiqimga bog‘lanadi");
      if (!(await tx.user.findUnique({ where: { id: d.employeeId }, select: { id: true } }))) throw new BadRequestException("Xodim topilmadi");
    }
    if (cat.system === "TUITION" && !d.studentId) throw new BadRequestException("O‘qish to‘lovi uchun o‘quvchini tanlang");
    if (cat.system === "SALARY" && (!d.employeeId || !d.payrollMonth)) throw new BadRequestException("Ish haqi uchun xodim va oyni tanlang");
  }
  if (d.kind !== "INCOME") {
    const bal = await balanceOf(tx, d.accountId);
    if (bal < d.amount)
      throw new BadRequestException(`“${account.name}”da yetarli mablag‘ yo‘q. Qoldiq: ${bal.toLocaleString("ru-RU")} so‘m`);
  }
  const t = await tx.financeTransaction.create({
    data: {
      kind: d.kind,
      amount: d.amount,
      occurredOn: d.occurredOn,
      accountId: d.accountId,
      toAccountId: d.toAccountId ?? null,
      categoryId: d.categoryId ?? null,
      studentId: d.studentId ?? null,
      employeeId: d.employeeId ?? null,
      payrollMonth: d.payrollMonth ?? null,
      note: d.note ?? "",
      createdById: actorId,
    },
    select: txSelect,
  });
  await audit(tx, actorId, "FIN_TX_CREATED", t.id, { kind: d.kind, amount: d.amount, accountId: d.accountId });
  return t;
}

/* ───────────── controller ───────────── */
@Controller("api/finance")
export class FinanceController {
  /* overview (Kassa page) */
  @Get("overview") async overview(@Req() req: Request) {
    await finance(req);
    await accrue();
    const day = date(today()),
      m0 = thisMonth(),
      m1 = addMonths(m0, 1);
    const [accounts, bal, todayRows, monthRows, recent, balances, accrued] = await Promise.all([
      db.cashAccount.findMany({ orderBy: [{ active: "desc" }, { createdAt: "asc" }] }),
      accountBalances(db),
      db.financeTransaction.groupBy({ by: ["accountId", "kind"], where: { voidedAt: null, occurredOn: day }, _sum: { amount: true }, _count: true }),
      db.financeTransaction.findMany({
        // Opening balances are filtered below: a SQL NOT on a nullable column would also drop custom categories.
        where: { voidedAt: null, kind: { in: ["INCOME", "EXPENSE"] }, occurredOn: { gte: m0, lt: m1 } },
        select: { kind: true, amount: true, category: { select: { system: true } } },
      }),
      db.financeTransaction.findMany({ select: txSelect, orderBy: [{ createdAt: "desc" }], take: 8 }),
      studentBalances(db),
      db.studentCharge.aggregate({ where: { month: m0 }, _sum: { amount: true } }),
    ]);
    const incoming = await db.financeTransaction.groupBy({ by: ["toAccountId"], where: { voidedAt: null, kind: "TRANSFER", occurredOn: day }, _sum: { amount: true } });
    const debts = [...balances.values()].filter((b) => b.balance > 0);
    const sum = (rows: typeof monthRows, k: MoneyKind, sys?: string) =>
      rows.filter((r) => r.kind === k && r.category?.system !== "OPENING" && (!sys || r.category?.system === sys)).reduce((a, r) => a + r.amount, 0);
    return {
      accounts: accounts.map((a) => {
        const rows = todayRows.filter((r) => r.accountId === a.id);
        const inToday = (rows.find((r) => r.kind === "INCOME")?._sum.amount ?? 0) + (incoming.find((r) => r.toAccountId === a.id)?._sum.amount ?? 0);
        const outToday = (rows.find((r) => r.kind === "EXPENSE")?._sum.amount ?? 0) + (rows.find((r) => r.kind === "TRANSFER")?._sum.amount ?? 0);
        return { ...a, balance: bal.get(a.id) ?? 0, inToday, outToday, opsToday: rows.reduce((x, r) => x + r._count, 0) };
      }),
      total: [...bal.values()].reduce((a, b) => a + b, 0),
      month: {
        key: monthKey(m0),
        income: sum(monthRows, "INCOME"),
        expense: sum(monthRows, "EXPENSE"),
        tuition: sum(monthRows, "INCOME", "TUITION"),
        accrued: accrued._sum.amount ?? 0,
      },
      debt: { total: debts.reduce((a, b) => a + b.balance, 0), students: debts.length },
      recent,
    };
  }

  /* cash accounts */
  @Get("accounts") async accounts(@Req() req: Request) {
    await finance(req);
    const [list, bal] = await Promise.all([db.cashAccount.findMany({ orderBy: [{ active: "desc" }, { createdAt: "asc" }] }), accountBalances(db)]);
    return list.map((a) => ({ ...a, balance: bal.get(a.id) ?? 0 }));
  }
  @Post("accounts") async createAccount(@Req() req: Request, @Body() body: unknown) {
    const u = await finance(req),
      b = fields(body, ["name", "type", "opening"]);
    const name = text(b.name, 60),
      type = oneOf(b.type, ACCOUNT_TYPES, "Kassa turi"),
      opening = b.opening === undefined || b.opening === null || b.opening === 0 ? 0 : money(b.opening, "Boshlang‘ich qoldiq");
    return known(() =>
      db.$transaction(async (tx) => {
        const a = await tx.cashAccount.create({ data: { name, type } });
        if (opening) {
          const cat = await tx.financeCategory.findUniqueOrThrow({ where: { system: "OPENING" } });
          await createTransaction(tx, u.id, { kind: "INCOME", amount: opening, occurredOn: date(today()), accountId: a.id, categoryId: cat.id, note: "Boshlang‘ich qoldiq" });
        }
        await audit(tx, u.id, "FIN_ACCOUNT_CREATED", a.id, { name, type, opening });
        return a;
      }),
    );
  }
  @Post("accounts/:id/update") async updateAccount(@Req() req: Request, @Param("id") id: string, @Body() body: unknown) {
    const u = await finance(req),
      b = fields(body, ["name", "type", "active"]);
    const data: Prisma.CashAccountUpdateInput = {};
    if (b.name !== undefined) data.name = text(b.name, 60);
    if (b.type !== undefined) data.type = oneOf(b.type, ACCOUNT_TYPES, "Kassa turi");
    if (b.active !== undefined) {
      if (typeof b.active !== "boolean") throw new BadRequestException("Holat noto‘g‘ri");
      data.active = b.active;
    }
    return known(() =>
      db.$transaction(async (tx) => {
        await lock(tx);
        if (data.active === false && (await balanceOf(tx, id)) !== 0) throw new ConflictException("Kassani yopishdan oldin qoldiqni boshqa kassaga o‘tkazing");
        const a = await tx.cashAccount.update({ where: { id }, data });
        await audit(tx, u.id, "FIN_ACCOUNT_UPDATED", id, { ...b } as Prisma.InputJsonObject);
        return a;
      }),
    );
  }

  /* categories */
  @Get("categories") async categories(@Req() req: Request) {
    await finance(req);
    return db.financeCategory.findMany({
      include: { _count: { select: { transactions: { where: { voidedAt: null } } } } },
      orderBy: [{ kind: "asc" }, { system: { sort: "asc", nulls: "last" } }, { name: "asc" }],
    });
  }
  @Post("categories") async createCategory(@Req() req: Request, @Body() body: unknown) {
    const u = await finance(req),
      b = fields(body, ["name", "kind"]);
    const data = { name: text(b.name, 60), kind: oneOf(b.kind, ["INCOME", "EXPENSE"] as const, "Turi") };
    return known(() =>
      db.$transaction(async (tx) => {
        const c = await tx.financeCategory.create({ data });
        await audit(tx, u.id, "FIN_CATEGORY_CREATED", c.id, data);
        return c;
      }),
    );
  }
  @Post("categories/:id/update") async updateCategory(@Req() req: Request, @Param("id") id: string, @Body() body: unknown) {
    const u = await finance(req),
      b = fields(body, ["name", "active"]);
    const data: Prisma.FinanceCategoryUpdateInput = {};
    if (b.name !== undefined) data.name = text(b.name, 60);
    if (b.active !== undefined) {
      if (typeof b.active !== "boolean") throw new BadRequestException("Holat noto‘g‘ri");
      data.active = b.active;
    }
    return known(() =>
      db.$transaction(async (tx) => {
        const c = await tx.financeCategory.findUniqueOrThrow({ where: { id } });
        if (c.system && data.active === false) throw new ConflictException("Tizim kategoriyasini o‘chirib bo‘lmaydi");
        const r = await tx.financeCategory.update({ where: { id }, data });
        await audit(tx, u.id, "FIN_CATEGORY_UPDATED", id, { ...b } as Prisma.InputJsonObject);
        return r;
      }),
    );
  }

  /* transactions */
  @Get("transactions") async transactions(
    @Req() req: Request,
    @Query("from") from: unknown,
    @Query("to") to: unknown,
    @Query("kind") kind: unknown,
    @Query("accountId") accountId: unknown,
    @Query("categoryId") categoryId: unknown,
    @Query("studentId") studentId: unknown,
    @Query("q") q: unknown,
    @Query("page") page: unknown,
  ) {
    await finance(req);
    const n = pageOf(page),
      search = optText(q, 100),
      acc = optId(accountId);
    const where: Prisma.FinanceTransactionWhereInput = {
      ...(from || to ? { occurredOn: { ...(from ? { gte: date(from) } : {}), ...(to ? { lte: date(to) } : {}) } } : {}),
      ...(kind ? { kind: oneOf(kind, ["INCOME", "EXPENSE", "TRANSFER"] as const, "Turi") } : {}),
      ...(acc ? { OR: [{ accountId: acc }, { toAccountId: acc }] } : {}),
      ...(optId(categoryId) ? { categoryId: optId(categoryId) } : {}),
      ...(optId(studentId) ? { studentId: optId(studentId) } : {}),
      ...(search
        ? {
            AND: [
              {
                OR: [
                  { note: { contains: search, mode: "insensitive" } },
                  { student: { fullName: { contains: search, mode: "insensitive" } } },
                  { employee: { name: { contains: search, mode: "insensitive" } } },
                  { category: { name: { contains: search, mode: "insensitive" } } },
                ],
              },
            ],
          }
        : {}),
    };
    const [items, total, sums] = await db.$transaction([
      db.financeTransaction.findMany({ where, select: txSelect, orderBy: [{ occurredOn: "desc" }, { createdAt: "desc" }], skip: (n - 1) * PAGE, take: PAGE }),
      db.financeTransaction.count({ where }),
      db.financeTransaction.groupBy({ by: ["kind"], where: { ...where, voidedAt: null }, _sum: { amount: true }, orderBy: { kind: "asc" } }),
    ]);
    const s = (k: MoneyKind) => sums.find((r) => r.kind === k)?._sum?.amount ?? 0;
    return { items, total, page: n, pageSize: PAGE, sums: { income: s("INCOME"), expense: s("EXPENSE"), transfer: s("TRANSFER") } };
  }
  @Post("transactions") async createTx(@Req() req: Request, @Body() body: unknown) {
    const u = await finance(req),
      b = fields(body, ["kind", "amount", "occurredOn", "accountId", "toAccountId", "categoryId", "studentId", "employeeId", "payrollMonth", "note"]);
    const d = {
      kind: oneOf(b.kind, ["INCOME", "EXPENSE", "TRANSFER"] as const, "Amal turi"),
      amount: money(b.amount),
      occurredOn: date(b.occurredOn),
      accountId: text(b.accountId, 60),
      toAccountId: optId(b.toAccountId),
      categoryId: optId(b.categoryId),
      studentId: optId(b.studentId),
      employeeId: optId(b.employeeId),
      payrollMonth: b.payrollMonth ? month(b.payrollMonth) : null,
      note: optText(b.note, 300) ?? "",
    };
    return known(() => db.$transaction((tx) => createTransaction(tx, u.id, d)));
  }
  @Post("transactions/:id/void") async voidTx(@Req() req: Request, @Param("id") id: string, @Body() body: unknown) {
    const u = await finance(req),
      b = fields(body, ["reason"]);
    const reason = text(b.reason, 300);
    if (reason.length < 3) throw new BadRequestException("Bekor qilish sababini yozing");
    return known(() =>
      db.$transaction(async (tx) => {
        await lock(tx);
        const t = await tx.financeTransaction.findUniqueOrThrow({ where: { id } });
        if (t.voidedAt) throw new ConflictException("Amal allaqachon bekor qilingan");
        // Undoing money that came in must not push a till below zero.
        const target = t.kind === "INCOME" ? t.accountId : t.kind === "TRANSFER" ? t.toAccountId : null;
        if (target) {
          const bal = await balanceOf(tx, target);
          if (bal < t.amount) throw new ConflictException(`Bekor qilib bo‘lmaydi: kassada yetarli qoldiq yo‘q (${bal.toLocaleString("ru-RU")} so‘m)`);
        }
        const r = await tx.financeTransaction.update({ where: { id }, data: { voidedAt: new Date(), voidReason: reason }, select: txSelect });
        await audit(tx, u.id, "FIN_TX_VOIDED", id, { reason });
        return r;
      }),
    );
  }

  /* contracts */
  @Get("contracts") async contracts(
    @Req() req: Request,
    @Query("yearId") yearId: unknown,
    @Query("classId") classId: unknown,
    @Query("q") q: unknown,
    @Query("status") status: unknown,
    @Query("page") page: unknown,
  ) {
    await finance(req);
    await accrue();
    const year = text(yearId, 60),
      n = pageOf(page),
      search = optText(q, 100),
      cls = optId(classId);
    if (status !== undefined && status !== "" && !["active", "closed", "none"].includes(String(status))) throw new BadRequestException("Holat noto‘g‘ri");
    // Students enrolled this year without a contract.
    if (status === "none") {
      const where: Prisma.StudentWhereInput = {
        archivedAt: null,
        contracts: { none: { yearId: year } },
        enrollments: { some: { yearId: year, ...(cls ? { classId: cls } : {}) } },
        ...(search ? { fullName: { contains: search, mode: "insensitive" } } : {}),
      };
      const [items, total] = await db.$transaction([
        db.student.findMany({
          where,
          select: { id: true, fullName: true, code: true, enrollments: { where: { yearId: year }, orderBy: { startsOn: "desc" }, take: 1, select: { schoolClass: { select: { id: true, name: true } } } } },
          orderBy: [{ fullName: "asc" }, { id: "asc" }],
          skip: (n - 1) * PAGE,
          take: PAGE,
        }),
        db.student.count({ where }),
      ]);
      return { mode: "none", items: items.map((s) => ({ student: { id: s.id, fullName: s.fullName, code: s.code }, schoolClass: s.enrollments[0]?.schoolClass ?? null })), total, page: n, pageSize: PAGE, counts: await this.contractCounts(year) };
    }
    const where: Prisma.StudentContractWhereInput = {
      yearId: year,
      ...(status === "active" ? { closedAt: null } : status === "closed" ? { closedAt: { not: null } } : {}),
      ...(cls ? { student: { enrollments: { some: { yearId: year, classId: cls } } } } : {}),
      ...(search ? { OR: [{ number: { contains: search, mode: "insensitive" } }, { student: { fullName: { contains: search, mode: "insensitive" } } }] } : {}),
    };
    const [items, total] = await db.$transaction([
      db.studentContract.findMany({
        where,
        include: {
          student: {
            select: { id: true, fullName: true, code: true, archivedAt: true, enrollments: { where: { yearId: year }, orderBy: { startsOn: "desc" }, take: 1, select: { schoolClass: { select: { id: true, name: true } } } } },
          },
        },
        orderBy: [{ number: "asc" }],
        skip: (n - 1) * PAGE,
        take: PAGE,
      }),
      db.studentContract.count({ where }),
    ]);
    const bal = await studentBalances(db, items.map((c) => c.studentId));
    return {
      mode: "contracts",
      items: items.map(({ student: { enrollments, ...s }, ...c }) => ({
        ...c,
        startsOn: monthKey(c.startsOn),
        endsOn: monthKey(c.endsOn),
        months: monthsBetween(c.startsOn, c.endsOn) + 1,
        total: (monthsBetween(c.startsOn, c.endsOn) + 1) * (c.monthlyFee - c.discount),
        student: s,
        schoolClass: enrollments[0]?.schoolClass ?? null,
        ...(bal.get(c.studentId) ?? { charged: 0, paid: 0, balance: 0 }),
      })),
      total,
      page: n,
      pageSize: PAGE,
      counts: await this.contractCounts(year),
    };
  }
  private async contractCounts(yearId: string) {
    const [active, closed, none] = await Promise.all([
      db.studentContract.count({ where: { yearId, closedAt: null } }),
      db.studentContract.count({ where: { yearId, closedAt: { not: null } } }),
      db.student.count({ where: { archivedAt: null, contracts: { none: { yearId } }, enrollments: { some: { yearId } } } }),
    ]);
    return { active, closed, none };
  }
  private async nextNumber(tx: Prisma.TransactionClient, yearId: string) {
    const y = await tx.academicYear.findUnique({ where: { id: yearId } });
    if (!y) throw new BadRequestException("O‘quv yilini tanlang");
    const prefix = String(y.startsOn.getUTCFullYear()) + "-";
    const last = await tx.studentContract.findFirst({ where: { number: { startsWith: prefix } }, orderBy: { number: "desc" }, select: { number: true } });
    let seq = last ? Number(last.number.slice(prefix.length)) || 0 : 0;
    return () => prefix + String(++seq).padStart(4, "0");
  }
  private terms(b: Record<string, unknown>) {
    const monthlyFee = money(b.monthlyFee, "Oylik to‘lov"),
      discount = b.discount === undefined || b.discount === null ? 0 : money(b.discount, "Chegirma", 0);
    if (discount > monthlyFee) throw new BadRequestException("Chegirma oylik to‘lovdan katta bo‘lmasin");
    const startsOn = month(b.startsOn, "Boshlanish oyi"),
      endsOn = month(b.endsOn, "Tugash oyi");
    if (endsOn < startsOn) throw new BadRequestException("Tugash oyi boshlanishdan oldin bo‘lmasin");
    if (monthsBetween(startsOn, endsOn) > 23) throw new BadRequestException("Shartnoma 24 oydan oshmasin");
    return { monthlyFee, discount, startsOn, endsOn, note: optText(b.note, 300) ?? "" };
  }
  @Post("contracts") async createContract(@Req() req: Request, @Body() body: unknown) {
    const u = await finance(req),
      b = fields(body, ["studentId", "yearId", "monthlyFee", "discount", "startsOn", "endsOn", "note"]);
    const studentId = text(b.studentId, 60),
      yearId = text(b.yearId, 60),
      t = this.terms(b);
    return known(() =>
      db.$transaction(async (tx) => {
        await lock(tx);
        const s = await tx.student.findUnique({ where: { id: studentId }, select: { archivedAt: true } });
        if (!s || s.archivedAt) throw new BadRequestException("Faol o‘quvchini tanlang");
        if (await tx.studentContract.findUnique({ where: { studentId_yearId: { studentId, yearId } } })) throw new ConflictException("Bu o‘quvchining shu o‘quv yili uchun shartnomasi bor");
        const next = await this.nextNumber(tx, yearId);
        const c = await tx.studentContract.create({ data: { ...t, number: next(), studentId, yearId } });
        await audit(tx, u.id, "FIN_CONTRACT_CREATED", c.id, { studentId, number: c.number, monthlyFee: t.monthlyFee, discount: t.discount });
        await accrue(tx);
        return c;
      }),
    );
  }
  @Post("contracts/bulk") async bulkContracts(@Req() req: Request, @Body() body: unknown) {
    const u = await finance(req),
      b = fields(body, ["classId", "yearId", "monthlyFee", "discount", "startsOn", "endsOn", "note"]);
    const classId = text(b.classId, 60),
      yearId = text(b.yearId, 60),
      t = this.terms(b);
    return known(() =>
      db.$transaction(async (tx) => {
        await lock(tx);
        const students = await tx.student.findMany({
          where: { archivedAt: null, enrollments: { some: { yearId, classId } } },
          select: { id: true, contracts: { where: { yearId }, select: { id: true } } },
          orderBy: { fullName: "asc" },
        });
        const next = await this.nextNumber(tx, yearId);
        let created = 0;
        for (const s of students) {
          if (s.contracts.length) continue;
          await tx.studentContract.create({ data: { ...t, number: next(), studentId: s.id, yearId } });
          created++;
        }
        await audit(tx, u.id, "FIN_CONTRACTS_BULK", classId, { yearId, created, monthlyFee: t.monthlyFee, discount: t.discount });
        await accrue(tx);
        return { created, skipped: students.length - created };
      }),
    );
  }
  @Post("contracts/:id/update") async updateContract(@Req() req: Request, @Param("id") id: string, @Body() body: unknown) {
    const u = await finance(req),
      b = fields(body, ["monthlyFee", "discount", "startsOn", "endsOn", "note", "recalculate"]);
    const t = this.terms(b),
      recalc = b.recalculate === true;
    return known(() =>
      db.$transaction(async (tx) => {
        await lock(tx);
        const old = await tx.studentContract.findUniqueOrThrow({ where: { id } });
        if (old.closedAt) throw new ConflictException("Yopilgan shartnomani o‘zgartirib bo‘lmaydi");
        const c = await tx.studentContract.update({ where: { id }, data: t });
        // Months that fall outside the new period are no longer owed.
        await tx.studentCharge.deleteMany({ where: { contractId: id, OR: [{ month: { lt: t.startsOn } }, { month: { gt: t.endsOn } }] } });
        if (recalc) await tx.studentCharge.updateMany({ where: { contractId: id }, data: { amount: t.monthlyFee - t.discount } });
        await audit(tx, u.id, "FIN_CONTRACT_UPDATED", id, { monthlyFee: t.monthlyFee, discount: t.discount, recalc, before: { monthlyFee: old.monthlyFee, discount: old.discount } });
        await accrue(tx);
        return c;
      }),
    );
  }
  @Post("contracts/:id/close") async closeContract(@Req() req: Request, @Param("id") id: string, @Body() body: unknown) {
    const u = await finance(req),
      b = fields(body, ["lastMonth", "reason"]);
    const last = month(b.lastMonth, "Oxirgi oy"),
      reason = optText(b.reason, 300) ?? "";
    return known(() =>
      db.$transaction(async (tx) => {
        await lock(tx);
        const c = await tx.studentContract.findUniqueOrThrow({ where: { id } });
        if (c.closedAt) throw new ConflictException("Shartnoma allaqachon yopilgan");
        if (last < c.startsOn || last > c.endsOn) throw new BadRequestException("Oxirgi oy shartnoma muddati ichida bo‘lsin");
        await tx.studentCharge.deleteMany({ where: { contractId: id, month: { gt: last } } });
        const r = await tx.studentContract.update({ where: { id }, data: { endsOn: last, closedAt: new Date(), note: reason ? (c.note ? c.note + "\n" : "") + "Yopildi: " + reason : c.note } });
        await audit(tx, u.id, "FIN_CONTRACT_CLOSED", id, { lastMonth: monthKey(last), reason });
        return r;
      }),
    );
  }

  /* debtors */
  @Get("debtors") async debtors(@Req() req: Request, @Query("classId") classId: unknown, @Query("q") q: unknown, @Query("min") min: unknown, @Query("page") page: unknown) {
    await finance(req);
    await accrue();
    const n = pageOf(page),
      search = optText(q, 100)?.toLowerCase(),
      cls = optId(classId),
      floor = min ? Number(min) : 1,
      on = date(today());
    if (!Number.isFinite(floor) || floor < 0) throw new BadRequestException("Minimal qarz noto‘g‘ri");
    const balances = await studentBalances(db);
    const owing = [...balances.entries()].filter(([, v]) => v.balance >= Math.max(1, floor));
    const students = await db.student.findMany({
      where: { id: { in: owing.map(([id]) => id) }, ...(cls ? { enrollments: { some: { classId: cls } } } : {}) },
      select: {
        id: true,
        fullName: true,
        code: true,
        archivedAt: true,
        enrollments: { orderBy: { startsOn: "desc" }, take: 1, select: { schoolClass: { select: { id: true, name: true } } } },
        guardians: { take: 2, select: { guardian: { select: { fullName: true, phone: true, relation: true } } } },
        contracts: { where: { closedAt: null }, orderBy: { startsOn: "desc" }, take: 1, select: { monthlyFee: true, discount: true } },
        payments: { where: { voidedAt: null, kind: "INCOME" }, orderBy: { occurredOn: "desc" }, take: 1, select: { occurredOn: true, amount: true } },
        debtNotes: { orderBy: { createdAt: "desc" }, take: 1, select: { text: true, promisedOn: true, createdAt: true } },
      },
    });
    const rows = students
      .filter((s) => !search || s.fullName.toLowerCase().includes(search) || s.code.toLowerCase().includes(search))
      .map((s) => {
        const b = balances.get(s.id)!;
        const net = s.contracts[0] ? s.contracts[0].monthlyFee - s.contracts[0].discount : 0;
        const note = s.debtNotes[0] ?? null;
        return {
          student: { id: s.id, fullName: s.fullName, code: s.code, archived: !!s.archivedAt },
          schoolClass: s.enrollments[0]?.schoolClass ?? null,
          guardians: s.guardians.map((g) => g.guardian),
          ...b,
          monthsOwed: net ? Math.round((b.balance / net) * 10) / 10 : null,
          lastPayment: s.payments[0] ?? null,
          lastNote: note,
          promise: note?.promisedOn ? (dayKey(note.promisedOn) < dayKey(on) ? "overdue" : dayKey(note.promisedOn) === dayKey(on) ? "today" : "upcoming") : null,
        };
      })
      .sort((a, b) => b.balance - a.balance);
    const advance = [...balances.values()].filter((v) => v.balance < 0).reduce((a, v) => a - v.balance, 0);
    return {
      items: rows.slice((n - 1) * PAGE, n * PAGE),
      total: rows.length,
      page: n,
      pageSize: PAGE,
      summary: {
        debt: rows.reduce((a, r) => a + r.balance, 0),
        students: rows.length,
        overdue: rows.filter((r) => r.promise === "overdue").length,
        today: rows.filter((r) => r.promise === "today").length,
        advance,
      },
    };
  }
  @Get("students/:id/ledger") async ledger(@Req() req: Request, @Param("id") id: string) {
    await finance(req);
    await accrue();
    const s = await db.student.findUnique({
      where: { id },
      select: {
        id: true,
        fullName: true,
        code: true,
        phone: true,
        archivedAt: true,
        enrollments: { orderBy: { startsOn: "desc" }, take: 1, select: { schoolClass: { select: { id: true, name: true } } } },
        guardians: { select: { guardian: { select: { fullName: true, phone: true, relation: true } } } },
        contracts: { orderBy: { startsOn: "desc" }, include: { year: { select: { name: true } } } },
        charges: { orderBy: { month: "asc" }, select: { id: true, month: true, amount: true, contractId: true } },
        payments: { orderBy: [{ occurredOn: "asc" }, { createdAt: "asc" }], select: txSelect },
        debtNotes: { orderBy: { createdAt: "desc" }, take: 30, include: { createdBy: { select: { name: true } } } },
      },
    });
    if (!s) throw new NotFoundException("O‘quvchi topilmadi");
    type Entry = { id: string; date: string; month?: string; label: string; charge: number; payment: number; voided?: boolean; meta?: unknown };
    const entries: Entry[] = [
      ...s.charges.map((c) => ({ id: c.id, date: dayKey(c.month), month: monthKey(c.month), label: "Oylik to‘lov hisoblandi", charge: c.amount, payment: 0 })),
      ...s.payments.map((p) => ({
        id: p.id,
        date: dayKey(p.occurredOn),
        label: p.kind === "INCOME" ? `To‘lov · ${p.account.name}` : `Qaytarildi · ${p.account.name}`,
        charge: p.kind === "EXPENSE" ? p.amount : 0,
        payment: p.kind === "INCOME" ? p.amount : 0,
        voided: !!p.voidedAt,
        meta: p,
      })),
    ].sort((a, b) => (a.date === b.date ? (a.charge ? -1 : 1) : a.date < b.date ? -1 : 1));
    let running = 0;
    const withRunning = entries.map((e) => {
      if (!e.voided) running += e.charge - e.payment;
      return { ...e, balance: running };
    });
    const { charges, payments, enrollments, guardians, contracts, ...student } = s;
    void charges;
    void payments;
    return {
      student,
      schoolClass: enrollments[0]?.schoolClass ?? null,
      guardians: guardians.map((g) => g.guardian),
      contracts: contracts.map((c) => ({ ...c, startsOn: monthKey(c.startsOn), endsOn: monthKey(c.endsOn) })),
      entries: withRunning.reverse(),
      balance: running,
      notes: s.debtNotes,
    };
  }
  @Post("students/:id/notes") async addNote(@Req() req: Request, @Param("id") id: string, @Body() body: unknown) {
    const u = await finance(req),
      b = fields(body, ["text", "promisedOn"]);
    const note = text(b.text, 500),
      promisedOn = b.promisedOn ? date(b.promisedOn) : null;
    if (promisedOn && dayKey(promisedOn) < today()) throw new BadRequestException("Va’da sanasi o‘tib ketgan bo‘lmasin");
    return known(() => db.debtNote.create({ data: { studentId: id, text: note, promisedOn, createdById: u.id } }));
  }

  /* payroll */
  private async employees() {
    return db.user.findMany({
      where: { OR: [{ active: true, role: { in: ["TEACHER", "ADMIN", "FINANCE"] } }, { salaryRule: { isNot: null } }] },
      select: { id: true, name: true, role: true, phone: true, active: true, salaryRule: true },
      orderBy: [{ role: "asc" }, { name: "asc" }],
    });
  }
  @Get("employees") async employeeList(@Req() req: Request) {
    await finance(req);
    return (await this.employees()).map(({ salaryRule, ...e }) => ({ ...e, rule: salaryRule }));
  }
  @Get("payroll") async payroll(@Req() req: Request, @Query("month") m: unknown) {
    await finance(req);
    const m0 = month(m),
      m1 = addMonths(m0, 1);
    const [people, lessons, adj, paid] = await Promise.all([
      this.employees(),
      db.$queryRaw<{ id: string; n: number }[]>`
        SELECT ta."teacherId" AS id, COUNT(*)::int AS n
        FROM "Lesson" l
        JOIN "TimetableSlot" s ON s.id = l."slotId"
        JOIN "TeachingAssignment" ta ON ta.id = s."assignmentId"
        WHERE l."lessonDate" >= ${m0} AND l."lessonDate" < ${m1}
        GROUP BY ta."teacherId"`,
      db.payrollAdjustment.groupBy({ by: ["userId", "kind"], where: { month: m0, voidedAt: null }, _sum: { amount: true } }),
      db.financeTransaction.groupBy({ by: ["employeeId"], where: { voidedAt: null, kind: "EXPENSE", payrollMonth: m0 }, _sum: { amount: true } }),
    ]);
    const rows = people.map((p) => {
      const count = lessons.find((l) => l.id === p.id)?.n ?? 0;
      const base = !p.salaryRule ? 0 : p.salaryRule.type === "FIXED" ? p.salaryRule.amount : p.salaryRule.amount * count;
      const bonus = adj.find((a) => a.userId === p.id && a.kind === "BONUS")?._sum.amount ?? 0;
      const penalty = adj.find((a) => a.userId === p.id && a.kind === "PENALTY")?._sum.amount ?? 0;
      const total = Math.max(0, base + bonus - penalty);
      const got = paid.find((x) => x.employeeId === p.id)?._sum.amount ?? 0;
      return { user: { id: p.id, name: p.name, role: p.role, phone: p.phone, active: p.active }, rule: p.salaryRule, lessons: count, base, bonus, penalty, total, paid: got, remaining: total - got };
    });
    const sum = (k: "base" | "bonus" | "penalty" | "total" | "paid" | "remaining") => rows.reduce((a, r) => a + r[k], 0);
    return { month: monthKey(m0), rows, totals: { base: sum("base"), bonus: sum("bonus"), penalty: sum("penalty"), total: sum("total"), paid: sum("paid"), remaining: sum("remaining") }, noRule: rows.filter((r) => !r.rule).length };
  }
  @Post("payroll/rules") async setRule(@Req() req: Request, @Body() body: unknown) {
    const u = await finance(req),
      b = fields(body, ["userId", "type", "amount"]);
    const userId = text(b.userId, 60);
    return known(() =>
      db.$transaction(async (tx) => {
        if (b.type === null) {
          await tx.salaryRule.deleteMany({ where: { userId } });
          await audit(tx, u.id, "FIN_SALARY_RULE_REMOVED", userId, {});
          return { userId, rule: null };
        }
        const type = oneOf(b.type, ["FIXED", "PER_LESSON"] as const, "Hisoblash turi"),
          amount = money(b.amount, type === "FIXED" ? "Oylik maosh" : "Bir dars narxi");
        const rule = await tx.salaryRule.upsert({ where: { userId }, create: { userId, type, amount }, update: { type, amount } });
        await audit(tx, u.id, "FIN_SALARY_RULE_SET", userId, { type, amount });
        return { userId, rule };
      }),
    );
  }
  @Post("payroll/pay") async pay(@Req() req: Request, @Body() body: unknown) {
    const u = await finance(req),
      b = fields(body, ["userId", "month", "amount", "accountId", "occurredOn", "note"]);
    const userId = text(b.userId, 60),
      m0 = month(b.month),
      amount = money(b.amount),
      accountId = text(b.accountId, 60),
      occurredOn = date(b.occurredOn),
      note = optText(b.note, 300) ?? "";
    const sheet = await this.payroll(req, monthKey(m0));
    const row = sheet.rows.find((r) => r.user.id === userId);
    if (!row) throw new BadRequestException("Xodim topilmadi");
    if (amount > row.remaining) throw new BadRequestException(`To‘lanadigan qoldiq: ${Math.max(0, row.remaining).toLocaleString("ru-RU")} so‘m`);
    return known(() =>
      db.$transaction(async (tx) => {
        const cat = await tx.financeCategory.findUniqueOrThrow({ where: { system: "SALARY" } });
        return createTransaction(tx, u.id, { kind: "EXPENSE", amount, occurredOn, accountId, categoryId: cat.id, employeeId: userId, payrollMonth: m0, note: note || `${monthKey(m0)} ish haqi` });
      }),
    );
  }
  @Get("adjustments") async adjustments(@Req() req: Request, @Query("month") m: unknown) {
    await finance(req);
    return db.payrollAdjustment.findMany({
      where: { month: month(m) },
      include: { user: { select: { id: true, name: true, role: true } }, createdBy: { select: { name: true } } },
      orderBy: [{ createdAt: "desc" }],
    });
  }
  @Post("adjustments") async addAdjustment(@Req() req: Request, @Body() body: unknown) {
    const u = await finance(req),
      b = fields(body, ["userId", "month", "kind", "amount", "reason"]);
    const data = {
      userId: text(b.userId, 60),
      month: month(b.month),
      kind: oneOf(b.kind, ["BONUS", "PENALTY"] as const, "Turi"),
      amount: money(b.amount),
      reason: text(b.reason, 300),
    };
    return known(() =>
      db.$transaction(async (tx) => {
        const a = await tx.payrollAdjustment.create({ data: { ...data, createdById: u.id } });
        await audit(tx, u.id, "FIN_ADJUSTMENT_CREATED", a.id, { ...data, month: monthKey(data.month) });
        return a;
      }),
    );
  }
  @Post("adjustments/:id/void") async voidAdjustment(@Req() req: Request, @Param("id") id: string) {
    const u = await finance(req);
    return known(() =>
      db.$transaction(async (tx) => {
        const a = await tx.payrollAdjustment.findUniqueOrThrow({ where: { id } });
        if (a.voidedAt) throw new ConflictException("Allaqachon bekor qilingan");
        const r = await tx.payrollAdjustment.update({ where: { id }, data: { voidedAt: new Date() } });
        await audit(tx, u.id, "FIN_ADJUSTMENT_VOIDED", id, {});
        return r;
      }),
    );
  }

  /* reports */
  @Get("reports/pl") async profitLoss(@Req() req: Request, @Query("from") from: unknown, @Query("to") to: unknown) {
    await finance(req);
    await accrue();
    const m0 = month(from, "Boshlanish oyi"),
      mEnd = month(to, "Tugash oyi");
    if (mEnd < m0 || monthsBetween(m0, mEnd) > 23) throw new BadRequestException("Davr 1–24 oy bo‘lsin");
    const months = Array.from({ length: monthsBetween(m0, mEnd) + 1 }, (_, i) => monthKey(addMonths(m0, i)));
    const [rows, cats, charges] = await Promise.all([
      db.financeTransaction.findMany({
        where: { voidedAt: null, kind: { in: ["INCOME", "EXPENSE"] }, occurredOn: { gte: m0, lt: addMonths(mEnd, 1) } },
        select: { kind: true, amount: true, occurredOn: true, categoryId: true },
      }),
      db.financeCategory.findMany({ orderBy: [{ system: { sort: "asc", nulls: "last" } }, { name: "asc" }] }),
      db.studentCharge.groupBy({ by: ["month"], where: { month: { gte: m0, lte: mEnd } }, _sum: { amount: true } }),
    ]);
    const opening = new Set(cats.filter((c) => c.system === "OPENING").map((c) => c.id));
    const build = (kind: MoneyKind) =>
      cats
        .filter((c) => c.kind === kind && !opening.has(c.id))
        .map((c) => {
          const values = months.map((k) => rows.filter((r) => r.categoryId === c.id && monthKey(r.occurredOn) === k).reduce((a, r) => a + r.amount, 0));
          return { id: c.id, name: c.name, system: c.system, values, total: values.reduce((a, v) => a + v, 0) };
        })
        .filter((r) => r.total > 0);
    const income = build("INCOME"),
      expense = build("EXPENSE");
    const col = (list: typeof income) => months.map((_, i) => list.reduce((a, r) => a + r.values[i], 0));
    const inc = col(income),
      exp = col(expense);
    return {
      months,
      income,
      expense,
      totals: { income: inc, expense: exp, net: inc.map((v, i) => v - exp[i]) },
      accrued: months.map((k) => charges.find((c) => monthKey(c.month) === k)?._sum.amount ?? 0),
    };
  }
  @Get("reports/cashflow") async cashflow(@Req() req: Request, @Query("from") from: unknown, @Query("to") to: unknown, @Query("group") group: unknown) {
    await finance(req);
    const d0 = date(from),
      d1 = date(to),
      by = group === "month" ? "month" : "day";
    if (d1 < d0) throw new BadRequestException("Davr noto‘g‘ri");
    if ((d1.getTime() - d0.getTime()) / 86400000 > 731) throw new BadRequestException("Davr 2 yildan oshmasin");
    const end = new Date(d1.getTime() + 86400000);
    const [accounts, opening, rows] = await Promise.all([
      db.cashAccount.findMany({ orderBy: [{ active: "desc" }, { createdAt: "asc" }] }),
      accountBalances(db, d0),
      db.financeTransaction.findMany({
        where: { voidedAt: null, occurredOn: { gte: d0, lt: end } },
        select: { kind: true, amount: true, occurredOn: true, accountId: true, toAccountId: true },
        orderBy: { occurredOn: "asc" },
      }),
    ]);
    const keyOf = (d: Date) => (by === "month" ? monthKey(d) : dayKey(d));
    const keys: string[] = [];
    if (by === "month") for (let m = month(monthKey(d0)); m <= d1; m = addMonths(m, 1)) keys.push(monthKey(m));
    else for (let t = d0.getTime(); t < end.getTime(); t += 86400000) keys.push(dayKey(new Date(t)));
    const startTotal = [...opening.values()].reduce((a, b) => a + b, 0);
    let running = startTotal;
    const buckets = keys.map((k) => {
      const inside = rows.filter((r) => keyOf(r.occurredOn) === k);
      const inflow = inside.filter((r) => r.kind === "INCOME").reduce((a, r) => a + r.amount, 0);
      const outflow = inside.filter((r) => r.kind === "EXPENSE").reduce((a, r) => a + r.amount, 0);
      running += inflow - outflow;
      return { key: k, in: inflow, out: outflow, net: inflow - outflow, closing: running };
    });
    const perAccount = accounts.map((a) => {
      const inflow = rows.filter((r) => (r.kind === "INCOME" && r.accountId === a.id) || (r.kind === "TRANSFER" && r.toAccountId === a.id)).reduce((x, r) => x + r.amount, 0);
      const outflow = rows.filter((r) => r.kind !== "INCOME" && r.accountId === a.id).reduce((x, r) => x + r.amount, 0);
      const open = opening.get(a.id) ?? 0;
      return { id: a.id, name: a.name, type: a.type, active: a.active, opening: open, in: inflow, out: outflow, closing: open + inflow - outflow };
    });
    return {
      group: by,
      opening: startTotal,
      closing: running,
      in: buckets.reduce((a, b) => a + b.in, 0),
      out: buckets.reduce((a, b) => a + b.out, 0),
      buckets,
      accounts: perAccount.filter((a) => a.active || a.opening || a.in || a.out),
    };
  }
}
