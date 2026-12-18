import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Alert, Box, Button, Chip, Divider, Drawer, IconButton, LinearProgress, Paper, Stack, TextField, Tooltip, Typography } from "@mui/material";
import AddRounded from "@mui/icons-material/AddRounded";
import CloseRounded from "@mui/icons-material/CloseRounded";
import PersonAddAltRounded from "@mui/icons-material/PersonAddAltRounded";
import GroupsOutlined from "@mui/icons-material/GroupsOutlined";
import MenuBookOutlined from "@mui/icons-material/MenuBookOutlined";
import ScheduleRounded from "@mui/icons-material/ScheduleRounded";
import WarningAmberRounded from "@mui/icons-material/WarningAmberRounded";
import PhoneRounded from "@mui/icons-material/PhoneRounded";
import LinkOffRounded from "@mui/icons-material/LinkOffRounded";
import { post } from "../api";
import { EmptyState, NameAvatar, PageHeader, StatCard, StatusPill } from "../ui";
import { ColorDot, FormDialog, PhoneField, formatPhone, makePassword, phoneValue, SearchField, SelectField, Toolbar, WEEKDAYS_SHORT, YearSelect, hhmm, useAction, useClasses, useDebounced, useLoad, useSetup } from "../kit";
import { tokens } from "../theme";

type Assignment = {
  id: string;
  schoolClass: { id: string; name: string };
  subject: { id: string; name: string; color: string };
  group: { id: string; name: string } | null;
  weeklyLessons: number;
  slots: { weekday: number; startMinute: number; endMinute: number }[];
};
type TeacherRow = { id: string; name: string; email: string | null; phone: string | null; homerooms: { id: string; name: string }[]; assignments: Assignment[]; weeklyLessons: number };
/** Weekly hours a full-time teacher usually carries; used only to scale the load bar. */
const FULL_LOAD = 24;

export function TeachersPage() {
  const setup = useSetup();
  const [q, setQ] = useState("");
  const [subjectId, setSubjectId] = useState("");
  const [filter, setFilter] = useState<"" | "free" | "homeroom">("");
  const [openId, setOpenId] = useState<string | null>(null);
  const [create, setCreate] = useState(false);
  const dq = useDebounced(q).toLowerCase();
  const { data, loading, error, reload } = useLoad<TeacherRow[]>(setup.yearId ? `teaching/overview?yearId=${setup.yearId}` : null);
  const rows = (data ?? []).filter(
    (t) =>
      (!dq || t.name.toLowerCase().includes(dq) || t.email?.toLowerCase().includes(dq) || t.assignments.some((a) => a.subject.name.toLowerCase().includes(dq) || a.schoolClass.name.toLowerCase().includes(dq))) &&
      (!subjectId || t.assignments.some((a) => a.subject.id === subjectId)) &&
      (filter !== "free" || !t.assignments.length) &&
      (filter !== "homeroom" || t.homerooms.length > 0),
  );
  const all = data ?? [];
  const open = all.find((t) => t.id === openId) ?? null;
  return (
    <Box>
      <PageHeader
        title="O‘qituvchilar"
        actions={<Button variant="contained" startIcon={<PersonAddAltRounded />} onClick={() => setCreate(true)}>O‘qituvchi qo‘shish</Button>}
      />
      <Box sx={{ display: "grid", gap: 2, gridTemplateColumns: { xs: "1fr 1fr", md: "repeat(4, 1fr)" }, mb: 2.5 }}>
        <StatCard icon={<GroupsOutlined />} label="O‘qituvchilar" value={all.length} loading={loading && !data} onClick={() => setFilter("")} />
        <StatCard icon={<MenuBookOutlined />} tint="violet" label="Sinf rahbarlari" value={all.filter((t) => t.homerooms.length).length} loading={loading && !data} onClick={() => setFilter("homeroom")} />
        <StatCard icon={<ScheduleRounded />} tint="teal" label="Haftalik darslar" value={all.reduce((n, t) => n + t.weeklyLessons, 0)} hint={all.length ? `o‘rtacha ${Math.round(all.reduce((n, t) => n + t.weeklyLessons, 0) / all.length)} ta` : undefined} loading={loading && !data} />
        <StatCard icon={<WarningAmberRounded />} tint="orange" label="Fan biriktirilmagan" value={all.filter((t) => !t.assignments.length).length} loading={loading && !data} onClick={() => setFilter("free")} />
      </Box>
      <Toolbar actions={<YearSelect years={setup.years} value={setup.yearId} onChange={setup.setYearId} />}>
        <SearchField value={q} onChange={setQ} placeholder="Ism, fan yoki sinf" />
        <SelectField size="small" label="Fan" value={subjectId} onChange={setSubjectId} empty="Barcha fanlar" options={setup.subjects.map((s) => ({ value: s.id, label: s.name }))} sx={{ minWidth: 160 }} />
        {filter && <Chip label={filter === "free" ? "Fan biriktirilmaganlar" : "Sinf rahbarlari"} onDelete={() => setFilter("")} color="primary" variant="outlined" />}
      </Toolbar>
      {loading && !data && <LinearProgress />}
      {error && <Alert severity="error">{error}</Alert>}
      {data && !rows.length && <EmptyState title="O‘qituvchi topilmadi" description={all.length ? "Qidiruv yoki filtrni o‘zgartiring." : "“O‘qituvchi qo‘shish” tugmasidan boshlang."} />}
      <Box sx={{ display: "grid", gap: 2, gridTemplateColumns: { xs: "1fr", sm: "repeat(2, 1fr)", lg: "repeat(3, 1fr)", xl: "repeat(4, 1fr)" } }}>
        {rows.map((t) => <TeacherCard key={t.id} t={t} onOpen={() => setOpenId(t.id)} />)}
      </Box>
      <TeacherDrawer teacher={open} yearId={setup.yearId} onClose={() => setOpenId(null)} onChanged={() => void reload()} />
      <CreateTeacher open={create} onClose={() => setCreate(false)} onDone={() => { setCreate(false); void reload(); }} />
    </Box>
  );
}

