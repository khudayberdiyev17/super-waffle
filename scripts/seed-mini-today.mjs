/**
 * Adds five more weekly Startup lessons on today's weekday for the mini demo school (seed-mini.mjs),
 * so a teacher can try today's lessons in the app. Lessons are left empty: nothing is marked.
 * Signs in as the owner admin the same way seed-mini.mjs does (one-time hash, always restored).
 *
 * Usage (from the Edunis folder, app running): node scripts/seed-mini-today.mjs
 */
import { execFileSync } from "node:child_process";
import { randomBytes, scryptSync } from "node:crypto";

const BASE = "http://localhost:5173/api/";
const ORIGIN = "http://localhost:5173";
// The owner admin's phone, e.g. OWNER_PHONE=+998901234567 node scripts/...
const OWNER_PHONE = process.env.OWNER_PHONE ?? "";
if (!/^\+998\d{9}$/.test(OWNER_PHONE)) throw new Error("Set OWNER_PHONE=+998XXXXXXXXX");
const PERIODS = [["08:00", "08:45"], ["08:55", "09:40"], ["09:50", "10:35"], ["10:55", "11:40"], ["11:50", "12:35"], ["12:45", "13:30"], ["13:40", "14:25"]];
const psql = (sql) => execFileSync("docker", ["exec", "-i", "edunis-db-1", "psql", "-U", "edunis", "-d", "edunis", "-v", "ON_ERROR_STOP=1", "-At"], { input: sql }).toString().trim();
const minutes = (s) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3, 5));

const now = new Date(Date.now() + 5 * 3600000);
const weekday = now.getUTCDay() || 7;
if (weekday > 5) throw new Error("Today is not a school day");

const ownerId = psql(`select id from "User" where phone='${OWNER_PHONE}' and role='ADMIN'`);
const originalHash = psql(`select "passwordHash" from "User" where id='${ownerId}'`);
const pw = randomBytes(12).toString("hex");
const salt = randomBytes(16).toString("hex");
psql(`update "User" set "passwordHash"='${salt}:${scryptSync(pw, salt, 64).toString("hex")}' where id='${ownerId}'`);
let cookie = "";
try {
  const r = await fetch(BASE + "auth/login", { method: "POST", headers: { "Content-Type": "application/json", Origin: ORIGIN }, body: JSON.stringify({ phone: OWNER_PHONE, password: pw }) });
  if (!r.ok) throw new Error(`login ${r.status}`);
  cookie = (r.headers.get("set-cookie") ?? "").split(";")[0];
} finally {
  psql(`update "User" set "passwordHash"='${originalHash}' where id='${ownerId}'`);
}
const post = async (path, body) => {
  const r = await fetch(BASE + path, { method: "POST", headers: { "Content-Type": "application/json", Origin: ORIGIN, Cookie: cookie }, body: JSON.stringify(body) });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`${path} -> ${r.status} ${JSON.stringify(data.message ?? data)}`);
  return data;
};

// The one teacher's assignments by class, and the periods already taken today.
const rows = psql(`select c.name, a.id from "TeachingAssignment" a join "SchoolClass" c on c.id=a."classId" where a.active`).split("\n").map((l) => l.split("|"));
const byClass = Object.fromEntries(rows);
const busy = new Set(psql(`select "startMinute" from "TimetableSlot" where weekday=${weekday} and active`).split("\n").filter(Boolean).map(Number));
const free = PERIODS.filter(([s]) => !busy.has(minutes(s)));
if (free.length < 5) throw new Error(`Only ${free.length} free periods today`);
const classes = ["9-A", "7-A", "9-A", "7-A", "9-A"];
for (let i = 0; i < 5; i++) {
  const [startsAt, endsAt] = free[i];
  await post("timetable", { assignmentId: byClass[classes[i]], weekday, startsAt, endsAt });
  console.log(`added ${classes[i]} ${startsAt}-${endsAt}`);
}
await post("auth/logout", {}).catch(() => undefined);
