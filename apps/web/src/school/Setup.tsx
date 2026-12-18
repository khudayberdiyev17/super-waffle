import { useEffect, useState } from "react";
import { Alert, Box, Button, Chip, FormControlLabel, IconButton, Stack, Switch, TextField, Tooltip, Typography } from "@mui/material";
import AddRounded from "@mui/icons-material/AddRounded";
import EditOutlined from "@mui/icons-material/EditOutlined";
import DeleteOutlineRounded from "@mui/icons-material/DeleteOutlineRounded";
import MeetingRoomOutlined from "@mui/icons-material/MeetingRoomOutlined";
import { post } from "../api";
import { PageHeader, Section, StatusPill, uzDate } from "../ui";
import { DataTable, FormDialog, SearchField, Toolbar, useAction, useLoad, ColorDot, hhmm, useDebounced, qs, SelectField, RELATIONS, useSetup, useTeachers, type Subject } from "../kit";

/* ───────────── Xonalar ───────────── */
type Room = { id: string; name: string; building: string; capacity: number | null; _count: { slots: number; classes: number } };
export function RoomsPage() {
  const { data, loading, error, reload } = useLoad<Room[]>("school/rooms");
  const [q, setQ] = useState("");
  const [dialog, setDialog] = useState<null | { room?: Room }>(null);
  const [form, setForm] = useState({ mode: "bulk", count: "10", name: "", building: "", capacity: "" });
  const act = useAction();
  const rows = (data ?? []).filter((r) => !q || `${r.building} ${r.name}`.toLowerCase().includes(q.toLowerCase()));
  const open = (room?: Room) => {
    act.setError("");
    setForm(room ? { mode: "one", count: "", name: room.name, building: room.building, capacity: room.capacity ? String(room.capacity) : "" } : { mode: "bulk", count: "10", name: "", building: "", capacity: "" });
    setDialog({ room });
  };
  const save = async () => {
    const capacity = form.capacity ? Number(form.capacity) : null;
    const r = await act.run(
      () =>
        dialog?.room
          ? post(`school/rooms/${dialog.room.id}/update`, { name: form.name, building: form.building, capacity })
          : post("school/rooms", form.mode === "bulk" ? { count: Number(form.count), building: form.building, capacity } : { name: form.name, building: form.building, capacity }),
      dialog?.room ? "Xona yangilandi" : "Xonalar qo‘shildi",
    );
    if (r) {
      setDialog(null);
      void reload();
    }
  };
  const remove = async (r: Room) => {
    if (!confirm(`${r.building ? r.building + " · " : ""}${r.name} xonasini o‘chirasizmi?`)) return;
    await act.run(() => post(`school/rooms/${r.id}/delete`, {}), "Xona o‘chirildi");
    void reload();
  };
  const buildings = [...new Set((data ?? []).map((r) => r.building).filter(Boolean))].length;
  return (
    <Box>
      <PageHeader
        title="Xonalar"
        actions={
          <Button variant="contained" startIcon={<AddRounded />} onClick={() => open()}>
            Xona qo‘shish
          </Button>
        }
      />
      {act.error && !dialog && <Alert severity="error" sx={{ mb: 2 }}>{act.error}</Alert>}
      <Toolbar actions={<Typography variant="body2" color="text.secondary">{data?.length ?? 0} xona · {buildings} bino</Typography>}>
        <SearchField value={q} onChange={setQ} placeholder="Xona yoki bino nomi" />
      </Toolbar>
      <DataTable
        rows={rows}
        loading={loading}
        error={error}
        rowKey={(r) => r.id}
        empty="Xonalar hali qo‘shilmagan"
        emptyHint="Bir nechta xonani birdaniga qo‘shish uchun “Xona qo‘shish” tugmasidan foydalaning."
        minWidth={560}
        columns={[
          { key: "n", label: "№", width: 56, render: (_, i) => i + 1 },
          { key: "name", label: "Xona", render: (r) => <Stack direction="row" gap={1} alignItems="center"><MeetingRoomOutlined fontSize="small" color="action" /><Typography fontWeight={600}>{r.name}</Typography></Stack> },
          { key: "b", label: "Bino", render: (r) => r.building || "—" },
          { key: "c", label: "Sig‘im", render: (r) => r.capacity ?? "—" },
          { key: "u", label: "Haftalik darslar", render: (r) => r._count.slots },
          {
            key: "a",
            label: "Amallar",
            align: "right",
            render: (r) => (
              <Stack direction="row" justifyContent="flex-end">
                <Tooltip title="O‘zgartirish"><IconButton size="small" onClick={() => open(r)} aria-label="O‘zgartirish"><EditOutlined fontSize="small" /></IconButton></Tooltip>
                <Tooltip title="O‘chirish"><IconButton size="small" onClick={() => remove(r)} aria-label="O‘chirish"><DeleteOutlineRounded fontSize="small" /></IconButton></Tooltip>
              </Stack>
            ),
          },
        ]}
      />
      <FormDialog open={!!dialog} title={dialog?.room ? "Xonani tahrirlash" : "Xona qo‘shish"} onClose={() => setDialog(null)} onSubmit={save} busy={act.busy} error={act.error}>
        {!dialog?.room && (
          <Stack direction="row" gap={1}>
            <Chip label="Bir nechta xona" color={form.mode === "bulk" ? "primary" : "default"} onClick={() => setForm({ ...form, mode: "bulk" })} />
            <Chip label="Bitta xona" color={form.mode === "one" ? "primary" : "default"} onClick={() => setForm({ ...form, mode: "one" })} />
          </Stack>
        )}
        {form.mode === "bulk" && !dialog?.room ? (
          <TextField label="Xona soni" type="number" required value={form.count} onChange={(e) => setForm({ ...form, count: e.target.value })} helperText="Xonalar mavjud raqamlardan keyin ketma-ket raqamlanadi" slotProps={{ htmlInput: { min: 1, max: 200 } }} />
        ) : (
          <TextField label="Xona nomi yoki raqami" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        )}
        <TextField label="Bino nomi" value={form.building} onChange={(e) => setForm({ ...form, building: e.target.value })} placeholder="Masalan: Asosiy bino" />
        <TextField label="Sig‘im (o‘quvchi)" type="number" value={form.capacity} onChange={(e) => setForm({ ...form, capacity: e.target.value })} />
      </FormDialog>
    </Box>
  );
}

