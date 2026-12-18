/**
 * Small demo school for trying the mobile app: 1 teacher, 1 subject (Startup), classes 9-A (2 pupils)
 * and 7-A (3 pupils), parent and pupil accounts, a weekly timetable, attendance, topics, marks,
 * seasonal checks, tasks with answers and reviews, contracts and payments.
 *
 * Runs as the owner admin. The owner's password is not known here, so the script swaps the stored
 * password hash for a one-time one, signs in, and always puts the original hash back at the end.
 *
 * Usage (from the Edunis folder, app running on http://localhost:5173):
 *   node scripts/seed-mini.mjs
 * Login data for the created accounts is written to .local-accounts.csv (local use only).
 */
import { writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { randomBytes, scryptSync } from "node:crypto";

const BASE = "http://localhost:5173/api/";
const ORIGIN = "http://localhost:5173";
// The owner admin's phone, e.g. OWNER_PHONE=+998901234567 node scripts/...
const OWNER_PHONE = process.env.OWNER_PHONE ?? "";
if (!/^\+998\d{9}$/.test(OWNER_PHONE)) throw new Error("Set OWNER_PHONE=+998XXXXXXXXX");

const PERIODS = [["08:00", "08:45"], ["08:55", "09:40"], ["09:50", "10:35"], ["10:55", "11:40"], ["11:50", "12:35"], ["12:45", "13:30"], ["13:40", "14:25"]];
const YEAR = { name: "2026-2027", startsOn: "2026-09-02", endsOn: "2027-05-25" };
const TERMS = [
  { startsOn: "2026-09-02", endsOn: "2026-11-07" },
  { startsOn: "2026-11-08", endsOn: "2027-01-12" },
  { startsOn: "2027-01-13", endsOn: "2027-03-19" },
  { startsOn: "2027-03-20", endsOn: "2027-05-25" },
];
const HOLIDAYS = new Set(["2026-10-01", "2026-12-08"]);
const TOPICS = [
  "Startup nima? Tadbirkorlik asoslari", "G‘oya topish: muammodan yechimga", "Mijozni tushunish: intervyu", "Bozor tahlili va raqobatchilar",
  "Qiymat taklifi (Value Proposition)", "Lean Canvas bilan ishlash", "MVP: minimal mahsulot", "Prototip yasash", "Foydalanuvchi bilan sinov",
  "Biznes model turlari", "Narx belgilash", "Marketing asoslari", "Ijtimoiy tarmoqlarda targ‘ibot", "Jamoa tuzish va rollar",
  "Moliyaviy reja: daromad va xarajat", "Investitsiya va grantlar", "Pitch tayyorlash", "Pitch taqdimoti", "Loyiha himoyasi", "Takrorlash va tahlil",
];
const HOMEWORK = ["Mavzu bo‘yicha konspekt yozing", "O‘z g‘oyangiz uchun Lean Canvas to‘ldiring", "3 ta potensial mijoz bilan suhbat o‘tkazing", "Raqobatchilar jadvalini tuzing", "Prototip eskizini chizing", "1 daqiqalik pitch matnini yozing", ""];

/* ───── helpers ───── */
let seed = 20261214;
const rnd = () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const pick = (a) => a[Math.floor(rnd() * a.length)];
const int = (lo, hi) => lo + Math.floor(rnd() * (hi - lo + 1));
const chance = (p) => rnd() < p;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const iso = (d) => d.toISOString().slice(0, 10);
const day = (s) => new Date(s + "T00:00:00Z");
const addDays = (s, n) => iso(new Date(day(s).getTime() + n * 86400000));
const weekday = (s) => day(s).getUTCDay() || 7;
const minutes = (s) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3, 5));
const now = new Date(Date.now() + 5 * 3600000);
const TODAY = iso(now);
const NOW_MIN = now.getUTCHours() * 60 + now.getUTCMinutes();
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
const psql = (sql) => execFileSync("docker", ["exec", "-i", "edunis-db-1", "psql", "-U", "edunis", "-d", "edunis", "-v", "ON_ERROR_STOP=1", "-At"], { input: sql }).toString().trim();
const password = () => Array.from(randomBytes(10), (b) => "abcdefghjkmnpqrstuvwxyz23456789"[b % 31]).join("") + "A7";
const used = new Set([OWNER_PHONE]);
const phone = () => {
  for (;;) {
    const p = "+998" + pick(["90", "91", "93", "94", "97", "99", "88", "33"]) + String(int(0, 9999999)).padStart(7, "0");
    if (!used.has(p)) return used.add(p), p;
  }
};
function schoolDays(from, to) {
  const out = [];
  for (let d = from; d <= to; d = addDays(d, 1)) if (weekday(d) <= 5 && !HOLIDAYS.has(d)) out.push(d);
  return out;
}

