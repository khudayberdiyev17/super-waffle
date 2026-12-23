-- AlterTable
ALTER TABLE "GameBase" ADD COLUMN "nick" TEXT NOT NULL DEFAULT '',
ADD COLUMN "trophies" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "lastTrophies" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "shieldUntil" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "GameBattle" (
    "id" TEXT NOT NULL,
    "attackerId" TEXT NOT NULL,
    "defenderId" TEXT,
    "rival" JSONB NOT NULL,
    "army" JSONB,
    "campLevel" INTEGER NOT NULL DEFAULT 1,
    "onDate" DATE NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "startedAt" TIMESTAMP(3),
    "finishedAt" TIMESTAMP(3),
    "stars" INTEGER NOT NULL DEFAULT 0,
    "percent" INTEGER NOT NULL DEFAULT 0,
    "loot" INTEGER NOT NULL DEFAULT 0,
    "trophies" INTEGER NOT NULL DEFAULT 0,
    "defenderTrophies" INTEGER NOT NULL DEFAULT 0,
    "seen" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "GameBattle_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "GameBattle_attackerId_createdAt_idx" ON "GameBattle"("attackerId", "createdAt");

-- CreateIndex
CREATE INDEX "GameBattle_defenderId_createdAt_idx" ON "GameBattle"("defenderId", "createdAt");

-- AddForeignKey
ALTER TABLE "GameBattle" ADD CONSTRAINT "GameBattle_attackerId_fkey" FOREIGN KEY ("attackerId") REFERENCES "GameBase"("studentId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GameBattle" ADD CONSTRAINT "GameBattle_defenderId_fkey" FOREIGN KEY ("defenderId") REFERENCES "GameBase"("studentId") ON DELETE CASCADE ON UPDATE CASCADE;
