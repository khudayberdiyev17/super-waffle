/**
 * Chorak va yillik baholar (teacher approves the computed mark), xulq bahosi (homeroom teacher),
 * tabel (report card, printed or saved as PDF from the browser) and the school's grading rule.
 */
import { useEffect, useMemo, useState } from "react";
import { Alert, Box, Button, FormControlLabel, GlobalStyles, LinearProgress, MenuItem, Paper, Stack, Switch, Tab, Tabs, TextField, Tooltip, Typography } from "@mui/material";
import PrintRounded from "@mui/icons-material/PrintRounded";
import AutoFixHighRounded from "@mui/icons-material/AutoFixHighRounded";
import { post, type User } from "../api";
import { EmptyState, PageHeader, Section, StatusPill, uzDate } from "../ui";
import { SelectField, Toolbar, YearSelect, qs, toast, useAction, useClasses, useLoad, useSetup } from "../kit";
import { tokens } from "../theme";
import { useCabinet } from "./Cabinet";

const PERIODS = [1, 2, 3, 4, 5];
const periodLabel = (p: number) => (p === 5 ? "Yillik" : `${p}-chorak`);
const CONDUCT_LABEL: Record<number, string> = { 5: "A’lo", 4: "Yaxshi", 3: "Qoniqarli", 2: "Qoniqarsiz" };
const fmt = (v: number | null | undefined) => (v === null || v === undefined ? "—" : String(Math.round(v * 100) / 100));

type Rule = { daily: number; formative: number; summative: number; tasks: boolean; schoolName: string; maxMark: number };

/* ───────────── term / year marks ───────────── */
type IndexRow = { id: string; schoolClass: { name: string }; subject: { name: string; color: string }; teacher: { name: string }; group: { name: string } | null };
type SheetRow = {
  student: { id: string; code: string; fullName: string };
  parts: null | { daily: number | null; dailyCount: number; tasks: number; formative: number | null; summative: number | null; computed: number | null };
  termMarks: (number | null)[];
  computed: number | null;
  suggested: number | null;
  final: null | { mark: number; note: string; revision: number; approvedBy: string; approvedAt: string };
};
type Sheet = { period: number; rule: Rule; maxMark: number; canEdit: boolean; terms: { number: number; closed: boolean }[]; rows: SheetRow[]; assignment: { schoolClass: { name: string }; subject: { name: string } } };

