/**
 * Teacher workspace: today's lessons with attendance and journal status, my lessons,
 * homeroom class and the monthly work report.
 */
import { useMemo, useState } from "react";
import { Link as RouterLink } from "react-router-dom";
import { Alert, Box, Button, Chip, IconButton, LinearProgress, Skeleton, Stack, Tab, Tabs, TextField, Tooltip, Typography } from "@mui/material";
import ChevronLeftRounded from "@mui/icons-material/ChevronLeftRounded";
import ChevronRightRounded from "@mui/icons-material/ChevronRightRounded";
import AssignmentOutlined from "@mui/icons-material/AssignmentOutlined";
import PaidOutlined from "@mui/icons-material/PaidOutlined";
import HowToRegOutlined from "@mui/icons-material/HowToRegOutlined";
import MenuBookOutlined from "@mui/icons-material/MenuBookOutlined";
import ScheduleOutlined from "@mui/icons-material/ScheduleOutlined";
import ClassOutlined from "@mui/icons-material/ClassOutlined";
import EditNoteOutlined from "@mui/icons-material/EditNoteOutlined";
import GroupsOutlined from "@mui/icons-material/GroupsOutlined";
import PhoneOutlined from "@mui/icons-material/PhoneOutlined";
import PaymentsOutlined from "@mui/icons-material/PaymentsOutlined";
import TaskAltOutlined from "@mui/icons-material/TaskAltOutlined";
import ArrowForwardRounded from "@mui/icons-material/ArrowForwardRounded";
import { type User } from "../api";
import { DataTable, ColorDot, formatPhone, hhmm, RELATIONS, scoreTint, SearchField, todayIso, useLoad, WEEKDAYS_SHORT } from "../kit";
import { EmptyState, NameAvatar, PageHeader, Section, StatCard, StatusPill, uzDate } from "../ui";
import { tints, tokens } from "../theme";
import { AttendanceDialog } from "../QuickAttendance";
import { HomeBoard, HomeData, linkWidgets, useHome, type Widget } from "../HomeBoard";
import { greeting, Lines, ListCard, Stat } from "../homeParts";
import { AbsenceBoard } from "./AbsenceBoard";
import { MonthStepper, monthName, som, thisMonthKey } from "./Finance";

type Subject = { id?: string; name: string; color: string };
const addDays = (iso: string, n: number) => new Date(Date.parse(iso + "T00:00:00Z") + n * 86400000).toISOString().slice(0, 10);
const firstName = (n: string) => n.split(/\s+/)[1] || n.split(/\s+/)[0] || n;
const SubjectLabel = ({ s, extra }: { s: Subject; extra?: string }) => (
  <Stack direction="row" alignItems="center" gap={1} sx={{ minWidth: 0 }}>
    <ColorDot color={s.color} />
    <Typography fontWeight={600} noWrap>{s.name}</Typography>
    {extra && <Typography color="text.secondary" noWrap>· {extra}</Typography>}
  </Stack>
);

/* ───────────── home ───────────── */
type TodayItem = {
  slotId: string;
  assignmentId: string;
  startMinute: number;
  endMinute: number;
  room: string | null;
  schoolClass: string;
  group: string | null;
  subject: Subject;
  students: number;
  attendanceMarked: number;
  topic: string | null;
  homework: string | null;
  marks: number;
};
type TodayData = {
  date: string;
  items: TodayItem[];
  debt: { date: string; slotId: string; assignmentId: string; startMinute: number; schoolClass: string; subject: Subject }[];
  totals: { assignments: number; classes: number; weeklyLessons: number; homerooms: number };
};

const useToday = (on: string) => useHome<TodayData>(`teacher/today?on=${on}`);

