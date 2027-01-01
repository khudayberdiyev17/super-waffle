/**
 * Parent and student cabinet. One layout loads the linked students and keeps the selected one;
 * every page reads it from the outlet context and asks the API about that student only.
 */
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Link as RouterLink, Outlet, useOutletContext } from "react-router-dom";
import { Alert, Box, Button, ButtonBase, Chip, IconButton, LinearProgress, Skeleton, Stack, Tab, Tabs, Tooltip, Typography } from "@mui/material";
import ChevronLeftRounded from "@mui/icons-material/ChevronLeftRounded";
import ChevronRightRounded from "@mui/icons-material/ChevronRightRounded";
import ArrowForwardRounded from "@mui/icons-material/ArrowForwardRounded";
import StarOutlineRounded from "@mui/icons-material/StarOutlineRounded";
import EventAvailableOutlined from "@mui/icons-material/EventAvailableOutlined";
import ScheduleOutlined from "@mui/icons-material/ScheduleOutlined";
import AccountBalanceWalletOutlined from "@mui/icons-material/AccountBalanceWalletOutlined";
import MenuBookOutlined from "@mui/icons-material/MenuBookOutlined";
import EmojiEventsOutlined from "@mui/icons-material/EmojiEventsOutlined";
import WorkspacePremiumOutlined from "@mui/icons-material/WorkspacePremiumOutlined";
import PersonOutlineRounded from "@mui/icons-material/PersonOutlineRounded";
import AssignmentOutlined from "@mui/icons-material/AssignmentOutlined";
import PaidOutlined from "@mui/icons-material/PaidOutlined";
import SportsEsportsOutlined from "@mui/icons-material/SportsEsportsOutlined";
import GavelRounded from "@mui/icons-material/GavelRounded";
import LinkOffRounded from "@mui/icons-material/LinkOffRounded";
import ReceiptLongOutlined from "@mui/icons-material/ReceiptLongOutlined";
import { type User } from "../api";
import { EmptyState, IconTile, NameAvatar, PageHeader, Section, StatCard, StatusPill, uzDate } from "../ui";
import { ColorDot, hhmm, scoreTint, todayIso, useLoad, WEEKDAYS } from "../kit";
import { tints, tokens, type Tint } from "../theme";
import { monthName, som } from "./Finance";
import { num } from "./Coins";
import { LotList } from "../Home";
import { HomeBoard, HomeData, linkWidgets, useHome, type Widget } from "../HomeBoard";
import { Lines, ListCard, Stat } from "../homeParts";

/* ───────────── types ───────────── */
type Subject = { id?: string; name: string; color: string };
type Child = {
  id: string;
  code: string;
  fullName: string;
  archivedAt: string | null;
  schoolClass: null | { name: string; grade: number; homeroomTeacher: string | null; year: string };
};
type Children = { role: "PARENT" | "STUDENT"; maxMark: number; items: Child[] };
type Ctx = { child: Child; maxMark: number; parent: boolean };
type Status = "PRESENT" | "LATE" | "ABSENT" | "EXCUSED";
type LessonRow = {
  slotId: string;
  startMinute: number;
  endMinute: number;
  room: string | null;
  subject: Subject | null;
  teacher: string | null;
  group: string | null;
  topic: string | null;
  homework: string | null;
  mark: number | null;
  comment: string | null;
  attendance: Status | null;
};

const ATT: Record<Status, { label: string; tint: Tint }> = {
  PRESENT: { label: "Darsda", tint: "green" },
  LATE: { label: "Kechikdi", tint: "orange" },
  ABSENT: { label: "Sababsiz yo‘q", tint: "red" },
  EXCUSED: { label: "Sababli yo‘q", tint: "violet" },
};
const KEY = "edunis.child";
const p = (s = "") => `/portal${s ? "/" + s : ""}`;
export const useCabinet = () => useOutletContext<Ctx>();
const markTint = (mark: number, max: number) => scoreTint((mark / max) * 100);
const addDays = (iso: string, n: number) => new Date(Date.parse(iso + "T00:00:00Z") + n * 86400000).toISOString().slice(0, 10);
const mondayOf = (iso: string) => {
  const wd = new Date(iso + "T00:00:00Z").getUTCDay() || 7;
  return addDays(iso, 1 - wd);
};

/* ───────────── layout ───────────── */
export function CabinetLayout({ user }: { user: User }) {
  const { data, error, loading } = useLoad<Children>("cabinet/children");
  const [selected, setSelected] = useState(() => sessionStorage.getItem(KEY) ?? "");
  const items = data?.items ?? [];
  const child = items.find((c) => c.id === selected) ?? items[0];
  useEffect(() => {
    if (child) sessionStorage.setItem(KEY, child.id);
  }, [child]);
  if (loading && !data) return <Skeleton variant="rounded" height={120} />;
  if (error) return <Alert severity="error">{error}</Alert>;
  if (!child)
    return (
      <Section>
        <EmptyState
          icon={<LinkOffRounded />}
          title={user.role === "STUDENT" ? "Akkaunt o‘quvchiga bog‘lanmagan" : "Farzandingiz hali bog‘lanmagan"}
          description="Maktab administratori akkauntingizni o‘quvchiga bog‘lagach, baholar, davomat va dars jadvali shu yerda ko‘rinadi."
        />
      </Section>
    );
  const parent = data!.role === "PARENT";
  return (
    <Box>
      <ChildBar items={items} child={child} parent={parent} onPick={setSelected} />
      <Outlet context={{ child, maxMark: data!.maxMark, parent } satisfies Ctx} key={child.id} />
    </Box>
  );
}

