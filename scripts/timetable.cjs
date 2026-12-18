const assert = require("node:assert/strict");
const { randomBytes, createHash } = require("node:crypto");
require("dotenv").config({ path: "apps/api/.env" });
const { PrismaClient } = require("@prisma/client");
const { PrismaPg } = require("@prisma/adapter-pg");
const db = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});
const tag = "SCHEDULE-" + randomBytes(4).toString("hex"),
  users = [],
  years = [],
  subjects = [];
const base = "http://127.0.0.1:3001/api";
async function fixture(role) {
  const u = await db.user.create({
    data: { name: tag, role, passwordHash: "test-only" },
  });
  users.push(u.id);
  const token = randomBytes(32).toString("hex");
  await db.session.create({
    data: {
      userId: u.id,
      tokenHash: createHash("sha256").update(token).digest("hex"),
      expiresAt: new Date(Date.now() + 120000),
    },
  });
  return { id: u.id, cookie: "edunis_session=" + token };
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
      t1 = await fixture("TEACHER"),
      t2 = await fixture("TEACHER");
    for (const [i, start, end] of [
      [0, "2026-09-01", "2027-06-01"],
      [1, "2027-01-01", "2027-12-01"],
      [2, "2028-09-01", "2029-06-01"],
    ]) {
      const y = await db.academicYear.create({
        data: {
          name: tag + i,
          startsOn: new Date(start),
          endsOn: new Date(end),
        },
      });
      years.push(y.id);
    }
    const classes = [];
    for (const [i, yearId] of [
      years[0],
      years[0],
      years[1],
      years[2],
    ].entries())
      classes.push(
        await db.schoolClass.create({
          data: { name: tag + i, grade: 5, yearId },
        }),
      );
    for (let i = 0; i < 2; i++)
      subjects.push((await db.subject.create({ data: { name: tag + i } })).id);
    const assignments = [];
    for (const [c, s, t] of [
      [0, 0, t1],
      [0, 1, t2],
      [1, 0, t1],
      [2, 0, t1],
      [3, 0, t1],
    ])
      assignments.push(
        await db.teachingAssignment.create({
          data: {
            classId: classes[c].id,
            subjectId: subjects[s],
            teacherId: t.id,
          },
        }),
      );
    const data = (index, start = "09:00", end = "09:45", weekday = 1) => ({
      assignmentId: assignments[index].id,
      weekday,
      startsAt: start,
      endsAt: end,
    });
    assert.equal((await get("/timetable")).status, 401);
    for (const role of ["PARENT", "STUDENT", "FINANCE", "ADMISSIONS"]) {
      const u = await fixture(role);
      assert.equal((await get("/timetable", u.cookie)).status, 403);
      assert.equal((await post("/timetable", data(0), u.cookie)).status, 403);
    }
    assert.equal((await post("/timetable", data(0), t1.cookie)).status, 403);
    for (const change of [
      { weekday: 0 },
      { weekday: 8 },
      { weekday: 1.5 },
      { startsAt: "9:00" },
      { endsAt: "24:00" },
      { endsAt: "08:00" },
      { endsAt: "09:00" },
      { teacherId: t2.id },
    ])
      assert.equal(
        (await post("/timetable", { ...data(0), ...change }, admin.cookie))
          .status,
        400,
      );
    const first = await post("/timetable", data(0), admin.cookie);
    assert.equal(first.status, 201, await first.clone().text());
    const slot = await first.json();
    for (const body of [
      data(0),
      data(1),
      data(2),
      data(3),
      data(1, "08:30", "09:15"),
      data(2, "09:30", "10:00"),
      data(0, "08:00", "11:00"),
    ])
      assert.equal((await post("/timetable", body, admin.cookie)).status, 409);
    assert.equal(
      (await post("/timetable", data(1, "09:45", "10:30"), admin.cookie))
        .status,
      201,
    );
    assert.equal(
      (await post("/timetable", data(4), admin.cookie)).status,
      201,
      "nonoverlapping school years",
    );
    assert.equal(
      (await post("/timetable", data(2, "09:00", "09:45", 2), admin.cookie))
        .status,
      201,
    );
    const owned = await (await get("/timetable", t2.cookie)).json();
    assert.equal(owned.length, 1);
    assert.ok(owned.every((s) => s.assignment.teacher.id === t2.id));
    assert.deepEqual(
      await (
        await get("/timetable?classId=" + classes[1].id, t2.cookie)
      ).json(),
      [],
    );
    assert.equal(
      (
        await post(
          "/timetable/" + slot.id + "/cancel",
          { reason: "Test cancellation" },
          t1.cookie,
        )
      ).status,
      403,
    );
    assert.equal(
      (
        await post(
          "/timetable/" + slot.id + "/cancel",
          { reason: "Test cancellation" },
          admin.cookie,
        )
      ).status,
      201,
    );
    assert.equal(
      (
        await post(
          "/timetable/" + slot.id + "/cancel",
          { reason: "Test again" },
          admin.cookie,
        )
      ).status,
      409,
    );
    const race = await Promise.all([
      post("/timetable", data(0), admin.cookie),
      post("/timetable", data(1), admin.cookie),
    ]);
    assert.deepEqual(race.map((r) => r.status).sort(), [201, 409]);
    const teacherRace = await Promise.all([
      post("/timetable", data(0, "12:00", "12:45", 3), admin.cookie),
      post("/timetable", data(2, "12:00", "12:45", 3), admin.cookie),
    ]);
    assert.deepEqual(teacherRace.map((r) => r.status).sort(), [201, 409]);
    assert.equal(
      (
        await post(
          "/teaching/assignments/" + assignments[0].id + "/revoke",
          { reason: "Test revocation" },
          admin.cookie,
        )
      ).status,
      201,
    );
    assert.equal(
      await db.timetableSlot.count({
        where: { assignmentId: assignments[0].id, active: true },
      }),
      0,
    );
    assert.equal(
      (await post("/timetable", data(0, "14:00", "14:45"), admin.cookie))
        .status,
      400,
    );
    const logs = await db.academicAudit.findMany({
      where: { actorId: admin.id },
    });
    assert.equal(logs.filter((l) => l.action === "LESSON_SCHEDULED").length, 6);
    assert.equal(logs.filter((l) => l.action === "LESSON_CANCELLED").length, 1);
    console.log(
      "PASS: schedule validation, authorization, class/teacher overlaps, adjacent slots, overlapping/nonoverlapping academic years, concurrent races, cancellation/revocation and audit rollback",
    );
  } finally {
    await db.timetableSlot.deleteMany({
      where: { assignment: { schoolClass: { yearId: { in: years } } } },
    });
    await db.teachingAssignment.deleteMany({
      where: { schoolClass: { yearId: { in: years } } },
    });
    await db.schoolClass.deleteMany({ where: { yearId: { in: years } } });
    await db.academicYear.deleteMany({ where: { id: { in: years } } });
    await db.subject.deleteMany({ where: { id: { in: subjects } } });
    await db.academicAudit.deleteMany({ where: { actorId: { in: users } } });
    await db.user.deleteMany({ where: { id: { in: users } } });
    await db.$disconnect();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
