import { useState } from "react";
import type { FormEvent } from "react";
import {
  Alert,
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  MenuItem,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import { FamilyLinks } from "./FamilyPortal";
import { post } from "./api";
export type RegistryTarget = {
  kind: "student" | "class" | "subject";
  id: string;
  name: string;
  enrollmentId?: string;
};
export function RegistryActions({
  target,
  onClose,
  onSaved,
  classId,
  classes,
  yearStart,
  importing = false,
}: {
  target: RegistryTarget | null;
  onClose: () => void;
  onSaved: () => void;
  classId: string;
  classes: { id: string; name: string }[];
  yearStart: string;
  importing?: boolean;
}) {
  const [mode, setMode] = useState("edit"),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [preview, setPreview] = useState<{
      planned: number;
      skipped: number;
      errors: string[];
    } | null>(null);
  const [csv, setCsv] = useState(""),
    [start, setStart] = useState(yearStart.slice(0, 10));
  function parseCSV(input: string) {
    const rows: string[][] = [];
    let row: string[] = [],
      cell = "",
      quoted = false;
    const source = input.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n");
    for (let i = 0; i < source.length; i++) {
      const c = source[i];
      if (c === '"') {
        if (quoted && source[i + 1] === '"') {
          cell += '"';
          i++;
        } else quoted = !quoted;
      } else if (!quoted && (c === "," || c === "\n")) {
        row.push(cell);
        cell = "";
        if (c === "\n") {
          if (row.some((v) => v.trim())) rows.push(row);
          row = [];
        }
      } else cell += c;
    }
    if (quoted) throw Error("CSV qo‘shtirnoqlari yopilmagan");
    row.push(cell);
    if (row.some((v) => v.trim())) rows.push(row);
    if (rows[0]?.join(",").trim() !== "code,fullName")
      throw Error("CSV sarlavhasi: code,fullName");
    return rows.slice(1).map((r, i) => {
      if (r.length !== 2) throw Error(`${i + 2}-qatorda 2 ustun bo‘lsin`);
      return { code: r[0], fullName: r[1] };
    });
  }
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const f = new FormData(e.currentTarget);
    try {
      if (importing) {
        const result = await post("registry/import", {
          classId,
          startsOn: start,
          rows: parseCSV(csv),
          commit: !!preview && !preview.errors.length,
        });
        setPreview(result);
        if (result.committed) {
          onSaved();
          onClose();
        }
        return;
      }
      await post(
        "registry/" + mode,
        mode === "edit"
          ? {
              kind: target!.kind,
              id: target!.id,
              name: f.get("name"),
              previousName: target!.name,
              reason: f.get("reason"),
            }
          : {
              enrollmentId: target!.enrollmentId,
              classId: f.get("classId"),
              startsOn: f.get("startsOn"),
              reason: f.get("reason"),
            },
      );
      onSaved();
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Xato");
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog open onClose={() => !busy && onClose()} fullWidth maxWidth="sm">
      <Box component="form" onSubmit={save}>
        <DialogTitle>{importing ? "CSV import" : target?.name}</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ pt: 1 }}>
            {error && <Alert severity="error">{error}</Alert>}
            {importing ? (
              <>
                <Typography>
                  UTF-8 CSV: code,fullName. Bir importda 200 tagacha. Mavjud
                  kodning ismi mos bo‘lishi kerak.
                </Typography>
                <Button component="label">
                  CSV fayl tanlash
                  <input
                    hidden
                    type="file"
                    accept=".csv,text/csv"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      if (file.size > 100000) {
                        setError("Fayl 100 KB dan oshmasin");
                        return;
                      }
                      setCsv(await file.text());
                      setPreview(null);
                    }}
                  />
                </Button>
                <TextField
                  multiline
                  minRows={5}
                  label="CSV ma’lumoti"
                  value={csv}
                  onChange={(e) => {
                    setCsv(e.target.value);
                    setPreview(null);
                  }}
                  required
                />
                <TextField
                  type="date"
                  label="Sinfga kirish sanasi"
                  value={start}
                  onChange={(e) => {
                    setStart(e.target.value);
                    setPreview(null);
                  }}
                  required
                  slotProps={{ inputLabel: { shrink: true } }}
                />
                {preview && (
                  <Alert severity={preview.errors.length ? "error" : "info"}>
                    Yangi biriktirish: {preview.planned}; mavjud:{" "}
                    {preview.skipped}. {preview.errors.join("; ")}
                  </Alert>
                )}
              </>
            ) : (
              <>
                {target?.enrollmentId && (
                  <TextField
                    select
                    label="Amal"
                    value={mode}
                    onChange={(e) => setMode(e.target.value)}
                  >
                    <MenuItem value="edit">Ismni tahrirlash</MenuItem>
                    <MenuItem value="transfer">Sinf almashtirish</MenuItem>
                  </TextField>
                )}
                {mode === "edit" ? (
                  <TextField
                    name="name"
                    label="Nom / ism"
                    defaultValue={target?.name}
                    required
                  />
                ) : (
                  <>
                    <TextField
                      select
                      name="classId"
                      label="Yangi sinf"
                      defaultValue=""
                      required
                    >
                      {classes
                        .filter((c) => c.id !== classId)
                        .map((c) => (
                          <MenuItem key={c.id} value={c.id}>
                            {c.name}
                          </MenuItem>
                        ))}
                    </TextField>
                    <TextField
                      name="startsOn"
                      type="date"
                      label="Ko‘chirish sanasi"
                      required
                      slotProps={{ inputLabel: { shrink: true } }}
                    />
                    <Alert severity="info">
                      Eski sinf tarixi saqlanadi. Tanlangan sanadan yangi sinfga
                      o‘tadi.
                    </Alert>
                  </>
                )}
                <TextField
                  name="reason"
                  label="O‘zgartirish sababi"
                  required
                  slotProps={{ htmlInput: { minLength: 5, maxLength: 500 } }}
                />
              </>
            )}
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button disabled={busy} onClick={onClose}>
            Bekor qilish
          </Button>
          <Button type="submit" disabled={busy} variant="contained">
            {busy
              ? "Kutilmoqda…"
              : importing
                ? preview && !preview.errors.length
                  ? "Importni tasdiqlash"
                  : "Tekshirish"
                : "Saqlash"}
          </Button>
        </DialogActions>
      </Box>
      {target?.kind === "student" && (
        <DialogContent>
          <FamilyLinks studentId={target.id} />
        </DialogContent>
      )}
    </Dialog>
  );
}