function ChildBar({ items, child, parent, onPick }: { items: Child[]; child: Child; parent: boolean; onPick: (id: string) => void }) {
  const c = child.schoolClass;
  return (
    <Box sx={{ mb: 3 }}>
      {parent && items.length > 1 && (
        <Stack direction="row" gap={1} sx={{ mb: 1.5, overflowX: "auto", pb: 0.5 }} role="tablist" aria-label="Farzandlar">
          {items.map((it) => {
            const on = it.id === child.id;
            return (
              <ButtonBase
                key={it.id}
                role="tab"
                aria-selected={on}
                onClick={() => onPick(it.id)}
                sx={{ flexShrink: 0, gap: 1, pl: 0.75, pr: 1.75, minHeight: 44, borderRadius: 999, border: `1.5px solid ${on ? tokens.primary : tokens.border}`, bgcolor: on ? tokens.primarySoft : tokens.card, "&.Mui-focusVisible": { outline: `2px solid ${tokens.primary}` } }}
              >
                <NameAvatar name={it.fullName} size={30} />
                <Typography variant="body2" fontWeight={on ? 700 : 500} noWrap>{it.fullName.split(" ").slice(0, 2).join(" ")}</Typography>
              </ButtonBase>
            );
          })}
        </Stack>
      )}
      <Stack direction="row" alignItems="center" gap={1.5} sx={{ p: { xs: 1.5, sm: 2 }, borderRadius: 3, border: `1px solid ${tokens.border}`, bgcolor: tokens.card }}>
        <NameAvatar name={child.fullName} size={48} />
        <Box sx={{ minWidth: 0, flex: 1 }}>
          <Typography variant="h6" component="p" noWrap>{child.fullName}</Typography>
          <Typography variant="body2" color="text.secondary" noWrap>
            {c ? `${c.name} sinf · ${c.year}` : "Sinfga biriktirilmagan"}
            {c?.homeroomTeacher ? ` · Sinf rahbari: ${c.homeroomTeacher}` : ""}
          </Typography>
        </Box>
        {child.archivedAt && <StatusPill label="Arxivda" tint="slate" />}
      </Stack>
    </Box>
  );
}

/* ───────────── shared pieces ───────────── */
function MarkBadge({ mark, max, size = 32 }: { mark: number; max: number; size?: number }) {
  const t = tints[markTint(mark, max)];
  return (
    <Box
      aria-label={`Baho ${mark}`}
      sx={{ width: size, height: size, flexShrink: 0, borderRadius: 1.5, display: "grid", placeItems: "center", bgcolor: t.bg, color: t.fg, fontWeight: 700, fontSize: size > 30 ? 16 : 13, fontVariantNumeric: "tabular-nums" }}
    >
      {Number.isInteger(mark) ? mark : mark.toFixed(1)}
    </Box>
  );
}
const SubjectName = ({ s, bold = true }: { s: Subject | null; bold?: boolean }) => (
  <Stack direction="row" alignItems="center" gap={1} sx={{ minWidth: 0 }}>
    <ColorDot color={s?.color} />
    <Typography fontWeight={bold ? 600 : 500} noWrap>{s?.name ?? "Fan"}</Typography>
  </Stack>
);
const Loading = () => (
  <Stack gap={1.5}>
    {[0, 1, 2].map((i) => <Skeleton key={i} variant="rounded" height={72} />)}
  </Stack>
);

function LessonLine({ l, max, showHomework = true }: { l: LessonRow; max: number; showHomework?: boolean }) {
  const absent = l.attendance && l.attendance !== "PRESENT";
  return (
    <Stack direction="row" gap={1.5} alignItems="flex-start" sx={{ py: 1.25, "& + &": { borderTop: `1px solid ${tokens.border}` } }}>
      <Box sx={{ width: 52, flexShrink: 0, pt: 0.25 }}>
        <Typography variant="body2" fontWeight={600} sx={{ fontVariantNumeric: "tabular-nums" }}>{hhmm(l.startMinute)}</Typography>
        <Typography variant="caption" color="text.secondary" sx={{ fontVariantNumeric: "tabular-nums" }}>{hhmm(l.endMinute)}</Typography>
      </Box>
      <Box sx={{ flex: 1, minWidth: 0 }}>
        <SubjectName s={l.subject} />
        <Typography variant="caption" color="text.secondary" component="p">
          {[l.teacher, l.group, l.room && `${l.room}-xona`].filter(Boolean).join(" · ")}
        </Typography>
        {l.topic && <Typography variant="body2" sx={{ mt: 0.5 }}><Box component="span" color="text.secondary">Mavzu: </Box>{l.topic}</Typography>}
        {showHomework && l.homework && (
          <Typography variant="body2" sx={{ mt: 0.5, px: 1.25, py: 0.75, borderRadius: 1.5, bgcolor: tokens.surface, whiteSpace: "pre-wrap" }}>
            <Box component="span" fontWeight={600}>Uy vazifasi: </Box>{l.homework}
          </Typography>
        )}
        {l.comment && <Typography variant="caption" color="text.secondary" component="p" sx={{ mt: 0.5 }}>Izoh: {l.comment}</Typography>}
      </Box>
      <Stack alignItems="flex-end" gap={0.5} sx={{ flexShrink: 0 }}>
        {l.mark !== null && <MarkBadge mark={l.mark} max={max} />}
        {absent && <StatusPill label={ATT[l.attendance!].label} tint={ATT[l.attendance!].tint} />}
      </Stack>
    </Stack>
  );
}

/* ───────────── home ───────────── */
type Overview = {
  schoolClass: null | { name: string; homeroomTeacher: string | null; year: string };
  today: LessonRow[];
  marks: { id: string; mark: number; comment: string | null; date: string; subject: Subject }[];
  average: number | null;
  attendance: { total: number; present: number; late: number; absent: number; excused: number };
  homework: { id: string; date: string; text: string; subject: Subject }[];
  balance: null | { charged: number; paid: number; balance: number };
};

