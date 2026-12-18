import { lazy, Suspense, useState } from "react";
import { Alert, Box, Button, LinearProgress, Stack, Typography } from "@mui/material";
import LogoutRounded from "@mui/icons-material/LogoutRounded";
import RefreshRounded from "@mui/icons-material/RefreshRounded";
import VerifiedOutlined from "@mui/icons-material/VerifiedOutlined";
import HourglassTopRounded from "@mui/icons-material/HourglassTopRounded";
import BlockRounded from "@mui/icons-material/BlockRounded";
import { FamilyPortal } from "./FamilyPortal";
import { api, type User } from "./api";
import { DailyLessons } from "./AcademicOperations";
import { Logo, useLogout } from "./AppShell";
import { IconTile, NameAvatar, StatusPill } from "./ui";
import { tokens } from "./theme";

const Achievements = lazy(() => import("./Achievements").then((m) => ({ default: m.Achievements })));

/** Parent / student cabinet: single-column layout with a slim top bar. */
export function FamilyHome({ user, onLogout }: { user: User; onLogout: () => void }) {
  const [account, setAccount] = useState(user);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const logout = useLogout(onLogout, "/login");
  const status = account.approved ? "APPROVED" : account.reviewStatus;
  const state = {
    APPROVED: { tint: "green" as const, icon: <VerifiedOutlined />, label: "Tasdiqlangan", text: "Akkauntingiz tasdiqlangan. Farzandingiz ma’lumotlari quyida." },
    PENDING: { tint: "orange" as const, icon: <HourglassTopRounded />, label: "Tasdiq kutilmoqda", text: "Akkaunt yaratildi. Maktab administratori tasdiqlagach ma’lumotlar ochiladi." },
    REJECTED: { tint: "red" as const, icon: <BlockRounded />, label: "Tasdiqlanmagan", text: "Akkaunt tasdiqlanmadi. Maktab administratoriga murojaat qiling." },
  }[status];

  return (
    <Box sx={{ minHeight: "100vh" }}>
      <Box component="header" sx={{ bgcolor: tokens.card, borderBottom: `1px solid ${tokens.border}`, position: "sticky", top: 0, zIndex: 10 }}>
        <Stack direction="row" alignItems="center" justifyContent="space-between" sx={{ maxWidth: 960, mx: "auto", px: { xs: 2, md: 3 }, height: 60 }}>
          <Logo />
          <Stack direction="row" alignItems="center" gap={1.5}>
            <Stack direction="row" alignItems="center" gap={1} sx={{ display: { xs: "none", sm: "flex" } }}>
              <NameAvatar name={user.name} size={30} />
              <Typography variant="body2" fontWeight={600}>
                {user.name}
              </Typography>
            </Stack>
            <Button color="inherit" startIcon={<LogoutRounded />} onClick={logout}>
              Chiqish
            </Button>
          </Stack>
        </Stack>
      </Box>
      <Box component="main" sx={{ maxWidth: 960, mx: "auto", px: { xs: 2, md: 3 }, py: { xs: 3, md: 5 } }}>
        <Box
          sx={{
            p: { xs: 3, md: 4 },
            borderRadius: 4,
            color: "#fff",
            bgcolor: tokens.sidebar,
            backgroundImage: "radial-gradient(700px 300px at 100% 0%, rgba(37,99,235,.5), transparent 65%)",
            mb: 3,
          }}
        >
          <Typography variant="overline" sx={{ color: "#93C5FD" }}>
            {user.role === "PARENT" ? "Ota-ona kabineti" : "O‘quvchi kabineti"}
          </Typography>
          <Typography variant="h2" component="h1" sx={{ mt: 0.5 }}>
            Salom, {user.name.split(/\s+/)[0]}
          </Typography>
          <Typography sx={{ color: "#94A3B8", mt: 0.5 }}>{user.phone}</Typography>
        </Box>

        <Stack direction={{ xs: "column", sm: "row" }} gap={2} alignItems={{ sm: "center" }} sx={{ p: 2.5, mb: 3, borderRadius: 3, border: `1px solid ${tokens.border}`, bgcolor: tokens.card }}>
          <IconTile icon={state.icon} tint={state.tint} size={44} />
          <Box sx={{ flex: 1 }}>
            <StatusPill label={state.label} tint={state.tint} />
            <Typography sx={{ mt: 0.75 }}>{state.text}</Typography>
            {!account.approved && (
              <Typography variant="body2" color="text.secondary">
                O‘quvchi ma’lumotlarini bog‘lash uchun maktab administratoriga murojaat qiling.
              </Typography>
            )}
          </Box>
          {!account.approved && (
            <Button
              variant="outlined"
              startIcon={<RefreshRounded />}
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                try {
                  setAccount(await api("auth/me"));
                  setError("");
                } catch {
                  setError("Holatni yangilab bo‘lmadi. Qayta kiring yoki qayta urinib ko‘ring.");
                } finally {
                  setBusy(false);
                }
              }}
            >
              Holatni yangilash
            </Button>
          )}
        </Stack>
        {error && (
          <Alert severity="error" sx={{ mb: 3 }}>
            {error}
          </Alert>
        )}
        {account.approved && (
          <Stack gap={3}>
            <FamilyPortal student={user.role === "STUDENT"} />
            <DailyLessons family />
            <Suspense fallback={<LinearProgress />}>
              <Achievements family />
            </Suspense>
          </Stack>
        )}
      </Box>
    </Box>
  );
}
