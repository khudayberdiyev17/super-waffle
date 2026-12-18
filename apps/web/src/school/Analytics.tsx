import { useEffect, useState } from "react";
import { Box, Paper, Stack, TextField, ToggleButton, ToggleButtonGroup, Tooltip, Typography } from "@mui/material";
import InsightsOutlined from "@mui/icons-material/InsightsOutlined";
import EmojiEventsOutlined from "@mui/icons-material/EmojiEventsOutlined";
import TrendingUpRounded from "@mui/icons-material/TrendingUpRounded";
import WarningAmberRounded from "@mui/icons-material/WarningAmberRounded";
import HowToRegOutlined from "@mui/icons-material/HowToRegOutlined";
import EventBusyOutlined from "@mui/icons-material/EventBusyOutlined";
import HelpOutlineRounded from "@mui/icons-material/HelpOutlineRounded";
import { PageHeader, StatCard, uzDate } from "../ui";
import { ColorDot, DataTable, SearchField, SelectField, Toolbar, YearSelect, pct, qs, scoreTint, todayIso, useClasses, useDebounced, useLoad, useSetup, useTeachers, type Term } from "../kit";
import { tints, tokens } from "../theme";

/* One-hue horizontal bar: value label in text ink, hover tooltip, 4px rounded data end. */
function Bar({ label, value, max = 100, suffix = "%", hint }: { label: string; value: number | null; max?: number; suffix?: string; hint?: string }) {
  const w = value === null ? 0 : Math.max(0, Math.min(100, (value / max) * 100));
  return (
    <Tooltip title={hint ?? `${label}: ${value ?? "—"}${value !== null ? suffix : ""}`} placement="top-start">
      <Stack direction="row" alignItems="center" gap={1.5} sx={{ py: 0.5 }}>
        <Typography variant="body2" sx={{ width: 120, flexShrink: 0 }} noWrap>{label}</Typography>
        <Box sx={{ flex: 1, height: 12, bgcolor: tokens.surface, borderRadius: "4px" }}>
          <Box sx={{ width: `${w}%`, height: "100%", bgcolor: tokens.primary, borderRadius: "0 4px 4px 0", transition: "width .3s" }} />
        </Box>
        <Typography variant="body2" fontWeight={700} sx={{ width: 56, textAlign: "right" }}>{value === null ? "—" : `${value}${suffix}`}</Typography>
      </Stack>
    </Tooltip>
  );
}
const Score = ({ v }: { v: number | null }) => <Box component="b" sx={{ color: v === null ? tokens.muted : tints[scoreTint(v)].fg }}>{pct(v)}</Box>;
const monthAgo = () => {
  const d = new Date(todayIso() + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() - 29);
  return d.toISOString().slice(0, 10);
};
function DateRange({ from, to, setFrom, setTo }: { from: string; to: string; setFrom: (v: string) => void; setTo: (v: string) => void }) {
  return (
    <>
      <TextField size="small" type="date" label="Dan" value={from} onChange={(e) => setFrom(e.target.value)} slotProps={{ inputLabel: { shrink: true } }} />
      <TextField size="small" type="date" label="Gacha" value={to} onChange={(e) => setTo(e.target.value)} slotProps={{ inputLabel: { shrink: true } }} />
    </>
  );
}
function useTerms(yearId: string) {
  return useLoad<Term[]>(yearId ? `learning/terms?yearId=${yearId}` : null);
}

