-- CreateEnum
CREATE TYPE "CashAccountType" AS ENUM ('CASH', 'CARD', 'BANK', 'ONLINE');

-- CreateEnum
CREATE TYPE "MoneyKind" AS ENUM ('INCOME', 'EXPENSE', 'TRANSFER');

-- CreateEnum
CREATE TYPE "SalaryType" AS ENUM ('FIXED', 'PER_LESSON');

-- CreateEnum
CREATE TYPE "AdjustmentKind" AS ENUM ('BONUS', 'PENALTY');

-- CreateTable
CREATE TABLE "CashAccount" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "type" "CashAccountType" NOT NULL DEFAULT 'CASH',
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CashAccount_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FinanceCategory" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "kind" "MoneyKind" NOT NULL,
    "system" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FinanceCategory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StudentContract" (
    "id" TEXT NOT NULL,
    "number" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "yearId" TEXT NOT NULL,
    "monthlyFee" INTEGER NOT NULL,
    "discount" INTEGER NOT NULL DEFAULT 0,
    "startsOn" DATE NOT NULL,
    "endsOn" DATE NOT NULL,
    "closedAt" TIMESTAMP(3),
    "note" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StudentContract_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StudentCharge" (
    "id" TEXT NOT NULL,
    "contractId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "month" DATE NOT NULL,
    "amount" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StudentCharge_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FinanceTransaction" (
    "id" TEXT NOT NULL,
    "kind" "MoneyKind" NOT NULL,
    "amount" INTEGER NOT NULL,
    "occurredOn" DATE NOT NULL,
    "accountId" TEXT NOT NULL,
    "toAccountId" TEXT,
    "categoryId" TEXT,
    "studentId" TEXT,
    "employeeId" TEXT,
    "payrollMonth" DATE,
    "note" TEXT NOT NULL DEFAULT '',
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "voidedAt" TIMESTAMP(3),
    "voidReason" TEXT,

    CONSTRAINT "FinanceTransaction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DebtNote" (
    "id" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "promisedOn" DATE,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DebtNote_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SalaryRule" (
    "userId" TEXT NOT NULL,
    "type" "SalaryType" NOT NULL,
    "amount" INTEGER NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SalaryRule_pkey" PRIMARY KEY ("userId")
);

-- CreateTable
CREATE TABLE "PayrollAdjustment" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "month" DATE NOT NULL,
    "kind" "AdjustmentKind" NOT NULL,
    "amount" INTEGER NOT NULL,
    "reason" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "voidedAt" TIMESTAMP(3),

    CONSTRAINT "PayrollAdjustment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "CashAccount_name_key" ON "CashAccount"("name");

-- CreateIndex
CREATE UNIQUE INDEX "FinanceCategory_system_key" ON "FinanceCategory"("system");

-- CreateIndex
CREATE UNIQUE INDEX "FinanceCategory_kind_name_key" ON "FinanceCategory"("kind", "name");

-- CreateIndex
CREATE UNIQUE INDEX "StudentContract_number_key" ON "StudentContract"("number");

-- CreateIndex
CREATE INDEX "StudentContract_yearId_idx" ON "StudentContract"("yearId");

-- CreateIndex
CREATE UNIQUE INDEX "StudentContract_studentId_yearId_key" ON "StudentContract"("studentId", "yearId");

-- CreateIndex
CREATE INDEX "StudentCharge_studentId_idx" ON "StudentCharge"("studentId");

-- CreateIndex
CREATE INDEX "StudentCharge_month_idx" ON "StudentCharge"("month");

-- CreateIndex
CREATE UNIQUE INDEX "StudentCharge_contractId_month_key" ON "StudentCharge"("contractId", "month");

-- CreateIndex
CREATE INDEX "FinanceTransaction_occurredOn_createdAt_idx" ON "FinanceTransaction"("occurredOn", "createdAt");

-- CreateIndex
CREATE INDEX "FinanceTransaction_studentId_idx" ON "FinanceTransaction"("studentId");

-- CreateIndex
CREATE INDEX "FinanceTransaction_employeeId_payrollMonth_idx" ON "FinanceTransaction"("employeeId", "payrollMonth");

-- CreateIndex
CREATE INDEX "FinanceTransaction_accountId_idx" ON "FinanceTransaction"("accountId");

-- CreateIndex
CREATE INDEX "DebtNote_studentId_createdAt_idx" ON "DebtNote"("studentId", "createdAt");

-- CreateIndex
CREATE INDEX "PayrollAdjustment_month_idx" ON "PayrollAdjustment"("month");

-- CreateIndex
CREATE INDEX "PayrollAdjustment_userId_month_idx" ON "PayrollAdjustment"("userId", "month");

