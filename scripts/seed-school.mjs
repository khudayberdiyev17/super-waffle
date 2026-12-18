/**
 * Fills an empty Edunis database (one owner admin left) with a realistic demo school and
 * then works it the way a real school would, mostly through the public API:
 *   1. owner admin: settings, year, terms, bell schedule, subjects, staff roles, staff, teachers, classes;
 *   2. secretary (role-limited admin): students with guardians, parent and student accounts;
 *   3. owner admin: teaching assignments and the weekly timetable;
 *   4. term 1 history (lessons, attendance, marks) is bulk-loaded straight into the database;
 *   5. teachers: term 1 summative exams, then the owner closes term 1;
 *   6. teachers: every school day of term 2 up to now (attendance, topic, homework, marks);
 *   7. accountant: contracts, tuition payments, expenses, salaries, bonuses;
 *   8. deputies and teachers: events, cases, achievements, certificates.
 *
 * Usage (from the Edunis folder, app running on http://localhost:5173):
 *   node scripts/seed-school.mjs .local-admin.txt
 * Login data for every created account is written to .local-accounts.csv (local use only).
 *
 * Optional environment:
 *   SEED_SIZE=small   one class per grade (1-A … 11-A), 120 pupils, 20 teachers; default: two classes, ~450 pupils.
 *   SEED_API, SEED_ORIGIN, SEED_PSQL   where the API and the database are, e.g. when run inside the container:
 *     SEED_API=http://127.0.0.1:3001/api/ SEED_ORIGIN=https://dash.example.uz
 *     SEED_PSQL="psql -h 127.0.0.1 -U edunis -d edunis"   (PGPASSWORD from POSTGRES_PASSWORD)
 */
import { readFileSync, writeFileSync } from "node:fs";
import { execSync } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import * as D from "./seed-data.mjs";

const BASE = process.env.SEED_API || "http://localhost:5173/api/";
const ORIGIN = process.env.SEED_ORIGIN || "http://localhost:5173";
const PSQL = process.env.SEED_PSQL || "docker compose exec -T db psql -U edunis -d edunis";
const SMALL = process.env.SEED_SIZE === "small";
const LETTERS = SMALL ? ["A"] : ["A", "B"];
// small: 120 pupils over 11 classes; default: 17-24 per class.
const classSize = (index) => (SMALL ? (index < 10 ? 11 : 10) : int(17, 24));
const SMALL_TEACHERS = { primary: 4, eng: 2, rus: 1, ona: 2, mat: 2, tarix: 1, geo: 1, bio: 1, fiz: 1, kim: 1, info: 1, pe: 1, mus: 1, art: 1 };
const teacherCount = (p) => (SMALL ? SMALL_TEACHERS[p.pool] : p.count);
const txt = readFileSync(process.argv[2] ?? ".local-admin.txt", "utf8");
const OWNER = { phone: /Phone:\s*(\S+)/.exec(txt)[1], password: /Password:\s*(\S+)/.exec(txt)[1] };

/* ───────────── helpers ───────────── */
let seed = 20261209;
const rnd = () => {
  seed |= 0;
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const pick = (a) => a[Math.floor(rnd() * a.length)];
const int = (lo, hi) => lo + Math.floor(rnd() * (hi - lo + 1));
const chance = (p) => rnd() < p;
const shuffle = (a) => {
  const b = [...a];
  for (let i = b.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [b[i], b[j]] = [b[j], b[i]];
  }
  return b;
};
const weighted = (pairs) => {
  let r = rnd() * pairs.reduce((n, p) => n + p[1], 0);
  for (const [v, w] of pairs) if ((r -= w) < 0) return v;
  return pairs[pairs.length - 1][0];
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const iso = (d) => d.toISOString().slice(0, 10);
const day = (s) => new Date(s + "T00:00:00Z");
const addDays = (s, n) => iso(new Date(day(s).getTime() + n * 86400000));
const weekday = (s) => day(s).getUTCDay() || 7;
const hhmm = (m) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
const minutes = (s) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3, 5));
const tashkent = () => {
  const now = new Date(Date.now() + 5 * 3600000);
  return { date: iso(now), minute: now.getUTCHours() * 60 + now.getUTCMinutes() };
};
const NOW = tashkent();
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);

const usedPhones = new Set([OWNER.phone]);
function phone() {
  for (;;) {
    const p = "+998" + pick(["90", "91", "93", "94", "95", "97", "98", "99", "88", "33", "50", "77"]) + String(int(0, 9999999)).padStart(7, "0");
    if (!usedPhones.has(p)) {
      usedPhones.add(p);
      return p;
    }
  }
}
const password = () => {
  const a = "abcdefghjkmnpqrstuvwxyz23456789";
  return Array.from(randomBytes(10), (b) => a[b % a.length]).join("") + "A7";
};

