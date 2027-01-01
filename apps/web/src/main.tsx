import { useEffect, useState, type ReactElement } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { Alert, Button, CssBaseline, LinearProgress, Stack, ThemeProvider } from "@mui/material";
import { theme } from "./theme";
import { can, type User } from "./api";
import { AuthPage } from "./AuthPage";
import { AppShell, Logo } from "./AppShell";
import { FamilyHome } from "./Dashboard";
import { AdminHome, FinanceHome } from "./Home";
import { AcademicsPage, AchievementsPage, ComingSoon, PastoralPage } from "./Pages";
import { CertificatesPage, GuardiansPage, PeriodsPage, SubjectsPage } from "./school/Setup";
import { StudentProfilePage, StudentsPage } from "./school/Students";
import { TeachersPage } from "./school/Teachers";
import { AccountsPage } from "./school/Accounts";
import { NoAccess, RolesPage } from "./school/Roles";
import { HomeroomPage, MyLessonsPage, TeacherDashboard, WorkReportPage } from "./school/TeacherWorkspace";
import { CabinetAchievementsPage, CabinetAttendancePage, CabinetHome, CabinetLayout, CabinetPaymentsPage, CabinetTeachersPage, CabinetTimetablePage, DiaryPage, MarksPage } from "./school/Cabinet";
import { canOpen, navFor } from "./nav";
import { CashPage, TransactionsPage } from "./school/Finance";
import { ContractsPage, DebtorsPage } from "./school/Billing";
import { AdjustmentsPage, PayrollPage } from "./school/Payroll";
import { CashflowPage, ProfitLossPage } from "./school/FinanceReports";
import { JournalIndexPage, JournalPage } from "./school/Journal";
import { SchedulePage } from "./school/Schedule";
import { SeasonalPage } from "./school/Seasonal";
import { ChecklistPage } from "./school/Checklist";
import { ClassesPage } from "./school/Classes";
import { TasksPage, CabinetTasksPage } from "./school/Tasks";
import { CabinetReportCardPage, ConductPage, FinalGradesPage, GradeRulePage, ReportCardsPage } from "./school/Grades";
import { NotificationsPage } from "./school/Notifications";
import { IntegrationsPage } from "./school/Integrations";
import { CabinetGamePage, GameAdminPage } from "./school/Game";
import { AuctionScreen, CabinetAuctionPage } from "./school/Auction";
import { CabinetCoinsPage, GamificationPage, GiveCoinsPage } from "./school/Coins";
import { AttendanceAnalyticsPage, ClassRatingPage, MarkAnalyticsPage, PerformancePage, TeacherWorkPage } from "./school/Analytics";

function Splash() {
  return (
    <Stack sx={{ minHeight: "100vh" }} alignItems="center" justifyContent="center" gap={3}>
      <Logo size={28} />
      <LinearProgress sx={{ width: 160 }} aria-label="Yuklanmoqda" />
    </Stack>
  );
}

type Gate = (path: string, el: ReactElement) => ReactElement;

function FinanceRoutes(gate: Gate) {
  return (
    <>
      <Route path="moliya/kassa" element={gate("moliya/kassa", <CashPage />)} />
      <Route path="moliya/tranzaksiyalar" element={gate("moliya/tranzaksiyalar", <TransactionsPage />)} />
      <Route path="moliya/qarzdorlar" element={gate("moliya/qarzdorlar", <DebtorsPage />)} />
      <Route path="moliya/ish-haqi" element={gate("moliya/ish-haqi", <PayrollPage />)} />
      <Route path="moliya/bonus-jarima" element={gate("moliya/bonus-jarima", <AdjustmentsPage />)} />
      <Route path="moliya/hisobotlar" element={gate("moliya/hisobotlar", <ProfitLossPage />)} />
      <Route path="moliya/pul-oqimi" element={gate("moliya/pul-oqimi", <CashflowPage />)} />
      <Route path="oquv/shartnomalar" element={gate("oquv/shartnomalar", <ContractsPage />)} />
    </>
  );
}

/** First page a role-limited administrator may open (their home when the dashboard is not in their role). */
function firstPage(user: User) {
  for (const item of navFor(user)) {
    const to = item.to ?? item.children?.find((c) => !c.soon)?.to;
    if (to) return to;
  }
  return null;
}

