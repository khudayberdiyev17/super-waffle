CREATE TYPE "AchievementStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'REVOKED');
CREATE TABLE "Achievement" (
 "id" TEXT NOT NULL,
 "title" TEXT NOT NULL,
 "description" TEXT NOT NULL,
 "category" TEXT NOT NULL,
 "organizer" TEXT NOT NULL,
 "award" TEXT NOT NULL,
 "achievedOn" DATE NOT NULL,
 "certificateNumber" TEXT NOT NULL,
 "certificateUrl" TEXT NOT NULL,
 "createdById" TEXT NOT NULL,
 "status" "AchievementStatus" NOT NULL DEFAULT 'PENDING',
 "revision" INTEGER NOT NULL DEFAULT 1 CHECK ("revision" > 0),
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CONSTRAINT "Achievement_pkey" PRIMARY KEY ("id"),
 CONSTRAINT "Achievement_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE TABLE "AchievementMember" (
 "achievementId" TEXT NOT NULL,
 "studentId" TEXT NOT NULL,
 CONSTRAINT "AchievementMember_pkey" PRIMARY KEY ("achievementId", "studentId"),
 CONSTRAINT "AchievementMember_achievementId_fkey" FOREIGN KEY ("achievementId") REFERENCES "Achievement"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
 CONSTRAINT "AchievementMember_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "Achievement_status_achievedOn_id_idx" ON "Achievement"("status", "achievedOn", "id");
CREATE INDEX "Achievement_createdById_idx" ON "Achievement"("createdById");
CREATE INDEX "AchievementMember_studentId_idx" ON "AchievementMember"("studentId");
