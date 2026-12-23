/**
 * Staff permission catalog and the route rules that enforce it.
 *
 * An ADMIN account without a staff role is the school owner ("boss") and may do everything.
 * An ADMIN account with a staff role may only call the API routes its permissions cover;
 * any route not listed here is denied for such users (deny by default). Roles themselves
 * are managed by the owner only.
 */

export type Action = { key: string; label: string };
export type Resource = { key: string; label: string; hint?: string; actions: Action[] };
export type ResourceGroup = { key: string; label: string; resources: Resource[] };

const VIEW: Action = { key: "view", label: "Ko‘rish" };
const MANAGE: Action = { key: "manage", label: "Boshqarish" };
const both = [VIEW, MANAGE];

export const CATALOG: ResourceGroup[] = [
  {
    key: "main",
    label: "Asosiy",
    resources: [{ key: "dashboard", label: "Dashboard", hint: "Umumiy ko‘rsatkichlar", actions: [VIEW] }],
  },
  {
    key: "finance",
    label: "Moliya",
    resources: [
      { key: "finance.cash", label: "Kassa va hisoblar", hint: "Qoldiqlar, hisoblar va kategoriyalar", actions: both },
      {
        key: "finance.transactions",
        label: "Tranzaksiyalar",
        hint: "Kirim, chiqim va o‘tkazmalar",
        actions: [VIEW, { key: "create", label: "Kiritish" }, { key: "void", label: "Bekor qilish" }],
      },
      { key: "finance.debtors", label: "Qarzdorlar", hint: "Qarzdorlik, hisob varag‘i va izohlar", actions: both },
      { key: "finance.contracts", label: "Shartnomalar", hint: "O‘quvchi shartnomalari va oylik to‘lov", actions: both },
      { key: "finance.payroll", label: "Ish haqi", hint: "Stavkalar va oylik to‘lash", actions: both },
      { key: "finance.adjustments", label: "Bonus va jarima", actions: both },
      { key: "finance.reports", label: "Moliya hisobotlari", hint: "P&L va pul oqimi", actions: [VIEW] },
    ],
  },
  {
    key: "academic",
    label: "O‘quv bo‘limi",
    resources: [
      { key: "classes", label: "Sinflar", hint: "Sinflar, tarkib va sinf rahbarlari", actions: both },
      { key: "subjects", label: "Fanlar", actions: both },
      { key: "teachers", label: "O‘qituvchilar", hint: "O‘qituvchilar va dars biriktirish", actions: both },
      { key: "students", label: "O‘quvchilar", hint: "Ro‘yxat, profil, arxiv va import", actions: both },
      { key: "guardians", label: "Ota-onalar", actions: both },
      { key: "certificates", label: "Sertifikatlar", actions: both },
      { key: "checklist", label: "Cheklist", actions: both },
    ],
  },
  {
    key: "process",
    label: "O‘quv jarayoni",
    resources: [
      { key: "journal", label: "Jurnal va davomat", hint: "Baholar, mavzular, uy vazifalari", actions: both },
      { key: "timetable", label: "Dars jadvali", actions: both },
      { key: "seasonal", label: "Imtihonlar", hint: "Mavsumiy baholash", actions: both },
      { key: "analytics", label: "Analitika", hint: "O‘zlashtirish, reyting, davomat tahlili", actions: [VIEW] },
      { key: "pastoral", label: "Ma’naviy-ma’rifiy", actions: both },
      { key: "achievements", label: "Yutuqlar", actions: both },
      { key: "coins", label: "Coin va sovg‘alar", hint: "Sovg‘alar do‘koni, buyurtmalar va coin qoidalari", actions: both },
    ],
  },
  {
    key: "admin",
    label: "Boshqaruv",
    resources: [
      { key: "accounts", label: "Akkauntlar", hint: "O‘qituvchi, ota-ona va o‘quvchi akkauntlari", actions: both },
      { key: "settings", label: "Sozlamalar", hint: "Dars soatlari, xonalar, o‘quv yili va choraklar", actions: both },
    ],
  },
];

export const PERMISSIONS = new Set(CATALOG.flatMap((g) => g.resources.flatMap((r) => r.actions.map((a) => `${r.key}.${a.key}`))));

/** True for the school owner: an administrator who is not limited by a staff role. */
export const isBoss = (u: { role: string; staffRoleId: string | null }) => u.role === "ADMIN" && !u.staffRoleId;

/**
 * Does a permission set satisfy one requirement?
 * "x.view" is satisfied by any action on resource x; "finance.*" by any finance permission;
 * "*" by any permission at all (shared look-up lists such as classes and subjects).
 */
export function satisfies(perms: Iterable<string>, need: string) {
  for (const p of perms) {
    if (need === "*" || p === need) return true;
    if (need.endsWith(".*") && p.startsWith(need.slice(0, -1))) return true;
    if (need.endsWith(".view") && p.startsWith(need.slice(0, -4))) return true;
  }
  return false;
}

type Rule = [method: "GET" | "POST" | "*", pattern: RegExp, any: string[]];
const G = "GET",
  P = "POST";
