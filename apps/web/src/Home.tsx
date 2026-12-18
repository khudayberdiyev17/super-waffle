import { useEffect, useState } from "react";
import { Link as RouterLink, useNavigate } from "react-router-dom";
import {
  Alert,
  Box,
  Button,
  ButtonBase,
  LinearProgress,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Typography,
} from "@mui/material";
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
import FactCheckOutlined from "@mui/icons-material/FactCheckOutlined";
import ClassOutlined from "@mui/icons-material/ClassOutlined";
import VolunteerActivismOutlined from "@mui/icons-material/VolunteerActivismOutlined";
import type { ReactNode } from "react";
import { api, type User } from "./api";
import { DailyLessons } from "./AcademicOperations";
import { AbsenceBoard } from "./school/AbsenceBoard";
import { EmptyState, IconTile, PageHeader, Section, StatCard } from "./ui";
import { tokens, type Tint } from "./theme";

type Year = { id: string; name: string; startsOn: string; endsOn: string };
type Class = { id: string; name: string; grade: number; _count: { enrollments: number } };

function greeting() {
  const h = Number(new Date().toLocaleString("en-GB", { hour: "2-digit", hour12: false, timeZone: "Asia/Tashkent" }));
  return h < 11 ? "Xayrli tong" : h < 17 ? "Xayrli kun" : "Xayrli kech";
}
const firstName = (n: string) => n.split(/\s+/)[0] || n;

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