function LessonsStat({ on }: { on: string }) {
  const t = useToday(on);
  return <Stat from={t} icon={<ScheduleOutlined />} label={on === todayIso() ? "Bugungi darslar" : "Darslar"} value={t.data?.items.length ?? 0} hint={`Haftasiga ${t.data?.totals.weeklyLessons ?? 0} ta dars`} />;
}
function UnmarkedStat({ on }: { on: string }) {
  const t = useToday(on);
  const n = (t.data?.items ?? []).filter((i) => i.students && i.attendanceMarked < i.students).length;
  return <Stat from={t} icon={<HowToRegOutlined />} label="Davomat belgilanmagan" tint={n ? "orange" : "green"} value={n} hint={n ? "Dars boshida belgilang" : "Hammasi belgilangan"} />;
}
function DebtStat({ on }: { on: string }) {
  const t = useToday(on);
  return <Stat from={t} icon={<EditNoteOutlined />} label="Jurnal qarzi (hafta)" tint={t.data?.debt.length ? "red" : "green"} value={t.data?.debt.length ?? 0} hint="Mavzu yozilmagan o‘tgan darslar" />;
}
function ClassesStat({ on }: { on: string }) {
  const t = useToday(on);
  return <Stat from={t} icon={<ClassOutlined />} label="Sinflarim" tint="violet" value={t.data?.totals.classes ?? 0} hint={`${t.data?.totals.assignments ?? 0} ta fan biriktirilgan`} to="/portal/darslarim" />;
}
function LessonsWidget({ on }: { on: string }) {
  const today = todayIso();
  const [attendance, setAttendance] = useState<TodayItem | null>(null);
  const { data, error, loading, reload } = useToday(on);
  const items = data?.items ?? [];
  const noTopic = items.filter((i) => !i.topic).length;
  const now = new Date().toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Tashkent" });
  const nowMin = Number(now.slice(0, 2)) * 60 + Number(now.slice(3, 5));
  return (
    <Box>
      <Section title={on === today ? "Bugungi darslar" : "Darslar"} subtitle={noTopic && items.length ? `${noTopic} ta darsda mavzu hali yozilmagan` : undefined} padded={false} sx={{ height: "100%" }}>
        {error && <Alert severity="error" sx={{ m: 2 }}>{error}</Alert>}
        {loading && !data ? (
          <Stack gap={1} sx={{ p: 2 }}>{[0, 1, 2].map((i) => <Skeleton key={i} variant="rounded" height={64} />)}</Stack>
        ) : items.length ? (
          items.map((i) => {
            const live = on === today && nowMin >= i.startMinute && nowMin < i.endMinute;
            const marked = i.students > 0 && i.attendanceMarked >= i.students;
            return (
              <Stack
                key={i.slotId}
                direction={{ xs: "column", sm: "row" }}
                gap={{ xs: 1.25, sm: 2 }}
                alignItems={{ sm: "center" }}
                sx={{ px: 2.5, py: 1.75, borderTop: `1px solid ${tokens.border}`, "&:first-of-type": { borderTop: 0 }, bgcolor: live ? tokens.primarySoft : undefined }}
              >
                <Box sx={{ width: 64, flexShrink: 0 }}>
                  <Typography fontWeight={700} sx={{ fontVariantNumeric: "tabular-nums" }}>{hhmm(i.startMinute)}</Typography>
                  <Typography variant="caption" color="text.secondary" sx={{ fontVariantNumeric: "tabular-nums" }}>{hhmm(i.endMinute)}</Typography>
                </Box>
                <Box sx={{ flex: 1, minWidth: 0 }}>
                  <Stack direction="row" alignItems="center" gap={1}>
                    <SubjectLabel s={i.subject} extra={`${i.schoolClass}${i.group ? ` · ${i.group}` : ""}`} />
                    {live && <StatusPill label="Hozir" tint="blue" />}
                  </Stack>
                  <Typography variant="body2" color={i.topic ? "text.primary" : "text.secondary"} noWrap>
                    {i.topic ? `Mavzu: ${i.topic}` : "Mavzu yozilmagan"}
                  </Typography>
                  <Stack direction="row" gap={0.75} sx={{ mt: 0.75 }} flexWrap="wrap">
                    <StatusPill label={`Davomat ${i.attendanceMarked}/${i.students}`} tint={marked ? "green" : i.attendanceMarked ? "orange" : "slate"} />
                    <StatusPill label={`${i.marks} baho`} tint={i.marks ? "blue" : "slate"} />
                    {i.homework && <StatusPill label="Uy vazifasi berilgan" tint="violet" />}
                    {i.room && <StatusPill label={`${i.room}-xona`} tint="slate" />}
                  </Stack>
                </Box>
                <Stack direction="row" gap={1} sx={{ flexShrink: 0 }}>
                  <Button variant={marked ? "outlined" : "contained"} size="small" startIcon={<HowToRegOutlined />} onClick={() => setAttendance(i)} sx={{ minHeight: 40 }}>
                    Davomat
                  </Button>
                  <Button variant="outlined" size="small" startIcon={<MenuBookOutlined />} component={RouterLink} to={`/portal/jurnal/${i.assignmentId}`} sx={{ minHeight: 40 }}>
                    Jurnal
                  </Button>
                </Stack>
              </Stack>
            );
          })
        ) : (
          <EmptyState compact title="Bu kunda darsingiz yo‘q" description="Boshqa kunni tanlang yoki dars jadvalini ko‘ring." />
        )}
      </Section>
      <AttendanceDialog
        open={!!attendance}
        slotId={attendance?.slotId ?? ""}
        date={on}
        startMinute={attendance?.startMinute}
        title={attendance ? `Davomat · ${attendance.subject.name} · ${attendance.schoolClass}` : "Davomat"}
        subtitle={attendance ? `${uzDate(on, { weekday: true })} · ${hhmm(attendance.startMinute)}–${hhmm(attendance.endMinute)}` : undefined}
        onClose={(saved) => {
          setAttendance(null);
          if (saved) void reload();
        }}
      />
    </Box>
  );
}
function DebtWidget({ on }: { on: string }) {
  const { data, loading } = useToday(on);
  return (
    <Section title="Jurnal qarzi" subtitle="Shu haftadagi mavzusi yozilmagan darslar">
      {data?.debt.length ? (
        <Stack>
          {data.debt.map((d) => (
            <Stack key={d.slotId + d.date} direction="row" alignItems="center" gap={1.5} sx={{ py: 1, "& + &": { borderTop: `1px solid ${tokens.border}` } }}>
              <Box sx={{ width: 78, flexShrink: 0 }}>
                <Typography variant="body2" fontWeight={600}>{uzDate(d.date)}</Typography>
                <Typography variant="caption" color="text.secondary">{hhmm(d.startMinute)}</Typography>
              </Box>
              <Box sx={{ flex: 1, minWidth: 0 }}><SubjectLabel s={d.subject} extra={d.schoolClass} /></Box>
              <IconButton aria-label="Jurnalni ochish" component={RouterLink} to={`/portal/jurnal/${d.assignmentId}`}><ArrowForwardRounded /></IconButton>
            </Stack>
          ))}
        </Stack>
      ) : (
        <EmptyState compact icon={<TaskAltOutlined />} title={loading ? "Yuklanmoqda…" : "Qarz yo‘q"} description={loading ? undefined : "Bu haftaning barcha darslari to‘ldirilgan."} />
      )}
    </Section>
  );
}
type Waiting = { id: string; title: string; dueOn: string; assignment: { schoolClass: { name: string }; subject: { name: string } }; counts: { waiting: number } };
const useTasks = () => useHome<{ items: Waiting[] }>("tasks");
function AnswersStat() {
  const t = useTasks();
  const n = (t.data?.items ?? []).reduce((s, i) => s + i.counts.waiting, 0);
  return <Stat from={t} icon={<AssignmentOutlined />} label="Tekshirilmagan javoblar" tint={n ? "orange" : "green"} value={n} to="/portal/topshiriqlar" />;
}
function AnswersWidget() {
  const t = useTasks();
  return <ListCard title="Tekshirish kerak" to="/portal/topshiriqlar" more="Topshiriqlar" from={t} items={t.data?.items.filter((i) => i.counts.waiting).slice(0, 6)} empty="Hammasi tekshirilgan" rowKey={(i) => i.id} row={(i) => <><Lines top={i.title} bottom={`${i.assignment.subject.name} · ${i.assignment.schoolClass.name}`} /><StatusPill label={`${i.counts.waiting} ta javob`} tint="orange" /></>} />;
}
function CoinStat() {
  const c = useHome<{ limit: number; used: number }>("coins/teacher");
  return <Stat from={c} icon={<PaidOutlined />} label="Shu oy qolgan coin limiti" tint="orange" value={c.data ? Math.max(0, c.data.limit - c.data.used) : 0} hint={`${c.data?.limit ?? 0} tadan`} to="/portal/coin" />;
}
function MonthStat() {
  const w = useHome<WorkData>("teacher/work");
  return <Stat from={w} icon={<TaskAltOutlined />} label="Shu oy o‘tilgan darslar" tint="teal" value={w.data?.totals.held ?? 0} hint={`Rejada ${w.data?.totals.scheduled ?? 0} ta`} to="/portal/ish-hisobotim" />;
}

