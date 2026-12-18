import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import {
  Alert,
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  LinearProgress,
  MenuItem,
  Paper,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import { Attendance } from "./Attendance";
import { api, post } from "./api";
type Assignment = {
  id: string;
  schoolClass: { name: string; year: { name: string } };
  subject: { name: string };
  teacher: { name: string };
};
type Slot = {
  active: boolean;
  id: string;
  weekday: number;
  startMinute: number;
  endMinute: number;
  assignment: Assignment;
};
const days = [
  "Dushanba",
  "Seshanba",
  "Chorshanba",
  "Payshanba",
  "Juma",
  "Shanba",
  "Yakshanba",
];
const time = (n: number) =>
  `${String(Math.floor(n / 60)).padStart(2, "0")}:${String(n % 60).padStart(2, "0")}`;
export function Timetable({
  admin,
  classId,
  assignments,
  refreshKey,
}: {
  admin: boolean;
  classId: string;
  assignments: Assignment[];
  refreshKey: number;
}) {
  const [archived, setArchived] = useState(false);
  const [attendanceSlot, setAttendanceSlot] = useState<Slot | null>(null);
  const [slots, setSlots] = useState<Slot[]>([]),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(""),
    [reload, setReload] = useState(0),
    [dialog, setDialog] = useState<"create" | "cancel" | null>(null),
    [target, setTarget] = useState<Slot | null>(null),
    [saving, setSaving] = useState(false),
    [formError, setFormError] = useState(""),
    [success, setSuccess] = useState("");
  useEffect(() => {
    let active = true;
    setSlots([]);
    setError("");
    setLoading(true);
    (admin && !classId
      ? Promise.resolve([])
      : api(
          "timetable" +
            (admin
              ? `?classId=${encodeURIComponent(classId)}${archived ? "&archived=true" : ""}`
              : ""),
        )
    )
      .then((data) => {
        if (active) setSlots(data);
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
  }, [admin, classId, refreshKey, reload, archived]);
  function open(kind: "create" | "cancel", slot: Slot | null = null) {
    setDialog(kind);
    setTarget(slot);
    setFormError("");
    setSuccess("");
  }
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data: Record<string, unknown> = {};
    new FormData(e.currentTarget).forEach((v, k) => {
      data[k] = v;
    });
    if (dialog === "create") data.weekday = Number(data.weekday);
    setSaving(true);
    setFormError("");
    try {
      await post(
        dialog === "create" ? "timetable" : `timetable/${target?.id}/cancel`,
        data,
      );
      setDialog(null);
      setSuccess("Jadval saqlandi.");
      setReload((n) => n + 1);
    } catch (e) {
      setFormError(e instanceof Error ? e.message : "Saqlashda xato");
    } finally {
      setSaving(false);
    }
  }
  return (
    <Paper variant="outlined" sx={{ p: 3 }}>
      {admin && (
        <Button onClick={() => setArchived((v) => !v)}>
          {archived
            ? "Faqat faol darslar"
            : "Bekor qilingan darslarni ham ko‘rsatish"}
        </Button>
      )}
      <Stack
        direction={{ xs: "column", sm: "row" }}
        spacing={2}
        justifyContent="space-between"
      >
        <Box>
          <Typography variant="h6">Haftalik dars jadvali</Typography>
          <Typography color="text.secondary" variant="body2">
            Toshkent vaqti · O‘quv yili davomida har hafta takrorlanadi
          </Typography>
        </Box>
        <Stack direction="row">
          {admin && (
            <Button
              variant="contained"
              disabled={!classId || !assignments.length || loading}
              onClick={() => open("create")}
            >
              Dars qo‘shish
            </Button>
          )}
          <Button disabled={loading} onClick={() => setReload((n) => n + 1)}>
            Yangilash
          </Button>
        </Stack>
      </Stack>
      {success && (
        <Alert severity="success" sx={{ mt: 2 }}>
          {success}
        </Alert>
      )}
      {error && (
        <Alert severity="error" sx={{ mt: 2 }}>
          {error}
        </Alert>
      )}
      {loading && <LinearProgress sx={{ mt: 2 }} />}
      {!loading && !error && (
        <Stack spacing={2} sx={{ mt: 3 }}>
          {slots.length === 0 && (
            <Typography color="text.secondary">
              Hali dars belgilanmagan.
            </Typography>
          )}
          {days.map((day, i) => {
            const lessons = slots.filter((s) => s.weekday === i + 1);
            return lessons.length ? (
              <Box key={day}>
                <Typography fontWeight={700} sx={{ mb: 1 }}>
                  {day}
                </Typography>
                <Stack spacing={1}>
                  {lessons.map((s) => (
                    <Paper key={s.id} variant="outlined" sx={{ p: 2 }}>
                      <Stack
                        direction={{ xs: "column", sm: "row" }}
                        spacing={1}
                        justifyContent="space-between"
                      >
                        <Box>
                          <Typography fontWeight={700}>
                            {time(s.startMinute)}–{time(s.endMinute)} ·{" "}
                            {s.assignment.subject.name}
                            {!s.active ? " · Bekor qilingan" : ""}
                          </Typography>
                          <Typography variant="body2" color="text.secondary">
                            {s.assignment.schoolClass.name} ·{" "}
                            {s.assignment.teacher.name} ·{" "}
                            {s.assignment.schoolClass.year.name}
                          </Typography>
                        </Box>
                        <Button onClick={() => setAttendanceSlot(s)}>
                          Davomat
                        </Button>
                        {admin && s.active && (
                          <Button
                            color="error"
                            onClick={() => open("cancel", s)}
                          >
                            Darsni bekor qilish
                          </Button>
                        )}
                      </Stack>
                    </Paper>
                  ))}
                </Stack>
              </Box>
            ) : null;
          })}
        </Stack>
      )}
      <Dialog
        open={!!attendanceSlot}
        onClose={() => setAttendanceSlot(null)}
        fullWidth
        maxWidth="md"
      >
        <DialogTitle>
          Davomat · {attendanceSlot?.assignment.subject.name}
        </DialogTitle>
        <DialogContent>
          {attendanceSlot && (
            <Attendance key={attendanceSlot.id} slotId={attendanceSlot.id} />
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setAttendanceSlot(null)}>Yopish</Button>
        </DialogActions>
      </Dialog>
      <Dialog
        open={!!dialog}
        onClose={() => {
          if (!saving) setDialog(null);
        }}
        fullWidth
        maxWidth="sm"
      >
        <Box component="form" onSubmit={save}>
          <DialogTitle>
            {dialog === "create"
              ? "Dars vaqtini belgilash"
              : "Darsni bekor qilish"}
          </DialogTitle>
          <DialogContent>
            <Stack spacing={2} sx={{ pt: 1 }}>
              {formError && <Alert severity="error">{formError}</Alert>}
              {dialog === "create" ? (
                <>
                  <TextField
                    select
                    name="assignmentId"
                    label="Fan va o‘qituvchi"
                    defaultValue=""
                    required
                  >
                    {assignments.map((a) => (
                      <MenuItem key={a.id} value={a.id}>
                        {a.subject.name} · {a.teacher.name}
                      </MenuItem>
                    ))}
                  </TextField>
                  <TextField
                    select
                    name="weekday"
                    label="Hafta kuni"
                    defaultValue="1"
                    required
                  >
                    {days.map((d, i) => (
                      <MenuItem key={d} value={i + 1}>
                        {d}
                      </MenuItem>
                    ))}
                  </TextField>
                  <TextField
                    name="startsAt"
                    label="Boshlanish vaqti"
                    type="time"
                    required
                    slotProps={{ inputLabel: { shrink: true } }}
                  />
                  <TextField
                    name="endsAt"
                    label="Tugash vaqti"
                    type="time"
                    required
                    slotProps={{ inputLabel: { shrink: true } }}
                  />
                  <Typography variant="body2">
                    Vaqtlar Toshkent vaqti bilan. Sinf yoki o‘qituvchining
                    boshqa darsiga to‘qnashsa saqlanmaydi.
                  </Typography>
                </>
              ) : (
                <>
                  <Typography>
                    {target &&
                      `${days[target.weekday - 1]} · ${time(target.startMinute)}–${time(target.endMinute)} · ${target.assignment.subject.name}`}
                  </Typography>
                  <Alert severity="info">
                    Bu bir kunlik dars emas, haftalik jadval yozuvini bekor
                    qiladi. Tarix saqlanadi.
                  </Alert>
                </>
              )}
            </Stack>
          </DialogContent>
          <DialogActions>
            <Button disabled={saving} onClick={() => setDialog(null)}>
              Bekor qilish
            </Button>
            <Button variant="contained" type="submit" disabled={saving}>
              {saving ? "Saqlanmoqda…" : "Saqlash"}
            </Button>
          </DialogActions>
        </Box>
      </Dialog>
    </Paper>
  );
}
