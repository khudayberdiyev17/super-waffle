import type { ReactNode } from "react";
import { can, type User } from "./api";
import DashboardOutlined from "@mui/icons-material/SpaceDashboardOutlined";
import PersonAddAltOutlined from "@mui/icons-material/PersonAddAltOutlined";
import AccountBalanceOutlined from "@mui/icons-material/AccountBalanceOutlined";
import MenuBookOutlined from "@mui/icons-material/MenuBookOutlined";
import SchoolOutlined from "@mui/icons-material/SchoolOutlined";
import AssignmentOutlined from "@mui/icons-material/AssignmentTurnedInOutlined";
import CalendarViewWeekOutlined from "@mui/icons-material/CalendarViewWeekOutlined";
import ForumOutlined from "@mui/icons-material/ForumOutlined";
import HowToRegOutlined from "@mui/icons-material/HowToRegOutlined";
import QuizOutlined from "@mui/icons-material/QuizOutlined";
import BadgeOutlined from "@mui/icons-material/BadgeOutlined";
import InsightsOutlined from "@mui/icons-material/InsightsOutlined";
import AdminPanelSettingsOutlined from "@mui/icons-material/AdminPanelSettingsOutlined";
import SettingsOutlined from "@mui/icons-material/SettingsOutlined";
import VolunteerActivismOutlined from "@mui/icons-material/VolunteerActivismOutlined";
import EmojiEventsOutlined from "@mui/icons-material/EmojiEventsOutlined";
import ClassOutlined from "@mui/icons-material/ClassOutlined";
import DescriptionOutlined from "@mui/icons-material/DescriptionOutlined";
import StarOutlineRounded from "@mui/icons-material/StarOutlineRounded";
import EventAvailableOutlined from "@mui/icons-material/EventAvailableOutlined";
import PeopleOutlineRounded from "@mui/icons-material/PeopleOutlineRounded";
import AccountBalanceWalletOutlined from "@mui/icons-material/AccountBalanceWalletOutlined";
import GradingOutlined from "@mui/icons-material/GradingOutlined";
import SportsEsportsOutlined from "@mui/icons-material/SportsEsportsOutlined";
import GavelRounded from "@mui/icons-material/GavelRounded";
import PaidOutlined from "@mui/icons-material/PaidOutlined";

export type NavLeaf = { label: string; to: string; soon?: boolean; group?: string };
export type NavItem = {
  label: string;
  icon: ReactNode;
  to?: string;
  soon?: boolean;
  children?: NavLeaf[];
  description?: string;
};

const p = (s: string) => `/portal/${s}`;

const moliya: NavItem = {
    label: "Moliya",
    icon: <AccountBalanceOutlined />,
    description: "To‘lovlar, abonementlar, qarzdorlik va ish haqi hisob-kitobi.",
    children: [
      { group: "Amallar", label: "Kassa", to: p("moliya/kassa") },
      { group: "Amallar", label: "Tranzaksiyalar", to: p("moliya/tranzaksiyalar") },
      { group: "Amallar", label: "Qarzdorlar bilan ishlash", to: p("moliya/qarzdorlar") },
      { group: "Ish haqi", label: "Ish haqi", to: p("moliya/ish-haqi") },
      { group: "Ish haqi", label: "Bonus va jarima", to: p("moliya/bonus-jarima") },
      { group: "Hisobotlar", label: "Moliya hisobotlari (P&L)", to: p("moliya/hisobotlar") },
      { group: "Hisobotlar", label: "Pul oqimi", to: p("moliya/pul-oqimi") },
    ],
  };

