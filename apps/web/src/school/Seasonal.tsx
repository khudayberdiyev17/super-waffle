import { useEffect, useState } from "react";
import { Alert, Box, Button, LinearProgress, Paper, Stack, TextField, ToggleButton, ToggleButtonGroup, Typography } from "@mui/material";
import AddRounded from "@mui/icons-material/AddRounded";
import { api, post } from "../api";
import { PageHeader, StatusPill, uzDate } from "../ui";
import { ColorDot, DataTable, FormDialog, SearchField, SelectField, Toolbar, YearSelect, qs, scoreTint, todayIso, useAction, useClasses, useDebounced, useLoad, useSetup, type Term } from "../kit";
import { tints, tokens } from "../theme";

type Entry = {
  id: string;
  score: number;
  note: string;
  student: { id: string; fullName: string };
  assessment: { id: string; title: string; kind: string; heldOn: string; term: { number: number; closed: boolean }; assignment: { id: string; schoolClass: { name: string }; subject: { name: string; color: string }; group: { name: string } | null } };
};
type IndexRow = { id: string; schoolClass: { name: string }; subject: { id: string; name: string; color: string; seasonal: boolean }; teacher: { name: string }; group: { name: string } | null };
const KIND: Record<string, string> = { FORMATIVE: "Formativ", SUMMATIVE: "Summativ" };

export function SeasonalPage() {
  const setup = useSetup();
  const classes = useClasses(setup.yearId);
  const terms = useLoad<Term[]>(setup.yearId ? `learning/terms?yearId=${setup.yearId}` : null);
  const [termId, setTermId] = useState("");
  const [classId, setClassId] = useState("");
  const [subjectId, setSubjectId] = useState("");
  const [kind, setKind] = useState("");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const dq = useDebounced(q);
  const { data, loading, error, reload } = useLoad<{ items: Entry[]; total: number }>(setup.yearId ? `seasonal${qs({ yearId: setup.yearId, termId, classId, subjectId, kind, q: dq, page })}` : null);
  const [sheet, setSheet] = useState<null | { assignmentId?: string; kind?: string; heldOn?: string; title?: string }>(null);
  useEffect(() => setPage(1), [termId, classId, subjectId, kind, dq]);
  return (
    <Box>
      <PageHeader
        title="Mavsumiy baholash"
        actions={<Button variant="contained" startIcon={<AddRounded />} onClick={() => setSheet({})}>Baholash kiritish</Button>}
      />
      <Toolbar actions={<YearSelect years={setup.years} value={setup.yearId} onChange={setup.setYearId} />}>
        <SearchField value={q} onChange={setQ} placeholder="O‘quvchi ismi" />
        <SelectField size="small" label="Chorak" value={termId} onChange={setTermId} empty="Barchasi" options={(terms.data ?? []).map((t) => ({ value: t.id, label: `${t.number}-chorak` }))} sx={{ minWidth: 120 }} />
        <SelectField size="small" label="Sinf" value={classId} onChange={setClassId} empty="Barchasi" options={(classes.data ?? []).map((c) => ({ value: c.id, label: c.name }))} sx={{ minWidth: 120 }} />
        <SelectField size="small" label="Fan" value={subjectId} onChange={setSubjectId} empty="Barchasi" options={setup.subjects.filter((s) => s.seasonal).map((s) => ({ value: s.id, label: s.name }))} sx={{ minWidth: 140 }} />
        <ToggleButtonGroup exclusive size="small" value={kind} onChange={(_, v) => setKind(v ?? "")}>
          <ToggleButton value="FORMATIVE">Formativ</ToggleButton>
          <ToggleButton value="SUMMATIVE">Summativ</ToggleButton>
        </ToggleButtonGroup>
      </Toolbar>
      <DataTable
        rows={data?.items}
        loading={loading}
        error={error}
        rowKey={(r) => r.id}
        page={page}
        total={data?.total}
        onPage={setPage}
        empty="Natijalar hali kiritilmagan"
        emptyHint="“Baholash kiritish” orqali sinf yoki guruh uchun ballarni kiriting."
        onRowClick={(r) => setSheet({ assignmentId: r.assessment.assignment.id, kind: r.assessment.kind, heldOn: r.assessment.heldOn.slice(0, 10), title: r.assessment.title })}
        columns={[
          { key: "s", label: "O‘quvchi", render: (r) => <Typography fontWeight={600}>{r.student.fullName}</Typography> },
          { key: "c", label: "Sinf / guruh", render: (r) => r.assessment.assignment.group?.name ?? r.assessment.assignment.schoolClass.name },
          { key: "f", label: "Fan", render: (r) => <Stack direction="row" gap={1} alignItems="center"><ColorDot color={r.assessment.assignment.subject.color} />{r.assessment.assignment.subject.name}</Stack> },
          { key: "k", label: "Turi", render: (r) => <StatusPill label={KIND[r.assessment.kind]} tint={r.assessment.kind === "SUMMATIVE" ? "violet" : "teal"} /> },
          { key: "t", label: "Nomi", render: (r) => r.assessment.title },
          { key: "d", label: "Sana", render: (r) => `${uzDate(r.assessment.heldOn.slice(0, 10))} · ${r.assessment.term.number}-ch.` },
          { key: "b", label: "Ball", align: "right", render: (r) => <Box component="b" sx={{ color: tints[scoreTint(r.score)].fg }}>{r.score}</Box> },
        ]}
      />
      <SheetDialog init={sheet} yearId={setup.yearId} onClose={() => setSheet(null)} onSaved={() => { setSheet(null); void reload(); }} />
    </Box>
  );
}

