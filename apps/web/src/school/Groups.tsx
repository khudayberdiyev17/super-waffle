import { useEffect, useMemo, useState } from "react";
import { Alert, Box, Button, Chip, Divider, Drawer, IconButton, MenuItem, Paper, Stack, Step, StepLabel, Stepper, TextField, ToggleButton, ToggleButtonGroup, Tooltip, Typography } from "@mui/material";
import AddRounded from "@mui/icons-material/AddRounded";
import CloseRounded from "@mui/icons-material/CloseRounded";
import PersonRemoveOutlined from "@mui/icons-material/PersonRemoveOutlined";
import GroupsOutlined from "@mui/icons-material/GroupsOutlined";
import WarningAmberRounded from "@mui/icons-material/WarningAmberRounded";
import { api, post } from "../api";
import { EmptyState, NameAvatar, PageHeader, StatusPill } from "../ui";
import { ColorDot, DataTable, FormDialog, LEVELS, SearchField, SelectField, Toolbar, useAction, useClasses, useDebounced, useLoad, useSetup, useTeachers, qs, YearSelect } from "../kit";
import { tokens } from "../theme";

type GroupSet = {
  setKey: string;
  subject: { id: string; name: string; color: string } | null;
  classes: { id: string; name: string; grade: number }[];
  groups: { id: string; name: string; level: string; members: number; assignments: { id: string; teacher: { name: string } }[] }[];
  members: number;
  roster: number;
  unassigned: number;
};
const levelTint = (l: string) => (l === "HIGH" ? "green" : l === "MEDIUM" ? "blue" : l === "BASIC" ? "orange" : "slate") as "green" | "blue" | "orange" | "slate";

export function GroupsPage() {
  const setup = useSetup();
  const classes = useClasses(setup.yearId);
  const [q, setQ] = useState("");
  const [subjectId, setSubjectId] = useState("");
  const [classId, setClassId] = useState("");
  const dq = useDebounced(q);
  const { data, loading, error, reload } = useLoad<GroupSet[]>(setup.yearId ? `groups${qs({ yearId: setup.yearId, q: dq, subjectId, classId })}` : null);
  const [wizard, setWizard] = useState(false);
  const [openGroup, setOpenGroup] = useState<string | null>(null);
  return (
    <Box>
      <PageHeader
        title="Guruhlar"
        actions={<Button variant="contained" startIcon={<AddRounded />} onClick={() => setWizard(true)}>Guruh ochish</Button>}
      />
      <Toolbar actions={<YearSelect years={setup.years} value={setup.yearId} onChange={setup.setYearId} />}>
        <SearchField value={q} onChange={setQ} placeholder="Fan yoki sinf qidirish" />
        <SelectField size="small" label="Fan" value={subjectId} onChange={setSubjectId} empty="Barcha fanlar" options={[{ value: "general", label: "Umumiy" }, ...setup.subjects.map((s) => ({ value: s.id, label: s.name }))]} sx={{ minWidth: 160 }} />
        <SelectField size="small" label="Sinf" value={classId} onChange={setClassId} empty="Barcha sinflar" options={(classes.data ?? []).map((c) => ({ value: c.id, label: c.name }))} sx={{ minWidth: 140 }} />
      </Toolbar>
      <DataTable
        rows={data}
        loading={loading}
        error={error}
        rowKey={(s) => s.setKey}
        empty="Guruhlar hali ochilmagan"
        emptyHint="Masalan: 9-A va 9-B ingliz tili uchun 3 ta darajali guruh."
        emptyAction={<Button variant="outlined" startIcon={<AddRounded />} onClick={() => setWizard(true)}>Guruh ochish</Button>}
        minWidth={860}
        columns={[
          { key: "n", label: "№", width: 56, render: (_, i) => i + 1 },
          {
            key: "s",
            label: "Fan va sinflar",
            render: (s) => (
              <Box>
                <Stack direction="row" gap={1} alignItems="center">
                  <ColorDot color={s.subject?.color ?? tokens.muted} />
                  <Typography fontWeight={600}>{s.subject?.name ?? "Umumiy"}</Typography>
                </Stack>
                <Typography variant="body2" color="text.secondary">{s.classes.map((c) => c.name).join(" + ")}</Typography>
              </Box>
            ),
          },
          {
            key: "g",
            label: "Guruhlar",
            render: (s) => (
              <Stack direction="row" gap={0.75} flexWrap="wrap">
                {s.groups.map((g) => (
                  <Chip key={g.id} size="small" clickable onClick={() => setOpenGroup(g.id)} label={`${g.name} · ${g.members}`} color={g.level === "HIGH" ? "success" : g.level === "BASIC" ? "warning" : "default"} variant="outlined" />
                ))}
              </Stack>
            ),
          },
          { key: "m", label: "O‘quvchilar", render: (s) => <Box><Typography>{s.members} / {s.roster}</Typography>{s.unassigned > 0 && <Typography variant="caption" color="warning.main">{s.unassigned} o‘quvchi guruhsiz</Typography>}</Box> },
          {
            key: "t",
            label: "Ustozlar",
            render: (s) => {
              const names = [...new Set(s.groups.flatMap((g) => g.assignments.map((a) => a.teacher.name)))];
              const missing = s.groups.filter((g) => !g.assignments.length).length;
              return (
                <Box>
                  <Typography variant="body2">{names.join(", ") || "—"}</Typography>
                  {missing > 0 && s.subject && <Typography variant="caption" color="warning.main">{missing} ta guruhga o‘qituvchi tanlanmagan</Typography>}
                </Box>
              );
            },
          },
        ]}
      />
      <GroupWizard open={wizard} yearId={setup.yearId} onClose={() => setWizard(false)} onDone={() => { setWizard(false); void reload(); }} />
      <GroupDrawer id={openGroup} onClose={() => setOpenGroup(null)} onChanged={() => void reload()} onOpen={setOpenGroup} />
    </Box>
  );
}