/* ───── O‘zlashtirish ───── */
type PerfRow = { studentId: string; fullName: string; className: string; subject?: { name: string; color: string }; lessonAverage: number | null; lessonMarks: number; formative: number | null; summative: number | null; total: number | null };
export function PerformancePage() {
  const setup = useSetup();
  const classes = useClasses(setup.yearId);
  const terms = useTerms(setup.yearId);
  const [termId, setTermId] = useState("");
  const [classId, setClassId] = useState("");
  const [subjectId, setSubjectId] = useState("");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const dq = useDebounced(q);
  useEffect(() => setPage(1), [termId, classId, subjectId, dq]);
  const { data, loading, error } = useLoad<{ items: PerfRow[]; total: number; summary: { average: number | null; excellent: number; good: number; satisfactory: number; weak: number } }>(setup.yearId ? `analytics/performance${qs({ yearId: setup.yearId, termId, classId, subjectId, q: dq, page })}` : null);
  const s = data?.summary;
  return (
    <Box>
      <PageHeader title="O‘zlashtirish" />
      <Toolbar actions={<YearSelect years={setup.years} value={setup.yearId} onChange={setup.setYearId} />}>
        <SearchField value={q} onChange={setQ} placeholder="O‘quvchi ismi" />
        <SelectField size="small" label="Chorak" value={termId} onChange={setTermId} empty="Butun yil" options={(terms.data ?? []).map((t) => ({ value: t.id, label: `${t.number}-chorak` }))} sx={{ minWidth: 120 }} />
        <SelectField size="small" label="Sinf" value={classId} onChange={setClassId} empty="Barchasi" options={(classes.data ?? []).map((c) => ({ value: c.id, label: c.name }))} sx={{ minWidth: 120 }} />
        <SelectField size="small" label="Fan" value={subjectId} onChange={setSubjectId} empty="Barchasi" options={setup.subjects.map((x) => ({ value: x.id, label: x.name }))} sx={{ minWidth: 140 }} />
      </Toolbar>
      <Box sx={{ display: "grid", gap: 2, gridTemplateColumns: { xs: "1fr 1fr", md: "repeat(4, 1fr)" }, mb: 2 }}>
        <StatCard icon={<InsightsOutlined />} label="O‘rtacha natija" value={pct(s?.average)} loading={loading && !data} />
        <StatCard icon={<EmojiEventsOutlined />} tint="green" label="A’lo (86–100%)" value={s?.excellent ?? 0} loading={loading && !data} />
        <StatCard icon={<TrendingUpRounded />} tint="blue" label="Yaxshi (71–85%)" value={s?.good ?? 0} hint={`Qoniqarli: ${s?.satisfactory ?? 0}`} loading={loading && !data} />
        <StatCard icon={<WarningAmberRounded />} tint="red" label="Past (<56%)" value={s?.weak ?? 0} loading={loading && !data} />
      </Box>
      <DataTable
        rows={data?.items}
        loading={loading}
        error={error}
        rowKey={(r) => r.studentId + (r.subject?.name ?? "")}
        page={page}
        total={data?.total}
        onPage={setPage}
        empty="Bu davrda baho yo‘q"
        columns={[
          { key: "n", label: "№", width: 56, render: (_, i) => (page - 1) * 25 + i + 1 },
          { key: "s", label: "O‘quvchi", render: (r) => <Box><Typography fontWeight={600}>{r.fullName}</Typography><Typography variant="caption" color="text.secondary">{r.className}</Typography></Box> },
          { key: "f", label: "Fan", render: (r) => <Stack direction="row" gap={1} alignItems="center"><ColorDot color={r.subject?.color} />{r.subject?.name}</Stack> },
          { key: "l", label: "Kundalik", align: "right", render: (r) => <Box><Score v={r.lessonAverage} /><Typography variant="caption" color="text.secondary" sx={{ display: "block" }}>{r.lessonMarks} baho</Typography></Box> },
          { key: "fo", label: "Formativ", align: "right", render: (r) => <Score v={r.formative} /> },
          { key: "su", label: "Summativ", align: "right", render: (r) => <Score v={r.summative} /> },
          { key: "t", label: "Umumiy", align: "right", render: (r) => <Score v={r.total} /> },
        ]}
      />
    </Box>
  );
}

