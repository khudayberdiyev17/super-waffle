import { useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import {
  Alert,
  Box,
  Button,
  Chip,
  IconButton,
  LinearProgress,
  MenuItem,
  Paper,
  Popover,
  Stack,
  Tab,
  Tabs,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  Typography,
} from "@mui/material";
import ArrowBackRounded from "@mui/icons-material/ArrowBackRounded";
import AddRounded from "@mui/icons-material/AddRounded";
import DeleteOutlineRounded from "@mui/icons-material/DeleteOutlineRounded";
import ArrowUpwardRounded from "@mui/icons-material/ArrowUpwardRounded";
import MenuBookOutlined from "@mui/icons-material/MenuBookOutlined";
import { post } from "../api";
import { EmptyState, PageHeader, StatusPill, uzDate } from "../ui";
import { ColorDot, FormDialog, LEVELS, SearchField, SelectField, Toolbar, WEEKDAYS_SHORT, YearSelect, hhmm, lessonNotStarted, pct, qs, scoreTint, todayIso, useAction, useDebounced, useLoad, useSetup, type Term } from "../kit";
import { tints, tokens } from "../theme";

/* ───────────── Journal index ───────────── */
type IndexRow = {
  id: string;
  schoolClass: { id: string; name: string; grade: number; homeroomTeacher: { name: string } | null };
  subject: { id: string; name: string; color: string };
  teacher: { id: string; name: string };
  group: { id: string; name: string; level: string } | null;
  weeklyLessons: number;
};
export function JournalIndexPage() {
  const setup = useSetup();
  const nav = useNavigate();
  const [q, setQ] = useState("");
  const dq = useDebounced(q).toLowerCase();
  const { data, loading, error } = useLoad<IndexRow[]>(setup.yearId ? `journal/index${qs({ yearId: setup.yearId })}` : null);
  const byClass = useMemo(() => {
    const m = new Map<string, { name: string; homeroom: string | null; rows: IndexRow[] }>();
    for (const r of data ?? []) {
      if (dq && ![r.schoolClass.name, r.subject.name, r.teacher.name, r.group?.name ?? ""].some((s) => s.toLowerCase().includes(dq))) continue;
      const c = m.get(r.schoolClass.id) ?? { name: r.schoolClass.name, homeroom: r.schoolClass.homeroomTeacher?.name ?? null, rows: [] };
      c.rows.push(r);
      m.set(r.schoolClass.id, c);
    }
    return [...m.entries()];
  }, [data, dq]);
  return (
    <Box>
      <PageHeader title="Jurnal" />
      <Toolbar actions={<YearSelect years={setup.years} value={setup.yearId} onChange={setup.setYearId} />}>
        <SearchField value={q} onChange={setQ} placeholder="Sinf, fan yoki o‘qituvchi" />
      </Toolbar>
      {loading && <LinearProgress sx={{ mb: 2 }} />}
      {error && <Alert severity="error">{error}</Alert>}
      {!loading && !byClass.length && <EmptyState title="Jurnal topilmadi" description="Avval sinfga fan va o‘qituvchi biriktiring, so‘ng dars jadvalini tuzing." />}
      <Box sx={{ display: "grid", gap: 2, gridTemplateColumns: { xs: "1fr", md: "repeat(2, 1fr)", xl: "repeat(3, 1fr)" } }}>
        {byClass.map(([id, c]) => (
          <Paper key={id} variant="outlined" sx={{ p: 2 }}>
            <Stack direction="row" justifyContent="space-between" alignItems="baseline" sx={{ mb: 1 }}>
              <Typography variant="h6">{c.name}</Typography>
              <Typography variant="caption" color="text.secondary">{c.homeroom ? `Sinf rahbari: ${c.homeroom}` : "Sinf rahbari yo‘q"}</Typography>
            </Stack>
            <Stack>
              {c.rows.map((r) => (
                <Box
                  key={r.id}
                  component="button"
                  onClick={() => nav(`/portal/jurnal/${r.id}`)}
                  sx={{ all: "unset", cursor: "pointer", display: "flex", alignItems: "center", gap: 1.25, px: 1, py: 1, minHeight: 44, borderRadius: 1.5, "&:hover, &:focus-visible": { bgcolor: tokens.surface }, "&:focus-visible": { outline: `2px solid ${tokens.primary}` } }}
                >
                  <ColorDot color={r.subject.color} />
                  <Box sx={{ flex: 1, minWidth: 0 }}>
                    <Typography noWrap fontWeight={600}>{r.subject.name}{r.group ? ` · ${r.group.name}` : ""}</Typography>
                    <Typography variant="caption" color="text.secondary" noWrap>{r.teacher.name}</Typography>
                  </Box>
                  <Typography variant="caption" color={r.weeklyLessons ? "text.secondary" : "warning.main"}>{r.weeklyLessons ? `haftasiga ${r.weeklyLessons} dars` : "jadvalda yo‘q"}</Typography>
                </Box>
              ))}
            </Stack>
          </Paper>
        ))}
      </Box>
    </Box>
  );
}

/* ───────────── Journal grid ───────────── */
type Lesson = { slotId: string; date: string; startMinute: number; endMinute: number; cancelled: boolean; lessonId: string | null; topic: string; topicId: string | null; homework: string; revision: number };
type Mark = { lessonId: string; studentId: string; mark: number; comment: string; revision: number };
type Att = { slotId: string; lessonDate: string; enrollmentId: string; status: string; note: string; revision: number };
type Student = { studentId: string; code: string; fullName: string; enrollments: { id: string; startsOn: string | null; endsOn: string | null }[] };
type PlanTopic = { id: string; order: number; title: string; hours: number; _count?: { lessons: number } };
type Grid = {
  assignment: { id: string; active: boolean; schoolClass: { id: string; name: string; grade: number }; subject: { id: string; name: string; color: string }; group: { id: string; name: string; level: string } | null };
  terms: Term[];
  term: Term | null;
  maxMark: number;
  canEdit: boolean;
  students: Student[];
  lessons: Lesson[];
  marks: Mark[];
  attendance: Att[];
  topics: PlanTopic[];
  assessments: { id: string; title: string; kind: string; heldOn: string; grades: { studentId: string; score: number | null }[] }[];
};
const ATT: Record<string, { short: string; label: string; tint: keyof typeof tints }> = {
  PRESENT: { short: "", label: "Bor", tint: "green" },
  LATE: { short: "K", label: "Kechikdi", tint: "orange" },
  ABSENT: { short: "NB", label: "Yo‘q", tint: "red" },
  EXCUSED: { short: "S", label: "Sababli", tint: "violet" },
};
const enrollmentOn = (s: Student, d: string) => s.enrollments.find((e) => (!e.startsOn || e.startsOn.slice(0, 10) <= d) && (!e.endsOn || e.endsOn.slice(0, 10) >= d));

export function JournalPage() {
  const { assignmentId } = useParams();
  const nav = useNavigate();
  const [termId, setTermId] = useState("");
  const [tab, setTab] = useState(0);
  const { data, setData, loading, error, reload } = useLoad<Grid>(`journal${qs({ assignmentId, termId })}`);
  const a = data?.assignment;
  return (
    <Box>
      <Stack direction="row" alignItems="center" gap={1} sx={{ mb: 1 }}>
        <IconButton aria-label="Jurnallar ro‘yxati" onClick={() => nav("/portal/jurnal")}><ArrowBackRounded /></IconButton>
        <Typography variant="body2" color="text.secondary">Jurnal</Typography>
      </Stack>
      <PageHeader
        title={a ? `${a.group ? a.group.name : a.schoolClass.name} · ${a.subject.name}` : "Jurnal"}
        description={a ? (a.group ? `${LEVELS[a.group.level]} guruh · ${a.schoolClass.name}` : `${a.schoolClass.grade}-sinf`) + (data?.term ? ` · ${data.term.number}-chorak${data.term.closed ? " (yopilgan)" : ""}` : "") : undefined}
        actions={
          data?.terms.length ? (
            <ToggleButtonGroup exclusive size="small" value={data.term?.id ?? ""} onChange={(_, v) => v && setTermId(v)}>
              {data.terms.map((t) => (
                <ToggleButton key={t.id} value={t.id} sx={{ px: 2 }}>{t.number}-chorak</ToggleButton>
              ))}
            </ToggleButtonGroup>
          ) : null
        }
      />
      {loading && !data && <LinearProgress />}
      {error && <Alert severity="error">{error}</Alert>}
      {data && !data.term && <EmptyState icon={<MenuBookOutlined />} title="Choraklar sozlanmagan" description="O‘quv bo‘limi → Choraklar sahifasida chorak sanalarini kiriting." />}
      {data?.term && (
        <>
          <Tabs value={tab} onChange={(_, v) => setTab(v)} sx={{ mb: 2, borderBottom: `1px solid ${tokens.border}` }}>
            <Tab label="Baholar va davomat" />
            <Tab label="Ish reja" />
            <Tab label="Cheklist" />
          </Tabs>
          {tab === 0 && <MarksGrid data={data} setData={setData} reload={reload} />}
          {tab === 1 && <PlanTab assignmentId={data.assignment.id} term={data.term} onSaved={reload} />}
          {tab === 2 && <ChecklistTab assignmentId={data.assignment.id} termId={data.term.id} />}
        </>
      )}
    </Box>
  );
}

function markTint(mark: number, max: number) {
  return tints[scoreTint((mark / max) * 100)];
}

function MarksGrid({ data, setData, reload }: { data: Grid; setData: (g: Grid) => void; reload: () => Promise<void> | void }) {
  const today = todayIso();
  const [cell, setCell] = useState<null | { el: HTMLElement; student: Student; lesson: Lesson }>(null);
  const [lessonEdit, setLessonEdit] = useState<Lesson | null>(null);
  const marks = useMemo(() => new Map(data.marks.map((m) => [m.lessonId + m.studentId, m])), [data.marks]);
  const att = useMemo(() => new Map(data.attendance.map((x) => [x.slotId + x.lessonDate + x.enrollmentId, x])), [data.attendance]);
  const lessonsWithIdx = data.lessons;
  const stats = (s: Student) => {
    const own = lessonsWithIdx.map((l) => (l.lessonId ? marks.get(l.lessonId + s.studentId) : undefined)).filter((m): m is Mark => !!m);
    const absent = lessonsWithIdx.filter((l) => {
      const e = enrollmentOn(s, l.date);
      const x = e && att.get(l.slotId + l.date + e.id);
      return x && (x.status === "ABSENT" || x.status === "EXCUSED");
    }).length;
    const avg = own.length ? own.reduce((x, m) => x + m.mark, 0) / own.length : null;
    return { avg, count: own.length, absent };
  };
  const conducted = data.lessons.filter((l) => l.date <= today && !l.cancelled).length;
  const withTopic = data.lessons.filter((l) => l.topic).length;
  if (!data.lessons.length)
    return <EmptyState title="Bu chorakda dars yo‘q" description="Dars jadvaliga shu fan uchun dars qo‘shilgach, jurnal ustunlari paydo bo‘ladi." />;
  return (
    <>
      <Stack direction="row" gap={1} flexWrap="wrap" sx={{ mb: 1.5 }}>
        <StatusPill label={`${conducted}/${data.lessons.length} dars o‘tildi`} tint="blue" />
        <StatusPill label={`${withTopic} ta mavzu yozilgan`} tint={withTopic >= conducted ? "green" : "orange"} />
        <StatusPill label={`Baho shkalasi: 1–${data.maxMark}`} tint="slate" />
        {!data.canEdit && <StatusPill label="Faqat ko‘rish" tint="slate" />}
      </Stack>
      <Paper variant="outlined" sx={{ overflow: "auto", maxHeight: "calc(100vh - 300px)" }}>
        <Box component="table" sx={{ borderCollapse: "separate", borderSpacing: 0, fontSize: 14, "& td, & th": { borderBottom: `1px solid ${tokens.border}`, borderRight: `1px solid ${tokens.border}`, p: 0, textAlign: "center" } }}>
          <thead>
            <tr>
              <Box component="th" sx={{ position: "sticky", left: 0, top: 0, zIndex: 3, bgcolor: tokens.surface, minWidth: 240, textAlign: "left !important", px: "12px !important" }}>O‘quvchi</Box>
              {data.lessons.map((l) => {
                const d = new Date(l.date + "T00:00:00Z");
                return (
                  <Tooltip key={l.slotId + l.date} title={`${uzDate(l.date, { weekday: true })} · ${hhmm(l.startMinute)}${l.topic ? ` · ${l.topic}` : " · mavzu yozilmagan"}`}>
                    <Box
                      component="th"
                      onClick={() => setLessonEdit(l)}
                      sx={{ position: "sticky", top: 0, zIndex: 2, cursor: "pointer", minWidth: 44, height: 52, bgcolor: l.date === today ? tokens.primarySoft : tokens.surface, color: l.cancelled ? tokens.muted : undefined, textDecoration: l.cancelled ? "line-through" : undefined, "&:hover": { bgcolor: tokens.primarySoft } }}
                    >
                      <Typography variant="caption" sx={{ display: "block", fontWeight: 700, lineHeight: 1.1 }}>{String(d.getUTCDate()).padStart(2, "0")}.{String(d.getUTCMonth() + 1).padStart(2, "0")}</Typography>
                      <Typography variant="caption" color="text.secondary" sx={{ lineHeight: 1 }}>{WEEKDAYS_SHORT[(d.getUTCDay() + 6) % 7]}</Typography>
                      <Box sx={{ height: 3, mx: 1, mt: 0.25, borderRadius: 1, bgcolor: l.topic ? tokens.success : "transparent" }} />
                    </Box>
                  </Tooltip>
                );
              })}
              <Box component="th" sx={{ position: "sticky", top: 0, zIndex: 2, bgcolor: tokens.surface, minWidth: 64, px: "8px !important" }}>O‘rt.</Box>
              <Box component="th" sx={{ position: "sticky", top: 0, zIndex: 2, bgcolor: tokens.surface, minWidth: 56, px: "8px !important" }}>NB</Box>
            </tr>
          </thead>
          <tbody>
            {data.students.map((s, i) => {
              const st = stats(s);
              return (
                <tr key={s.studentId}>
                  <Box component="td" sx={{ position: "sticky", left: 0, zIndex: 1, bgcolor: tokens.card, textAlign: "left !important", px: "12px !important", py: "6px !important", whiteSpace: "nowrap" }}>
                    <Typography variant="body2"><Box component="span" sx={{ color: tokens.muted, mr: 1 }}>{i + 1}.</Box>{s.fullName}</Typography>
                  </Box>
                  {data.lessons.map((l) => {
                    const e = enrollmentOn(s, l.date);
                    const m = l.lessonId ? marks.get(l.lessonId + s.studentId) : undefined;
                    const x = e ? att.get(l.slotId + l.date + e.id) : undefined;
                    const future = lessonNotStarted(l.date, l.startMinute);
                    const disabled = !e || future || l.cancelled || !data.canEdit;
                    const t = m ? markTint(m.mark, data.maxMark) : x && x.status !== "PRESENT" ? tints[ATT[x.status].tint] : null;
                    return (
                      <Box
                        component="td"
                        key={l.slotId + l.date}
                        onClick={(ev: React.MouseEvent<HTMLElement>) => !disabled && setCell({ el: ev.currentTarget, student: s, lesson: l })}
                        title={m?.comment || x?.note || undefined}
                        sx={{ height: 36, cursor: disabled ? "default" : "pointer", bgcolor: !e ? tokens.surface : t?.bg ?? (l.date === today ? "#F8FAFF" : undefined), color: t?.fg, fontWeight: 700, "&:hover": disabled ? undefined : { outline: `2px solid ${tokens.primary}`, outlineOffset: -2 } }}
                      >
                        {m ? m.mark : x ? ATT[x.status].short : ""}
                        {m && x && x.status === "LATE" && <Box component="sup" sx={{ fontSize: 9, ml: 0.25 }}>K</Box>}
                      </Box>
                    );
                  })}
                  <Box component="td" sx={{ fontWeight: 700, color: st.avg !== null ? markTint(st.avg, data.maxMark).fg : tokens.muted }}>{st.avg !== null ? st.avg.toFixed(1) : "—"}</Box>
                  <Box component="td" sx={{ color: st.absent ? tokens.danger : tokens.muted }}>{st.absent || "—"}</Box>
                </tr>
              );
            })}
          </tbody>
        </Box>
      </Paper>
      <Stack direction="row" gap={2} flexWrap="wrap" sx={{ mt: 1.5 }}>
        {Object.entries(ATT).filter(([k]) => k !== "PRESENT").map(([k, v]) => (
          <Typography key={k} variant="caption" color="text.secondary"><Box component="b" sx={{ color: tints[v.tint].fg }}>{v.short}</Box> — {v.label}</Typography>
        ))}
        <Typography variant="caption" color="text.secondary">Sana ostidagi yashil chiziq — mavzu yozilgan. Ustun sarlavhasini bosib mavzu va uy vazifasini kiriting.</Typography>
      </Stack>
      {cell && <CellEditor key={cell.lesson.slotId + cell.lesson.date + cell.student.studentId} anchor={cell.el} data={data} student={cell.student} lesson={cell.lesson} mark={cell.lesson.lessonId ? marks.get(cell.lesson.lessonId + cell.student.studentId) : undefined} onClose={() => setCell(null)} setData={setData} />}
      <LessonDialog lesson={lessonEdit} data={data} onClose={() => setLessonEdit(null)} onSaved={() => { setLessonEdit(null); void reload(); }} />
    </>
  );
}

function CellEditor({ anchor, data, student, lesson, mark, onClose, setData }: { anchor: HTMLElement; data: Grid; student: Student; lesson: Lesson; mark?: Mark; onClose: () => void; setData: (g: Grid) => void }) {
  const e = enrollmentOn(student, lesson.date)!;
  const current = data.attendance.find((x) => x.slotId === lesson.slotId && x.lessonDate === lesson.date && x.enrollmentId === e.id);
  const [note, setNote] = useState(current?.note ?? "");
  const [comment, setComment] = useState(mark?.comment ?? "");
  const [score, setScore] = useState(mark ? String(mark.mark) : "");
  const act = useAction();
  const setAtt = async (status: string) => {
    if ((current || status === "EXCUSED") && note.trim().length < 5) return act.setError("Tuzatish yoki sababli holat uchun kamida 5 belgili izoh yozing");
    const r = await act.run(() => post("attendance", { slotId: lesson.slotId, date: lesson.date, enrollmentId: e.id, status, note: note.trim(), revision: current?.revision ?? 0 }));
    if (!r) return;
    const rest = data.attendance.filter((x) => x !== current);
    setData({ ...data, attendance: [...rest, { slotId: lesson.slotId, lessonDate: lesson.date, enrollmentId: e.id, status: r.status, note: r.note, revision: r.revision }] });
    if (status !== "PRESENT" && status !== "LATE") onClose();
  };
  const saveMark = async (value: number | null) => {
    const r = await act.run(() => post("journal/mark", { slotId: lesson.slotId, date: lesson.date, studentId: student.studentId, mark: value, comment: comment.trim(), revision: mark?.revision ?? 0 }));
    if (!r) return;
    const lessons = data.lessons.map((l) => (l === lesson ? { ...l, lessonId: r.lessonId } : l));
    const marks = data.marks.filter((m) => m !== mark);
    if (r.mark) marks.push({ lessonId: r.lessonId, studentId: student.studentId, mark: r.mark.mark, comment: r.mark.comment, revision: r.mark.revision });
    setData({ ...data, lessons, marks });
    onClose();
  };
  const absent = current && (current.status === "ABSENT" || current.status === "EXCUSED");
  const scale = data.maxMark <= 10 ? Array.from({ length: data.maxMark }, (_, i) => i + 1) : null;
  return (
    <Popover open anchorEl={anchor} onClose={onClose} anchorOrigin={{ vertical: "bottom", horizontal: "center" }} transformOrigin={{ vertical: "top", horizontal: "center" }} slotProps={{ paper: { sx: { p: 2, width: 320 } } }}>
      <Typography fontWeight={700}>{student.fullName}</Typography>
      <Typography variant="caption" color="text.secondary">{uzDate(lesson.date, { weekday: true })} · {hhmm(lesson.startMinute)}</Typography>
      {act.error && <Alert severity="error" sx={{ mt: 1, py: 0 }}>{act.error}</Alert>}
      <Typography variant="overline" color="text.secondary" sx={{ display: "block", mt: 1 }}>Davomat</Typography>
      <Stack direction="row" gap={0.75} flexWrap="wrap">
        {Object.entries(ATT).map(([k, v]) => (
          <Chip key={k} label={v.label} disabled={act.busy} onClick={() => setAtt(k)} sx={{ bgcolor: current?.status === k ? tints[v.tint].fg : tints[v.tint].bg, color: current?.status === k ? "#fff" : tints[v.tint].fg, fontWeight: 600 }} />
        ))}
      </Stack>
      <TextField size="small" fullWidth label="Davomat izohi" placeholder={current ? "Tuzatish sababi (kamida 5 belgi)" : "Sababli bo‘lsa — sababi"} value={note} onChange={(ev) => setNote(ev.target.value)} sx={{ mt: 1 }} />
      <Typography variant="overline" color="text.secondary" sx={{ display: "block", mt: 1.5 }}>Baho</Typography>
      {absent ? (
        <Typography variant="body2" color="text.secondary">Darsda bo‘lmagan o‘quvchiga baho qo‘yilmaydi.</Typography>
      ) : (
        <>
          {scale ? (
            <Stack direction="row" gap={0.5} flexWrap="wrap">
              {scale.map((n) => {
                const t = markTint(n, data.maxMark);
                return (
                  <Button key={n} size="small" disabled={act.busy} onClick={() => saveMark(n)} sx={{ minWidth: 40, height: 40, fontWeight: 700, bgcolor: mark?.mark === n ? t.fg : t.bg, color: mark?.mark === n ? "#fff" : t.fg, "&:hover": { bgcolor: t.fg, color: "#fff" } }}>{n}</Button>
                );
              })}
            </Stack>
          ) : (
            <Stack direction="row" gap={1}>
              <TextField size="small" type="number" label={`1–${data.maxMark}`} value={score} onChange={(ev) => setScore(ev.target.value)} slotProps={{ htmlInput: { min: 1, max: data.maxMark } }} />
              <Button variant="contained" disabled={act.busy || !score} onClick={() => saveMark(Number(score))}>Saqlash</Button>
            </Stack>
          )}
          <TextField size="small" fullWidth label="Izoh (ota-onaga ko‘rinadi)" value={comment} onChange={(ev) => setComment(ev.target.value)} sx={{ mt: 1 }} />
          {mark && <Button color="error" size="small" sx={{ mt: 1 }} disabled={act.busy} onClick={() => saveMark(null)}>Bahoni o‘chirish</Button>}
        </>
      )}
    </Popover>
  );
}

function LessonDialog({ lesson, data, onClose, onSaved }: { lesson: Lesson | null; data: Grid; onClose: () => void; onSaved: () => void }) {
  const [topic, setTopic] = useState("");
  const [topicId, setTopicId] = useState("");
  const [homework, setHomework] = useState("");
  const act = useAction();
  useEffect(() => {
    if (!lesson) return;
    setTopic(lesson.topic);
    setTopicId(lesson.topicId ?? "");
    setHomework(lesson.homework);
    act.setError("");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lesson]);
  const pickTopic = (id: string) => {
    setTopicId(id);
    const t = data.topics.find((x) => x.id === id);
    if (t) setTopic(t.title);
  };
  const save = async () => {
    if (!lesson) return;
    if (await act.run(() => post("journal/lesson", { slotId: lesson.slotId, date: lesson.date, topic, topicId: topicId || undefined, homework, revision: lesson.revision }), "Dars ma’lumoti saqlandi")) onSaved();
  };
  return (
    <FormDialog open={!!lesson} title="Dars mavzusi va uy vazifasi" subtitle={lesson && `${uzDate(lesson.date, { weekday: true })} · ${hhmm(lesson.startMinute)}–${hhmm(lesson.endMinute)}`} onClose={onClose} onSubmit={data.canEdit && !lesson?.cancelled && !(lesson && lessonNotStarted(lesson.date, lesson.startMinute)) ? save : undefined} busy={act.busy} error={act.error}>
      {lesson?.cancelled && <Alert severity="warning">Bu dars jadvaldan olib tashlangan.</Alert>}
      {lesson && !lesson.cancelled && lessonNotStarted(lesson.date, lesson.startMinute) && <Alert severity="info">Dars hali boshlanmagan: mavzu dars boshlanganda yoziladi.</Alert>}
      {data.topics.length > 0 && (
        <SelectField label="Ish rejadagi mavzu" value={topicId} onChange={pickTopic} empty="Rejadan tashqari" options={data.topics.map((t) => ({ value: t.id, label: `${t.order}. ${t.title}` }))} />
      )}
      <TextField label="Dars mavzusi" value={topic} onChange={(e) => setTopic(e.target.value)} slotProps={{ htmlInput: { maxLength: 300 } }} />
      <TextField label="Uy vazifasi" multiline minRows={3} value={homework} onChange={(e) => setHomework(e.target.value)} helperText="O‘quvchi va ota-ona kabinetida ko‘rinadi." />
      {!data.topics.length && <Typography variant="caption" color="text.secondary">Ish reja kiritilsa, mavzuni ro‘yxatdan tanlash mumkin bo‘ladi.</Typography>}
    </FormDialog>
  );
}

/* ───── Ish reja ───── */
function PlanTab({ assignmentId, term, onSaved }: { assignmentId: string; term: Term; onSaved: () => void }) {
  const { data, loading, reload } = useLoad<{ topics: PlanTopic[] }>(`journal/plan${qs({ assignmentId, termId: term.id })}`);
  const [rows, setRows] = useState<{ title: string; hours: number; used: number }[]>([]);
  const [bulk, setBulk] = useState("");
  const act = useAction();
  useEffect(() => setRows((data?.topics ?? []).map((t) => ({ title: t.title, hours: t.hours, used: t._count?.lessons ?? 0 }))), [data]);
  const set = (i: number, patch: Partial<(typeof rows)[number]>) => setRows(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const move = (i: number) => i > 0 && setRows(rows.map((r, j) => (j === i - 1 ? rows[i] : j === i ? rows[i - 1] : r)));
  const addBulk = () => {
    const lines = bulk.split("\n").map((l) => l.trim()).filter(Boolean);
    setRows([...rows, ...lines.map((title) => ({ title, hours: 1, used: 0 }))]);
    setBulk("");
  };
  const save = async () => {
    if (rows.some((r) => !r.title.trim())) return act.setError("Bo‘sh mavzu nomi bor");
    if (await act.run(() => post("journal/plan", { assignmentId, termId: term.id, topics: rows.map((r) => ({ title: r.title.trim(), hours: r.hours })) }), "Ish reja saqlandi")) {
      void reload();
      onSaved();
    }
  };
  const hours = rows.reduce((s, r) => s + r.hours, 0);
  if (loading && !data) return <LinearProgress />;
  return (
    <Box sx={{ maxWidth: 860 }}>
      <Stack direction="row" alignItems="center" gap={1} sx={{ mb: 1.5 }}>
        <Typography color="text.secondary" sx={{ flex: 1 }}>{term.number}-chorak · {rows.length} ta mavzu · {hours} soat</Typography>
        <Button variant="contained" onClick={save} disabled={act.busy || term.closed}>Saqlash</Button>
      </Stack>
      {act.error && <Alert severity="error" sx={{ mb: 1.5 }}>{act.error}</Alert>}
      {term.closed && <Alert severity="info" sx={{ mb: 1.5 }}>Chorak yopilgan — ish rejani o‘zgartirib bo‘lmaydi.</Alert>}
      <Paper variant="outlined">
        {rows.map((r, i) => (
          <Stack key={i} direction="row" alignItems="center" gap={1} sx={{ px: 1.5, py: 0.75, borderTop: i ? `1px solid ${tokens.border}` : undefined }}>
            <Typography sx={{ width: 28, color: tokens.muted }}>{i + 1}.</Typography>
            <TextField size="small" variant="standard" value={r.title} onChange={(e) => set(i, { title: e.target.value })} sx={{ flex: 1 }} slotProps={{ htmlInput: { "aria-label": `${i + 1}-mavzu`, maxLength: 300 } }} />
            <TextField size="small" select value={r.hours} onChange={(e) => set(i, { hours: Number(e.target.value) })} sx={{ width: 90 }} slotProps={{ htmlInput: { "aria-label": "Soat" } }}>
              {Array.from({ length: 10 }, (_, h) => <MenuItem key={h} value={h + 1}>{h + 1} soat</MenuItem>)}
            </TextField>
            {r.used > 0 && <Chip size="small" color="success" variant="outlined" label={`${r.used} darsda`} />}
            <Tooltip title="Yuqoriga"><span><IconButton size="small" aria-label="Yuqoriga" disabled={!i} onClick={() => move(i)}><ArrowUpwardRounded fontSize="small" /></IconButton></span></Tooltip>
            <Tooltip title="O‘chirish"><IconButton size="small" aria-label="O‘chirish" onClick={() => setRows(rows.filter((_, j) => j !== i))}><DeleteOutlineRounded fontSize="small" /></IconButton></Tooltip>
          </Stack>
        ))}
        {!rows.length && <EmptyState compact title="Ish reja bo‘sh" description="Mavzularni pastdan qo‘shing — har qatorga bitta mavzu." />}
      </Paper>
      <Stack direction={{ xs: "column", sm: "row" }} gap={1} sx={{ mt: 2 }} alignItems="flex-start">
        <TextField label="Mavzular (har qatorda bittadan)" multiline minRows={3} value={bulk} onChange={(e) => setBulk(e.target.value)} sx={{ flex: 1 }} />
        <Button startIcon={<AddRounded />} variant="outlined" onClick={addBulk} disabled={!bulk.trim()}>Qo‘shish</Button>
      </Stack>
    </Box>
  );
}

/* ───── Cheklist ───── */
type ChecklistData = {
  canEdit: boolean;
  band: string;
  items: { id: string; code: string; name: string; description: string; active: boolean }[];
  topics: { lessonId: string; order: number; date: string; topic: string }[];
  students: { id: string; fullName: string; total: number; percent: number | null; rank: number | null }[];
  marks: { lessonId: string; studentId: string; itemId: string; value: number }[];
  groupAverage: number | null;
  below70: number;
};
function ChecklistTab({ assignmentId, termId }: { assignmentId: string; termId: string }) {
  const { data, setData, loading, error, reload } = useLoad<ChecklistData>(`journal/checklist${qs({ assignmentId, termId })}`);
  const [topic, setTopic] = useState("");
  const act = useAction();
  const items = (data?.items ?? []).filter((i) => i.active);
  const t = data?.topics.find((x) => x.lessonId === topic) ?? data?.topics[data.topics.length - 1];
  const val = (studentId: string, itemId: string) => data?.marks.find((m) => m.lessonId === t?.lessonId && m.studentId === studentId && m.itemId === itemId)?.value;
  const toggle = async (studentId: string, itemId: string) => {
    if (!data || !t) return;
    const v = val(studentId, itemId);
    const next = v === undefined ? 1 : v === 1 ? 0 : null;
    const r = await act.run(() => post("journal/checklist/mark", { lessonId: t.lessonId, studentId, itemId, value: next, comment: "" }));
    if (!r) return;
    const marks = data.marks.filter((m) => !(m.lessonId === t.lessonId && m.studentId === studentId && m.itemId === itemId));
    if (next !== null) marks.push({ lessonId: t.lessonId, studentId, itemId, value: next });
    setData({ ...data, marks });
  };
  if (loading && !data) return <LinearProgress />;
  if (error) return <Alert severity="error">{error}</Alert>;
  if (!data) return null;
  if (!items.length) return <EmptyState title="Cheklist bandlari kiritilmagan" description={`Admin O‘quv bo‘limi → Cheklist sahifasida bu fan uchun ${data.band === "PRIMARY" ? "1–4" : "5–11"}-sinf bandlarini kiritishi kerak.`} />;
  if (!data.topics.length) return <EmptyState title="Mavzu yozilgan dars yo‘q" description="Cheklist dars mavzusi bo‘yicha to‘ldiriladi. Avval jurnalda dars mavzusini kiriting." />;
  return (
    <Box>
      <Stack direction={{ xs: "column", md: "row" }} gap={2} alignItems={{ md: "center" }} sx={{ mb: 2 }}>
        <SelectField size="small" label="Mavzu" value={t?.lessonId ?? ""} onChange={setTopic} options={data.topics.map((x) => ({ value: x.lessonId, label: `${x.order}. ${x.topic} (${uzDate(x.date)})` }))} sx={{ minWidth: 320 }} />
        <Box sx={{ flex: 1 }} />
        <StatusPill label={`Guruh o‘rtachasi: ${pct(data.groupAverage)}`} tint={scoreTint(data.groupAverage)} />
        <StatusPill label={`70% dan past: ${data.below70}`} tint={data.below70 ? "red" : "green"} />
        <Button size="small" onClick={() => void reload()}>Yangilash</Button>
      </Stack>
      {act.error && <Alert severity="error" sx={{ mb: 1 }}>{act.error}</Alert>}
      <Paper variant="outlined" sx={{ overflow: "auto" }}>
        <Box component="table" sx={{ width: "100%", borderCollapse: "collapse", "& td, & th": { borderBottom: `1px solid ${tokens.border}`, px: 1.5, py: 1 } }}>
          <thead>
            <Box component="tr" sx={{ bgcolor: tokens.surface }}>
              <Box component="th" sx={{ textAlign: "left" }}>O‘quvchi</Box>
              {items.map((i) => (
                <Tooltip key={i.id} title={i.description || i.name}><Box component="th" sx={{ minWidth: 90 }}>{i.code} · {i.name}</Box></Tooltip>
              ))}
              <Box component="th">Chorak</Box>
              <Box component="th">O‘rin</Box>
            </Box>
          </thead>
          <tbody>
            {data.students.map((s) => (
              <tr key={s.id}>
                <td>{s.fullName}</td>
                {items.map((i) => {
                  const v = val(s.id, i.id);
                  return (
                    <Box component="td" key={i.id} sx={{ textAlign: "center" }}>
                      <Button size="small" disabled={!data.canEdit || act.busy} onClick={() => toggle(s.id, i.id)} aria-label={`${s.fullName} ${i.name}`} sx={{ minWidth: 44, height: 32, fontWeight: 700, bgcolor: v === 1 ? tints.green.bg : v === 0 ? tints.red.bg : tokens.surface, color: v === 1 ? tints.green.fg : v === 0 ? tints.red.fg : tokens.muted }}>
                        {v === undefined ? "—" : v}
                      </Button>
                    </Box>
                  );
                })}
                <Box component="td" sx={{ textAlign: "center", fontWeight: 700, color: tints[scoreTint(s.percent)].fg }}>{pct(s.percent)}</Box>
                <Box component="td" sx={{ textAlign: "center" }}>{s.rank ?? "—"}</Box>
              </tr>
            ))}
          </tbody>
        </Box>
      </Paper>
      <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 1 }}>Bosish tartibi: bo‘sh → 1 (bajardi) → 0 (bajarmadi) → bo‘sh.</Typography>
    </Box>
  );
}