-- AddForeignKey
ALTER TABLE "StudentContract" ADD CONSTRAINT "StudentContract_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudentContract" ADD CONSTRAINT "StudentContract_yearId_fkey" FOREIGN KEY ("yearId") REFERENCES "AcademicYear"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudentCharge" ADD CONSTRAINT "StudentCharge_contractId_fkey" FOREIGN KEY ("contractId") REFERENCES "StudentContract"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudentCharge" ADD CONSTRAINT "StudentCharge_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinanceTransaction" ADD CONSTRAINT "FinanceTransaction_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "CashAccount"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinanceTransaction" ADD CONSTRAINT "FinanceTransaction_toAccountId_fkey" FOREIGN KEY ("toAccountId") REFERENCES "CashAccount"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinanceTransaction" ADD CONSTRAINT "FinanceTransaction_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "FinanceCategory"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinanceTransaction" ADD CONSTRAINT "FinanceTransaction_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinanceTransaction" ADD CONSTRAINT "FinanceTransaction_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinanceTransaction" ADD CONSTRAINT "FinanceTransaction_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DebtNote" ADD CONSTRAINT "DebtNote_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DebtNote" ADD CONSTRAINT "DebtNote_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SalaryRule" ADD CONSTRAINT "SalaryRule_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PayrollAdjustment" ADD CONSTRAINT "PayrollAdjustment_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PayrollAdjustment" ADD CONSTRAINT "PayrollAdjustment_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Integrity rules the application also enforces.
ALTER TABLE "FinanceTransaction" ADD CONSTRAINT "FinanceTransaction_amount_check" CHECK (amount > 0);
ALTER TABLE "FinanceTransaction" ADD CONSTRAINT "FinanceTransaction_transfer_check" CHECK (
  (kind = 'TRANSFER' AND "toAccountId" IS NOT NULL AND "toAccountId" <> "accountId" AND "categoryId" IS NULL)
  OR (kind <> 'TRANSFER' AND "toAccountId" IS NULL AND "categoryId" IS NOT NULL)
);
ALTER TABLE "StudentContract" ADD CONSTRAINT "StudentContract_money_check" CHECK ("monthlyFee" > 0 AND discount >= 0 AND discount <= "monthlyFee");
ALTER TABLE "StudentContract" ADD CONSTRAINT "StudentContract_dates_check" CHECK ("startsOn" <= "endsOn" AND EXTRACT(DAY FROM "startsOn") = 1 AND EXTRACT(DAY FROM "endsOn") = 1);
ALTER TABLE "StudentCharge" ADD CONSTRAINT "StudentCharge_amount_check" CHECK (amount >= 0);
ALTER TABLE "SalaryRule" ADD CONSTRAINT "SalaryRule_amount_check" CHECK (amount >= 0);
ALTER TABLE "PayrollAdjustment" ADD CONSTRAINT "PayrollAdjustment_amount_check" CHECK (amount > 0);

-- Default cash accounts and categories so the module works on day one.
INSERT INTO "CashAccount" ("id", "name", "type") VALUES
  (gen_random_uuid(), 'Naqd kassa', 'CASH'),
  (gen_random_uuid(), 'Terminal (plastik)', 'CARD'),
  (gen_random_uuid(), 'Bank hisob raqami', 'BANK'),
  (gen_random_uuid(), 'Click / Payme', 'ONLINE');

INSERT INTO "FinanceCategory" ("id", "name", "kind", "system") VALUES
  (gen_random_uuid(), 'O‘qish to‘lovi', 'INCOME', 'TUITION'),
  (gen_random_uuid(), 'Boshlang‘ich qoldiq', 'INCOME', 'OPENING'),
  (gen_random_uuid(), 'Qabul to‘lovi', 'INCOME', NULL),
  (gen_random_uuid(), 'Boshqa kirim', 'INCOME', NULL),
  (gen_random_uuid(), 'Ish haqi', 'EXPENSE', 'SALARY'),
  (gen_random_uuid(), 'To‘lovni qaytarish', 'EXPENSE', 'REFUND'),
  (gen_random_uuid(), 'Ijara', 'EXPENSE', NULL),
  (gen_random_uuid(), 'Kommunal xizmatlar', 'EXPENSE', NULL),
  (gen_random_uuid(), 'Oziq-ovqat', 'EXPENSE', NULL),
  (gen_random_uuid(), 'Kanselyariya va jihozlar', 'EXPENSE', NULL),
  (gen_random_uuid(), 'Ta’mirlash', 'EXPENSE', NULL),
  (gen_random_uuid(), 'Soliq va yig‘imlar', 'EXPENSE', NULL),
  (gen_random_uuid(), 'Boshqa chiqim', 'EXPENSE', NULL);