const fullAdminNav: NavItem[] = [
  { label: "Dashboard", icon: <DashboardOutlined />, to: "/portal" },
  {
    label: "Lidlar",
    icon: <PersonAddAltOutlined />,
    to: p("lidlar"),
    soon: true,
    description: "Qabulga qiziqqan oilalar: murojaat manbasi, holat, mas’ul xodim va keyingi qadam.",
  },
  moliya,
  { label: "Jurnal", icon: <MenuBookOutlined />, to: p("jurnal") },
  {
    label: "O‘quv bo‘limi",
    icon: <SchoolOutlined />,
    children: [
      { group: "Tuzilma", label: "Sinflar", to: p("oquv/sinflar") },
      { group: "Tuzilma", label: "Fanlar", to: p("oquv/fanlar") },
      { group: "Tuzilma", label: "O‘qituvchilar", to: p("oquv/oqituvchilar") },
      { group: "O‘quvchilar", label: "O‘quvchilar", to: p("oquv/oquvchilar") },
      { group: "O‘quvchilar", label: "Arxiv", to: p("oquv/arxiv") },
      { group: "O‘quvchilar", label: "Ota-onalar", to: p("oquv/ota-onalar") },
      { group: "O‘quvchilar", label: "Sertifikatlar", to: p("oquv/sertifikatlar") },
      { group: "O‘quvchilar", label: "Shartnomalar", to: p("oquv/shartnomalar") },
      { group: "Baholash", label: "Topshiriqlar", to: p("oquv/topshiriqlar") },
      { group: "Baholash", label: "Chorak baholari", to: p("oquv/chorak-baholari") },
      { group: "Baholash", label: "Xulq baholari", to: p("oquv/xulq") },
      { group: "Baholash", label: "Tabel", to: p("oquv/tabel") },
      { group: "Nazorat", label: "Cheklist", to: p("oquv/cheklist") },
      { group: "Nazorat", label: "Davomat hisoboti", to: p("oquv/davomat") },
      { group: "Nazorat", label: "Baholar tahlili", to: p("oquv/baholar-tahlili") },
    ],
  },
  { label: "Dars jadvali", icon: <CalendarViewWeekOutlined />, to: p("dars-jadvali") },
  { label: "Ma’naviy-ma’rifiy", icon: <VolunteerActivismOutlined />, to: p("manaviy") },
  { label: "Yutuqlar", icon: <EmojiEventsOutlined />, to: p("yutuqlar") },
  { label: "Coin", icon: <PaidOutlined />, description: "Coin tizimi va sovg‘alar do‘koni.", children: [{ label: "Gemifikatsiya", to: p("coin/gemifikatsiya") }, { label: "NIS GAME", to: p("coin/nis-game") }] },
  {
    label: "Xodimlar topshiriqlari",
    icon: <AssignmentOutlined />,
    to: p("topshiriqlar"),
    soon: true,
    description: "Xodimlarga vazifa berish, muddat va bajarilish nazorati.",
  },
  {
    label: "Chat",
    icon: <ForumOutlined />,
    to: p("chat"),
    soon: true,
    description: "Ota-onalar, o‘qituvchilar va ma’muriyat o‘rtasida xavfsiz yozishma.",
  },
  {
    label: "Qabul",
    icon: <HowToRegOutlined />,
    description: "Nomzodlarni ro‘yxatga olish, qabul testlari va natijalar.",
    children: [
      { label: "Nomzodlar", to: p("qabul/nomzodlar"), soon: true },
      { label: "Test bazasi", to: p("qabul/testlar"), soon: true },
    ],
  },
  {
    label: "Imtihonlar",
    icon: <QuizOutlined />,
    description: "Mavsumiy baholash, blok testlar va natijalar tahlili.",
    children: [
      { label: "Mavsumiy baholash", to: p("imtihonlar/mavsumiy") },
      { label: "Blok test natijalari", to: p("imtihonlar/blok-test"), soon: true },
    ],
  },
  {
    label: "HR",
    icon: <BadgeOutlined />,
    description: "Xodimlar tabeli, oylik hisobi va so‘rovlar.",
    children: [
      { label: "Tabel", to: p("hr/tabel"), soon: true },
      { label: "Oylik hisobi", to: p("hr/oylik"), soon: true },
      { label: "Xodim so‘rovlari", to: p("hr/sorovlar"), soon: true },
    ],
  },
  {
    label: "Analitika",
    icon: <InsightsOutlined />,
    description: "O‘zlashtirish, davomat intizomi va o‘qituvchilar ish ko‘rsatkichlari.",
    children: [
      { group: "O‘quv natijalari", label: "O‘zlashtirish", to: p("analitika/ozlashtirish") },
      { group: "O‘quv natijalari", label: "Sinflar reytingi", to: p("analitika/reyting") },
      { group: "Davomat", label: "Davomat analitikasi", to: p("analitika/davomat") },
      { group: "Xodimlar", label: "O‘qituvchi ish hisoboti", to: p("analitika/oqituvchi") },
    ],
  },
  {
    label: "Boshqaruv",
    icon: <AdminPanelSettingsOutlined />,
    children: [
      { group: "Foydalanuvchilar", label: "Akkauntlar", to: p("boshqaruv/akkauntlar") },
      { group: "Tashkilot", label: "Xodimlar", to: p("boshqaruv/xodimlar"), soon: true },
      { group: "Tashkilot", label: "Rollar", to: p("boshqaruv/rollar") },
      { group: "Tashkilot", label: "Filiallar", to: p("boshqaruv/filiallar"), soon: true },
      { group: "Murojaatlar", label: "Taklif va shikoyatlar", to: p("boshqaruv/murojaatlar"), soon: true },
    ],
  },
  {
    label: "Sozlamalar",
    icon: <SettingsOutlined />,
    description: "Maktab profili, o‘quv jarayoni sozlamalari va integratsiyalar.",
    children: [
      { group: "O‘quv jarayoni", label: "Dars soatlari va baholash", to: p("sozlamalar/dars-soatlari") },
      { group: "O‘quv jarayoni", label: "O‘quv yili va choraklar", to: p("sozlamalar/choraklar") },
      { group: "O‘quv jarayoni", label: "Chorak bahosi qoidasi", to: p("sozlamalar/baholash-qoidasi") },
      { group: "Maktab", label: "Xabarnomalar", to: p("sozlamalar/xabarnomalar") },
      { group: "Maktab", label: "Maktab profili", to: p("sozlamalar/profil"), soon: true },
      { group: "Maktab", label: "Integratsiyalar", to: p("sozlamalar/integratsiyalar") },
    ],
  },
];