/* ───── 3-step wizard: classes → distribution → teachers ───── */
type Candidate = { studentId: string; fullName: string; classId: string; busyIn: string | null };
function GroupWizard({ open, yearId, onClose, onDone }: { open: boolean; yearId: string; onClose: () => void; onDone: () => void }) {
  const setup = useSetup();
  const classes = useClasses(yearId);
  const teachers = useTeachers();
  const [step, setStep] = useState(0);
  const [subjectId, setSubjectId] = useState("");
  const [classIds, setClassIds] = useState<string[]>([]);
  const [count, setCount] = useState(2);
  const [levels, setLevels] = useState<string[]>(["NONE", "NONE", "NONE", "NONE"]);
  const [names, setNames] = useState<string[]>(["", "", "", ""]);
  const [teacherIds, setTeacherIds] = useState<string[]>(["", "", "", ""]);
  const [mode, setMode] = useState<"ALPHA" | "MARK" | "MANUAL">("ALPHA");
  const [candidates, setCandidates] = useState<Candidate[]>([]);
  const [manual, setManual] = useState<Record<string, number>>({});
  const act = useAction();
  useEffect(() => {
    if (!open) return;
    setStep(0);
    setSubjectId("");
    setClassIds([]);
    setCount(2);
    setLevels(["NONE", "NONE", "NONE", "NONE"]);
    setNames(["", "", "", ""]);
    setTeacherIds(["", "", "", ""]);
    setMode("ALPHA");
    setManual({});
    act.setError("");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  useEffect(() => {
    if (!classIds.length) return setCandidates([]);
    api(`groups/candidates${qs({ classIds: classIds.join(","), subjectId })}`).then(setCandidates).catch(() => setCandidates([]));
  }, [classIds, subjectId]);
  const free = candidates.filter((c) => !c.busyIn);
  const subject = setup.subjects.find((s) => s.id === subjectId);
  const classNames = (classes.data ?? []).filter((c) => classIds.includes(c.id)).map((c) => c.name).join(" + ");
  const groupName = (i: number) => names[i] || `${subject?.name ? subject.name + " " : ""}${classNames} · ${i + 1}-guruh`;
  const perGroup = count ? `${Math.floor(free.length / count)}–${Math.ceil(free.length / count)}` : "0";
  const next = () => {
    act.setError("");
    if (step === 0 && !classIds.length) return act.setError("Kamida bitta sinf tanlang");
    setStep(step + 1);
  };
  const submit = async () => {
    const groups = Array.from({ length: count }, (_, i) => ({
      name: groupName(i),
      level: levels[i],
      teacherId: subjectId && teacherIds[i] ? teacherIds[i] : undefined,
      studentIds: mode === "MANUAL" ? free.filter((c) => manual[c.studentId] === i).map((c) => c.studentId) : undefined,
    }));
    const r = await act.run(() => post("groups", { subjectId: subjectId || undefined, classIds, mode, groups }), "Guruhlar ochildi");
    if (r) onDone();
  };
  return (
    <FormDialog
      open={open}
      title="Guruh ochish"
      onClose={onClose}
      busy={act.busy}
      error={act.error}
      maxWidth="md"
      submitLabel={step < 2 ? "Keyingisi" : "Guruhlarni ochish"}
      onSubmit={step < 2 ? next : submit}
      extraActions={step > 0 && <Button onClick={() => setStep(step - 1)} disabled={act.busy}>Orqaga</Button>}
    >
      <Stepper activeStep={step} sx={{ mb: 1 }}>
        {["Sinflar", "Taqsimlash", "Ustozlar"].map((l) => (
          <Step key={l}><StepLabel>{l}</StepLabel></Step>
        ))}
      </Stepper>
      {step === 0 && (
        <Stack gap={2}>
          <SelectField label="Fan" value={subjectId} onChange={setSubjectId} empty="Umumiy (bir nechta fanga)" options={setup.subjects.filter((s) => s.active !== false).map((s) => ({ value: s.id, label: s.name }))} />
          <Box>
            <Typography variant="body2" fontWeight={600} sx={{ mb: 1 }}>Sinflar</Typography>
            <Stack direction="row" gap={0.75} flexWrap="wrap">
              {(classes.data ?? []).map((c) => {
                const on = classIds.includes(c.id);
                return <Chip key={c.id} label={c.name} color={on ? "primary" : "default"} variant={on ? "filled" : "outlined"} onClick={() => setClassIds(on ? classIds.filter((x) => x !== c.id) : [...classIds, c.id])} />;
              })}
            </Stack>
            <Typography variant="caption" color="text.secondary">Har xil sinf darajalarini ham qo‘shish mumkin (masalan 6-A + 7-A).</Typography>
          </Box>
          <Box>
            <Typography variant="body2" fontWeight={600} sx={{ mb: 1 }}>Nechta guruhga bo‘linadi</Typography>
            <ToggleButtonGroup exclusive size="small" value={count} onChange={(_, v) => v && setCount(v)}>
              {[1, 2, 3, 4].map((n) => <ToggleButton key={n} value={n} sx={{ px: 2.5 }}>{n}</ToggleButton>)}
            </ToggleButtonGroup>
            {classIds.length > 0 && <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 0.5 }}>{free.length} ta bo‘sh o‘quvchi · har guruhda taxminan {perGroup} o‘quvchi</Typography>}
          </Box>
          <Stack gap={1.25}>
            <Typography variant="body2" fontWeight={600}>Har bir guruh</Typography>
            {Array.from({ length: count }, (_, i) => (
              <Stack key={i} direction={{ xs: "column", sm: "row" }} gap={1.5}>
                <TextField size="small" label="Guruh nomi" placeholder={groupName(i)} value={names[i]} onChange={(e) => setNames(names.map((x, j) => (j === i ? e.target.value : x)))} sx={{ flex: 2 }} />
                <SelectField size="small" label="Daraja" value={levels[i]} onChange={(v) => setLevels(levels.map((x, j) => (j === i ? v : x)))} options={Object.entries(LEVELS).map(([value, label]) => ({ value, label }))} sx={{ flex: 1 }} />
              </Stack>
            ))}
          </Stack>
          <Alert severity="info">Bitta to‘plamdagi guruhlar dars jadvalida bir vaqtda o‘tadi. Vaqtni keyin jadvalda belgilaysiz.</Alert>
        </Stack>
      )}
      {step === 1 && (
        <Stack gap={2}>
          <ToggleButtonGroup exclusive value={mode} onChange={(_, v) => v && setMode(v)} size="small">
            <ToggleButton value="ALPHA">Alfavit bo‘yicha</ToggleButton>
            <ToggleButton value="MARK">Baho bo‘yicha</ToggleButton>
            <ToggleButton value="MANUAL">Qo‘lda</ToggleButton>
          </ToggleButtonGroup>
          <Typography variant="body2" color="text.secondary">
            {mode === "ALPHA" && "Ro‘yxat tartibida teng bo‘linadi."}
            {mode === "MARK" && "Eng yuqori o‘rtacha bahoga ega o‘quvchilar birinchi guruhga, qolganlari keyingilariga taqsimlanadi."}
            {mode === "MANUAL" && "Har bir o‘quvchi uchun guruhni tanlang. Tanlanmaganlar guruhsiz qoladi — keyin qo‘shish mumkin."}
          </Typography>
          {candidates.some((c) => c.busyIn) && (
            <Alert severity="warning" icon={<WarningAmberRounded />}>
              {candidates.filter((c) => c.busyIn).length} o‘quvchi shu fanning boshqa guruhida — ular qo‘shilmaydi.
            </Alert>
          )}
          <Paper variant="outlined" sx={{ maxHeight: 340, overflow: "auto" }}>
            {free.length ? (
              free.map((c, i) => (
                <Stack key={c.studentId} direction="row" alignItems="center" gap={1.5} sx={{ px: 2, py: 1, borderTop: i ? `1px solid ${tokens.border}` : undefined }}>
                  <NameAvatar name={c.fullName} size={28} />
                  <Typography sx={{ flex: 1 }}>{c.fullName}</Typography>
                  <Typography variant="caption" color="text.secondary">{classes.data?.find((x) => x.id === c.classId)?.name}</Typography>
                  {mode === "MANUAL" ? (
                    <TextField select size="small" value={manual[c.studentId] ?? ""} onChange={(e) => setManual({ ...manual, [c.studentId]: e.target.value === "" ? (undefined as unknown as number) : Number(e.target.value) })} sx={{ minWidth: 140 }} slotProps={{ select: { displayEmpty: true } }}>
                      <MenuItem value="">Guruhsiz</MenuItem>
                      {Array.from({ length: count }, (_, g) => <MenuItem key={g} value={g}>{g + 1}-guruh</MenuItem>)}
                    </TextField>
                  ) : (
                    mode === "ALPHA" && <Chip size="small" label={`${(i % count) + 1}-guruh`} />
                  )}
                </Stack>
              ))
            ) : (
              <EmptyState compact title="Bo‘sh o‘quvchi yo‘q" description="Tanlangan sinflarda o‘quvchilar yo‘q yoki hammasi guruhda." />
            )}
          </Paper>
        </Stack>
      )}
      {step === 2 && (
        <Stack gap={1.5}>
          {!subjectId && <Alert severity="info">Umumiy guruhlar uchun o‘qituvchi keyin, fan biriktirishda tanlanadi.</Alert>}
          {Array.from({ length: count }, (_, i) => (
            <Stack key={i} direction={{ xs: "column", sm: "row" }} gap={1.5} alignItems={{ sm: "center" }}>
              <Box sx={{ flex: 1 }}>
                <Typography fontWeight={600}>{groupName(i)}</Typography>
                <StatusPill label={LEVELS[levels[i]]} tint={levelTint(levels[i])} />
              </Box>
              <SelectField size="small" label="O‘qituvchi" value={teacherIds[i]} disabled={!subjectId} onChange={(v) => setTeacherIds(teacherIds.map((x, j) => (j === i ? v : x)))} empty="Keyin tanlanadi" options={(teachers.data ?? []).map((t) => ({ value: t.id, label: t.name }))} sx={{ minWidth: 240 }} />
            </Stack>
          ))}
        </Stack>
      )}
    </FormDialog>
  );
}