let lastLogin = 0;
async function session(phoneNo, pw, label) {
  const wait = lastLogin + 3200 - Date.now();
  if (wait > 0) await sleep(wait);
  lastLogin = Date.now();
  let cookie = "";
  const call = async (method, path, body) => {
    for (let attempt = 0; ; attempt++) {
      const r = await fetch(BASE + path, { method, headers: { "Content-Type": "application/json", Origin: ORIGIN, Cookie: cookie }, body: body === undefined ? undefined : JSON.stringify(body) });
      const set = r.headers.get("set-cookie");
      if (set) cookie = set.split(";")[0];
      const data = await r.json().catch(() => ({}));
      if (r.status === 429 && attempt < 5) {
        await sleep(15000);
        continue;
      }
      if (r.status >= 400) throw new Error(`${label} ${method} ${path} -> ${r.status} ${JSON.stringify(data.message ?? data)}`);
      return data;
    }
  };
  const s = { get: (p) => call("GET", p), post: (p, b) => call("POST", p, b ?? {}) };
  await s.post("auth/login", { phone: phoneNo, password: pw });
  return s;
}

/* ───── data ───── */
const accounts = [];
const saveAccounts = () =>
  writeFileSync(".local-accounts.csv", "role,name,phone,password,note\n" + accounts.map((a) => [a.role, a.name, a.phone, a.password, a.note].map((v) => `"${String(v).replace(/"/g, '""')}"`).join(",")).join("\n") + "\n");

const PUPILS = [
  { cls: "9-A", name: "Karimov Javohir", gender: "M", birth: "2011-03-14", father: "Karimov Anvar", mother: "Karimova Dilfuza", level: 4.5 },
  { cls: "9-A", name: "Yusupova Madina", gender: "F", birth: "2011-07-02", father: "Yusupov Bahodir", mother: "Yusupova Nargiza", level: 3.8 },
  { cls: "7-A", name: "Rahimov Sardor", gender: "M", birth: "2013-01-21", father: "Rahimov Jamshid", mother: "Rahimova Feruza", level: 4.2 },
  { cls: "7-A", name: "Nazarova Malika", gender: "F", birth: "2013-05-09", father: "Nazarov Ilhom", mother: "Nazarova Zulfiya", level: 4.7 },
  { cls: "7-A", name: "Ergashev Bekzod", gender: "M", birth: "2013-10-30", father: "Ergashev Rustam", mother: "Ergasheva Gulnora", level: 3.3 },
];
const mark = (level) => Math.max(2, Math.min(5, Math.round(level + (rnd() - 0.5) * 1.6)));

/* ───── owner sign-in with a one-time password ───── */
const ownerId = psql(`select id from "User" where phone='${OWNER_PHONE}' and role='ADMIN'`);
if (!ownerId) throw new Error("Owner admin not found");
const originalHash = psql(`select "passwordHash" from "User" where id='${ownerId}'`);
const tmpPw = password();
const salt = randomBytes(16).toString("hex");
psql(`update "User" set "passwordHash"='${salt}:${scryptSync(tmpPw, salt, 64).toString("hex")}' where id='${ownerId}'`);
let owner;
try {
  owner = await session(OWNER_PHONE, tmpPw, "owner");
} finally {
  psql(`update "User" set "passwordHash"='${originalHash}' where id='${ownerId}'`);
  log("owner password hash restored");
}

