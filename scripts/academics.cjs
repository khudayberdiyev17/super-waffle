const assert = require("node:assert/strict");
const { randomBytes, createHash } = require("node:crypto");
require("dotenv").config({ path: "apps/api/.env" });
const { PrismaClient } = require("@prisma/client");
const { PrismaPg } = require("@prisma/adapter-pg");
const db = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});
const base = "http://127.0.0.1:3001/api/academics",
  tag = "TEST-" + randomBytes(5).toString("hex").toUpperCase(),
  users = [],
  years = [],
  students = [],
  subjects = [];
async function actor(role) {
  const u = await db.user.create({
    data: { name: tag, role, passwordHash: "test-only" },
  });
  users.push(u.id);
  const token = randomBytes(32).toString("hex");
  await db.session.create({
    data: {
      userId: u.id,
      tokenHash: createHash("sha256").update(token).digest("hex"),
      expiresAt: new Date(Date.now() + 60000),
    },
  });
  return "edunis_session=" + token;
}
const get = (path, cookie = "") =>
  fetch(base + path, { headers: { Cookie: cookie } });
const post = (path, body, cookie) =>
  fetch(base + path, {
    method: "POST",
    headers: {
      Cookie: cookie,
      Origin: "http://localhost:5173",
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
async function create(path, body, cookie) {
  const r = await post(path, body, cookie);
  assert.equal(r.status, 201, await r.clone().text());
  return r.json();
}
(async () => {
  try {
    const admin = await actor("ADMIN");
    assert.equal((await get("/setup")).status, 401);
    for (const role of [
      "TEACHER",
      "PARENT",
      "STUDENT",
      "FINANCE",
      "ADMISSIONS",
    ]) {
      const c = await actor(role);
      for (const path of ["/setup", "/classes?yearId=x", "/roster?classId=x"])
        assert.equal((await get(path, c)).status, 403);
      for (const path of ["/years", "/classes", "/subjects", "/enrollments"])
        assert.equal((await post(path, {}, c)).status, 403);
    }
    const ybody = { name: tag, startsOn: "2026-09-01", endsOn: "2027-06-01" };
    for (const change of [{ endsOn: "2026-08-01" }, { startsOn: "2026-02-30" }])
      assert.equal(
        (await post("/years", { ...ybody, ...change }, admin)).status,
        400,
      );
    const y = await create("/years", ybody, admin);
    years.push(y.id);
    assert.equal((await post("/years", ybody, admin)).status, 409);
    const y2 = await create(
      "/years",
      {
        ...ybody,
        name: tag + "-NEXT",
        startsOn: "2027-09-01",
        endsOn: "2028-06-01",
      },
      admin,
    );
    years.push(y2.id);
    for (const grade of [0, 12, 1.5, "5"])
      assert.equal(
        (await post("/classes", { yearId: y.id, name: "5-A", grade }, admin))
          .status,
        400,
      );
    const c = await create(
      "/classes",
      { yearId: y.id, name: " 5-a ", grade: 5 },
      admin,
    );
    assert.equal(c.name, "5-A");
    assert.equal(
      (await post("/classes", { yearId: y.id, name: "5-A", grade: 5 }, admin))
        .status,
      409,
    );
    const c2 = await create(
      "/classes",
      { yearId: y.id, name: "5-B", grade: 5 },
      admin,
    );
    const c3 = await create(
      "/classes",
      { yearId: y2.id, name: "5-A", grade: 5 },
      admin,
    );
    assert.equal(
      (
        await post(
          "/classes",
          { yearId: "missing", name: "X", grade: 1 },
          admin,
        )
      ).status,
      400,
    );
    const subject = await create("/subjects", { name: tag }, admin);
    subjects.push(subject.id);
    assert.equal(
      (await post("/subjects", { name: " " + tag + " " }, admin)).status,
      409,
    );
    const enroll = {
      classId: c.id,
      code: tag.toLowerCase(),
      fullName: "Test o‘quvchi",
      mode: "NEW",
    };
    const e = await create("/enrollments", enroll, admin);
    students.push(e.student.id);
    assert.equal(e.student.code, tag);
    assert.equal((await post("/enrollments", enroll, admin)).status, 409);
    assert.equal(
      (
        await post(
          "/enrollments",
          { classId: c2.id, code: tag, mode: "EXISTING" },
          admin,
        )
      ).status,
      409,
    );
    await create(
      "/enrollments",
      { classId: c3.id, code: tag, mode: "EXISTING" },
      admin,
    );
    assert.equal(
      (
        await post(
          "/enrollments",
          { classId: c.id, code: "MISSING-" + tag, mode: "EXISTING" },
          admin,
        )
      ).status,
      404,
    );
    assert.equal(
      (
        await post(
          "/enrollments",
          { ...enroll, code: tag + "-BAD", classId: "missing" },
          admin,
        )
      ).status,
      404,
    );
    assert.equal(await db.student.count({ where: { code: tag + "-BAD" } }), 0);
    const extra = await db.student.create({
      data: { code: tag + "-RACE", fullName: "Race test" },
    });
    students.push(extra.id);
    const race = await Promise.all(
      [c.id, c2.id].map((classId) =>
        post(
          "/enrollments",
          { classId, code: extra.code, mode: "EXISTING" },
          admin,
        ),
      ),
    );
    assert.deepEqual(race.map((r) => r.status).sort(), [201, 409]);
    const roster = await (await get("/roster?classId=" + c.id, admin)).json();
    assert.ok(roster.items.some((r) => r.student.id === e.student.id));
    assert.ok(
      roster.items.every(
        (r) => !("phone" in r.student) && !("passwordHash" in r.student),
      ),
    );
    assert.equal(
      (await get("/roster?classId=" + c.id + "&page=-1", admin)).status,
      400,
    );
    assert.equal(
      await db.enrollment.count({
        where: { studentId: extra.id, yearId: y.id },
      }),
      1,
    );
    assert.equal(
      await db.academicAudit.count({ where: { actorId: users[0] } }),
      9,
    );
    console.log(
      "PASS: academics, roles, validation, duplicates, one class per year, next-year enrollment, concurrency and audit",
    );
  } finally {
    await db.academicAudit.deleteMany({ where: { actorId: { in: users } } });
    await db.enrollment.deleteMany({ where: { yearId: { in: years } } });
    await db.student.deleteMany({ where: { id: { in: students } } });
    await db.schoolClass.deleteMany({ where: { yearId: { in: years } } });
    await db.academicYear.deleteMany({ where: { id: { in: years } } });
    await db.subject.deleteMany({ where: { id: { in: subjects } } });
    await db.user.deleteMany({ where: { id: { in: users } } });
    await db.$disconnect();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