function subjectsOf(t: TeacherRow) {
  const m = new Map<string, { name: string; color: string; classes: string[] }>();
  for (const a of t.assignments) {
    const s = m.get(a.subject.id) ?? { name: a.subject.name, color: a.subject.color, classes: [] };
    s.classes.push(a.group ? a.group.name : a.schoolClass.name);
    m.set(a.subject.id, s);
  }
  return [...m.values()];
}

function TeacherCard({ t, onOpen }: { t: TeacherRow; onOpen: () => void }) {
  const subjects = subjectsOf(t);
  const load = Math.min(100, (t.weeklyLessons / FULL_LOAD) * 100);
  return (
    <Paper
      variant="outlined"
      component="button"
      onClick={onOpen}
      sx={{ all: "unset", boxSizing: "border-box", cursor: "pointer", display: "flex", flexDirection: "column", gap: 1.5, p: 2, bgcolor: tokens.card, border: `1px solid ${tokens.border}`, borderRadius: `${tokens.radius}px`, transition: "border-color .15s, box-shadow .15s", "&:hover": { borderColor: tokens.borderStrong, boxShadow: "0 4px 14px rgba(15,23,42,.06)" }, "&:focus-visible": { outline: `2px solid ${tokens.primary}`, outlineOffset: 2 } }}
    >
      <Stack direction="row" gap={1.5} alignItems="center">
        <NameAvatar name={t.name} size={44} />
        <Box sx={{ minWidth: 0, flex: 1 }}>
          <Typography fontWeight={700} noWrap>{t.name}</Typography>
          <Typography variant="caption" color="text.secondary" noWrap sx={{ display: "block" }}>{t.phone ? formatPhone(t.phone) : t.email ?? "telefon kiritilmagan"}</Typography>
        </Box>
        {t.homerooms.length > 0 && <StatusPill label={t.homerooms.length === 1 ? `${t.homerooms[0].name} rahbari` : `${t.homerooms.length} sinf rahbari`} tint="violet" />}
      </Stack>
      <Box sx={{ minHeight: 52 }}>
        {subjects.length ? (
          <Stack gap={0.75}>
            {subjects.slice(0, 3).map((s) => (
              <Stack key={s.name} direction="row" gap={1} alignItems="center" sx={{ minWidth: 0 }}>
                <ColorDot color={s.color} />
                <Typography variant="body2" fontWeight={600} noWrap sx={{ flexShrink: 0 }}>{s.name}</Typography>
                <Typography variant="body2" color="text.secondary" noWrap>{s.classes.join(", ")}</Typography>
              </Stack>
            ))}
            {subjects.length > 3 && <Typography variant="caption" color="text.secondary">yana {subjects.length - 3} ta fan</Typography>}
          </Stack>
        ) : (
          <Typography variant="body2" color="warning.main">Fan biriktirilmagan</Typography>
        )}
      </Box>
      <Box>
        <Stack direction="row" justifyContent="space-between" sx={{ mb: 0.5 }}>
          <Typography variant="caption" color="text.secondary">Haftalik yuklama</Typography>
          <Typography variant="caption" fontWeight={700}>{t.weeklyLessons} soat</Typography>
        </Stack>
        <Box sx={{ height: 6, bgcolor: tokens.surface, borderRadius: "4px" }}>
          <Box sx={{ width: `${load}%`, height: "100%", bgcolor: tokens.primary, borderRadius: "0 4px 4px 0" }} />
        </Box>
      </Box>
    </Paper>
  );
}

