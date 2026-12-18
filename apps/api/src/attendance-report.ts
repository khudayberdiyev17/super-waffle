import {
  Controller,
  Get,
  Query,
  Req,
  BadRequestException,
  ForbiddenException,
} from "@nestjs/common";
import type { Request } from "express";
import { current } from "./auth";
import { db } from "./database";
import { text, date } from "./academics";
import { today } from "./school-date";
@Controller("api/attendance-report")
export class AttendanceReportController {
  @Get() async report(
    @Req() req: Request,
    @Query("classId") raw: unknown,
    @Query("month") month: unknown,
  ) {
    const u = await current(req);
    if (!["ADMIN", "TEACHER"].includes(u.role)) throw new ForbiddenException();
    const classId = text(raw);
    if (typeof month !== "string" || !/^\d{4}-(0[1-9]|1[0-2])$/.test(month))
      throw new BadRequestException("Oy YYYY-MM formatida");
    const from = date(month + "-01"),
      until = new Date(from);
    until.setUTCMonth(until.getUTCMonth() + 1);
    const records = await db.attendance.findMany({
      where: {
        lessonDate: { gte: from, lt: until },
        slot: {
          assignment: {
            classId,
            ...(u.role === "TEACHER" ? { teacherId: u.id, active: true } : {}),
          },
        },
      },
      select: {
        status: true,
        enrollment: {
          select: {
            student: { select: { id: true, code: true, fullName: true } },
          },
        },
      },
    });
    const rows = new Map<
      string,
      {
        id: string;
        code: string;
        fullName: string;
        PRESENT: number;
        ABSENT: number;
        LATE: number;
        EXCUSED: number;
        total: number;
      }
    >();
    for (const r of records) {
      const s = r.enrollment.student;
      const row = rows.get(s.id) ?? {
        ...s,
        PRESENT: 0,
        ABSENT: 0,
        LATE: 0,
        EXCUSED: 0,
        total: 0,
      };
      row[r.status]++;
      row.total++;
      rows.set(s.id, row);
    }
    return {
      month,
      items: [...rows.values()].sort((a, b) =>
        a.fullName.localeCompare(b.fullName),
      ),
      total: records.length,
    };
  }

  /**
   * Dashboard: pupils who missed or were late to at least one lesson on a day, grouped by class,
   * with every lesson concerned and the guardians' phones. Teachers see only their own lessons.
   */
  @Get("daily") async daily(@Req() req: Request, @Query("date") raw: unknown) {
    const u = await current(req);
    if (!["ADMIN", "TEACHER"].includes(u.role)) throw new ForbiddenException();
    const on = raw === undefined || raw === "" ? date(today()) : date(raw);
    const records = await db.attendance.findMany({
      where: {
        lessonDate: on,
        status: { in: ["ABSENT", "EXCUSED", "LATE"] },
        ...(u.role === "TEACHER" ? { slot: { assignment: { teacherId: u.id } } } : {}),
      },
      select: {
        status: true,
        note: true,
        slot: { select: { startMinute: true, assignment: { select: { subject: { select: { name: true } } } } } },
        enrollment: {
          select: {
            schoolClass: { select: { id: true, name: true, grade: true } },
            student: {
              select: {
                id: true,
                fullName: true,
                guardians: { select: { guardian: { select: { fullName: true, phone: true, relation: true } } } },
              },
            },
          },
        },
      },
    });
    type Row = {
      id: string;
      fullName: string;
      guardians: { fullName: string; phone: string; relation: string }[];
      lessons: { startMinute: number; subject: string; status: string; note: string }[];
    };
    type Group = { id: string; name: string; grade: number; students: Map<string, Row> };
    const absent = new Map<string, Group>(),
      late = new Map<string, Group>();
    for (const r of records) {
      const target = r.status === "LATE" ? late : absent;
      const k = r.enrollment.schoolClass;
      const g = target.get(k.id) ?? { ...k, students: new Map<string, Row>() };
      target.set(k.id, g);
      const s = r.enrollment.student;
      const row = g.students.get(s.id) ?? { id: s.id, fullName: s.fullName, guardians: s.guardians.map((x) => x.guardian), lessons: [] };
      row.lessons.push({ startMinute: r.slot.startMinute, subject: r.slot.assignment.subject.name, status: r.status, note: r.note });
      g.students.set(s.id, row);
    }
    const out = (m: Map<string, Group>) => {
      const classes = [...m.values()]
        .sort((a, b) => a.grade - b.grade || a.name.localeCompare(b.name))
        .map((g) => ({
          id: g.id,
          name: g.name,
          count: g.students.size,
          students: [...g.students.values()]
            .map((s) => ({ ...s, lessons: s.lessons.sort((a, b) => a.startMinute - b.startMinute) }))
            .sort((a, b) => a.fullName.localeCompare(b.fullName)),
        }));
      return { total: classes.reduce((n, c) => n + c.count, 0), classes };
    };
    return { date: on.toISOString().slice(0, 10), absent: out(absent), late: out(late) };
  }
}
