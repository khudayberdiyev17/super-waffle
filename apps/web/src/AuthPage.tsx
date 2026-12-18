import { useState } from "react";
import type { FormEvent } from "react";
import {
  Alert,
  Box,
  Button,
  IconButton,
  InputAdornment,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import VisibilityOutlined from "@mui/icons-material/VisibilityOutlined";
import VisibilityOffOutlined from "@mui/icons-material/VisibilityOffOutlined";
import CheckRounded from "@mui/icons-material/CheckRounded";
import { post, type User } from "./api";
import { Logo } from "./AppShell";
import { tokens } from "./theme";
import { formatPhone } from "./kit";
import { Robot, type RobotMood } from "./Robot";
import { WeatherChip, useWeather } from "./Weather";

const features = [
  "Dars jadvali, davomat va elektron jurnal bir joyda",
  "Ota-onalar farzandining baholari va uy vazifasini ko‘radi",
  "Har bir o‘zgarish tarixi va audit saqlanadi",
];

function PasswordField(props: { name: string; label: string; autoComplete: string; helperText?: string; minLength: number; onFocus?: () => void; onBlur?: () => void }) {
  const [show, setShow] = useState(false);
  return (
    <TextField
      name={props.name}
      label={props.label}
      type={show ? "text" : "password"}
      autoComplete={props.autoComplete}
      helperText={props.helperText}
      onFocus={props.onFocus}
      onBlur={props.onBlur}
      required
      fullWidth
      slotProps={{
        htmlInput: { minLength: props.minLength, maxLength: 128 },
        input: {
          endAdornment: (
            <InputAdornment position="end">
              <IconButton
                size="small"
                edge="end"
                aria-label={show ? "Parolni yashirish" : "Parolni ko‘rsatish"}
                onClick={() => setShow((s) => !s)}
              >
                {show ? <VisibilityOffOutlined fontSize="small" /> : <VisibilityOutlined fontSize="small" />}
              </IconButton>
            </InputAdornment>
          ),
        },
      }}
    />
  );
}

export function AuthPage({ onLogin }: { onLogin: (u: User) => void }) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [phone, setPhone] = useState("+998 "),
    [field, setField] = useState<"phone" | "password" | null>(null);
  const weather = useWeather();
  const mood: RobotMood = busy ? "busy" : error && !field ? "error" : field ?? "idle";
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    const f = new FormData(e.currentTarget);
    if (phone.replace(/\D/g, "").length !== 12) {
      setError("Telefon raqamini to‘liq kiriting: +998 va 9 ta raqam.");
      return;
    }
    setBusy(true);
    try {
      onLogin(await post("auth/login", { phone: phone.replace(/\s/g, ""), password: f.get("password") }));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Ulanishda xato");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Box sx={{ minHeight: "100vh", display: "grid", gridTemplateColumns: { xs: "1fr", md: "minmax(0,1.05fr) minmax(0,1fr)" }, bgcolor: tokens.card }}>
      {/* Brand panel */}
      <Box
        sx={{
          display: { xs: "none", md: "flex" },
          flexDirection: "column",
          justifyContent: "space-between",
          p: { md: 6, lg: 8 },
          color: "#fff",
          position: "relative",
          overflow: "hidden",
          bgcolor: tokens.sidebar,
          backgroundImage: `radial-gradient(900px 500px at 110% -10%, rgba(37,99,235,.45), transparent 60%),
            radial-gradient(600px 400px at -10% 110%, rgba(234,88,12,.18), transparent 60%)`,
          "&::after": {
            content: '""',
            position: "absolute",
            inset: 0,
            backgroundImage: "linear-gradient(rgba(255,255,255,.035) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,.035) 1px, transparent 1px)",
            backgroundSize: "44px 44px",
            maskImage: "linear-gradient(180deg, transparent, #000 30%, #000 70%, transparent)",
            pointerEvents: "none",
          },
        }}
      >
        <Stack direction="row" alignItems="flex-end" gap={{ md: 2, lg: 4 }} sx={{ position: "relative", zIndex: 1 }}>
          <Box sx={{ pb: 3 }}>
            <Logo light size={26} />
          </Box>
          <Robot mood={mood} weather={weather} size={160} />
        </Stack>
        <Box sx={{ position: "relative", zIndex: 1, maxWidth: 520 }}>
          <Typography variant="overline" sx={{ color: "#93C5FD" }}>
            Maktab va oila uchun
          </Typography>
          <Typography sx={{ fontFamily: tokens.heading, fontWeight: 600, fontSize: { md: "2.5rem", lg: "3rem" }, lineHeight: 1.1, letterSpacing: "-0.025em", mt: 1.5 }}>
            Ta’lim jarayoni — bitta aniq tizimda.
          </Typography>
          <Stack component="ul" gap={1.5} sx={{ listStyle: "none", p: 0, m: 0, mt: 4 }}>
            {features.map((f) => (
              <Stack component="li" key={f} direction="row" gap={1.5} alignItems="center">
                <Box sx={{ width: 22, height: 22, borderRadius: "50%", bgcolor: "rgba(96,165,250,.16)", color: "#93C5FD", display: "grid", placeItems: "center", flexShrink: 0 }}>
                  <CheckRounded sx={{ fontSize: 15 }} />
                </Box>
                <Typography sx={{ color: "#CBD5E1" }}>{f}</Typography>
              </Stack>
            ))}
          </Stack>
        </Box>
        <Typography variant="body2" sx={{ position: "relative", zIndex: 1, color: "#64748B" }}>
          © {new Date().getFullYear()} EduNIS · NIS AI maktabi
        </Typography>
      </Box>

      {/* Form panel */}
      <Box sx={{ display: "flex", flexDirection: "column", p: { xs: 3, sm: 5 }, position: "relative" }}>
        <Box sx={{ position: "absolute", top: { xs: 20, sm: 32 }, right: { xs: 20, sm: 32 } }}>
          <WeatherChip />
        </Box>
        <Stack direction="row" alignItems="flex-end" gap={1.5} sx={{ display: { xs: "flex", md: "none" }, mb: 3, pr: 6 }}>
          <Box sx={{ pb: 2 }}>
            <Logo />
          </Box>
          <Box sx={{ display: { xs: "none", sm: "block" } }}>
            <Robot mood={mood} weather={weather} size={96} onLight />
          </Box>
        </Stack>
        <Box sx={{ flex: 1, display: "grid", placeItems: "center" }}>
          <Box component="form" onSubmit={submit} sx={{ width: "100%", maxWidth: 400 }}>
            <Typography variant="h2" component="h1">
              Tizimga kirish
            </Typography>
            <Typography color="text.secondary" sx={{ mt: 1, mb: 3.5 }}>
              O‘qituvchi, ota-ona va o‘quvchilar uchun. Telefon raqam va maktab bergan parolni kiriting.
            </Typography>
            <Stack spacing={2.25}>
              {error && <Alert severity="error">{error}</Alert>}
              <TextField
                name="phone"
                label="Telefon raqami"
                type="tel"
                value={phone}
                onChange={(e) => {
                  setPhone(formatPhone(e.target.value));
                  setField("phone");
                }}
                onBlur={() => setField(null)}
                autoComplete="username"
                autoFocus
                required
                fullWidth
                slotProps={{ htmlInput: { maxLength: 17, inputMode: "tel" } }}
              />
              <PasswordField name="password" label="Parol" autoComplete="current-password" minLength={1} onFocus={() => setField("password")} onBlur={() => setField(null)} />
              <Button disabled={busy} type="submit" variant="contained" size="large" fullWidth>
                {busy ? "Kutilmoqda…" : "Kirish"}
              </Button>
            </Stack>
            <Typography variant="body2" color="text.secondary" sx={{ mt: 3, textAlign: "center" }}>
              Akkaunt yo‘qmi yoki parolni unutdingizmi? Maktab administratoriga murojaat qiling — akkauntlarni maktab yaratadi.
            </Typography>
          </Box>
        </Box>
      </Box>
    </Box>
  );
}
