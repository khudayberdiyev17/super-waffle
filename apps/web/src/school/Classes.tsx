import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Box, Button, IconButton, MenuItem, Stack, TextField, Tooltip, Typography } from "@mui/material";
import AddRounded from "@mui/icons-material/AddRounded";
import EditOutlined from "@mui/icons-material/EditOutlined";
import DeleteOutlineRounded from "@mui/icons-material/DeleteOutlineRounded";
import { post } from "../api";
import { PageHeader, StatusPill } from "../ui";
import { DataTable, FormDialog, LANGUAGES, SearchField, SelectField, Toolbar, YearSelect, useAction, useClasses, useSetup, useTeachers, type ClassRow } from "../kit";

type Form = { id?: string; grade: string; letter: string; language: string; homeroomTeacherId: string; roomId: string; maxStudents: string };
const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");

export function ClassesPage() {
  const setup = useSetup();
  const nav = useNavigate();
  const { data, loading, error, reload } = useClasses(setup.yearId);
  const teachers = useTeachers();
  const [q, setQ] = useState("");
  const [grade, setGrade] = useState("");
  const [form, setForm] = useState<Form | null>(null);
  const act = useAction();
  const rows = (data ?? []).filter((c) => (!grade || String(c.grade) === grade) && (!q || c.name.toLowerCase().includes(q.toLowerCase()) || c.homeroomTeacher?.name.toLowerCase().includes(q.toLowerCase())));
  const edit = (c: ClassRow) => {
    const m = /^(\d+)-?(.*)$/.exec(c.name);
    setForm({ id: c.id, grade: String(c.grade), letter: m?.[2] ?? c.name, language: c.language ?? "uz", homeroomTeacherId: c.homeroomTeacher?.id ?? "", roomId: c.room?.id ?? "", maxStudents: c.maxStudents ? String(c.maxStudents) : "" });
    act.setError("");
  };
  const save = async () => {
    if (!form) return;
    if (!form.letter.trim()) return act.setError("Sinf harfini kiriting");
    const body = { name: `${form.grade}-${form.letter.trim().toUpperCase()}`, grade: Number(form.grade), language: form.language, maxStudents: form.maxStudents ? Number(form.maxStudents) : null, roomId: form.roomId || null, homeroomTeacherId: form.homeroomTeacherId || null };
    const r = await act.run(() => (form.id ? post(`school/classes/${form.id}/update`, body) : post("academics/classes", { yearId: setup.yearId, ...body, roomId: body.roomId ?? undefined, homeroomTeacherId: body.homeroomTeacherId ?? undefined, maxStudents: body.maxStudents ?? undefined })), form.id ? "Sinf yangilandi" : "Sinf yaratildi");
    if (r) {
      setForm(null);
      void reload();
    }
  };
  const remove = async (c: ClassRow) => {
    if (!confirm(`${c.name} sinfi o‘chirilsinmi?`)) return;
    if (await act.run(() => post(`school/classes/${c.id}/delete`, {}), "Sinf o‘chirildi")) void reload();
  };
  const set = (patch: Partial<Form>) => setForm(form && { ...form, ...patch });
  return (
    <Box>
      <PageHeader
        title="Sinflar"
        actions={
          <>
            <Button variant="contained" startIcon={<AddRounded />} disabled={!setup.yearId} onClick={() => { act.setError(""); setForm({ grade: "5", letter: "", language: "uz", homeroomTeacherId: "", roomId: "", maxStudents: "" }); }}>Sinf qo‘shish</Button>
          </>
        }
      />
      <Toolbar actions={<YearSelect years={setup.years} value={setup.yearId} onChange={setup.setYearId} />}>
        <SearchField value={q} onChange={setQ} placeholder="Sinf yoki sinf rahbari" />
        <SelectField size="small" label="Sinf darajasi" value={grade} onChange={setGrade} empty="Barchasi" options={Array.from({ length: 12 }, (_, i) => ({ value: String(i), label: i ? `${i}-sinf` : "Tayyorlov" }))} sx={{ minWidth: 140 }} />
      </Toolbar>
      {act.error && !form && <Typography color="error" sx={{ mb: 1 }}>{act.error}</Typography>}
      <DataTable
        rows={rows}
        loading={loading}
        error={error}
        rowKey={(c) => c.id}
        onRowClick={(c) => {
          sessionStorage.setItem("edunis.yearId", setup.yearId);
          sessionStorage.setItem("edunis.classId", c.id);
          nav("/portal/oquv/sinflar/tarkib");
        }}
        empty="Sinf yo‘q"
        emptyHint="“Sinf qo‘shish” tugmasidan boshlang."
        columns={[
          { key: "n", label: "Sinf", render: (c) => <Typography fontWeight={700}>{c.name}</Typography> },
          { key: "h", label: "Sinf rahbari", render: (c) => c.homeroomTeacher?.name ?? <Typography variant="body2" color="warning.main">tanlanmagan</Typography> },
          { key: "l", label: "Ta’lim tili", render: (c) => LANGUAGES[c.language ?? "uz"] ?? c.language },
          {
            key: "s",
            label: "O‘quvchilar",
            align: "right",
            render: (c) => {
              const n = c._count?.enrollments ?? 0;
              return c.maxStudents ? <StatusPill label={`${n} / ${c.maxStudents}`} tint={n >= c.maxStudents ? "red" : n >= c.maxStudents * 0.9 ? "orange" : "green"} /> : n;
            },
          },
          {
            key: "a",
            label: "",
            align: "right",
            width: 100,
            render: (c) => (
              <Stack direction="row" justifyContent="flex-end" onClick={(e) => e.stopPropagation()}>
                <Tooltip title="Tahrirlash"><IconButton size="small" aria-label={`${c.name} tahrirlash`} onClick={() => edit(c)}><EditOutlined fontSize="small" /></IconButton></Tooltip>
                <Tooltip title="O‘chirish"><IconButton size="small" aria-label={`${c.name} o‘chirish`} onClick={() => remove(c)}><DeleteOutlineRounded fontSize="small" /></IconButton></Tooltip>
              </Stack>
            ),
          },
        ]}
      />
      <FormDialog open={!!form} title={form?.id ? "Sinfni tahrirlash" : "Sinf qo‘shish"} onClose={() => setForm(null)} onSubmit={save} busy={act.busy} error={act.error}>
        <Stack direction="row" gap={2}>
          <SelectField label="Sinf darajasi" value={form?.grade ?? "5"} onChange={(v) => set({ grade: v })} options={Array.from({ length: 12 }, (_, i) => ({ value: String(i), label: i ? `${i}-sinf` : "Tayyorlov (0)" }))} sx={{ flex: 1 }} />
          <TextField select label="Harf" value={form?.letter ?? ""} onChange={(e) => set({ letter: e.target.value })} sx={{ flex: 1 }}>
            {[...new Set([...(form?.letter && !LETTERS.includes(form.letter) ? [form.letter] : []), ...LETTERS])].map((l) => <MenuItem key={l} value={l}>{l}</MenuItem>)}
          </TextField>
        </Stack>
        <Typography variant="body2" color="text.secondary">Nomi: <b>{form ? `${form.grade}-${form.letter || "?"}` : ""}</b></Typography>
        <SelectField label="Sinf rahbari" value={form?.homeroomTeacherId ?? ""} onChange={(v) => set({ homeroomTeacherId: v })} empty="Tanlanmagan" options={(teachers.data ?? []).map((t) => ({ value: t.id, label: t.name }))} />
        <SelectField label="Ta’lim tili" value={form?.language ?? "uz"} onChange={(v) => set({ language: v })} options={Object.entries(LANGUAGES).map(([value, label]) => ({ value, label }))} />
        <TextField label="O‘quvchi soni (sig‘im)" type="number" value={form?.maxStudents ?? ""} onChange={(e) => set({ maxStudents: e.target.value })} slotProps={{ htmlInput: { min: 1, max: 60 } }} helperText="To‘lganda yangi o‘quvchi qo‘shib bo‘lmaydi. Bo‘sh — cheklanmagan." />
      </FormDialog>
    </Box>
  );
}
