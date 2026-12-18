import { useEffect, useState } from "react";
import {
  Alert,
  Box,
  Button,
  Paper,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import { api, post } from "./api";
type Child = {
  student: { id: string; fullName: string; code: string };
  summary: {
    subject: string;
    yearId: string;
    quarters: (number | null)[];
    annual: number | null;
  }[];
  grades: {
    id: string;
    title: string;
    subject: string;
    score: number;
    heldOn: string;
  }[];
  attendance: {
    lessonDate: string;
    status: string;
    slot: { assignment: { subject: { name: string } } };
  }[];
  homework: {
    id: string;
    title: string;
    description: string;
    dueOn: string;
    submissions: {
      answer: string;
      revision: number;
      reviewed: boolean;
      feedback: string;
    }[];
  }[];
};
export function FamilyPortal({ student }: { student: boolean }) {
  const [items, setItems] = useState<Child[]>([]),
    [error, setError] = useState(""),
    [reload, setReload] = useState(0),
    [busy, setBusy] = useState(false),
    [loading, setLoading] = useState(true);
  useEffect(() => {
    let live = true;
    setLoading(true);
    api("family")
      .then((r) => live && setItems(r))
      .catch((e) => live && setError(e.message))
      .finally(() => live && setLoading(false));
    return () => {
      live = false;
    };
  }, [reload]);
  const statuses: Record<string, string> = {
    PRESENT: "Keldi",
    ABSENT: "Kelmadi",
    LATE: "Kechikdi",
    EXCUSED: "Sababli",
  };
  return (
    <Box sx={{ mt: 3 }}>
      <Button
        onClick={() => {
          setError("");
          setReload((n) => n + 1);
        }}
      >
        Ma’lumotlarni yangilash
      </Button>
      {error && <Alert severity="error">{error}</Alert>}
      {loading ? (
        <Typography>Yuklanmoqda…</Typography>
      ) : (
        !items.length &&
        !error && (
          <Alert severity="info">
            Maktab hali o‘quvchi ma’lumotlarini akkauntingizga bog‘lamagan.
          </Alert>
        )
      )}
      {items.map((c) => (
        <Paper key={c.student.id} variant="outlined" sx={{ p: 3, my: 2 }}>
          <Typography variant="h5">
            {c.student.fullName} · {c.student.code}
          </Typography>
          <Typography variant="h6" sx={{ mt: 2 }}>
            Natijalar
          </Typography>
          {c.summary.map((s) => (
            <Typography key={s.yearId + s.subject}>
              {s.subject}:{" "}
              {s.quarters
                .map((v, i) => `${i + 1}-chorak ${v ?? "—"}`)
                .join(" · ")}{" "}
              · Yillik {s.annual ?? "—"}
            </Typography>
          ))}
          {c.grades.map((g) => (
            <Typography key={g.id}>
              {g.heldOn.slice(0, 10)} · {g.subject} · {g.title}: {g.score}
            </Typography>
          ))}
          <Typography variant="h6" sx={{ mt: 2 }}>
            Davomat — oxirgi 100 yozuv
          </Typography>
          {c.attendance.map((a, i) => (
            <Typography key={i}>
              {a.lessonDate.slice(0, 10)} · {a.slot.assignment.subject.name}:{" "}
              {statuses[a.status]}
            </Typography>
          ))}
          <Typography variant="h6" sx={{ mt: 2 }}>
            Uy vazifalari
          </Typography>
          {c.homework.map((h) => {
            const s = h.submissions[0];
            return (
              <Box key={h.id} sx={{ my: 2, p: 2, bgcolor: "#f4f6fa" }}>
                <Typography fontWeight={700}>
                  {h.title} · {h.dueOn.slice(0, 10)}
                </Typography>
                <Typography sx={{ whiteSpace: "pre-wrap" }}>
                  {h.description}
                </Typography>
                {s && (
                  <Alert severity={s.reviewed ? "success" : "info"}>
                    {s.reviewed ? "Tekshirildi" : "Topshirildi"}
                    {s.feedback ? ": " + s.feedback : ""}
                  </Alert>
                )}
                {student && !s?.reviewed ? (
                  <Box
                    component="form"
                    key={String(s?.revision)}
                    onSubmit={async (e) => {
                      e.preventDefault();
                      const answer = new FormData(e.currentTarget).get(
                        "answer",
                      );
                      setBusy(true);
                      setError("");
                      try {
                        await post("family/submit", {
                          homeworkId: h.id,
                          answer,
                          revision: s?.revision ?? 0,
                        });
                        setReload((n) => n + 1);
                      } catch (e) {
                        setError(e instanceof Error ? e.message : "Xato");
                      } finally {
                        setBusy(false);
                      }
                    }}
                  >
                    <TextField
                      fullWidth
                      multiline
                      name="answer"
                      label="Javob"
                      defaultValue={s?.answer || ""}
                      required
                      slotProps={{ htmlInput: { maxLength: 5000 } }}
                      sx={{ mt: 2 }}
                    />
                    <Button type="submit" disabled={busy}>
                      Javobni yuborish
                    </Button>
                  </Box>
                ) : (
                  s && <Typography>Javob: {s.answer}</Typography>
                )}
              </Box>
            );
          })}
        </Paper>
      ))}
    </Box>
  );
}
type Link = { id: string; kind: string; user: { name: string; phone: string } };
export function FamilyLinks({ studentId }: { studentId: string }) {
  const [links, setLinks] = useState<Link[]>([]),
    [reload, setReload] = useState(0),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  useEffect(() => {
    let live = true;
    api("family/links?studentId=" + encodeURIComponent(studentId))
      .then((r) => live && setLinks(r))
      .catch((e) => live && setError(e.message));
    return () => {
      live = false;
    };
  }, [studentId, reload]);
  async function save(path: string, body: unknown) {
    setBusy(true);
    setError("");
    try {
      await post("family/" + path, body);
      setReload((n) => n + 1);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Xato");
    } finally {
      setBusy(false);
    }
  }
  return (
    <Box sx={{ mt: 3 }}>
      <Typography variant="h6">
        Ota-ona / o‘quvchi akkauntini bog‘lash
      </Typography>
      <Alert severity="info">
        Shaxs va ota-onalik vakolatini maktab hujjatlari bilan tekshiring. Faqat
        tasdiqlangan akkaunt bog‘lanadi.
      </Alert>
      {error && <Alert severity="error">{error}</Alert>}
      <Box
        component="form"
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          void save("link", {
            studentId,
            phone: f.get("phone"),
            reason: f.get("reason"),
          });
        }}
      >
        <Stack spacing={1} sx={{ my: 2 }}>
          <TextField
            name="phone"
            label="Akkaunt telefoni"
            placeholder="+998901234567"
            required
          />
          <TextField
            name="reason"
            label="Tekshirish asosi"
            required
            slotProps={{ htmlInput: { minLength: 5, maxLength: 500 } }}
          />
          <Button type="submit" disabled={busy}>
            Bog‘lash
          </Button>
        </Stack>
      </Box>
      {links.map((l) => (
        <Box
          component="form"
          key={l.id}
          onSubmit={(e) => {
            e.preventDefault();
            void save("unlink", {
              id: l.id,
              reason: new FormData(e.currentTarget).get("reason"),
            });
          }}
        >
          <Typography>
            {l.user.name} · {l.user.phone} ·{" "}
            {l.kind === "PARENT" ? "Ota-ona" : "O‘quvchi"}
          </Typography>
          <TextField
            name="reason"
            label="Bog‘lanishni uzish sababi"
            required
            slotProps={{ htmlInput: { minLength: 5, maxLength: 500 } }}
          />
          <Button type="submit" color="error" disabled={busy}>
            Bog‘lanishni uzish
          </Button>
        </Box>
      ))}
    </Box>
  );
}