/** Login is rate-limited to 20 per minute per address, so logins are spaced out. */
let lastLogin = 0;
async function session(phoneNo, pw, label) {
  const wait = lastLogin + 3200 - Date.now();
  if (wait > 0) await sleep(wait);
  lastLogin = Date.now();
  let cookie = "";
  const call = async (method, path, body) => {
    for (let attempt = 0; ; attempt++) {
      let r;
      try {
        r = await fetch(BASE + path, { method, headers: { "Content-Type": "application/json", Origin: ORIGIN, Cookie: cookie }, body: body === undefined ? undefined : JSON.stringify(body) });
      } catch (e) {
        // A dropped keep-alive connection: retry the same request a few times.
        if (attempt < 5) {
          await sleep(1000 * (attempt + 1));
          continue;
        }
        throw new Error(`${label} ${method} ${path} -> network error: ${e.cause?.code ?? e.message}`);
      }
      const set = r.headers.get("set-cookie");
      if (set) cookie = set.split(";")[0];
      const data = await r.json().catch(() => ({}));
      if (r.status === 429 && attempt < 5) {
        await sleep(15000);
        continue;
      }
      if (r.status >= 400) {
        const e = new Error(`${label} ${method} ${path} -> ${r.status} ${data.message ?? ""}`);
        e.status = r.status;
        e.body = data;
        throw e;
      }
      return data;
    }
  };
  const s = { get: (p) => call("GET", p), post: (p, b) => call("POST", p, b ?? {}) };
  await s.post("auth/login", { phone: phoneNo, password: pw });
  return s;
}
async function pool(items, n, fn) {
  let i = 0;
  const workers = Array.from({ length: Math.min(n, items.length) }, async () => {
    while (i < items.length) {
      const idx = i++;
      await fn(items[idx], idx);
    }
  });
  await Promise.all(workers);
}
const sql = (q) => execSync(`${PSQL} -tAq -v ON_ERROR_STOP=1`, { input: q, encoding: "utf8", maxBuffer: 1 << 28 }).trim();
const csv = (v) => (v === null || v === undefined ? "" : `"${String(v).replace(/"/g, '""')}"`);
function copy(table, cols, rows) {
  if (!rows.length) return;
  const body = rows.map((r) => r.map(csv).join(",")).join("\n");
  // COPY and its rows both go through stdin, so the command needs no shell quoting.
  const head = `COPY "${table}"(${cols.map((c) => `"${c}"`).join(",")}) FROM STDIN WITH (FORMAT csv);`;
  execSync(`${PSQL} -q -v ON_ERROR_STOP=1`, { input: `${head}\n${body}\n\\.\n`, encoding: "utf8", maxBuffer: 1 << 28 });
}

/* ───────────── people generation ───────────── */
const accounts = []; // { role, name, phone, password, note }
function person(gender) {
  const s = pick(D.SURNAMES);
  return gender === "F" ? `${D.feminine(s)} ${pick(D.FEMALE)}` : `${s} ${pick(D.MALE)}`;
}
function adult(gender) {
  const s = pick(D.SURNAMES);
  return gender === "F" ? `${D.feminine(s)} ${pick(D.MOTHER)}` : `${s} ${pick(D.FATHER)}`;
}

function saveAccounts() {
  const header = "rol,ism,telefon,parol,izoh";
  const lines = [header, ...accounts.map((a) => [a.role, a.name, a.phone, a.password, a.note].map(csv).join(","))];
  writeFileSync(".local-accounts.csv", String.fromCharCode(0xfeff) + lines.join(String.fromCharCode(10)) + String.fromCharCode(10), "utf8");
}

/* ───────────── school calendar ───────────── */
function schoolDays(from, to) {
  const out = [];
  for (let d = from; d <= to; d = addDays(d, 1)) {
    const w = weekday(d);
    if (w > 5 || D.HOLIDAYS.has(d) || D.BREAKS.some(([a, b]) => d >= a && d <= b)) continue;
    out.push(d);
  }
  return out;
}

/* ───────────── timetable builder ───────────── */
function buildTimetable(classes) {
  // classes: [{ id, grade, units: [{ assignmentId, subject, teacherId, hours }] }]
  let best = null;
  for (let attempt = 0; attempt < 1500; attempt++) {
    const busy = new Set(); // teacherId|d|p
    const grid = new Map(); // classId -> [{assignmentId, d, p}]
    let missing = 0;
    for (const c of classes) grid.set(c.id, []);
    const left = new Map(classes.map((c) => [c.id, c.units.map((u) => ({ ...u, left: u.hours }))]));
    const perDay = new Map(
      classes.map((c) => {
        const total = c.units.reduce((n, u) => n + u.hours, 0);
        const base = Math.floor(total / 5),
          extra = total % 5;
        return [c.id, shuffle([0, 1, 2, 3, 4]).map((_, i) => base + (i < extra ? 1 : 0))];
      }),
    );
    for (let d = 0; d < 5; d++) {
      const todayCount = new Map(); // classId|subject -> n
      for (let p = 0; p < 7; p++) {
        for (const c of shuffle(classes)) {
          if (p >= perDay.get(c.id)[d]) continue;
          const daysLeft = 5 - d;
          const options = left
            .get(c.id)
            .filter((u) => u.left > 0 && !busy.has(`${u.teacherId}|${d}|${p}`) && (todayCount.get(`${c.id}|${u.subject}`) ?? 0) < (u.hours > 5 ? 2 : 1))
            .map((u) => ({ u, score: u.left / daysLeft + rnd() * 0.6 }))
            .sort((a, b) => b.score - a.score);
          if (!options.length) {
            missing++;
            continue;
          }
          const u = options[0].u;
          u.left--;
          busy.add(`${u.teacherId}|${d}|${p}`);
          todayCount.set(`${c.id}|${u.subject}`, (todayCount.get(`${c.id}|${u.subject}`) ?? 0) + 1);
          grid.get(c.id).push({ assignmentId: u.assignmentId, d, p });
        }
      }
    }
    // Anything left goes into the first free period after the class's day, so no hour is lost.
    for (const c of classes)
      for (const u of left.get(c.id))
        while (u.left > 0) {
          let placed = false;
          for (let d = 0; d < 5 && !placed; d++)
            for (let p = 0; p < 7 && !placed; p++) {
              if (grid.get(c.id).some((x) => x.d === d && x.p === p) || busy.has(`${u.teacherId}|${d}|${p}`)) continue;
              if (grid.get(c.id).filter((x) => x.d === d && left.get(c.id).find((v) => v.assignmentId === x.assignmentId)?.subject === u.subject).length >= (u.hours > 5 ? 2 : 1)) continue;
              grid.get(c.id).push({ assignmentId: u.assignmentId, d, p });
              busy.add(`${u.teacherId}|${d}|${p}`);
              u.left--;
              placed = true;
            }
          if (!placed) break;
        }
    const gaps = classes.reduce((n, c) => {
      for (let d = 0; d < 5; d++) {
        const ps = grid.get(c.id).filter((x) => x.d === d).map((x) => x.p);
        if (ps.length) n += Math.max(...ps) + 1 - ps.length;
      }
      return n;
    }, 0);
    missing = gaps;
    const unplaced = [...left.values()].flat().reduce((n, u) => n + u.left, 0);
    const score = missing + unplaced * 100;
    if (!best || score < best.score) best = { score, grid, unplaced };
    if (score === 0) break;
  }
  return best;
}

