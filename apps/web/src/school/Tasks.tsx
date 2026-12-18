/**
 * Topshiriqlar: teachers set tasks with a due date, pupils answer with text or a file,
 * the teacher checks each answer (mark + comment, or sends it back) and sees who handed nothing in.
 * The cabinet page shows the same tasks to the pupil (who answers) and the parent (who watches).
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { Alert, Box, Button, Chip, FormControlLabel, IconButton, LinearProgress, MenuItem, Stack, Switch, Tab, Tabs, TextField, ToggleButton, ToggleButtonGroup, Tooltip, Typography } from "@mui/material";
import AddRounded from "@mui/icons-material/AddRounded";
import AttachFileRounded from "@mui/icons-material/AttachFileRounded";
import CloseRounded from "@mui/icons-material/CloseRounded";
import DownloadRounded from "@mui/icons-material/DownloadRounded";
import AssignmentTurnedInOutlined from "@mui/icons-material/AssignmentTurnedInOutlined";
import { post } from "../api";
import { EmptyState, NameAvatar, PageHeader, Section, StatusPill, uzDate, uzDateTime } from "../ui";
import { ColorDot, DataTable, FormDialog, SelectField, Toolbar, qs, todayIso, toast, useAction, useLoad } from "../kit";
import { tokens, type Tint } from "../theme";
import { useCabinet } from "./Cabinet";

/* ───────────── shared ───────────── */
export type FileMeta = { id: string; name: string; size: number; mime: string };
type State = "OPEN" | "MISSING" | "SUBMITTED" | "LATE" | "REVIEWED" | "RETURNED";
const STATE: Record<State, { label: string; tint: Tint }> = {
  OPEN: { label: "Bajarilmagan", tint: "blue" },
  MISSING: { label: "Topshirilmagan", tint: "red" },
  SUBMITTED: { label: "Tekshirilmoqda", tint: "orange" },
  LATE: { label: "Kech topshirildi", tint: "orange" },
  REVIEWED: { label: "Tekshirildi", tint: "green" },
  RETURNED: { label: "Qayta ishlashga qaytarildi", tint: "violet" },
};
const kb = (n: number) => (n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`);
// Keep in step with the allow-list in apps/api/src/file-check.ts (the server re-checks every file).
const ACCEPT =
  ".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.odt,.ods,.odp,.rtf,.epub,.djvu,.txt,.md,.csv,.tsv,.json,.xml,.py,.ipynb,.java,.c,.h,.cpp,.hpp,.cs,.pas,.kt,.go,.rs,.sql,.tex,.png,.jpg,.jpeg,.gif,.webp,.bmp,.heic,.heif,.zip,.rar,.7z,.ggb,.sb3,.mp3,.m4a,.wav,.ogg,.flac,.mp4,.mov,.webm";

export async function uploadFile(file: File): Promise<FileMeta> {
  if (file.size > 30 * 1024 * 1024) throw new Error("Fayl 30 MB dan oshmasin");
  const r = await fetch("/api/files", { method: "POST", headers: { "Content-Type": "application/octet-stream", "x-file-name": encodeURIComponent(file.name) }, body: file });
  const body = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(typeof body.message === "string" ? body.message : "Fayl yuklanmadi");
  return body;
}

export function FileLink({ file }: { file: FileMeta }) {
  return (
    <Chip
      component="a"
      href={`/api/files/${file.id}`}
      clickable
      icon={<DownloadRounded />}
      label={`${file.name} · ${kb(file.size)}`}
      variant="outlined"
      size="small"
      sx={{ maxWidth: "100%" }}
    />
  );
}

/** Pick-and-upload button; shows the attached file with a remove cross. */
function FilePicker({ value, onChange, disabled }: { value: FileMeta | null; onChange: (f: FileMeta | null) => void; disabled?: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <Box>
      <input
        ref={input}
        type="file"
        hidden
        accept={ACCEPT}
        onChange={async (e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (!f) return;
          setBusy(true);
          setError("");
          try {
            onChange(await uploadFile(f));
          } catch (err) {
            setError((err as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      />
      {value ? (
        <Stack direction="row" alignItems="center" gap={0.5}>
          <FileLink file={value} />
          <IconButton size="small" aria-label="Faylni olib tashlash" onClick={() => onChange(null)} disabled={disabled}>
            <CloseRounded fontSize="small" />
          </IconButton>
        </Stack>
      ) : (
        <Button startIcon={<AttachFileRounded />} onClick={() => input.current?.click()} disabled={disabled || busy} variant="outlined" size="small">
          {busy ? "Yuklanmoqda…" : "Fayl biriktirish"}
        </Button>
      )}
      {busy && <LinearProgress sx={{ mt: 1, maxWidth: 240 }} />}
      <Typography variant="caption" color={error ? "error" : "text.secondary"} component="p" sx={{ mt: 0.5 }}>
        {error || "Hujjat, rasm, arxiv (ZIP, RAR, 7z), kod, audio/video · 30 MB gacha"}
      </Typography>
    </Box>
  );
}

/* ───────────── teacher / staff ───────────── */
type IndexRow = { id: string; schoolClass: { name: string }; subject: { name: string; color: string }; teacher: { name: string }; group: { name: string } | null };
type TaskRow = {
  id: string;
  title: string;
  description: string;
  assignedOn: string;
  dueOn: string;
  graded: boolean;
  active: boolean;
  file: FileMeta | null;
  assignment: { id: string; schoolClass: { name: string }; subject: { name: string; color: string }; group: { name: string } | null; teacher: { name: string } };
  counts: { roster: number; submitted: number; reviewed: number; waiting: number; missing: number };
};
type Submission = { id: string; answer: string; file: FileMeta | null; submittedAt: string; status: string; mark: number | null; feedback: string; revision: number; reviewedAt: string | null };
type Detail = {
  task: Omit<TaskRow, "counts" | "assignment"> & { assignment: { id: string; active: boolean; schoolClass: { name: string }; subject: { name: string; color: string } } };
  maxMark: number;
  canEdit: boolean;
  rows: { student: { id: string; code: string; fullName: string }; state: State; submission: Submission | null }[];
};
const label = (r: IndexRow) => `${r.group?.name ?? r.schoolClass.name} · ${r.subject.name}`;

export function TasksPage({ teacher }: { teacher: boolean }) {
  const index = useLoad<IndexRow[]>("journal/index");
  const [assignmentId, setAssignmentId] = useState("");
  const [status, setStatus] = useState("active");
  const { data, loading, error, reload } = useLoad<{ items: TaskRow[]; maxMark: number }>(`tasks${qs({ assignmentId, status })}`);
  const [creating, setCreating] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const waiting = (data?.items ?? []).reduce((n, t) => n + t.counts.waiting, 0);
  return (
    <Box>
      <PageHeader
        title="Topshiriqlar"
        actions={teacher || (index.data?.length ?? 0) > 0 ? <Button variant="contained" startIcon={<AddRounded />} onClick={() => setCreating(true)}>Yangi topshiriq</Button> : undefined}
      />
      {waiting > 0 && <Alert severity="warning" sx={{ mb: 2 }}>{waiting} ta javob tekshirishni kutmoqda.</Alert>}
      <Toolbar>
        <SelectField size="small" label="Sinf va fan" value={assignmentId} onChange={setAssignmentId} empty="Barchasi" options={(index.data ?? []).map((r) => ({ value: r.id, label: teacher ? label(r) : `${label(r)} · ${r.teacher.name}` }))} sx={{ minWidth: 240 }} />
        <ToggleButtonGroup exclusive size="small" value={status} onChange={(_, v) => v && setStatus(v)}>
          <ToggleButton value="active">Faol</ToggleButton>
          <ToggleButton value="closed">Yopilgan</ToggleButton>
          <ToggleButton value="all">Barchasi</ToggleButton>
        </ToggleButtonGroup>
      </Toolbar>
      <DataTable
        rows={data?.items}
        loading={loading}
        error={error}
        rowKey={(r) => r.id}
        onRowClick={(r) => setOpen(r.id)}
        empty="Topshiriq yo‘q"
        emptyHint="“Yangi topshiriq” tugmasi bilan sinfga vazifa bering."
        columns={[
          { key: "t", label: "Topshiriq", render: (r) => <Box><Typography fontWeight={600}>{r.title}</Typography>{r.file && <Typography variant="caption" color="text.secondary">Fayl biriktirilgan</Typography>}</Box> },
          { key: "c", label: "Sinf · fan", render: (r) => <Stack direction="row" gap={1} alignItems="center"><ColorDot color={r.assignment.subject.color} />{r.assignment.group?.name ?? r.assignment.schoolClass.name} · {r.assignment.subject.name}</Stack> },
          ...(teacher ? [] : [{ key: "o", label: "O‘qituvchi", render: (r: TaskRow) => r.assignment.teacher.name }]),
          { key: "d", label: "Muddat", render: (r) => <Box><Typography variant="body2">{uzDate(r.dueOn)}</Typography><Typography variant="caption" color="text.secondary">berildi {uzDate(r.assignedOn)}</Typography></Box> },
          { key: "s", label: "Topshirdi", align: "right", render: (r) => <b>{r.counts.submitted} / {r.counts.roster}</b> },
          {
            key: "w",
            label: "Holat",
            render: (r) => (
              <Stack direction="row" gap={0.5} flexWrap="wrap">
                {r.counts.waiting > 0 && <StatusPill label={`${r.counts.waiting} tekshirilmagan`} tint="orange" />}
                {r.counts.missing > 0 && r.dueOn < todayIso() && <StatusPill label={`${r.counts.missing} topshirmagan`} tint="red" />}
                {!r.active && <StatusPill label="Yopilgan" tint="slate" />}
                {r.active && !r.counts.waiting && (!r.counts.missing || r.dueOn >= todayIso()) && <StatusPill label={r.dueOn >= todayIso() ? "Davom etmoqda" : "Hammasi tekshirildi"} tint={r.dueOn >= todayIso() ? "blue" : "green"} />}
              </Stack>
            ),
          },
        ]}
      />
      <CreateDialog open={creating} index={index.data ?? []} preset={assignmentId} onClose={(saved) => { setCreating(false); if (saved) void reload(); }} />
      <DetailDialog id={open} onClose={(changed) => { setOpen(null); if (changed) void reload(); }} />
    </Box>
  );
}

function CreateDialog({ open, index, preset, onClose }: { open: boolean; index: IndexRow[]; preset: string; onClose: (saved: boolean) => void }) {
  const [f, setF] = useState({ assignmentId: "", title: "", description: "", assignedOn: todayIso(), dueOn: "", graded: true });
  const [file, setFile] = useState<FileMeta | null>(null);
  const act = useAction();
  useEffect(() => {
    if (!open) return;
    setF({ assignmentId: preset, title: "", description: "", assignedOn: todayIso(), dueOn: "", graded: true });
    setFile(null);
    act.setError("");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  const save = async () => {
    if (!f.assignmentId || !f.title.trim() || !f.dueOn) return act.setError("Sinf, nom va muddatni kiriting");
    if (await act.run(() => post("tasks", { ...f, fileId: file?.id ?? null }), "Topshiriq berildi")) onClose(true);
  };
  return (
    <FormDialog open={open} title="Yangi topshiriq" onClose={() => onClose(false)} onSubmit={save} busy={act.busy} error={act.error} submitLabel="Topshiriq berish">
      <SelectField label="Sinf va fan" value={f.assignmentId} onChange={(v) => setF({ ...f, assignmentId: v })} options={index.map((r) => ({ value: r.id, label: label(r) }))} required />
      <TextField label="Nomi" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} required slotProps={{ htmlInput: { maxLength: 150 } }} />
      <TextField label="Topshiriq matni" value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} multiline minRows={4} placeholder="Nima qilish kerak, qanday topshirish kerak" slotProps={{ htmlInput: { maxLength: 5000 } }} />
      <Stack direction={{ xs: "column", sm: "row" }} gap={2}>
        <TextField label="Berilgan sana" type="date" value={f.assignedOn} onChange={(e) => setF({ ...f, assignedOn: e.target.value })} fullWidth slotProps={{ inputLabel: { shrink: true } }} />
        <TextField label="Topshirish muddati" type="date" value={f.dueOn} onChange={(e) => setF({ ...f, dueOn: e.target.value })} fullWidth required slotProps={{ inputLabel: { shrink: true }, htmlInput: { min: f.assignedOn } }} />
      </Stack>
      <FormControlLabel control={<Switch checked={f.graded} onChange={(e) => setF({ ...f, graded: e.target.checked })} />} label="Baholanadi (baho chorak bahosiga qo‘shiladi)" />
      <FilePicker value={file} onChange={setFile} disabled={act.busy} />
    </FormDialog>
  );
}

function DetailDialog({ id, onClose }: { id: string | null; onClose: (changed: boolean) => void }) {
  const { data, loading, error, reload } = useLoad<Detail>(id ? `tasks/${id}` : null);
  const [tab, setTab] = useState<"all" | "waiting" | "missing">("all");
  const [review, setReview] = useState<Detail["rows"][number] | null>(null);
  const [changed, setChanged] = useState(false);
  const [due, setDue] = useState("");
  const act = useAction();
  useEffect(() => {
    setTab("all");
    setChanged(false);
  }, [id]);
  useEffect(() => setDue(data?.task.dueOn ?? ""), [data]);
  const rows = useMemo(() => (data?.rows ?? []).filter((r) => (tab === "all" ? true : tab === "waiting" ? r.state === "SUBMITTED" || r.state === "LATE" : r.state === "MISSING" || r.state === "OPEN" || r.state === "RETURNED")), [data, tab]);
  const count = (s: State[]) => (data?.rows ?? []).filter((r) => s.includes(r.state)).length;
  const update = async (patch: Record<string, unknown>, ok: string) => {
    if (await act.run(() => post(`tasks/${id}/update`, patch), ok)) {
      setChanged(true);
      void reload();
    }
  };
  const t = data?.task;
  return (
    <FormDialog open={!!id} title={t?.title ?? "Topshiriq"} subtitle={t ? `${t.assignment.schoolClass.name} · ${t.assignment.subject.name} · muddat ${uzDate(t.dueOn)}` : undefined} maxWidth="md" onClose={() => onClose(changed)} busy={act.busy} error={act.error || error}>
      {loading && !data && <LinearProgress />}
      {t && (
        <Stack gap={1.5}>
          {t.description && <Typography sx={{ whiteSpace: "pre-wrap" }}>{t.description}</Typography>}
          {t.file && <Box><FileLink file={t.file} /></Box>}
          {data.canEdit && (
            <Stack direction={{ xs: "column", sm: "row" }} gap={1} alignItems={{ sm: "center" }}>
              <TextField size="small" type="date" label="Muddat" value={due} onChange={(e) => setDue(e.target.value)} slotProps={{ inputLabel: { shrink: true }, htmlInput: { min: t.assignedOn } }} />
              <Button size="small" disabled={!due || due === t.dueOn || act.busy} onClick={() => update({ dueOn: due }, "Muddat o‘zgartirildi")}>Muddatni saqlash</Button>
              <Box sx={{ flex: 1 }} />
              <Button size="small" color={t.active ? "warning" : "primary"} onClick={() => update({ active: !t.active }, t.active ? "Topshiriq yopildi" : "Topshiriq qayta ochildi")} disabled={act.busy}>
                {t.active ? "Topshiriqni yopish" : "Qayta ochish"}
              </Button>
            </Stack>
          )}
        </Stack>
      )}
      {data && (
        <>
          <Tabs value={tab} onChange={(_, v) => setTab(v)} sx={{ borderBottom: `1px solid ${tokens.border}` }} variant="scrollable">
            <Tab value="all" label={`Hammasi (${data.rows.length})`} />
            <Tab value="waiting" label={`Tekshirilmagan (${count(["SUBMITTED", "LATE"])})`} />
            <Tab value="missing" label={`Topshirmagan (${count(["MISSING", "OPEN", "RETURNED"])})`} />
          </Tabs>
          {!rows.length && <EmptyState compact title="Bu ro‘yxat bo‘sh" />}
          <Box>
            {rows.map((r, i) => (
              <Stack key={r.student.id} direction={{ xs: "column", sm: "row" }} gap={1.5} alignItems={{ sm: "center" }} sx={{ py: 1.25, borderTop: i ? `1px solid ${tokens.border}` : 0 }}>
                <Stack direction="row" gap={1.25} alignItems="center" sx={{ flex: 1, minWidth: 0 }}>
                  <NameAvatar name={r.student.fullName} size={32} />
                  <Box sx={{ minWidth: 0 }}>
                    <Typography fontWeight={600} noWrap>{r.student.fullName}</Typography>
                    <Typography variant="caption" color="text.secondary">{r.submission ? `yuborildi ${uzDateTime(r.submission.submittedAt)}` : r.student.code}</Typography>
                  </Box>
                </Stack>
                <StatusPill label={STATE[r.state].label} tint={STATE[r.state].tint} />
                <Box sx={{ width: 56, textAlign: "center" }}>{r.submission?.mark != null ? <Typography fontWeight={700}>{r.submission.mark}</Typography> : <Typography color="text.secondary">—</Typography>}</Box>
                <Button size="small" variant={r.state === "SUBMITTED" || r.state === "LATE" ? "contained" : "text"} disabled={!r.submission} onClick={() => setReview(r)}>
                  {r.state === "SUBMITTED" || r.state === "LATE" ? "Tekshirish" : "Ko‘rish"}
                </Button>
              </Stack>
            ))}
          </Box>
        </>
      )}
      <ReviewDialog
        row={review}
        graded={!!t?.graded}
        maxMark={data?.maxMark ?? 5}
        canEdit={!!data?.canEdit}
        onClose={(saved) => {
          setReview(null);
          if (saved) {
            setChanged(true);
            void reload();
          }
        }}
      />
    </FormDialog>
  );
}

function ReviewDialog({ row, graded, maxMark, canEdit, onClose }: { row: Detail["rows"][number] | null; graded: boolean; maxMark: number; canEdit: boolean; onClose: (saved: boolean) => void }) {
  const s = row?.submission;
  const [mark, setMark] = useState<string>("");
  const [feedback, setFeedback] = useState("");
  const act = useAction();
  useEffect(() => {
    setMark(s?.mark != null ? String(s.mark) : "");
    setFeedback(s?.feedback ?? "");
    act.setError("");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [row]);
  const send = async (status: "REVIEWED" | "RETURNED") => {
    if (!s) return;
    if (status === "RETURNED" && feedback.trim().length < 3) return act.setError("Nimani tuzatish kerakligini yozing");
    const ok = await act.run(() => post("tasks/review", { submissionId: s.id, status, mark: status === "REVIEWED" && graded && mark ? Number(mark) : null, feedback, revision: s.revision }), status === "REVIEWED" ? "Javob tekshirildi" : "Javob qaytarildi");
    if (ok) onClose(true);
  };
  return (
    <FormDialog
      open={!!row}
      title={row?.student.fullName ?? ""}
      subtitle={s ? `Yuborildi ${uzDateTime(s.submittedAt)}${s.reviewedAt ? ` · tekshirildi ${uzDateTime(s.reviewedAt)}` : ""}` : undefined}
      onClose={() => onClose(false)}
      busy={act.busy}
      error={act.error}
      extraActions={canEdit && s ? <Button color="secondary" onClick={() => send("RETURNED")} disabled={act.busy}>Qayta ishlashga qaytarish</Button> : undefined}
      onSubmit={canEdit && s ? () => send("REVIEWED") : undefined}
      submitLabel="Qabul qilish"
    >
      {s && (
        <>
          <Section>
            {s.answer ? <Typography sx={{ whiteSpace: "pre-wrap" }}>{s.answer}</Typography> : <Typography color="text.secondary">Matnli javob yo‘q</Typography>}
            {s.file && <Box sx={{ mt: 1.5 }}><FileLink file={s.file} /></Box>}
          </Section>
          {graded && (
            <TextField select label="Baho" value={mark} onChange={(e) => setMark(e.target.value)} disabled={!canEdit} sx={{ maxWidth: 200 }} helperText="Baho chorak bahosidagi kundalik qismga qo‘shiladi">
              <MenuItem value="">Bahosiz</MenuItem>
              {Array.from({ length: maxMark }, (_, i) => maxMark - i).map((m) => <MenuItem key={m} value={String(m)}>{m}</MenuItem>)}
            </TextField>
          )}
          <TextField label="Izoh o‘quvchiga" value={feedback} onChange={(e) => setFeedback(e.target.value)} multiline minRows={3} disabled={!canEdit} slotProps={{ htmlInput: { maxLength: 2000 } }} />
        </>
      )}
    </FormDialog>
  );
}

/* ───────────── pupil and parent ───────────── */
type MyTask = {
  id: string;
  title: string;
  description: string;
  assignedOn: string;
  dueOn: string;
  graded: boolean;
  file: FileMeta | null;
  subject: { name: string; color: string };
  teacher: string;
  state: State;
  submission: Submission | null;
};

export function CabinetTasksPage() {
  const { child, parent } = useCabinet();
  const { data, loading, error, reload } = useLoad<{ items: MyTask[]; maxMark: number }>(`tasks/student/${child.id}`);
  const [tab, setTab] = useState<"todo" | "sent" | "done">("todo");
  const [answer, setAnswer] = useState<MyTask | null>(null);
  const groups = {
    todo: (data?.items ?? []).filter((t) => ["OPEN", "MISSING", "RETURNED"].includes(t.state)),
    sent: (data?.items ?? []).filter((t) => ["SUBMITTED", "LATE"].includes(t.state)),
    done: (data?.items ?? []).filter((t) => t.state === "REVIEWED"),
  };
  const list = groups[tab].sort((a, b) => (tab === "todo" ? a.dueOn.localeCompare(b.dueOn) : b.dueOn.localeCompare(a.dueOn)));
  return (
    <Box>
      <PageHeader title="Topshiriqlar" />
      <Tabs value={tab} onChange={(_, v) => setTab(v)} sx={{ mb: 2, borderBottom: `1px solid ${tokens.border}` }} variant="scrollable">
        <Tab value="todo" label={`Bajarish kerak (${groups.todo.length})`} />
        <Tab value="sent" label={`Yuborilgan (${groups.sent.length})`} />
        <Tab value="done" label={`Tekshirilgan (${groups.done.length})`} />
      </Tabs>
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      {loading && !data && <LinearProgress />}
      <Stack gap={1.5}>
        {list.map((t) => (
          <Section key={t.id}>
            <Stack direction={{ xs: "column", sm: "row" }} justifyContent="space-between" gap={1}>
              <Box sx={{ minWidth: 0 }}>
                <Stack direction="row" gap={1} alignItems="center">
                  <ColorDot color={t.subject.color} />
                  <Typography variant="body2" color="text.secondary">{t.subject.name} · {t.teacher}</Typography>
                </Stack>
                <Typography variant="h6" component="h2" sx={{ mt: 0.5 }}>{t.title}</Typography>
                <Typography variant="body2" color={t.state === "MISSING" ? "error" : "text.secondary"}>Muddat: {uzDate(t.dueOn, { weekday: true })}</Typography>
              </Box>
              <Stack direction="row" gap={1} alignItems="flex-start" sx={{ flexShrink: 0 }}>
                <StatusPill label={STATE[t.state].label} tint={STATE[t.state].tint} />
                {t.submission?.mark != null && <StatusPill label={`Baho: ${t.submission.mark}`} tint="green" />}
              </Stack>
            </Stack>
            {t.description && <Typography sx={{ mt: 1.5, whiteSpace: "pre-wrap" }}>{t.description}</Typography>}
            {t.file && <Box sx={{ mt: 1 }}><FileLink file={t.file} /></Box>}
            {t.submission && (
              <Box sx={{ mt: 1.5, pt: 1.5, borderTop: `1px dashed ${tokens.border}` }}>
                <Typography variant="caption" color="text.secondary">Javob · {uzDateTime(t.submission.submittedAt)}</Typography>
                {t.submission.answer && <Typography sx={{ whiteSpace: "pre-wrap" }}>{t.submission.answer}</Typography>}
                {t.submission.file && <Box sx={{ mt: 0.5 }}><FileLink file={t.submission.file} /></Box>}
                {t.submission.feedback && (
                  <Alert severity={t.state === "RETURNED" ? "warning" : "info"} icon={false} sx={{ mt: 1 }}>
                    <b>O‘qituvchi:</b> {t.submission.feedback}
                  </Alert>
                )}
              </Box>
            )}
            {!parent && t.state !== "REVIEWED" && (
              <Button sx={{ mt: 1.5 }} variant={t.submission ? "outlined" : "contained"} onClick={() => setAnswer(t)}>
                {t.submission ? "Javobni o‘zgartirish" : "Javob yuborish"}
              </Button>
            )}
          </Section>
        ))}
        {data && !list.length && (
          <Section>
            <EmptyState icon={<AssignmentTurnedInOutlined />} title={tab === "todo" ? "Bajariladigan topshiriq yo‘q" : "Bu ro‘yxat bo‘sh"} description={tab === "todo" ? "Yangi topshiriq berilganda shu yerda ko‘rinadi." : undefined} />
          </Section>
        )}
      </Stack>
      <AnswerDialog task={answer} studentId={child.id} onClose={(saved) => { setAnswer(null); if (saved) { toast("Javob yuborildi"); void reload(); } }} />
    </Box>
  );
}

function AnswerDialog({ task, studentId, onClose }: { task: MyTask | null; studentId: string; onClose: (saved: boolean) => void }) {
  const [text, setText] = useState("");
  const [file, setFile] = useState<FileMeta | null>(null);
  const act = useAction();
  useEffect(() => {
    setText(task?.submission?.answer ?? "");
    setFile(task?.submission?.file ?? null);
    act.setError("");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [task]);
  const send = async () => {
    if (!text.trim() && !file) return act.setError("Javob yozing yoki fayl biriktiring");
    if (await act.run(() => post("tasks/submit", { homeworkId: task!.id, studentId, answer: text, fileId: file?.id ?? null, revision: task!.submission?.revision ?? 0 }))) onClose(true);
  };
  return (
    <FormDialog open={!!task} title={task?.title ?? ""} subtitle={task ? `${task.subject.name} · muddat ${uzDate(task.dueOn)}` : undefined} onClose={() => onClose(false)} onSubmit={send} busy={act.busy} error={act.error} submitLabel="Yuborish">
      {task && task.dueOn < todayIso() && <Alert severity="warning">Muddat o‘tgan. Javob “kech topshirildi” deb belgilanadi.</Alert>}
      <TextField label="Javob" value={text} onChange={(e) => setText(e.target.value)} multiline minRows={5} slotProps={{ htmlInput: { maxLength: 5000 } }} />
      <FilePicker value={file} onChange={setFile} disabled={act.busy} />
      <Tooltip title="Tekshirilgunga qadar javobni o‘zgartirish mumkin">
        <Typography variant="caption" color="text.secondary">O‘qituvchi tekshirgunga qadar javobni o‘zgartirishingiz mumkin.</Typography>
      </Tooltip>
    </FormDialog>
  );
}

