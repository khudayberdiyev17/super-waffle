import type { Prisma } from "@prisma/client";
/** Enrollment filter for the students an assignment teaches: the whole class, or only its study group's members. */
export function rosterWhere(a: { classId: string; groupId: string | null }): Prisma.EnrollmentWhereInput {
  if (!a.groupId) return { classId: a.classId };
  return {
    schoolClass: { groupLinks: { some: { groupId: a.groupId } } },
    student: { groupMemberships: { some: { groupId: a.groupId } } },
  };
}