const crud = (path: string, res: string): Rule[] => [
  [G, new RegExp(`^${path}(/|$)`), [`${res}.view`]],
  [P, new RegExp(`^${path}(/|$)`), [`${res}.manage`]],
];

/** Ordered: the first rule that matches the method and path decides. Paths have no "/api/" prefix. */
const RULES: Rule[] = [
  [G, /^admin\/overview$/, ["dashboard.view"]],
  ...crud("admin/accounts", "accounts"),
  ...crud("admin/users", "accounts"),

  // Finance
  [G, /^finance\/(accounts|categories)$/, ["finance.*"]],
  [P, /^finance\/(accounts|categories)(\/|$)/, ["finance.cash.manage"]],
  [G, /^finance\/overview$/, ["finance.cash.view"]],
  [G, /^finance\/transactions$/, ["finance.transactions.view"]],
  [P, /^finance\/transactions\/[^/]+\/void$/, ["finance.transactions.void"]],
  [P, /^finance\/transactions$/, ["finance.transactions.create"]],
  [G, /^finance\/debtors$/, ["finance.debtors.view"]],
  [G, /^finance\/students\/[^/]+\/ledger$/, ["finance.debtors.view", "finance.contracts.view"]],
  [P, /^finance\/students\/[^/]+\/notes$/, ["finance.debtors.manage"]],
  ...crud("finance/contracts", "finance.contracts"),
  [G, /^finance\/employees$/, ["finance.payroll.view", "finance.adjustments.view"]],
  ...crud("finance/payroll", "finance.payroll"),
  ...crud("finance/adjustments", "finance.adjustments"),
  [G, /^finance\/reports\//, ["finance.reports.view"]],

  // Shared look-ups every staff page needs (years, classes, subjects, bells, teachers, terms).
  [G, /^academics\/(setup|classes)$/, ["*"]],
  [G, /^school\/(subjects|periods|settings|rooms)$/, ["*"]],
  [G, /^teaching\/teachers$/, ["*"]],
  [G, /^learning\/terms$/, ["*"]],

  // Structure
  [G, /^academics\/roster$/, ["classes.view"]],
  [P, /^academics\/(classes|enrollments)$/, ["classes.manage"]],
  [P, /^academics\/subjects$/, ["subjects.manage"]],
  [P, /^academics\/years$/, ["settings.manage"]],
  [P, /^school\/classes\//, ["classes.manage"]],
  [P, /^school\/subjects(\/|$)/, ["subjects.manage"]],
  [P, /^school\/(periods|settings|rooms)(\/|$)/, ["settings.manage"]],
  ...crud("groups", "classes"),
  [G, /^students(\/|$)/, ["students.view", "finance.*"]],
  [P, /^students(\/|$)/, ["students.manage"]],
  [P, /^registry\//, ["students.manage"]],
  [G, /^guardians(\/|$)/, ["guardians.view", "students.view"]],
  [P, /^guardians(\/|$)/, ["guardians.manage"]],
  ...crud("certificates", "certificates"),
  ...crud("teaching", "teachers"),

  // Academic operations
  [G, /^academic-operations\//, ["classes.view", "analytics.view", "settings.view"]],
  [P, /^academic-operations\/homeroom$/, ["classes.manage"]],
  [P, /^academic-operations\/term-state$/, ["settings.manage"]],
  [P, /^academic-operations\/exam-import$/, ["seasonal.manage"]],
  [P, /^learning\/terms$/, ["settings.manage"]],
  ...crud("tasks", "journal"),
  [G, /^files(\/|$)/, ["journal.view"]],
  [P, /^files$/, ["journal.manage", "coins.manage"]],
  [P, /^files(\/|$)/, ["journal.manage"]],
  [G, /^grades\/report-card(\/|$)/, ["journal.view", "students.view"]],
  ...crud("grades", "journal"),
  ...crud("notify", "settings"),
  ...crud("journal/checklist", "checklist"),
  ...crud("journal", "journal"),
  ...crud("learning", "journal"),
  ...crud("attendance", "journal"),
  [G, /^attendance-report(\/|$)/, ["analytics.view", "journal.view"]],
  ...crud("seasonal", "seasonal"),
  ...crud("timetable", "timetable"),
  [G, /^analytics\//, ["analytics.view"]],
  ...crud("pastoral", "pastoral"),
  ...crud("achievements", "achievements"),
  ...crud("coins", "coins"),
];

/** Requirements for an API call by a role-limited administrator, or null when no rule covers it. */
export function requirement(method: string, path: string) {
  const m = method.toUpperCase() === "GET" ? "GET" : "POST";
  const p = path.replace(/^\/api\//, "").replace(/\/+$/, "");
  for (const [rm, re, any] of RULES) if ((rm === "*" || rm === m) && re.test(p)) return any;
  return null;
}

export function allowed(perms: string[], method: string, path: string) {
  const need = requirement(method, path);
  return !!need && need.some((n) => satisfies(perms, n));
}

/** Keep only catalog keys; drop duplicates. */
export function cleanPermissions(v: unknown) {
  if (!Array.isArray(v) || v.length > 500 || v.some((x) => typeof x !== "string")) return null;
  return [...new Set(v as string[])].filter((k) => PERMISSIONS.has(k)).sort();
}
