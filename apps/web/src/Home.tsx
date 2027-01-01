/** Home pages of administrators and the accountant: their widgets and the set they start with. */
import type { ReactNode } from "react";
import { Link as RouterLink } from "react-router-dom";
import { Box, Button, ButtonBase, Stack, Typography } from "@mui/material";
import GroupsOutlined from "@mui/icons-material/GroupsOutlined";
import MeetingRoomOutlined from "@mui/icons-material/MeetingRoomOutlined";
import AutoStoriesOutlined from "@mui/icons-material/AutoStoriesOutlined";
import SchoolOutlined from "@mui/icons-material/SchoolOutlined";
import PendingActionsOutlined from "@mui/icons-material/PendingActionsOutlined";
import CalendarMonthOutlined from "@mui/icons-material/CalendarMonthOutlined";
import ArrowForwardRounded from "@mui/icons-material/ArrowForwardRounded";
import MenuBookOutlined from "@mui/icons-material/MenuBookOutlined";
import CalendarViewWeekOutlined from "@mui/icons-material/CalendarViewWeekOutlined";
import PersonAddAltOutlined from "@mui/icons-material/PersonAddAltOutlined";
import PersonOffOutlined from "@mui/icons-material/PersonOffOutlined";
import FactCheckOutlined from "@mui/icons-material/FactCheckOutlined";
import EventAvailableOutlined from "@mui/icons-material/EventAvailableOutlined";
import LeaderboardOutlined from "@mui/icons-material/LeaderboardOutlined";
import BoltOutlined from "@mui/icons-material/BoltOutlined";
import EmojiEventsOutlined from "@mui/icons-material/EmojiEventsOutlined";
import AccountBalanceWalletOutlined from "@mui/icons-material/AccountBalanceWalletOutlined";
import TrendingUpRounded from "@mui/icons-material/TrendingUpRounded";
import TrendingDownRounded from "@mui/icons-material/TrendingDownRounded";
import ReceiptLongOutlined from "@mui/icons-material/ReceiptLongOutlined";
import RequestQuoteOutlined from "@mui/icons-material/RequestQuoteOutlined";
import CardGiftcardOutlined from "@mui/icons-material/CardGiftcardOutlined";
import GavelRounded from "@mui/icons-material/GavelRounded";
import SportsEsportsOutlined from "@mui/icons-material/SportsEsportsOutlined";
import { can, type User } from "./api";
import { canOpen } from "./nav";
import { DailyLessons } from "./AcademicOperations";
import { AbsenceBoard } from "./school/AbsenceBoard";
import { Amount, KIND, short, type Tx } from "./school/Finance";
import { Coins } from "./school/Coins";
import { HomeBoard, HomeData, linkWidgets, useHome, type Widget } from "./HomeBoard";
import { Bar, greeting, Lines, ListCard, Stat } from "./homeParts";
import { IconTile, NameAvatar, Section, StatusPill, uzDate, uzDateTime } from "./ui";
import { todayIso } from "./kit";
import { tokens, type Tint } from "./theme";

const firstName = (n: string) => n.split(/\s+/)[0] || n;

/* ───────────── school ───────────── */
type Year = { id: string; name: string; startsOn: string; endsOn: string };
type Class = { id: string; name: string; grade: number; _count: { enrollments: number } };
function useYear() {
  const on = todayIso();
  const setup = useHome<{ years: Year[]; subjects: unknown[] }>("academics/setup");
  const years = setup.data?.years ?? [];
  return { ...setup, year: years.find((y) => y.startsOn.slice(0, 10) <= on && on <= y.endsOn.slice(0, 10)) ?? years[0] };
}
function useClassList() {
  const { year, data, error } = useYear();
  const classes = useHome<Class[]>(year ? `academics/classes?yearId=${encodeURIComponent(year.id)}&on=${todayIso()}` : null);
  // No school year at all: nothing more will load, so show an empty school rather than a skeleton.
  if (error) return { ...classes, year, loading: false, error };
  return data && !year ? { ...classes, year, loading: false, data: [] as Class[] } : { ...classes, year };
}
const pupils = (c: Class[] | null) => (c ?? []).reduce((s, x) => s + x._count.enrollments, 0);

