const assert = require("node:assert/strict");
const { randomBytes, createHash } = require("node:crypto");
require("dotenv").config({ path: "apps/api/.env" });
const { PrismaClient } = require("@prisma/client");
const { PrismaPg } = require("@prisma/adapter-pg");
const db = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});
const base = "http://127.0.0.1:3001/api",
  ids = [];
async function fixture(role) {
  const user = await db.user.create({
    data: {
      name: "Review test " + role,
      role,
      passwordHash: "not-a-login-hash",
    },
  });
  ids.push(user.id);
  const token = randomBytes(32).toString("hex");
  await db.session.create({
    data: {
      userId: user.id,
      tokenHash: createHash("sha256").update(token).digest("hex"),
      expiresAt: new Date(Date.now() + 60000),
    },
  });
  return { user, cookie: "edunis_session=" + token };
}
const get = (path, cookie = "") =>
  fetch(base + path, { headers: { Cookie: cookie } });
const review = (
  id,
  cookie,
  decision = "APPROVED",
  reason = "Maktab test tekshiruvi",
  extra = {},
) =>
  fetch(base + "/admin/accounts/" + id + "/review", {
    method: "POST",
    headers: {
      Cookie: cookie,
      Origin: "http://localhost:5173",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ decision, reason, ...extra }),
  });
(async () => {
  try {
    const admin = await fixture("ADMIN"),
      parent = await fixture("PARENT"),
      student = await fixture("STUDENT");
    assert.equal((await get("/admin/accounts?status=PENDING")).status, 401);
    for (const role of [
      "PARENT",
      "STUDENT",
      "TEACHER",
      "FINANCE",
      "ADMISSIONS",
    ]) {
      const other =
        role === "PARENT"
          ? parent
          : role === "STUDENT"
            ? student
            : await fixture(role);
      assert.equal(
        (await get("/admin/accounts?status=PENDING", other.cookie)).status,
        403,
      );
      assert.equal(
        (await get("/admin/accounts/history", other.cookie)).status,
        403,
      );
      assert.equal((await review(parent.user.id, other.cookie)).status, 403);
    }
    assert.equal(
      (await get("/admin/accounts?status=INVALID", admin.cookie)).status,
      400,
    );
    assert.equal(
      (await get("/admin/accounts?status=PENDING&page=0", admin.cookie)).status,
      400,
    );
    const listed = await (
      await get("/admin/accounts?status=PENDING", admin.cookie)
    ).json();
    assert.ok(listed.items.length <= 20);
    assert.ok(
      listed.items.every((u) => !("passwordHash" in u) && !("sessions" in u)),
    );
    for (const body of [
      { decision: "PENDING" },
      { decision: ["APPROVED"] },
      { reason: "x" },
      { reason: "x".repeat(501) },
      { extra: { role: "ADMIN" } },
    ]) {
      assert.equal(
        (
          await review(
            parent.user.id,
            admin.cookie,
            body.decision,
            body.reason,
            body.extra,
          )
        ).status,
        400,
      );
    }
    assert.equal((await review(admin.user.id, admin.cookie)).status, 409);
    assert.equal(
      await db.accountReview.count({ where: { targetId: parent.user.id } }),
      0,
    );
    const pair = await Promise.all([
      review(parent.user.id, admin.cookie),
      review(parent.user.id, admin.cookie),
    ]);
    assert.deepEqual(pair.map((r) => r.status).sort(), [201, 409]);
    assert.equal(
      await db.accountReview.count({ where: { targetId: parent.user.id } }),
      1,
    );
    const audit = await db.accountReview.findFirstOrThrow({
      where: { targetId: parent.user.id },
    });
    assert.equal(audit.actorId, admin.user.id);
    assert.equal(audit.decision, "APPROVED");
    assert.equal(audit.reason, "Maktab test tekshiruvi");
    const me = await (await get("/auth/me", parent.cookie)).json();
    assert.equal(me.reviewStatus, "APPROVED");
    assert.equal(me.approved, true);
    const portal = await get("/portal/overview", parent.cookie);
    assert.equal(portal.status, 200);
    assert.deepEqual((await portal.json()).records, []);
    assert.equal(
      (await review(student.user.id, admin.cookie, "REJECTED")).status,
      201,
    );
    const rejected = await (await get("/auth/me", student.cookie)).json();
    assert.equal(rejected.reviewStatus, "REJECTED");
    assert.equal(rejected.approved, false);
    assert.equal((await get("/portal/overview", student.cookie)).status, 403);
    assert.equal((await review(student.user.id, admin.cookie)).status, 409);
    const history = await (
      await get("/admin/accounts/history", admin.cookie)
    ).json();
    assert.ok(
      history.items.some(
        (r) => r.target.id === student.user.id && r.decision === "REJECTED",
      ),
    );
    assert.ok(
      history.items.every(
        (r) => !("passwordHash" in r.actor) && !("passwordHash" in r.target),
      ),
    );
    assert.equal(
      await db.accountReview.count({ where: { targetId: { in: ids } } }),
      2,
    );
    console.log(
      "PASS: ADMIN-only review/list/history, validation, concurrent decisions, single audit entry, approval without child access, rejection restriction and immutable final decisions",
    );
  } finally {
    await db.accountReview.deleteMany({ where: { targetId: { in: ids } } });
    await db.user.deleteMany({ where: { id: { in: ids } } });
    await db.$disconnect();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
