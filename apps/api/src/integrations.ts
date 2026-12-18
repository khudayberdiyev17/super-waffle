/**
 * Sozlamalar → Integratsiyalar: Eskiz SMS, the Telegram worker and parent message templates.
 *
 * Secrets (Eskiz password, Telegram api_hash, worker token) are stored in the settings table
 * encrypted with AES-256-GCM. The key comes from SECRETS_KEY, or from POSTGRES_PASSWORD when that is
 * not set, so a database dump alone does not reveal them. Secrets are write-only: the API reports
 * only whether a value is set and never sends it back to a browser.
 *
 * Values typed here win over the old environment variables (ESKIZ_*, TELEGRAM_WORKER_TOKEN), which
 * still work for servers configured before this page existed.
 *
 * Only the school owner (an administrator without a staff role) may open or change this page.
 */
import { BadRequestException, Body, Controller, Get, Post, Req, UnauthorizedException } from "@nestjs/common";
import type { Request } from "express";
import { createCipheriv, createDecipheriv, createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { db } from "./database";
import { fields } from "./academics";
import { audit } from "./learning";
import { boss } from "./roles";

/* ───────────── encrypted values ───────────── */

type Sealed = { iv: string; tag: string; data: string };
const keyMaterial = process.env.SECRETS_KEY || process.env.POSTGRES_PASSWORD || "";
const KEY = createHash("sha256").update(`edunis-secrets:${keyMaterial}`).digest();

function seal(v: string): Sealed {
  if (!keyMaterial) throw new BadRequestException("Serverda SECRETS_KEY o‘rnatilmagan: maxfiy qiymatni saqlab bo‘lmaydi");
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", KEY, iv);
  const data = Buffer.concat([c.update(v, "utf8"), c.final()]);
  return { iv: iv.toString("base64"), tag: c.getAuthTag().toString("base64"), data: data.toString("base64") };
}
/** null when the value is missing or the key changed (then the owner types it again). */
function open(s: Sealed | null | undefined): string | null {
  if (!s?.data) return null;
  try {
    const d = createDecipheriv("aes-256-gcm", KEY, Buffer.from(s.iv, "base64"));
    d.setAuthTag(Buffer.from(s.tag, "base64"));
    return Buffer.concat([d.update(Buffer.from(s.data, "base64")), d.final()]).toString("utf8");
  } catch {
    return null;
  }
}

type Stored = {
  eskiz: { email: string; password: Sealed | null; from: string };
  telegram: { apiId: string; apiHash: Sealed | null; token: Sealed | null };
};
const EMPTY: Stored = { eskiz: { email: "", password: null, from: "" }, telegram: { apiId: "", apiHash: null, token: null } };

async function stored(): Promise<Stored> {
  const s = await db.setting.findUnique({ where: { key: "integrations" } });
  const v = (s?.value ?? {}) as Partial<Stored>;
  return { eskiz: { ...EMPTY.eskiz, ...v.eskiz }, telegram: { ...EMPTY.telegram, ...v.telegram } };
}

/* ───────────── Eskiz SMS ───────────── */

const ESKIZ = process.env.ESKIZ_URL || "https://notify.eskiz.uz/api";
type EskizCreds = { email: string; password: string; from: string; source: "db" | "env" };
let eskizToken: { token: string; email: string } | null = null;

export async function eskizCreds(): Promise<EskizCreds | null> {
  const s = await stored();
  const password = open(s.eskiz.password);
  if (s.eskiz.email && password) return { email: s.eskiz.email, password, from: s.eskiz.from || "4546", source: "db" };
  if (process.env.ESKIZ_EMAIL && process.env.ESKIZ_PASSWORD) return { email: process.env.ESKIZ_EMAIL, password: process.env.ESKIZ_PASSWORD, from: process.env.ESKIZ_FROM || "4546", source: "env" };
  return null;
}

async function eskizLogin(c: EskizCreds) {
  const form = new FormData();
  form.set("email", c.email);
  form.set("password", c.password);
  const r = await fetch(`${ESKIZ}/auth/login`, { method: "POST", body: form, signal: AbortSignal.timeout(15000) });
  const j = (await r.json().catch(() => null)) as { data?: { token?: string }; message?: string } | null;
  if (!r.ok || !j?.data?.token) throw new Error(`Eskiz login: ${r.status} ${j?.message ?? ""}`.trim());
  eskizToken = { token: j.data.token, email: c.email };
  return j.data.token;
}
async function eskizAuth(c: EskizCreds) {
  return eskizToken && eskizToken.email === c.email ? eskizToken.token : eskizLogin(c);
}

export async function sendSms(phone: string, text: string) {
  const c = await eskizCreds();
  if (!c) throw new Error("Eskiz sozlanmagan (Sozlamalar → Integratsiyalar)");
  for (let attempt = 0; attempt < 2; attempt++) {
    const token = await eskizAuth(c);
    const form = new FormData();
    form.set("mobile_phone", phone);
    form.set("message", text);
    form.set("from", c.from);
    const r = await fetch(`${ESKIZ}/message/sms/send`, { method: "POST", headers: { Authorization: `Bearer ${token}` }, body: form, signal: AbortSignal.timeout(15000) });
    if (r.status === 401) {
      eskizToken = null; // token expired (30 days): log in again once
      continue;
    }
    const j = (await r.json().catch(() => null)) as { status?: string; message?: string } | null;
    if (!r.ok || (j?.status && !["waiting", "success", "ok"].includes(String(j.status).toLowerCase()))) throw new Error(`Eskiz: ${r.status} ${j?.message ?? JSON.stringify(j) ?? ""}`.slice(0, 300));
    return;
  }
  throw new Error("Eskiz: avtorizatsiya xatosi");
}

/* ───────────── Telegram worker ───────────── */

let workerSeen: Date | null = null;
export const telegramSeen = () => workerSeen;

async function workerTokens() {
  const out: string[] = [];
  const env = process.env.TELEGRAM_WORKER_TOKEN || "";
  if (env.length >= 24) out.push(env);
  const saved = open((await stored()).telegram.token);
  if (saved) out.push(saved);
  return out;
}
export async function telegramTokenSet() {
  return (await workerTokens()).length > 0;
}
/** Checks the X-Worker-Token header against the configured tokens (constant-time). */
export async function workerAuth(req: Request) {
  const got = String(req.headers["x-worker-token"] ?? "");
  const h = (v: string) => createHash("sha256").update(v).digest();
  const ok = got.length >= 24 && (await workerTokens()).some((t) => timingSafeEqual(h(t), h(got)));
  if (!ok) throw new UnauthorizedException();
  workerSeen = new Date();
}
/** API credentials the worker uses to connect to Telegram, when they are kept here rather than in its env. */
export async function telegramApi() {
  const t = (await stored()).telegram;
  const apiHash = open(t.apiHash);
  return t.apiId && apiHash ? { apiId: Number(t.apiId), apiHash } : null;
}

/* ───────────── message templates ───────────── */

export type TemplateKind = "ABSENT" | "LOW_MARK" | "DEBT" | "TEST";
/** Placeholders each message may use. Names have no apostrophes so they survive copy-paste. */
export const PLACEHOLDERS: Record<TemplateKind, string[]> = {
  ABSENT: ["oquvchi", "sana", "vaqt", "fan", "maktab"],
  LOW_MARK: ["oquvchi", "sana", "fan", "baho", "shkala", "maktab"],
  DEBT: ["oquvchi", "summa", "oy", "maktab"],
  TEST: ["maktab"],
};
/** Plain ' instead of ‘ keeps an SMS in the 160-character GSM alphabet (‘ makes it Unicode, 70 per part). */
export const DEFAULT_TEMPLATES: Record<TemplateKind, string> = {
  ABSENT: "Hurmatli ota-ona! Farzandingiz {oquvchi} bugun soat {vaqt} dagi {fan} darsiga kelmadi. {maktab}",
  LOW_MARK: "Hurmatli ota-ona! Farzandingiz {oquvchi} bugun {fan} fanidan {baho} ({shkala} ballik) baho oldi. {maktab}",
  DEBT: "Hurmatli ota-ona! {oquvchi} uchun o'qish to'lovidan {summa} so'm qarzdorlik bor. Iltimos, to'lovni amalga oshiring. {maktab}",
  TEST: "Edunis: sinov xabari. Xabarnomalar to'g'ri sozlangan. {maktab}",
};
export async function notifyTemplates(): Promise<Record<TemplateKind, string>> {
  const s = await db.setting.findUnique({ where: { key: "notifyTemplates" } });
  return { ...DEFAULT_TEMPLATES, ...((s?.value ?? {}) as Partial<Record<TemplateKind, string>>) };
}
/** Fills {placeholders}; an empty value leaves no double spaces behind. */
export function render(template: string, vars: Record<string, string | number>) {
  return template
    .replace(/\{([a-z]+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m))
    .replace(/[ \t]{2,}/g, " ")
    .replace(/ +([.,!?])/g, "$1")
    .trim();
}

/* ───────────── HTTP (owner only) ───────────── */

const str = (v: unknown, max: number, label: string) => {
  if (v === undefined || v === null) return "";
  if (typeof v !== "string" || v.length > max) throw new BadRequestException(`${label}: ${max} belgigacha matn`);
  return v.trim();
};

@Controller("api/integrations")
export class IntegrationsController {
  @Get() async get(@Req() req: Request) {
    await boss(req);
    const s = await stored();
    const creds = await eskizCreds();
    return {
      keyOk: !!keyMaterial,
      eskiz: {
        email: s.eskiz.email,
        from: s.eskiz.from || "4546",
        passwordSet: !!open(s.eskiz.password),
        passwordUnreadable: !!s.eskiz.password && !open(s.eskiz.password),
        source: creds?.source ?? null,
      },
      telegram: {
        apiId: s.telegram.apiId,
        apiHashSet: !!open(s.telegram.apiHash),
        tokenSet: !!open(s.telegram.token),
        envToken: (process.env.TELEGRAM_WORKER_TOKEN || "").length >= 24,
        seen: workerSeen,
      },
      templates: await notifyTemplates(),
      defaults: DEFAULT_TEMPLATES,
      placeholders: PLACEHOLDERS,
    };
  }

  /** password: omitted or "" keeps the saved one. clear: true removes the Eskiz settings. */
  @Post("eskiz") async eskiz(@Req() req: Request, @Body() raw: unknown) {
    const u = await boss(req);
    const b = fields(raw, ["email", "password", "from", "clear"]);
    const s = await stored();
    if (b.clear === true) s.eskiz = { ...EMPTY.eskiz };
    else {
      const email = str(b.email, 120, "Email");
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new BadRequestException("Eskiz email manzilini kiriting");
      const from = str(b.from, 20, "Jo‘natuvchi nomi") || "4546";
      if (!/^[A-Za-z0-9 ._-]{1,11}$/.test(from)) throw new BadRequestException("Jo‘natuvchi nomi: 11 tagacha lotin harf yoki raqam");
      const password = str(b.password, 200, "Parol");
      if (!password && !open(s.eskiz.password)) throw new BadRequestException("Eskiz parolini kiriting");
      s.eskiz = { email, from, password: password ? seal(password) : s.eskiz.password };
    }
    eskizToken = null;
    await db.$transaction(async (tx) => {
      await tx.setting.upsert({ where: { key: "integrations" }, create: { key: "integrations", value: s }, update: { value: s } });
      await audit(tx, u, b.clear === true ? "ESKIZ_CLEARED" : "ESKIZ_SAVED", "integrations", { email: s.eskiz.email, from: s.eskiz.from });
    });
    return { ok: true };
  }

  /** Logs in to Eskiz with the saved settings and reads the SMS balance. */
  @Post("eskiz/check") async eskizCheck(@Req() req: Request) {
    await boss(req);
    const c = await eskizCreds();
    if (!c) throw new BadRequestException("Avval Eskiz ma’lumotlarini saqlang");
    eskizToken = null;
    try {
      const token = await eskizLogin(c);
      const r = await fetch(`${ESKIZ}/user/get-limit`, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(15000) }).catch(() => null);
      const j = r?.ok ? ((await r.json().catch(() => null)) as { data?: { balance?: number } } | null) : null;
      return { ok: true, balance: typeof j?.data?.balance === "number" ? j.data.balance : null };
    } catch (e) {
      return { ok: false, message: e instanceof Error ? e.message.slice(0, 200) : "Ulanib bo‘lmadi" };
    }
  }

  /** apiHash: omitted or "" keeps the saved one. */
  @Post("telegram") async telegram(@Req() req: Request, @Body() raw: unknown) {
    const u = await boss(req);
    const b = fields(raw, ["apiId", "apiHash", "clear"]);
    const s = await stored();
    if (b.clear === true) s.telegram = { ...s.telegram, apiId: "", apiHash: null };
    else {
      const apiId = str(b.apiId, 12, "API ID");
      if (!/^\d{3,12}$/.test(apiId)) throw new BadRequestException("API ID — my.telegram.org dagi raqam");
      const apiHash = str(b.apiHash, 64, "API hash");
      if (apiHash && !/^[a-f0-9]{32}$/i.test(apiHash)) throw new BadRequestException("API hash 32 belgili bo‘ladi (my.telegram.org)");
      if (!apiHash && !open(s.telegram.apiHash)) throw new BadRequestException("API hash ni kiriting");
      s.telegram = { ...s.telegram, apiId, apiHash: apiHash ? seal(apiHash) : s.telegram.apiHash };
    }
    await db.$transaction(async (tx) => {
      await tx.setting.upsert({ where: { key: "integrations" }, create: { key: "integrations", value: s }, update: { value: s } });
      await audit(tx, u, b.clear === true ? "TELEGRAM_API_CLEARED" : "TELEGRAM_API_SAVED", "integrations", { apiId: s.telegram.apiId });
    });
    return { ok: true };
  }

  /** Makes a new worker token and returns it once; the old one stops working. */
  @Post("telegram/token") async token(@Req() req: Request) {
    const u = await boss(req);
    const s = await stored();
    const token = randomBytes(24).toString("hex");
    s.telegram = { ...s.telegram, token: seal(token) };
    await db.$transaction(async (tx) => {
      await tx.setting.upsert({ where: { key: "integrations" }, create: { key: "integrations", value: s }, update: { value: s } });
      await audit(tx, u, "TELEGRAM_TOKEN_CREATED", "integrations", {});
    });
    return { token };
  }

  @Post("templates") async templates(@Req() req: Request, @Body() raw: unknown) {
    const u = await boss(req);
    const b = fields(raw, Object.keys(DEFAULT_TEMPLATES));
    const out = {} as Record<TemplateKind, string>;
    for (const k of Object.keys(DEFAULT_TEMPLATES) as TemplateKind[]) {
      const t = str(b[k], 600, k).replace(/\s+/g, " ");
      if (t.length < 10) throw new BadRequestException("Har bir xabar matni kamida 10 belgi bo‘lsin");
      const bad = [...t.matchAll(/\{([^}]*)\}/g)].map((m) => m[1]).filter((p) => !PLACEHOLDERS[k].includes(p));
      if (bad.length) throw new BadRequestException(`Noma’lum o‘rinbosar: {${bad[0]}}. Mumkin: ${PLACEHOLDERS[k].map((p) => `{${p}}`).join(", ")}`);
      if (k !== "TEST" && !t.includes("{oquvchi}")) throw new BadRequestException("Xabarda {oquvchi} bo‘lishi kerak, aks holda ota-ona kim haqida ekanini bilmaydi");
      out[k] = t;
    }
    await db.$transaction(async (tx) => {
      await tx.setting.upsert({ where: { key: "notifyTemplates" }, create: { key: "notifyTemplates", value: out }, update: { value: out } });
      await audit(tx, u, "NOTIFY_TEMPLATES_SAVED", "notifyTemplates", out);
    });
    return out;
  }
}