function StudentsStat() {
  const c = useClassList();
  return <Stat from={c} icon={<GroupsOutlined />} value={pupils(c.data)} label="Jami o‘quvchilar" to="/portal/oquv/sinflar" />;
}
function ClassesStat() {
  const c = useClassList();
  return <Stat from={c} icon={<MeetingRoomOutlined />} tint="violet" value={c.data?.length ?? 0} label="Sinflar" to="/portal/oquv/sinflar" />;
}
function ClassSizeStat() {
  const c = useClassList();
  return <Stat from={c} icon={<CalendarMonthOutlined />} tint="red" value={c.data?.length ? Math.round(pupils(c.data) / c.data.length) : 0} label="O‘rtacha sinf hajmi" />;
}
function TeachersStat() {
  const t = useHome<unknown[]>("teaching/teachers");
  return <Stat from={t} icon={<SchoolOutlined />} tint="teal" value={t.data?.length ?? 0} label="O‘qituvchilar" to="/portal/oquv/oqituvchilar" />;
}
function SubjectsStat() {
  const s = useYear();
  return <Stat from={s} icon={<AutoStoriesOutlined />} tint="green" value={s.data?.subjects.length ?? 0} label="Fanlar" to="/portal/oquv/fanlar" />;
}
function PendingStat() {
  const a = useHome<{ total: number }>("admin/accounts?status=PENDING&page=1");
  const n = a.data?.total ?? 0;
  return <Stat from={a} icon={<PendingActionsOutlined />} tint={n ? "orange" : "slate"} value={n} label="Tasdiq kutayotgan akkaunt" to="/portal/boshqaruv/akkauntlar" />;
}
function AbsentStat() {
  const d = useHome<{ absent: { total: number }; late: { total: number } }>("attendance-report/daily");
  const n = d.data?.absent.total ?? 0;
  return <Stat from={d} icon={<PersonOffOutlined />} tint={n ? "red" : "green"} value={n} label="Bugun kelmaganlar" hint={`${d.data?.late.total ?? 0} ta kechikkan`} />;
}
function AttendanceStat() {
  const on = todayIso();
  const d = useHome<{ total: { present: number; absent: number; excused: number } }>(`analytics/attendance?from=${on}&to=${on}`);
  const t = d.data?.total;
  const marked = t ? t.present + t.absent + t.excused : 0;
  const rate = t && marked ? Math.round((t.present / marked) * 100) : null;
  return <Stat from={d} icon={<EventAvailableOutlined />} tint={rate === null ? "slate" : rate >= 95 ? "green" : rate >= 85 ? "orange" : "red"} value={rate === null ? "—" : `${rate}%`} label="Bugungi davomat" hint={marked ? "Belgilangan darslar bo‘yicha" : "Hali belgilanmagan"} to="/portal/analitika/davomat" />;
}
function AchievementsStat() {
  const a = useHome<{ total: number }>("achievements?status=PENDING");
  const n = a.data?.total ?? 0;
  return <Stat from={a} icon={<EmojiEventsOutlined />} tint={n ? "orange" : "slate"} value={n} label="Tasdiq kutayotgan yutuq" to="/portal/yutuqlar" />;
}
function ClassTable() {
  const c = useClassList();
  const top = c.data && [...c.data].sort((a, b) => a.grade - b.grade || a.name.localeCompare(b.name)).slice(0, 8);
  const max = Math.max(1, ...(c.data ?? []).map((x) => x._count.enrollments));
  return <ListCard title="Sinflar bo‘yicha o‘quvchilar" subtitle={c.year?.name} to="/portal/oquv/sinflar" from={c} items={top ?? undefined} empty="Sinf yo‘q" rowKey={(x) => x.id} row={(x) => <><Typography fontWeight={600} sx={{ width: 72 }} noWrap>{x.name}</Typography><Bar value={x._count.enrollments} max={max} label={x._count.enrollments} /></>} />;
}
function RatingList() {
  const r = useHome<{ byClass: { schoolClass: { id: string; name: string }; score: number | null }[] }>("analytics/classes");
  return <ListCard title="Sinflar reytingi" subtitle="O‘zlashtirish, 100 ballda" to="/portal/analitika/reyting" from={r} items={r.data?.byClass.slice(0, 8)} empty="Hali baho yo‘q" rowKey={(x) => x.schoolClass.id} row={(x) => <><Typography fontWeight={600} sx={{ width: 72 }} noWrap>{x.schoolClass.name}</Typography><Bar value={x.score ?? 0} max={100} label={x.score ?? "—"} /></>} />;
}

