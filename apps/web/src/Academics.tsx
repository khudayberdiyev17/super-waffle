import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import {
  Alert,
  Box,
  Button,
  ButtonBase,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  InputAdornment,
  LinearProgress,
  MenuItem,
  Paper,
  Skeleton,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Tooltip,
  Typography,
} from "@mui/material";
import AddRounded from "@mui/icons-material/AddRounded";
import RefreshRounded from "@mui/icons-material/RefreshRounded";
import SearchRounded from "@mui/icons-material/SearchRounded";
import UploadFileOutlined from "@mui/icons-material/UploadFileOutlined";
import EditOutlined from "@mui/icons-material/EditOutlined";
import HistoryRounded from "@mui/icons-material/HistoryRounded";
import ChevronLeftRounded from "@mui/icons-material/ChevronLeftRounded";
import ChevronRightRounded from "@mui/icons-material/ChevronRightRounded";
import MeetingRoomOutlined from "@mui/icons-material/MeetingRoomOutlined";
import AutoStoriesOutlined from "@mui/icons-material/AutoStoriesOutlined";
import GroupsOutlined from "@mui/icons-material/GroupsOutlined";
import { TermSetup } from "./TermSetup";
import { AttendanceReport } from "./AttendanceReport";
import { RegistryActions, type RegistryTarget } from "./RegistryActions";
import { Teaching } from "./Teaching";
import { api, post } from "./api";
import { DailyLessons, Homeroom, TermControl } from "./AcademicOperations";
import { EmptyState, NameAvatar, PageHeader, Section, StatusPill, uzDate } from "./ui";
import { tokens } from "./theme";

type Year = { id: string; name: string; startsOn: string; endsOn: string };
type Class = {
  id: string;
  name: string;
  grade: number;
  _count: { enrollments: number };
};
type Row = {
  id: string;
  startsOn: string | null;
  endsOn: string | null;
  student: { id: string; code: string; fullName: string };
};
type Form = "years" | "classes" | "subjects" | "enrollments";
export type AcademicsView = "classes" | "subjects" | "teachers" | "terms" | "attendance" | "journal" | "schedule";

const titles = {
  years: "O‘quv yili yaratish",
  classes: "Sinf yaratish",
  subjects: "Fan qo‘shish",
  enrollments: "Sinfga o‘quvchi qo‘shish",
};
const viewMeta: Record<AcademicsView, { title: string; description: string; needsClass: boolean }> = {
  classes: { title: "Sinflar va o‘quvchilar", description: "Sinflarni yarating, o‘quvchilarni biriktiring va sinf tarkibini sanaga ko‘ra ko‘ring.", needsClass: false },
  subjects: { title: "Fanlar", description: "Maktabda o‘qitiladigan fanlar. Nomini tahrirlash uchun fanni bosing.", needsClass: false },
  teachers: { title: "O‘qituvchilar", description: "O‘qituvchi yarating va tanlangan sinfdagi har bir fanga asosiy o‘qituvchini biriktiring.", needsClass: true },
  terms: { title: "Choraklar", description: "O‘quv yilining 4 chorak sanalari va chorak holatini boshqaring.", needsClass: false },
  attendance: { title: "Davomat hisoboti", description: "Tanlangan sinf bo‘yicha saqlangan davomat belgilari va o‘zgarishlar tarixi.", needsClass: true },
  journal: { title: "Elektron jurnal", description: "Sinf va fan bo‘yicha baholar, imtihonlar va uy vazifalari.", needsClass: true },
  schedule: { title: "Dars jadvali", description: "Sinfning haftalik jadvali, bugungi darslar va davomat belgilash.", needsClass: true },
};

const fmt = (d?: string | null) => (d ? uzDate(d.slice(0, 10), { year: true }) : null);

function remember(key: string, value: string) {
  try {
    sessionStorage.setItem("edunis." + key, value);
  } catch {
    /* storage unavailable */
  }
}
function recall(key: string) {
  try {
    return sessionStorage.getItem("edunis." + key) || "";
  } catch {
    return "";
  }
}

