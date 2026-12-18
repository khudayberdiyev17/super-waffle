import { useEffect, useMemo, useState } from "react";
import { Alert, Box, Button, LinearProgress, Paper, Stack, TextField, ToggleButton, ToggleButtonGroup, Typography } from "@mui/material";
import AddRounded from "@mui/icons-material/AddRounded";
import { post } from "../api";
import { EmptyState, PageHeader } from "../ui";
import { FormDialog, SelectField, Toolbar, WEEKDAYS, YearSelect, hhmm, useAction, useClasses, useLoad, useSetup, useTeachers } from "../kit";
import { tokens } from "../theme";

type Slot = {
  id: string;
  weekday: number;
  startMinute: number;
  endMinute: number;
  room: { id: string; name: string; building: string } | null;
  assignment: {
    id: string;
    group: { id: string; name: string; setKey: string } | null;
    schoolClass: { id: string; name: string; year: { id: string } };
    subject: { id: string; name: string };
    teacher: { id: string; name: string };
  };
};
type Period = { id: string; number: number; startMinute: number; endMinute: number };
type Room = { id: string; name: string; building: string };
type IndexRow = { id: string; schoolClass: { id: string; name: string }; subject: { id: string; name: string; color: string }; teacher: { name: string }; group: { name: string; classes: { schoolClass: { id: string } }[] } | null };
type Mode = "class" | "teacher" | "room";
const hm = (s: string) => {
  const [h, m] = s.split(":").map(Number);
  return h * 60 + m;
};