/* ───────────── money ───────────── */
type Overview = { total: number; month: { income: number; expense: number }; recent: Tx[] };
const useMoney = () => useHome<Overview>("finance/overview");
function CashStat() {
  const m = useMoney();
  return <Stat from={m} icon={<AccountBalanceWalletOutlined />} tint="teal" value={short(m.data?.total ?? 0)} label="Kassada jami" hint="so‘m" to="/portal/moliya/kassa" />;
}
function IncomeStat() {
  const m = useMoney();
  return <Stat from={m} icon={<TrendingUpRounded />} tint="blue" value={short(m.data?.month.income ?? 0)} label="Shu oy kirim" hint="so‘m" to="/portal/moliya/kassa" />;
}
function ExpenseStat() {
  const m = useMoney();
  return <Stat from={m} icon={<TrendingDownRounded />} tint="orange" value={short(m.data?.month.expense ?? 0)} label="Shu oy chiqim" hint="so‘m" to="/portal/moliya/kassa" />;
}
function RecentMoney() {
  const m = useMoney();
  return (
    <ListCard
      title="So‘nggi tranzaksiyalar"
      to="/portal/moliya/kassa"
      more="Kassa"
      from={m}
      items={m.data?.recent.slice(0, 6)}
      empty="Hali tranzaksiya yo‘q"
      rowKey={(t) => t.id}
      row={(t) => <><Lines top={t.category?.name ?? KIND[t.kind].label} bottom={[t.student?.fullName ?? t.employee?.name ?? t.note, uzDate(t.occurredOn.slice(0, 10))].filter(Boolean).join(" · ")} /><Amount value={t.amount} kind={t.kind} strike={!!t.voidedAt} /></>}
    />
  );
}
type Debtors = { items: { student: { id: string; fullName: string }; schoolClass: { name: string } | null; balance: number; promise: string | null }[]; summary: { debt: number; students: number } };
const useDebtors = () => useHome<Debtors>("finance/debtors");
function DebtStat() {
  const d = useDebtors();
  return <Stat from={d} icon={<RequestQuoteOutlined />} tint={d.data?.summary.debt ? "red" : "green"} value={short(d.data?.summary.debt ?? 0)} label="Jami qarzdorlik, so‘m" hint={`${d.data?.summary.students ?? 0} ta o‘quvchi`} to="/portal/moliya/qarzdorlar" />;
}
function DebtorList() {
  const d = useDebtors();
  return (
    <ListCard
      title="Eng katta qarzlar"
      to="/portal/moliya/qarzdorlar"
      from={d}
      items={d.data?.items.slice(0, 6)}
      empty="Qarzdor yo‘q"
      rowKey={(x) => x.student.id}
      row={(x) => <><NameAvatar name={x.student.fullName} /><Lines top={x.student.fullName} bottom={x.schoolClass?.name} />{x.promise === "overdue" && <StatusPill label="Va’da o‘tgan" tint="red" />}<Amount value={x.balance} kind="DEBT" /></>}
    />
  );
}