/** Unfinished modules ("soon") stay out of the menu; their routes still show the "Tez kunda" page. */
const ready = (items: NavItem[]): NavItem[] =>
  items
    .filter((i) => !i.soon)
    .map((i) => (i.children ? { ...i, children: i.children.filter((c) => !c.soon) } : i))
    .filter((i) => !i.children || i.children.length > 0);
export const adminNav = ready(fullAdminNav);

export const teacherNav: NavItem[] = [
  { label: "Bugun", icon: <DashboardOutlined />, to: "/portal" },
  { label: "Mening darslarim", icon: <ClassOutlined />, to: p("darslarim") },
  { label: "Mening sinfim", icon: <PeopleOutlineRounded />, to: p("mening-sinfim") },
  { label: "Jurnal", icon: <MenuBookOutlined />, to: p("jurnal") },
  { label: "Dars jadvali", icon: <CalendarViewWeekOutlined />, to: p("dars-jadvali") },
  { label: "Topshiriqlar", icon: <AssignmentOutlined />, to: p("topshiriqlar") },
  { label: "Mavsumiy baholash", icon: <QuizOutlined />, to: p("imtihonlar/mavsumiy") },
  { label: "Chorak baholari", icon: <GradingOutlined />, to: p("chorak-baholari") },
  { label: "Xulq va tabel", icon: <DescriptionOutlined />, children: [{ label: "Xulq baholari", to: p("xulq") }, { label: "Tabel", to: p("tabel") }] },
  { label: "O‘zlashtirish", icon: <InsightsOutlined />, to: p("ozlashtirish") },
  { label: "Ish hisobotim", icon: <AccountBalanceWalletOutlined />, to: p("ish-hisobotim") },
  { label: "Ma’naviy-ma’rifiy", icon: <VolunteerActivismOutlined />, to: p("manaviy") },
  { label: "Yutuqlar", icon: <EmojiEventsOutlined />, to: p("yutuqlar") },
  { label: "Coin berish", icon: <PaidOutlined />, to: p("coin") },
];

/** Hisobchi: money pages plus the contracts list (which lives under O‘quv for admins). */
export const financeNav: NavItem[] = [
  { label: "Bosh sahifa", icon: <DashboardOutlined />, to: "/portal" },
  { ...moliya, children: moliya.children?.map((c) => ({ ...c })) },
  { label: "Shartnomalar", icon: <DescriptionOutlined />, to: p("oquv/shartnomalar") },
];

/** Student cabinet; the parent cabinet adds tuition payments. */
export const studentNav: NavItem[] = [
  { label: "Bosh sahifa", icon: <DashboardOutlined />, to: "/portal" },
  { label: "Kundalik", icon: <MenuBookOutlined />, to: p("kundalik") },
  { label: "Coinlar va sovg‘alar", icon: <PaidOutlined />, to: p("coin") },
  { label: "NIS auksion", icon: <GavelRounded />, to: p("auksion") },
  { label: "Baholar", icon: <StarOutlineRounded />, to: p("baholar") },
  { label: "Topshiriqlar", icon: <AssignmentOutlined />, to: p("topshiriqlar") },
  { label: "Tabel", icon: <DescriptionOutlined />, to: p("tabel") },
  { label: "Davomat", icon: <EventAvailableOutlined />, to: p("davomat") },
  { label: "Dars jadvali", icon: <CalendarViewWeekOutlined />, to: p("dars-jadvali") },
  { label: "Yutuqlar", icon: <EmojiEventsOutlined />, to: p("yutuqlar") },
  { label: "O‘qituvchilar", icon: <PeopleOutlineRounded />, to: p("oqituvchilar") },
];
/** Only pupils play. */
const pupilNav: NavItem[] = [...studentNav.slice(0, 4), { label: "NIS GAME", icon: <SportsEsportsOutlined />, to: p("oyin") }, ...studentNav.slice(4)];
export const parentNav: NavItem[] = [...studentNav, { label: "To‘lovlar", icon: <AccountBalanceWalletOutlined />, to: p("tolovlar") }];