export function Academics({ view = "classes" }: { view?: AcademicsView }) {
  const meta = viewMeta[view];
  const [on, setOn] = useState(new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Tashkent" })),
    [history, setHistory] = useState(false);
  const [query, setQuery] = useState(""),
    [target, setTarget] = useState<RegistryTarget | null>(null),
    [importing, setImporting] = useState(false);
  const [years, setYears] = useState<Year[]>([]),
    [subjects, setSubjects] = useState<{ id: string; name: string }[]>([]),
    [classes, setClasses] = useState<Class[]>([]),
    [yearId, setYearIdRaw] = useState(() => recall("yearId")),
    [classId, setClassIdRaw] = useState(() => recall("classId")),
    [rows, setRows] = useState<Row[]>([]),
    [total, setTotal] = useState(0),
    [page, setPage] = useState(1),
    [refresh, setRefresh] = useState(0);
  const [loading, setLoading] = useState(true),
    [rosterLoading, setRosterLoading] = useState(false),
    [error, setError] = useState(""),
    [rosterError, setRosterError] = useState(""),
    [form, setForm] = useState<Form | null>(null),
    [mode, setMode] = useState("NEW"),
    [saving, setSaving] = useState(false),
    [formError, setFormError] = useState(""),
    [success, setSuccess] = useState("");
  const setYearId = (v: string) => {
    remember("yearId", v);
    setYearIdRaw(v);
  };
  const setClassId = (v: string | ((p: string) => string)) =>
    setClassIdRaw((prev) => {
      const next = typeof v === "function" ? v(prev) : v;
      remember("classId", next);
      return next;
    });

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    Promise.all([
      api("academics/setup"),
      yearId ? api(`academics/classes?yearId=${encodeURIComponent(yearId)}&on=${on}`) : Promise.resolve([]),
    ])
      .then(([setup, list]) => {
        if (!active) return;
        setYears(setup.years);
        setSubjects(setup.subjects);
        if (yearId && !setup.years.some((y: Year) => y.id === yearId)) {
          setYearId(setup.years[0]?.id || "");
          return;
        }
        setClasses(list);
        if (!yearId && setup.years.length) setYearId(setup.years[0].id);
        setClassId((prev) => (list.some((c: Class) => c.id === prev) ? prev : list[0]?.id || ""));
      })
      .catch((e) => {
        if (active) setError(e.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [yearId, refresh, on]);

  useEffect(() => {
    let active = true;
    setRows([]);
    setTotal(0);
    setRosterError("");
    if (!classId || view !== "classes") {
      setRosterLoading(false);
      return;
    }
    setRosterLoading(true);
    api(
      `academics/roster?classId=${encodeURIComponent(classId)}&page=${page}&q=${encodeURIComponent(query)}&on=${on}&history=${history}`,
    )
      .then((data) => {
        if (active) {
          setRows(data.items);
          setTotal(data.total);
        }
      })
      .catch((e) => {
        if (active) setRosterError(e.message);
      })
      .finally(() => {
        if (active) setRosterLoading(false);
      });
    return () => {
      active = false;
    };
  }, [classId, page, refresh, query, on, history, view]);

  function open(next: Form) {
    setForm(next);
    setFormError("");
    setMode("NEW");
    setSuccess("");
  }
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!form) return;
    const f = new FormData(e.currentTarget);
    let body: Record<string, unknown> = {};
    f.forEach((value, key) => {
      body[key] = value;
    });
    if (form === "classes") body = { ...body, yearId, grade: Number(f.get("grade")) };
    if (form === "enrollments") body = { ...body, classId, mode };
    setSaving(true);
    setFormError("");
    try {
      const result = await post("academics/" + form, body);
      if (form === "years") {
        setClassId("");
        setYearId(result.id);
        setPage(1);
      }
      if (form === "classes") {
        setClassId(result.id);
        setPage(1);
      }
      setForm(null);
      setSuccess("Saqlandi.");
      setRefresh((n) => n + 1);
    } catch (e) {
      setFormError(e instanceof Error ? e.message : "Saqlashda xato");
    } finally {
      setSaving(false);
    }
  }
  const selectedClass = classes.find((c) => c.id === classId);
  const year = years.find((y) => y.id === yearId);
  const pages = Math.max(1, Math.ceil(total / 25));

  const headerActions =
    view === "classes" ? (
      <>
        <Button variant="outlined" startIcon={<AddRounded />} onClick={() => open("years")}>
          O‘quv yili
        </Button>
        <Button variant="contained" startIcon={<AddRounded />} disabled={!yearId || loading || !!error} onClick={() => open("classes")}>
          Sinf yaratish
        </Button>
      </>
    ) : view === "subjects" ? (
      <Button variant="contained" startIcon={<AddRounded />} onClick={() => open("subjects")}>
        Fan qo‘shish
      </Button>
    ) : null;

  return (
    <Box>
      <PageHeader title={meta.title} actions={headerActions} />

      {/* Context bar: year, class, date */}
      {view !== "subjects" && (
        <Paper variant="outlined" sx={{ p: 1.5, mb: 3, display: "flex", gap: 1.5, flexWrap: "wrap", alignItems: "center" }}>
          <TextField
            select
            label="O‘quv yili"
            value={years.some((y) => y.id === yearId) ? yearId : ""}
            disabled={loading && !years.length}
            onChange={(e) => {
              setYearId(e.target.value);
              setClassId("");
              setPage(1);
            }}
            sx={{ minWidth: 220 }}
          >
            {years.length === 0 && <MenuItem value="">Hali o‘quv yili yo‘q</MenuItem>}
            {years.map((y) => (
              <MenuItem key={y.id} value={y.id}>
                {y.name}
              </MenuItem>
            ))}
          </TextField>
          {(meta.needsClass || view === "classes") && (
            <TextField
              select
              label="Sinf"
              value={classes.some((c) => c.id === classId) ? classId : ""}
              onChange={(e) => {
                setClassId(e.target.value);
                setPage(1);
              }}
              sx={{ minWidth: 160, display: view === "classes" ? { md: "none" } : undefined }}
            >
              {classes.length === 0 && <MenuItem value="">Sinf yo‘q</MenuItem>}
              {classes.map((c) => (
                <MenuItem key={c.id} value={c.id}>
                  {c.name}
                </MenuItem>
              ))}
            </TextField>
          )}
          {view === "classes" && (
            <TextField
              type="date"
              label="Tarkib sanasi"
              value={on}
              onChange={(e) => {
                setOn(e.target.value);
                setPage(1);
              }}
              slotProps={{ inputLabel: { shrink: true } }}
            />
          )}
          {year && (
            <Typography variant="body2" color="text.secondary" sx={{ ml: { sm: "auto" } }}>
              {fmt(year.startsOn)} — {fmt(year.endsOn)}
            </Typography>
          )}
          <Tooltip title="Yangilash">
            <span>
              <IconButton aria-label="Yangilash" disabled={loading} onClick={() => setRefresh((n) => n + 1)} sx={{ ml: year ? 0 : { sm: "auto" } }}>
                <RefreshRounded fontSize="small" />
              </IconButton>
            </span>
          </Tooltip>
        </Paper>
      )}

      {success && (
        <Alert severity="success" sx={{ mb: 2 }} onClose={() => setSuccess("")}>
          {success}
        </Alert>
      )}
      {error && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {error}
        </Alert>
      )}
      {loading && !years.length && <LinearProgress sx={{ mb: 2 }} />}

      {!error && !loading && !years.length && view !== "subjects" && (
        <Section>
          <EmptyState
            title="O‘quv yili hali yaratilmagan"
            description="Ishni boshlash uchun avval o‘quv yilini yarating: nomi va boshlanish–tugash sanalari."
            action={
              <Button variant="contained" startIcon={<AddRounded />} onClick={() => open("years")}>
                O‘quv yili yaratish
              </Button>
            }
          />
        </Section>
      )}

      {/* CLASSES */}
      {view === "classes" && !error && years.length > 0 && (
        <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", md: "250px minmax(0,1fr)" }, gap: 3, alignItems: "start" }}>
          <Paper variant="outlined" sx={{ display: { xs: "none", md: "block" }, overflow: "hidden" }}>
            <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ px: 2, py: 1.5, borderBottom: `1px solid ${tokens.border}` }}>
              <Typography variant="subtitle2">Sinflar</Typography>
              <Typography variant="caption" color="text.secondary">
                {classes.length} ta
              </Typography>
            </Stack>
            <Stack component="ul" sx={{ listStyle: "none", m: 0, p: 1, maxHeight: 560, overflowY: "auto" }}>
              {loading &&
                Array.from({ length: 5 }).map((_, i) => (
                  <li key={i}>
                    <Skeleton height={40} />
                  </li>
                ))}
              {!loading &&
                classes.map((c) => {
                  const active = classId === c.id;
                  return (
                    <li key={c.id}>
                      <ButtonBase
                        onClick={() => {
                          setClassId(c.id);
                          setPage(1);
                        }}
                        aria-current={active ? "true" : undefined}
                        sx={{
                          width: "100%",
                          justifyContent: "space-between",
                          px: 1.5,
                          py: 1.1,
                          borderRadius: 2,
                          fontWeight: active ? 600 : 500,
                          color: active ? tokens.primaryDark : tokens.fgSoft,
                          bgcolor: active ? tokens.primarySoft : "transparent",
                          "&:hover": { bgcolor: active ? tokens.primarySoft : tokens.surface },
                          "&.Mui-focusVisible": { outline: `2px solid ${tokens.primary}` },
                        }}
                      >
                        <span>{c.name}</span>
                        <Box component="span" sx={{ fontSize: "0.78rem", fontWeight: 600, color: active ? tokens.primaryDark : tokens.muted }}>
                          {c._count.enrollments}
                        </Box>
                      </ButtonBase>
                    </li>
                  );
                })}
              {!loading && classes.length === 0 && <EmptyState compact title="Sinf yo‘q" description="“Sinf yaratish” tugmasidan boshlang." />}
            </Stack>
          </Paper>

          <Stack gap={3} sx={{ minWidth: 0 }}>
            <Paper variant="outlined" sx={{ overflow: "hidden" }}>
              <Stack
                direction={{ xs: "column", sm: "row" }}
                justifyContent="space-between"
                alignItems={{ xs: "stretch", sm: "center" }}
                gap={1.5}
                sx={{ px: 2.5, py: 2, borderBottom: `1px solid ${tokens.border}` }}
              >
                <Box>
                  <Typography variant="h6" component="h2">
                    {selectedClass ? `${selectedClass.name} sinfi` : "Sinfni tanlang"}
                  </Typography>
                  {selectedClass && (
                    <Typography variant="body2" color="text.secondary">
                      {selectedClass.grade}-bosqich · {total} o‘quvchi
                    </Typography>
                  )}
                </Box>
                <Stack direction="row" gap={1} flexWrap="wrap">
                  <Button
                    variant="outlined"
                    size="small"
                    startIcon={<EditOutlined />}
                    disabled={!selectedClass}
                    onClick={() => selectedClass && setTarget({ kind: "class", id: classId, name: selectedClass.name })}
                  >
                    Nomini tahrirlash
                  </Button>
                  <Button variant="outlined" size="small" startIcon={<UploadFileOutlined />} disabled={!classId} onClick={() => setImporting(true)}>
                    CSV import
                  </Button>
                  <Button variant="contained" size="small" startIcon={<AddRounded />} disabled={!classId || rosterLoading} onClick={() => open("enrollments")}>
                    O‘quvchi qo‘shish
                  </Button>
                </Stack>
              </Stack>
              <Stack direction={{ xs: "column", sm: "row" }} gap={1.5} sx={{ px: 2.5, py: 1.5, borderBottom: `1px solid ${tokens.border}`, bgcolor: "#FBFCFE" }}>
                <TextField
                  placeholder="Ism yoki kod bo‘yicha qidirish"
                  value={query}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    setPage(1);
                  }}
                  disabled={!classId}
                  sx={{ flex: 1, maxWidth: { sm: 360 } }}
                  slotProps={{
                    htmlInput: { "aria-label": "O‘quvchini qidirish" },
                    input: {
                      startAdornment: (
                        <InputAdornment position="start">
                          <SearchRounded fontSize="small" />
                        </InputAdornment>
                      ),
                    },
                  }}
                />
                <Button
                  size="small"
                  variant={history ? "contained" : "outlined"}
                  color={history ? "primary" : "inherit"}
                  startIcon={<HistoryRounded />}
                  aria-pressed={history}
                  onClick={() => {
                    setHistory((h) => !h);
                    setPage(1);
                  }}
                  sx={{ alignSelf: { sm: "center" } }}
                >
                  Biriktirishlar tarixi
                </Button>
              </Stack>
              {rosterLoading && <LinearProgress />}
              {rosterError && (
                <Alert severity="error" sx={{ m: 2 }}>
                  {rosterError}
                </Alert>
              )}
              {!rosterError && classId && (
                <TableContainer>
                  <Table size="small" sx={{ minWidth: 640 }}>
                    <TableHead>
                      <TableRow>
                        <TableCell width={56}>№</TableCell>
                        <TableCell>O‘quvchi</TableCell>
                        <TableCell>Kod</TableCell>
                        <TableCell>Sinfdagi davr</TableCell>
                        <TableCell align="right">Amal</TableCell>
                      </TableRow>
                    </TableHead>
                    <TableBody>
                      {rows.map((row, i) => {
                        const left = row.endsOn && row.endsOn.slice(0, 10) < on;
                        return (
                          <TableRow key={row.id} hover>
                            <TableCell sx={{ color: "text.secondary", fontVariantNumeric: "tabular-nums" }}>{(page - 1) * 25 + i + 1}</TableCell>
                            <TableCell>
                              <Stack direction="row" alignItems="center" gap={1.25}>
                                <NameAvatar name={row.student.fullName} />
                                <Typography fontWeight={600} sx={{ overflowWrap: "anywhere" }}>
                                  {row.student.fullName}
                                </Typography>
                              </Stack>
                            </TableCell>
                            <TableCell>
                              <Box component="code" sx={{ fontSize: "0.82rem", px: 0.75, py: 0.25, borderRadius: 1, bgcolor: tokens.surface }}>
                                {row.student.code}
                              </Box>
                            </TableCell>
                            <TableCell>
                              <Stack direction="row" alignItems="center" gap={1} flexWrap="wrap">
                                <Typography variant="body2" color="text.secondary">
                                  {fmt(row.startsOn) || "Yil boshidan"} — {fmt(row.endsOn) || "hozirgacha"}
                                </Typography>
                                {history && <StatusPill label={left ? "Chiqgan" : "Faol"} tint={left ? "slate" : "green"} />}
                              </Stack>
                            </TableCell>
                            <TableCell align="right">
                              <Button
                                size="small"
                                onClick={() =>
                                  setTarget({ kind: "student", id: row.student.id, name: row.student.fullName, enrollmentId: row.id })
                                }
                              >
                                Tahrirlash
                              </Button>
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                  {!rosterLoading && rows.length === 0 && (
                    <EmptyState
                      title={query ? "Hech narsa topilmadi" : "Sinfda o‘quvchi yo‘q"}
                      description={query ? `“${query}” bo‘yicha o‘quvchi topilmadi.` : "O‘quvchini qo‘lda qo‘shing yoki CSV fayldan import qiling."}
                      icon={<GroupsOutlined />}
                    />
                  )}
                </TableContainer>
              )}
              {!classId && !loading && <EmptyState title="Sinf tanlanmagan" description="Chapdagi ro‘yxatdan sinfni tanlang yoki yangisini yarating." icon={<MeetingRoomOutlined />} />}
              {classId && total > 0 && (
                <Stack direction="row" alignItems="center" justifyContent="space-between" sx={{ px: 2.5, py: 1.25, borderTop: `1px solid ${tokens.border}` }}>
                  <Typography variant="body2" color="text.secondary">
                    Jami {total} ta · {page}/{pages}-sahifa
                  </Typography>
                  <Stack direction="row" gap={0.5}>
                    <IconButton size="small" aria-label="Oldingi sahifa" disabled={page === 1} onClick={() => setPage((n) => n - 1)}>
                      <ChevronLeftRounded />
                    </IconButton>
                    <IconButton size="small" aria-label="Keyingi sahifa" disabled={page * 25 >= total} onClick={() => setPage((n) => n + 1)}>
                      <ChevronRightRounded />
                    </IconButton>
                  </Stack>
                </Stack>
              )}
            </Paper>
            {classId && <Homeroom key={classId} classId={classId} />}
          </Stack>
        </Box>
      )}

      {/* SUBJECTS */}
      {view === "subjects" && !error && (
        <Section title="Fanlar ro‘yxati" subtitle={`${subjects.length} ta fan`}>
          {loading && <LinearProgress />}
          {!loading && subjects.length > 0 && (
            <Box sx={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(200px, 1fr))", gap: 1.5 }}>
              {subjects.map((s) => (
                <ButtonBase
                  key={s.id}
                  onClick={() => setTarget({ kind: "subject", id: s.id, name: s.name })}
                  sx={{
                    justifyContent: "flex-start",
                    gap: 1.5,
                    p: 1.5,
                    borderRadius: 2.5,
                    border: `1px solid ${tokens.border}`,
                    textAlign: "left",
                    transition: `border-color 150ms ${tokens.ease}, background-color 150ms ${tokens.ease}`,
                    "&:hover": { borderColor: tokens.borderStrong, bgcolor: "#FBFCFE" },
                    "&:hover .edit": { opacity: 1 },
                    "&.Mui-focusVisible": { outline: `2px solid ${tokens.primary}` },
                  }}
                >
                  <NameAvatar name={s.name} size={34} />
                  <Typography fontWeight={600} sx={{ flex: 1, overflowWrap: "anywhere" }}>
                    {s.name}
                  </Typography>
                  <EditOutlined className="edit" sx={{ fontSize: 16, color: tokens.muted, opacity: 0.4 }} />
                </ButtonBase>
              ))}
            </Box>
          )}
          {!loading && subjects.length === 0 && (
            <EmptyState
              title="Fan qo‘shilmagan"
              description="Fanlarni qo‘shing, so‘ng ularni sinf va o‘qituvchiga biriktiring."
              icon={<AutoStoriesOutlined />}
              action={
                <Button variant="contained" startIcon={<AddRounded />} onClick={() => open("subjects")}>
                  Fan qo‘shish
                </Button>
              }
            />
          )}
        </Section>
      )}

      {/* OTHER VIEWS — reuse existing modules */}
      {years.length > 0 && !error && (
        <Stack gap={3}>
          {view === "terms" && yearId && (
            <>
              <TermSetup key={yearId} yearId={yearId} />
              <TermControl key={"control" + yearId} yearId={yearId} />
            </>
          )}
          {view === "teachers" && <Teaching admin section="assign" classId={classId} subjects={subjects} />}
          {view === "journal" && (classId ? <Teaching admin section="journal" classId={classId} subjects={subjects} /> : <NoClass />)}
          {view === "schedule" &&
            (classId ? (
              <>
                <DailyLessons classId={classId} />
                <Teaching admin section="schedule" classId={classId} subjects={subjects} />
              </>
            ) : (
              <NoClass />
            ))}
          {view === "attendance" && (classId ? <AttendanceReport key={classId} classId={classId} /> : <NoClass />)}
        </Stack>
      )}

      {(target || importing) && (
        <RegistryActions
          key={target?.id || "import"}
          target={target}
          importing={importing}
          classId={classId}
          classes={classes}
          yearStart={year?.startsOn || ""}
          onClose={() => {
            setTarget(null);
            setImporting(false);
          }}
          onSaved={() => {
            setRefresh((n) => n + 1);
            setSuccess("Saqlandi.");
          }}
        />
      )}
      <Dialog
        open={Boolean(form)}
        onClose={() => {
          if (!saving) setForm(null);
        }}
        fullWidth
        maxWidth="sm"
      >
        <Box component="form" onSubmit={save}>
          <DialogTitle>{form ? titles[form] : ""}</DialogTitle>
          <DialogContent>
            <Stack spacing={2} sx={{ pt: 1 }}>
              {formError && <Alert severity="error">{formError}</Alert>}
              {form === "years" && (
                <>
                  <TextField name="name" label="O‘quv yili nomi" placeholder="2026–2027" required slotProps={{ htmlInput: { maxLength: 40 } }} />
                  <Stack direction={{ xs: "column", sm: "row" }} gap={2}>
                    <TextField name="startsOn" label="Boshlanish sanasi" type="date" required fullWidth slotProps={{ inputLabel: { shrink: true } }} />
                    <TextField name="endsOn" label="Tugash sanasi" type="date" required fullWidth slotProps={{ inputLabel: { shrink: true } }} />
                  </Stack>
                </>
              )}
              {form === "classes" && (
                <>
                  <Alert severity="info">O‘quv yili: {year?.name}</Alert>
                  <Stack direction={{ xs: "column", sm: "row" }} gap={2}>
                    <TextField name="name" label="Sinf nomi" placeholder="5-A" required fullWidth slotProps={{ htmlInput: { maxLength: 30 } }} />
                    <TextField name="grade" label="Bosqich (1–11)" type="number" required fullWidth slotProps={{ htmlInput: { min: 1, max: 11, step: 1 } }} />
                  </Stack>
                </>
              )}
              {form === "subjects" && (
                <TextField name="name" label="Fan nomi" placeholder="Matematika" required slotProps={{ htmlInput: { maxLength: 80 } }} />
              )}
              {form === "enrollments" && (
                <>
                  <Alert severity="info">
                    {selectedClass?.name} sinfi. Bu o‘quvchi reyestri — login akkaunti yaratilmaydi. Bir o‘quvchi bir sanada bitta sinfga biriktiriladi.
                  </Alert>
                  <TextField select label="O‘quvchi" value={mode} onChange={(e) => setMode(e.target.value)}>
                    <MenuItem value="NEW">Yangi reyestr yozuvi</MenuItem>
                    <MenuItem value="EXISTING">Mavjud o‘quvchini kodi bilan biriktirish</MenuItem>
                  </TextField>
                  <TextField
                    name="code"
                    label="O‘quvchi kodi"
                    placeholder="ED-0001"
                    helperText="Maktab bo‘yicha yagona kod: lotin harflari, raqam va tire."
                    required
                    slotProps={{ htmlInput: { maxLength: 30, pattern: "[A-Za-z0-9-]+" } }}
                  />
                  {mode === "NEW" && <TextField name="fullName" label="Ism va familiya" required slotProps={{ htmlInput: { maxLength: 100 } }} />}
                  <TextField
                    name="startsOn"
                    type="date"
                    label="Sinfga kirish sanasi"
                    defaultValue={year?.startsOn.slice(0, 10)}
                    required
                    slotProps={{ inputLabel: { shrink: true } }}
                  />
                </>
              )}
            </Stack>
          </DialogContent>
          <DialogActions>
            <Button disabled={saving} onClick={() => setForm(null)} color="inherit">
              Bekor qilish
            </Button>
            <Button type="submit" variant="contained" disabled={saving}>
              {saving ? "Saqlanmoqda…" : "Saqlash"}
            </Button>
          </DialogActions>
        </Box>
      </Dialog>
    </Box>
  );
}

function NoClass() {
  return (
    <Section>
      <EmptyState title="Sinf tanlanmagan" description="Yuqoridagi paneldan sinfni tanlang. Sinf hali bo‘lmasa, “Sinflar va o‘quvchilar” bo‘limida yarating." icon={<MeetingRoomOutlined />} />
    </Section>
  );
}