/* ───────────── attendance & marks model ───────────── */
const studentModel = new Map(); // studentId -> { ability, sickProne, lateProne }
const dayStatus = new Map(); // studentId|date -> "ABSENT" | "EXCUSED" | null
function planAbsences(studentIds, days) {
  for (const id of studentIds) {
    const m = studentModel.get(id);
    let sickLeft = 0;
    for (const d of days) {
      if (sickLeft > 0) {
        dayStatus.set(`${id}|${d}`, "EXCUSED");
        sickLeft--;
        continue;
      }
      if (chance(m.sickProne ? 0.03 : 0.008)) {
        sickLeft = int(1, 3);
        dayStatus.set(`${id}|${d}`, "EXCUSED");
      } else if (chance(m.truant ? 0.04 : 0.006)) dayStatus.set(`${id}|${d}`, "ABSENT");
    }
  }
}
function lessonStatus(studentId, d, period) {
  const s = dayStatus.get(`${studentId}|${d}`);
  if (s) return s;
  const m = studentModel.get(studentId);
  if (chance(period === 0 ? (m.lateProne ? 0.15 : 0.03) : 0.008)) return "LATE";
  return "PRESENT";
}
const EXCUSE = ["Kasallik sababli (shifokor ma’lumotnomasi)", "Ota-onasi ariza bilan ogohlantirgan", "Oilaviy sabab bilan (ariza bor)", "Shifoxonada davolanmoqda"];
function mark(studentId) {
  const a = studentModel.get(studentId).ability;
  const table = {
    strong: [[5, 0.62], [4, 0.33], [3, 0.05]],
    good: [[5, 0.3], [4, 0.5], [3, 0.18], [2, 0.02]],
    avg: [[5, 0.1], [4, 0.4], [3, 0.42], [2, 0.08]],
    weak: [[4, 0.18], [3, 0.55], [2, 0.27]],
  }[a];
  return weighted(table);
}
function score(studentId) {
  const a = studentModel.get(studentId).ability;
  const [lo, hi] = { strong: [84, 100], good: [68, 92], avg: [52, 78], weak: [34, 62] }[a];
  return int(lo, hi);
}
function topicFor(subject, n) {
  const list = D.TOPICS[subject];
  return list[n % list.length] + (n >= list.length ? " (takrorlash)" : "");
}
function homework() {
  const n = int(3, 180);
  return pick(D.HOMEWORK).replace("{n}", String(n)).replace("{m}", String(n + int(1, 4)));
}

/* ═════════════ main ═════════════ */
const owner = await session(OWNER.phone, OWNER.password, "owner");
log("owner signed in");

/* 1. school structure */
await owner.post("school/settings", { maxMark: 5 });
await owner.post("school/periods", { periods: D.PERIODS.map(([startsAt, endsAt]) => ({ startsAt, endsAt })) });
const year = await owner.post("academics/years", D.YEAR);
await owner.post("learning/terms", { yearId: year.id, terms: D.TERMS });
const subjects = {};
for (const s of D.SUBJECTS) subjects[s.key] = await owner.post("school/subjects", { name: s.name, color: s.color, active: true, seasonal: s.seasonal });
log("structure: year, 4 terms, 7 periods,", D.SUBJECTS.length, "subjects");

/* staff roles */
const { catalog } = await owner.get("roles");
const all = new Set(catalog.flatMap((g) => g.resources.flatMap((r) => r.actions.map((a) => `${r.key}.${a.key}`))));
const perms = (...keys) => keys.flatMap((k) => (k.endsWith(".*") ? [...all].filter((p) => p.startsWith(k.slice(0, -1))) : [k])).filter((p) => all.has(p));
const ROLES = {
  deputyAcademic: {
    name: "O‘quv ishlari bo‘yicha direktor o‘rinbosari",
    description: "Dars jadvali, jurnal, o‘qituvchilar va o‘quv natijalari nazorati",
    permissions: perms("dashboard.*", "classes.*", "subjects.*", "teachers.*", "students.view", "guardians.view", "certificates.*", "checklist.*", "journal.*", "timetable.*", "seasonal.*", "analytics.*", "achievements.view"),
  },
  deputyPastoral: {
    name: "Ma’naviy-ma’rifiy ishlar bo‘yicha direktor o‘rinbosari",
    description: "Tadbirlar, tarbiyaviy ishlar va o‘quvchilar yutuqlari",
    permissions: perms("dashboard.*", "classes.view", "students.view", "guardians.view", "journal.view", "analytics.*", "pastoral.*", "achievements.*"),
  },
  secretary: {
    name: "Kotiba",
    description: "O‘quvchilar qabuli, ota-onalar va akkauntlar",
    permissions: perms("dashboard.*", "classes.view", "students.*", "guardians.*", "certificates.*", "accounts.*"),
  },
  cashier: {
    name: "Kassir",
    description: "To‘lovlarni qabul qilish va qarzdorlarni kuzatish",
    permissions: perms("finance.cash.view", "finance.transactions.view", "finance.transactions.create", "finance.debtors.*", "finance.contracts.view"),
  },
  psychologist: {
    name: "Psixolog",
    description: "O‘quvchilar bilan individual ishlash",
    permissions: perms("classes.view", "students.view", "guardians.view", "pastoral.*"),
  },
};
for (const r of Object.values(ROLES)) r.id = (await owner.post("roles", { name: r.name, description: r.description, permissions: r.permissions })).id;
log("staff roles:", Object.values(ROLES).map((r) => `${r.name} (${r.permissions.length})`).join(", "));

