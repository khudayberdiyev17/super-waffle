const assert = require("node:assert/strict");
const { randomBytes, createHash } = require("node:crypto");
require("dotenv").config({ path: "apps/api/.env", quiet: true });
const { PrismaClient } = require("@prisma/client");
const { PrismaPg } = require("@prisma/adapter-pg");
const db = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});
const tag = "LEARN-" + randomBytes(5).toString("hex").toUpperCase(),
  users = [],
  years = [],
  students = [];
async function actor(role, phone) {
  const u = await db.user.create({
    data: {
      name: tag,
      role,
      phone,
      passwordHash: "test-only",
      reviewStatus: "APPROVED",
    },
  });
  users.push(u.id);
  const token = randomBytes(32).toString("hex");
  await db.session.create({
    data: {
      userId: u.id,
      tokenHash: createHash("sha256").update(token).digest("hex"),
      expiresAt: new Date(Date.now() + 300000),
    },
  });
  return { ...u, cookie: "edunis_session=" + token };
}
async function call(path, user, body, status = body ? 201 : 200) {
  const r = await fetch("http://127.0.0.1:3001/api/" + path, {
    method: body ? "POST" : "GET",
    headers: {
      Cookie: user?.cookie ?? "",
      Origin: "http://localhost:5173",
      "Content-Type": "application/json",
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  assert.equal(r.status, status, await r.clone().text());
  return r.json();
}
(async () => {
  try {
    const admin = await actor("ADMIN"),
      teacher = await actor("TEACHER"),
      other = await actor("TEACHER");
    if (process.env.EDUNIS_UI === "1")
      await db.user.update({
        where: { id: admin.id },
        data: {
          email: "learning-ui@example.invalid",
          passwordHash: await require("../apps/api/dist/password").hash(
            "Local-learning-check",
          ),
        },
      });
    const suffix = String(parseInt(randomBytes(4).toString("hex"), 16))
      .padStart(9, "0")
      .slice(-9);
    const parent = await actor("PARENT", "+998" + suffix),
      child = await actor(
        "STUDENT",
        "+998" + String((Number(suffix) + 1) % 1e9).padStart(9, "0"),
      ),
      stranger = await actor("PARENT");
    const y = await call("academics/years", admin, {
      name: tag,
      startsOn: "2026-01-01",
      endsOn: "2026-12-31",
    });
    years.push(y.id);
    const c = await call("academics/classes", admin, {
        yearId: y.id,
        name: "5-A",
        grade: 5,
      }),
      c2 = await call("academics/classes", admin, {
        yearId: y.id,
        name: "5-B",
        grade: 5,
      });
    const e = await call("academics/enrollments", admin, {
      classId: c.id,
      code: tag,
      fullName: "Sinov bola",
      mode: "NEW",
    });
    students.push(e.student.id);
    const subj = await db.subject.create({ data: { name: tag } }),
      a = await db.teachingAssignment.create({
        data: { classId: c.id, subjectId: subj.id, teacherId: teacher.id },
      });
    const terms = [
      ["01-01", "03-31"],
      ["04-01", "06-30"],
      ["07-01", "09-30"],
      ["10-01", "12-31"],
    ].map(([s, e]) => ({ startsOn: "2026-" + s, endsOn: "2026-" + e }));
    await call("learning/terms", teacher, { yearId: y.id, terms }, 403);
    await call("learning/terms", admin, { yearId: y.id, terms });
    await call(
      "learning/terms",
      admin,
      {
        yearId: y.id,
        terms: terms.map((t, i) =>
          i === 1 ? { ...t, startsOn: "2026-03-31" } : t,
        ),
      },
      400,
    );
    assert.equal(
      (await db.term.findMany({ where: { yearId: y.id } })).length,
      4,
    );
    await call("learning/journal?assignmentId=" + a.id, other, undefined, 403);
    await call("learning/journal?assignmentId=" + a.id, parent, undefined, 403);
    let first;
    for (const [i, score] of [80, 60, 90, 70].entries()) {
      const assessment = await call("learning/assessments", teacher, {
        assignmentId: a.id,
        title: "Chorak " + (i + 1),
        kind: i % 2 ? "MONTHLY_EXAM" : "LESSON",
        heldOn: terms[i].startsOn,
      });
      if (i === 0) first = assessment;
      await call("learning/grade", teacher, {
        assessmentId: assessment.id,
        studentId: e.student.id,
        score,
        revision: 0,
        note: "",
      });
    }
    const extra = await call("learning/assessments", teacher, {
      assignmentId: a.id,
      title: "Oylik imtihon",
      kind: "MONTHLY_EXAM",
      heldOn: "2026-02-01",
    });
    await call("learning/grade", teacher, {
      assessmentId: extra.id,
      studentId: e.student.id,
      score: 100,
      revision: 0,
      note: "",
    });
    let journal = await call("learning/journal?assignmentId=" + a.id, teacher);
    assert.deepEqual(
      journal.summaries[0].results[0].quarters,
      [90, 60, 90, 70],
    );
    assert.equal(journal.summaries[0].results[0].annual, 77.5);
    await call("learning/terms", admin, { yearId: y.id, terms }, 409);
    await call(
      "learning/grade",
      teacher,
      {
        assessmentId: first.id,
        studentId: e.student.id,
        score: 101,
        revision: 1,
        note: "Tuzatish",
      },
      400,
    );
    await call(
      "learning/grade",
      teacher,
      {
        assessmentId: first.id,
        studentId: e.student.id,
        score: 0,
        revision: 0,
        note: "Tuzatish",
      },
      409,
    );
    await call("learning/grade", teacher, {
      assessmentId: first.id,
      studentId: e.student.id,
      score: 0,
      revision: 1,
      note: "Qayta tekshirildi",
    });
    journal = await call("learning/journal?assignmentId=" + a.id, teacher);
    assert.equal(journal.summaries[0].results[0].quarters[0], 50);
    await call(
      "family/link",
      teacher,
      {
        studentId: e.student.id,
        phone: parent.phone,
        reason: "Hujjat tekshirildi",
      },
      403,
    );
    await call("family/link", admin, {
      studentId: e.student.id,
      phone: parent.phone,
      reason: "Hujjat tekshirildi",
    });
    await call("family/link", admin, {
      studentId: e.student.id,
      phone: child.phone,
      reason: "Hujjat tekshirildi",
    });
    assert.equal((await call("family", stranger)).length, 0);
    const portal = await call("family", parent);
    assert.equal(portal[0].student.id, e.student.id);
    assert.equal(portal[0].summary[0].annual, 67.5);
    const h = await call("learning/homework", teacher, {
      assignmentId: a.id,
      title: "Masala",
      description: "1–5 masalalarni yeching",
      assignedOn: "2026-11-01",
      dueOn: "2026-11-10",
    });
    await call(
      "family/submit",
      parent,
      { homeworkId: h.id, answer: "Javob", revision: 0 },
      403,
    );
    const sub = await call("family/submit", child, {
      homeworkId: h.id,
      answer: "Bajarildi",
      revision: 0,
    });
    await call(
      "learning/homework-review",
      other,
      { submissionId: sub.id, feedback: "Yaxshi", revision: 1 },
      403,
    );
    await call("learning/homework-review", teacher, {
      submissionId: sub.id,
      feedback: "Yaxshi bajarilgan",
      revision: 1,
    });
    await call(
      "family/submit",
      child,
      { homeworkId: h.id, answer: "Almashtirish", revision: 1 },
      409,
    );
    assert.equal(
      (await call("family", parent))[0].homework[0].submissions[0].reviewed,
      true,
    );
    const link = (
      await call("family/links?studentId=" + e.student.id, admin)
    ).find((l) => l.kind === "PARENT");
    await call("family/unlink", admin, { id: link.id, reason: "Sinov tugadi" });
    assert.equal((await call("family", parent)).length, 0);
    await call(
      "registry/transfer",
      admin,
      {
        enrollmentId: e.id,
        classId: c2.id,
        startsOn: "2026-06-01",
        reason: "Tarixni saqlash",
      },
      409,
    );
    const slot = await db.timetableSlot.create({
      data: {
        assignmentId: a.id,
        weekday: 1,
        startMinute: 540,
        endMinute: 585,
      },
    });
    await call("attendance", teacher, {
      slotId: slot.id,
      date: "2026-11-30",
      enrollmentId: e.id,
      status: "LATE",
      note: "",
      revision: 0,
    });
    const report = await call(
      "attendance-report?classId=" + c.id + "&month=2026-11",
      teacher,
    );
    assert.equal(report.total, 1);
    assert.equal(report.items[0].LATE, 1);
    assert.equal(
      (
        await call(
          "attendance-report?classId=" + c.id + "&month=2026-11",
          other,
        )
      ).total,
      0,
    );
    await call(
      "registry/transfer",
      admin,
      {
        enrollmentId: e.id,
        classId: c2.id,
        startsOn: "2026-11-01",
        reason: "Sinf o‘zgardi",
      },
      409,
    );
    await call("registry/transfer", admin, {
      enrollmentId: e.id,
      classId: c2.id,
      startsOn: "2026-12-01",
      reason: "Sinf o‘zgardi",
    });
    assert.equal(
      (await call("attendance?slotId=" + slot.id + "&date=2026-11-30", teacher))
        .items.length,
      1,
    );
    assert.equal(
      (await call("attendance?slotId=" + slot.id + "&date=2026-12-07", teacher))
        .items.length,
      0,
    );
    await call(
      "registry/transfer",
      admin,
      {
        enrollmentId: e.id,
        classId: c2.id,
        startsOn: "2026-12-01",
        reason: "Takror ko‘chirish",
      },
      409,
    );
    await call("registry/edit", admin, {
      kind: "student",
      id: e.student.id,
      name: "Yangilangan ism",
      previousName: "Sinov bola",
      reason: "Imlo tuzatildi",
    });
    assert.equal(
      (await call("academics/roster?classId=" + c.id + "&q=yangilangan", admin))
        .total,
      1,
    );
    await call(
      "registry/edit",
      admin,
      {
        kind: "student",
        id: e.student.id,
        name: "Eskirgan",
        previousName: "Sinov bola",
        reason: "Imlo tuzatildi",
      },
      409,
    );
    const importBody = {
      classId: c.id,
      startsOn: "2026-12-01",
      rows: [{ code: tag + "-IMPORT", fullName: "Import bola" }],
      commit: false,
    };
    const preview = await call("registry/import", admin, importBody);
    assert.equal(preview.planned, 1);
    assert.equal(
      await db.student.count({ where: { code: tag + "-IMPORT" } }),
      0,
    );
    await call("registry/import", admin, { ...importBody, commit: true });
    assert.equal(
      (await call("registry/import", admin, { ...importBody, commit: true }))
        .skipped,
      1,
    );
    const bad = await call("registry/import", admin, {
      ...importBody,
      rows: [
        { code: tag + "-BAD", fullName: "New" },
        { code: tag + "-IMPORT", fullName: "Wrong name" },
      ],
      commit: true,
    });
    assert.equal(bad.committed, false);
    assert.equal(await db.student.count({ where: { code: tag + "-BAD" } }), 0);
    await call("timetable/" + slot.id + "/cancel", admin, {
      reason: "Sinov tugadi",
    });
    assert.equal((await call("timetable?classId=" + c.id, admin)).length, 0);
    assert.equal(
      (await call("timetable?classId=" + c.id + "&archived=true", admin))
        .length,
      1,
    );
    console.log(
      "PASS: dated transfer/history, search/edit conflicts, atomic/repeat import, monthly report, archived slots, 100-point/4-quarter averages, zero grade, roles, account links/revocation, homework submission/review",
    );
    if (process.env.EDUNIS_UI === "1") {
      console.log(
        "UI fixture ready: learning-ui@example.invalid / Local-learning-check; press Enter to clean",
      );
      await new Promise((resolve) => process.stdin.once("data", resolve));
    }
  } finally {
    const st = await db.student.findMany({
        where: { code: { startsWith: tag } },
        select: { id: true },
      }),
      ids = st.map((s) => s.id);
    await db.homeworkSubmission.deleteMany({
      where: { studentId: { in: ids } },
    });
    await db.gradeEntry.deleteMany({ where: { studentId: { in: ids } } });
    await db.studentLink.deleteMany({ where: { studentId: { in: ids } } });
    await db.homework.deleteMany({
      where: { assignment: { schoolClass: { yearId: { in: years } } } },
    });
    await db.assessment.deleteMany({
      where: { term: { yearId: { in: years } } },
    });
    await db.term.deleteMany({ where: { yearId: { in: years } } });
    await db.attendance.deleteMany({
      where: { enrollment: { studentId: { in: ids } } },
    });
    await db.timetableSlot.deleteMany({
      where: { assignment: { schoolClass: { yearId: { in: years } } } },
    });
    await db.teachingAssignment.deleteMany({
      where: { schoolClass: { yearId: { in: years } } },
    });
    await db.enrollment.deleteMany({ where: { yearId: { in: years } } });
    await db.student.deleteMany({ where: { id: { in: ids } } });
    await db.schoolClass.deleteMany({ where: { yearId: { in: years } } });
    await db.academicYear.deleteMany({ where: { id: { in: years } } });
    await db.subject.deleteMany({ where: { name: tag } });
    await db.academicAudit.deleteMany({ where: { actorId: { in: users } } });
    await db.user.deleteMany({ where: { id: { in: users } } });
    await db.$disconnect();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
