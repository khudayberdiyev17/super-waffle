import { BadRequestException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
export function today() { return new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Tashkent" }); }
/** Minutes since midnight, Tashkent time. */
export function nowMinute() {
  const [h, m] = new Date().toLocaleTimeString("en-GB", { timeZone: "Asia/Tashkent", hour12: false }).split(":").map(Number);
  return (h % 24) * 60 + m;
}
/** Attendance, topic, marks and conduct are written only once the lesson has begun. */
export function assertLessonStarted(lessonDate: Date, startMinute: number) {
  const d = lessonDate.toISOString().slice(0, 10), t = today();
  if (d > t || (d === t && nowMinute() < startMinute)) throw new BadRequestException("Dars hali boshlanmagan");
}
export function enrolledOn(on: Date): Prisma.EnrollmentWhereInput {
  return { year: { startsOn: { lte: on }, endsOn: { gte: on } }, AND: [
    { OR: [{ startsOn: null }, { startsOn: { lte: on } }] },
    { OR: [{ endsOn: null }, { endsOn: { gte: on } }] },
  ] };
}