/* administration */
const staff = {};
async function account(s, role, name, note, extra = {}) {
  const pw = password(),
    ph = phone();
  const u = await s.post("admin/users", { role, name, phone: ph, password: pw, ...extra });
  accounts.push({ role, name, phone: ph, password: pw, note });
  return { ...u, phone: ph, password: pw };
}
staff.deputyAcademic = await account(owner, "ADMIN", adult("F"), ROLES.deputyAcademic.name, { staffRoleId: ROLES.deputyAcademic.id });
staff.deputyPastoral = await account(owner, "ADMIN", adult("M"), ROLES.deputyPastoral.name, { staffRoleId: ROLES.deputyPastoral.id });
staff.secretary = await account(owner, "ADMIN", adult("F"), ROLES.secretary.name, { staffRoleId: ROLES.secretary.id });
staff.cashier = await account(owner, "ADMIN", adult("F"), ROLES.cashier.name, { staffRoleId: ROLES.cashier.id });
staff.psychologist = await account(owner, "ADMIN", adult("F"), ROLES.psychologist.name, { staffRoleId: ROLES.psychologist.id });
staff.accountant = await account(owner, "FINANCE", adult("F"), "Bosh hisobchi");
log("administration: 6 accounts");

/* teachers */
const teachers = []; // { id, name, phone, password, pool, subjects, load }
for (const p of D.TEACHER_POOLS)
  for (let i = 0; i < teacherCount(p); i++) {
    const g = p.gender === "F" ? (chance(0.85) ? "F" : "M") : chance(0.8) ? "M" : "F";
    const u = await account(owner, "TEACHER", adult(g), p.title);
    teachers.push({ ...u, pool: p.pool, subjects: p.subjects, load: 0, lazy: chance(0.15) });
  }
log("teachers:", teachers.length);

/* classes 1-A … 11-B */
const classes = [];
const primary = teachers.filter((t) => t.pool === "primary");
const upper = shuffle(teachers.filter((t) => t.pool !== "primary" && !["pe", "mus", "art"].includes(t.pool)));
let pi = 0,
  ui = 0;
for (let grade = 1; grade <= 11; grade++)
  for (const letter of LETTERS) {
    const homeroom = grade <= 4 ? primary[pi++] : upper[ui++];
    const c = await owner.post("academics/classes", { yearId: year.id, name: `${grade}-${letter}`, grade, language: "uz", maxStudents: 26, homeroomTeacherId: homeroom.id });
    classes.push({ id: c.id, name: `${grade}-${letter}`, grade, homeroom, students: [] });
  }
log("classes:", classes.map((c) => c.name).join(" "));

/* 2. students, guardians, parent and student accounts — entered by the secretary */
const secretary = await session(staff.secretary.phone, staff.secretary.password, "secretary");
const families = [];
const students = []; // { id, code, name, gender, classId, grade, family }
for (const c of classes) {
  const size = classSize(classes.indexOf(c));
  for (let i = 0; i < size; i++) {
    // About one child in eight has an older or younger sibling already at the school.
    const sibling = families.length && chance(0.12) ? pick(families.filter((f) => f.kids.every((k) => k.grade !== c.grade))) : null;
    const family = sibling ?? { surname: pick(D.SURNAMES), father: pick(D.FATHER), mother: pick(D.MOTHER), motherSurname: D.feminine(pick(D.SURNAMES)), fatherPhone: phone(), motherPhone: phone(), address: `Toshkent sh., ${pick(D.STREETS)}, ${int(1, 120)}-uy`, kids: [] };
    if (!sibling) families.push(family);
    const gender = chance(0.5) ? "M" : "F";
    const name = `${gender === "F" ? D.feminine(family.surname) : family.surname} ${pick(gender === "F" ? D.FEMALE : D.MALE)}`;
    const birthYear = 2026 - 6 - c.grade - (chance(0.25) ? 1 : 0);
    const birthDate = `${birthYear}-${String(int(1, 12)).padStart(2, "0")}-${String(int(1, 28)).padStart(2, "0")}`;
    const s = await secretary.post("students", {
      fullName: name,
      gender,
      birthDate,
      address: family.address,
      language: "uz",
      classId: c.id,
      startsOn: D.YEAR.startsOn,
      guardians: [
        { fullName: `${family.surname} ${family.father}`, phone: family.fatherPhone, relation: "FATHER" },
        { fullName: `${family.motherSurname} ${family.mother}`, phone: family.motherPhone, relation: "MOTHER" },
      ],
    });
    const st = { id: s.id, code: s.code, name, gender, classId: c.id, grade: c.grade, family };
    family.kids.push(st);
    students.push(st);
    c.students.push(st);
    const ability = weighted([["strong", 0.22], ["good", 0.43], ["avg", 0.28], ["weak", 0.07]]);
    studentModel.set(s.id, { ability, sickProne: chance(0.12), lateProne: chance(0.06), truant: ability === "weak" && chance(0.4) });
  }
}
log("students:", students.length, "families:", families.length);

// One parent account per family (the parent the school mostly talks to), linked to all their children.
for (const f of families) {
  const mother = chance(0.62);
  const name = mother ? `${f.motherSurname} ${f.mother}` : `${f.surname} ${f.father}`;
  const pw = password();
  const ph = mother ? f.motherPhone : f.fatherPhone;
  await secretary.post("admin/users", { role: "PARENT", name, phone: ph, password: pw, studentIds: f.kids.map((k) => k.id) });
  accounts.push({ role: "PARENT", name, phone: ph, password: pw, note: f.kids.map((k) => `${k.name} (${classes.find((c) => c.id === k.classId).name})`).join("; ") });
  f.parent = { phone: ph, password: pw, name };
}
// Pupils from 5th grade up get their own account.
for (const s of students.filter((x) => x.grade >= 5)) {
  const pw = password(),
    ph = phone();
  await secretary.post("admin/users", { role: "STUDENT", name: s.name, phone: ph, password: pw, studentIds: [s.id] });
  accounts.push({ role: "STUDENT", name: s.name, phone: ph, password: pw, note: classes.find((c) => c.id === s.classId).name });
  s.account = { phone: ph, password: pw };
}
saveAccounts();
log("family accounts:", families.length, "parents,", students.filter((s) => s.account).length, "pupils");