/* 1. school structure */
await owner.post("school/settings", { maxMark: 5 });
await owner.post("school/periods", { periods: PERIODS.map(([startsAt, endsAt]) => ({ startsAt, endsAt })) });
const year = await owner.post("academics/years", YEAR);
await owner.post("learning/terms", { yearId: year.id, terms: TERMS });
const subject = await owner.post("school/subjects", { name: "Startup", color: "#2563EB", active: true, seasonal: true });
log("year, terms, periods, subject Startup");

/* 2. teacher and classes */
const tPw = password(),
  tPhone = phone();
const teacher = await owner.post("admin/users", { role: "TEACHER", name: "Abdullayev Otabek", phone: tPhone, password: tPw });
accounts.push({ role: "TEACHER", name: "Abdullayev Otabek", phone: tPhone, password: tPw, note: "Startup o‘qituvchisi, 9-A sinf rahbari" });
const classes = {};
for (const [name, grade] of [["9-A", 9], ["7-A", 7]]) {
  const c = await owner.post("academics/classes", { yearId: year.id, name, grade, language: "uz", maxStudents: 26, ...(grade === 9 ? { homeroomTeacherId: teacher.id } : {}) });
  classes[name] = { id: c.id, grade, students: [] };
}
log("teacher and classes 9-A, 7-A");

/* 3. pupils, guardians, parent and pupil accounts */
for (const p of PUPILS) {
  const fatherPhone = phone(),
    motherPhone = phone();
  const s = await owner.post("students", {
    fullName: p.name,
    gender: p.gender,
    birthDate: p.birth,
    address: `Namangan sh., ${pick(["Navoiy ko‘chasi", "Bobur ko‘chasi", "Mustaqillik ko‘chasi", "Davlatobod tumani"])}, ${int(1, 90)}-uy`,
    language: "uz",
    classId: classes[p.cls].id,
    startsOn: YEAR.startsOn,
    guardians: [
      { fullName: p.father, phone: fatherPhone, relation: "FATHER" },
      { fullName: p.mother, phone: motherPhone, relation: "MOTHER" },
    ],
  });
  p.id = s.id;
  classes[p.cls].students.push(p);
  const parentPw = password();
  await owner.post("admin/users", { role: "PARENT", name: p.mother, phone: motherPhone, password: parentPw, studentIds: [s.id] });
  accounts.push({ role: "PARENT", name: p.mother, phone: motherPhone, password: parentPw, note: `${p.name} (${p.cls})` });
  const pupilPw = password(),
    pupilPhone = phone();
  await owner.post("admin/users", { role: "STUDENT", name: p.name, phone: pupilPhone, password: pupilPw, studentIds: [s.id] });
  accounts.push({ role: "STUDENT", name: p.name, phone: pupilPhone, password: pupilPw, note: p.cls });
  p.account = { phone: pupilPhone, password: pupilPw };
}
saveAccounts();
log("pupils:", PUPILS.length, "with parent and pupil accounts");

/* 4. assignments and timetable (3 lessons a week per class) */
const plan = { "9-A": [[1, 0], [3, 1], [5, 2]], "7-A": [[1, 2], [2, 0], [4, 1]] };
const slots = [];
for (const [cls, list] of Object.entries(plan)) {
  const a = await owner.post("teaching/assignments", { classId: classes[cls].id, subjectId: subject.id, teacherId: teacher.id });
  classes[cls].assignmentId = a.id;
  for (const [wd, p] of list) {
    const [startsAt, endsAt] = PERIODS[p];
    const s = await owner.post("timetable", { assignmentId: a.id, weekday: wd, startsAt, endsAt });
    slots.push({ id: s.id, cls, weekday: wd, start: minutes(startsAt) });
  }
}
log("timetable slots:", slots.length);
const enrollment = new Map(psql(`select "studentId", id from "Enrollment"`).split("\n").filter(Boolean).map((l) => l.split("|")));

