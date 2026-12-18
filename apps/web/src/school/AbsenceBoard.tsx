import { useCallback, useEffect, useState } from "react";
import {
  Alert,
  Avatar,
  Box,
  ButtonBase,
  Chip,
  Dialog,
  DialogContent,
  DialogTitle,
  IconButton,
  LinearProgress,
  Link,
  Stack,
  TextField,
  Tooltip,
  Typography,
} from "@mui/material";
import PersonOffOutlined from "@mui/icons-material/PersonOffOutlined";
import AlarmOutlined from "@mui/icons-material/AlarmOutlined";
import RefreshRounded from "@mui/icons-material/RefreshRounded";
import CloseRounded from "@mui/icons-material/CloseRounded";
import PhoneOutlined from "@mui/icons-material/PhoneOutlined";
import { api } from "../api";
import { EmptyState, IconTile, Section } from "../ui";
import { tints, tokens, type Tint } from "../theme";
import { RELATIONS } from "../kit";

type Lesson = { startMinute: number; subject: string; status: string; note: string };
type Pupil = { id: string; fullName: string; guardians: { fullName: string; phone: string; relation: string }[]; lessons: Lesson[] };
type ClassGroup = { id: string; name: string; count: number; students: Pupil[] };
type Daily = { date: string; absent: { total: number; classes: ClassGroup[] }; late: { total: number; classes: ClassGroup[] } };

const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
const STATUS: Record<string, { label: string; tint: Tint }> = {
  ABSENT: { label: "Kelmadi", tint: "red" },
  EXCUSED: { label: "Sababli", tint: "blue" },
  LATE: { label: "Kechikdi", tint: "orange" },
};

const todayIso = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Tashkent" });

/** Admin dashboard: today's absent and late pupils by class; a class opens its list with the guardians' phones. */
export function AbsenceBoard() {
  const [day, setDay] = useState(todayIso());
  const [data, setData] = useState<Daily | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState<{ kind: "absent" | "late"; group: ClassGroup } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      setData(await api(`attendance-report/daily?date=${day}`));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [day]);
  useEffect(() => {
    void load();
    // Attendance is taken lesson by lesson during the day; refresh while the dashboard stays open.
    const t = setInterval(() => void load(), 120_000);
    return () => clearInterval(t);
  }, [load]);

  const controls = (
    <Stack direction="row" alignItems="center" gap={1}>
      <TextField type="date" size="small" value={day} onChange={(e) => e.target.value && setDay(e.target.value)} inputProps={{ max: todayIso(), "aria-label": "Sana" }} sx={{ width: 160 }} />
      <Tooltip title="Yangilash">
        <IconButton aria-label="Yangilash" onClick={() => void load()}>
          <RefreshRounded />
        </IconButton>
      </Tooltip>
    </Stack>
  );

  return (
    <Section title="Bugungi davomat" subtitle={day === todayIso() ? "Sinflar kesimida, real vaqtda" : day} actions={controls}>
      {loading && !data && <LinearProgress />}
      {error && <Alert severity="error">{error}</Alert>}
      {data && (
        <Stack gap={3}>
          <Board kind="absent" title="Darsga kelmaganlar" icon={<PersonOffOutlined />} tint="red" total={data.absent.total} groups={data.absent.classes} onOpen={(g) => setOpen({ kind: "absent", group: g })} />
          <Board kind="late" title="Kechga qolgan o‘quvchilar" icon={<AlarmOutlined />} tint="orange" total={data.late.total} groups={data.late.classes} onOpen={(g) => setOpen({ kind: "late", group: g })} />
        </Stack>
      )}
      <ClassDialog state={open} onClose={() => setOpen(null)} />
    </Section>
  );
}