/* ───────────── Dars soatlari + jurnal sozlamalari ───────────── */
type Period = { id: string; number: number; startMinute: number; endMinute: number };
export function PeriodsPage() {
  const { data, loading, reload } = useLoad<Period[]>("school/periods");
  const settings = useLoad<{ maxMark: number }>("school/settings");
  const [rows, setRows] = useState<{ startsAt: string; endsAt: string }[]>([]);
  const act = useAction();
  useEffect(() => {
    if (data) setRows(data.length ? data.map((p) => ({ startsAt: hhmm(p.startMinute), endsAt: hhmm(p.endMinute) })) : [{ startsAt: "08:30", endsAt: "09:15" }]);
  }, [data]);
  const add = () => {
    const last = rows[rows.length - 1];
    const [h, m] = (last?.endsAt ?? "08:00").split(":").map(Number);
    const start = h * 60 + m + 10;
    setRows([...rows, { startsAt: hhmm(start), endsAt: hhmm(start + 45) }]);
  };
  const save = async () => {
    if (await act.run(() => post("school/periods", { periods: rows }), "Dars soatlari saqlandi")) void reload();
  };
  const saveMax = async (v: number) => {
    if (await act.run(() => post("school/settings", { maxMark: v }), "Baholash shkalasi saqlandi")) void settings.reload();
  };
  return (
    <Box>
      <PageHeader title="Dars soatlari" />
      {act.error && <Alert severity="error" sx={{ mb: 2 }}>{act.error}</Alert>}
      <Stack direction={{ xs: "column", lg: "row" }} gap={3} alignItems="flex-start">
        <Section
          title="Qo‘ng‘iroqlar jadvali"
          subtitle="Har bir dars soati boshlanish va tugash vaqti"
          sx={{ flex: 2, width: "100%" }}
          actions={
            <>
              <Button startIcon={<AddRounded />} onClick={add} disabled={rows.length >= 14}>Soat qo‘shish</Button>
              <Button variant="contained" onClick={save} disabled={act.busy || loading}>Saqlash</Button>
            </>
          }
        >
          <Stack gap={1.5}>
            {rows.map((r, i) => (
              <Stack key={i} direction="row" gap={1.5} alignItems="center">
                <Box sx={{ width: 72, fontWeight: 700, fontFamily: "var(--font-heading, inherit)" }}>{i + 1}-soat</Box>
                <TextField size="small" type="time" label="Boshlanish" value={r.startsAt} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, startsAt: e.target.value } : x)))} />
                <TextField size="small" type="time" label="Tugash" value={r.endsAt} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, endsAt: e.target.value } : x)))} />
                <IconButton aria-label={`${i + 1}-soatni o‘chirish`} onClick={() => setRows(rows.filter((_, j) => j !== i))} disabled={rows.length <= 1}>
                  <DeleteOutlineRounded fontSize="small" />
                </IconButton>
              </Stack>
            ))}
          </Stack>
        </Section>
        <Section title="Jurnal va baholar" subtitle="Kundalik baholash shkalasi" sx={{ flex: 1, width: "100%" }}>
          <Stack gap={1.5}>
            <Typography variant="body2" color="text.secondary">Jurnal bo‘ylab ishlatiladigan eng yuqori baho. Mavsumiy (formativ/summativ) baholar har doim 0–100 ballda.</Typography>
            <Stack direction="row" gap={1}>
              {[5, 10, 100].map((v) => (
                <Chip key={v} label={`${v} ballik`} color={settings.data?.maxMark === v ? "primary" : "default"} onClick={() => saveMax(v)} disabled={act.busy} />
              ))}
            </Stack>
          </Stack>
        </Section>
      </Stack>
    </Box>
  );
}