/* 3. teaching assignments and timetable */
const subjectPool = (subject, grade) => {
  if (grade <= 4 && D.TEACHER_POOLS[0].subjects.includes(subject)) return "primary";
  return D.TEACHER_POOLS.find((p) => p.pool !== "primary" && p.subjects.includes(subject)).pool;
};
const assignments = []; // { id, classId, grade, subject, teacherId, hours }
for (const c of classes) {
  const chosen = new Map(); // pool -> teacher
  for (const [subject, hours] of Object.entries(D.curriculum(c.grade))) {
    const poolKey = subjectPool(subject, c.grade);
    let t = chosen.get(poolKey);
    if (!t) {
      t = poolKey === "primary" ? c.homeroom : teachers.filter((x) => x.pool === poolKey).sort((a, b) => a.load - b.load)[0];
      chosen.set(poolKey, t);
    }
    t.load += hours;
    const a = await owner.post("teaching/assignments", { classId: c.id, subjectId: subjects[subject].id, teacherId: t.id });
    assignments.push({ id: a.id, classId: c.id, grade: c.grade, subject, teacherId: t.id, hours });
  }
}
log("assignments:", assignments.length, "teacher load:", teachers.map((t) => t.load).join(","));

const plan = buildTimetable(classes.map((c) => ({ id: c.id, grade: c.grade, units: assignments.filter((a) => a.classId === c.id).map((a) => ({ assignmentId: a.id, subject: a.subject, teacherId: a.teacherId, hours: a.hours })) })));
log("timetable plan: unplaced", plan.unplaced, "gaps", plan.score - plan.unplaced * 100);
if (plan.unplaced) throw new Error("Timetable could not place every lesson");
const slots = []; // { id, assignmentId, classId, teacherId, subject, weekday, period, start }
for (const [classId, list] of plan.grid)
  for (const x of list) {
    const [startsAt, endsAt] = D.PERIODS[x.p];
    const s = await owner.post("timetable", { assignmentId: x.assignmentId, weekday: x.d + 1, startsAt, endsAt });
    const a = assignments.find((y) => y.id === x.assignmentId);
    slots.push({ id: s.id, assignmentId: a.id, classId, teacherId: a.teacherId, subject: a.subject, grade: a.grade, weekday: x.d + 1, period: x.p, start: minutes(startsAt) });
  }
log("timetable slots:", slots.length);

/* enrollment ids for attendance */
const enrollment = new Map(
  sql(`select "studentId", id from "Enrollment"`)
    .split("\n")
    .filter(Boolean)
    .map((l) => l.split("|")),
);
const term1Days = schoolDays(D.TERMS[0].startsOn, D.TERMS[0].endsOn);
const term2Days = schoolDays(D.TERMS[1].startsOn, NOW.date);
planAbsences(
  students.map((s) => s.id),
  [...term1Days, ...term2Days],
);

/* 4. term 1 history, bulk-loaded */
{
  const lessons = [],
    att = [],
    marks = [];
  const topicN = new Map();
  for (const d of term1Days)
    for (const sl of slots.filter((x) => x.weekday === weekday(d))) {
      const id = randomUUID();
      const n = topicN.get(sl.assignmentId) ?? 0;
      topicN.set(sl.assignmentId, n + 1);
      const ts = `${d} ${hhmm(sl.start + 50)}:00`;
      lessons.push([id, sl.id, d, topicFor(sl.subject, n), chance(0.7) ? homework() : "", 1, ts]);
      const roster = classes.find((c) => c.id === sl.classId).students;
      const present = [];
      for (const st of roster) {
        const status = lessonStatus(st.id, d, sl.period);
        att.push([randomUUID(), sl.id, enrollment.get(st.id), d, status, status === "EXCUSED" ? pick(EXCUSE) : "", 1, ts]);
        if (status === "PRESENT" || status === "LATE") present.push(st);
      }
      if (sl.grade > 1) for (const st of shuffle(present).slice(0, int(3, 6))) marks.push([randomUUID(), id, st.id, mark(st.id), "", sl.teacherId, 1, ts, ts]);
    }
  copy("Lesson", ["id", "slotId", "lessonDate", "topic", "homework", "revision", "updatedAt"], lessons);
  copy("Attendance", ["id", "slotId", "enrollmentId", "lessonDate", "status", "note", "revision", "updatedAt"], att);
  copy("LessonMark", ["id", "lessonId", "studentId", "mark", "comment", "createdById", "revision", "createdAt", "updatedAt"], marks);
  log("term 1 history:", lessons.length, "lessons,", att.length, "attendance rows,", marks.length, "marks");
}

/* teacher sessions */
const tSession = new Map();
for (const t of teachers) tSession.set(t.id, await session(t.phone, t.password, t.name));
log("teachers signed in:", tSession.size);

/* 5. term 1 summative exams, then close term 1 */
const seasonalAssignments = assignments.filter((a) => D.SUBJECTS.find((s) => s.key === a.subject).seasonal && a.grade >= 2);
await pool(seasonalAssignments, 6, async (a) => {
  const roster = classes.find((c) => c.id === a.classId).students;
  await tSession.get(a.teacherId).post("seasonal", {
    assignmentId: a.id,
    kind: "SUMMATIVE",
    heldOn: pick(["2026-10-26", "2026-10-27", "2026-10-28", "2026-10-29"]),
    title: "1-chorak summativ baholash",
    rows: roster.map((s) => ({ studentId: s.id, score: dayStatus.get(`${s.id}|2026-10-28`) ? null : score(s.id), note: "" })).filter((r) => r.score !== null),
  });
});
const terms = await owner.get(`learning/terms?yearId=${year.id}`);
const t1 = terms.find((t) => t.number === 1);
await owner.post("academic-operations/term-state", { termId: t1.id, revision: t1.revision, closed: true, reason: "1-chorak yakunlandi, baholar tasdiqlandi (pedagogik kengash qarori)" });
log("term 1: summative exams for", seasonalAssignments.length, "class subjects; term closed");