function TeacherDrawer({ teacher: t, yearId, onClose, onChanged }: { teacher: TeacherRow | null; yearId: string; onClose: () => void; onChanged: () => void }) {
  const setup = useSetup();
  const classes = useClasses(yearId);
  const nav = useNavigate();
  const [classId, setClassId] = useState("");
  const [subjectId, setSubjectId] = useState("");
  const [revoke, setRevoke] = useState<Assignment | null>(null);
  const [reason, setReason] = useState("");
  const act = useAction();
  const week = useMemo(() => {
    const out: { day: number; items: { start: number; end: number; label: string; color: string }[] }[] = [];
    for (let d = 1; d <= 6; d++) out.push({ day: d, items: [] });
    for (const a of t?.assignments ?? [])
      for (const s of a.slots) out[s.weekday - 1]?.items.push({ start: s.startMinute, end: s.endMinute, label: `${a.group?.name ?? a.schoolClass.name} · ${a.subject.name}`, color: a.subject.color });
    out.forEach((d) => d.items.sort((x, y) => x.start - y.start));
    return out;
  }, [t]);
  const assign = async () => {
    if (!t || !classId || !subjectId) return act.setError("Sinf va fanni tanlang");
    if (await act.run(() => post("teaching/assignments", { classId, subjectId, teacherId: t.id }), "Fan biriktirildi")) {
      setClassId("");
      setSubjectId("");
      onChanged();
    }
  };
  const doRevoke = async () => {
    if (reason.trim().length < 5) return act.setError("Sabab kamida 5 belgi bo‘lsin");
    if (await act.run(() => post(`teaching/assignments/${revoke!.id}/revoke`, { reason: reason.trim() }), "Biriktirish bekor qilindi")) {
      setRevoke(null);
      setReason("");
      onChanged();
    }
  };
  return (
    <Drawer anchor="right" open={!!t} onClose={onClose} slotProps={{ paper: { sx: { width: { xs: "100%", sm: 560 } } } }}>
      {t && (
        <Stack sx={{ height: "100%" }}>
          <Stack direction="row" gap={2} alignItems="center" sx={{ p: 2.5, borderBottom: `1px solid ${tokens.border}` }}>
            <NameAvatar name={t.name} size={56} />
            <Box sx={{ flex: 1, minWidth: 0 }}>
              <Typography variant="h6" noWrap>{t.name}</Typography>
              {t.phone && <Stack direction="row" gap={0.75} alignItems="center"><PhoneRounded sx={{ fontSize: 16, color: tokens.muted }} /><Typography variant="body2" color="text.secondary">{formatPhone(t.phone)}</Typography></Stack>}
              <Stack direction="row" gap={1} sx={{ mt: 0.75 }} flexWrap="wrap">
                <StatusPill label={`${t.weeklyLessons} soat / hafta`} tint="blue" />
                {t.homerooms.map((h) => <StatusPill key={h.id} label={`${h.name} sinf rahbari`} tint="violet" />)}
              </Stack>
            </Box>
            <IconButton aria-label="Yopish" onClick={onClose}><CloseRounded /></IconButton>
          </Stack>
          <Box sx={{ p: 2.5, overflow: "auto", flex: 1 }}>
            {act.error && <Alert severity="error" sx={{ mb: 2 }}>{act.error}</Alert>}
            <Typography variant="overline" color="text.secondary">Fan va sinflar · {t.assignments.length}</Typography>
            <Paper variant="outlined" sx={{ mb: 1.5 }}>
              {t.assignments.map((a, i) => (
                <Stack key={a.id} direction="row" alignItems="center" gap={1.5} sx={{ px: 1.5, py: 1, borderTop: i ? `1px solid ${tokens.border}` : undefined }}>
                  <ColorDot color={a.subject.color} />
                  <Box sx={{ flex: 1, minWidth: 0 }}>
                    <Typography fontWeight={600} noWrap>{a.subject.name}</Typography>
                    <Typography variant="caption" color="text.secondary">{a.group ? `${a.group.name} · ` : ""}{a.schoolClass.name} · {a.weeklyLessons ? `haftasiga ${a.weeklyLessons} dars` : "jadvalda yo‘q"}</Typography>
                  </Box>
                  <Button size="small" onClick={() => nav(`/portal/jurnal/${a.id}`)}>Jurnal</Button>
                  <Tooltip title="Biriktirishni bekor qilish"><IconButton size="small" aria-label="Biriktirishni bekor qilish" onClick={() => { act.setError(""); setRevoke(a); }}><LinkOffRounded fontSize="small" /></IconButton></Tooltip>
                </Stack>
              ))}
              {!t.assignments.length && <EmptyState compact title="Fan biriktirilmagan" description="Pastdan sinf va fanni tanlab biriktiring." />}
            </Paper>
            <Stack direction={{ xs: "column", sm: "row" }} gap={1} sx={{ mb: 3 }}>
              <SelectField size="small" label="Sinf" value={classId} onChange={setClassId} options={(classes.data ?? []).map((c) => ({ value: c.id, label: c.name }))} sx={{ flex: 1 }} />
              <SelectField size="small" label="Fan" value={subjectId} onChange={setSubjectId} options={setup.subjects.filter((s) => s.active !== false).map((s) => ({ value: s.id, label: s.name }))} sx={{ flex: 1 }} />
              <Button variant="outlined" startIcon={<AddRounded />} onClick={assign} disabled={act.busy}>Biriktirish</Button>
            </Stack>
            <Divider sx={{ mb: 2 }} />
            <Typography variant="overline" color="text.secondary">Haftalik jadval</Typography>
            <Stack gap={1}>
              {week.map((d) => (
                <Stack key={d.day} direction="row" gap={1.5} alignItems="flex-start">
                  <Typography variant="body2" fontWeight={700} sx={{ width: 28, pt: 0.5, color: d.items.length ? tokens.fg : tokens.muted }}>{WEEKDAYS_SHORT[d.day - 1]}</Typography>
                  <Stack direction="row" gap={0.75} flexWrap="wrap" sx={{ flex: 1 }}>
                    {d.items.map((x, i) => (
                      <Box key={i} sx={{ px: 1, py: 0.5, borderRadius: 1.5, bgcolor: tokens.surface, borderLeft: `3px solid ${x.color}` }}>
                        <Typography variant="caption" fontWeight={700} sx={{ display: "block", lineHeight: 1.2 }}>{hhmm(x.start)}–{hhmm(x.end)}</Typography>
                        <Typography variant="caption" color="text.secondary" sx={{ lineHeight: 1.2 }}>{x.label}</Typography>
                      </Box>
                    ))}
                    {!d.items.length && <Typography variant="body2" color="text.secondary" sx={{ pt: 0.5 }}>—</Typography>}
                  </Stack>
                </Stack>
              ))}
            </Stack>
          </Box>
        </Stack>
      )}
      <FormDialog open={!!revoke} title="Biriktirishni bekor qilish" subtitle={revoke && `${revoke.schoolClass.name} · ${revoke.subject.name}`} onClose={() => { setRevoke(null); setReason(""); }} onSubmit={doRevoke} submitLabel="Bekor qilish" busy={act.busy} error={act.error}>
        <Alert severity="warning">Shu fanning kelgusi darslari jadvaldan olinadi. Jurnaldagi o‘tilgan darslar va baholar saqlanadi.</Alert>
        <TextField label="Sabab" value={reason} onChange={(e) => setReason(e.target.value)} autoFocus />
      </FormDialog>
    </Drawer>
  );
}