type Sheet = { title: string; canEdit: boolean; term: Term | null; rows: { student: { id: string; fullName: string }; score: number | null; note: string }[] };
function SheetDialog({ init, yearId, onClose, onSaved }: { init: null | { assignmentId?: string; kind?: string; heldOn?: string; title?: string }; yearId: string; onClose: () => void; onSaved: () => void }) {
  const index = useLoad<IndexRow[]>(init ? `journal/index?yearId=${yearId}` : null);
  const [assignmentId, setAssignmentId] = useState("");
  const [kind, setKind] = useState("FORMATIVE");
  const [heldOn, setHeldOn] = useState(todayIso());
  const [title, setTitle] = useState("");
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [vals, setVals] = useState<Record<string, { score: string; note: string }>>({});
  const act = useAction();
  useEffect(() => {
    if (!init) return;
    setAssignmentId(init.assignmentId ?? "");
    setKind(init.kind ?? "FORMATIVE");
    setHeldOn(init.heldOn ?? todayIso());
    setTitle(init.title ?? "");
    setSheet(null);
    act.setError("");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [init]);
  const seasonal = (index.data ?? []).filter((r) => r.subject.seasonal);
  const load = async () => {
    if (!assignmentId) return act.setError("Sinf va fanni tanlang");
    const s = await act.run(() => api(`seasonal/sheet${qs({ assignmentId, kind, heldOn, title })}`) as Promise<Sheet>);
    if (!s) return;
    setSheet(s);
    setTitle(s.title);
    setVals(Object.fromEntries(s.rows.map((r) => [r.student.id, { score: r.score === null ? "" : String(r.score), note: r.note }])));
  };
  useEffect(() => {
    if (init?.assignmentId) void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [assignmentId, kind, heldOn]);
  const save = async () => {
    if (!sheet) return load();
    const rows = sheet.rows.map((r) => {
      const v = vals[r.student.id];
      return { studentId: r.student.id, score: v.score === "" ? null : Number(v.score), note: v.note };
    });
    if (rows.some((r) => r.score !== null && (Number.isNaN(r.score) || r.score < 0 || r.score > 100))) return act.setError("Ball 0–100 oralig‘ida bo‘lsin");
    if (await act.run(() => post("seasonal", { assignmentId, kind, heldOn, title, rows }), "Natijalar saqlandi")) onSaved();
  };
  const filled = sheet ? sheet.rows.filter((r) => vals[r.student.id]?.score !== "").length : 0;
  return (
    <FormDialog open={!!init} title="Mavsumiy baholash" maxWidth="md" onClose={onClose} onSubmit={!sheet || sheet.canEdit ? save : undefined} submitLabel={sheet ? "Saqlash" : "Ro‘yxatni ochish"} busy={act.busy} error={act.error}>
      <Stack direction={{ xs: "column", sm: "row" }} gap={1.5}>
        <SelectField label="Sinf / guruh · fan" value={assignmentId} onChange={(v) => { setAssignmentId(v); setSheet(null); }} helperText={index.data && !seasonal.length ? "Mavsumiy baholanadigan fan yo‘q — Fanlar sahifasida yoqing" : undefined} options={seasonal.map((r) => ({ value: r.id, label: `${r.group?.name ?? r.schoolClass.name} · ${r.subject.name}` }))} sx={{ flex: 2 }} />
        <SelectField label="Turi" value={kind} onChange={(v) => { setKind(v); setSheet(null); }} options={Object.entries(KIND).map(([value, label]) => ({ value, label }))} sx={{ flex: 1 }} />
      </Stack>
      <Stack direction={{ xs: "column", sm: "row" }} gap={1.5}>
        <TextField label="Sana" type="date" value={heldOn} onChange={(e) => { setHeldOn(e.target.value); setSheet(null); }} slotProps={{ inputLabel: { shrink: true }, htmlInput: { max: todayIso() } }} sx={{ flex: 1 }} />
        <TextField label="Nomi" placeholder={kind === "FORMATIVE" ? "Formativ baholash" : "Summativ baholash"} value={title} onChange={(e) => setTitle(e.target.value)} onBlur={() => sheet && void load()} sx={{ flex: 2 }} />
      </Stack>
      {act.busy && !sheet && <LinearProgress />}
      {sheet && (
        <>
          <Stack direction="row" gap={1}>
            <StatusPill label={`${filled}/${sheet.rows.length} kiritildi`} tint="blue" />
            {sheet.term && <StatusPill label={`${sheet.term.number}-chorak`} tint="slate" />}
          </Stack>
          {!sheet.canEdit && <Alert severity="info">Chorak yopilgan yoki sana chorakka kirmaydi — faqat ko‘rish mumkin.</Alert>}
          <Paper variant="outlined">
            {sheet.rows.map((r, i) => {
              const v = vals[r.student.id] ?? { score: "", note: "" };
              const n = v.score === "" ? null : Number(v.score);
              return (
                <Stack key={r.student.id} direction="row" alignItems="center" gap={1.5} sx={{ px: 1.5, py: 0.75, borderTop: i ? `1px solid ${tokens.border}` : undefined }}>
                  <Typography sx={{ width: 28, color: tokens.muted }}>{i + 1}.</Typography>
                  <Typography sx={{ flex: 1 }}>{r.student.fullName}</Typography>
                  <TextField size="small" type="number" value={v.score} disabled={!sheet.canEdit} onChange={(e) => setVals({ ...vals, [r.student.id]: { ...v, score: e.target.value } })} sx={{ width: 96, "& input": { fontWeight: 700, color: n !== null ? tints[scoreTint(n)].fg : undefined } }} slotProps={{ htmlInput: { min: 0, max: 100, "aria-label": `${r.student.fullName} ball` } }} />
                  <TextField size="small" placeholder="Izoh" value={v.note} disabled={!sheet.canEdit} onChange={(e) => setVals({ ...vals, [r.student.id]: { ...v, note: e.target.value } })} sx={{ width: 220 }} />
                </Stack>
              );
            })}
            {!sheet.rows.length && <Typography sx={{ p: 2 }} color="text.secondary">Bu sanada ro‘yxatda o‘quvchi yo‘q.</Typography>}
          </Paper>
        </>
      )}
    </FormDialog>
  );
}