/* ───────────── coins and the game ───────────── */
type Order = { id: string; name: string; price: number; createdAt: string; student: { fullName: string; className: string | null } };
const useOrders = () => useHome<{ items: Order[]; total: number }>("coins/admin/orders?status=PENDING");
function GiftsStat() {
  const o = useOrders();
  const n = o.data?.total ?? 0;
  return <Stat from={o} icon={<CardGiftcardOutlined />} tint={n ? "orange" : "slate"} value={n} label="Topshiriladigan sovg‘a" to="/portal/coin/gemifikatsiya" />;
}
function GiftList() {
  const o = useOrders();
  return <ListCard title="Topshiriladigan sovg‘alar" to="/portal/coin/gemifikatsiya" from={o} items={o.data?.items.slice(0, 6)} empty="Kutayotgan buyurtma yo‘q" rowKey={(x) => x.id} row={(x) => <><Lines top={x.name} bottom={[x.student.fullName, x.student.className].filter(Boolean).join(" · ")} /><Coins value={x.price} /></>} />;
}
type Lot = { id: string; name: string; status: string; startPrice: number; price: number; startsAt: string; endsAt: string };
const lotRow = (x: Lot) => {
  const coming = Date.parse(x.startsAt) > Date.now();
  return <><Lines top={x.name} bottom={coming ? `Boshlanadi: ${uzDateTime(x.startsAt)}` : `Tugaydi: ${uzDateTime(x.endsAt)}`} />{coming && <StatusPill label="Kutilmoqda" tint="slate" />}<Coins value={x.price || x.startPrice} /></>;
};
/** Lots people can bid on now or soon, used by administrators and families. */
export function LotList({ path, to }: { path: string; to: string }) {
  const a = useHome<{ items: Lot[] }>(path);
  return <ListCard title="NIS auksion" to={to} from={a} items={a.data?.items.filter((x) => x.status === "OPEN" && Date.parse(x.endsAt) > Date.now()).slice(0, 5)} empty="Hozir savdo yo‘q" rowKey={(x) => x.id} row={lotRow} />;
}
function GameStat() {
  const g = useHome<{ players: number; today: number; battles: number }>("coins/admin/game");
  return <Stat from={g} icon={<SportsEsportsOutlined />} tint="violet" value={g.data?.today ?? 0} label="Bugun NIS GAME o‘ynadi" hint={`${g.data?.players ?? 0} o‘yinchi · bugun ${g.data?.battles ?? 0} jang`} to="/portal/coin/nis-game" />;
}
function GameList() {
  const g = useHome<{ items: { id: string; fullName: string; className: string | null; started: boolean; castle: number; trophies: number; league: string }[] }>("coins/admin/game/players");
  return <ListCard title="NIS GAME: eng kuchlilar" to="/portal/coin/nis-game" from={g} items={g.data?.items.filter((x) => x.started).slice(0, 6)} empty="Hali hech kim o‘ynamagan" rowKey={(x) => x.id} row={(x) => <><NameAvatar name={x.fullName} /><Lines top={x.fullName} bottom={[x.className, x.league].filter(Boolean).join(" · ")} /><StatusPill label={`${x.castle}-daraja`} tint="violet" /><Typography fontWeight={700} sx={{ minWidth: 32, textAlign: "right", fontVariantNumeric: "tabular-nums" }}>{x.trophies}</Typography></>} />;
}

/* ───────────── quick actions ───────────── */
function QuickLink({ to, icon, title, text, tint }: { to: string; icon: ReactNode; title: string; text: string; tint: Tint }) {
  return (
    <ButtonBase
      component={RouterLink}
      to={to}
      sx={{
        display: "flex",
        justifyContent: "flex-start",
        alignItems: "center",
        gap: 1.75,
        p: 1.75,
        borderRadius: 3,
        border: `1px solid ${tokens.border}`,
        bgcolor: tokens.card,
        textAlign: "left",
        transition: `border-color 150ms ${tokens.ease}, box-shadow 150ms ${tokens.ease}`,
        "&:hover": { borderColor: tokens.borderStrong, boxShadow: "0 4px 14px -6px rgba(15,23,42,.12)" },
        "&:hover .arrow": { transform: "translateX(2px)", color: tokens.primary },
        "&.Mui-focusVisible": { outline: `2px solid ${tokens.primary}`, outlineOffset: 2 },
      }}
    >
      <IconTile icon={icon} tint={tint} />
      <Box sx={{ flex: 1, minWidth: 0 }}>
        <Typography fontWeight={600}>{title}</Typography>
        <Typography variant="body2" color="text.secondary">
          {text}
        </Typography>
      </Box>
      <ArrowForwardRounded className="arrow" sx={{ fontSize: 18, color: tokens.borderStrong, transition: `all 150ms ${tokens.ease}` }} />
    </ButtonBase>
  );
}
function QuickActions({ user }: { user: User }) {
  const links = [
    { to: "/portal/jurnal", icon: <MenuBookOutlined />, tint: "blue", title: "Elektron jurnal", text: "Baholar va uy vazifalari" },
    { to: "/portal/oquv/davomat", icon: <FactCheckOutlined />, tint: "green", title: "Davomat hisoboti", text: "Sinflar bo‘yicha belgilar" },
    { to: "/portal/boshqaruv/akkauntlar", icon: <PendingActionsOutlined />, tint: "orange", title: "Akkauntlarni tasdiqlash", text: "Yangi so‘rovlar" },
  ] as const;
  return (
    <Section title="Tezkor amallar">
      <Stack gap={1.25}>{links.filter((l) => canOpen(user, l.to)).map((l) => <QuickLink key={l.to} {...l} />)}</Stack>
    </Section>
  );
}