/* ───────────── Fanlar ───────────── */
type SubjectRow = Subject & { color: string; active: boolean; seasonal: boolean; _count: { assignments: number; checklistItems: number } };
const PALETTE = ["#2563EB", "#0F766E", "#7C3AED", "#DB2777", "#EA580C", "#CA8A04", "#16A34A", "#0891B2", "#DC2626", "#475569"];
export function SubjectsPage() {
  const { data, loading, error, reload } = useLoad<SubjectRow[]>("school/subjects");
  const [q, setQ] = useState("");
  const [edit, setEdit] = useState<null | Partial<SubjectRow>>(null);
  const act = useAction();
  const rows = (data ?? []).filter((s) => !q || s.name.toLowerCase().includes(q.toLowerCase()));
  const save = async () => {
    if (!edit) return;
    const body = { name: edit.name, color: edit.color, active: edit.active ?? true, seasonal: edit.seasonal ?? true };
    const r = await act.run(() => (edit.id ? post(`school/subjects/${edit.id}/update`, body) : post("school/subjects", body)), edit.id ? "Fan yangilandi" : "Fan qo‘shildi");
    if (r) {
      setEdit(null);
      void reload();
    }
  };
  const remove = async (s: SubjectRow) => {
    if (!confirm(`“${s.name}” fanini o‘chirasizmi?`)) return;
    if (await act.run(() => post(`school/subjects/${s.id}/delete`, {}), "Fan o‘chirildi")) void reload();
  };
  return (
    <Box>
      <PageHeader
        title="Fanlar"
        actions={<Button variant="contained" startIcon={<AddRounded />} onClick={() => { act.setError(""); setEdit({ color: PALETTE[(data?.length ?? 0) % PALETTE.length], active: true, seasonal: true }); }}>Fan qo‘shish</Button>}
      />
      {act.error && !edit && <Alert severity="error" sx={{ mb: 2 }}>{act.error}</Alert>}
      <Toolbar actions={<Typography variant="body2" color="text.secondary">{data?.filter((s) => s.active).length ?? 0} ta faol fan</Typography>}>
        <SearchField value={q} onChange={setQ} placeholder="Fan nomi" />
      </Toolbar>
      <DataTable
        rows={rows}
        loading={loading}
        error={error}
        rowKey={(r) => r.id}
        minWidth={640}
        columns={[
          { key: "n", label: "№", width: 56, render: (_, i) => i + 1 },
          { key: "name", label: "Fan nomi", render: (s) => <Stack direction="row" gap={1.25} alignItems="center"><ColorDot color={s.color} size={12} /><Typography fontWeight={600}>{s.name}</Typography></Stack> },
          { key: "c", label: "Rang", render: (s) => <Typography variant="body2" sx={{ fontFamily: "monospace" }} color="text.secondary">{s.color}</Typography> },
          { key: "use", label: "Biriktirishlar", render: (s) => s._count.assignments },
          { key: "seasonal", label: "Mavsumiy baholash", render: (s) => (s.seasonal ? <StatusPill label="Ha" tint="blue" /> : <StatusPill label="Yo‘q" />) },
          { key: "st", label: "Holati", render: (s) => (s.active ? <StatusPill label="Faol" tint="green" /> : <StatusPill label="Nofaol" />) },
          {
            key: "a",
            label: "Amallar",
            align: "right",
            render: (s) => (
              <Stack direction="row" justifyContent="flex-end">
                <Tooltip title="O‘zgartirish"><IconButton size="small" onClick={() => { act.setError(""); setEdit(s); }} aria-label="O‘zgartirish"><EditOutlined fontSize="small" /></IconButton></Tooltip>
                <Tooltip title="O‘chirish"><IconButton size="small" onClick={() => remove(s)} aria-label="O‘chirish"><DeleteOutlineRounded fontSize="small" /></IconButton></Tooltip>
              </Stack>
            ),
          },
        ]}
      />
      <FormDialog open={!!edit} title={edit?.id ? "Fanni tahrirlash" : "Fan qo‘shish"} onClose={() => setEdit(null)} onSubmit={save} busy={act.busy} error={act.error}>
        <TextField label="Fan nomi" required autoFocus value={edit?.name ?? ""} onChange={(e) => setEdit({ ...edit, name: e.target.value })} />
        <Box>
          <Typography variant="body2" fontWeight={600} sx={{ mb: 1 }}>Rangi</Typography>
          <Stack direction="row" gap={1} flexWrap="wrap">
            {PALETTE.map((c) => (
              <Box
                key={c}
                component="button"
                type="button"
                aria-label={`Rang ${c}`}
                aria-pressed={edit?.color === c}
                onClick={() => setEdit({ ...edit, color: c })}
                sx={{ width: 32, height: 32, borderRadius: "50%", bgcolor: c, border: "3px solid", borderColor: edit?.color === c ? "#0F172A" : "transparent", cursor: "pointer", outlineOffset: 2 }}
              />
            ))}
          </Stack>
        </Box>
        <FormControlLabel control={<Switch checked={edit?.active ?? true} onChange={(e) => setEdit({ ...edit, active: e.target.checked })} />} label="Faol" />
        <FormControlLabel control={<Switch checked={edit?.seasonal ?? true} onChange={(e) => setEdit({ ...edit, seasonal: e.target.checked })} />} label="Mavsumiy baholashda qatnashadi" />
      </FormDialog>
    </Box>
  );
}