export function SchedulePage({ admin }: { admin: boolean }) {
  const setup = useSetup();
  const classes = useClasses(setup.yearId);
  const teachers = useTeachers();
  const rooms = useLoad<Room[]>("school/rooms");
  const periods = useLoad<Period[]>("school/periods");
  const slots = useLoad<Slot[]>("timetable");
  const index = useLoad<IndexRow[]>(setup.yearId ? `journal/index?yearId=${setup.yearId}` : null);
  const [mode, setMode] = useState<Mode>(admin ? "class" : "teacher");
  const [target, setTarget] = useState("");
  const [add, setAdd] = useState<null | { weekday: number; start: string; end: string }>(null);
  const [open, setOpen] = useState<Slot | null>(null);
  const colors = useMemo(() => new Map((index.data ?? []).map((r) => [r.id, r.subject.color])), [index.data]);
  const options =
    mode === "class"
      ? (classes.data ?? []).map((c) => ({ value: c.id, label: c.name }))
      : mode === "teacher"
        ? (teachers.data ?? []).map((t) => ({ value: t.id, label: t.name }))
        : (rooms.data ?? []).map((r) => ({ value: r.id, label: `${r.name} · ${r.building}` }));
  const selected = admin ? target || options[0]?.value || "" : "";
  const visible = (slots.data ?? []).filter((s) => {
    if (s.assignment.schoolClass.year.id !== setup.yearId) return false;
    if (!admin) return true;
    if (mode === "class") return s.assignment.schoolClass.id === selected || (index.data ?? []).some((r) => r.id === s.assignment.id && r.group?.classes.some((c) => c.schoolClass.id === selected));
    if (mode === "teacher") return s.assignment.teacher.id === selected;
    return s.room?.id === selected;
  });
  const days = visible.some((s) => s.weekday === 7) ? 7 : 6;
  const rows: { key: string; label: string; start: number; end: number }[] = periods.data?.length
    ? periods.data.map((p) => ({ key: p.id, label: `${p.number}-dars`, start: p.startMinute, end: p.endMinute }))
    : [...new Set(visible.map((s) => `${s.startMinute}-${s.endMinute}`))].sort((a, b) => parseInt(a) - parseInt(b)).map((k, i) => {
        const [st, en] = k.split("-").map(Number);
        return { key: k, label: `${i + 1}`, start: st, end: en };
      });
  const inRow = (s: Slot, r: (typeof rows)[number]) => s.startMinute < r.end && s.endMinute > r.start;
  const orphan = visible.filter((s) => !rows.some((r) => inRow(s, r)));
  const loading = slots.loading || periods.loading;
  const reload = () => void slots.reload();
  return (
    <Box>
      <PageHeader
        title="Dars jadvali"
        actions={admin && mode === "class" && selected ? <Button variant="contained" startIcon={<AddRounded />} onClick={() => setAdd({ weekday: 1, start: "08:30", end: "09:15" })}>Dars qo‘shish</Button> : undefined}
      />
      <Toolbar actions={<YearSelect years={setup.years} value={setup.yearId} onChange={setup.setYearId} />}>
        {admin && (
          <>
            <ToggleButtonGroup exclusive size="small" value={mode} onChange={(_, v) => v && (setMode(v), setTarget(""))}>
              <ToggleButton value="class">Sinf</ToggleButton>
              <ToggleButton value="teacher">O‘qituvchi</ToggleButton>
            </ToggleButtonGroup>
            <SelectField size="small" label={mode === "class" ? "Sinf" : "O‘qituvchi"} value={selected} onChange={setTarget} options={options} sx={{ minWidth: 200 }} />
          </>
        )}
      </Toolbar>
      {!periods.data?.length && !periods.loading && admin && <Alert severity="info" sx={{ mb: 2 }}>Dars soatlari kiritilmagan — qatorlar mavjud darslar vaqtidan tuzildi. O‘quv bo‘limi → Dars soatlari sahifasida qo‘ng‘iroq jadvalini kiriting.</Alert>}
      {loading && <LinearProgress sx={{ mb: 1 }} />}
      {slots.error && <Alert severity="error">{slots.error}</Alert>}
      {!loading && !rows.length && <EmptyState title="Jadvalda dars yo‘q" description={admin ? "Avval dars soatlarini kiriting yoki “Dars qo‘shish” tugmasidan foydalaning." : "Sizga hali dars biriktirilmagan."} />}
      {rows.length > 0 && (
        <Paper variant="outlined" sx={{ overflow: "auto" }}>
          <Box sx={{ display: "grid", gridTemplateColumns: `96px repeat(${days}, minmax(150px, 1fr))`, minWidth: 96 + days * 150 }}>
            <Box sx={{ p: 1, bgcolor: tokens.surface, borderBottom: `1px solid ${tokens.border}` }} />
            {WEEKDAYS.slice(0, days).map((d) => (
              <Box key={d} sx={{ p: 1, bgcolor: tokens.surface, borderBottom: `1px solid ${tokens.border}`, borderLeft: `1px solid ${tokens.border}`, fontWeight: 700, textAlign: "center" }}>{d}</Box>
            ))}
            {rows.map((r) => (
              <Box key={r.key} sx={{ display: "contents" }}>
                <Box sx={{ p: 1, borderBottom: `1px solid ${tokens.border}` }}>
                  <Typography fontWeight={700}>{r.label}</Typography>
                  <Typography variant="caption" color="text.secondary">{hhmm(r.start)}–{hhmm(r.end)}</Typography>
                </Box>
                {Array.from({ length: days }, (_, d) => {
                  const here = visible.filter((s) => s.weekday === d + 1 && inRow(s, r));
                  const canAdd = admin && mode === "class" && !!selected;
                  return (
                    <Box
                      key={d}
                      onClick={() => !here.length && canAdd && setAdd({ weekday: d + 1, start: hhmm(r.start), end: hhmm(r.end) })}
                      sx={{ p: 0.75, minHeight: 72, borderBottom: `1px solid ${tokens.border}`, borderLeft: `1px solid ${tokens.border}`, cursor: !here.length && canAdd ? "pointer" : "default", display: "flex", flexDirection: "column", gap: 0.5, "&:hover .add": { opacity: 1 } }}
                    >
                      {here.map((s) => <SlotCard key={s.id} s={s} mode={mode} color={colors.get(s.assignment.id)} onClick={() => setOpen(s)} />)}
                      {!here.length && canAdd && <Box className="add" sx={{ m: "auto", opacity: 0, color: tokens.muted, transition: "opacity .15s" }}><AddRounded /></Box>}
                    </Box>
                  );
                })}
              </Box>
            ))}
          </Box>
        </Paper>
      )}
      {orphan.length > 0 && (
        <Alert severity="warning" sx={{ mt: 2 }}>
          Dars soatlariga to‘g‘ri kelmagan darslar: {orphan.map((s) => `${WEEKDAYS[s.weekday - 1]} ${hhmm(s.startMinute)} ${s.assignment.subject.name}`).join("; ")}
        </Alert>
      )}
      {admin && <AddSlotDialog open={add} classId={selected} index={index.data ?? []} rooms={rooms.data ?? []} periods={periods.data ?? []} onClose={() => setAdd(null)} onDone={() => { setAdd(null); reload(); }} />}
      <SlotDialog slot={open} admin={admin} onClose={() => setOpen(null)} onDone={() => { setOpen(null); reload(); }} />
    </Box>
  );
}

function SlotCard({ s, mode, color, onClick }: { s: Slot; mode: Mode; color?: string; onClick: () => void }) {
  const a = s.assignment;
  return (
    <Box
      component="button"
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      sx={{ all: "unset", cursor: "pointer", borderRadius: 1.5, px: 1, py: 0.75, bgcolor: tokens.primarySoft, borderLeft: `4px solid ${color ?? tokens.primary}`, "&:hover, &:focus-visible": { boxShadow: `0 0 0 2px ${tokens.primary}` } }}
    >
      <Typography variant="body2" fontWeight={700} sx={{ lineHeight: 1.2 }}>{a.subject.name}</Typography>
      {a.group && <Typography variant="caption" sx={{ display: "block", lineHeight: 1.2 }}>{a.group.name}</Typography>}
      <Typography variant="caption" color="text.secondary" sx={{ display: "block", lineHeight: 1.2 }}>
        {mode === "teacher" ? a.schoolClass.name : a.teacher.name}
        {s.room ? ` · ${s.room.name}-xona` : ""}
      </Typography>
    </Box>
  );
}