/* ───────────── catalogue ───────────── */
/** need: one of these permissions, the same ones the widget's API route asks for. */
type Guarded = Widget & { need?: string[] };
const money: Guarded[] = [
  { id: "cash", title: "Kassada jami", icon: <AccountBalanceWalletOutlined />, tint: "teal", group: "Moliya", size: "s", node: <CashStat />, need: ["finance.cash.view"] },
  { id: "income", title: "Shu oy kirim", icon: <TrendingUpRounded />, tint: "blue", group: "Moliya", size: "s", node: <IncomeStat />, need: ["finance.cash.view"] },
  { id: "expense", title: "Shu oy chiqim", icon: <TrendingDownRounded />, tint: "orange", group: "Moliya", size: "s", node: <ExpenseStat />, need: ["finance.cash.view"] },
  { id: "debt", title: "Jami qarzdorlik", icon: <RequestQuoteOutlined />, tint: "red", group: "Moliya", size: "s", node: <DebtStat />, need: ["finance.debtors.view"] },
  { id: "recent-money", title: "So‘nggi tranzaksiyalar", icon: <ReceiptLongOutlined />, tint: "blue", group: "Moliya", size: "m", node: <RecentMoney />, need: ["finance.cash.view"] },
  { id: "debtors", title: "Eng katta qarzlar", icon: <RequestQuoteOutlined />, tint: "red", group: "Moliya", size: "m", node: <DebtorList />, need: ["finance.debtors.view"] },
];
const school: Guarded[] = [
  { id: "students", title: "Jami o‘quvchilar", icon: <GroupsOutlined />, tint: "blue", group: "Maktab", size: "s", node: <StudentsStat /> },
  { id: "classes", title: "Sinflar", icon: <MeetingRoomOutlined />, tint: "violet", group: "Maktab", size: "s", node: <ClassesStat /> },
  { id: "teachers", title: "O‘qituvchilar", icon: <SchoolOutlined />, tint: "teal", group: "Maktab", size: "s", node: <TeachersStat /> },
  { id: "subjects", title: "Fanlar", icon: <AutoStoriesOutlined />, tint: "green", group: "Maktab", size: "s", node: <SubjectsStat /> },
  { id: "pending", title: "Tasdiq kutayotgan akkaunt", icon: <PendingActionsOutlined />, tint: "orange", group: "Maktab", size: "s", node: <PendingStat />, need: ["accounts.view"] },
  { id: "class-size", title: "O‘rtacha sinf hajmi", icon: <CalendarMonthOutlined />, tint: "red", group: "Maktab", size: "s", node: <ClassSizeStat /> },
  { id: "achievements-pending", title: "Tasdiq kutayotgan yutuq", icon: <EmojiEventsOutlined />, tint: "orange", group: "Maktab", size: "s", node: <AchievementsStat />, need: ["achievements.view"] },
  { id: "class-table", title: "Sinflar bo‘yicha o‘quvchilar", icon: <GroupsOutlined />, tint: "blue", group: "Maktab", size: "m", node: <ClassTable /> },
  { id: "class-rating", title: "Sinflar reytingi", icon: <LeaderboardOutlined />, tint: "green", group: "Maktab", size: "m", node: <RatingList />, need: ["analytics.view"] },
  { id: "absent", title: "Bugun kelmaganlar", icon: <PersonOffOutlined />, tint: "red", group: "Davomat", size: "s", node: <AbsentStat />, need: ["analytics.view", "journal.view"] },
  { id: "attendance", title: "Bugungi davomat, foizda", icon: <EventAvailableOutlined />, tint: "green", group: "Davomat", size: "s", node: <AttendanceStat />, need: ["analytics.view"] },
  { id: "absence-board", title: "Davomat sinflar kesimida", icon: <FactCheckOutlined />, tint: "red", group: "Davomat", size: "l", node: <AbsenceBoard />, need: ["analytics.view", "journal.view"] },
  { id: "daily-lessons", title: "Kunlik darslar va davomat", icon: <CalendarViewWeekOutlined />, tint: "blue", group: "Davomat", size: "l", node: <DailyLessons />, need: ["classes.view", "analytics.view", "settings.view"] },
];
const coins: Guarded[] = [
  { id: "gifts", title: "Topshiriladigan sovg‘a soni", icon: <CardGiftcardOutlined />, tint: "orange", group: "Coin va o‘yin", size: "s", node: <GiftsStat />, need: ["coins.view"] },
  { id: "game-today", title: "Bugun NIS GAME o‘ynadi", icon: <SportsEsportsOutlined />, tint: "violet", group: "Coin va o‘yin", size: "s", node: <GameStat />, need: ["coins.view"] },
  { id: "gift-list", title: "Topshiriladigan sovg‘alar", icon: <CardGiftcardOutlined />, tint: "orange", group: "Coin va o‘yin", size: "m", node: <GiftList />, need: ["coins.view"] },
  { id: "auctions", title: "NIS auksion", icon: <GavelRounded />, tint: "orange", group: "Coin va o‘yin", size: "m", node: <LotList path="coins/admin/auctions" to="/portal/coin/gemifikatsiya" />, need: ["coins.view"] },
  { id: "game-top", title: "NIS GAME: eng kuchlilar", icon: <LeaderboardOutlined />, tint: "violet", group: "Coin va o‘yin", size: "m", node: <GameList />, need: ["coins.view"] },
];
const ADMIN_HOME = ["students", "classes", "teachers", "subjects", "pending", "class-size", "absent", "gifts", "absence-board", "daily-lessons", "class-table", "quick"];
const FINANCE_HOME = ["cash", "income", "expense", "debt", "recent-money", "debtors"];