/* ───────────── Ota-onalar ───────────── */
type Guardian = { id: string; fullName: string; phone: string; relation: string; email: string | null; account: string | null; students: { id: string; fullName: string; className: string | null; archived: boolean }[] };
export function GuardiansPage() {
  const [q, setQ] = useState("");
  const [relation, setRelation] = useState("");
  const [page, setPage] = useState(1);
  const dq = useDebounced(q);
  const { data, loading, error, reload } = useLoad<{ items: Guardian[]; total: number }>(`guardians${qs({ q: dq, relation, page })}`);
  const [edit, setEdit] = useState<null | (Partial<Guardian> & { studentIds: string[] })>(null);
  const [studentQ, setStudentQ] = useState("");
  const dsq = useDebounced(studentQ);
  const options = useLoad<{ items: { id: string; fullName: string; currentClass: { name: string } | null }[] }>(edit && dsq ? `students${qs({ q: dsq })}` : null);
  const act = useAction();
  useEffect(() => setPage(1), [dq, relation]);
  const save = async () => {
    if (!edit) return;
    const body = { fullName: edit.fullName, phone: edit.phone, relation: edit.relation || "PARENT", email: edit.email || undefined, studentIds: edit.studentIds };
    if (await act.run(() => (edit.id ? post(`guardians/${edit.id}/update`, body) : post("guardians", body)), "Saqlandi")) {
      setEdit(null);
      void reload();
    }
  };
  const remove = async (g: Guardian) => {
    if (!confirm(`${g.fullName} yozuvini o‘chirasizmi?`)) return;
    if (await act.run(() => post(`guardians/${g.id}/delete`, {}), "O‘chirildi")) void reload();
  };
  const linked = edit?.students ?? [];
  return (
    <Box>
      <PageHeader
        title="Ota-onalar"
        actions={<Button variant="contained" startIcon={<AddRounded />} onClick={() => { act.setError(""); setEdit({ relation: "FATHER", studentIds: [], students: [] }); }}>Yaqin qo‘shish</Button>}
      />
      <Toolbar actions={<Typography variant="body2" color="text.secondary">Jami: {data?.total ?? 0}</Typography>}>
        <SearchField value={q} onChange={setQ} placeholder="Ism, telefon yoki farzand ismi" />
        <SelectField size="small" label="Qarindoshligi" value={relation} onChange={setRelation} empty="Hammasi" options={Object.entries(RELATIONS).map(([value, label]) => ({ value, label }))} sx={{ minWidth: 170 }} />
      </Toolbar>
      <DataTable
        rows={data?.items}
        loading={loading}
        error={error}
        rowKey={(g) => g.id}
        page={page}
        total={data?.total}
        onPage={setPage}
        columns={[
          { key: "n", label: "№", width: 56, render: (_, i) => (page - 1) * 25 + i + 1 },
          { key: "name", label: "F.I.SH", render: (g) => <Typography fontWeight={600}>{g.fullName}</Typography> },
          { key: "rel", label: "Aloqasi", render: (g) => RELATIONS[g.relation] ?? g.relation },
          { key: "kids", label: "Farzandlari", render: (g) => (g.students.length ? <Stack direction="row" gap={0.5} flexWrap="wrap">{g.students.map((s) => <Chip key={s.id} size="small" label={`${s.fullName}${s.className ? " · " + s.className : ""}`} variant={s.archived ? "outlined" : "filled"} />)}</Stack> : "—") },
          { key: "phone", label: "Telefon", render: (g) => <Typography variant="body2" sx={{ whiteSpace: "nowrap" }}>{g.phone}</Typography> },
          { key: "email", label: "Email", render: (g) => g.email || "—" },
          { key: "acc", label: "Kabinet", render: (g) => (g.account === "APPROVED" ? <StatusPill label="Ulangan" tint="green" /> : g.account === "PENDING" ? <StatusPill label="Kutilmoqda" tint="orange" /> : <StatusPill label="Yo‘q" />) },
          {
            key: "a",
            label: "",
            align: "right",
            render: (g) => (
              <Stack direction="row" justifyContent="flex-end">
                <IconButton size="small" aria-label="O‘zgartirish" onClick={() => { act.setError(""); setEdit({ ...g, studentIds: g.students.map((s) => s.id) }); }}><EditOutlined fontSize="small" /></IconButton>
                <IconButton size="small" aria-label="O‘chirish" onClick={() => remove(g)}><DeleteOutlineRounded fontSize="small" /></IconButton>
              </Stack>
            ),
          },
        ]}
      />
      <FormDialog open={!!edit} title={edit?.id ? "Yaqinni tahrirlash" : "Yaqin qo‘shish"} onClose={() => setEdit(null)} onSubmit={save} busy={act.busy} error={act.error}>
        <TextField label="To‘liq ismi" required value={edit?.fullName ?? ""} onChange={(e) => setEdit(edit && { ...edit, fullName: e.target.value })} />
        <Stack direction={{ xs: "column", sm: "row" }} gap={2}>
          <TextField label="Telefon" required fullWidth placeholder="+998 90 123 45 67" value={edit?.phone ?? ""} onChange={(e) => setEdit(edit && { ...edit, phone: e.target.value })} />
          <SelectField label="Qarindoshligi" fullWidth value={edit?.relation ?? "FATHER"} onChange={(v) => setEdit(edit && { ...edit, relation: v })} options={Object.entries(RELATIONS).map(([value, label]) => ({ value, label }))} />
        </Stack>
        <TextField label="Elektron pochta" type="email" value={edit?.email ?? ""} onChange={(e) => setEdit(edit && { ...edit, email: e.target.value })} />
        <Box>
          <Typography variant="body2" fontWeight={600} sx={{ mb: 1 }}>Farzandlari</Typography>
          <Stack direction="row" gap={0.75} flexWrap="wrap" sx={{ mb: 1 }}>
            {linked.filter((s) => edit?.studentIds.includes(s.id)).map((s) => (
              <Chip key={s.id} label={s.fullName} onDelete={() => setEdit(edit && { ...edit, studentIds: edit.studentIds.filter((x) => x !== s.id) })} />
            ))}
          </Stack>
          <SearchField value={studentQ} onChange={setStudentQ} placeholder="O‘quvchini qidirish" sx={{ width: "100%" }} />
          <Stack sx={{ mt: 1, maxHeight: 180, overflow: "auto" }}>
            {(options.data?.items ?? []).filter((s) => !edit?.studentIds.includes(s.id)).slice(0, 8).map((s) => (
              <Button key={s.id} color="inherit" sx={{ justifyContent: "flex-start" }} onClick={() => setEdit(edit && { ...edit, studentIds: [...edit.studentIds, s.id], students: [...(edit.students ?? []), { id: s.id, fullName: s.fullName, className: s.currentClass?.name ?? null, archived: false }] })}>
                + {s.fullName} {s.currentClass ? `· ${s.currentClass.name}` : ""}
              </Button>
            ))}
          </Stack>
        </Box>
      </FormDialog>
    </Box>
  );
}