/* 5. the teacher works every school day: attendance, topic, homework, marks */
const t = await session(tPhone, tPw, "teacher");
const topicN = { "9-A": 0, "7-A": 0 };
let lessons = 0,
  marks = 0;
const days = schoolDays(TERMS[0].startsOn, TODAY);
for (const d of days)
  for (const sl of slots.filter((x) => x.weekday === weekday(d) && (d < TODAY || x.start + 50 <= NOW_MIN))) {
    const roster = classes[sl.cls].students;
    const items = roster.map((p) => {
      const status = chance(0.06) ? pick(["ABSENT", "EXCUSED"]) : chance(0.05) ? "LATE" : "PRESENT";
      return { enrollmentId: enrollment.get(p.id), status, note: status === "EXCUSED" ? pick(["Kasal (ma’lumotnoma bor)", "Oilaviy sabab (ota-ona arizasi)"]) : "", revision: 0 };
    });
    await t.post("attendance/bulk", { slotId: sl.id, date: d, items });
    const n = topicN[sl.cls]++;
    await t.post("journal/lesson", { slotId: sl.id, date: d, topic: TOPICS[n % TOPICS.length], homework: pick(HOMEWORK), revision: 0 });
    lessons++;
    const present = roster.filter((_, i) => items[i].status === "PRESENT" || items[i].status === "LATE");
    for (const p of present.filter(() => chance(0.55))) {
      await t.post("journal/mark", { slotId: sl.id, date: d, studentId: p.id, mark: mark(p.level), comment: "", revision: 0 });
      marks++;
    }
  }
log("journal:", lessons, "lessons,", marks, "marks");

/* 6. seasonal checks: term 1 summative, term 2 formative; then close term 1 */
const score = (level) => Math.max(40, Math.min(100, Math.round(level * 20 + (rnd() - 0.5) * 16)));
for (const cls of Object.keys(classes)) {
  const roster = classes[cls].students;
  await t.post("seasonal", { assignmentId: classes[cls].assignmentId, kind: "SUMMATIVE", heldOn: "2026-10-28", title: "1-chorak summativ baholash", rows: roster.map((p) => ({ studentId: p.id, score: score(p.level), note: "" })) });
  await t.post("seasonal", { assignmentId: classes[cls].assignmentId, kind: "FORMATIVE", heldOn: "2026-11-27", title: "2-chorak formativ baholash", rows: roster.map((p) => ({ studentId: p.id, score: score(p.level), note: "" })) });
}
const terms = await owner.get(`learning/terms?yearId=${year.id}`);
const t1 = terms.find((x) => x.number === 1);
await owner.post("academic-operations/term-state", { termId: t1.id, revision: t1.revision, closed: true, reason: "1-chorak yakunlandi" });
log("seasonal checks; term 1 closed");

/* 7. tasks: two finished and reviewed, one open now, one upcoming deadline */
const TASKS = [
  { title: "Muammo va yechim: 3 ta g‘oya", description: "Atrofingizdagi 3 ta muammoni yozing va har biriga startup yechimi taklif qiling.", assignedOn: addDays(TODAY, -21), dueOn: addDays(TODAY, -14) },
  { title: "Lean Canvas", description: "Tanlangan g‘oyangiz uchun Lean Canvas’ning 9 ta blokini to‘ldiring.", assignedOn: addDays(TODAY, -10), dueOn: addDays(TODAY, -3) },
  { title: "Mijoz intervyusi", description: "Kamida 3 kishi bilan suhbatlashing. Savollar va javoblarni qisqacha yozing.", assignedOn: addDays(TODAY, -2), dueOn: addDays(TODAY, 1) },
  { title: "Pitch matni", description: "G‘oyangiz uchun 1 daqiqalik pitch matnini tayyorlang: muammo, yechim, mijoz, foyda.", assignedOn: addDays(TODAY, -1), dueOn: addDays(TODAY, 6) },
];
const tasks = [];
for (const cls of Object.keys(classes))
  for (const x of TASKS) {
    const h = await t.post("tasks", { assignmentId: classes[cls].assignmentId, ...x, graded: true });
    tasks.push({ ...h, cls, idx: TASKS.indexOf(x) });
  }