function CreateTeacher({ open, onClose, onDone }: { open: boolean; onClose: () => void; onDone: () => void }) {
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("+998 ");
  const [password, setPassword] = useState(makePassword());
  const act = useAction();
  const submit = async () => {
    const p = phoneValue(phone);
    if (!p) return act.setError("Telefon raqamini to‘liq kiriting");
    if (await act.run(() => post("teaching/teachers", { name: name.trim(), phone: p, password }), "O‘qituvchi qo‘shildi")) {
      alert(`Kirish ma’lumotlari:
Login: ${formatPhone(p)}
Parol: ${password}

Parolni o‘qituvchiga shaxsan bering.`);
      setName("");
      setPhone("+998 ");
      setPassword(makePassword());
      onDone();
    }
  };
  return (
    <FormDialog open={open} title="O‘qituvchi qo‘shish" subtitle="O‘qituvchi telefon raqam va parol bilan tizimga kiradi." onClose={onClose} onSubmit={submit} busy={act.busy} error={act.error}>
      <TextField label="F.I.Sh." required value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" />
      <PhoneField value={phone} onChange={setPhone} required />
      <TextField label="Boshlang‘ich parol" required value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="off" helperText="Kamida 8 belgi. O‘qituvchiga shaxsan bering." slotProps={{ htmlInput: { minLength: 8, maxLength: 128 } }} />
    </FormDialog>
  );
}
