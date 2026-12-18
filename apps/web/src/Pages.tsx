import { lazy, Suspense, type ReactNode } from "react";
import { Link as RouterLink, useLocation } from "react-router-dom";
import { Box, Button, ButtonBase, LinearProgress, Stack, Typography } from "@mui/material";
import ConstructionOutlined from "@mui/icons-material/ConstructionOutlined";
import ArrowBackRounded from "@mui/icons-material/ArrowBackRounded";
import CheckCircleOutlineRounded from "@mui/icons-material/CheckCircleOutlineRounded";
import type { User } from "./api";
import { findNav, navFor } from "./nav";
import { EmptyState, IconTile, PageHeader, Section } from "./ui";
import { tokens } from "./theme";
import type { AcademicsView } from "./Academics";

const Academics = lazy(() => import("./Academics").then((m) => ({ default: m.Academics })));
const Teaching = lazy(() => import("./Teaching").then((m) => ({ default: m.Teaching })));
const Pastoral = lazy(() => import("./Pastoral").then((m) => ({ default: m.Pastoral })));
const Achievements = lazy(() => import("./Achievements").then((m) => ({ default: m.Achievements })));
const AccountReviews = lazy(() => import("./AccountReviews").then((m) => ({ default: m.AccountReviews })));

const Lazy = ({ children }: { children: ReactNode }) => <Suspense fallback={<LinearProgress />}>{children}</Suspense>;

export const AcademicsPage = ({ view }: { view: AcademicsView }) => (
  <Lazy>
    <Academics key={view} view={view} />
  </Lazy>
);

/** Teacher-side pages: Teaching scoped to the signed-in teacher. */
export function TeacherPage({ section }: { section: "assign" | "journal" | "schedule" }) {
  const meta = {
    assign: ["Mening darslarim", "Sizga biriktirilgan sinf va fanlar. O‘quvchilar ro‘yxatini ko‘rish uchun darsni tanlang."],
    journal: ["Elektron jurnal", "Baholash yarating, ball qo‘ying va uy vazifalarini bering."],
    schedule: ["Dars jadvali", "Haftalik jadvalingiz va darslar bo‘yicha davomat."],
  }[section];
  return (
    <Box>
      <PageHeader title={meta[0]} />
      <Lazy>
        <Teaching section={section} />
      </Lazy>
    </Box>
  );
}

export function PastoralPage({ user }: { user: User }) {
  return (
    <Box>
      <PageHeader title="Ma’naviy-ma’rifiy ishlar" />
      <Lazy>
        <Pastoral admin={user.role === "ADMIN"} />
      </Lazy>
    </Box>
  );
}

export function AchievementsPage({ user }: { user: User }) {
  return (
    <Box>
      <PageHeader title="Yutuqlar" />
      <Lazy>
        <Achievements admin={user.role === "ADMIN"} />
      </Lazy>
    </Box>
  );
}

export function AccountsPage() {
  return (
    <Box>
      <PageHeader title="Akkauntlar" />
      <Lazy>
        <AccountReviews />
      </Lazy>
    </Box>
  );
}

/** Placeholder for modules whose backend is not built yet. */
export function ComingSoon({ user }: { user: User }) {
  const { pathname } = useLocation();
  const hit = findNav(navFor(user), pathname);
  if (!hit) return <NotFound />;
  const { item, leaf } = hit;
  const title = leaf?.label ?? item.label;
  const siblings = item.children?.filter((c) => c.to !== pathname) ?? [];
  return (
    <Box>
      <PageHeader eyebrow={leaf ? item.label : undefined} title={title} />
      <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", lg: "minmax(0,1.5fr) minmax(0,1fr)" }, gap: 3, alignItems: "start" }}>
        <Section>
          <Stack alignItems="center" textAlign="center" sx={{ py: { xs: 4, md: 7 }, px: 2 }}>
            <IconTile icon={<ConstructionOutlined />} tint="orange" size={56} />
            <Typography variant="h4" component="h2" sx={{ mt: 2.5 }}>
              Bu bo‘lim ishlab chiqilmoqda
            </Typography>
            <Typography color="text.secondary" sx={{ mt: 1, maxWidth: 460 }}>
              “{title}” moduli EduNIS’ning keyingi bosqichlarida qo‘shiladi. Hozircha o‘quv jarayoni bo‘limlaridan foydalaning.
            </Typography>
            <Stack direction="row" gap={1} sx={{ mt: 3 }} flexWrap="wrap" justifyContent="center">
              <Button variant="contained" component={RouterLink} to="/portal" startIcon={<ArrowBackRounded />}>
                Dashboard’ga qaytish
              </Button>
            </Stack>
          </Stack>
        </Section>
        <Stack gap={3}>
          <Section title="Hozir ishlaydigan bo‘limlar">
            <Stack gap={1}>
              {[
                ["Sinflar va o‘quvchilar", "/portal/oquv/sinflar"],
                ["Elektron jurnal", "/portal/jurnal"],
                ["Dars jadvali", "/portal/dars-jadvali"],
                ["Davomat hisoboti", "/portal/oquv/davomat"],
              ]
                .filter(([, to]) => findNav(navFor(user), to))
                .map(([label, to]) => (
                  <ButtonBase
                    key={to}
                    component={RouterLink}
                    to={to}
                    sx={{ justifyContent: "flex-start", gap: 1.25, px: 1.5, py: 1.1, borderRadius: 2, "&:hover": { bgcolor: tokens.surface }, "&.Mui-focusVisible": { outline: `2px solid ${tokens.primary}` } }}
                  >
                    <CheckCircleOutlineRounded sx={{ fontSize: 18, color: tokens.success }} />
                    <Typography fontWeight={500}>{label}</Typography>
                  </ButtonBase>
                ))}
            </Stack>
          </Section>
          {siblings.length > 0 && (
            <Section title={`${item.label}: rejadagi sahifalar`}>
              <Stack component="ul" gap={0.75} sx={{ m: 0, pl: 2.5 }}>
                {siblings.map((s) => (
                  <Typography component="li" key={s.to} color="text.secondary">
                    {s.label}
                  </Typography>
                ))}
              </Stack>
            </Section>
          )}
        </Stack>
      </Box>
    </Box>
  );
}

export function NotFound() {
  return (
    <Section>
      <EmptyState
        title="Sahifa topilmadi"
        description="Bu sahifa mavjud emas yoki sizda unga ruxsat yo‘q."
        action={
          <Button variant="contained" component={RouterLink} to="/portal">
            Bosh sahifaga
          </Button>
        }
      />
    </Section>
  );
}