/* ───── Group detail drawer ───── */
type GroupDetail = {
  id: string;
  name: string;
  level: string;
  setKey: string;
  subject: { id: string; name: string; color: string } | null;
  classes: { schoolClass: { id: string; name: string } }[];
  members: { id: string; code: string; fullName: string; classId: string | null }[];
  assignments: { id: string; teacher: { name: string }; subject: { name: string } }[];
  siblings: { id: string; name: string; level: string; _count: { members: number } }[];
  unassigned: { studentId: string; fullName: string; classId: string; busyIn: string | null }[];
};
function GroupDrawer({ id, onClose, onChanged, onOpen }: { id: string | null; onClose: () => void; onChanged: () => void; onOpen: (id: string) => void }) {
  const { data: g, reload } = useLoad<GroupDetail>(id ? `groups/${id}` : null);
  const [q, setQ] = useState("");
  const [edit, setEdit] = useState<null | { name: string; level: string }>(null);
  const act = useAction();
  const classes = useMemo(() => new Map(g?.classes.map((c) => [c.schoolClass.id, c.schoolClass.name]) ?? []), [g]);
  const changed = () => {
    void reload();
    onChanged();
  };
  const members = (body: object, ok: string) => act.run(() => post(`groups/${id}/members`, body), ok).then((r) => r && changed());
  const transfer = (studentId: string, toGroupId: string) => act.run(() => post(`groups/${id}/transfer`, { studentId, toGroupId }), "O‘quvchi o‘tkazildi").then((r) => r && changed());
  const archive = async () => {
    if (!confirm("Guruhni yopasizmi? A’zolar ro‘yxati arxivda qoladi.")) return;
    if (await act.run(() => post(`groups/${id}/archive`, {}), "Guruh yopildi")) {
      onChanged();
      onClose();
    }
  };
  const addSibling = async () => {
    const r = await act.run(() => post(`groups/sets/${g!.setKey}/add`, {}), "To‘plamga guruh qo‘shildi");
    if (r) {
      changed();
      onOpen(r.id);
    }
  };
  const pool = (g?.unassigned ?? []).filter((u) => !u.busyIn && (!q || u.fullName.toLowerCase().includes(q.toLowerCase())));
  return (
    <Drawer anchor="right" open={!!id} onClose={onClose} slotProps={{ paper: { sx: { width: { xs: "100%", sm: 560 } } } }}>
      {g && (
        <Stack sx={{ height: "100%" }}>
          <Stack direction="row" alignItems="flex-start" gap={1.5} sx={{ p: 2.5, borderBottom: `1px solid ${tokens.border}` }}>
            <GroupsOutlined color="primary" sx={{ mt: 0.5 }} />
            <Box sx={{ flex: 1, minWidth: 0 }}>
              <Typography variant="h6">{g.name}</Typography>
              <Stack direction="row" gap={1} alignItems="center" flexWrap="wrap" sx={{ mt: 0.5 }}>
                <StatusPill label={LEVELS[g.level]} tint={levelTint(g.level)} />
                <Typography variant="body2" color="text.secondary">{g.subject?.name ?? "Umumiy"} · {g.classes.map((c) => c.schoolClass.name).join(" + ")}</Typography>
              </Stack>
              <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>O‘qituvchi: {g.assignments.map((a) => a.teacher.name).join(", ") || "tanlanmagan"}</Typography>
            </Box>
            <IconButton aria-label="Yopish" onClick={onClose}><CloseRounded /></IconButton>
          </Stack>
          <Box sx={{ p: 2.5, overflow: "auto", flex: 1 }}>
            {act.error && <Alert severity="error" sx={{ mb: 2 }}>{act.error}</Alert>}
            <Stack direction="row" gap={1} flexWrap="wrap" sx={{ mb: 2 }}>
              {g.siblings.map((s) => <Chip key={s.id} label={`${s.name} · ${s._count.members}`} color={s.id === g.id ? "primary" : "default"} onClick={() => onOpen(s.id)} />)}
              <Chip icon={<AddRounded />} label="To‘plamga guruh" variant="outlined" onClick={addSibling} />
            </Stack>
            <Typography variant="overline" color="text.secondary">A’zolar · {g.members.length}</Typography>
            <Paper variant="outlined" sx={{ mb: 3 }}>
              {g.members.length ? (
                g.members.map((m, i) => (
                  <Stack key={m.id} direction="row" alignItems="center" gap={1.25} sx={{ px: 1.5, py: 1, borderTop: i ? `1px solid ${tokens.border}` : undefined }}>
                    <NameAvatar name={m.fullName} size={28} />
                    <Box sx={{ flex: 1, minWidth: 0 }}>
                      <Typography noWrap>{m.fullName}</Typography>
                      <Typography variant="caption" color="text.secondary">{m.classId ? classes.get(m.classId) : "sinfdan chiqqan"}</Typography>
                    </Box>
                    {g.siblings.length > 1 && (
                      <TextField select size="small" value="" label="O‘tkazish" onChange={(e) => transfer(m.id, e.target.value)} sx={{ minWidth: 120 }}>
                        {g.siblings.filter((s) => s.id !== g.id).map((s) => <MenuItem key={s.id} value={s.id}>{s.name}</MenuItem>)}
                      </TextField>
                    )}
                    <Tooltip title="Guruhdan chiqarish">
                      <IconButton size="small" aria-label="Guruhdan chiqarish" onClick={() => confirm(`${m.fullName} guruhdan chiqarilsinmi?`) && members({ remove: [m.id] }, "Guruhdan chiqarildi")}>
                        <PersonRemoveOutlined fontSize="small" />
                      </IconButton>
                    </Tooltip>
                  </Stack>
                ))
              ) : (
                <EmptyState compact title="Guruhda o‘quvchi yo‘q" />
              )}
            </Paper>
            <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1 }}>
              <Typography variant="overline" color="text.secondary">Taqsimlanmagan o‘quvchilar · {pool.length}</Typography>
              {pool.length > 1 && <Button size="small" onClick={() => members({ add: pool.map((p) => p.studentId) }, "O‘quvchilar qo‘shildi")}>Hammasini qo‘shish</Button>}
            </Stack>
            <SearchField value={q} onChange={setQ} placeholder="O‘quvchi ismi bo‘yicha qidirish" sx={{ width: "100%", mb: 1 }} />
            <Paper variant="outlined">
              {pool.length ? (
                pool.map((u, i) => (
                  <Stack key={u.studentId} direction="row" alignItems="center" gap={1.25} sx={{ px: 1.5, py: 0.75, borderTop: i ? `1px solid ${tokens.border}` : undefined }}>
                    <Typography sx={{ flex: 1 }}>{u.fullName}</Typography>
                    <Typography variant="caption" color="text.secondary">{classes.get(u.classId)}</Typography>
                    <Button size="small" startIcon={<AddRounded />} onClick={() => members({ add: [u.studentId] }, "Qo‘shildi")}>Qo‘shish</Button>
                  </Stack>
                ))
              ) : (
                <EmptyState compact title="Hamma o‘quvchi taqsimlangan" />
              )}
            </Paper>
          </Box>
          <Divider />
          <Stack direction="row" gap={1} sx={{ p: 2 }}>
            <Button onClick={() => setEdit({ name: g.name, level: g.level })}>Tahrirlash</Button>
            <Box sx={{ flex: 1 }} />
            <Button color="error" onClick={archive}>Guruhni yopish</Button>
          </Stack>
        </Stack>
      )}
      <FormDialog open={!!edit} title="Guruhni tahrirlash" onClose={() => setEdit(null)} busy={act.busy} error={act.error} onSubmit={async () => { if (await act.run(() => post(`groups/${id}/update`, edit), "Saqlandi")) { setEdit(null); changed(); } }}>
        <TextField label="Guruh nomi" required value={edit?.name ?? ""} onChange={(e) => setEdit(edit && { ...edit, name: e.target.value })} />
        <SelectField label="Daraja" value={edit?.level ?? "NONE"} onChange={(v) => setEdit(edit && { ...edit, level: v })} options={Object.entries(LEVELS).map(([value, label]) => ({ value, label }))} />
      </FormDialog>
    </Drawer>
  );
}