/* ───────────── Sertifikatlar ───────────── */
type Certificate = { id: string; number: string; score: number | null; issuedOn: string; expiresOn: string; comment: string; fileUrl: string; student: { id: string; fullName: string }; subject: { name: string }; type: { name: string }; teacher: { name: string } | null };
export function CertificatesPage() {
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const dq = useDebounced(q);
  const { data, loading, error, reload } = useLoad<{ items: Certificate[]; total: number }>(`certificates${qs({ q: dq, page })}`);
  const types = useLoad<{ id: string; name: string }[]>("certificates/types");
  const { subjects } = useSetup();
  const teachers = useTeachers();
  const [form, setForm] = useState<null | Record<string, string>>(null);
  const [typeName, setTypeName] = useState("");
  const [studentQ, setStudentQ] = useState("");
  const dsq = useDebounced(studentQ);
  const students = useLoad<{ items: { id: string; fullName: string; currentClass: { name: string } | null }[] }>(form && dsq ? `students${qs({ q: dsq })}` : null);
  const act = useAction();
  useEffect(() => setPage(1), [dq]);
  const save = async () => {
    if (!form) return;
    const body = { ...form, score: form.score ? Number(form.score) : null, teacherId: form.teacherId || undefined, number: form.number || undefined, comment: form.comment || undefined, fileUrl: form.fileUrl || undefined };
    delete (body as Record<string, unknown>).studentName;
    if (await act.run(() => post("certificates", body), "Sertifikat qo‘shildi")) {
      setForm(null);
      void reload();
    }
  };
  const addType = async () => {
    if (!typeName.trim()) return;
    const t = await act.run(() => post("certificates/types", { name: typeName }), "Sertifikat turi qo‘shildi");
    if (t) {
      setTypeName("");
      await types.reload();
      setForm((f) => f && { ...f, typeId: t.id });
    }
  };
  const today = new Date().toISOString().slice(0, 10);
  return (
    <Box>
      <PageHeader
        title="Sertifikatlar"
        actions={<Button variant="contained" startIcon={<AddRounded />} onClick={() => { act.setError(""); setForm({ issuedOn: today, expiresOn: "" }); }}>Sertifikat qo‘shish</Button>}
      />
      <Toolbar><SearchField value={q} onChange={setQ} placeholder="O‘quvchi, raqam yoki tur" /></Toolbar>
      <DataTable
        rows={data?.items}
        loading={loading}
        error={error}
        rowKey={(c) => c.id}
        page={page}
        total={data?.total}
        onPage={setPage}
        minWidth={980}
        columns={[
          { key: "n", label: "№", width: 56, render: (_, i) => (page - 1) * 25 + i + 1 },
          { key: "s", label: "O‘quvchi", render: (c) => <Typography fontWeight={600}>{c.student.fullName}</Typography> },
          { key: "sub", label: "Fan", render: (c) => c.subject.name },
          { key: "t", label: "Turi", render: (c) => <StatusPill label={c.type.name} tint="violet" /> },
          { key: "num", label: "Raqami", render: (c) => c.number || "—" },
          { key: "sc", label: "Bali", render: (c) => c.score ?? "—" },
          { key: "i", label: "Berilgan", render: (c) => uzDate(c.issuedOn.slice(0, 10), { year: true }) },
          { key: "e", label: "Amal qiladi", render: (c) => { const expired = c.expiresOn.slice(0, 10) < today; return <Typography variant="body2" color={expired ? "error" : undefined}>{uzDate(c.expiresOn.slice(0, 10), { year: true })}{expired ? " · muddati o‘tgan" : ""}</Typography>; } },
          { key: "tch", label: "O‘qituvchi", render: (c) => c.teacher?.name ?? "—" },
          { key: "f", label: "Fayl", render: (c) => (c.fileUrl ? <Button size="small" href={c.fileUrl} target="_blank" rel="noopener noreferrer">Ochish</Button> : "—") },
        ]}
      />
      <FormDialog open={!!form} title="Yangi sertifikat" onClose={() => setForm(null)} onSubmit={save} busy={act.busy} error={act.error} maxWidth="md">
        {form && (
          <>
            {form.studentId ? (
              <Chip label={`O‘quvchi: ${form.studentName}`} onDelete={() => setForm({ ...form, studentId: "", studentName: "" })} sx={{ alignSelf: "flex-start" }} />
            ) : (
              <Box>
                <SearchField value={studentQ} onChange={setStudentQ} placeholder="O‘quvchini qidiring *" sx={{ width: "100%" }} />
                <Stack sx={{ mt: 1 }}>
                  {(students.data?.items ?? []).slice(0, 6).map((s) => (
                    <Button key={s.id} color="inherit" sx={{ justifyContent: "flex-start" }} onClick={() => setForm({ ...form, studentId: s.id, studentName: s.fullName })}>
                      {s.fullName} {s.currentClass ? `· ${s.currentClass.name}` : ""}
                    </Button>
                  ))}
                </Stack>
              </Box>
            )}
            <Stack direction={{ xs: "column", sm: "row" }} gap={2}>
              <SelectField label="Fan" required fullWidth value={form.subjectId ?? ""} onChange={(v) => setForm({ ...form, subjectId: v })} options={subjects.map((s) => ({ value: s.id, label: s.name }))} />
              <SelectField label="Sertifikat turi" required fullWidth value={form.typeId ?? ""} onChange={(v) => setForm({ ...form, typeId: v })} options={(types.data ?? []).map((t) => ({ value: t.id, label: t.name }))} helperText={!types.data?.length ? "Avval tur qo‘shing" : undefined} />
            </Stack>
            <Stack direction="row" gap={1} alignItems="center">
              <TextField size="small" label="Yangi tur (masalan: IELTS)" value={typeName} onChange={(e) => setTypeName(e.target.value)} />
              <Button onClick={addType} disabled={!typeName.trim() || act.busy}>Tur qo‘shish</Button>
            </Stack>
            <Stack direction={{ xs: "column", sm: "row" }} gap={2}>
              <TextField label="Sertifikat raqami" fullWidth value={form.number ?? ""} onChange={(e) => setForm({ ...form, number: e.target.value })} />
              <TextField label="Bali" type="number" fullWidth value={form.score ?? ""} onChange={(e) => setForm({ ...form, score: e.target.value })} />
            </Stack>
            <Stack direction={{ xs: "column", sm: "row" }} gap={2}>
              <TextField label="Berilgan sana" type="date" required fullWidth value={form.issuedOn ?? ""} onChange={(e) => setForm({ ...form, issuedOn: e.target.value })} slotProps={{ inputLabel: { shrink: true } }} />
              <TextField label="Amal qilish muddati" type="date" required fullWidth value={form.expiresOn ?? ""} onChange={(e) => setForm({ ...form, expiresOn: e.target.value })} slotProps={{ inputLabel: { shrink: true } }} />
            </Stack>
            <SelectField label="Fan o‘qituvchisi" value={form.teacherId ?? ""} onChange={(v) => setForm({ ...form, teacherId: v })} empty="Tanlanmagan" options={(teachers.data ?? []).map((t) => ({ value: t.id, label: t.name }))} />
            <TextField label="Fayl havolasi (https://…)" value={form.fileUrl ?? ""} onChange={(e) => setForm({ ...form, fileUrl: e.target.value })} />
            <TextField label="Izoh" multiline minRows={2} value={form.comment ?? ""} onChange={(e) => setForm({ ...form, comment: e.target.value })} />
          </>
        )}
      </FormDialog>
    </Box>
  );
}
