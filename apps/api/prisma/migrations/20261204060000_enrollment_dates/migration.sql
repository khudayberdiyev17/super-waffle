ALTER TABLE "Enrollment" ADD COLUMN "startsOn" DATE, ADD COLUMN "endsOn" DATE;
UPDATE "Enrollment" e SET "startsOn"=y."startsOn", "endsOn"=y."endsOn" FROM "AcademicYear" y WHERE y.id=e."yearId";
DROP INDEX "Enrollment_studentId_yearId_key";
CREATE INDEX "Enrollment_studentId_yearId_idx" ON "Enrollment"("studentId","yearId");
CREATE EXTENSION IF NOT EXISTS btree_gist;
ALTER TABLE "Enrollment" ADD CONSTRAINT "Enrollment_dates_order" CHECK ("startsOn" IS NULL OR "endsOn" IS NULL OR "startsOn" <= "endsOn");
ALTER TABLE "Enrollment" ADD CONSTRAINT "Enrollment_no_overlap" EXCLUDE USING gist ("studentId" WITH =, "yearId" WITH =, daterange("startsOn", "endsOn", '[]') WITH &&);