export function AdminHome({ user }: { user: User }) {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [data, setData] = useState<{ year?: Year; classes: Class[]; subjects: number; teachers: number; pending: number }>({
    classes: [],
    subjects: 0,
    teachers: 0,
    pending: 0,
  });
  useEffect(() => {
    let live = true;
    const on = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Tashkent" });
    (async () => {
      try {
        const [setup, teachers, pending] = await Promise.all([
          api("academics/setup"),
          api("teaching/teachers").catch(() => []),
          api("admin/accounts?status=PENDING&page=1").catch(() => ({ total: 0 })),
        ]);
        const year: Year | undefined =
          setup.years.find((y: Year) => y.startsOn.slice(0, 10) <= on && on <= y.endsOn.slice(0, 10)) ?? setup.years[0];
        const classes: Class[] = year ? await api(`academics/classes?yearId=${encodeURIComponent(year.id)}&on=${on}`) : [];
        if (live) setData({ year, classes, subjects: setup.subjects.length, teachers: teachers.length, pending: pending.total ?? 0 });
      } catch (e) {
        if (live) setError((e as Error).message);
      } finally {
        if (live) setLoading(false);
      }
    })();
    return () => {
      live = false;
    };
  }, []);

  const students = data.classes.reduce((s, c) => s + c._count.enrollments, 0);
  const top = [...data.classes].sort((a, b) => a.grade - b.grade || a.name.localeCompare(b.name)).slice(0, 8);
  const max = Math.max(1, ...data.classes.map((c) => c._count.enrollments));

  return (
    <Box>
      <PageHeader
        eyebrow={data.year ? `${data.year.name} o‘quv yili` : undefined}
        title={`${greeting()}, ${firstName(user.name)}`}
        actions={
          <>
            <Button variant="outlined" component={RouterLink} to="/portal/dars-jadvali" startIcon={<CalendarViewWeekOutlined />}>
              Dars jadvali
            </Button>
            <Button variant="contained" component={RouterLink} to="/portal/oquv/oquvchilar" startIcon={<PersonAddAltOutlined />}>
              O‘quvchi qo‘shish
            </Button>
          </>
        }
      />
      {error && (
        <Alert severity="error" sx={{ mb: 3 }}>
          {error}
        </Alert>
      )}
      <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr 1fr", lg: "repeat(3, 1fr)", xl: "repeat(6, 1fr)" }, gap: { xs: 1.5, md: 2 }, mb: 3 }}>
        <StatCard loading={loading} icon={<GroupsOutlined />} tint="blue" value={students} label="Jami o‘quvchilar" onClick={() => navigate("/portal/oquv/sinflar")} />
        <StatCard loading={loading} icon={<MeetingRoomOutlined />} tint="violet" value={data.classes.length} label="Sinflar" onClick={() => navigate("/portal/oquv/sinflar")} />
        <StatCard loading={loading} icon={<SchoolOutlined />} tint="teal" value={data.teachers} label="O‘qituvchilar" onClick={() => navigate("/portal/oquv/oqituvchilar")} />
        <StatCard loading={loading} icon={<AutoStoriesOutlined />} tint="green" value={data.subjects} label="Fanlar" onClick={() => navigate("/portal/oquv/fanlar")} />
        <StatCard
          loading={loading}
          icon={<PendingActionsOutlined />}
          tint={data.pending ? "orange" : "slate"}
          value={data.pending}
          label="Tasdiq kutayotgan akkaunt"
          onClick={() => navigate("/portal/boshqaruv/akkauntlar")}
        />
        <StatCard
          loading={loading}
          icon={<CalendarMonthOutlined />}
          tint="red"
          value={data.classes.length ? Math.round(students / data.classes.length) : 0}
          label="O‘rtacha sinf hajmi"
        />
      </Box>

      <Box sx={{ mb: 3 }}>
        <AbsenceBoard />
      </Box>

      <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", lg: "minmax(0,1.6fr) minmax(0,1fr)" }, gap: 3, alignItems: "start" }}>
        <Stack gap={3} sx={{ minWidth: 0 }}>
          <DailyLessons />
        </Stack>
        <Stack gap={3} sx={{ minWidth: 0 }}>
          <Section
            title="Sinflar bo‘yicha o‘quvchilar"
            subtitle={data.year?.name}
            actions={
              <Button size="small" component={RouterLink} to="/portal/oquv/sinflar" endIcon={<ArrowForwardRounded />}>
                Barchasi
              </Button>
            }
            padded={false}
          >
            {loading && <LinearProgress />}
            {!loading && !top.length && <EmptyState compact title="Sinf yo‘q" description="Sinflar va o‘quvchilar bo‘limida sinf yarating." />}
            {!!top.length && (
              <TableContainer>
                <Table size="small">
                  <TableHead>
                    <TableRow>
                      <TableCell>Sinf</TableCell>
                      <TableCell>O‘quvchilar</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {top.map((c) => (
                      <TableRow key={c.id} hover>
                        <TableCell sx={{ fontWeight: 600, width: 90 }}>{c.name}</TableCell>
                        <TableCell>
                          <Stack direction="row" alignItems="center" gap={1.5}>
                            <Box sx={{ flex: 1, height: 6, borderRadius: 3, bgcolor: tokens.surface, overflow: "hidden" }}>
                              <Box sx={{ width: `${(c._count.enrollments / max) * 100}%`, height: "100%", bgcolor: tokens.primary, borderRadius: 3 }} />
                            </Box>
                            <Typography variant="body2" sx={{ width: 28, textAlign: "right", fontVariantNumeric: "tabular-nums", fontWeight: 600 }}>
                              {c._count.enrollments}
                            </Typography>
                          </Stack>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </TableContainer>
            )}
          </Section>
          <Section title="Tezkor amallar">
            <Stack gap={1.25}>
              <QuickLink to="/portal/jurnal" icon={<MenuBookOutlined />} tint="blue" title="Elektron jurnal" text="Baholar va uy vazifalari" />
              <QuickLink to="/portal/oquv/davomat" icon={<FactCheckOutlined />} tint="green" title="Davomat hisoboti" text="Sinflar bo‘yicha belgilar" />
              <QuickLink to="/portal/boshqaruv/akkauntlar" icon={<PendingActionsOutlined />} tint="orange" title="Akkauntlarni tasdiqlash" text={`${data.pending} ta so‘rov kutmoqda`} />
            </Stack>
          </Section>
        </Stack>
      </Box>
    </Box>
  );
}

export function TeacherHome({ user }: { user: User }) {
  return (
    <Box>
      <PageHeader title={`${greeting()}, ${firstName(user.name)}`} />
      <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", lg: "minmax(0,1.6fr) minmax(0,1fr)" }, gap: 3, alignItems: "start" }}>
        <DailyLessons />
        <Section title="Tezkor amallar">
          <Stack gap={1.25}>
            <QuickLink to="/portal/darslarim" icon={<ClassOutlined />} tint="violet" title="Mening darslarim" text="Sinf va fanlar, o‘quvchilar ro‘yxati" />
            <QuickLink to="/portal/jurnal" icon={<MenuBookOutlined />} tint="blue" title="Elektron jurnal" text="Baho qo‘yish va uy vazifasi" />
            <QuickLink to="/portal/dars-jadvali" icon={<CalendarViewWeekOutlined />} tint="teal" title="Dars jadvali" text="Haftalik jadval va davomat" />
            <QuickLink to="/portal/manaviy" icon={<VolunteerActivismOutlined />} tint="green" title="Ma’naviy-ma’rifiy" text="Tadbirlar va murojaatlar" />
          </Stack>
        </Section>
      </Box>
    </Box>
  );
}