/** Permission each administrator page needs (paths under /portal/). Pages not listed are hidden from role-limited staff. */
export const PAGE_PERM: Record<string, string> = {
  "": "dashboard.view",
  "moliya/kassa": "finance.cash.view",
  "moliya/tranzaksiyalar": "finance.transactions.view",
  "moliya/qarzdorlar": "finance.debtors.view",
  "moliya/ish-haqi": "finance.payroll.view",
  "moliya/bonus-jarima": "finance.adjustments.view",
  "moliya/hisobotlar": "finance.reports.view",
  "moliya/pul-oqimi": "finance.reports.view",
  jurnal: "journal.view",
  "oquv/sinflar": "classes.view",
  "oquv/fanlar": "subjects.view",
  "oquv/oqituvchilar": "teachers.view",
  "oquv/oquvchilar": "students.view",
  "oquv/arxiv": "students.view",
  "oquv/ota-onalar": "guardians.view",
  "oquv/sertifikatlar": "certificates.view",
  "oquv/shartnomalar": "finance.contracts.view",
  "oquv/cheklist": "checklist.view",
  "oquv/topshiriqlar": "journal.view",
  "oquv/chorak-baholari": "journal.view",
  "oquv/xulq": "journal.view",
  "oquv/tabel": "journal.view",
  "sozlamalar/baholash-qoidasi": "journal.view",
  "sozlamalar/xabarnomalar": "settings.view",
  "sozlamalar/integratsiyalar": "boss",
  "oquv/davomat": "analytics.view",
  "oquv/baholar-tahlili": "analytics.view",
  "dars-jadvali": "timetable.view",
  manaviy: "pastoral.view",
  yutuqlar: "achievements.view",
  "coin/gemifikatsiya": "coins.view",
  "coin/nis-game": "coins.view",
  "imtihonlar/mavsumiy": "seasonal.view",
  "analitika/ozlashtirish": "analytics.view",
  "analitika/reyting": "analytics.view",
  "analitika/davomat": "analytics.view",
  "analitika/oqituvchi": "analytics.view",
  "boshqaruv/akkauntlar": "accounts.view",
  "boshqaruv/rollar": "boss",
  "sozlamalar/dars-soatlari": "settings.view",
  "sozlamalar/choraklar": "settings.view",
};
/** Permission for a full /portal path (nested pages use their section's key). */
export function permFor(path: string) {
  const rest = path.replace(/^\/portal\/?/, "");
  const key = Object.keys(PAGE_PERM)
    .filter((k) => rest === k || (k && rest.startsWith(k + "/")))
    .sort((a, b) => b.length - a.length)[0];
  return key === undefined ? undefined : PAGE_PERM[key];
}
export const canOpen = (user: User, path: string) => {
  if (user.role !== "ADMIN") return true;
  const need = permFor(path);
  // Role-limited staff never see pages outside the catalog (unbuilt modules included); the owner sees all.
  return need ? can(user, need) : !user.permissions;
};

function limit(items: NavItem[], user: User): NavItem[] {
  return items.flatMap((item) => {
    if (item.children) {
      const children = item.children.filter((c) => canOpen(user, c.to));
      return children.length ? [{ ...item, children }] : [];
    }
    return item.to && canOpen(user, item.to) ? [item] : [];
  });
}

export function navFor(user: User) {
  const role = user.role;
  if (role === "ADMIN") return user.permissions ? limit(adminNav, user) : adminNav;
  if (role === "PARENT") return parentNav;
  if (role === "STUDENT") return pupilNav;
  return role === "TEACHER" ? teacherNav : role === "FINANCE" ? financeNav : [];
}

/** Find the nav entry (and its parent) for a path. */
export function findNav(items: NavItem[], path: string) {
  for (const item of items) {
    if (item.to === path) return { item, leaf: undefined as NavLeaf | undefined };
    const leaf = item.children?.find((c) => c.to === path);
    if (leaf) return { item, leaf };
  }
  // Nested pages (e.g. /portal/jurnal/:id) inherit the closest parent entry.
  let best: { item: NavItem; leaf: NavLeaf | undefined; len: number } | null = null;
  for (const item of items) {
    for (const e of [item, ...(item.children ?? [])]) {
      const to = e.to;
      if (to && to !== "/portal" && path.startsWith(to + "/") && (!best || to.length > best.len))
        best = { item, leaf: e === item ? undefined : (e as NavLeaf), len: to.length };
    }
  }
  return best && { item: best.item, leaf: best.leaf };
}