/* 6. term 2, day by day, as each teacher would */
{
  let lessonCalls = 0,
    markCalls = 0,
    skipped = 0;
  const topicN = new Map(Object.entries({}));
  for (const sl of slots) topicN.set(sl.assignmentId, 0);
  for (const d of term2Days) {
    const todays = slots.filter((x) => x.weekday === weekday(d) && (d < NOW.date || x.start + 10 <= NOW.minute));
    const byTeacher = new Map();
    for (const sl of todays) byTeacher.set(sl.teacherId, [...(byTeacher.get(sl.teacherId) ?? []), sl]);
    await pool([...byTeacher.entries()], 8, async ([teacherId, list]) => {
      const s = tSession.get(teacherId),
        t = teachers.find((x) => x.id === teacherId);
      for (const sl of list.sort((a, b) => a.start - b.start)) {
        const recent = d >= addDays(NOW.date, -6);
        // Some teachers fall behind on the journal: the last days are not filled in yet.
        if (t.lazy && recent && chance(0.45)) {
          skipped++;
          continue;
        }
        const roster = classes.find((c) => c.id === sl.classId).students;
        const items = roster.map((st) => {
          const status = lessonStatus(st.id, d, sl.period);
          return { enrollmentId: enrollment.get(st.id), status, note: status === "EXCUSED" ? pick(EXCUSE) : "", revision: 0 };
        });
        await s.post("attendance/bulk", { slotId: sl.id, date: d, items });
        const n = topicN.get(sl.assignmentId);
        topicN.set(sl.assignmentId, n + 1);
        await s.post("journal/lesson", { slotId: sl.id, date: d, topic: topicFor(sl.subject, n + 12), homework: chance(0.7) ? homework() : "", revision: 0 });
        lessonCalls++;
        if (sl.grade === 1) continue;
        const present = roster.filter((st, i) => items[i].status === "PRESENT" || items[i].status === "LATE");
        for (const st of shuffle(present).slice(0, int(2, 5))) {
          await s.post("journal/mark", { slotId: sl.id, date: d, studentId: st.id, mark: mark(st.id), comment: "", revision: 0 });
          markCalls++;
        }
      }
    });
    log("term 2 day", d, "lessons so far", lessonCalls, "marks", markCalls);
  }
  // Mid-term formative check in the seasonal subjects.
  await pool(seasonalAssignments, 6, async (a) => {
    const roster = classes.find((c) => c.id === a.classId).students;
    const heldOn = "2026-11-27";
    await tSession.get(a.teacherId).post("seasonal", {
      assignmentId: a.id,
      kind: "FORMATIVE",
      heldOn,
      title: "2-chorak formativ baholash",
      rows: roster.filter((s) => !dayStatus.get(`${s.id}|${heldOn}`)).map((s) => ({ studentId: s.id, score: score(s.id), note: "" })),
    });
  });
  log("term 2:", lessonCalls, "lessons via API,", markCalls, "marks,", skipped, "lessons left unfilled by teachers behind on the journal");
}