function AdminBoard({ user }: { user: User }) {
  const { year } = useYear();
  const all: Guarded[] = [...school, ...money, ...coins, { id: "quick", title: "Tezkor amallar", icon: <BoltOutlined />, tint: "blue", group: "Maktab", size: "m", node: <QuickActions user={user} />, need: ["journal.view", "analytics.view", "accounts.view"] }];
  return (
    <HomeBoard
      user={user}
      eyebrow={year ? `${year.name} o‘quv yili` : undefined}
      title={`${greeting()}, ${firstName(user.name)}`}
      actions={
        <>
          {canOpen(user, "/portal/dars-jadvali") && (
            <Button variant="outlined" component={RouterLink} to="/portal/dars-jadvali" startIcon={<CalendarViewWeekOutlined />}>
              Dars jadvali
            </Button>
          )}
          {canOpen(user, "/portal/oquv/oquvchilar") && (
            <Button variant="contained" component={RouterLink} to="/portal/oquv/oquvchilar" startIcon={<PersonAddAltOutlined />}>
              O‘quvchi qo‘shish
            </Button>
          )}
        </>
      }
      widgets={[...all.filter((w) => !w.need || w.need.some((n) => can(user, n))), ...linkWidgets(user)]}
      defaults={ADMIN_HOME}
    />
  );
}
export const AdminHome = ({ user }: { user: User }) => <HomeData><AdminBoard user={user} /></HomeData>;

/** The accountant's home: money widgets and buttons to their pages. */
export const FinanceHome = ({ user }: { user: User }) => (
  <HomeData>
    <HomeBoard user={user} title={`${greeting()}, ${firstName(user.name)}`} widgets={[...money, ...linkWidgets(user)]} defaults={FINANCE_HOME} />
  </HomeData>
);