function AddSlotDialog({ open, classId, index, rooms, periods, onClose, onDone }: { open: null | { weekday: number; start: string; end: string }; classId: string; index: IndexRow[]; rooms: Room[]; periods: Period[]; onClose: () => void; onDone: () => void }) {
  const [assignmentId, setAssignmentId] = useState("");
  const [roomId, setRoomId] = useState("");
  const [form, setForm] = useState<{ weekday: number; start: string; end: string } | null>(null);
  const act = useAction();
  const f = form ?? open;
  useEffect(() => setForm(open), [open]);
  const mine = index.filter((r) => r.schoolClass.id === classId || r.group?.classes.some((c) => c.schoolClass.id === classId));
  const close = () => {
    setForm(null);
    setAssignmentId("");
    setRoomId("");
    act.setError("");
    onClose();
  };
  const submit = async () => {
    if (!f || !assignmentId) return act.setError("Fan va o‘qituvchini tanlang");
    if (await act.run(() => post("timetable", { assignmentId, weekday: f.weekday, startsAt: f.start, endsAt: f.end, roomId: roomId || undefined }), "Dars jadvalga qo‘shildi")) {
      setForm(null);
      setAssignmentId("");
      onDone();
    }
  };
  return (
    <FormDialog open={!!open} title="Jadvalga dars qo‘shish" onClose={close} onSubmit={submit} busy={act.busy} error={act.error} submitLabel="Qo‘shish">
      <SelectField label="Fan · o‘qituvchi" value={assignmentId} onChange={setAssignmentId} required options={mine.map((r) => ({ value: r.id, label: `${r.subject.name}${r.group ? ` (${r.group.name})` : ""} — ${r.teacher.name}` }))} helperText={!mine.length ? "Bu sinfga hali fan biriktirilmagan" : undefined} />
      <SelectField label="Hafta kuni" value={String(f?.weekday ?? 1)} onChange={(v) => setForm({ ...f!, weekday: Number(v) })} options={WEEKDAYS.map((d, i) => ({ value: String(i + 1), label: d }))} />
      {periods.length > 0 && (
        <SelectField label="Dars soati" value={periods.find((p) => hhmm(p.startMinute) === f?.start)?.id ?? ""} empty="Boshqa vaqt" onChange={(id) => { const p = periods.find((x) => x.id === id); if (p) setForm({ ...f!, start: hhmm(p.startMinute), end: hhmm(p.endMinute) }); }} options={periods.map((p) => ({ value: p.id, label: `${p.number}-dars · ${hhmm(p.startMinute)}–${hhmm(p.endMinute)}` }))} />
      )}
      <Stack direction="row" gap={2}>
        <TextField label="Boshlanishi" type="time" value={f?.start ?? ""} onChange={(e) => setForm({ ...f!, start: e.target.value })} fullWidth />
        <TextField label="Tugashi" type="time" value={f?.end ?? ""} onChange={(e) => setForm({ ...f!, end: e.target.value })} fullWidth error={!!f && hm(f.end) <= hm(f.start)} />
      </Stack>
    </FormDialog>
  );
}

function SlotDialog({ slot, admin, onClose, onDone }: { slot: Slot | null; admin: boolean; onClose: () => void; onDone: () => void }) {
  const act = useAction();
  const cancel = async () => {
    if (await act.run(() => post(`timetable/${slot!.id}/cancel`, {}), "Dars jadvaldan olindi")) onDone();
  };
  const a = slot?.assignment;
  return (
    <FormDialog open={!!slot} title={a ? a.subject.name : ""} subtitle={slot && `${WEEKDAYS[slot.weekday - 1]} · ${hhmm(slot.startMinute)}–${hhmm(slot.endMinute)}`} onClose={() => { act.setError(""); onClose(); }} busy={act.busy} error={act.error} extraActions={admin && <Button color="error" onClick={cancel} disabled={act.busy}>Jadvaldan olish</Button>}>
      {a && (
        <Stack gap={0.75}>
          <Typography><b>Sinf:</b> {a.schoolClass.name}{a.group ? ` · ${a.group.name}` : ""}</Typography>
          <Typography><b>O‘qituvchi:</b> {a.teacher.name}</Typography>
          {slot?.room && <Typography><b>Xona:</b> {slot.room.name} · {slot.room.building}</Typography>}
        </Stack>
      )}
      {admin && <Typography variant="body2" color="text.secondary">Jurnaldagi o‘tilgan darslar saqlanib qoladi.</Typography>}
    </FormDialog>
  );
}
