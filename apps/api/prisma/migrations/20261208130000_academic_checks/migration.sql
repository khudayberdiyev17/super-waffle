ALTER TABLE "Assessment" DROP CONSTRAINT IF EXISTS "Assessment_kind_check";
ALTER TABLE "Assessment" ADD CONSTRAINT "Assessment_kind_check" CHECK (kind IN ('LESSON','MONTHLY_EXAM','FORMATIVE','SUMMATIVE'));
ALTER TABLE "LessonMark" ADD CONSTRAINT "LessonMark_mark_check" CHECK (mark BETWEEN 1 AND 100);
ALTER TABLE "ChecklistMark" ADD CONSTRAINT "ChecklistMark_value_check" CHECK (value IN (0,1));
ALTER TABLE "ChecklistItem" ADD CONSTRAINT "ChecklistItem_band_check" CHECK (band IN ('PRIMARY','SECONDARY'));
ALTER TABLE "LessonPeriod" ADD CONSTRAINT "LessonPeriod_time_check" CHECK ("startMinute" >= 0 AND "endMinute" <= 1439 AND "startMinute" < "endMinute");
ALTER TABLE "StudyGroup" ADD CONSTRAINT "StudyGroup_level_check" CHECK (level IN ('HIGH','MEDIUM','BASIC','NONE'));
ALTER TABLE "Certificate" ADD CONSTRAINT "Certificate_dates_check" CHECK ("issuedOn" <= "expiresOn");
ALTER TABLE "SchoolClass" ADD CONSTRAINT "SchoolClass_grade_check" CHECK (grade BETWEEN 0 AND 11);