/* 7. finance — the accountant and the cashier */
{
  const acc = await session(staff.accountant.phone, staff.accountant.password, "accountant");
  const cashier = await session(staff.cashier.phone, staff.cashier.password, "cashier");
  const accts = await acc.get("finance/accounts");
  const list = Array.isArray(accts) ? accts : accts.items;
  const byType = (t) => list.find((a) => a.type === t).id;
  const cats = await acc.get("finance/categories");
  const catList = Array.isArray(cats) ? cats : cats.items;
  const cat = (name) => catList.find((c) => c.name === name).id;
  const BANK = byType("BANK"),
    CASH = byType("CASH"),
    CARD = byType("CARD"),
    ONLINE = byType("ONLINE");

  await acc.post("finance/transactions", { kind: "INCOME", amount: 145_000_000, occurredOn: "2026-09-01", accountId: BANK, categoryId: cat("Boshlang‘ich qoldiq"), note: "O‘tgan o‘quv yilidan qoldiq" });
  await acc.post("finance/transactions", { kind: "INCOME", amount: 4_500_000, occurredOn: "2026-09-01", accountId: CASH, categoryId: cat("Boshlang‘ich qoldiq"), note: "Kassadagi qoldiq" });

  // Contracts: a sibling discount of 10%, and a few families with a social discount.
  const contracts = new Map();
  for (const s of students) {
    const fee = D.FEES(s.grade);
    const isYounger = s.family.kids.length > 1 && s.family.kids[0].id !== s.id;
    const social = !isYounger && chance(0.05);
    const discount = isYounger ? fee * 0.1 : social ? fee * 0.3 : 0;
    const c = await acc.post("finance/contracts", { studentId: s.id, yearId: year.id, monthlyFee: fee, discount, startsOn: "2026-09", endsOn: "2027-05", note: isYounger ? "Aka-uka/opa-singil chegirmasi 10%" : social ? "Ijtimoiy imtiyoz 30% (direktor buyrug‘i)" : "" });
    contracts.set(s.id, { ...c, due: fee - discount });
  }
  log("contracts:", contracts.size);

  // Tuition payments, family by family.
  const payments = [];
  for (const f of families) {
    const kind = weighted([["punctual", 0.74], ["late", 0.15], ["debtor", 0.08], ["prepaid", 0.03]]);
    f.payKind = kind;
    const account = weighted([[CASH, 0.35], [CARD, 0.28], [ONLINE, 0.27], [BANK, 0.1]]);
    for (const k of f.kids) {
      const due = contracts.get(k.id).due;
      const months = ["2026-09", "2026-10", "2026-11", "2026-12"];
      if (kind === "prepaid") {
        payments.push({ s: k, amount: due * 9, on: `2026-09-0${int(2, 9)}`, account: BANK, note: "Yillik to‘lov (9 oy)" });
        continue;
      }
      for (const m of months) {
        let on = `${m}-${String(int(1, 10)).padStart(2, "0")}`;
        if (on > NOW.date) {
          if (m === "2026-12" && kind === "punctual" && chance(0.7)) on = `2026-12-0${int(1, Number(NOW.date.slice(8, 10)))}`;
          else continue;
        }
        if (kind === "late" && m === "2026-11") on = `2026-11-${int(20, 28)}`;
        if (kind === "late" && m === "2026-12") continue;
        if (kind === "debtor" && m >= "2026-11") continue;
        const amount = kind === "debtor" && m === "2026-10" ? Math.round(due / 2 / 1000) * 1000 : due;
        payments.push({ s: k, amount, on, account, note: kind === "debtor" && m === "2026-10" ? "Qisman to‘lov" : "" });
      }
    }
  }
  payments.sort((a, b) => (a.on < b.on ? -1 : 1));
  await pool(payments, 4, async (p) => {
    await cashier.post("finance/transactions", { kind: "INCOME", amount: p.amount, occurredOn: p.on, accountId: p.account, categoryId: cat("O‘qish to‘lovi"), studentId: p.s.id, note: p.note });
  });
  log("tuition payments:", payments.length);

  // Notes on debtors.
  for (const f of families.filter((x) => x.payKind === "debtor"))
    await cashier.post(`finance/students/${f.kids[0].id}/notes`, { text: `Ota-onasi bilan telefonda gaplashildi (${f.parent.name}). Qarzni bosqichma-bosqich to‘lashga va’da berdi.`, promisedOn: "2026-12-20" });

  // Running costs and cash collection.
  for (const m of ["2026-09", "2026-10", "2026-11", "2026-12"]) {
    const ex = [
      ["Ijara", 25_000_000, "05", "Bino ijarasi"],
      ["Kommunal xizmatlar", int(55, 95) * 100_000, "12", "Elektr, gaz, suv"],
      ["Oziq-ovqat", int(160, 210) * 100_000, "15", "Oshxona mahsulotlari"],
      ["Kanselyariya va jihozlar", int(18, 45) * 100_000, "18", m === "2026-09" ? "O‘quv yili boshi uchun jihozlar" : "Kanselyariya tovarlari"],
    ];
    for (const [name, amount, dd, note] of ex) {
      const on = `${m}-${dd}`;
      if (on > NOW.date) continue;
      await acc.post("finance/transactions", { kind: "EXPENSE", amount, occurredOn: on, accountId: BANK, categoryId: cat(name), note });
    }
    // Takings are banked every week: what an account received since the previous collection.
    for (const dd of ["07", "14", "21", "28"]) {
      const on = `${m}-${dd}`;
      if (on > NOW.date) continue;
      const since = dd === "07" ? `${m}-01` : `${m}-${String(Number(dd) - 6).padStart(2, "0")}`;
      for (const [from, label] of [[CASH, "Kassadan bankka inkassatsiya"], [ONLINE, "Click/Payme tushumlarini bankka o‘tkazish"], [CARD, "Terminal tushumlarini bankka o‘tkazish"]]) {
        const took = payments.filter((p) => p.account === from && p.on >= since && p.on <= on).reduce((n, p) => n + p.amount, 0);
        const amount = Math.floor(took / 100_000) * 100_000;
        if (amount > 0) await acc.post("finance/transactions", { kind: "TRANSFER", amount, occurredOn: on, accountId: from, toAccountId: BANK, note: label });
      }
    }
  }
  log("running costs and transfers done");

  // Salaries.
  const perLesson = new Set(teachers.filter((t) => ["pe", "mus", "art"].includes(t.pool)).map((t) => t.id));
  for (const t of teachers) {
    if (perLesson.has(t.id)) await acc.post("finance/payroll/rules", { userId: t.id, type: "PER_LESSON", amount: 110_000 });
    else await acc.post("finance/payroll/rules", { userId: t.id, type: "FIXED", amount: Math.round((4_200_000 + t.load * 190_000) / 100_000) * 100_000 });
  }
  const staffPay = { deputyAcademic: 10_500_000, deputyPastoral: 9_500_000, secretary: 5_000_000, cashier: 5_500_000, psychologist: 6_000_000, accountant: 9_000_000 };
  for (const [k, amount] of Object.entries(staffPay)) await acc.post("finance/payroll/rules", { userId: staff[k].id, type: "FIXED", amount });
  for (const t of teachers) await acc.post("finance/adjustments", { userId: t.id, month: "2026-10", kind: "BONUS", amount: 1_000_000, reason: "O‘qituvchilar kuni munosabati bilan mukofot" });
  for (const t of teachers.filter((x) => x.lazy).slice(0, 2)) await acc.post("finance/adjustments", { userId: t.id, month: "2026-11", kind: "PENALTY", amount: 300_000, reason: "Elektron jurnal o‘z vaqtida to‘ldirilmagan (o‘rinbosar bildirgisi)" });
  for (const [m, payOn] of [["2026-09", "2026-10-05"], ["2026-10", "2026-11-05"], ["2026-11", "2026-12-05"]]) {
    if (payOn > NOW.date) continue;
    const sheet = await acc.get(`finance/payroll?month=${m}`);
    for (const r of sheet.rows.filter((x) => x.remaining > 0))
      await acc.post("finance/payroll/pay", { userId: r.user.id, month: m, amount: r.remaining, accountId: BANK, occurredOn: payOn, note: `${m} oyi uchun ish haqi` });
  }
  log("payroll: rules, bonuses, salaries paid for Sep–Nov");
}

