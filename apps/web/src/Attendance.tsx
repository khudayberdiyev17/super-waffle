import { useState } from "react";
import {
  Alert,
  Chip,
  Box,
  Button,
  LinearProgress,
  MenuItem,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import { api, post } from "./api";
import { uzDateTime } from "./ui";
type Row = {
  id: string;
  student: { code: string; fullName: string };
  savedStatus: string;
  status: string;
  note: string;
  revision: number;
};
const labels = {
  PRESENT: "Keldi",
  ABSENT: "Kelmadi",
  LATE: "Kechikdi",
  EXCUSED: "Sababli",
};
type HistoryItem = {
  id: string;
  createdAt: string;
  actor: string;
  before: { status: string } | null;
  after: { status: string; note: string; revision: number };
};
export function Attendance({ slotId, initialDate = "" }: { slotId: string; initialDate?: string }) {
  const [history, setHistory] = useState<HistoryItem[]>([]),
    [historyTarget, setHistoryTarget] = useState<Row | null>(null),
    [historyPage, setHistoryPage] = useState(1),
    [historyTotal, setHistoryTotal] = useState(0);
  const [date, setDate] = useState(initialDate),
    [loadedDate, setLoadedDate] = useState(""),
    [rows, setRows] = useState<Row[]>([]),
    [active, setActive] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [message, setMessage] = useState("");
  async function load() {
    setBusy(true);
    setError("");
    setMessage("");
    setRows([]);
    setHistoryTarget(null);
    setHistory([]);
    setLoadedDate("");
    try {
      const data = await api(
        `attendance?slotId=${encodeURIComponent(slotId)}&date=${date}`,
      );
      setRows(
        data.items.map(
          (r: {
            id: string;
            student: Row["student"];
            attendance: { status: string; note: string; revision: number }[];
          }) => ({
            id: r.id,
            student: r.student,
            savedStatus: r.attendance[0]?.status || "",
            ...(r.attendance[0] || { status: "", note: "", revision: 0 }),
          }),
        ),
      );
      setActive(data.active);
      setLoadedDate(date);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function save(row: Row) {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const result = await post("attendance", {
        slotId,
        date: loadedDate,
        enrollmentId: row.id,
        status: row.status,
        note: row.note,
        revision: row.revision,
      });
      setRows((list) =>
        list.map((r) =>
          r.id === row.id ? { ...r, ...result, savedStatus: result.status } : r,
        ),
      );
      setHistoryTarget(null);
      setHistory([]);
      setMessage(`${row.student.fullName}: saqlandi.`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function showHistory(row: Row, page = 1) {
    setBusy(true);
    setError("");
    setHistory([]);
    setHistoryTarget(null);
    try {
      const result = await api(
        `attendance/history?slotId=${encodeURIComponent(slotId)}&date=${loadedDate}&enrollmentId=${encodeURIComponent(row.id)}&page=${page}`,
      );
      setHistory(result.items);
      setHistoryTotal(result.total);
      setHistoryPage(page);
      setHistoryTarget(row);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  function change(id: string, key: "status" | "note", value: string) {
    setRows((list) =>
      list.map((r) => (r.id === id ? { ...r, [key]: value } : r)),
    );
  }
  return (
    <Box>
      <Typography variant="body2" sx={{ mb: 2 }}>
        Darsning aniq sanasini tanlang. Belgilanmagan o‘quvchi avtomatik “keldi”
        hisoblanmaydi.
      </Typography>
      <Stack direction="row" spacing={1}>
        <TextField
          type="date"
          label="Dars sanasi"
          value={date}
          disabled={busy}
          onChange={(e) => setDate(e.target.value)}
          slotProps={{ inputLabel: { shrink: true } }}
        />
        <Button disabled={!date || busy} onClick={load}>
          Ro‘yxatni yuklash
        </Button>
      </Stack>
      {busy && <LinearProgress sx={{ my: 2 }} />}
      {error && (
        <Alert severity="error" sx={{ my: 2 }}>
          {error}
        </Alert>
      )}
      {message && (
        <Alert severity="success" sx={{ my: 2 }}>
          {message}
        </Alert>
      )}
      {loadedDate && (
        <Typography sx={{ my: 2 }}>Davomat sanasi: {loadedDate}</Typography>
      )}
      {loadedDate && (
        <Stack direction="row" gap={1} flexWrap="wrap" sx={{ mb: 2 }}>
          <Chip label={`Jami: ${rows.length}`} />
          {Object.entries({ ...labels, UNMARKED: "Belgilanmagan" }).map(
            ([key, label]) => (
              <Chip
                key={key}
                label={`${label}: ${rows.filter((r) => (r.savedStatus || "UNMARKED") === key).length}`}
              />
            ),
          )}
        </Stack>
      )}
      {historyTarget && (
        <Box sx={{ my: 3, p: 2, bgcolor: "#f4f6fa", borderRadius: 2 }}>
          <Typography fontWeight={700}>
            {historyTarget.student.fullName} — saqlangan o‘zgarishlar
          </Typography>
          {history.map((item) => (
            <Box key={item.id} sx={{ py: 1 }}>
              <Typography variant="body2">
                {uzDateTime(item.createdAt)}{" "}
                · {item.actor}
              </Typography>
              <Typography>
                {item.before
                  ? labels[item.before.status as keyof typeof labels]
                  : "Belgilanmagan"}{" "}
                → {labels[item.after.status as keyof typeof labels]}
              </Typography>
              <Typography sx={{ overflowWrap: "anywhere" }}>
                {item.after.note || "Izohsiz"}
              </Typography>
            </Box>
          ))}
          {history.length === 0 && <Typography>Tarix yo‘q.</Typography>}
          <Stack direction="row">
            <Button
              disabled={busy || historyPage === 1}
              onClick={() => showHistory(historyTarget, historyPage - 1)}
            >
              Oldingi
            </Button>
            <Button
              disabled={busy || historyPage * 20 >= historyTotal}
              onClick={() => showHistory(historyTarget, historyPage + 1)}
            >
              Keyingi
            </Button>
            <Button onClick={() => setHistoryTarget(null)}>Yopish</Button>
          </Stack>
        </Box>
      )}
      {loadedDate && !active && (
        <Alert severity="info">
          Dars bekor qilingan. Faqat ko‘rish mumkin.
        </Alert>
      )}
      {loadedDate && rows.length === 0 && (
        <Typography>O‘quvchi biriktirilmagan.</Typography>
      )}
      <Stack spacing={3} sx={{ mt: 2 }}>
        {rows.map((row) => (
          <Box key={row.id} sx={{ borderBottom: "1px solid #e3e8f0", pb: 2 }}>
            <Typography fontWeight={700}>
              {row.student.fullName} · {row.student.code}
            </Typography>
            <Button disabled={busy} onClick={() => showHistory(row)}>
              O‘zgarishlar tarixi
            </Button>
            <Stack spacing={1} sx={{ mt: 1 }}>
              <TextField
                select
                label="Holat"
                value={row.status}
                disabled={busy || !active}
                onChange={(e) => change(row.id, "status", e.target.value)}
              >
                <MenuItem value="">Belgilanmagan</MenuItem>
                {Object.entries(labels).map(([value, label]) => (
                  <MenuItem key={value} value={value}>
                    {label}
                  </MenuItem>
                ))}
              </TextField>
              <TextField
                label="Izoh"
                value={row.note}
                disabled={busy || !active}
                onChange={(e) => change(row.id, "note", e.target.value)}
                helperText={
                  row.revision > 0
                    ? "Tuzatishda kamida 5 belgili sabab kiriting."
                    : "Sababli holat uchun izoh kerak."
                }
                slotProps={{ htmlInput: { maxLength: 500 } }}
              />
              <Button
                variant="outlined"
                disabled={busy || !active || !row.status}
                onClick={() => save(row)}
              >
                {row.revision ? "Tuzatishni saqlash" : "Saqlash"}
              </Button>
            </Stack>
          </Box>
        ))}
      </Stack>
    </Box>
  );
}
