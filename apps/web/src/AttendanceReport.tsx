import { useState } from "react";
import {
  Alert,
  Button,
  Paper,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import { api } from "./api";
type Row = {
  id: string;
  code: string;
  fullName: string;
  PRESENT: number;
  ABSENT: number;
  LATE: number;
  EXCUSED: number;
  total: number;
};
export function AttendanceReport({ classId }: { classId: string }) {
  const [month, setMonth] = useState(""),
    [data, setData] = useState<{
      month: string;
      items: Row[];
      total: number;
    } | null>(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  async function load() {
    setBusy(true);
    setError("");
    setData(null);
    try {
      setData(
        await api(
          `attendance-report?classId=${encodeURIComponent(classId)}&month=${month}`,
        ),
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Xato");
    } finally {
      setBusy(false);
    }
  }
  function csv() {
    if (!data) return;
    const cell = (v: unknown) =>
      '"' +
      String(v)
        .replace(/^[=+@\-\t\r]/, "'$&")
        .replace(/"/g, '""') +
      '"';
    const rows = [
      ["Kod", "Ism", "Keldi", "Kelmadi", "Kechikdi", "Sababli", "Jami"],
      ...data.items.map((r) => [
        r.code,
        r.fullName,
        r.PRESENT,
        r.ABSENT,
        r.LATE,
        r.EXCUSED,
        r.total,
      ]),
    ];
    const url = URL.createObjectURL(
      new Blob(
        ["\uFEFF" + rows.map((r) => r.map(cell).join(",")).join("\r\n")],
        { type: "text/csv;charset=utf-8" },
      ),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = `davomat-${data.month}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }
  return (
    <Paper variant="outlined" sx={{ p: 3 }}>
      <Typography variant="h6">Oylik davomat hisoboti</Typography>
      <Typography color="text.secondary">
        Faqat saqlangan dars davomatlari sanaladi. Belgilanmagan darslar va
        kelish foizi hisoblanmaydi.
      </Typography>
      <Stack direction="row" spacing={1} sx={{ my: 2 }}>
        <TextField
          type="month"
          label="Oy"
          value={month}
          onChange={(e) => {
            setMonth(e.target.value);
            setData(null);
          }}
          slotProps={{ inputLabel: { shrink: true } }}
        />
        <Button disabled={!month || !classId || busy} onClick={load}>
          Hisobotni olish
        </Button>
      </Stack>
      {error && <Alert severity="error">{error}</Alert>}
      {data && (
        <>
          <Typography>
            {data.month} · {data.total} saqlangan belgi
          </Typography>
          <Button onClick={csv}>CSV eksport</Button>
          {data.items.map((r) => (
            <Typography key={r.id} sx={{ py: 1 }}>
              {r.fullName} ({r.code}) — Keldi: {r.PRESENT}, kelmadi: {r.ABSENT},
              kechikdi: {r.LATE}, sababli: {r.EXCUSED}
            </Typography>
          ))}
          {!data.items.length && (
            <Typography>Saqlangan davomat yo‘q.</Typography>
          )}
        </>
      )}
    </Paper>
  );
}
