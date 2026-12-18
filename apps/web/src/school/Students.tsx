import { useEffect, useState } from "react";
import { useNavigate, useParams, Link as RouterLink } from "react-router-dom";
import { Alert, Box, Button, Chip, Grid, IconButton, Paper, Skeleton, Stack, Tab, Tabs, TextField, ToggleButton, ToggleButtonGroup, Typography } from "@mui/material";
import AddRounded from "@mui/icons-material/AddRounded";
import ArrowBackRounded from "@mui/icons-material/ArrowBackRounded";
import EditOutlined from "@mui/icons-material/EditOutlined";
import Inventory2Outlined from "@mui/icons-material/Inventory2Outlined";
import RestoreRounded from "@mui/icons-material/RestoreRounded";
import DeleteOutlineRounded from "@mui/icons-material/DeleteOutlineRounded";
import EventAvailableOutlined from "@mui/icons-material/EventAvailableOutlined";
import GradeOutlined from "@mui/icons-material/GradeOutlined";
import WorkspacePremiumOutlined from "@mui/icons-material/WorkspacePremiumOutlined";
import { post } from "../api";
import { NameAvatar, PageHeader, Section, StatCard, StatusPill, uzDate, uzDateTime } from "../ui";
import { DataTable, FormDialog, SearchField, SelectField, Toolbar, useAction, useClasses, useDebounced, useLoad, useSetup, qs, LANGUAGES, RELATIONS, ColorDot, todayIso } from "../kit";
import { tokens } from "../theme";

type StudentRow = {
  id: string;
  code: string;
  fullName: string;
  gender: string | null;
  birthDate: string | null;
  phone: string | null;
  archivedAt: string | null;
  archiveReason: string | null;
  currentClass: { id: string; name: string; homeroomTeacher: { name: string } | null } | null;
  lastClass: { id: string; name: string; grade: number } | null;
  guardians: { id: string; fullName: string; phone: string; relation: string }[];
};
type GuardianInput = { fullName: string; phone: string; relation: string };
type StudentForm = { lastName: string; firstName: string; middleName: string; gender: string; birthDate: string; phone: string; language: string; classId: string; address: string; note: string; guardians: GuardianInput[] };
const blank: StudentForm = { lastName: "", firstName: "", middleName: "", gender: "M", birthDate: "", phone: "", language: "uz", classId: "", address: "", note: "", guardians: [{ fullName: "", phone: "", relation: "FATHER" }] };

function fullNameOf(f: StudentForm) {
  const suffix = f.middleName.trim() && !/(o‘g‘li|o'g'li|qizi)$/i.test(f.middleName.trim()) ? (f.gender === "F" ? " qizi" : " o‘g‘li") : "";
  return [f.lastName, f.firstName, f.middleName ? f.middleName.trim() + suffix : ""].map((s) => s.trim()).filter(Boolean).join(" ");
}

