import "reflect-metadata";
import "dotenv/config";
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import express from "express";
import { join } from "node:path";
import type { Request, Response } from "express";
import { PastoralController } from "./pastoral";
import { AttendanceReportController } from "./attendance-report";
import { LearningController } from "./learning";
import { FamilyController } from "./family";
import { RegistryController } from "./registry";
import { AttendanceController } from "./attendance";
import { TimetableController } from "./timetable";
import { TeachingController } from "./teaching";
import { AcademicsController } from "./academics";
import { AccountsController, UsersController } from "./accounts";
import { AuthController } from "./auth";
import { db } from "./database";
import { AchievementsController } from "./achievements";
import { AcademicOperationsController } from "./academic-operations";
import { SchoolController, StudentsController, GuardiansController, CertificatesController } from "./school";
import { GroupsController } from "./groups";
import { JournalController, SeasonalController } from "./journal";
import { AnalyticsController } from "./analytics";
import { FinanceController } from "./finance";
import { RolesController } from "./roles";
import { CabinetController } from "./cabinet";
import { TeacherController } from "./teacher";
import { FilesController, TasksController } from "./tasks";
import { GradesController } from "./grades";
import { NotifyController, startNotifier } from "./notify";
import { IntegrationsController } from "./integrations";
import { current } from "./auth";
import { allowed } from "./permissions";
import { WeatherController } from "./weather";
@Module({
  controllers: [
    SchoolController,
    StudentsController,
    GuardiansController,
    CertificatesController,
    GroupsController,
    JournalController,
    SeasonalController,
    AnalyticsController,
    FinanceController,
    RolesController,
    CabinetController,
    TeacherController,
    FilesController,
    TasksController,
    GradesController,
    NotifyController,
    IntegrationsController,
    AcademicOperationsController,
    AchievementsController,
    PastoralController,
    AttendanceReportController,
    LearningController,
    FamilyController,
    RegistryController,
    AuthController,
    AccountsController,
    UsersController,
    AcademicsController,
    TeachingController,
    TimetableController,
    AttendanceController,
    WeatherController,
  ],
})
class AppModule {}
const attempts = new Map<string, { count: number; until: number }>();
async function main() {
  const app = await NestFactory.create(AppModule);
  // Behind the HTTPS proxy (Caddy on the same host), take the client IP from X-Forwarded-For
  // so login rate limits count each visitor, not the proxy.
  if (process.env.TRUST_PROXY === "1") app.getHttpAdapter().getInstance().set("trust proxy", "loopback, uniquelocal");
  // Optional cross-origin access for the mobile app's web preview (Expo), e.g. CORS_ORIGINS=http://localhost:8081.
  const corsOrigins = (process.env.CORS_ORIGINS || "").split(",").map((o) => o.trim()).filter(Boolean);
  if (corsOrigins.length) app.enableCors({ origin: corsOrigins, methods: ["GET", "POST"], allowedHeaders: ["Authorization", "Content-Type", "x-file-name"] });
  const allowedOrigins = new Set(
    (process.env.APP_ORIGIN || "http://localhost:5173")
      .split(",")
      .map((origin) => origin.trim())
      .filter(Boolean),
  );
  app.use((req: Request, res: Response, next: () => void) => {
    if (
      ["POST", "PUT", "PATCH", "DELETE"].includes(req.method) &&
      // The Telegram worker signs its calls with a token instead of a browser session.
      !req.path.toLowerCase().startsWith("/api/notify/worker/") &&
      // The mobile app sends a Bearer token, never a cookie, so a cross-site page cannot forge its calls.
      !(typeof req.headers.authorization === "string" && req.headers.authorization.startsWith("Bearer ") && !req.headers.cookie) &&
      req.path.toLowerCase().replace(/\/+$/, "") !== "/api/auth/mobile/login" &&
      (!req.headers.origin || !allowedOrigins.has(req.headers.origin))
    ) {
      res.status(403).json({ message: "Origin rejected" });
      return;
    }
    if (
      ["/api/auth/login", "/api/auth/mobile/login", "/api/auth/register"].includes(
        req.path.toLowerCase().replace(/\/+$/, ""),
      )
    ) {
      const now = Date.now();
      for (const [k, v] of attempts) if (v.until <= now) attempts.delete(k);
      const key = req.ip || "local";
      const item = attempts.get(key) || { count: 0, until: now + 60000 };
      if (attempts.size >= 5000 && !attempts.has(key)) {
        res.status(429).json({ message: "Keyinroq urinib ko‘ring" });
        return;
      }
      item.count++;
      attempts.set(key, item);
      if (item.count > 20) {
        res.status(429).json({
          message: "Urinishlar ko‘p. Bir daqiqadan keyin qayta urinib ko‘ring.",
        });
        return;
      }
    }
    next();
  });
  // Role-bound administrators may only reach the API routes their staff role grants (deny by default).
  // Sign-in routes stay open; other accounts are checked by each controller as before.
  app.use(async (req: Request, res: Response, next: (e?: unknown) => void) => {
    // Express matches routes case-insensitively, so compare the lower-cased path.
    const path = req.path.toLowerCase();
    if (!path.startsWith("/api/") || /^\/api\/(auth\/|health\/?$|weather\/?$)/.test(path)) return next();
    let u;
    try {
      u = await current(req);
    } catch {
      return next(); // no session: the controller answers 401 as usual
    }
    if (u.role !== "ADMIN" || !u.staffRoleId) return next();
    if (allowed(u.staffRole?.permissions ?? [], req.method, path)) return next();
    res.status(403).json({ message: "Bu bo‘lim uchun ruxsatingiz yo‘q" });
  });
  // File uploads arrive as the raw request body (task and answer attachments, 30 MB at most;
  // the content itself is screened in file-check.ts).
  app.use("/api/files", express.raw({ type: () => true, limit: "30mb" }));
  const webRoot = process.env.WEB_DIST;
  if (webRoot) {
    app.use(express.static(webRoot, { index: false }));
    app.use((req: Request, res: Response, next: () => void) => {
      if (req.method === "GET" && !/^\/api(?:\/|$)/.test(req.path) && req.accepts("html"))
        res.sendFile(join(webRoot, "index.html"));
      else next();
    });
  }
  await db.$connect();
  await app.listen(Number(process.env.PORT) || 3001, process.env.HOST || "127.0.0.1");
  startNotifier();
}
main().catch(() => {
  console.error("API startup failed. Check database configuration.");
  process.exitCode = 1;
});