function TeacherBoard({ user }: { user: User }) {
  const today = todayIso();
  const [on, setOn] = useState(today);
  const mine = "Darslarim";
  const widgets: Widget[] = [
    { id: "lessons-count", title: "Darslar soni", icon: <ScheduleOutlined />, tint: "blue", group: mine, size: "s", node: <LessonsStat on={on} /> },
    { id: "unmarked", title: "Davomat belgilanmagan", icon: <HowToRegOutlined />, tint: "orange", group: mine, size: "s", node: <UnmarkedStat on={on} /> },
    { id: "journal-debt", title: "Jurnal qarzi soni", icon: <EditNoteOutlined />, tint: "red", group: mine, size: "s", node: <DebtStat on={on} /> },
    { id: "my-classes", title: "Sinflarim", icon: <ClassOutlined />, tint: "violet", group: mine, size: "s", node: <ClassesStat on={on} /> },
    { id: "answers", title: "Tekshirilmagan javoblar", icon: <AssignmentOutlined />, tint: "orange", group: mine, size: "s", node: <AnswersStat /> },
    { id: "month-lessons", title: "Shu oy o‘tilgan darslar", icon: <TaskAltOutlined />, tint: "teal", group: mine, size: "s", node: <MonthStat /> },
    { id: "coin-limit", title: "Qolgan coin limiti", icon: <PaidOutlined />, tint: "orange", group: mine, size: "s", node: <CoinStat /> },
    { id: "lessons", title: "Bugungi darslar", icon: <ScheduleOutlined />, tint: "blue", group: mine, size: "l", node: <LessonsWidget on={on} /> },
    { id: "journal-debt-list", title: "Jurnal qarzi", icon: <EditNoteOutlined />, tint: "red", group: mine, size: "m", node: <DebtWidget on={on} /> },
    { id: "answers-list", title: "Tekshirish kerak", icon: <AssignmentOutlined />, tint: "orange", group: mine, size: "m", node: <AnswersWidget /> },
    { id: "absence-board", title: "Darslarimga kelmaganlar", icon: <HowToRegOutlined />, tint: "red", group: mine, size: "l", node: <AbsenceBoard /> },
    ...linkWidgets(user),
  ];
  return (
    <HomeBoard
      user={user}
      title={`${greeting()}, ${firstName(user.name)}`}
      actions={
        <Stack direction="row" alignItems="center" gap={0.5}>
          <IconButton aria-label="Oldingi kun" onClick={() => setOn(addDays(on, -1))}><ChevronLeftRounded /></IconButton>
          <TextField type="date" size="small" value={on} onChange={(e) => e.target.value && setOn(e.target.value)} slotProps={{ htmlInput: { "aria-label": "Sana" } }} sx={{ width: 160 }} />
          <IconButton aria-label="Keyingi kun" onClick={() => setOn(addDays(on, 1))}><ChevronRightRounded /></IconButton>
          {on !== today && <Button size="small" onClick={() => setOn(today)}>Bugun</Button>}
        </Stack>
      }
      widgets={widgets}
      defaults={["lessons-count", "unmarked", "journal-debt", "my-classes", "lessons", "journal-debt-list", "answers-list"]}
    />
  );
}
export const TeacherDashboard = ({ user }: { user: User }) => <HomeData><TeacherBoard user={user} /></HomeData>;

