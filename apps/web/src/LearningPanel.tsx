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
  MenuItem,
  Paper,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import { api, post } from "./api";
type Student = { id: string; fullName: string; code: string };
type Assessment = {
  id: string;
  title: string;
  kind: string;
  heldOn: string;
  term: { number: number };
  grades: { studentId: string; score: number; revision: number }[];
};
type Homework = {
  id: string;
  title: string;
  description: string;
  dueOn: string;
  submissions: {
    id: string;
    answer: string;
    reviewed: boolean;
    feedback: string;
    revision: number;
    student: { fullName: string };
  }[];
};
type Journal = {
  students: {
    student: Student;
    startsOn: string | null;
    endsOn: string | null;
  }[];
  assessments: Assessment[];
  summaries: {
    studentId: string;
    results: { quarters: (number | null)[]; annual: number | null }[];
  }[];
};
export function LearningPanel({
  assignments,
}: {
  assignments: {
    id: string;
    schoolClass: { name: string };
    subject: { name: string };
  }[];
}) {
  const [id, setId] = useState(""),
    [journal, setJournal] = useState<Journal | null>(null),
    [homework, setHomework] = useState<Homework[]>([]),
    [reload, setReload] = useState(0),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [form, setForm] = useState<"assessment" | "homework" | null>(null),
    [selected, setSelected] = useState("");
  useEffect(() => {
    setJournal(null);
    setHomework([]);
    setError("");
    if (!id) return;
    let live = true;
    Promise.all([
      api("learning/journal?assignmentId=" + encodeURIComponent(id)),
      api("learning/homework?assignmentId=" + encodeURIComponent(id)),
    ])
      .then(([j, h]) => {
        if (live) {
          setJournal(j);
          setHomework(h);
        }
      })
      .catch((e) => live && setError(e.message));
    return () => {
      live = false;
    };
  }, [id, reload]);
  async function save(path: string, body: unknown) {
    setBusy(true);
    setError("");
    try {
      await post(path, body);
      setReload((n) => n + 1);
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Xato");
      return false;
    } finally {
      setBusy(false);
    }
  }
  async function create(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const body: Record<string, unknown> = {};
    f.forEach((v, k) => {
      body[k] = v;
    });
    if (
      await save(
        "learning/" + (form === "assessment" ? "assessments" : "homework"),
        { ...body, assignmentId: id },
      )
    )
      setForm(null);
  }
  const assessment = journal?.assessments.find((a) => a.id === selected);
  return (
    <Paper variant="outlined" sx={{ p: 3 }}>
      <Typography variant="h6">Elektron jurnal va uy vazifalari</Typography>
      <TextField
        select
        fullWidth
        label="Sinf va fan"
        value={id}
        onChange={(e) => {
          setId(e.target.value);
          setSelected("");
        }}
        sx={{ my: 2 }}
      >
        <MenuItem value="">Tanlang</MenuItem>
        {assignments.map((a) => (
          <MenuItem key={a.id} value={a.id}>
            {a.schoolClass.name} · {a.subject.name}
          </MenuItem>
        ))}
      </TextField>
      {error && <Alert severity="error">{error}</Alert>}
      {id && (
        <Stack direction="row" spacing={1}>
          <Button onClick={() => setForm("assessment")}>
            Baholash yaratish
          </Button>
          <Button onClick={() => setForm("homework")}>
            Uy vazifasi berish
          </Button>
          <Button onClick={() => setReload((n) => n + 1)}>Yangilash</Button>
        </Stack>
      )}
      {journal && (
        <>
          <Alert severity="info" sx={{ my: 2 }}>
            0–100 ball. Dars va oylik imtihon baholari teng vaznli. 4 chorak
            to‘lmaguncha yillik ball chiqarilmaydi.
          </Alert>
          <TextField
            select
            fullWidth
            label="Baholash"
            value={selected}
            onChange={(e) => setSelected(e.target.value)}
          >
            <MenuItem value="">Tanlang</MenuItem>
            {journal.assessments.map((a) => (
              <MenuItem key={a.id} value={a.id}>
                {a.heldOn.slice(0, 10)} · {a.title} · {a.term.number}-chorak ·{" "}
                {a.kind === "LESSON" ? "Dars" : "Oylik imtihon"}
              </MenuItem>
            ))}
          </TextField>
          {assessment &&
            journal.students
              .filter(
                (s) =>
                  (!s.startsOn || s.startsOn <= assessment.heldOn) &&
                  (!s.endsOn || s.endsOn >= assessment.heldOn),
              )
              .map((s) => {
                const g = assessment.grades.find(
                  (g) => g.studentId === s.student.id,
                );
                return (
                  <Box
                    component="form"
                    key={assessment.id + s.student.id + String(g?.revision)}
                    onSubmit={(e) => {
                      e.preventDefault();
                      const f = new FormData(e.currentTarget);
                      void save("learning/grade", {
                        assessmentId: assessment.id,
                        studentId: s.student.id,
                        score: Number(f.get("score")),
                        note: f.get("note") || "",
                        revision: g?.revision ?? 0,
                      });
                    }}
                    sx={{ py: 2, borderBottom: "1px solid #ddd" }}
                  >
                    <Typography>
                      {s.student.fullName} · {s.student.code}
                    </Typography>
                    <Stack
                      direction={{ xs: "column", sm: "row" }}
                      spacing={1}
                      sx={{ mt: 1 }}
                    >
                      <TextField
                        name="score"
                        type="number"
                        label="Ball"
                        defaultValue={g?.score ?? ""}
                        required
                        slotProps={{
                          htmlInput: { min: 0, max: 100, step: 0.01 },
                        }}
                      />
                      <TextField
                        name="note"
                        label={g ? "Tuzatish sababi" : "Izoh"}
                        required={!!g}
                      />
                      <Button type="submit" disabled={busy}>
                        Saqlash
                      </Button>
                    </Stack>
                  </Box>
                );
              })}
          <Typography variant="h6" sx={{ mt: 3 }}>
            Chorak va yillik natijalar
          </Typography>
          {journal.summaries.map((s) => (
            <Typography key={s.studentId} sx={{ py: 1 }}>
              {
                journal.students.find((x) => x.student.id === s.studentId)
                  ?.student.fullName
              }
              :{" "}
              {s.results[0]?.quarters
                .map((v, i) => `${i + 1}-chorak: ${v ?? "—"}`)
                .join(" · ") || "Baho yo‘q"}{" "}
              · Yillik: {s.results[0]?.annual ?? "—"}
            </Typography>
          ))}
        </>
      )}
      {homework.map((h) => (
        <Box
          key={h.id}
          sx={{ mt: 3, p: 2, bgcolor: "#f4f6fa", borderRadius: 2 }}
        >
          <Typography fontWeight={700}>
            {h.title} · Muddat: {h.dueOn.slice(0, 10)}
          </Typography>
          <Typography sx={{ whiteSpace: "pre-wrap" }}>
            {h.description}
          </Typography>
          {!h.submissions.length && (
            <Typography color="text.secondary">Hali topshirilmagan</Typography>
          )}
          {h.submissions.map((s) => (
            <Box
              component="form"
              key={s.id + s.revision}
              onSubmit={(e) => {
                e.preventDefault();
                void save("learning/homework-review", {
                  submissionId: s.id,
                  revision: s.revision,
                  feedback: new FormData(e.currentTarget).get("feedback"),
                });
              }}
              sx={{ mt: 2 }}
            >
              <Typography>
                {s.student.fullName}: {s.answer}
              </Typography>
              <TextField
                fullWidth
                name="feedback"
                label="O‘qituvchi izohi"
                defaultValue={s.feedback}
                required
              />
              <Button type="submit" disabled={busy}>
                {s.reviewed ? "Izohni yangilash" : "Tekshirildi deb saqlash"}
              </Button>
            </Box>
          ))}
        </Box>
      ))}
      <Dialog open={!!form} onClose={() => !busy && setForm(null)} fullWidth>
        <Box component="form" onSubmit={create}>
          <DialogTitle>
            {form === "assessment" ? "Baholash yaratish" : "Uy vazifasi berish"}
          </DialogTitle>
          <DialogContent>
            <Stack spacing={2} sx={{ pt: 1 }}>
              {error && <Alert severity="error">{error}</Alert>}
              <TextField name="title" label="Mavzu" required />
              {form === "assessment" ? (
                <>
                  <TextField
                    select
                    name="kind"
                    label="Turi"
                    defaultValue="LESSON"
                  >
                    <MenuItem value="LESSON">Dars bahosi</MenuItem>
                    <MenuItem value="MONTHLY_EXAM">Oylik imtihon</MenuItem>
                  </TextField>
                  <TextField
                    name="heldOn"
                    type="date"
                    label="Baholash sanasi"
                    required
                    slotProps={{ inputLabel: { shrink: true } }}
                  />
                </>
              ) : (
                <>
                  <TextField
                    name="description"
                    label="Vazifa matni"
                    multiline
                    minRows={3}
                    required
                  />
                  <TextField
                    name="assignedOn"
                    type="date"
                    label="Berilgan sana"
                    required
                    slotProps={{ inputLabel: { shrink: true } }}
                  />
                  <TextField
                    name="dueOn"
                    type="date"
                    label="Topshirish muddati"
                    required
                    slotProps={{ inputLabel: { shrink: true } }}
                  />
                </>
              )}
            </Stack>
          </DialogContent>
          <DialogActions>
            <Button disabled={busy} onClick={() => setForm(null)}>
              Yopish
            </Button>
            <Button type="submit" disabled={busy}>
              Saqlash
            </Button>
          </DialogActions>
        </Box>
      </Dialog>
    </Paper>
  );
}