const useOverview = () => useHome<Overview>(`cabinet/${useCabinet().child.id}/overview`);

function AverageStat() {
  const { maxMark } = useCabinet();
  const o = useOverview();
  const n = o.data?.average ?? null;
  return <Stat from={o} icon={<StarOutlineRounded />} label="O‘rtacha baho" tint={n !== null ? markTint(n, maxMark) : "slate"} value={n !== null ? n.toFixed(1) : "—"} hint={`So‘nggi ${o.data?.marks.length ?? 0} ta baho · 1–${maxMark}`} />;
}
function MonthAttendanceStat() {
  const o = useOverview();
  const a = o.data?.attendance;
  const rate = a && a.total ? Math.round(((a.present + a.late) / a.total) * 100) : null;
  return <Stat from={o} icon={<EventAvailableOutlined />} label="Bu oy davomat" tint={rate === null ? "slate" : rate >= 95 ? "green" : rate >= 85 ? "orange" : "red"} value={rate === null ? "—" : `${rate}%`} hint={a ? `${a.absent} sababsiz · ${a.excused} sababli · ${a.late} kechikish` : undefined} />;
}
function LessonsStat() {
  const o = useOverview();
  return <Stat from={o} icon={<ScheduleOutlined />} label="Bugun darslar" value={o.data?.today.length ?? 0} hint={uzDate(new Date(), { weekday: true })} />;
}
function BalanceStat() {
  const o = useOverview();
  const b = o.data?.balance;
  return <Stat from={o} icon={<AccountBalanceWalletOutlined />} label={b && b.balance < 0 ? "Oldindan to‘langan" : "To‘lov qarzi"} tint={!b ? "slate" : b.balance > 0 ? "red" : "green"} value={b ? som(Math.abs(b.balance)) : "—"} hint="Batafsil" to={p("tolovlar")} />;
}
function CoinStat({ kind }: { kind: "ACADEMIC" | "SYSTEM" }) {
  const c = useHome<{ academic: number; system: number }>(`coins/balance/${useCabinet().child.id}`);
  const academic = kind === "ACADEMIC";
  return <Stat from={c} icon={academic ? <PaidOutlined /> : <SportsEsportsOutlined />} label={academic ? "Akademik coin" : "Tizim coin"} tint={academic ? "orange" : "teal"} value={num((academic ? c.data?.academic : c.data?.system) ?? 0)} hint={academic ? "Sovg‘alar uchun" : "NIS GAME uchun"} to={p("coin")} />;
}
function LessonsWidget() {
  const { maxMark } = useCabinet();
  const { data, loading, error } = useOverview();
  return (
    <Section title="Bugungi darslar" actions={<Button size="small" component={RouterLink} to={p("kundalik")} endIcon={<ArrowForwardRounded />}>Kundalik</Button>}>
      {error && !data ? <Alert severity="error">{error}</Alert> : loading && !data ? <Loading /> : data?.today.length ? data.today.map((l) => <LessonLine key={l.slotId} l={l} max={maxMark} />) : <EmptyState compact title="Bugun dars yo‘q" />}
    </Section>
  );
}
function MarksWidget() {
  const { maxMark } = useCabinet();
  const { data, loading, error } = useOverview();
  return (
    <Section title="So‘nggi baholar" actions={<Button size="small" component={RouterLink} to={p("baholar")} endIcon={<ArrowForwardRounded />}>Barchasi</Button>}>
      {error && !data ? <Alert severity="error">{error}</Alert> : loading && !data ? <Loading /> : data?.marks.length ? (
        <Stack>
          {data.marks.map((m) => (
            <Stack key={m.id} direction="row" alignItems="center" gap={1.5} sx={{ py: 1, "& + &": { borderTop: `1px solid ${tokens.border}` } }}>
              <MarkBadge mark={m.mark} max={maxMark} />
              <Box sx={{ flex: 1, minWidth: 0 }}>
                <SubjectName s={m.subject} />
                {m.comment && <Typography variant="caption" color="text.secondary" noWrap component="p">{m.comment}</Typography>}
              </Box>
              <Typography variant="body2" color="text.secondary" sx={{ whiteSpace: "nowrap" }}>{uzDate(m.date)}</Typography>
            </Stack>
          ))}
        </Stack>
      ) : <EmptyState compact title="Hali baho yo‘q" />}
    </Section>
  );
}
function HomeworkWidget() {
  const { data, loading, error } = useOverview();
  return (
    <Section title="Uy vazifalari" subtitle="So‘nggi 7 kun">
      {error && !data ? <Alert severity="error">{error}</Alert> : loading && !data ? <Loading /> : data?.homework.length ? (
        <Stack gap={1.25}>
          {data.homework.map((h) => (
            <Box key={h.id}>
              <Stack direction="row" justifyContent="space-between" gap={1}>
                <SubjectName s={h.subject} />
                <Typography variant="caption" color="text.secondary" sx={{ whiteSpace: "nowrap" }}>{uzDate(h.date)}</Typography>
              </Stack>
              <Typography variant="body2" sx={{ mt: 0.25, pl: 2.25, whiteSpace: "pre-wrap" }}>{h.text}</Typography>
            </Box>
          ))}
        </Stack>
      ) : <EmptyState compact title="Uy vazifasi berilmagan" />}
    </Section>
  );
}
type TaskRow = { id: string; title: string; dueOn: string; subject: Subject; state: string };
function TasksWidget() {
  const t = useHome<{ items: TaskRow[] }>(`tasks/student/${useCabinet().child.id}`);
  const open = t.data?.items.filter((i) => ["OPEN", "MISSING", "RETURNED"].includes(i.state)).sort((a, b) => b.dueOn.localeCompare(a.dueOn));
  return <ListCard title="Bajarilmagan topshiriqlar" to={p("topshiriqlar")} from={t} items={open?.slice(0, 6)} empty="Hammasi bajarilgan" rowKey={(i) => i.id} row={(i) => <><Lines top={i.title} bottom={i.subject.name} /><StatusPill label={i.state === "MISSING" ? "Muddati o‘tgan" : i.state === "RETURNED" ? "Qaytarilgan" : `${uzDate(i.dueOn)}gacha`} tint={i.state === "MISSING" ? "red" : i.state === "RETURNED" ? "violet" : "blue"} /></>} />;
}
function AchievementsWidget() {
  const a = useHome<{ achievements: { id: string; title: string; award: string; achievedOn: string }[] }>(`cabinet/${useCabinet().child.id}/achievements`);
  return <ListCard title="Yutuqlar" to={p("yutuqlar")} from={a} items={a.data?.achievements.slice(0, 5)} empty="Hali yutuq kiritilmagan" rowKey={(i) => i.id} row={(i) => <><IconTile icon={<EmojiEventsOutlined />} tint="orange" size={36} /><Lines top={i.title} bottom={[i.award, uzDate(i.achievedOn)].filter(Boolean).join(" · ")} /></>} />;
}
type PayRow = { id: string; date: string; type: "CHARGE" | "PAYMENT" | "REFUND"; month: string | null; amount: number };
function PaymentsWidget() {
  const t = useHome<{ entries: PayRow[] }>(`cabinet/${useCabinet().child.id}/payments`);
  return <ListCard title="So‘nggi to‘lovlar" to={p("tolovlar")} from={t} items={t.data?.entries.slice(0, 6)} empty="Hali to‘lov yo‘q" rowKey={(i) => i.id} row={(i) => <><Lines top={i.type === "CHARGE" ? "Oylik to‘lov hisoblandi" : i.type === "PAYMENT" ? "To‘landi" : "Qaytarildi"} bottom={i.month ? monthName(i.month) : uzDate(i.date)} /><Typography fontWeight={600} sx={{ whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums", color: i.type === "PAYMENT" ? tokens.success : tokens.fg }}>{i.type === "PAYMENT" ? "+" : ""}{som(i.amount)}</Typography></>} />;
}

function CabinetBoard({ user }: { user: User }) {
  const { child, parent } = useCabinet();
  const study = "O‘qish",
    other = "Coin va yutuqlar";
  const widgets: Widget[] = [
    { id: "average", title: "O‘rtacha baho", icon: <StarOutlineRounded />, tint: "green", group: study, size: "s", node: <AverageStat /> },
    { id: "attendance", title: "Bu oy davomat", icon: <EventAvailableOutlined />, tint: "green", group: study, size: "s", node: <MonthAttendanceStat /> },
    { id: "lessons-count", title: "Bugun darslar soni", icon: <ScheduleOutlined />, tint: "blue", group: study, size: "s", node: <LessonsStat /> },
    { id: "lessons", title: "Bugungi darslar", icon: <ScheduleOutlined />, tint: "blue", group: study, size: "m", node: <LessonsWidget /> },
    { id: "marks", title: "So‘nggi baholar", icon: <StarOutlineRounded />, tint: "green", group: study, size: "m", node: <MarksWidget /> },
    { id: "homework", title: "Uy vazifalari", icon: <MenuBookOutlined />, tint: "violet", group: study, size: "m", node: <HomeworkWidget /> },
    { id: "tasks", title: "Bajarilmagan topshiriqlar", icon: <AssignmentOutlined />, tint: "orange", group: study, size: "m", node: <TasksWidget /> },
    ...(parent
      ? ([
          { id: "balance", title: "To‘lov qarzi", icon: <AccountBalanceWalletOutlined />, tint: "red", group: "To‘lovlar", size: "s", node: <BalanceStat /> },
          { id: "payments", title: "So‘nggi to‘lovlar", icon: <ReceiptLongOutlined />, tint: "blue", group: "To‘lovlar", size: "m", node: <PaymentsWidget /> },
        ] satisfies Widget[])
      : []),
    { id: "coins", title: "Akademik coin", icon: <PaidOutlined />, tint: "orange", group: other, size: "s", node: <CoinStat kind="ACADEMIC" /> },
    { id: "system-coins", title: "Tizim coin", icon: <SportsEsportsOutlined />, tint: "teal", group: other, size: "s", node: <CoinStat kind="SYSTEM" /> },
    { id: "auctions", title: "NIS auksion", icon: <GavelRounded />, tint: "orange", group: other, size: "m", node: <LotList path={`coins/auctions/${child.id}`} to={p("auksion")} /> },
    { id: "achievements", title: "Yutuqlar", icon: <EmojiEventsOutlined />, tint: "orange", group: other, size: "m", node: <AchievementsWidget /> },
    ...linkWidgets(user),
  ];
  return <HomeBoard user={user} widgets={widgets} defaults={["average", "attendance", "lessons-count", parent ? "balance" : "coins", "lessons", "marks", "homework", "tasks"]} />;
}
export const CabinetHome = ({ user }: { user: User }) => <HomeData><CabinetBoard user={user} /></HomeData>;

/* ───────────── diary ───────────── */
export function DiaryPage() {
  const { child, maxMark } = useCabinet();
  const [week, setWeek] = useState(() => mondayOf(todayIso()));
  const { data, error, loading } = useLoad<{ from: string; to: string; days: { date: string; weekday: number; lessons: LessonRow[] }[] }>(`cabinet/${child.id}/diary?week=${week}`);
  const today = todayIso();
  const thisWeek = mondayOf(today) === week;
  const days = (data?.days ?? []).filter((d) => d.lessons.length || d.weekday <= 5);
  return (
    <Box>
      <PageHeader
        title="Kundalik"
        actions={
          <Stack direction="row" alignItems="center" gap={0.5}>
            <IconButton aria-label="Oldingi hafta" onClick={() => setWeek(addDays(week, -7))}><ChevronLeftRounded /></IconButton>
            <Typography fontWeight={600} sx={{ minWidth: 150, textAlign: "center", fontVariantNumeric: "tabular-nums" }}>
              {uzDate(week)} – {uzDate(addDays(week, 6))}
            </Typography>
            <IconButton aria-label="Keyingi hafta" onClick={() => setWeek(addDays(week, 7))}><ChevronRightRounded /></IconButton>
            {!thisWeek && <Button size="small" onClick={() => setWeek(mondayOf(today))}>Bu hafta</Button>}
          </Stack>
        }
      />
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      {loading && <LinearProgress sx={{ mb: 2 }} aria-label="Yuklanmoqda" />}
      <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", md: "repeat(2, minmax(0,1fr))", xl: "repeat(3, minmax(0,1fr))" }, gap: 2, alignItems: "start" }}>
        {days.map((d) => {
          const isToday = d.date === today;
          return (
            <Section
              key={d.date}
              sx={isToday ? { borderColor: tokens.primary, boxShadow: `0 0 0 1px ${tokens.primary}` } : undefined}
              title={
                <Stack direction="row" alignItems="center" gap={1}>
                  <span>{WEEKDAYS[d.weekday - 1]}</span>
                  {isToday && <StatusPill label="Bugun" tint="blue" />}
                </Stack>
              }
              actions={<Typography variant="body2" color="text.secondary">{uzDate(d.date)}</Typography>}
            >
              {d.lessons.length ? d.lessons.map((l) => <LessonLine key={l.slotId} l={l} max={maxMark} />) : <Typography color="text.secondary" variant="body2">Dars yo‘q</Typography>}
            </Section>
          );
        })}
      </Box>
      {data && !days.length && <Section><EmptyState title="Bu hafta uchun dars jadvali yo‘q" /></Section>}
    </Box>
  );
}

/* ───────────── marks ───────────── */
type MarksData = {
  terms: { id: string; number: number; startsOn: string; endsOn: string; closed: boolean }[];
  term: string | null;
  subjects: {
    subject: Subject;
    teacher: string | null;
    average: number | null;
    marks: { id: string; mark: number; comment: string | null; date: string; topic: string | null }[];
    seasonal: { id: string; score: number; title: string; kind: string; date: string }[];
  }[];
};
export function MarksPage() {
  const { child, maxMark } = useCabinet();
  const [term, setTerm] = useState("");
  const { data, error, loading } = useLoad<MarksData>(`cabinet/${child.id}/marks${term ? `?termId=${term}` : ""}`);
  const active = term || data?.term || "";
  const rows = useMemo(() => [...(data?.subjects ?? [])].sort((a, b) => (b.average ?? -1) - (a.average ?? -1)), [data]);
  const withMarks = rows.filter((r) => r.average !== null);
  const overall = withMarks.length ? withMarks.reduce((s, r) => s + r.average!, 0) / withMarks.length : null;
  return (
    <Box>
      <PageHeader title="Baholar" />
      {data && data.terms.length > 0 && (
        <Tabs value={active} onChange={(_, v) => setTerm(v)} sx={{ mb: 2, borderBottom: `1px solid ${tokens.border}` }} variant="scrollable">
          {data.terms.map((t) => <Tab key={t.id} value={t.id} label={`${t.number}-chorak`} />)}
        </Tabs>
      )}
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      {overall !== null && (
        <Stack direction="row" alignItems="center" gap={1.5} sx={{ mb: 2 }}>
          <MarkBadge mark={Math.round(overall * 10) / 10} max={maxMark} size={40} />
          <Box>
            <Typography fontWeight={700}>Chorak bo‘yicha o‘rtacha</Typography>
            <Typography variant="body2" color="text.secondary">{withMarks.length} ta fan bo‘yicha</Typography>
          </Box>
        </Stack>
      )}
      {loading && !data ? <Loading /> : (
        <Stack gap={1.5}>
          {rows.map((r) => (
            <Section key={r.subject.id ?? r.subject.name}>
              <Stack direction={{ xs: "column", sm: "row" }} gap={{ xs: 1.25, sm: 2 }} alignItems={{ sm: "center" }}>
                <Box sx={{ width: { sm: 220 }, flexShrink: 0, minWidth: 0 }}>
                  <SubjectName s={r.subject} />
                  <Typography variant="caption" color="text.secondary" noWrap component="p">{r.teacher ?? "O‘qituvchi biriktirilmagan"}</Typography>
                </Box>
                <Stack direction="row" gap={0.5} flexWrap="wrap" sx={{ flex: 1 }}>
                  {r.marks.length ? r.marks.map((m) => (
                    <Tooltip key={m.id} title={`${uzDate(m.date)}${m.topic ? ` · ${m.topic}` : ""}${m.comment ? ` · ${m.comment}` : ""}`}>
                      <Box tabIndex={0}><MarkBadge mark={m.mark} max={maxMark} size={28} /></Box>
                    </Tooltip>
                  )) : <Typography variant="body2" color="text.secondary">Baho yo‘q</Typography>}
                </Stack>
                <Stack direction="row" alignItems="center" gap={1} sx={{ flexShrink: 0 }}>
                  <Typography variant="body2" color="text.secondary">O‘rtacha</Typography>
                  {r.average !== null ? <MarkBadge mark={r.average} max={maxMark} size={36} /> : <Typography fontWeight={700}>—</Typography>}
                </Stack>
              </Stack>
              {r.seasonal.length > 0 && (
                <Stack direction="row" gap={1} flexWrap="wrap" sx={{ mt: 1.5, pt: 1.5, borderTop: `1px dashed ${tokens.border}` }}>
                  {r.seasonal.map((s) => (
                    <Chip
                      key={s.id}
                      variant="outlined"
                      label={<span><b>{s.score}</b> / 100 · {s.kind === "SUMMATIVE" ? "Summativ" : "Formativ"} · {uzDate(s.date)}</span>}
                      sx={{ borderColor: tints[scoreTint(s.score)].fg + "55", color: tints[scoreTint(s.score)].fg }}
                    />
                  ))}
                </Stack>
              )}
            </Section>
          ))}
          {data && !rows.length && <Section><EmptyState title="Fanlar topilmadi" description="Sinfga fanlar biriktirilgach baholar shu yerda ko‘rinadi." /></Section>}
        </Stack>
      )}
    </Box>
  );
}

/* ───────────── attendance ───────────── */
type AttData = {
  total: number;
  counts: Record<Status, number>;
  months: ({ month: string } & Record<Status, number>)[];
  items: { id: string; date: string; status: Status; startMinute: number; subject: Subject }[];
};
export function CabinetAttendancePage() {
  const { child } = useCabinet();
  const { data, error, loading } = useLoad<AttData>(`cabinet/${child.id}/attendance`);
  const c = data?.counts;
  const rate = data && data.total ? Math.round((((c?.PRESENT ?? 0) + (c?.LATE ?? 0)) / data.total) * 100) : null;
  return (
    <Box>
      <PageHeader title="Davomat" />
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      <Box sx={{ display: "grid", gridTemplateColumns: { xs: "repeat(2, minmax(0,1fr))", lg: "repeat(4, minmax(0,1fr))" }, gap: 2, mb: 3 }}>
        <StatCard icon={<EventAvailableOutlined />} label="Davomat" loading={loading} tint={rate === null ? "slate" : rate >= 95 ? "green" : rate >= 85 ? "orange" : "red"} value={rate === null ? "—" : `${rate}%`} hint={`${data?.total ?? 0} ta dars belgilangan`} />
        <StatCard icon={<ScheduleOutlined />} label="Kechikish" loading={loading} tint="orange" value={c?.LATE ?? 0} />
        <StatCard icon={<EventAvailableOutlined />} label="Sababsiz qoldirgan" loading={loading} tint="red" value={c?.ABSENT ?? 0} />
        <StatCard icon={<EventAvailableOutlined />} label="Sababli" loading={loading} tint="violet" value={c?.EXCUSED ?? 0} />
      </Box>
      <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", lg: "minmax(0,1fr) minmax(0,1.2fr)" }, gap: 3, alignItems: "start" }}>
        <Section title="Oylar bo‘yicha" subtitle="Darsda bo‘lgan ulush (kechikish bilan)">
          {data?.months.length ? (
            <Stack gap={1.5}>
              {data.months.map((m) => {
                const total = m.PRESENT + m.LATE + m.ABSENT + m.EXCUSED;
                const pct = total ? Math.round(((m.PRESENT + m.LATE) / total) * 100) : 0;
                return (
                  <Box key={m.month}>
                    <Stack direction="row" justifyContent="space-between" sx={{ mb: 0.5 }}>
                      <Typography variant="body2" fontWeight={600}>{monthName(m.month)}</Typography>
                      <Typography variant="body2" sx={{ fontVariantNumeric: "tabular-nums" }}>
                        <b>{pct}%</b> <Box component="span" color="text.secondary">· {m.ABSENT + m.EXCUSED} qoldirilgan</Box>
                      </Typography>
                    </Stack>
                    <Box sx={{ height: 8, borderRadius: 4, bgcolor: tokens.surface, overflow: "hidden" }} role="img" aria-label={`${monthName(m.month)}: ${pct}%`}>
                      <Box sx={{ width: `${pct}%`, height: "100%", borderRadius: 4, bgcolor: tokens.primary }} />
                    </Box>
                  </Box>
                );
              })}
            </Stack>
          ) : <EmptyState compact title={loading ? "Yuklanmoqda…" : "Davomat hali belgilanmagan"} />}
        </Section>
        <Section title="Qoldirilgan va kechikilgan darslar">
          {data?.items.length ? (
            <Stack>
              {data.items.map((it) => (
                <Stack key={it.id} direction="row" alignItems="center" gap={1.5} sx={{ py: 1, "& + &": { borderTop: `1px solid ${tokens.border}` } }}>
                  <Box sx={{ width: 92, flexShrink: 0 }}>
                    <Typography variant="body2" fontWeight={600}>{uzDate(it.date)}</Typography>
                    <Typography variant="caption" color="text.secondary">{hhmm(it.startMinute)}</Typography>
                  </Box>
                  <Box sx={{ flex: 1, minWidth: 0 }}><SubjectName s={it.subject} bold={false} /></Box>
                  <StatusPill label={ATT[it.status].label} tint={ATT[it.status].tint} />
                </Stack>
              ))}
            </Stack>
          ) : <EmptyState compact title={loading ? "Yuklanmoqda…" : "Qoldirilgan dars yo‘q"} />}
        </Section>
      </Box>
    </Box>
  );
}

/* ───────────── timetable ───────────── */
type Slot = { id: string; weekday: number; startMinute: number; endMinute: number; room: string | null; subject: Subject; teacher: string; group: string | null };
export function CabinetTimetablePage() {
  const { child } = useCabinet();
  const { data, error, loading } = useLoad<{ slots: Slot[] }>(`cabinet/${child.id}/timetable`);
  const todayWd = new Date(todayIso() + "T00:00:00Z").getUTCDay() || 7;
  const days = [1, 2, 3, 4, 5, 6, 7].filter((d) => d <= 5 || data?.slots.some((s) => s.weekday === d));
  return (
    <Box>
      <PageHeader title="Dars jadvali" />
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      {loading && !data ? <Loading /> : data?.slots.length ? (
        <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", md: "repeat(2, minmax(0,1fr))", xl: "repeat(3, minmax(0,1fr))" }, gap: 2, alignItems: "start" }}>
          {days.map((d) => {
            const list = data.slots.filter((s) => s.weekday === d);
            return (
              <Section key={d} title={<Stack direction="row" gap={1} alignItems="center"><span>{WEEKDAYS[d - 1]}</span>{d === todayWd && <StatusPill label="Bugun" tint="blue" />}</Stack>} actions={<Typography variant="body2" color="text.secondary">{list.length} dars</Typography>}>
                {list.length ? list.map((s, i) => (
                  <Stack key={s.id} direction="row" gap={1.5} alignItems="center" sx={{ py: 1, "& + &": { borderTop: `1px solid ${tokens.border}` } }}>
                    <Typography sx={{ width: 20, color: tokens.muted, fontWeight: 700, fontVariantNumeric: "tabular-nums" }}>{i + 1}</Typography>
                    <Box sx={{ width: 90, flexShrink: 0 }}>
                      <Typography variant="body2" sx={{ fontVariantNumeric: "tabular-nums" }}>{hhmm(s.startMinute)}–{hhmm(s.endMinute)}</Typography>
                    </Box>
                    <Box sx={{ flex: 1, minWidth: 0 }}>
                      <SubjectName s={s.subject} />
                      <Typography variant="caption" color="text.secondary" noWrap component="p">{[s.teacher, s.group, s.room && `${s.room}-xona`].filter(Boolean).join(" · ")}</Typography>
                    </Box>
                  </Stack>
                )) : <Typography variant="body2" color="text.secondary">Dars yo‘q</Typography>}
              </Section>
            );
          })}
        </Box>
      ) : <Section><EmptyState title="Dars jadvali hali tuzilmagan" /></Section>}
    </Box>
  );
}

/* ───────────── achievements ───────────── */
type AchData = {
  achievements: { id: string; title: string; description: string; category: string; organizer: string; award: string; achievedOn: string }[];
  certificates: { id: string; number: string; score: number | null; issuedOn: string; expiresOn: string; subject: Subject; type: { name: string } }[];
};
export function CabinetAchievementsPage() {
  const { child } = useCabinet();
  const { data, error, loading } = useLoad<AchData>(`cabinet/${child.id}/achievements`);
  const today = todayIso();
  return (
    <Box>
      <PageHeader title="Yutuqlar va sertifikatlar" />
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", lg: "repeat(2, minmax(0,1fr))" }, gap: 3, alignItems: "start" }}>
        <Section title="Yutuqlar">
          {loading && !data ? <Loading /> : data?.achievements.length ? (
            <Stack gap={1.5}>
              {data.achievements.map((a) => (
                <Stack key={a.id} direction="row" gap={1.5}>
                  <IconTile icon={<EmojiEventsOutlined />} tint="orange" size={40} />
                  <Box sx={{ minWidth: 0 }}>
                    <Typography fontWeight={600}>{a.title}</Typography>
                    <Typography variant="body2" color="text.secondary">{[a.award, a.organizer, uzDate(a.achievedOn)].filter(Boolean).join(" · ")}</Typography>
                    {a.description && <Typography variant="body2" sx={{ mt: 0.25 }}>{a.description}</Typography>}
                  </Box>
                </Stack>
              ))}
            </Stack>
          ) : <EmptyState compact title="Hali yutuq qayd etilmagan" />}
        </Section>
        <Section title="Sertifikatlar">
          {loading && !data ? <Loading /> : data?.certificates.length ? (
            <Stack gap={1.5}>
              {data.certificates.map((c) => {
                const expired = c.expiresOn < today;
                return (
                  <Stack key={c.id} direction="row" gap={1.5} alignItems="flex-start">
                    <IconTile icon={<WorkspacePremiumOutlined />} tint="violet" size={40} />
                    <Box sx={{ flex: 1, minWidth: 0 }}>
                      <Typography fontWeight={600}>{c.type.name}{c.score != null ? ` · ${c.score}` : ""}</Typography>
                      <Typography variant="body2" color="text.secondary">{c.subject.name} · {uzDate(c.issuedOn)} – {uzDate(c.expiresOn)}</Typography>
                    </Box>
                    <StatusPill label={expired ? "Muddati o‘tgan" : "Amalda"} tint={expired ? "slate" : "green"} />
                  </Stack>
                );
              })}
            </Stack>
          ) : <EmptyState compact title="Sertifikat yo‘q" />}
        </Section>
      </Box>
    </Box>
  );
}

/* ───────────── teachers ───────────── */
export function CabinetTeachersPage() {
  const { child } = useCabinet();
  const { data, error, loading } = useLoad<{ homeroom: string | null; items: { id: string; subject: Subject; teacher: string; group: string | null }[] }>(`cabinet/${child.id}/teachers`);
  return (
    <Box>
      <PageHeader title="O‘qituvchilar" />
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      {loading && !data ? <Loading /> : (
        <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", sm: "repeat(2, minmax(0,1fr))", xl: "repeat(3, minmax(0,1fr))" }, gap: 2 }}>
          {data?.homeroom && <TeacherCard name={data.homeroom} role={<StatusPill label="Sinf rahbari" tint="violet" />} />}
          {data?.items.map((t) => <TeacherCard key={t.id} name={t.teacher} role={<SubjectName s={t.subject} bold={false} />} extra={t.group ?? undefined} />)}
        </Box>
      )}
      {data && !data.items.length && !data.homeroom && <Section><EmptyState icon={<PersonOutlineRounded />} title="O‘qituvchilar biriktirilmagan" /></Section>}
    </Box>
  );
}
function TeacherCard({ name, role, extra }: { name: string; role: ReactNode; extra?: string }) {
  return (
    <Section>
      <Stack direction="row" gap={1.5} alignItems="center">
        <NameAvatar name={name} size={44} />
        <Box sx={{ minWidth: 0 }}>
          <Typography fontWeight={600} noWrap>{name}</Typography>
          <Box sx={{ mt: 0.25 }}>{role}</Box>
          {extra && <Typography variant="caption" color="text.secondary">{extra}</Typography>}
        </Box>
      </Stack>
    </Section>
  );
}

/* ───────────── payments (parents) ───────────── */
type PayData = {
  contracts: { id: string; number: string; monthlyFee: number; discount: number; startsOn: string; endsOn: string; closedAt: string | null; year: { name: string } }[];
  summary: { charged: number; paid: number; balance: number };
  entries: { id: string; date: string; type: "CHARGE" | "PAYMENT" | "REFUND"; month: string | null; amount: number; method: string | null; balance: number }[];
};
const METHOD: Record<string, string> = { CASH: "Naqd", CARD: "Plastik karta", BANK: "Bank o‘tkazmasi", ONLINE: "Onlayn" };
export function CabinetPaymentsPage() {
  const { child, parent } = useCabinet();
  const { data, error, loading } = useLoad<PayData>(parent ? `cabinet/${child.id}/payments` : null);
  if (!parent) return <Alert severity="info">To‘lovlar ota-ona kabinetida ko‘rinadi.</Alert>;
  const s = data?.summary;
  const contract = data?.contracts.find((c) => !c.closedAt) ?? data?.contracts[0];
  return (
    <Box>
      <PageHeader title="To‘lovlar" />
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", sm: "repeat(3, minmax(0,1fr))" }, gap: 2, mb: 3 }}>
        <StatCard icon={<AccountBalanceWalletOutlined />} loading={loading} label={s && s.balance < 0 ? "Oldindan to‘langan" : "Joriy qarz"} tint={!s ? "slate" : s.balance > 0 ? "red" : "green"} value={s ? som(Math.abs(s.balance)) : "—"} hint={s && s.balance <= 0 ? "Qarzdorlik yo‘q" : "Iltimos, maktab kassasiga to‘lang"} />
        <StatCard icon={<ReceiptLongOutlined />} loading={loading} label="Jami hisoblangan" tint="slate" value={s ? som(s.charged) : "—"} />
        <StatCard icon={<MenuBookOutlined />} loading={loading} label="Jami to‘langan" tint="blue" value={s ? som(s.paid) : "—"} />
      </Box>
      <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", lg: "minmax(0,1fr) minmax(0,1.6fr)" }, gap: 3, alignItems: "start" }}>
        <Section title="Shartnoma">
          {contract ? (
            <Stack gap={1}>
              {[
                ["Raqami", contract.number],
                ["O‘quv yili", contract.year.name],
                ["Muddat", `${monthName(contract.startsOn)} – ${monthName(contract.endsOn)}`],
                ["Oylik to‘lov", som(contract.monthlyFee)],
                ...(contract.discount ? [["Chegirma", som(contract.discount)]] : []),
                ["To‘lanadi", som(contract.monthlyFee - contract.discount) + " / oy"],
              ].map(([k, v]) => (
                <Stack key={k} direction="row" justifyContent="space-between" gap={2}>
                  <Typography color="text.secondary">{k}</Typography>
                  <Typography fontWeight={600} sx={{ textAlign: "right" }}>{v}</Typography>
                </Stack>
              ))}
              {contract.closedAt && <Alert severity="info" sx={{ mt: 1 }}>Shartnoma {uzDate(contract.closedAt)} da yopilgan.</Alert>}
            </Stack>
          ) : <EmptyState compact title={loading ? "Yuklanmoqda…" : "Shartnoma yo‘q"} />}
        </Section>
        <Section title="Hisob tarixi" padded={false}>
          {data?.entries.length ? (
            <Box>
              {data.entries.map((e) => (
                <Stack key={e.id} direction="row" alignItems="center" gap={1.5} sx={{ px: 2.5, py: 1.25, "& + &": { borderTop: `1px solid ${tokens.border}` } }}>
                  <Box sx={{ flex: 1, minWidth: 0 }}>
                    <Typography fontWeight={600}>{e.type === "CHARGE" ? `${monthName(e.month!)} uchun hisoblandi` : e.type === "PAYMENT" ? "To‘lov qabul qilindi" : "Qaytarildi"}</Typography>
                    <Typography variant="caption" color="text.secondary">{uzDate(e.date)}{e.method ? ` · ${METHOD[e.method] ?? e.method}` : ""}</Typography>
                  </Box>
                  <Box sx={{ textAlign: "right" }}>
                    <Typography fontWeight={700} sx={{ fontVariantNumeric: "tabular-nums", color: e.type === "PAYMENT" ? tints.green.fg : tokens.fg }}>
                      {e.type === "PAYMENT" ? "−" : "+"}{som(e.amount)}
                    </Typography>
                    <Typography variant="caption" color="text.secondary" sx={{ fontVariantNumeric: "tabular-nums" }}>Qoldiq: {som(e.balance)}</Typography>
                  </Box>
                </Stack>
              ))}
            </Box>
          ) : <Box sx={{ p: 2.5 }}><EmptyState compact title={loading ? "Yuklanmoqda…" : "Hali yozuv yo‘q"} /></Box>}
        </Section>
      </Box>
    </Box>
  );
}