/* ───── Sinflar reytingi ───── */
type RatingRow = { schoolClass?: { id: string; name: string }; subject?: { id: string; name: string; color: string }; averageMark: number | null; marks: number; summative: number | null; score: number | null };
export function ClassRatingPage() {
  const setup = useSetup();
  const terms = useTerms(setup.yearId);
  const [termId, setTermId] = useState("");
  const [subjectId, setSubjectId] = useState("");
  const { data, loading, error } = useLoad<{ items: RatingRow[]; byClass: { schoolClass: { id: string; name: string }; score: number | null; subjects: number }[] }>(setup.yearId ? `analytics/classes${qs({ yearId: setup.yearId, termId, subjectId })}` : null);
  const ranked = [...(data?.byClass ?? [])].filter((c) => c.score !== null).sort((a, b) => (b.score ?? 0) - (a.score ?? 0));
  return (
    <Box>
      <PageHeader title="Sinflar reytingi" />
      <Toolbar actions={<YearSelect years={setup.years} value={setup.yearId} onChange={setup.setYearId} />}>
        <SelectField size="small" label="Chorak" value={termId} onChange={setTermId} empty="Butun yil" options={(terms.data ?? []).map((t) => ({ value: t.id, label: `${t.number}-chorak` }))} sx={{ minWidth: 120 }} />
        <SelectField size="small" label="Fan" value={subjectId} onChange={setSubjectId} empty="Barcha fanlar" options={setup.subjects.map((x) => ({ value: x.id, label: x.name }))} sx={{ minWidth: 160 }} />
      </Toolbar>
      {ranked.length > 0 && (
        <Paper variant="outlined" sx={{ p: 2.5, mb: 2 }}>
          <Typography variant="subtitle1" fontWeight={700} sx={{ mb: 1 }}>Umumiy reyting</Typography>
          {ranked.map((c, i) => <Bar key={c.schoolClass.id} label={`${i + 1}. ${c.schoolClass.name}`} value={c.score} hint={`${c.schoolClass.name}: ${c.score}% · ${c.subjects} fan`} />)}
        </Paper>
      )}
      <DataTable
        rows={data?.items}
        loading={loading}
        error={error}
        rowKey={(r) => (r.schoolClass?.id ?? "") + (r.subject?.id ?? "")}
        empty="Bu davrda baho yo‘q"
        columns={[
          { key: "c", label: "Sinf", render: (r) => <Typography fontWeight={600}>{r.schoolClass?.name}</Typography> },
          { key: "f", label: "Fan", render: (r) => <Stack direction="row" gap={1} alignItems="center"><ColorDot color={r.subject?.color} />{r.subject?.name}</Stack> },
          { key: "a", label: "Kundalik o‘rtacha", align: "right", render: (r) => <Box><Score v={r.averageMark} /><Typography variant="caption" color="text.secondary" sx={{ display: "block" }}>{r.marks} baho</Typography></Box> },
          { key: "s", label: "Summativ", align: "right", render: (r) => <Score v={r.summative} /> },
          { key: "t", label: "Natija", align: "right", render: (r) => <Score v={r.score} /> },
        ]}
      />
    </Box>
  );
}

