import "dotenv/config";
import { db } from "./database";
import { hash } from "./password";
import { phoneNumber } from "./auth";

async function main() {
  const { ADMIN_PHONE, ADMIN_PASSWORD } = process.env;
  if (!ADMIN_PHONE || !ADMIN_PASSWORD || ADMIN_PASSWORD.length < 12)
    throw new Error(
      "Set ADMIN_PHONE (+998XXXXXXXXX) and ADMIN_PASSWORD (at least 12 characters)",
    );
  await db.user.create({
    data: {
      phone: phoneNumber(ADMIN_PHONE),
      name: "Administrator",
      passwordHash: await hash(ADMIN_PASSWORD),
      role: "ADMIN",
      reviewStatus: "APPROVED",
    },
  });
  console.log("Admin created");
}
main()
  .catch(() => {
    console.error(
      "Admin creation failed; check configuration or existing phone",
    );
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
