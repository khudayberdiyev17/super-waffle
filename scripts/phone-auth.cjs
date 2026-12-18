const assert = require("node:assert/strict");
const { randomInt, randomBytes, createHash } = require("node:crypto");
require("dotenv").config({ path: "apps/api/.env" });
const { PrismaClient } = require("@prisma/client");
const { PrismaPg } = require("@prisma/adapter-pg");
const db = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});
const base = "http://127.0.0.1:3001/api";
const ids = [];
const post = (path, body, cookie = "") =>
  fetch(base + path, {
    method: "POST",
    headers: {
      Origin: "http://localhost:5173",
      "Content-Type": "application/json",
      Cookie: cookie,
    },
    body: JSON.stringify(body),
  });
const get = (path, cookie) =>
  fetch(base + path, { headers: { Cookie: cookie } });
(async () => {
  try {
    const password = randomBytes(16).toString("hex");
    for (const role of ["PARENT", "STUDENT"]) {
      const phone = "+998" + randomInt(100000000, 999999999);
      const body = { name: "Auth test", phone, password, role };
      const r = await post("/auth/register", body);
      assert.equal(r.status, 201);
      const user = await r.json();
      ids.push(user.id);
      assert.equal(user.phone, phone);
      assert.equal(user.role, role);
      assert.equal(user.approved, false);
      assert.equal(user.passwordHash, undefined);
      const cookie = r.headers.get("set-cookie").split(";")[0];
      assert.match(r.headers.get("set-cookie"), /HttpOnly/i);
      assert.equal((await get("/auth/me", cookie)).status, 200);
      assert.equal((await get("/admin/overview", cookie)).status, 403);
      assert.equal((await get("/portal/overview", cookie)).status, 403);
      assert.equal(
        (
          await post("/auth/register", {
            ...body,
            phone: phone.slice(1),
            role: role === "PARENT" ? "STUDENT" : "PARENT",
          })
        ).status,
        400,
      );
      assert.equal(
        (await post("/auth/login", { phone, password: "incorrect-password" }))
          .status,
        401,
      );
      const login = await post(
        "/auth/login",
        { phone: phone.slice(0, 4) + " " + phone.slice(4), password },
        cookie,
      );
      assert.equal(login.status, 201);
      assert.equal(
        (await get("/auth/me", cookie)).status,
        401,
        "old session must rotate",
      );
      const next = login.headers.get("set-cookie").split(";")[0];
      await post("/auth/logout", {}, next);
      assert.equal((await get("/auth/me", next)).status, 401);
      const again = await post("/auth/login", { phone, password });
      assert.equal(again.status, 201);
      const exp = again.headers.get("set-cookie").split(";")[0];
      await db.session.updateMany({
        where: { userId: user.id },
        data: { expiresAt: new Date(0) },
      });
      assert.equal((await get("/auth/me", exp)).status, 401);
      await db.user.update({ where: { id: user.id }, data: { active: false } });
      assert.equal(
        (await post("/auth/login", { phone, password })).status,
        401,
      );
    }
    const valid = {
      name: "Test",
      phone: "+998901234567",
      password,
      role: "PARENT",
    };
    for (const change of [
      { role: "ADMIN" },
      { password: "short" },
      { phone: "1234" },
      { approved: true },
    ])
      assert.equal(
        (await post("/auth/register", { ...valid, ...change })).status,
        400,
      );
    console.log(
      "PASS: parent/student registration, unique normalized phone across roles, pending restriction, admin denial, wrong password, rotation, logout, expiry, inactive account and input/privilege validation",
    );
  } finally {
    await db.user.deleteMany({ where: { id: { in: ids } } });
    await db.$disconnect();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
