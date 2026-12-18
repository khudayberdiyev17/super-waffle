// Fills approved term-1 marks and term-1 behaviour marks for the seeded school, as if every teacher had
// approved the computed mark before term 1 was closed. Safe to run again (existing rows are kept).
//
// Usage (from the Edunis root, with the app running): node scripts/seed-term1-final.mjs .local-admin.txt
import fs from "node:fs";
import { execFileSync } from "node:child_process";

const BASE = process.env.EDUNIS_URL || "http://localhost:5173/api/";
const t = fs.readFileSync(process.argv[2] || ".local-admin.txt", "utf8");
const phone = t.match(/^Phone:\s*(.+)$/m)[1].trim();
const password = t.match(/^Password:\s*(.+)$/m)[1].trim();
const login = await fetch(BASE + "auth/login", { method: "POST", headers: { "Content-Type": "application/json", Origin: "http://localhost:5173" }, body: JSON.stringify({ phone, password }) });
if (!login.ok) throw new Error(`login ${login.status}`);
const cookie = (login.headers.get("set-cookie") || "").split(";")[0];
const get = async (p) => {
  const r = await fetch(BASE + p, { headers: { Cookie: cookie } });
  if (!r.ok) throw new Error(`${p} -> ${r.status}`);
  return r.json();
};
const psql = (sql) => execFileSync("docker", ["exec", "-i", "edunis-db-1", "psql", "-U", "edunis", "-d", "edunis", "-v", "ON_ERROR_STOP=1", "-At"], { input: sql }).toString().trim();
const q = (s) => `'${String(s).replace(/'/g, "''")}'`;

const index = await get("journal/index");
const marks = [];
for (const a of index) {
  const sheet = await get(`grades/sheet?assignmentId=${a.id}&period=1`);
  for (const r of sheet.rows) if (r.suggested !== null && !r.final) marks.push(`(${q(a.id)}, ${q(r.student.id)}, ${r.computed ?? "NULL"}, ${r.suggested})`);
}
if (marks.length)
  console.log(
    psql(`INSERT INTO "FinalGrade" (id, "yearId", "studentId", "subjectId", period, computed, mark, "approvedById", "approvedAt")
SELECT gen_random_uuid(), c."yearId", v.sid, a."subjectId", 1, v.comp::float8, v.mark::int, a."teacherId", TIMESTAMP '2026-11-07 15:00:00'
FROM (VALUES ${marks.join(",\n")}) AS v(aid, sid, comp, mark)
JOIN "TeachingAssignment" a ON a.id = v.aid JOIN "SchoolClass" c ON c.id = a."classId"
ON CONFLICT DO NOTHING;`),
  );

const year = (await get("academics/setup")).years.find((y) => y.startsOn.slice(0, 10) <= "2026-12-10" && y.endsOn.slice(0, 10) >= "2026-12-10");
const classes = await get(`academics/classes?yearId=${year.id}`);
const conduct = [];
for (const c of classes) {
  const sheet = await get(`grades/conduct-sheet?classId=${c.id}&period=1`);
  for (const r of sheet.rows) if (!r.final) conduct.push(`(${q(c.id)}, ${q(r.student.id)}, ${r.computed ?? "NULL"}, ${r.suggested})`);
}
if (conduct.length)
  console.log(
    psql(`INSERT INTO "ConductGrade" (id, "yearId", "studentId", period, computed, mark, "approvedById", "approvedAt")
SELECT gen_random_uuid(), c."yearId", v.sid, 1, v.comp::float8, v.mark::int, COALESCE(c."homeroomTeacherId", (SELECT id FROM "User" WHERE role = 'ADMIN' AND "staffRoleId" IS NULL LIMIT 1)), TIMESTAMP '2026-11-07 15:00:00'
FROM (VALUES ${conduct.join(",\n")}) AS v(cid, sid, comp, mark)
JOIN "SchoolClass" c ON c.id = v.cid
ON CONFLICT DO NOTHING;`),
  );
console.log(`term-1 marks: ${marks.length}, behaviour marks: ${conduct.length}`);