/* ───── Davomat analitikasi ───── */
type Bucket = { students: number; present: number; absent: number; excused: number; late: number; unchecked: number; presentPercent: number | null; absentPercent: number | null; uncheckedPercent: number | null };
export function AttendanceAnalyticsPage() {
  const setup = useSetup();
  const classes = useClasses(setup.yearId);
  const teachers = useTeachers();
  const [from, setFrom] = useState(monthAgo());
  const [to, setTo] = useState(todayIso());
  const [classId, setClassId] = useState("");
  const [subjectId, setSubjectId] = useState("");
  const [teacherId, setTeacherId] = useState("");
  const { data, loading, error } = useLoad<{ lessons: number; total: Bucket; byHour: (Bucket & { label: string })[]; byClass: (Bucket & { name: string })[] }>(`analytics/attendance${qs({ from, to, classId, subjectId, teacherId })}`);
  const t = data?.total;
  return (
    <Box>
      <PageHeader title="Davomat analitikasi" />
      <Toolbar>
        <DateRange from={from} to={to} setFrom={setFrom} setTo={setTo} />
        <SelectField size="small" label="Sinf" value={classId} onChange={setClassId} empty="Barchasi" options={(classes.data ?? []).map((c) => ({ value: c.id, label: c.name }))} sx={{ minWidth: 120 }} />
        <SelectField size="small" label="Fan" value={subjectId} onChange={setSubjectId} empty="Barchasi" options={setup.subjects.map((x) => ({ value: x.id, label: x.name }))} sx={{ minWidth: 140 }} />
        <SelectField size="small" label="O‘qituvchi" value={teacherId} onChange={setTeacherId} empty="Barchasi" options={(teachers.data ?? []).map((x) => ({ value: x.id, label: x.name }))} sx={{ minWidth: 180 }} />
      </Toolbar>
      {error && <Typography color="error" sx={{ mb: 2 }}>{error}</Typography>}
      <Box sx={{ display: "grid", gap: 2, gridTemplateColumns: { xs: "1fr 1fr", md: "repeat(4, 1fr)" }, mb: 2 }}>
        <StatCard icon={<InsightsOutlined />} label="Darslar" value={data?.lessons ?? 0} hint={`${t?.students ?? 0} o‘quvchi-dars`} loading={loading && !data} />
        <StatCard icon={<HowToRegOutlined />} tint="green" label="Qatnashdi" value={pct(t?.presentPercent)} hint={`${t?.late ?? 0} kechikish`} loading={loading && !data} />
        <StatCard icon={<EventBusyOutlined />} tint="red" label="Qatnashmadi" value={pct(t?.absentPercent)} hint={`${t?.excused ?? 0} sababli`} loading={loading && !data} />
        <StatCard icon={<HelpOutlineRounded />} tint="orange" label="Belgilanmagan" value={pct(t?.uncheckedPercent)} hint="O‘qituvchi davomat qilmagan" loading={loading && !data} />
      </Box>
      <Box sx={{ display: "grid", gap: 2, gridTemplateColumns: { xs: "1fr", lg: "1fr 1fr" } }}>
        <Paper variant="outlined" sx={{ p: 2.5 }}>
          <Typography variant="subtitle1" fontWeight={700}>Dars soatlari bo‘yicha qatnashuv</Typography>
          <Typography variant="caption" color="text.secondary" sx={{ display: "block", mb: 1 }}>Qaysi soatda ko‘proq dars qoldirilishini ko‘rsatadi</Typography>
          {(data?.byHour ?? []).map((h) => <Bar key={h.label} label={h.label} value={h.presentPercent} hint={`${h.label}: qatnashdi ${pct(h.presentPercent)}, yo‘q ${h.absent + h.excused}, belgilanmagan ${h.unchecked}`} />)}
          {!data?.byHour.length && <Typography color="text.secondary">Ma’lumot yo‘q</Typography>}
        </Paper>
        <Paper variant="outlined" sx={{ p: 2.5 }}>
          <Typography variant="subtitle1" fontWeight={700}>Sinflar bo‘yicha qatnashuv</Typography>
          <Typography variant="caption" color="text.secondary" sx={{ display: "block", mb: 1 }}>Belgilangan va belgilanmagan darslar hisobida</Typography>
          {(data?.byClass ?? []).map((c) => <Bar key={c.name} label={c.name} value={c.presentPercent} hint={`${c.name}: qatnashdi ${pct(c.presentPercent)}, yo‘q ${c.absent + c.excused}, belgilanmagan ${c.unchecked}`} />)}
          {!data?.byClass.length && <Typography color="text.secondary">Ma’lumot yo‘q</Typography>}
        </Paper>
      </Box>
    </Box>
  );
}

/* ───── O‘qituvchi ish hisoboti ───── */
type TeacherRow = { teacher: { id: string; name: string }; planned: number; conducted: number; missed: number; homework: number; topics: number; markedPercent: number | null; conductedPercent: number | null };
export function TeacherWorkPage() {
  const [from, setFrom] = useState(monthAgo());
  const [to, setTo] = useState(todayIso());
  const { data, loading, error } = useLoad<TeacherRow[]>(`analytics/teachers${qs({ from, to })}`);
  return (
    <Box>
      <PageHeader title="O‘qituvchi ish hisoboti" />
      <Toolbar><DateRange from={from} to={to} setFrom={setFrom} setTo={setTo} /></Toolbar>
      <DataTable
        rows={data}
        loading={loading}
        error={error}
        rowKey={(r) => r.teacher.id}
        empty="Bu davrda dars yo‘q"
        columns={[
          { key: "t", label: "O‘qituvchi", render: (r) => <Typography fontWeight={600}>{r.teacher.name}</Typography> },
          { key: "p", label: "Reja", align: "right", render: (r) => r.planned },
          { key: "c", label: "O‘tildi", align: "right", render: (r) => <Box>{r.conducted}<Typography variant="caption" color="text.secondary" sx={{ display: "block" }}>{pct(r.conductedPercent)}</Typography></Box> },
          { key: "m", label: "Belgilanmagan", align: "right", render: (r) => <Box component="span" sx={{ color: r.missed ? tokens.danger : undefined, fontWeight: r.missed ? 700 : 400 }}>{r.missed}</Box> },
          { key: "to", label: "Mavzu", align: "right", render: (r) => r.topics },
          { key: "h", label: "Uy vazifasi", align: "right", render: (r) => r.homework },
          { key: "mk", label: "Baholangan darslar", align: "right", render: (r) => <Score v={r.markedPercent} /> },
        ]}
      />
      <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 1 }}>“O‘tildi” — davomat qilingan yoki mavzu yozilgan dars.</Typography>
    </Box>
  );
}