/* ───────────── my lessons ───────────── */
type AssignmentCard = {
  id: string;
  schoolClass: { id: string; name: string; grade: number };
  subject: Subject;
  group: string | null;
  students: number;
  slots: { id: string; weekday: number; startMinute: number; endMinute: number; room: string | null }[];
  lessons: number;
  withTopic: number;
  marks: number;
  average: number | null;
};
export function MyLessonsPage() {
  const { data, error, loading } = useLoad<{ maxMark: number; items: AssignmentCard[] }>("teacher/assignments");
  const items = data?.items ?? [];
  return (
    <Box>
      <PageHeader title="Mening darslarim" />
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      {loading && !data ? (
        <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", md: "repeat(2, 1fr)", xl: "repeat(3, 1fr)" }, gap: 2 }}>{[0, 1, 2].map((i) => <Skeleton key={i} variant="rounded" height={210} />)}</Box>
      ) : items.length ? (
        <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", md: "repeat(2, minmax(0,1fr))", xl: "repeat(3, minmax(0,1fr))" }, gap: 2 }}>
          {items.map((a) => {
            const fill = a.lessons ? Math.round((a.withTopic / a.lessons) * 100) : null;
            return (
              <Section key={a.id}>
                <Stack gap={1.5}>
                  <Stack direction="row" alignItems="flex-start" gap={1.5}>
                    <Box sx={{ width: 44, height: 44, borderRadius: 2, flexShrink: 0, display: "grid", placeItems: "center", bgcolor: a.subject.color + "1F", color: a.subject.color, fontWeight: 800, fontSize: 15 }}>
                      {a.schoolClass.name.split("-")[0]}
                    </Box>
                    <Box sx={{ minWidth: 0, flex: 1 }}>
                      <Typography variant="h6" component="h2" noWrap>{a.subject.name}</Typography>
                      <Typography variant="body2" color="text.secondary" noWrap>{a.schoolClass.name} sinf{a.group ? ` · ${a.group}` : ""} · {a.students} o‘quvchi</Typography>
                    </Box>
                  </Stack>
                  <Stack direction="row" gap={0.5} flexWrap="wrap">
                    {a.slots.length ? a.slots.map((s) => (
                      <Tooltip key={s.id} title={s.room ? `${s.room}-xona` : ""}>
                        <Chip size="small" variant="outlined" label={`${WEEKDAYS_SHORT[s.weekday - 1]} ${hhmm(s.startMinute)}`} sx={{ fontVariantNumeric: "tabular-nums" }} />
                      </Tooltip>
                    )) : <Typography variant="caption" color="text.secondary">Jadvalga qo‘yilmagan</Typography>}
                  </Stack>
                  <Box sx={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 1, py: 1.25, borderTop: `1px solid ${tokens.border}`, borderBottom: `1px solid ${tokens.border}` }}>
                    {[
                      ["O‘tilgan", a.lessons, tokens.fg],
                      ["Baholar", a.marks, tokens.fg],
                      ["O‘rtacha", a.average !== null ? a.average.toFixed(1) : "—", a.average !== null ? tints[scoreTint((a.average / (data!.maxMark || 5)) * 100)].fg : tokens.muted],
                    ].map(([k, v, c]) => (
                      <Box key={k as string} sx={{ textAlign: "center" }}>
                        <Typography sx={{ fontWeight: 700, fontSize: 18, color: c as string, fontVariantNumeric: "tabular-nums" }}>{v}</Typography>
                        <Typography variant="caption" color="text.secondary">{k}</Typography>
                      </Box>
                    ))}
                  </Box>
                  <Box>
                    <Stack direction="row" justifyContent="space-between"><Typography variant="caption" color="text.secondary">Mavzu yozilgan darslar</Typography><Typography variant="caption" fontWeight={700}>{fill === null ? "—" : `${fill}%`}</Typography></Stack>
                    <LinearProgress variant="determinate" value={fill ?? 0} color={fill === null || fill >= 90 ? "success" : "warning"} sx={{ mt: 0.5, height: 6, borderRadius: 3 }} aria-label="Mavzu yozilgan darslar ulushi" />
                  </Box>
                  <Button variant="contained" startIcon={<MenuBookOutlined />} component={RouterLink} to={`/portal/jurnal/${a.id}`}>Jurnalni ochish</Button>
                </Stack>
              </Section>
            );
          })}
        </Box>
      ) : (
        <Section><EmptyState title="Sizga hali dars biriktirilmagan" description="Administrator O‘quv bo‘limi → O‘qituvchilar sahifasida sinf va fan biriktiradi." /></Section>
      )}
    </Box>
  );
}

