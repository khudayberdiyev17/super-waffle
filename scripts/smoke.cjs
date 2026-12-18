const assert = require("node:assert/strict");
const { PrismaClient } = require("@prisma/client");
const { randomBytes, scryptSync } = require("node:crypto");
require("dotenv").config({ path: "apps/api/.env" });
const { PrismaPg } = require("@prisma/adapter-pg");
const db = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});
const base = "http://127.0.0.1:3001/api";
const origin = "http://localhost:5173";
const ids = [];
(async () => {
  try {
    const secret = randomBytes(20).toString("hex");
    const salt = randomBytes(16).toString("hex");
    for (const role of ["ADMIN", "TEACHER"]) {
      const u = await db.user.create({
        data: {
          email: `smoke-${randomBytes(8).toString("hex")}@example.invalid`,
          name: "Smoke test",
          role,
          passwordHash:
            salt + ":" + scryptSync(secret, salt, 64).toString("hex"),
        },
      });
      ids.push(u.id);
      const login = await fetch(base + "/auth/login", {
        method: "POST",
        headers: { Origin: origin, "Content-Type": "application/json" },
        body: JSON.stringify({ email: u.email, password: secret }),
      });
      assert.equal(login.status, 201);
      const cookie = login.headers.get("set-cookie").split(";")[0];
      assert.match(login.headers.get("set-cookie"), /HttpOnly/i);
      assert.equal(
        (await fetch(base + "/auth/me", { headers: { Cookie: cookie } }))
          .status,
        200,
      );
      assert.equal(
        (await fetch(base + "/admin/overview", { headers: { Cookie: cookie } }))
          .status,
        role === "ADMIN" ? 200 : 403,
      );
      assert.equal(
        (
          await fetch(base + "/auth/logout", {
            method: "POST",
            headers: { Cookie: cookie, Origin: origin },
          })
        ).status,
        201,
      );
      assert.equal(
        (await fetch(base + "/auth/me", { headers: { Cookie: cookie } }))
          .status,
        401,
      );
    }
    assert.equal((await fetch(base + "/auth/me")).status, 401);
    assert.equal(
      (
        await fetch(base + "/auth/login", {
          method: "POST",
          headers: {
            Origin: "https://other.invalid",
            "Content-Type": "application/json",
          },
          body: "{}",
        })
      ).status,
      403,
    );
    console.log(
      "PASS: login, HttpOnly, me, admin/teacher authorization, logout revocation, anonymous and origin rejection",
    );
  } finally {
    await db.user.deleteMany({ where: { id: { in: ids } } });
    await db.$disconnect();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