function Board({ title, icon, tint, total, groups, onOpen }: { kind: string; title: string; icon: React.ReactNode; tint: Tint; total: number; groups: ClassGroup[]; onOpen: (g: ClassGroup) => void }) {
  const t = tints[tint];
  return (
    <Box sx={{ border: `1px solid ${tokens.border}`, borderRadius: 3, p: 2 }}>
      <Stack direction="row" alignItems="center" gap={1.5} sx={{ mb: 1.75 }}>
        <IconTile icon={icon} tint={tint} size={36} />
        <Typography fontWeight={700} sx={{ flex: 1 }}>
          {title}
        </Typography>
        <Chip label={`${total} ta o‘quvchi`} sx={{ bgcolor: t.bg, color: t.fg, fontWeight: 700 }} />
      </Stack>
      {groups.length === 0 ? (
        <EmptyState compact title={tint === "red" ? "Hamma darsga kelgan" : "Kechikkan o‘quvchi yo‘q"} description="Yoki davomat hali olinmagan." />
      ) : (
        <Box sx={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(112px, 1fr))", gap: 1.25 }}>
          {groups.map((g) => (
            <ButtonBase
              key={g.id}
              onClick={() => onOpen(g)}
              aria-label={`${g.name}: ${g.count} ta o‘quvchi`}
              sx={{
                flexDirection: "column",
                alignItems: "flex-start",
                p: 1.5,
                borderRadius: 2.5,
                border: `1.5px solid ${t.bg}`,
                bgcolor: t.bg,
                transition: `all 150ms ${tokens.ease}`,
                "&:hover": { borderColor: t.fg, boxShadow: "0 4px 14px -6px rgba(15,23,42,.15)" },
                "&.Mui-focusVisible": { outline: `2px solid ${tokens.primary}`, outlineOffset: 2 },
              }}
            >
              <Typography fontWeight={700} sx={{ fontFamily: tokens.heading, color: tokens.fg }}>
                {g.name}
              </Typography>
              <Typography sx={{ fontSize: 22, fontWeight: 800, color: t.fg, lineHeight: 1.2, fontVariantNumeric: "tabular-nums" }}>
                {g.count} <Box component="span" sx={{ fontSize: 14, fontWeight: 600 }}>ta</Box>
              </Typography>
            </ButtonBase>
          ))}
        </Box>
      )}
    </Box>
  );
}

function ClassDialog({ state, onClose }: { state: { kind: "absent" | "late"; group: ClassGroup } | null; onClose: () => void }) {
  const g = state?.group;
  return (
    <Dialog open={!!state} onClose={onClose} fullWidth maxWidth="md">
      <DialogTitle sx={{ display: "flex", alignItems: "center", gap: 1, pr: 1 }}>
        <Box sx={{ flex: 1 }}>
          {g?.name} · {state?.kind === "late" ? "kechga qolganlar" : "darsga kelmaganlar"}
          <Typography variant="body2" color="text.secondary">
            {g?.count} ta o‘quvchi
          </Typography>
        </Box>
        <IconButton aria-label="Yopish" onClick={onClose}>
          <CloseRounded />
        </IconButton>
      </DialogTitle>
      <DialogContent dividers sx={{ p: 0 }}>
        {g?.students.map((s, i) => (
          <Box key={s.id} sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", md: "minmax(0,1.1fr) minmax(0,1fr)" }, gap: 1.5, px: 2.5, py: 1.75, borderTop: i ? `1px solid ${tokens.border}` : "none" }}>
            <Stack direction="row" gap={1.5} alignItems="flex-start">
              <Avatar sx={{ width: 36, height: 36, bgcolor: tokens.primarySoft, color: tokens.primary, fontSize: 14, fontWeight: 700 }}>
                {s.fullName
                  .split(/\s+/)
                  .slice(0, 2)
                  .map((w) => w[0])
                  .join("")}
              </Avatar>
              <Box sx={{ minWidth: 0 }}>
                <Typography fontWeight={700}>{s.fullName}</Typography>
                <Stack direction="row" flexWrap="wrap" gap={0.75} sx={{ mt: 0.5 }}>
                  {s.lessons.map((l, k) => {
                    const st = STATUS[l.status] ?? STATUS.ABSENT;
                    return (
                      <Tooltip key={k} title={l.note || ""} disableHoverListener={!l.note}>
                        <Chip size="small" label={`${hhmm(l.startMinute)} ${l.subject} · ${st.label}`} sx={{ bgcolor: tints[st.tint].bg, color: tints[st.tint].fg, fontWeight: 600 }} />
                      </Tooltip>
                    );
                  })}
                </Stack>
              </Box>
            </Stack>
            <Stack gap={0.75} justifyContent="center">
              {s.guardians.length === 0 && (
                <Typography variant="body2" color="text.secondary">
                  Ota-ona kiritilmagan
                </Typography>
              )}
              {s.guardians.map((p, k) => (
                <Stack key={k} direction="row" alignItems="center" gap={1}>
                  <PhoneOutlined sx={{ fontSize: 18, color: tokens.success }} />
                  <Link href={`tel:${p.phone}`} underline="hover" fontWeight={700} sx={{ fontVariantNumeric: "tabular-nums" }}>
                    {p.phone}
                  </Link>
                  <Typography variant="body2" color="text.secondary" noWrap>
                    {p.fullName}
                    {RELATIONS[p.relation] ? ` (${RELATIONS[p.relation]})` : ""}
                  </Typography>
                </Stack>
              ))}
            </Stack>
          </Box>
        ))}
      </DialogContent>
    </Dialog>
  );
}