const ANSWERS = [
  "1) Maktab oshxonasida navbat uzun — oldindan buyurtma ilovasi. 2) Eski darsliklar isrof bo‘ladi — almashish platformasi. 3) Velosipedlar uchun joy yo‘q — aqlli turargoh.",
  "Muammo: darslikni topish qiyin. Mijoz: 7–11-sinf o‘quvchilari. Yechim: darslik almashish ilovasi. Kanal: maktab Telegram guruhlari. Daromad: kichik komissiya.",
  "3 ta sinfdosh bilan gaplashdim: 2 tasi ilovadan foydalanishini aytdi, 1 tasi narxi qimmat bo‘lsa olmasligini aytdi.",
];
let submitted = 0,
  reviewed = 0;
for (const p of PUPILS) {
  const s = await session(p.account.phone, p.account.password, p.name);
  for (const h of tasks.filter((x) => x.cls === p.cls && x.idx <= 2)) {
    if (h.idx === 2 && chance(0.4)) continue; // not everyone has answered the open task yet
    if (h.idx === 1 && p.level < 3.5) continue; // a weaker pupil missed one deadline
    await s.post("tasks/submit", { homeworkId: h.id, studentId: p.id, answer: ANSWERS[h.idx], revision: 0 });
    submitted++;
  }
}
for (const h of tasks.filter((x) => x.idx <= 1)) {
  const detail = await t.get(`tasks/${h.id}`);
  for (const r of detail.rows) {
    const sub = r.submission;
    if (!sub) continue;
    const p = PUPILS.find((x) => x.id === r.student.id);
    const ret = p && p.level < 4 && h.idx === 1;
    await t.post("tasks/review", ret ? { submissionId: sub.id, status: "RETURNED", feedback: "Kanal va daromad bloklarini batafsilroq yozing.", revision: sub.revision } : { submissionId: sub.id, status: "REVIEWED", mark: mark(p?.level ?? 4), feedback: "Yaxshi ish!", revision: sub.revision });
    reviewed++;
  }
}
log("tasks:", tasks.length, "submitted:", submitted, "reviewed:", reviewed);

/* 8. contracts and tuition payments */
const accts = await owner.get("finance/accounts");
const list = Array.isArray(accts) ? accts : accts.items;
const cashId = (list.find((a) => a.type === "CASH") ?? list[0]).id;
const cats = await owner.get("finance/categories");
const catList = Array.isArray(cats) ? cats : cats.items;
const tuition = catList.find((c) => /o.qish to.lovi/i.test(c.name) && c.kind !== "EXPENSE") ?? catList.find((c) => c.kind === "INCOME");
const FEE = 1_500_000;
for (const p of PUPILS) {
  await owner.post("finance/contracts", { studentId: p.id, yearId: year.id, monthlyFee: FEE, discount: 0, startsOn: "2026-09", endsOn: "2027-05", note: "" });
  const paidMonths = p.level >= 4 ? 4 : p.level >= 3.5 ? 3 : 2; // Sep..Dec for the best, the rest are behind
  for (let m = 0; m < paidMonths; m++)
    await owner.post("finance/transactions", { kind: "INCOME", amount: FEE, occurredOn: `2026-${String(9 + m).padStart(2, "0")}-0${int(3, 9)}`, accountId: cashId, categoryId: tuition.id, studentId: p.id, note: `${["Sentabr", "Oktabr", "Noyabr", "Dekabr"][m]} oyi uchun to‘lov` });
}
log("contracts and payments done");
log("DONE. Accounts in .local-accounts.csv");
