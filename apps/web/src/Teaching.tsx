import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import {
  Alert,
  Box,
  Button,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  LinearProgress,
  MenuItem,
  Paper,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import { LearningPanel } from "./LearningPanel";
import { Timetable } from "./Timetable";
import { api, post } from "./api";
type Assignment = {
  id: string;
  schoolClass: { id: string; name: string; year: { name: string } };
  subject: { id: string; name: string };
  teacher: { id: string; name: string };
};
type Teacher = { id: string; name: string; email: string | null; phone: string | null };
export function Teaching({
  admin = false,
  classId = "",
  subjects = [],
  section = "all",
}: {
  admin?: boolean;
  classId?: string;
  subjects?: { id: string; name: string }[];
  section?: "all" | "assign" | "journal" | "schedule";
}) {
  const showAssign = section === "all" || section === "assign";
  const [teachers, setTeachers] = useState<Teacher[]>([]),
    [assignments, setAssignments] = useState<Assignment[]>([]),
    [reload, setReload] = useState(0),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(""),
    [success, setSuccess] = useState(""),
    [dialog, setDialog] = useState<"teacher" | "assign" | "revoke" | null>(
      null,
    ),
    [target, setTarget] = useState<Assignment | null>(null),
    [saving, setSaving] = useState(false),
    [dialogError, setDialogError] = useState("");
  const [selected, setSelected] = useState(""),
    [page, setPage] = useState(1),
    [roster, setRoster] = useState<{
      items: { id: string; student: { code: string; fullName: string } }[];
      total: number;
    }>({ items: [], total: 0 }),
    [rosterLoading, setRosterLoading] = useState(false),
    [rosterError, setRosterError] = useState("");
  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    setAssignments([]);
    setSelected("");
    Promise.all([
      admin ? api("teaching/teachers") : Promise.resolve([]),
      admin && !classId
        ? Promise.resolve([])
        : api(
            "teaching/assignments" +
              (admin ? `?classId=${encodeURIComponent(classId)}` : ""),
          ),
    ])
      .then(([staff, list]) => {
        if (active) {
          setTeachers(staff);
          setAssignments(list);
        }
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
  }, [admin, classId, reload]);
  useEffect(() => {
    let active = true;
    setRoster({ items: [], total: 0 });
    setRosterError("");
    if (!selected) {
      setRosterLoading(false);
      return;
    }
    setRosterLoading(true);
    api(
      `teaching/assignments/${encodeURIComponent(selected)}/roster?page=${page}`,
    )
      .then((data) => {
        if (active) setRoster(data);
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
  }, [selected, page]);
  function open(
    kind: "teacher" | "assign" | "revoke",
    item: Assignment | null = null,
  ) {
    setDialog(kind);
    setTarget(item);
    setDialogError("");
    setSuccess("");
  }
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const body: Record<string, unknown> = {};
    new FormData(e.currentTarget).forEach((v, k) => {
      body[k] = v;
    });
    setSaving(true);
    setDialogError("");
    try {
      await post(
        dialog === "teacher"
          ? "teaching/teachers"
          : dialog === "assign"
            ? "teaching/assignments"
            : `teaching/assignments/${target?.id}/revoke`,
        dialog === "assign" ? { ...body, classId } : body,
      );
      setDialog(null);
      setSuccess("Saqlandi.");
      setReload((n) => n + 1);
    } catch (e) {
      setDialogError(e instanceof Error ? e.message : "Saqlashda xato");
    } finally {
      setSaving(false);
    }
  }
  return (
    <Stack gap={3}>
    {showAssign && <Paper variant="outlined" sx={{ p: 3 }}>
      <Typography variant="h6">
        {admin ? "Fan va o‘qituvchi biriktirish" : "Mening sinf va fanlarim"}
      </Typography>
      <Typography color="text.secondary" sx={{ my: 2 }}>
        {admin
          ? "Tanlangan sinfdagi har bir fan uchun bitta asosiy o‘qituvchi belgilanadi."
          : "Faqat sizga faol biriktirilgan darslar ko‘rsatiladi."}
      </Typography>
      <Stack direction={{ xs: "column", sm: "row" }} spacing={1} sx={{ mb: 2 }}>
        {admin && (
          <>
            <Button variant="outlined" onClick={() => open("teacher")}>
              O‘qituvchi yaratish
            </Button>
            <Button
              variant="contained"
              disabled={
                !classId ||
                !subjects.length ||
                !teachers.length ||
                loading ||
                !!error
              }
              onClick={() => open("assign")}
            >
              Fan biriktirish
            </Button>
          </>
        )}
        <Button disabled={loading} onClick={() => setReload((n) => n + 1)}>
          Yangilash
        </Button>
      </Stack>
      {success && (
        <Alert severity="success" sx={{ mb: 2 }}>
          {success}
        </Alert>
      )}
      {error && <Alert severity="error">{error}</Alert>}
      {loading && <LinearProgress />}
      {!loading && !error && (
        <>
          <Stack spacing={2}>
            {assignments.map((a) => (
              <Box
                key={a.id}
                sx={{ p: 2, border: "1px solid", borderColor: "divider", borderRadius: 2 }}
              >
                <Typography fontWeight={700}>
                  {a.schoolClass.name} · {a.subject.name}
                </Typography>
                <Typography color="text.secondary">
                  {a.schoolClass.year.name} · {a.teacher.name}
                </Typography>
                {admin ? (
                  <Button color="error" onClick={() => open("revoke", a)}>
                    Biriktirishni bekor qilish
                  </Button>
                ) : (
                  <Button
                    onClick={() => {
                      setSelected(a.id);
                      setPage(1);
                    }}
                  >
                    O‘quvchilarni ko‘rish
                  </Button>
                )}
              </Box>
            ))}
          </Stack>
          {assignments.length === 0 && (
            <Typography color="text.secondary">
              {admin && !classId
                ? "Avval sinf yarating yoki tanlang."
                : "Faol biriktirish yo‘q."}
            </Typography>
          )}
          {admin && (
            <Box sx={{ mt: 3 }}>
              <Typography fontWeight={700}>
                Faol o‘qituvchilar ({teachers.length})
              </Typography>
              {teachers.map((t) => (
                <Typography
                  key={t.id}
                  variant="body2"
                  sx={{ mt: 1, overflowWrap: "anywhere" }}
                >
                  {t.name} · {t.phone ?? t.email}
                </Typography>
              ))}
              {teachers.length === 0 && (
                <Typography color="text.secondary">
                  Hali o‘qituvchi yaratilmagan.
                </Typography>
              )}
            </Box>
          )}
        </>
      )}
      {!admin && selected && (
        <Box sx={{ mt: 3 }}>
          <Typography variant="h6">
            {assignments.find((a) => a.id === selected)?.schoolClass.name} —
            o‘quvchilar
          </Typography>
          {rosterLoading && <LinearProgress />}
          {rosterError && <Alert severity="error">{rosterError}</Alert>}
          {!rosterLoading && !rosterError && (
            <>
              <Typography>Jami: {roster.total}</Typography>
              {roster.items.map((row) => (
                <Typography
                  key={row.id}
                  sx={{ py: 1, overflowWrap: "anywhere" }}
                >
                  {row.student.fullName} · {row.student.code}
                </Typography>
              ))}
              {roster.total === 0 && (
                <Typography>O‘quvchi biriktirilmagan.</Typography>
              )}
              <Stack direction="row" spacing={2}>
                <Button
                  disabled={page === 1}
                  onClick={() => setPage((n) => n - 1)}
                >
                  Oldingi
                </Button>
                <Typography sx={{ alignSelf: "center" }}>
                  {page}-sahifa
                </Typography>
                <Button
                  disabled={page * 25 >= roster.total}
                  onClick={() => setPage((n) => n + 1)}
                >
                  Keyingi
                </Button>
              </Stack>
            </>
          )}
        </Box>
      )}
    </Paper>}
      {(section === "all" || section === "journal") && (loading ? <LinearProgress /> : <LearningPanel key={"learning-"+classId} assignments={assignments} />)}
      {(section === "all" || section === "schedule") && <Timetable
        key={classId}
        admin={admin}
        classId={classId}
        assignments={assignments}
        refreshKey={reload}
      />}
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
            {dialog === "teacher"
              ? "O‘qituvchi yaratish"
              : dialog === "assign"
                ? "Fan biriktirish"
                : "Biriktirishni bekor qilish"}
          </DialogTitle>
          <DialogContent>
            <Stack spacing={2} sx={{ pt: 1 }}>
              {dialogError && <Alert severity="error">{dialogError}</Alert>}
              {dialog === "teacher" && (
                <>
                  <TextField
                    name="name"
                    label="Ism va familiya"
                    required
                    slotProps={{ htmlInput: { maxLength: 100 } }}
                  />
                  <TextField
                    name="phone"
                    label="Telefon raqami"
                    type="tel"
                    placeholder="+998901234567"
                    required
                    slotProps={{ htmlInput: { maxLength: 17, inputMode: "tel" } }}
                  />
                  <TextField
                    name="password"
                    label="Boshlang‘ich parol"
                    type="password"
                    autoComplete="new-password"
                    required
                    helperText="8–128 belgi. O‘qituvchiga alohida yetkazing; tizim parolni qayta ko‘rsatmaydi."
                    slotProps={{ htmlInput: { minLength: 8, maxLength: 128 } }}
                  />
                </>
              )}
              {dialog === "assign" && (
                <>
                  <TextField
                    select
                    name="subjectId"
                    label="Fan"
                    defaultValue=""
                    required
                  >
                    {subjects.map((s) => (
                      <MenuItem key={s.id} value={s.id}>
                        {s.name}
                      </MenuItem>
                    ))}
                  </TextField>
                  <TextField
                    select
                    name="teacherId"
                    label="O‘qituvchi"
                    defaultValue=""
                    required
                  >
                    {teachers.map((t) => (
                      <MenuItem key={t.id} value={t.id}>
                        {t.name} · {t.phone ?? t.email}
                      </MenuItem>
                    ))}
                  </TextField>
                </>
              )}
              {dialog === "revoke" && (
                <>
                  <Typography>
                    {target?.schoolClass.name} · {target?.subject.name} ·{" "}
                    {target?.teacher.name}
                  </Typography>
                  <Alert severity="info">
                    O‘qituvchi bu biriktirish orqali sinf ro‘yxatini boshqa
                    ko‘ra olmaydi. Tarix saqlanadi.
                  </Alert>
                  <TextField
                    name="reason"
                    label="Sabab"
                    multiline
                    minRows={2}
                    required
                    slotProps={{ htmlInput: { minLength: 5, maxLength: 500 } }}
                  />
                </>
              )}
            </Stack>
          </DialogContent>
          <DialogActions>
            <Button disabled={saving} onClick={() => setDialog(null)}>
              Bekor qilish
            </Button>
            <Button type="submit" disabled={saving} variant="contained">
              {saving ? "Saqlanmoqda…" : "Saqlash"}
            </Button>
          </DialogActions>
        </Box>
      </Dialog>
    </Stack>
  );
}