/* ───── Baholar tahlili ───── */
type MarkRow = { id: string; name: string; className: string | null; count: number; average: number; comments: number; lastMark: string | null; distribution: number[] };
export function MarkAnalyticsPage() {
  const setup = useSetup();
  const classes = useClasses(setup.yearId);
  const [view, setView] = useState<"teachers" | "students">("teachers");
  const [from, setFrom] = useState(monthAgo());
  const [to, setTo] = useState(todayIso());
  const [classId, setClassId] = useState("");
  const [subjectId, setSubjectId] = useState("");
  const { data, loading, error } = useLoad<{ maxMark: number; items: MarkRow[] }>(`analytics/marks${qs({ view, from, to, classId, subjectId })}`);
  const max = data?.maxMark ?? 5;
  return (
    <Box>
      <PageHeader title="Baholar tahlili" />
      <Toolbar>
        <ToggleButtonGroup exclusive size="small" value={view} onChange={(_, v) => v && setView(v)}>
          <ToggleButton value="teachers">O‘qituvchilar</ToggleButton>
          <ToggleButton value="students">O‘quvchilar</ToggleButton>
        </ToggleButtonGroup>
        <DateRange from={from} to={to} setFrom={setFrom} setTo={setTo} />
        <SelectField size="small" label="Sinf" value={classId} onChange={setClassId} empty="Barchasi" options={(classes.data ?? []).map((c) => ({ value: c.id, label: c.name }))} sx={{ minWidth: 120 }} />
        <SelectField size="small" label="Fan" value={subjectId} onChange={setSubjectId} empty="Barchasi" options={setup.subjects.map((x) => ({ value: x.id, label: x.name }))} sx={{ minWidth: 140 }} />
      </Toolbar>
      <DataTable
        rows={data?.items}
        loading={loading}
        error={error}
        rowKey={(r) => r.id}
        empty="Bu davrda baho yo‘q"
        columns={[
          { key: "n", label: view === "teachers" ? "O‘qituvchi" : "O‘quvchi", render: (r) => <Box><Typography fontWeight={600}>{r.name}</Typography>{r.className && <Typography variant="caption" color="text.secondary">{r.className}</Typography>}</Box> },
          { key: "c", label: "Baholar", align: "right", render: (r) => r.count },
          { key: "a", label: "O‘rtacha", align: "right", render: (r) => <Box component="b" sx={{ color: tints[scoreTint((r.average / max) * 100)].fg }}>{r.average}</Box> },
          { key: "k", label: "Izohli", align: "right", render: (r) => r.comments },
          {
            key: "d",
            label: "Taqsimot",
            render: (r) =>
              r.distribution.length ? (
                <Stack direction="row" gap="2px" alignItems="flex-end" sx={{ height: 28 }} aria-label={r.distribution.map((n, i) => `${i + 1}: ${n}`).join(", ")}>
                  {r.distribution.map((n, i) => {
                    const top = Math.max(...r.distribution, 1);
                    return (
                      <Tooltip key={i} title={`${i + 1} baho: ${n} ta`}>
                        <Box sx={{ width: 12, height: `${Math.max(8, (n / top) * 100)}%`, bgcolor: n ? tokens.primary : tokens.surface, borderRadius: "4px 4px 0 0" }} />
                      </Tooltip>
                    );
                  })}
                </Stack>
              ) : (
                "—"
              ),
          },
          { key: "l", label: "Oxirgi baho", render: (r) => (r.lastMark ? uzDate(r.lastMark) : "—") },
        ]}
      />
    </Box>
  );
}