/** Shared create / edit dialog for a student. */
function StudentDialog({ open, onClose, onSaved, initial, studentId }: { open: boolean; onClose: () => void; onSaved: (id: string) => void; initial?: Partial<StudentForm> & { fullName?: string }; studentId?: string }) {
  const { yearId } = useSetup();
  const classes = useClasses(yearId);
  const [tab, setTab] = useState(0);
  const [f, setF] = useState<StudentForm>(blank);
  const act = useAction();
  useEffect(() => {
    if (!open) return;
    setTab(0);
    act.setError("");
    if (initial?.fullName) {
      const [lastName = "", firstName = "", ...rest] = initial.fullName.split(" ");
      setF({ ...blank, ...initial, lastName, firstName, middleName: rest.join(" "), guardians: [] });
    } else setF({ ...blank, ...initial });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  const set = <K extends keyof StudentForm>(k: K, v: StudentForm[K]) => setF((x) => ({ ...x, [k]: v }));
  const save = async () => {
    if (!f.lastName.trim() || !f.firstName.trim()) {
      setTab(0);
      act.setError("Familiya va ismni kiriting");
      return;
    }
    const base = { fullName: fullNameOf(f), gender: f.gender, birthDate: f.birthDate || undefined, phone: f.phone || undefined, address: f.address || undefined, language: f.language, note: f.note || undefined };
    const guardians = f.guardians.filter((g) => g.fullName.trim() || g.phone.trim());
    const r = await act.run(
      () => (studentId ? post(`students/${studentId}/update`, base) : post("students", { ...base, classId: f.classId || undefined, guardians })),
      studentId ? "O‘quvchi ma’lumotlari yangilandi" : "O‘quvchi qo‘shildi",
    );
    if (r) onSaved(r.id);
  };
  return (
    <FormDialog open={open} title={studentId ? "O‘quvchini tahrirlash" : "Yangi o‘quvchi"} onClose={onClose} onSubmit={save} busy={act.busy} error={act.error} maxWidth="md">
      {!studentId && (
        <Tabs value={tab} onChange={(_, v) => setTab(v)} sx={{ mt: -1 }}>
          <Tab label="Shaxsiy" />
          <Tab label={`Yaqinlari · ${f.guardians.filter((g) => g.fullName).length}`} />
        </Tabs>
      )}
      {tab === 0 ? (
        <Stack gap={2}>
          <Grid container spacing={2}>
            <Grid size={{ xs: 12, sm: 4 }}><TextField label="Familiya" required fullWidth value={f.lastName} onChange={(e) => set("lastName", e.target.value)} autoFocus /></Grid>
            <Grid size={{ xs: 12, sm: 4 }}><TextField label="Ism" required fullWidth value={f.firstName} onChange={(e) => set("firstName", e.target.value)} /></Grid>
            <Grid size={{ xs: 12, sm: 4 }}><TextField label="Otasining ismi" fullWidth value={f.middleName} onChange={(e) => set("middleName", e.target.value)} helperText="“o‘g‘li / qizi” jinsga qarab qo‘shiladi" /></Grid>
          </Grid>
          <Stack direction={{ xs: "column", sm: "row" }} gap={2} alignItems={{ sm: "center" }}>
            <ToggleButtonGroup exclusive value={f.gender} onChange={(_, v) => v && set("gender", v)} size="small" aria-label="Jinsi">
              <ToggleButton value="M">O‘g‘il</ToggleButton>
              <ToggleButton value="F">Qiz</ToggleButton>
            </ToggleButtonGroup>
            <TextField label="Tug‘ilgan sana" type="date" value={f.birthDate} onChange={(e) => set("birthDate", e.target.value)} slotProps={{ inputLabel: { shrink: true } }} sx={{ flex: 1 }} />
            <TextField label="Telefon" placeholder="+998 90 123 45 67" value={f.phone} onChange={(e) => set("phone", e.target.value)} sx={{ flex: 1 }} />
          </Stack>
          <Stack direction={{ xs: "column", sm: "row" }} gap={2}>
            <SelectField label="Ta’lim tili" fullWidth value={f.language} onChange={(v) => set("language", v)} options={Object.entries(LANGUAGES).map(([value, label]) => ({ value, label }))} />
            {!studentId && <SelectField label="Sinf (ixtiyoriy)" fullWidth value={f.classId} onChange={(v) => set("classId", v)} empty="Sinfsiz" options={(classes.data ?? []).map((c) => ({ value: c.id, label: `${c.name} · ${c._count?.enrollments ?? 0}${c.maxStudents ? "/" + c.maxStudents : ""} o‘quvchi` }))} />}
          </Stack>
          <TextField label="Manzil (ko‘cha, uy)" value={f.address} onChange={(e) => set("address", e.target.value)} />
          <TextField label="Qo‘shimcha izoh" multiline minRows={2} value={f.note} onChange={(e) => set("note", e.target.value)} />
        </Stack>
      ) : (
        <Stack gap={2}>
          {f.guardians.map((g, i) => (
            <Paper key={i} variant="outlined" sx={{ p: 2 }}>
              <Stack direction={{ xs: "column", sm: "row" }} gap={2} alignItems={{ sm: "center" }}>
                <TextField label="To‘liq ismi" fullWidth value={g.fullName} onChange={(e) => set("guardians", f.guardians.map((x, j) => (j === i ? { ...x, fullName: e.target.value } : x)))} />
                <TextField label="Telefon" fullWidth placeholder="+998…" value={g.phone} onChange={(e) => set("guardians", f.guardians.map((x, j) => (j === i ? { ...x, phone: e.target.value } : x)))} />
                <SelectField label="Kim" value={g.relation} onChange={(v) => set("guardians", f.guardians.map((x, j) => (j === i ? { ...x, relation: v } : x)))} options={Object.entries(RELATIONS).map(([value, label]) => ({ value, label }))} sx={{ minWidth: 150 }} />
                <IconButton aria-label="Olib tashlash" onClick={() => set("guardians", f.guardians.filter((_, j) => j !== i))}><DeleteOutlineRounded /></IconButton>
              </Stack>
            </Paper>
          ))}
          <Button startIcon={<AddRounded />} onClick={() => set("guardians", [...f.guardians, { fullName: "", phone: "", relation: "MOTHER" }])} sx={{ alignSelf: "flex-start" }} disabled={f.guardians.length >= 6}>
            Yaqin qo‘shish
          </Button>
        </Stack>
      )}
    </FormDialog>
  );
}

function ArchiveDialog({ student, onClose, onDone }: { student: { id: string; fullName: string } | null; onClose: () => void; onDone: () => void }) {
  const [reason, setReason] = useState("");
  const [on, setOn] = useState(todayIso());
  const act = useAction();
  useEffect(() => {
    setReason("");
    setOn(todayIso());
    act.setError("");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [student]);
  const REASONS = ["Boshqa maktabga o‘tdi", "Oilaviy sabab", "Bitirdi", "Yashash joyi o‘zgardi", "Moliyaviy sabab"];
  return (
    <FormDialog open={!!student} title="O‘quvchini arxivlash" subtitle={student?.fullName} onClose={onClose} busy={act.busy} error={act.error} submitLabel="Arxivlash" onSubmit={async () => { if (await act.run(() => post(`students/${student!.id}/archive`, { reason, on }), "O‘quvchi arxivlandi")) onDone(); }}>
      <Alert severity="info">Sinf a’zoligi tanlangan sanada yopiladi, guruhlardan chiqariladi. Baho va davomat tarixi saqlanadi.</Alert>
      <Stack direction="row" gap={1} flexWrap="wrap">
        {REASONS.map((r) => <Chip key={r} label={r} onClick={() => setReason(r)} color={reason === r ? "primary" : "default"} />)}
      </Stack>
      <TextField label="Arxivlash sababi" required value={reason} onChange={(e) => setReason(e.target.value)} />
      <TextField label="Sana" type="date" value={on} onChange={(e) => setOn(e.target.value)} slotProps={{ inputLabel: { shrink: true } }} />
    </FormDialog>
  );
}

export function StudentsPage({ archived = false }: { archived?: boolean }) {
  const navigate = useNavigate();
  const { yearId } = useSetup();
  const classes = useClasses(yearId);
  const [status, setStatus] = useState<"active" | "noclass">("active");
  const [q, setQ] = useState("");
  const [classId, setClassId] = useState("");
  const [page, setPage] = useState(1);
  const dq = useDebounced(q);
  const path = `students${qs({ q: dq, status: archived ? "archived" : status, classId: archived ? "" : classId, page })}`;
  const { data, loading, error, reload } = useLoad<{ items: StudentRow[]; total: number; counts: { active: number; archived: number; noClass: number } }>(path);
  const [creating, setCreating] = useState(false);
  const [archiving, setArchiving] = useState<StudentRow | null>(null);
  const act = useAction();
  useEffect(() => setPage(1), [dq, status, classId]);
  const restore = async (s: StudentRow) => {
    if (await act.run(() => post(`students/${s.id}/restore`, {}), `${s.fullName} arxivdan tiklandi`)) void reload();
  };
  return (
    <Box>
      <PageHeader
        title={archived ? "Arxiv o‘quvchilar" : "O‘quvchilar"}
        actions={!archived && <Button variant="contained" startIcon={<AddRounded />} onClick={() => setCreating(true)}>O‘quvchi qo‘shish</Button>}
      />
      {act.error && <Alert severity="error" sx={{ mb: 2 }}>{act.error}</Alert>}
      <Toolbar
        actions={
          !archived && (
            <ToggleButtonGroup size="small" exclusive value={status} onChange={(_, v) => v && setStatus(v)}>
              <ToggleButton value="active">Hammasi · {data?.counts.active ?? "…"}</ToggleButton>
              <ToggleButton value="noclass">Sinfsiz · {data?.counts.noClass ?? "…"}</ToggleButton>
            </ToggleButtonGroup>
          )
        }
      >
        <SearchField value={q} onChange={setQ} placeholder="Ism, kod yoki telefon" />
        {!archived && status === "active" && <SelectField size="small" label="Sinf" value={classId} onChange={setClassId} empty="Barcha sinflar" options={(classes.data ?? []).map((c) => ({ value: c.id, label: c.name }))} sx={{ minWidth: 150 }} />}
      </Toolbar>
      <DataTable
        rows={data?.items}
        loading={loading}
        error={error}
        rowKey={(s) => s.id}
        page={page}
        total={data?.total}
        onPage={setPage}
        onRowClick={(s) => navigate(`/portal/oquv/oquvchilar/${s.id}`)}
        empty={archived ? "Arxivda o‘quvchi yo‘q" : "O‘quvchi topilmadi"}
        minWidth={900}
        columns={[
          { key: "n", label: "№", width: 56, render: (_, i) => (page - 1) * 25 + i + 1 },
          { key: "name", label: "F.I.SH", render: (s) => <Stack direction="row" gap={1.25} alignItems="center"><NameAvatar name={s.fullName} /><Box><Typography fontWeight={600}>{s.fullName}</Typography><Typography variant="caption" color="text.secondary">{s.code}</Typography></Box></Stack> },
          ...(archived
            ? [
                { key: "last", label: "Oxirgi sinfi", render: (s: StudentRow) => s.lastClass?.name ?? "—" },
                { key: "at", label: "Arxivlangan sana", render: (s: StudentRow) => (s.archivedAt ? uzDateTime(s.archivedAt) : "—") },
                { key: "why", label: "Sababi", render: (s: StudentRow) => s.archiveReason ?? "—" },
                { key: "phone", label: "Telefon", render: (s: StudentRow) => s.phone ?? s.guardians[0]?.phone ?? "—" },
                { key: "r", label: "", align: "right" as const, render: (s: StudentRow) => <Button size="small" startIcon={<RestoreRounded />} onClick={(e) => { e.stopPropagation(); void restore(s); }}>Tiklash</Button> },
              ]
            : [
                { key: "class", label: "Sinf", render: (s: StudentRow) => (s.currentClass ? <Chip size="small" label={s.currentClass.name} /> : <StatusPill label="Sinfsiz" tint="orange" />) },
                { key: "hr", label: "Sinf rahbari", render: (s: StudentRow) => s.currentClass?.homeroomTeacher?.name ?? "—" },
                { key: "g", label: "Yaqinlari", render: (s: StudentRow) => (s.guardians.length ? `${s.guardians[0].fullName}${s.guardians.length > 1 ? ` +${s.guardians.length - 1}` : ""}` : "—") },
                { key: "phone", label: "Telefon raqami", render: (s: StudentRow) => <Typography variant="body2" sx={{ whiteSpace: "nowrap" }}>{s.phone ?? s.guardians[0]?.phone ?? "—"}</Typography> },
                { key: "st", label: "Status", render: () => <StatusPill label="Faol" tint="green" /> },
                { key: "a", label: "", align: "right" as const, render: (s: StudentRow) => <IconButton size="small" aria-label="Arxivlash" title="Arxivlash" onClick={(e) => { e.stopPropagation(); setArchiving(s); }}><Inventory2Outlined fontSize="small" /></IconButton> },
              ]),
        ]}
      />
      <StudentDialog open={creating} onClose={() => setCreating(false)} onSaved={() => { setCreating(false); void reload(); }} />
      <ArchiveDialog student={archiving} onClose={() => setArchiving(null)} onDone={() => { setArchiving(null); void reload(); }} />
    </Box>
  );
}

/* ───────────── Student profile ───────────── */
type Profile = {
  id: string;
  code: string;
  fullName: string;
  gender: string | null;
  birthDate: string | null;
  phone: string | null;
  address: string;
  language: string;
  note: string;
  archivedAt: string | null;
  archiveReason: string | null;
  createdAt: string;
  enrollments: { id: string; startsOn: string | null; endsOn: string | null; schoolClass: { id: string; name: string; homeroomTeacher: { name: string } | null }; year: { name: string } }[];
  guardians: { id: string; fullName: string; phone: string; relation: string; email: string | null }[];
  groups: { id: string; name: string; level: string; subject: { name: string } | null }[];
  certificates: { id: string; number: string; score: number | null; issuedOn: string; expiresOn: string; subject: { name: string }; type: { name: string } }[];
  stats: { attendance: Record<string, number>; marksCount: number; averageMark: number | null; maxMark: number };
  recentMarks: { id: string; mark: number; comment: string; date: string; topic: string; subject: { name: string; color: string }; teacher: string }[];
};
export function StudentProfilePage() {
  const { id = "" } = useParams();
  const { data: s, loading, error, reload } = useLoad<Profile>(`students/${id}`);
  const [tab, setTab] = useState(0);
  const [editing, setEditing] = useState(false);
  const [archiving, setArchiving] = useState(false);
  const [guardian, setGuardian] = useState<null | GuardianInput>(null);
  const act = useAction();
  if (error) return <Alert severity="error">{error}</Alert>;
  if (!s) return <Stack gap={2}><Skeleton height={80} /><Skeleton height={240} /></Stack>;
  const a = s.stats.attendance;
  const held = (a.PRESENT ?? 0) + (a.LATE ?? 0) + (a.ABSENT ?? 0) + (a.EXCUSED ?? 0);
  const attendancePct = held ? Math.round((((a.PRESENT ?? 0) + (a.LATE ?? 0)) / held) * 1000) / 10 : null;
  const today = todayIso();
  const current = s.enrollments.find((e) => (!e.startsOn || e.startsOn.slice(0, 10) <= today) && (!e.endsOn || e.endsOn.slice(0, 10) >= today));
  const Field = ({ label, value }: { label: string; value: React.ReactNode }) => (
    <Box>
      <Typography variant="caption" color="text.secondary">{label}</Typography>
      <Typography>{value || "—"}</Typography>
    </Box>
  );
  return (
    <Box>
      <Button component={RouterLink} to={s.archivedAt ? "/portal/oquv/arxiv" : "/portal/oquv/oquvchilar"} startIcon={<ArrowBackRounded />} color="inherit" sx={{ mb: 1.5 }}>
        {s.archivedAt ? "Arxiv o‘quvchilar" : "O‘quvchilar"}
      </Button>
      <Paper variant="outlined" sx={{ p: 3, mb: 3 }}>
        <Stack direction={{ xs: "column", md: "row" }} gap={2.5} alignItems={{ md: "center" }}>
          <NameAvatar name={s.fullName} size={64} />
          <Box sx={{ flex: 1, minWidth: 0 }}>
            <Typography variant="h4" component="h1">{s.fullName}</Typography>
            <Stack direction="row" gap={1} flexWrap="wrap" alignItems="center" sx={{ mt: 1 }}>
              <StatusPill label={s.code} />
              {current ? <StatusPill label={`${current.schoolClass.name} sinf`} tint="blue" /> : <StatusPill label="Sinfsiz" tint="orange" />}
              {s.archivedAt ? <StatusPill label={`Arxivda · ${s.archiveReason ?? ""}`} tint="red" /> : <StatusPill label="Faol" tint="green" />}
              {current?.schoolClass.homeroomTeacher && <Typography variant="body2" color="text.secondary">Sinf rahbari: {current.schoolClass.homeroomTeacher.name}</Typography>}
            </Stack>
          </Box>
          <Stack direction="row" gap={1}>
            <Button variant="outlined" startIcon={<EditOutlined />} onClick={() => setEditing(true)}>Tahrirlash</Button>
            {s.archivedAt ? (
              <Button variant="outlined" startIcon={<RestoreRounded />} onClick={async () => { if (await act.run(() => post(`students/${s.id}/restore`, {}), "O‘quvchi tiklandi")) void reload(); }}>Tiklash</Button>
            ) : (
              <Button variant="outlined" color="error" startIcon={<Inventory2Outlined />} onClick={() => setArchiving(true)}>Arxivlash</Button>
            )}
          </Stack>
        </Stack>
      </Paper>
      {act.error && <Alert severity="error" sx={{ mb: 2 }}>{act.error}</Alert>}
      <Grid container spacing={2} sx={{ mb: 3 }}>
        <Grid size={{ xs: 12, sm: 4 }}><StatCard icon={<EventAvailableOutlined />} label="Davomat" value={attendancePct === null ? "—" : `${attendancePct}%`} hint={`${held} darsdan ${(a.PRESENT ?? 0) + (a.LATE ?? 0)} tasida qatnashgan`} tint="green" loading={loading} /></Grid>
        <Grid size={{ xs: 12, sm: 4 }}><StatCard icon={<GradeOutlined />} label="O‘rtacha baho" value={s.stats.averageMark === null ? "—" : `${Math.round(s.stats.averageMark * 100) / 100} / ${s.stats.maxMark}`} hint={`${s.stats.marksCount} ta baho`} tint="blue" /></Grid>
        <Grid size={{ xs: 12, sm: 4 }}><StatCard icon={<WorkspacePremiumOutlined />} label="Sertifikatlar" value={s.certificates.length} hint={s.certificates[0] ? `${s.certificates[0].type.name} · ${s.certificates[0].subject.name}` : "Hali yo‘q"} tint="violet" /></Grid>
      </Grid>
      <Tabs value={tab} onChange={(_, v) => setTab(v)} sx={{ mb: 2 }} variant="scrollable">
        <Tab label="Ma’lumotlar" />
        <Tab label={`Yaqinlari · ${s.guardians.length}`} />
        <Tab label="Baholar" />
        <Tab label="Sinflar tarixi" />
        <Tab label={`Guruhlar · ${s.groups.length}`} />
        <Tab label={`Sertifikatlar · ${s.certificates.length}`} />
      </Tabs>
      {tab === 0 && (
        <Section>
          <Grid container spacing={3}>
            <Grid size={{ xs: 12, sm: 6, md: 4 }}><Field label="Jinsi" value={s.gender === "F" ? "Qiz" : s.gender === "M" ? "O‘g‘il" : null} /></Grid>
            <Grid size={{ xs: 12, sm: 6, md: 4 }}><Field label="Tug‘ilgan sana" value={s.birthDate ? uzDate(s.birthDate.slice(0, 10), { year: true }) : null} /></Grid>
            <Grid size={{ xs: 12, sm: 6, md: 4 }}><Field label="Telefon" value={s.phone} /></Grid>
            <Grid size={{ xs: 12, sm: 6, md: 4 }}><Field label="Ta’lim tili" value={LANGUAGES[s.language]} /></Grid>
            <Grid size={{ xs: 12, sm: 6, md: 8 }}><Field label="Manzil" value={s.address} /></Grid>
            <Grid size={{ xs: 12, sm: 6, md: 4 }}><Field label="Ro‘yxatga olingan" value={uzDateTime(s.createdAt)} /></Grid>
            <Grid size={{ xs: 12 }}><Field label="Izoh" value={s.note} /></Grid>
          </Grid>
        </Section>
      )}
      {tab === 1 && (
        <Section title="Yaqinlari" actions={<Button startIcon={<AddRounded />} onClick={() => setGuardian({ fullName: "", phone: "", relation: "FATHER" })}>Qo‘shish</Button>}>
          {s.guardians.length ? (
            <Stack gap={1.5}>
              {s.guardians.map((g) => (
                <Stack key={g.id} direction="row" gap={1.5} alignItems="center" sx={{ p: 1.5, border: `1px solid ${tokens.border}`, borderRadius: 2 }}>
                  <NameAvatar name={g.fullName} />
                  <Box sx={{ flex: 1 }}>
                    <Typography fontWeight={600}>{g.fullName}</Typography>
                    <Typography variant="body2" color="text.secondary">{RELATIONS[g.relation] ?? g.relation} · {g.phone}{g.email ? ` · ${g.email}` : ""}</Typography>
                  </Box>
                  <Button size="small" href={`tel:${g.phone}`}>Qo‘ng‘iroq</Button>
                </Stack>
              ))}
            </Stack>
          ) : (
            <Typography color="text.secondary">Yaqinlar kiritilmagan.</Typography>
          )}
        </Section>
      )}
      {tab === 2 && (
        <DataTable
          rows={s.recentMarks}
          rowKey={(m) => m.id}
          empty="Hali baho qo‘yilmagan"
          minWidth={640}
          columns={[
            { key: "d", label: "Sana", render: (m) => uzDate(m.date.slice(0, 10)) },
            { key: "s", label: "Fan", render: (m) => <Stack direction="row" gap={1} alignItems="center"><ColorDot color={m.subject.color} />{m.subject.name}</Stack> },
            { key: "m", label: "Baho", render: (m) => <Typography fontWeight={700}>{m.mark}</Typography> },
            { key: "t", label: "Mavzu", render: (m) => m.topic || "—" },
            { key: "c", label: "Izoh", render: (m) => m.comment || "—" },
            { key: "tc", label: "O‘qituvchi", render: (m) => m.teacher },
          ]}
        />
      )}
      {tab === 3 && (
        <DataTable
          rows={s.enrollments}
          rowKey={(e) => e.id}
          empty="Sinfga biriktirilmagan"
          minWidth={560}
          columns={[
            { key: "y", label: "O‘quv yili", render: (e) => e.year.name },
            { key: "c", label: "Sinf", render: (e) => <Typography fontWeight={600}>{e.schoolClass.name}</Typography> },
            { key: "from", label: "Boshlangan", render: (e) => (e.startsOn ? uzDate(e.startsOn.slice(0, 10), { year: true }) : "—") },
            { key: "to", label: "Tugagan", render: (e) => (e.endsOn ? uzDate(e.endsOn.slice(0, 10), { year: true }) : "—") },
          ]}
        />
      )}
      {tab === 4 && (
        <Section>
          {s.groups.length ? <Stack direction="row" gap={1} flexWrap="wrap">{s.groups.map((g) => <Chip key={g.id} label={`${g.subject?.name ?? "Umumiy"} · ${g.name}`} />)}</Stack> : <Typography color="text.secondary">O‘quvchi hech qaysi guruhda emas.</Typography>}
        </Section>
      )}
      {tab === 5 && (
        <DataTable
          rows={s.certificates}
          rowKey={(c) => c.id}
          empty="Sertifikatlar yo‘q"
          minWidth={560}
          columns={[
            { key: "t", label: "Turi", render: (c) => c.type.name },
            { key: "s", label: "Fan", render: (c) => c.subject.name },
            { key: "n", label: "Raqami", render: (c) => c.number || "—" },
            { key: "b", label: "Bali", render: (c) => c.score ?? "—" },
            { key: "e", label: "Amal qiladi", render: (c) => uzDate(c.expiresOn.slice(0, 10), { year: true }) },
          ]}
        />
      )}
      <StudentDialog open={editing} studentId={s.id} initial={{ fullName: s.fullName, gender: s.gender ?? "M", birthDate: s.birthDate?.slice(0, 10) ?? "", phone: s.phone ?? "", language: s.language, address: s.address, note: s.note }} onClose={() => setEditing(false)} onSaved={() => { setEditing(false); void reload(); }} />
      <ArchiveDialog student={archiving ? s : null} onClose={() => setArchiving(false)} onDone={() => { setArchiving(false); void reload(); }} />
      <FormDialog open={!!guardian} title="Yaqin qo‘shish" onClose={() => setGuardian(null)} busy={act.busy} error={act.error} onSubmit={async () => { if (await act.run(() => post(`students/${s.id}/guardians`, guardian), "Yaqin qo‘shildi")) { setGuardian(null); void reload(); } }}>
        <TextField label="To‘liq ismi" required value={guardian?.fullName ?? ""} onChange={(e) => setGuardian(guardian && { ...guardian, fullName: e.target.value })} />
        <TextField label="Telefon" required placeholder="+998…" value={guardian?.phone ?? ""} onChange={(e) => setGuardian(guardian && { ...guardian, phone: e.target.value })} />
        <SelectField label="Kim" value={guardian?.relation ?? "FATHER"} onChange={(v) => setGuardian(guardian && { ...guardian, relation: v })} options={Object.entries(RELATIONS).map(([value, label]) => ({ value, label }))} />
      </FormDialog>
    </Box>
  );
}
