const assert = require("node:assert/strict");
const { randomBytes, createHash } = require("node:crypto");
require("dotenv").config({ path: "apps/api/.env" });
const { PrismaClient } = require("@prisma/client");
const { PrismaPg } = require("@prisma/adapter-pg");
const db = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});
const tag = "TEACH-" + randomBytes(5).toString("hex"),
  users = [];
let year, subject, student;
const base = "http://127.0.0.1:3001/api";
async function session(id) {
  const token = randomBytes(32).toString("hex");
  await db.session.create({
    data: {
      userId: id,
      tokenHash: createHash("sha256").update(token).digest("hex"),
      expiresAt: new Date(Date.now() + 60000),
    },
  });
  return "edunis_session=" + token;
}
async function fixture(role) {
  const u = await db.user.create({
    data: { name: tag, role, passwordHash: "test-only" },
  });
  users.push(u.id);
  return { id: u.id, cookie: await session(u.id) };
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
(async () => {
  try {
    const admin = await fixture("ADMIN"),
      other = await fixture("TEACHER");
    assert.equal((await get("/teaching/teachers")).status, 401);
    const credentials = {
      name: tag,
      email: tag + "@example.invalid",
      password: randomBytes(16).toString("hex"),
    };
    const created = await post("/teaching/teachers", credentials, admin.cookie);
    assert.equal(created.status, 201);
    const teacher = await created.json();
    users.push(teacher.id);
    assert.equal(teacher.passwordHash, undefined);
    assert.equal(
      (await post("/teaching/teachers", credentials, admin.cookie)).status,
      409,
    );
    assert.equal(
      (
        await post(
          "/teaching/teachers",
          { ...credentials, role: "ADMIN" },
          admin.cookie,
        )
      ).status,
      400,
    );
    const login = await post(
      "/auth/login",
      { email: credentials.email, password: credentials.password },
      "",
    );
    assert.equal(login.status, 201);
    const cookie = login.headers.get("set-cookie").split(";")[0];
    assert.equal((await login.json()).role, "TEACHER");
    year = await db.academicYear.create({
      data: {
        name: tag,
        startsOn: new Date("2026-09-01"),
        endsOn: new Date("2027-06-01"),
      },
    });
    const a = await db.schoolClass.create({
        data: { yearId: year.id, name: "A", grade: 5 },
      }),
      b = await db.schoolClass.create({
        data: { yearId: year.id, name: "B", grade: 5 },
      });
    subject = await db.subject.create({ data: { name: tag } });
    student = await db.student.create({
      data: { code: tag.toUpperCase(), fullName: "Teaching test" },
    });
    await db.enrollment.create({
      data: { studentId: student.id, classId: a.id, yearId: year.id },
    });
    const body = {
      classId: a.id,
      subjectId: subject.id,
      teacherId: teacher.id,
    };
    for (const role of ["PARENT", "STUDENT", "FINANCE", "ADMISSIONS"]) {
      const u = await fixture(role);
      assert.equal((await get("/teaching/assignments", u.cookie)).status, 403);
      assert.equal(
        (await post("/teaching/assignments", body, u.cookie)).status,
        403,
      );
      assert.equal((await get("/teaching/teachers", u.cookie)).status, 403);
    }
    assert.equal(
      (await post("/teaching/teachers", credentials, cookie)).status,
      403,
    );
    assert.equal(
      (await post("/teaching/assignments", body, cookie)).status,
      403,
    );
    assert.equal(
      (
        await post(
          "/teaching/assignments",
          { ...body, teacherId: admin.id },
          admin.cookie,
        )
      ).status,
      400,
    );
    const race = await Promise.all([
      post("/teaching/assignments", body, admin.cookie),
      post(
        "/teaching/assignments",
        { ...body, teacherId: other.id },
        admin.cookie,
      ),
    ]);
    assert.deepEqual(race.map((r) => r.status).sort(), [201, 409]);
    const assignment = await race.find((r) => r.status === 201).json();
    const owner = assignment.teacher.id === teacher.id ? cookie : other.cookie;
    const stranger =
      assignment.teacher.id === teacher.id ? other.cookie : cookie;
    const own = await (await get("/teaching/assignments", owner)).json();
    assert.equal(own.length, 1);
    assert.deepEqual(
      await (await get("/teaching/assignments", stranger)).json(),
      [],
    );
    assert.equal(
      (
        await get(
          "/teaching/assignments/" + assignment.id + "/roster",
          stranger,
        )
      ).status,
      403,
    );
    const roster = await (
      await get("/teaching/assignments/" + assignment.id + "/roster", owner)
    ).json();
    assert.equal(roster.items[0].student.id, student.id);
    assert.equal(
      (await get("/academics/roster?classId=" + b.id, owner)).status,
      403,
    );
    assert.equal(
      (
        await post(
          "/teaching/assignments/" + assignment.id + "/revoke",
          { reason: "Test revoke" },
          owner,
        )
      ).status,
      403,
    );
    assert.equal(
      (
        await post(
          "/teaching/assignments/" + assignment.id + "/revoke",
          { reason: "Test revoke" },
          admin.cookie,
        )
      ).status,
      201,
    );
    assert.equal(
      (await get("/teaching/assignments/" + assignment.id + "/roster", owner))
        .status,
      403,
    );
    assert.equal(
      (
        await post(
          "/teaching/assignments/" + assignment.id + "/revoke",
          { reason: "Test again" },
          admin.cookie,
        )
      ).status,
      409,
    );
    assert.equal(
      (await post("/teaching/assignments", body, admin.cookie)).status,
      201,
    );
    await db.user.update({
      where: { id: teacher.id },
      data: { active: false },
    });
    assert.equal((await get("/teaching/assignments", cookie)).status, 401);
    assert.equal(
      (
        await post(
          "/teaching/assignments",
          { ...body, classId: b.id },
          admin.cookie,
        )
      ).status,
      400,
    );
    const logs = await db.academicAudit.findMany({
      where: { actorId: admin.id },
    });
    assert.equal(logs.length, 4);
    assert.ok(!JSON.stringify(logs).includes(credentials.password));
    console.log(
      "PASS: teacher creation/login, no secret exposure, role and ownership restrictions, concurrent assignment, revoke/reassign, inactive teacher and atomic audit",
    );
  } finally {
    if (year) {
      await db.teachingAssignment.deleteMany({
        where: { schoolClass: { yearId: year.id } },
      });
      await db.enrollment.deleteMany({ where: { yearId: year.id } });
      await db.schoolClass.deleteMany({ where: { yearId: year.id } });
      await db.academicYear.delete({ where: { id: year.id } });
    }
    if (student) await db.student.delete({ where: { id: student.id } });
    if (subject) await db.subject.delete({ where: { id: subject.id } });
    await db.academicAudit.deleteMany({ where: { actorId: { in: users } } });
    await db.user.deleteMany({ where: { id: { in: users } } });
    await db.$disconnect();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
