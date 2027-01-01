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
import { CoinsController, startCoins } from "./coins";
import { AuctionController } from "./auction";
import { HomeController } from "./home";
import { GameBattleController, GameController, GameRulesController } from "./game";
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
    CoinsController,
    AuctionController,
    GameController, GameBattleController,
    GameRulesController,
    HomeController,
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
  // Sign-in routes and the own home page layout stay open; other accounts are checked by each controller as before.
  app.use(async (req: Request, res: Response, next: (e?: unknown) => void) => {
    // Express matches routes case-insensitively, so compare the lower-cased path.
    const path = req.path.toLowerCase();
    if (!path.startsWith("/api/") || /^\/api\/(auth\/|health\/?$|weather\/?$|home\/?$)/.test(path)) return next();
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
  // NIS GAME: one static page used by the dashboard, the mobile web app and phones, so it is served on every host.
  if (webRoot) {
    app.use("/game", (_req: Request, res: Response, next: () => void) => {
      res.setHeader(
        "Content-Security-Policy",
        "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
      );
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.setHeader("Referrer-Policy", "no-referrer");
      res.setHeader("Cache-Control", "no-cache");
      next();
    });
    app.use("/game", express.static(join(webRoot, "game")));
  }
  // The mobile app's web build (Expo export) on its own host, e.g. app.cybertron.uz: iPhone users open it in
  // the browser, and its /api calls stay on the same site. Every other host gets the web dashboard below.
  const mobileRoot = process.env.MOBILE_WEB_DIST;
  const mobileHosts = new Set((process.env.MOBILE_HOSTS || "").split(",").map((h) => h.trim().toLowerCase()).filter(Boolean));
  if (mobileRoot && mobileHosts.size) {
    const serveMobile = express.static(mobileRoot, {
      index: false,
      setHeaders: (res, path) => {
        // Hashed bundles never change; anything else is checked on every visit.
        res.setHeader("Cache-Control", /[\\/]_expo[\\/]static[\\/]/.test(path) ? "public, max-age=31536000, immutable" : "no-cache");
      },
    });
    app.use((req: Request, res: Response, next: (e?: unknown) => void) => {
      if (!mobileHosts.has(req.hostname.toLowerCase()) || /^\/api(?:\/|$)/.test(req.path)) return next();
      // The sign-in token lives in the browser's storage here, so scripts may come only from this site.
      res.setHeader(
        "Content-Security-Policy",
        "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'",
      );
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
      serveMobile(req, res, () => {
        if (req.method !== "GET" && req.method !== "HEAD") return next();
        res.setHeader("Cache-Control", "no-cache");
        res.sendFile(join(mobileRoot, "index.html"), (e) => {
          if (e && !res.headersSent) res.status(503).type("text/plain").send("Mobil ilova hali o‘rnatilmagan");
        });
      });
    });
  }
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
  startCoins();
}
main().catch(() => {
  console.error("API startup failed. Check database configuration.");
  process.exitCode = 1;
});