function StaffRoutes({ user }: { user: User }) {
  const admin = user.role === "ADMIN";
  // Pages outside a staff role render a "no access" notice; the API refuses the data as well.
  const gate: Gate = (path, el) => (canOpen(user, "/portal/" + path) ? el : <NoAccess />);
  const home = admin && !can(user, "dashboard.view") ? firstPage(user) : undefined;
  // The finance role (hisobchi) sees only money pages.
  if (user.role === "FINANCE")
    return (
      <>
        <Route index element={<FinanceHome user={user} />} />
        {FinanceRoutes(gate)}
        <Route path="*" element={<Navigate to="/portal/moliya/kassa" replace />} />
      </>
    );
  return (
    <>
      <Route index element={home !== undefined ? (home ? <Navigate to={home} replace /> : <NoAccess />) : admin ? <AdminHome user={user} /> : <TeacherDashboard user={user} />} />
      <Route path="manaviy" element={gate("manaviy", <PastoralPage user={user} />)} />
      <Route path="yutuqlar" element={gate("yutuqlar", <AchievementsPage user={user} />)} />
      <Route path="jurnal" element={gate("jurnal", <JournalIndexPage />)} />
      <Route path="jurnal/:assignmentId" element={gate("jurnal/x", <JournalPage />)} />
      <Route path="dars-jadvali" element={gate("dars-jadvali", <SchedulePage admin={admin} />)} />
      <Route path="imtihonlar/mavsumiy" element={gate("imtihonlar/mavsumiy", <SeasonalPage />)} />
      {admin ? (
        <>
          <Route path="oquv/sinflar" element={gate("oquv/sinflar", <ClassesPage />)} />
          <Route path="oquv/sinflar/tarkib" element={gate("oquv/sinflar/tarkib", <AcademicsPage view="classes" />)} />
          <Route path="oquv/fanlar" element={gate("oquv/fanlar", <SubjectsPage />)} />
          <Route path="sozlamalar/dars-soatlari" element={gate("sozlamalar/dars-soatlari", <PeriodsPage />)} />
          <Route path="sozlamalar/choraklar" element={gate("sozlamalar/choraklar", <AcademicsPage view="terms" />)} />
          <Route path="oquv/cheklist" element={gate("oquv/cheklist", <ChecklistPage />)} />
          <Route path="oquv/topshiriqlar" element={gate("oquv/topshiriqlar", <TasksPage teacher={false} />)} />
          <Route path="oquv/chorak-baholari" element={gate("oquv/chorak-baholari", <FinalGradesPage teacher={false} />)} />
          <Route path="oquv/xulq" element={gate("oquv/xulq", <ConductPage user={user} />)} />
          <Route path="oquv/tabel" element={gate("oquv/tabel", <ReportCardsPage user={user} />)} />
          <Route path="sozlamalar/baholash-qoidasi" element={gate("sozlamalar/baholash-qoidasi", <GradeRulePage />)} />
          <Route path="sozlamalar/xabarnomalar" element={gate("sozlamalar/xabarnomalar", <NotificationsPage />)} />
          <Route path="sozlamalar/integratsiyalar" element={gate("sozlamalar/integratsiyalar", <IntegrationsPage />)} />
          <Route path="oquv/oquvchilar" element={gate("oquv/oquvchilar", <StudentsPage />)} />
          <Route path="oquv/oquvchilar/:id" element={gate("oquv/oquvchilar/:id", <StudentProfilePage />)} />
          <Route path="oquv/arxiv" element={gate("oquv/arxiv", <StudentsPage archived />)} />
          <Route path="oquv/ota-onalar" element={gate("oquv/ota-onalar", <GuardiansPage />)} />
          <Route path="oquv/sertifikatlar" element={gate("oquv/sertifikatlar", <CertificatesPage />)} />
          <Route path="oquv/baholar-tahlili" element={gate("oquv/baholar-tahlili", <MarkAnalyticsPage />)} />
          <Route path="oquv/oqituvchilar" element={gate("oquv/oqituvchilar", <TeachersPage />)} />
          <Route path="oquv/davomat" element={gate("oquv/davomat", <AcademicsPage view="attendance" />)} />
          <Route path="analitika/ozlashtirish" element={gate("analitika/ozlashtirish", <PerformancePage />)} />
          <Route path="analitika/reyting" element={gate("analitika/reyting", <ClassRatingPage />)} />
          <Route path="analitika/davomat" element={gate("analitika/davomat", <AttendanceAnalyticsPage />)} />
          <Route path="analitika/oqituvchi" element={gate("analitika/oqituvchi", <TeacherWorkPage />)} />
          <Route path="boshqaruv/akkauntlar" element={gate("boshqaruv/akkauntlar", <AccountsPage user={user} />)} />
          <Route path="boshqaruv/rollar" element={gate("boshqaruv/rollar", <RolesPage />)} />
          <Route path="coin/gemifikatsiya" element={gate("coin/gemifikatsiya", <GamificationPage user={user} />)} />
          <Route path="coin/nis-game" element={gate("coin/nis-game", <GameAdminPage user={user} />)} />
          {FinanceRoutes(gate)}
        </>
      ) : (
        <>
          <Route path="coin" element={<GiveCoinsPage />} />
          <Route path="darslarim" element={<MyLessonsPage />} />
          <Route path="mening-sinfim" element={<HomeroomPage />} />
          <Route path="ish-hisobotim" element={<WorkReportPage />} />
          <Route path="topshiriqlar" element={<TasksPage teacher />} />
          <Route path="chorak-baholari" element={<FinalGradesPage teacher />} />
          <Route path="xulq" element={<ConductPage user={user} />} />
          <Route path="tabel" element={<ReportCardsPage user={user} />} />
          <Route path="ozlashtirish" element={gate("ozlashtirish", <PerformancePage />)} />
        </>
      )}
      <Route path="*" element={<ComingSoon user={user} />} />
    </>
  );
}

