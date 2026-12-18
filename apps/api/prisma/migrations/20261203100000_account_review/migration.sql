-- CreateEnum
CREATE TYPE "ReviewStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

-- AlterTable
ALTER TABLE "User" ADD COLUMN "reviewStatus" "ReviewStatus" NOT NULL DEFAULT 'PENDING';
UPDATE "User" SET "reviewStatus" = 'APPROVED' WHERE "approved" = true;
ALTER TABLE "User" DROP COLUMN "approved";

-- CreateTable
CREATE TABLE "AccountReview" (
    "id" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "targetId" TEXT NOT NULL,
    "decision" "ReviewStatus" NOT NULL,
    "reason" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AccountReview_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AccountReview_createdAt_id_idx" ON "AccountReview"("createdAt", "id");

-- CreateIndex
CREATE INDEX "AccountReview_targetId_idx" ON "AccountReview"("targetId");

-- CreateIndex
CREATE INDEX "User_reviewStatus_createdAt_id_idx" ON "User"("reviewStatus", "createdAt", "id");

-- AddForeignKey
ALTER TABLE "AccountReview" ADD CONSTRAINT "AccountReview_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AccountReview" ADD CONSTRAINT "AccountReview_targetId_fkey" FOREIGN KEY ("targetId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
