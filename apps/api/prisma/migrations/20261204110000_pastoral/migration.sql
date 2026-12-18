-- CreateTable
CREATE TABLE "PastoralItem" (
    "id" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "evidenceType" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "studentId" TEXT,
    "startsOn" DATE NOT NULL,
    "dueOn" DATE NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "revision" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PastoralItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PastoralLog" (
    "id" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "beforeStatus" TEXT,
    "afterStatus" TEXT NOT NULL,
    "note" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PastoralLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PastoralItem_ownerId_kind_status_dueOn_idx" ON "PastoralItem"("ownerId", "kind", "status", "dueOn");

-- CreateIndex
CREATE INDEX "PastoralLog_itemId_createdAt_idx" ON "PastoralLog"("itemId", "createdAt");

-- AddForeignKey
ALTER TABLE "PastoralItem" ADD CONSTRAINT "PastoralItem_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PastoralItem" ADD CONSTRAINT "PastoralItem_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PastoralLog" ADD CONSTRAINT "PastoralLog_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "PastoralItem"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PastoralLog" ADD CONSTRAINT "PastoralLog_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "PastoralItem" ADD CHECK (kind IN ('EVENT','TASK','CASE'));
ALTER TABLE "PastoralItem" ADD CHECK (status IN ('OPEN','IN_PROGRESS','DONE','CANCELLED'));
ALTER TABLE "PastoralItem" ADD CHECK ("evidenceType" IN ('FACT','OBSERVATION','UNVERIFIED'));
ALTER TABLE "PastoralItem" ADD CHECK ("startsOn" <= "dueOn");
ALTER TABLE "PastoralItem" ADD CHECK (kind <> 'CASE' OR "studentId" IS NOT NULL);