/** Parent and student cabinet: every page works on the child picked in the layout. */
function FamilyRoutes({ user }: { user: User }) {
  return (
    <>
      <Route element={<CabinetLayout user={user} />}>
        <Route index element={<CabinetHome user={user} />} />
        <Route path="kundalik" element={<DiaryPage />} />
        <Route path="coin" element={<CabinetCoinsPage />} />
        <Route path="auksion" element={<CabinetAuctionPage />} />
        {user.role === "STUDENT" && <Route path="oyin" element={<CabinetGamePage />} />}
        <Route path="baholar" element={<MarksPage />} />
        <Route path="topshiriqlar" element={<CabinetTasksPage />} />
        <Route path="tabel" element={<CabinetReportCardPage />} />
        <Route path="davomat" element={<CabinetAttendancePage />} />
        <Route path="dars-jadvali" element={<CabinetTimetablePage />} />
        <Route path="yutuqlar" element={<CabinetAchievementsPage />} />
        <Route path="oqituvchilar" element={<CabinetTeachersPage />} />
        {user.role === "PARENT" && <Route path="tolovlar" element={<CabinetPaymentsPage />} />}
      </Route>
      <Route path="*" element={<Navigate to="/portal" replace />} />
    </>
  );
}

function App() {
  const [user, setUser] = useState<User | null>(null),
    [loading, setLoading] = useState(true),
    [failed, setFailed] = useState(false);
  useEffect(() => {
    fetch("/api/auth/me")
      .then(async (r) => {
        if (r.ok) setUser(await r.json());
        else if (r.status !== 401) setFailed(true);
      })
      .catch(() => setFailed(true))
      .finally(() => setLoading(false));
  }, []);
  if (loading) return <Splash />;
  if (failed)
    return (
      <Stack sx={{ minHeight: "100vh", p: 3 }} alignItems="center" justifyContent="center" gap={2}>
        <Logo />
        <Alert severity="error" sx={{ maxWidth: 420 }}>
          Serverga ulanib bo‘lmadi. Internet yoki server holatini tekshiring.
        </Alert>
        <Button variant="contained" onClick={() => location.reload()}>
          Qayta urinish
        </Button>
      </Stack>
    );
  const staff = user && ["ADMIN", "TEACHER", "FINANCE"].includes(user.role);
  const family = !!user && ["PARENT", "STUDENT"].includes(user.role) && user.approved;
  return (
    <Routes>
      <Route path="/login" element={user ? <Navigate to="/portal" replace /> : <AuthPage onLogin={setUser} />} />
      {user && staff && (
        <Route path="/portal" element={<AppShell user={user} onLogout={() => setUser(null)} />}>
          {StaffRoutes({ user })}
        </Route>
      )}
      {user && family && (
        <Route path="/portal" element={<AppShell user={user} onLogout={() => setUser(null)} />}>
          {FamilyRoutes({ user })}
        </Route>
      )}
      {/* Accounts not yet approved by the school only see their review status. */}
      {user && !staff && !family && <Route path="/portal" element={<FamilyHome user={user} onLogout={() => setUser(null)} />} />}
      {user && !staff && !family && <Route path="/portal/*" element={<Navigate to="/portal" replace />} />}
      {user?.role === "ADMIN" && can(user, "coins.view") && <Route path="/ekran/auksion/:id" element={<AuctionScreen />} />}
      <Route path="*" element={<Navigate to={user ? "/portal" : "/login"} replace />} />
    </Routes>
  );
}

createRoot(document.getElementById("root")!).render(
  <ThemeProvider theme={theme}>
    <CssBaseline />
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </ThemeProvider>,
);