/* ───────────── homeroom ───────────── */
type HomeroomStudent = {
  id: string;
  code: string;
  fullName: string;
  gender: string | null;
  birthDate: string | null;
  guardians: { fullName: string; phone: string; relation: string }[];
  today: { absent: number; late: number; excused: number; marked: number };
  month: { total: number; rate: number | null; absent: number };
  average: number | null;
  marks: number;
};
type HomeroomData = { schoolClass: { id: string; name: string; grade: number; year: string; room: string | null }; maxMark: number; lessonsToday: number; students: HomeroomStudent[] };

export function HomeroomPage() {
  const classes = useLoad<{ id: string; name: string; year: { name: string } }[]>("teacher/homeroom");
  const [picked, setPicked] = useState("");
  const classId = picked || classes.data?.[0]?.id || "";
  const { data, error, loading } = useLoad<HomeroomData>(classId ? `teacher/homeroom/class?classId=${classId}` : null);
  const [q, setQ] = useState("");
  const rows = useMemo(() => (data?.students ?? []).filter((s) => s.fullName.toLowerCase().includes(q.trim().toLowerCase())), [data, q]);
  const s = data?.students ?? [];
  const absentToday = s.filter((x) => x.today.absent || x.today.excused).length;
  const rated = s.filter((x) => x.month.rate !== null);
  const monthRate = rated.length ? Math.round(rated.reduce((n, x) => n + x.month.rate!, 0) / rated.length) : null;
  const avgs = s.filter((x) => x.average !== null);
  const classAvg = avgs.length ? avgs.reduce((n, x) => n + x.average!, 0) / avgs.length : null;
  const max = data?.maxMark ?? 5;
  if (classes.data && !classes.data.length)
    return (
      <Box>
        <PageHeader title="Mening sinfim" />
        <Section><EmptyState icon={<GroupsOutlined />} title="Siz sinf rahbari emassiz" description="Sinf rahbarligi administrator tomonidan Sinflar sahifasida belgilanadi." /></Section>
      </Box>
    );
  return (
    <Box>
      <PageHeader
        title={data ? `Mening sinfim · ${data.schoolClass.name}` : "Mening sinfim"}
        description={data ? `${data.schoolClass.year}${data.schoolClass.room ? ` · ${data.schoolClass.room}-xona` : ""} · ${s.length} o‘quvchi` : "Sinf rahbari sifatida o‘quvchilar holati va ota-onalar bilan aloqa."}
      />
      {classes.data && classes.data.length > 1 && (
        <Tabs value={classId} onChange={(_, v) => setPicked(v)} sx={{ mb: 2, borderBottom: `1px solid ${tokens.border}` }}>
          {classes.data.map((c) => <Tab key={c.id} value={c.id} label={c.name} />)}
        </Tabs>
      )}
      {(error || classes.error) && <Alert severity="error" sx={{ mb: 2 }}>{error || classes.error}</Alert>}
      <Box sx={{ display: "grid", gridTemplateColumns: { xs: "repeat(2, minmax(0,1fr))", lg: "repeat(4, minmax(0,1fr))" }, gap: 2, mb: 3 }}>
        <StatCard icon={<GroupsOutlined />} label="O‘quvchilar" loading={loading} tint="blue" value={s.length} />
        <StatCard icon={<HowToRegOutlined />} label="Bugun darsda yo‘q" loading={loading} tint={absentToday ? "red" : "green"} value={absentToday} hint={`Bugun ${data?.lessonsToday ?? 0} ta dars`} />
        <StatCard icon={<ScheduleOutlined />} label="Bu oy davomat" loading={loading} tint={monthRate === null ? "slate" : monthRate >= 95 ? "green" : monthRate >= 85 ? "orange" : "red"} value={monthRate === null ? "—" : `${monthRate}%`} />
        <StatCard icon={<MenuBookOutlined />} label="Sinf o‘rtacha bahosi" loading={loading} tint={classAvg === null ? "slate" : scoreTint((classAvg / max) * 100)} value={classAvg === null ? "—" : classAvg.toFixed(1)} hint={`Shkala 1–${max}`} />
      </Box>
      <Section padded={false}>
        <Box sx={{ p: 2, pb: 0 }}><SearchField value={q} onChange={setQ} placeholder="O‘quvchi ismi" /></Box>
        <DataTable
          rows={rows}
          loading={loading}
          rowKey={(r) => r.id}
          empty="O‘quvchi topilmadi"
          columns={[
            { key: "n", label: "O‘quvchi", render: (r) => <Stack direction="row" gap={1.25} alignItems="center"><NameAvatar name={r.fullName} size={32} /><Box><Typography fontWeight={600}>{r.fullName}</Typography><Typography variant="caption" color="text.secondary">{r.code}{r.birthDate ? ` · ${uzDate(r.birthDate, { year: true })}` : ""}</Typography></Box></Stack> },
            {
              key: "t",
              label: "Bugun",
              render: (r) =>
                r.today.absent ? <StatusPill label={`Yo‘q · ${r.today.absent} dars`} tint="red" /> : r.today.excused ? <StatusPill label="Sababli" tint="violet" /> : r.today.late ? <StatusPill label="Kechikdi" tint="orange" /> : r.today.marked ? <StatusPill label="Darsda" tint="green" /> : <Typography color="text.secondary">—</Typography>,
            },
            { key: "m", label: "Oy davomati", align: "right", render: (r) => r.month.rate === null ? "—" : <Box><Typography fontWeight={700} sx={{ color: r.month.rate >= 95 ? tints.green.fg : r.month.rate >= 85 ? tints.orange.fg : tints.red.fg }}>{r.month.rate}%</Typography>{r.month.absent > 0 && <Typography variant="caption" color="text.secondary">{r.month.absent} sababsiz</Typography>}</Box> },
            { key: "a", label: "O‘rtacha baho", align: "right", render: (r) => r.average === null ? "—" : <Typography fontWeight={700} sx={{ color: tints[scoreTint((r.average / max) * 100)].fg }}>{r.average.toFixed(1)}</Typography> },
            {
              key: "g",
              label: "Ota-ona",
              render: (r) =>
                r.guardians.length ? (
                  <Stack gap={0.25}>
                    {r.guardians.slice(0, 2).map((g) => (
                      <Stack key={g.phone + g.fullName} direction="row" alignItems="center" gap={0.75}>
                        <Typography variant="body2" noWrap sx={{ maxWidth: 160 }}>{g.fullName}</Typography>
                        <Typography variant="caption" color="text.secondary">{RELATIONS[g.relation] ?? ""}</Typography>
                        <Button size="small" startIcon={<PhoneOutlined />} href={`tel:${g.phone}`} sx={{ whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" }}>{formatPhone(g.phone)}</Button>
                      </Stack>
                    ))}
                  </Stack>
                ) : <Typography color="text.secondary">Kiritilmagan</Typography>,
            },
          ]}
        />
      </Section>
    </Box>
  );
}

/* ───────────── work report ───────────── */
type WorkData = {
  month: string;
  rows: { id: string; schoolClass: string; group: string | null; subject: Subject; scheduled: number; held: number; withTopic: number; withHomework: number }[];
  totals: { scheduled: number; held: number; withTopic: number };
  pay: {
    rule: null | { type: "FIXED" | "PER_LESSON"; amount: number };
    base: number | null;
    bonus: number;
    penalty: number;
    adjustments: { id: string; kind: "BONUS" | "PENALTY"; amount: number; reason: string }[];
    total: number | null;
    paid: number;
    remaining: number | null;
  };
};
export function WorkReportPage() {
  const [month, setMonth] = useState(thisMonthKey);
  const { data, error, loading } = useLoad<WorkData>(`teacher/work?month=${month}`);
  const t = data?.totals,
    pay = data?.pay;
  const done = t && t.scheduled ? Math.round((Math.min(t.held, t.scheduled) / t.scheduled) * 100) : null;
  return (
    <Box>
      <PageHeader title="Ish hisobotim" actions={<MonthStepper value={month} onChange={setMonth} />} />
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      <Box sx={{ display: "grid", gridTemplateColumns: { xs: "repeat(2, minmax(0,1fr))", lg: "repeat(4, minmax(0,1fr))" }, gap: 2, mb: 3 }}>
        <StatCard icon={<ScheduleOutlined />} label="Rejadagi darslar" loading={loading} tint="slate" value={t?.scheduled ?? 0} hint={month === thisMonthKey() ? "Oy boshidan bugungacha" : monthName(month)} />
        <StatCard icon={<TaskAltOutlined />} label="O‘tilgan (jurnalda)" loading={loading} tint={done === null ? "slate" : done >= 95 ? "green" : "orange"} value={t?.held ?? 0} hint={done === null ? undefined : `Rejaning ${done}%`} />
        <StatCard icon={<EditNoteOutlined />} label="Mavzu yozilgan" loading={loading} tint="blue" value={t?.withTopic ?? 0} />
        <StatCard
          icon={<PaymentsOutlined />}
          label="Hisoblangan oylik"
          loading={loading}
          tint={pay?.total == null ? "slate" : "green"}
          value={pay?.total == null ? "—" : som(pay.total)}
          hint={!pay?.rule ? "Stavka belgilanmagan" : pay.rule.type === "FIXED" ? "Belgilangan oylik" : `${som(pay.rule.amount)} × ${t?.held ?? 0} dars`}
        />
      </Box>
      <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", xl: "minmax(0,1.6fr) minmax(0,1fr)" }, gap: 3, alignItems: "start" }}>
        <Section title="Sinf va fanlar bo‘yicha" padded={false}>
          <DataTable
            rows={data?.rows}
            loading={loading}
            rowKey={(r) => r.id}
            empty="Bu oyda dars yo‘q"
            columns={[
              { key: "s", label: "Fan", render: (r) => <Box><SubjectLabel s={r.subject} /><Typography variant="caption" color="text.secondary">{r.schoolClass}{r.group ? ` · ${r.group}` : ""}</Typography></Box> },
              { key: "p", label: "Reja", align: "right", render: (r) => r.scheduled },
              { key: "h", label: "O‘tilgan", align: "right", render: (r) => <Typography fontWeight={700} sx={{ color: r.held >= r.scheduled ? tints.green.fg : tints.orange.fg }}>{r.held}</Typography> },
              { key: "t", label: "Mavzu", align: "right", render: (r) => `${r.withTopic}/${r.held}` },
              { key: "w", label: "Uy vazifasi", align: "right", render: (r) => `${r.withHomework}/${r.held}` },
            ]}
          />
        </Section>
        <Section title="Oylik" subtitle={monthName(month)}>
          {pay ? (
            pay.rule ? (
              <Stack gap={1}>
                {[
                  ["Asosiy", pay.base !== null ? som(pay.base) : "—"],
                  ["Bonus", `+${som(pay.bonus)}`],
                  ["Jarima", `−${som(pay.penalty)}`],
                  ["Jami hisoblangan", pay.total !== null ? som(pay.total) : "—"],
                  ["To‘langan", som(pay.paid)],
                  ["Qoldiq", pay.remaining !== null ? som(Math.max(0, pay.remaining)) : "—"],
                ].map(([k, v], i) => (
                  <Stack key={k} direction="row" justifyContent="space-between" sx={i === 3 ? { pt: 1, borderTop: `1px solid ${tokens.border}` } : undefined}>
                    <Typography color={i === 3 ? "text.primary" : "text.secondary"} fontWeight={i === 3 ? 700 : 400}>{k}</Typography>
                    <Typography fontWeight={i >= 3 ? 700 : 500} sx={{ fontVariantNumeric: "tabular-nums" }}>{v}</Typography>
                  </Stack>
                ))}
                {pay.adjustments.length > 0 && (
                  <Stack gap={0.75} sx={{ mt: 1.5 }}>
                    {pay.adjustments.map((a) => (
                      <Stack key={a.id} direction="row" justifyContent="space-between" gap={1}>
                        <Typography variant="body2" color="text.secondary">{a.reason}</Typography>
                        <StatusPill label={`${a.kind === "BONUS" ? "+" : "−"}${som(a.amount)}`} tint={a.kind === "BONUS" ? "green" : "red"} />
                      </Stack>
                    ))}
                  </Stack>
                )}
              </Stack>
            ) : (
              <EmptyState compact title="Stavka belgilanmagan" description="Hisobchi Moliya → Ish haqi bo‘limida oylik yoki dars narxini belgilaydi." />
            )
          ) : <Skeleton variant="rounded" height={160} />}
        </Section>
      </Box>
    </Box>
  );
}
