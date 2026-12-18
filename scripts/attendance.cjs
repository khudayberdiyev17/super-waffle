const assert = require("node:assert/strict");
const { randomBytes, createHash } = require("node:crypto");
require("dotenv").config({ path: "apps/api/.env" });
const { PrismaClient } = require("@prisma/client");
const { PrismaPg } = require("@prisma/adapter-pg");
const db = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});
const tag = "ATT-" + randomBytes(4).toString("hex"),
  users = [],
  students = [];
let year, subject;
const base = "http://127.0.0.1:3001/api";
async function user(role) {
  const u = await db.user.create({
    data: { name: tag, role, passwordHash: "test-only" },
  });
  users.push(u.id);
  const t = randomBytes(32).toString("hex");
  await db.session.create({
    data: {
      userId: u.id,
      tokenHash: createHash("sha256").update(t).digest("hex"),
      expiresAt: new Date(Date.now() + 60000),
    },
  });
  return { id: u.id, cookie: "edunis_session=" + t };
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
    const a = await user("ADMIN"),
      t = await user("TEACHER"),
      stranger = await user("TEACHER"),
      p = await user("PARENT");
    year = await db.academicYear.create({
      data: {
        name: tag,
        startsOn: new Date("2026-09-01"),
        endsOn: new Date("2027-06-01"),
      },
    });
    subject = await db.subject.create({ data: { name: tag } });
    const classes = [];
    for (let i = 0; i < 2; i++)
      classes.push(
        await db.schoolClass.create({
          data: { name: tag + i, yearId: year.id, grade: 5 },
        }),
      );
    const assignment = await db.teachingAssignment.create({
      data: { classId: classes[0].id, subjectId: subject.id, teacherId: t.id },
    });
    const slot = await db.timetableSlot.create({
      data: {
        assignmentId: assignment.id,
        weekday: 1,
        startMinute: 540,
        endMinute: 585,
      },
    });
    const enroll = [];
    for (let i = 0; i < 2; i++) {
      const student = await db.student.create({
        data: { code: tag + i, fullName: "Test student" },
      });
      students.push(student.id);
      enroll.push(
        await db.enrollment.create({
          data: {
            studentId: student.id,
            classId: classes[i].id,
            yearId: year.id,
          },
        }),
      );
    }
    const path = `/attendance?slotId=${slot.id}&date=2026-11-30`,
      body = {
        slotId: slot.id,
        date: "2026-11-30",
        enrollmentId: enroll[0].id,
        status: "PRESENT",
        note: "",
        revision: 0,
      };
    assert.equal((await get(path)).status, 401);
    for (const cookie of [p.cookie, stranger.cookie]) {
      assert.equal((await get(path, cookie)).status, 403);
      assert.equal((await post("/attendance", body, cookie)).status, 403);
    }
    const initial = await (await get(path, t.cookie)).json();
    assert.equal(initial.items.length, 1);
    assert.deepEqual(initial.items[0].attendance, []);
    assert.equal(initial.summary.UNMARKED, 1);
    const historyPath = `/attendance/history?slotId=${slot.id}&date=2026-11-30&enrollmentId=${enroll[0].id}`;
    assert.equal((await get(historyPath, stranger.cookie)).status, 403);
    assert.equal((await get(historyPath, p.cookie)).status, 403);
    assert.equal((await get(historyPath + "&page=0", a.cookie)).status, 400);
    assert.equal(
      (await get(historyPath.replace(enroll[0].id, enroll[1].id), a.cookie))
        .status,
      403,
    );
    assert.deepEqual(
      (await (await get(historyPath, t.cookie)).json()).items,
      [],
    );
    for (const change of [
      { date: "2026-12-01" },
      { date: "2026-02-30" },
      { date: "2027-05-31" },
      { status: "UNKNOWN" },
      { revision: -1 },
      { status: "EXCUSED", note: "x" },
      { extra: true },
    ])
      assert.equal(
        (await post("/attendance", { ...body, ...change }, t.cookie)).status,
        400,
      );
    assert.equal(
      (
        await post(
          "/attendance",
          { ...body, enrollmentId: enroll[1].id },
          t.cookie,
        )
      ).status,
      403,
    );
    assert.equal((await post("/attendance", body, t.cookie)).status, 201);
    assert.equal((await post("/attendance", body, t.cookie)).status, 409);
    assert.equal(
      (
        await post(
          "/attendance",
          { ...body, status: "ABSENT", revision: 1 },
          t.cookie,
        )
      ).status,
      400,
    );
    assert.equal(
      (
        await post(
          "/attendance",
          { ...body, status: "ABSENT", revision: 1, note: "Correcting test" },
          t.cookie,
        )
      ).status,
      201,
    );
    const race = await Promise.all(
      ["LATE", "EXCUSED"].map((status) =>
        post(
          "/attendance",
          { ...body, status, revision: 2, note: "Concurrent correction" },
          t.cookie,
        ),
      ),
    );
    assert.deepEqual(race.map((r) => r.status).sort(), [201, 409]);
    const saved = await (await get(path, a.cookie)).json();
    assert.equal(saved.items[0].attendance[0].revision, 3);
    assert.equal(saved.summary.UNMARKED, 0);
    assert.equal(saved.summary[saved.items[0].attendance[0].status], 1);
    const history = await (await get(historyPath, t.cookie)).json();
    assert.equal(history.total, 3);
    assert.equal(history.items[0].after.revision, 3);
    assert.equal(history.items[2].before, null);
    assert.equal(history.items[1].before.status, "PRESENT");
    assert.equal(history.items[1].after.status, "ABSENT");
    assert.ok(!JSON.stringify(history).includes("passwordHash"));
    assert.deepEqual(
      (await (await get(historyPath + "&page=2", a.cookie)).json()).items,
      [],
    );
    assert.equal(await db.academicAudit.count({ where: { actorId: t.id } }), 3);
    await post(
      "/timetable/" + slot.id + "/cancel",
      { reason: "Test cancellation" },
      a.cookie,
    );
    assert.equal(
      (
        await post(
          "/attendance",
          { ...body, revision: 3, note: "After cancellation" },
          t.cookie,
        )
      ).status,
      409,
    );
    assert.equal((await (await get(path, a.cookie)).json()).active, false);
    await post(
      "/teaching/assignments/" + assignment.id + "/revoke",
      { reason: "Test revocation" },
      a.cookie,
    );
    assert.equal((await get(path, t.cookie)).status, 403);
    assert.equal((await get(historyPath, t.cookie)).status, 403);
    assert.equal((await get(historyPath, a.cookie)).status, 200);
    console.log(
      "PASS: attendance ownership, class membership, dates, unset state, status validation, correction audit, revision race and cancelled/revoked lesson restrictions",
    );
  } finally {
    if (year) {
      await db.attendance.deleteMany({
        where: { slot: { assignment: { schoolClass: { yearId: year.id } } } },
      });
      await db.timetableSlot.deleteMany({
        where: { assignment: { schoolClass: { yearId: year.id } } },
      });
      await db.teachingAssignment.deleteMany({
        where: { schoolClass: { yearId: year.id } },
      });
      await db.enrollment.deleteMany({ where: { yearId: year.id } });
      await db.schoolClass.deleteMany({ where: { yearId: year.id } });
      await db.academicYear.delete({ where: { id: year.id } });
    }
    await db.student.deleteMany({ where: { id: { in: students } } });
    if (subject) await db.subject.delete({ where: { id: subject.id } });
    await db.academicAudit.deleteMany({ where: { actorId: { in: users } } });
    await db.user.deleteMany({ where: { id: { in: users } } });
    await db.$disconnect();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