export function FinalGradesPage({ teacher }: { teacher: boolean }) {
  const index = useLoad<IndexRow[]>("journal/index");
  const [assignmentId, setAssignmentId] = useState("");
  const [period, setPeriod] = useState(1);
  useEffect(() => {
    if (!assignmentId && index.data?.length) setAssignmentId(index.data[0].id);
  }, [index.data, assignmentId]);
  const { data, loading, error, reload } = useLoad<Sheet>(assignmentId ? `grades/sheet${qs({ assignmentId, period })}` : null);
  // Open on the current (first not closed) term until the user picks a tab.
  const [picked, setPicked] = useState(false);
  useEffect(() => {
    if (picked || !data?.terms[period - 1]?.closed) return;
    const open = data.terms.find((t) => !t.closed);
    if (open) setPeriod(open.number);
  }, [data, period, picked]);
  const [vals, setVals] = useState<Record<string, { mark: string; note: string }>>({});
  const act = useAction();
  useEffect(() => {
    if (!data) return;
    setVals(Object.fromEntries(data.rows.map((r) => [r.student.id, { mark: r.final ? String(r.final.mark) : "", note: r.final?.note ?? "" }])));
  }, [data]);
  const dirty = (data?.rows ?? []).filter((r) => {
    const v = vals[r.student.id];
    return v && v.mark !== "" && (String(r.final?.mark ?? "") !== v.mark || (r.final?.note ?? "") !== v.note);
  });
  const needNote = (r: SheetRow) => {
    const v = vals[r.student.id];
    return !!v && v.mark !== "" && r.suggested !== null && Number(v.mark) !== r.suggested;
  };
  const missingNote = dirty.filter((r) => needNote(r) && vals[r.student.id].note.trim().length < 5);
  const approved = (data?.rows ?? []).filter((r) => r.final).length;
  const fillSuggested = () => setVals((v) => Object.fromEntries((data?.rows ?? []).map((r) => [r.student.id, v[r.student.id]?.mark ? v[r.student.id] : { mark: r.suggested === null ? "" : String(r.suggested), note: v[r.student.id]?.note ?? "" }])));
  const save = async () => {
    if (!data) return;
    if (missingNote.length) return act.setError(`${missingNote.length} ta o‘quvchiga qoidadan farqli baho sababini yozing`);
    const rows = dirty.map((r) => ({ studentId: r.student.id, mark: Number(vals[r.student.id].mark), note: vals[r.student.id].note, revision: r.final?.revision ?? 0 }));
    const res = await act.run(() => post("grades/approve", { assignmentId, period, rows }));
    if (res) {
      toast(`${(res as { saved: number }).saved} ta baho tasdiqlandi`);
      void reload();
    }
  };
  const rule = data?.rule;
  return (
    <Box>
      <PageHeader
        title="Chorak baholari"
        description={rule ? `Qoida: kunlik baholar ${rule.daily}%${rule.tasks ? " (topshiriq baholari bilan)" : ""}, formativ ${rule.formative}%, summativ ${rule.summative}%. Ma’lumot bo‘lmagan qism hisobga olinmaydi. Yillik baho — tasdiqlangan chorak baholari o‘rtachasi.` : "Hisoblangan bahoni ko‘rib chiqing va tasdiqlang."}
      />
      <Toolbar>
        <SelectField size="small" label="Sinf va fan" value={assignmentId} onChange={setAssignmentId} options={(index.data ?? []).map((r) => ({ value: r.id, label: `${r.group?.name ?? r.schoolClass.name} · ${r.subject.name}${teacher ? "" : ` · ${r.teacher.name}`}` }))} sx={{ minWidth: 260 }} />
      </Toolbar>
      <Tabs value={period} onChange={(_, v) => { setPicked(true); setPeriod(v); }} sx={{ mb: 2, borderBottom: `1px solid ${tokens.border}` }} variant="scrollable">
        {PERIODS.map((p) => <Tab key={p} value={p} label={periodLabel(p) + (data?.terms[p - 1]?.closed ? " · yopilgan" : "")} />)}
      </Tabs>
      {(error || act.error) && <Alert severity="error" sx={{ mb: 2 }}>{error || act.error}</Alert>}
      {data && !data.canEdit && <Alert severity="info" sx={{ mb: 2 }}>Chorak yopilgan: baholar faqat ko‘rish uchun. O‘zgartirish uchun ma’muriyat chorakni ochishi kerak.</Alert>}
      {index.data && !index.data.length && <Section><EmptyState title="Sizga sinf biriktirilmagan" /></Section>}
      {(loading || act.busy) && <LinearProgress />}
      {data && (
        <Paper variant="outlined" sx={{ overflowX: "auto" }}>
          <Stack direction="row" alignItems="center" gap={1} sx={{ px: 2, py: 1.5, borderBottom: `1px solid ${tokens.border}` }} flexWrap="wrap">
            <Typography fontWeight={700}>{data.assignment.schoolClass.name} · {data.assignment.subject.name} · {periodLabel(period)}</Typography>
            <StatusPill label={`Tasdiqlangan: ${approved} / ${data.rows.length}`} tint={approved === data.rows.length && approved ? "green" : "slate"} />
            <Box sx={{ flex: 1 }} />
            <Button size="small" startIcon={<AutoFixHighRounded />} disabled={!data.canEdit} onClick={fillSuggested}>Hisoblanganini qo‘yish</Button>
            <Button size="small" variant="contained" disabled={!data.canEdit || !dirty.length || act.busy} onClick={save}>Tasdiqlash ({dirty.length})</Button>
          </Stack>
          <Box component="table" sx={{ width: "100%", minWidth: 820, borderCollapse: "collapse", "& td, & th": { px: 1.5, py: 1, borderTop: `1px solid ${tokens.border}`, textAlign: "left", fontSize: 14 }, "& th": { color: "text.secondary", fontWeight: 600, fontSize: 12, bgcolor: tokens.surface } }}>
            <thead>
              <tr>
                <th style={{ width: 36 }}>#</th>
                <th>O‘quvchi</th>
                {period === 5 ? [1, 2, 3, 4].map((n) => <th key={n} style={{ textAlign: "center" }}>{n}-ch.</th>) : (
                  <>
                    <th style={{ textAlign: "center" }}>Kunlik</th>
                    <th style={{ textAlign: "center" }}>Formativ</th>
                    <th style={{ textAlign: "center" }}>Summativ</th>
                  </>
                )}
                <th style={{ textAlign: "center" }}>Hisoblangan</th>
                <th style={{ width: 110 }}>Baho</th>
                <th>Izoh / holat</th>
              </tr>
            </thead>
            <tbody>
              {data.rows.map((r, i) => {
                const v = vals[r.student.id] ?? { mark: "", note: "" };
                return (
                  <tr key={r.student.id}>
                    <td>{i + 1}</td>
                    <td><Typography fontWeight={600} fontSize={14}>{r.student.fullName}</Typography></td>
                    {period === 5 ? r.termMarks.map((m, k) => <td key={k} style={{ textAlign: "center" }}>{m ?? "—"}</td>) : (
                      <>
                        <td style={{ textAlign: "center" }}>
                          <Tooltip title={`${r.parts?.dailyCount ?? 0} ta dars bahosi${r.parts?.tasks ? `, ${r.parts.tasks} ta topshiriq bahosi` : ""}`}><span>{fmt(r.parts?.daily)}</span></Tooltip>
                        </td>
                        <td style={{ textAlign: "center" }}>{fmt(r.parts?.formative)}</td>
                        <td style={{ textAlign: "center" }}>{fmt(r.parts?.summative)}</td>
                      </>
                    )}
                    <td style={{ textAlign: "center" }}><b>{fmt(r.computed)}</b>{r.suggested !== null && <Typography variant="caption" color="text.secondary" component="span"> → {r.suggested}</Typography>}</td>
                    <td>
                      <TextField select size="small" value={v.mark} disabled={!data.canEdit} onChange={(e) => setVals({ ...vals, [r.student.id]: { ...v, mark: e.target.value } })} sx={{ width: 90 }} slotProps={{ htmlInput: { "aria-label": `${r.student.fullName}: baho` } }}>
                        <MenuItem value="">—</MenuItem>
                        {Array.from({ length: data.maxMark }, (_, k) => data.maxMark - k).map((m) => <MenuItem key={m} value={String(m)}>{m}</MenuItem>)}
                      </TextField>
                    </td>
                    <td>
                      {needNote(r) ? (
                        <TextField size="small" fullWidth value={v.note} disabled={!data.canEdit} placeholder="Qoidadan farq sababi" error={v.note.trim().length < 5} onChange={(e) => setVals({ ...vals, [r.student.id]: { ...v, note: e.target.value } })} slotProps={{ htmlInput: { maxLength: 300 } }} />
                      ) : r.final ? (
                        <Typography variant="caption" color="text.secondary">Tasdiqlandi · {r.final.approvedBy} · {uzDate(r.final.approvedAt.slice(0, 10))}</Typography>
                      ) : (
                        <Typography variant="caption" color="text.secondary">Tasdiqlanmagan</Typography>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </Box>
          {!data.rows.length && <EmptyState compact title="O‘quvchilar yo‘q" />}
        </Paper>
      )}
    </Box>
  );
}

/* ───────────── behaviour (homeroom) ───────────── */
type ConductRow = { student: { id: string; fullName: string }; lessonMarks: number; low: number; termGrades: (number | null)[]; computed: number | null; suggested: number; final: null | { mark: number; note: string; revision: number } };
type ConductSheet = { schoolClass: { id: string; name: string }; period: number; canEdit: boolean; terms: { number: number; closed: boolean }[]; rows: ConductRow[] };

function useClassChoice(user: User) {
  const teacher = user.role === "TEACHER";
  const setup = useSetup(!teacher);
  const mine = useLoad<{ id: string; name: string }[]>(teacher ? "teacher/homeroom" : null);
  const all = useClasses(teacher ? "" : setup.yearId);
  const options = (teacher ? mine.data : all.data) ?? [];
  const [classId, setClassId] = useState("");
  useEffect(() => {
    if (options.length && !options.some((o) => o.id === classId)) setClassId(options[0].id);
  }, [options, classId]);
  return { teacher, setup, options, classId, setClassId, loaded: teacher ? !!mine.data : !!all.data };
}

export function ConductPage({ user }: { user: User }) {
  const c = useClassChoice(user);
  const [period, setPeriod] = useState(1);
  const { data, loading, error, reload } = useLoad<ConductSheet>(c.classId ? `grades/conduct-sheet${qs({ classId: c.classId, period })}` : null);
  const [picked, setPicked] = useState(false);
  useEffect(() => {
    if (picked || !data?.terms?.[period - 1]?.closed) return;
    const open = data.terms.find((t) => !t.closed);
    if (open) setPeriod(open.number);
  }, [data, period, picked]);
  const [vals, setVals] = useState<Record<string, { mark: string; note: string }>>({});
  const act = useAction();
  useEffect(() => {
    if (data) setVals(Object.fromEntries(data.rows.map((r) => [r.student.id, { mark: r.final ? String(r.final.mark) : "", note: r.final?.note ?? "" }])));
  }, [data]);
  const dirty = (data?.rows ?? []).filter((r) => {
    const v = vals[r.student.id];
    return v && v.mark !== "" && (String(r.final?.mark ?? "") !== v.mark || (r.final?.note ?? "") !== v.note);
  });
  const save = async () => {
    const bad = dirty.filter((r) => Number(vals[r.student.id].mark) <= 3 && vals[r.student.id].note.trim().length < 5);
    if (bad.length) return act.setError(`${bad.length} ta past xulq bahosiga sabab yozing`);
    const res = await act.run(() => post("grades/conduct-approve", { classId: c.classId, period, rows: dirty.map((r) => ({ studentId: r.student.id, mark: Number(vals[r.student.id].mark), note: vals[r.student.id].note, revision: r.final?.revision ?? 0 })) }));
    if (res) {
      toast("Xulq baholari saqlandi");
      void reload();
    }
  };
  return (
    <Box>
      <PageHeader title="Xulq baholari" />
      <Toolbar actions={!c.teacher ? <YearSelect years={c.setup.years} value={c.setup.yearId} onChange={c.setup.setYearId} /> : undefined}>
        <SelectField size="small" label="Sinf" value={c.classId} onChange={c.setClassId} options={c.options.map((o) => ({ value: o.id, label: o.name }))} sx={{ minWidth: 140 }} />
      </Toolbar>
      {c.loaded && !c.options.length && <Section><EmptyState title="Siz sinf rahbari emassiz" description="Xulq bahosini sinf rahbari qo‘yadi." /></Section>}
      {!!c.options.length && (
        <>
          <Tabs value={period} onChange={(_, v) => { setPicked(true); setPeriod(v); }} sx={{ mb: 2, borderBottom: `1px solid ${tokens.border}` }} variant="scrollable">
            {PERIODS.map((p) => <Tab key={p} value={p} label={periodLabel(p) + (data?.terms?.[p - 1]?.closed ? " · yopilgan" : "")} />)}
          </Tabs>
          {(error || act.error) && <Alert severity="error" sx={{ mb: 2 }}>{error || act.error}</Alert>}
          {(loading || act.busy) && <LinearProgress />}
          {data && (
            <Section
              title={`${data.schoolClass.name} · ${periodLabel(period)}`}
              actions={
                <>
                  <Button size="small" startIcon={<AutoFixHighRounded />} disabled={!data.canEdit} onClick={() => setVals((v) => Object.fromEntries(data.rows.map((r) => [r.student.id, v[r.student.id]?.mark ? v[r.student.id] : { mark: String(r.suggested), note: "" }])))}>Tavsiyani qo‘yish</Button>
                  <Button size="small" variant="contained" disabled={!data.canEdit || !dirty.length || act.busy} onClick={save}>Saqlash ({dirty.length})</Button>
                </>
              }
              padded={false}
            >
              {data.rows.map((r, i) => {
                const v = vals[r.student.id] ?? { mark: "", note: "" };
                return (
                  <Stack key={r.student.id} direction={{ xs: "column", md: "row" }} gap={1.5} alignItems={{ md: "center" }} sx={{ px: 2.5, py: 1.25, borderTop: i ? `1px solid ${tokens.border}` : 0 }}>
                    <Typography fontWeight={600} sx={{ flex: 1, minWidth: 0 }}>{i + 1}. {r.student.fullName}</Typography>
                    <Typography variant="body2" color="text.secondary" sx={{ width: { md: 230 } }}>
                      {period === 5 ? `Choraklar: ${r.termGrades.map((m) => m ?? "—").join(" · ")}` : r.lessonMarks ? `Darslarda: ${r.lessonMarks} ta baho, o‘rtacha ${fmt(r.computed)}${r.low ? `, ${r.low} ta past` : ""}` : "Darslarda xulq bahosi yo‘q"}
                    </Typography>
                    <TextField select size="small" value={v.mark} disabled={!data.canEdit} onChange={(e) => setVals({ ...vals, [r.student.id]: { ...v, mark: e.target.value } })} sx={{ width: 150 }} slotProps={{ htmlInput: { "aria-label": `${r.student.fullName}: xulq` } }}>
                      <MenuItem value="">—</MenuItem>
                      {[5, 4, 3, 2].map((m) => <MenuItem key={m} value={String(m)}>{m} · {CONDUCT_LABEL[m]}</MenuItem>)}
                    </TextField>
                    <TextField size="small" value={v.note} disabled={!data.canEdit} placeholder={Number(v.mark) <= 3 && v.mark ? "Sabab (majburiy)" : "Izoh"} error={!!v.mark && Number(v.mark) <= 3 && v.note.trim().length < 5} onChange={(e) => setVals({ ...vals, [r.student.id]: { ...v, note: e.target.value } })} sx={{ width: { md: 240 } }} slotProps={{ htmlInput: { maxLength: 300 } }} />
                  </Stack>
                );
              })}
            </Section>
          )}
        </>
      )}
    </Box>
  );
}

/* ───────────── tabel (report card) ───────────── */
type Cards = {
  schoolName: string;
  year: string;
  className: string;
  homeroomTeacher: string | null;
  terms: { number: number; closed: boolean }[];
  cards: { student: { id: string; code: string; fullName: string }; subjects: { name: string; marks: (number | null)[] }[]; conduct: (number | null)[]; attendance: { absent: number; excused: number; late: number }[] }[];
};

const printCss = (
  <GlobalStyles
    styles={{
      "@media print": {
        "@page": { size: "A4", margin: "12mm" },
        "body *": { visibility: "hidden" },
        ".print-area, .print-area *": { visibility: "visible" },
        ".print-area": { position: "absolute", left: 0, top: 0, width: "100%" },
        ".no-print": { display: "none !important" },
        ".report-card": { breakAfter: "page", boxShadow: "none !important", border: "0 !important" },
      },
    }}
  />
);

function ReportCard({ data, card }: { data: Cards; card: Cards["cards"][number] }) {
  const cell = { border: "1px solid #94A3B8", padding: "5px 8px", fontSize: 13 } as const;
  const center = { ...cell, textAlign: "center" as const, width: 64 };
  return (
    <Paper className="report-card" variant="outlined" sx={{ p: { xs: 2, sm: 4 }, mb: 3, bgcolor: "#fff", color: "#0F172A" }}>
      <Box sx={{ textAlign: "center", mb: 2 }}>
        {data.schoolName && <Typography fontWeight={700}>{data.schoolName}</Typography>}
        <Typography variant="h5" component="h2" fontWeight={800} sx={{ mt: 0.5 }}>O‘QUVCHI TABELI</Typography>
        <Typography variant="body2">{data.year} o‘quv yili</Typography>
      </Box>
      <Stack direction="row" justifyContent="space-between" flexWrap="wrap" gap={1} sx={{ mb: 2 }}>
        <Typography><b>O‘quvchi:</b> {card.student.fullName}</Typography>
        <Typography><b>Sinf:</b> {data.className}</Typography>
        <Typography><b>ID:</b> {card.student.code}</Typography>
      </Stack>
      <table style={{ width: "100%", borderCollapse: "collapse" }}>
        <thead>
          <tr style={{ background: "#F1F5F9" }}>
            <th style={{ ...cell, textAlign: "left" }}>Fan</th>
            {[1, 2, 3, 4].map((n) => <th key={n} style={center}>{n}-chorak</th>)}
            <th style={center}>Yillik</th>
          </tr>
        </thead>
        <tbody>
          {card.subjects.map((s) => (
            <tr key={s.name}>
              <td style={cell}>{s.name}</td>
              {s.marks.map((m, i) => <td key={i} style={{ ...center, fontWeight: i === 4 ? 700 : 400 }}>{m ?? ""}</td>)}
            </tr>
          ))}
          <tr style={{ background: "#F8FAFC" }}>
            <td style={{ ...cell, fontWeight: 700 }}>Xulq</td>
            {card.conduct.map((m, i) => <td key={i} style={{ ...center, fontWeight: 700 }}>{m ?? ""}</td>)}
          </tr>
          <tr>
            <td style={cell}>Qoldirilgan darslar (sababsiz / sababli)</td>
            {card.attendance.map((a, i) => <td key={i} style={center}>{a.absent} / {a.excused}</td>)}
          </tr>
          <tr>
            <td style={cell}>Kechikishlar</td>
            {card.attendance.map((a, i) => <td key={i} style={center}>{a.late}</td>)}
          </tr>
        </tbody>
      </table>
      <Stack direction="row" justifyContent="space-between" sx={{ mt: 5 }} flexWrap="wrap" gap={2}>
        <Typography>Sinf rahbari: {data.homeroomTeacher ?? "________________"} ____________</Typography>
        <Typography>Direktor: ____________</Typography>
        <Typography>Ota-ona: ____________</Typography>
      </Stack>
      <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 2 }}>Chop etilgan sana: {uzDate(new Date())}</Typography>
    </Paper>
  );
}

function CardsView({ data, title }: { data: Cards; title?: string }) {
  return (
    <>
      {printCss}
      <Stack direction="row" alignItems="center" gap={1} sx={{ mb: 2 }} className="no-print">
        {title && <Typography fontWeight={700}>{title}</Typography>}
        <Box sx={{ flex: 1 }} />
        <Button variant="contained" startIcon={<PrintRounded />} onClick={() => window.print()} disabled={!data.cards.length}>
          PDF yuklab olish / chop etish
        </Button>
      </Stack>
      <Alert severity="info" className="no-print" sx={{ mb: 2 }}>
        “PDF yuklab olish” oynasida printer o‘rniga “PDF sifatida saqlash” (Save as PDF) ni tanlang. Har bir o‘quvchi alohida sahifada chiqadi.
      </Alert>
      <Box className="print-area">
        {data.cards.map((c) => <ReportCard key={c.student.id} data={data} card={c} />)}
      </Box>
      {!data.cards.length && <Section><EmptyState title="O‘quvchilar topilmadi" /></Section>}
    </>
  );
}

export function ReportCardsPage({ user }: { user: User }) {
  const c = useClassChoice(user);
  const [studentId, setStudentId] = useState("");
  useEffect(() => setStudentId(""), [c.classId]);
  const all = useLoad<Cards>(c.classId ? `grades/report-card${qs({ classId: c.classId })}` : null);
  const shown = useMemo(() => (all.data && studentId ? { ...all.data, cards: all.data.cards.filter((x) => x.student.id === studentId) } : all.data), [all.data, studentId]);
  return (
    <Box>
      <PageHeader title="Tabel" />
      <Toolbar actions={!c.teacher ? <YearSelect years={c.setup.years} value={c.setup.yearId} onChange={c.setup.setYearId} /> : undefined}>
        <SelectField size="small" label="Sinf" value={c.classId} onChange={c.setClassId} options={c.options.map((o) => ({ value: o.id, label: o.name }))} sx={{ minWidth: 140 }} />
        <SelectField size="small" label="O‘quvchi" value={studentId} onChange={setStudentId} empty="Butun sinf" options={(all.data?.cards ?? []).map((x) => ({ value: x.student.id, label: x.student.fullName }))} sx={{ minWidth: 220 }} />
      </Toolbar>
      {c.loaded && !c.options.length && <Section><EmptyState title="Siz sinf rahbari emassiz" description="Tabelni sinf rahbari yoki ma’muriyat chiqaradi." /></Section>}
      {all.error && <Alert severity="error" sx={{ mb: 2 }}>{all.error}</Alert>}
      {all.loading && <LinearProgress />}
      {shown && <CardsView data={shown} title={`${shown.className} · ${shown.cards.length} ta tabel`} />}
    </Box>
  );
}

export function CabinetReportCardPage() {
  const { child } = useCabinet();
  const { data, error, loading } = useLoad<Cards>(`grades/report-card/student/${child.id}`);
  return (
    <Box>
      <PageHeader title="Tabel" />
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      {loading && <LinearProgress />}
      {data && <CardsView data={data} />}
    </Box>
  );
}

/* ───────────── rule (settings) ───────────── */
export function GradeRulePage() {
  const { data, reload } = useLoad<Rule>("grades/rule");
  const [f, setF] = useState<Rule | null>(null);
  const act = useAction();
  useEffect(() => setF(data), [data]);
  if (!f) return <LinearProgress />;
  const sum = f.daily + f.formative + f.summative;
  const num = (k: "daily" | "formative" | "summative") => (
    <TextField label={{ daily: "Kunlik baholar, %", formative: "Formativ, %", summative: "Summativ, %" }[k]} type="number" value={f[k]} onChange={(e) => setF({ ...f, [k]: Math.max(0, Math.min(100, Number(e.target.value) || 0)) })} slotProps={{ htmlInput: { min: 0, max: 100 } }} fullWidth />
  );
  return (
    <Box>
      <PageHeader title="Chorak bahosi qoidasi" />
      <Section sx={{ maxWidth: 720 }}>
        <Stack gap={2}>
          {act.error && <Alert severity="error">{act.error}</Alert>}
          <Stack direction={{ xs: "column", sm: "row" }} gap={2}>
            {num("daily")}
            {num("formative")}
            {num("summative")}
          </Stack>
          <Typography variant="body2" color={sum === 100 ? "text.secondary" : "error"}>Jami: {sum}% {sum !== 100 && "— 100% bo‘lishi kerak"}</Typography>
          <FormControlLabel control={<Switch checked={f.tasks} onChange={(e) => setF({ ...f, tasks: e.target.checked })} />} label="Topshiriq baholari kunlik baholarga qo‘shilsin" />
          <Typography variant="body2" color="text.secondary">Formativ va summativ ballar (0–100) {f.maxMark} ballik shkalaga o‘giriladi: 85 ball → {Math.round((85 / 100) * f.maxMark * 100) / 100}.</Typography>
          <TextField label="Maktab nomi (tabel va xabarlarda)" value={f.schoolName} onChange={(e) => setF({ ...f, schoolName: e.target.value })} slotProps={{ htmlInput: { maxLength: 150 } }} />
          <Box>
            <Button variant="contained" disabled={sum !== 100 || act.busy} onClick={async () => { if (await act.run(() => post("grades/rule", { daily: f.daily, formative: f.formative, summative: f.summative, tasks: f.tasks, schoolName: f.schoolName }), "Qoida saqlandi")) void reload(); }}>
              Saqlash
            </Button>
          </Box>
        </Stack>
      </Section>
    </Box>
  );
}