/* 8. school life: events, cases, achievements, certificates */
{
  const pastoral = await session(staff.deputyPastoral.phone, staff.deputyPastoral.password, "deputy-pastoral");
  const events = [
    ["EVENT", "Mustaqillik kuni bayram tadbiri", "Maktab hovlisida bayram konserti, 1–11-sinflar ishtirokida", staff.deputyPastoral.id, "2026-08-25", "2026-08-31"],
    ["EVENT", "O‘qituvchilar va murabbiylar kuni", "Tabriklash marosimi va o‘quvchilar konserti", staff.deputyPastoral.id, "2026-09-20", "2026-09-30"],
    ["EVENT", "Konstitutsiya kuni tadbirlari", "Sinf soatlari va «Konstitutsiya — baxtim qomusi» viktorinasi", staff.deputyPastoral.id, "2026-12-01", "2026-12-07"],
    ["EVENT", "Ota-onalar umumiy majlisi (2-chorak)", "Chorak natijalari, qishki ta’til va to‘lovlar haqida", staff.deputyAcademic.id, "2026-12-10", "2026-12-19"],
    ["TASK", "Qishki ta’til davri uchun tadbirlar rejasi", "Sinf rahbarlari bilan kelishilgan reja tayyorlash", staff.deputyPastoral.id, "2026-12-01", "2026-12-25"],
    ["TASK", "«Yosh kitobxon» tanlovi maktab bosqichi", "5–9-sinflar o‘rtasida tanlov o‘tkazish", teachers.find((t) => t.pool === "ona").id, "2026-11-15", "2026-12-15"],
  ];
  for (const [kind, title, description, ownerId, startsOn, dueOn] of events) await pastoral.post("pastoral", { kind, title, description, ownerId, startsOn, dueOn });
  const late = students.filter((s) => studentModel.get(s.id).lateProne && s.grade >= 5).slice(0, 2);
  for (const s of late) await pastoral.post("pastoral", { kind: "CASE", title: "Birinchi darsga muntazam kechikish", description: "Oxirgi oyda birinchi darsga bir necha bor kechikib kelgan. Ota-onasi bilan suhbat o‘tkazish kerak.", evidenceType: "OBSERVATION", ownerId: staff.psychologist.id, studentCode: s.code, startsOn: "2026-11-20", dueOn: "2026-12-20" });
  log("pastoral: events and", late.length, "cases");

  const owners = [];
  const ach = [
    ["alg", "Tuman fan olimpiadasi — 1-o‘rin", "Matematika", "Tuman XTB", "1-o‘rin, diplom", "2026-11-14", 1],
    ["eng", "Shahar ingliz tili olimpiadasi — 3-o‘rin", "Ingliz tili", "Toshkent shahar XTBB", "3-o‘rin", "2026-11-21", 1],
    ["pe", "Tuman maktablararo futbol musobaqasi — 2-o‘rin", "Sport", "Tuman sport bo‘limi", "Kumush medal", "2026-10-17", 8],
    ["ona", "«Yosh kitobxon» tanlovi tuman bosqichi g‘olibi", "Kitobxonlik", "Tuman XTB", "Faxriy yorliq", "2026-11-28", 1],
    ["info", "IT olimpiadasi (Python) — 2-o‘rin", "Informatika", "Raqamli texnologiyalar markazi", "2-o‘rin, sertifikat", "2026-12-05", 1],
  ];
  for (const [subject, title, category, organizer, award, achievedOn, n] of ach) {
    const a = assignments.find((x) => x.subject === subject && x.grade >= 7);
    const pupils = shuffle(classes.find((c) => c.id === a.classId).students.filter((s) => studentModel.get(s.id).ability !== "weak")).slice(0, n);
    const item = await tSession.get(a.teacherId).post("achievements", { title, description: `${organizer} tomonidan o‘tkazilgan tadbir`, category, organizer, award, achievedOn, certificateNumber: n === 1 ? `D-${int(1000, 9999)}` : "", studentCodes: pupils.map((p) => p.code) });
    owners.push(item);
  }
  const list = await pastoral.get("achievements");
  const items = Array.isArray(list) ? list : list.items;
  for (const it of items.slice(0, 4)) await pastoral.post(`achievements/${it.id}/review`, { revision: it.revision, status: "APPROVED", note: "Diplom nusxasi tekshirildi" });
  log("achievements:", owners.length, "(4 approved)");

  const types = {};
  types.ielts = await owner.post("certificates/types", { name: "IELTS", isSat: false });
  types.cefr = await owner.post("certificates/types", { name: "CEFR (milliy sertifikat)", isSat: false });
  types.sat = await owner.post("certificates/types", { name: "SAT", isSat: true });
  const seniors = shuffle(students.filter((s) => s.grade >= 10 && ["strong", "good"].includes(studentModel.get(s.id).ability))).slice(0, 9);
  for (const [i, s] of seniors.entries()) {
    const eng = assignments.find((a) => a.classId === s.classId && a.subject === "eng");
    const kind = i < 5 ? "ielts" : i < 8 ? "cefr" : "sat";
    const issuedOn = `2026-${pick(["06", "08", "10", "11"])}-${String(int(1, 28)).padStart(2, "0")}`;
    await secretary.post("certificates", {
      studentId: s.id,
      subjectId: kind === "sat" ? subjects.mat.id : subjects.eng.id,
      typeId: types[kind].id,
      number: `${kind.toUpperCase()}-${int(100000, 999999)}`,
      score: kind === "ielts" ? pick([6, 6.5, 7, 7.5]) : kind === "cefr" ? pick([55, 60, 65]) : pick([1280, 1350, 1420]),
      issuedOn: issuedOn > NOW.date ? "2026-11-01" : issuedOn,
      expiresOn: `${Number(issuedOn.slice(0, 4)) + 2}${issuedOn.slice(4)}`,
      teacherId: kind === "sat" ? assignments.find((a) => a.classId === s.classId && a.subject === "alg").teacherId : eng.teacherId,
      comment: "",
    });
  }
  log("certificates:", seniors.length);
}

saveAccounts();
log("done:", accounts.length, "accounts written to .local-accounts.csv");
