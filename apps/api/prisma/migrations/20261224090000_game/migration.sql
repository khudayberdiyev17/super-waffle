-- CreateTable
CREATE TABLE "GameBase" (
    "studentId" TEXT NOT NULL,
    "gold" INTEGER NOT NULL DEFAULT 0,
    "month" TEXT NOT NULL,
    "collected" INTEGER NOT NULL DEFAULT 0,
    "lastCollected" INTEGER NOT NULL DEFAULT 0,
    "playedOn" DATE NOT NULL,
    "playSeconds" INTEGER NOT NULL DEFAULT 0,
    "seenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GameBase_pkey" PRIMARY KEY ("studentId")
);

-- CreateTable
CREATE TABLE "GameBuilding" (
    "id" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "level" INTEGER NOT NULL DEFAULT 1,
    "x" INTEGER NOT NULL,
    "y" INTEGER NOT NULL,
    "stored" INTEGER NOT NULL DEFAULT 0,
    "countedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "startedAt" TIMESTAMP(3),
    "readyAt" TIMESTAMP(3),

    CONSTRAINT "GameBuilding_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "GameBuilding_studentId_idx" ON "GameBuilding"("studentId");

-- AddForeignKey
ALTER TABLE "GameBase" ADD CONSTRAINT "GameBase_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GameBuilding" ADD CONSTRAINT "GameBuilding_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "GameBase"("studentId") ON DELETE CASCADE ON UPDATE CASCADE;
