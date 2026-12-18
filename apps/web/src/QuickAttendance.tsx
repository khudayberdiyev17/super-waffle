/**
 * One-screen attendance for a lesson: every student with four status buttons,
 * "all present" shortcut and a single save that sends only changed rows.
 */
import { useEffect, useMemo, useState } from "react";
import { Alert, Box, Button, Dialog, FormControlLabel, Switch, DialogActions, DialogContent, DialogTitle, LinearProgress, Stack, TextField, ToggleButton, ToggleButtonGroup, Typography, useMediaQuery, useTheme } from "@mui/material";
import DoneAllRounded from "@mui/icons-material/DoneAllRounded";
import { api, post } from "./api";
import { EmptyState, NameAvatar, StatusPill } from "./ui";
import { tints, tokens, type Tint } from "./theme";
import { lessonNotStarted } from "./kit";

type Status = "PRESENT" | "ABSENT" | "LATE" | "EXCUSED";
type Row = { id: string; studentId: string; code: string; name: string; conductSaved: number | null; conduct: number | null; saved: Status | ""; status: Status | ""; savedNote: string; note: string; revision: number };
const OPTIONS: { value: Status; label: string; tint: Tint }[] = [
  { value: "PRESENT", label: "Keldi", tint: "green" },
  { value: "LATE", label: "Kechikdi", tint: "orange" },
  { value: "ABSENT", label: "Kelmadi", tint: "red" },
  { value: "EXCUSED", label: "Sababli", tint: "violet" },
];
/** Optional behaviour mark for the lesson: 5 a’lo, 4 yaxshi, 3 qoniqarli, 2 qoniqarsiz. */
const CONDUCT: { value: number; label: string; tint: Tint }[] = [
  { value: 5, label: "A’lo", tint: "green" },
  { value: 4, label: "Yaxshi", tint: "blue" },
  { value: 3, label: "Qoniqarli", tint: "orange" },
  { value: 2, label: "Yomon", tint: "red" },
];
const conductChanged = (r: Row) => r.conduct !== r.conductSaved;
const changed = (r: Row) => !!r.status && (r.status !== r.saved || r.note.trim() !== r.savedNote);
/** A note is required for "excused" and for any correction of a saved mark. */
const needsNote = (r: Row) => changed(r) && (r.status === "EXCUSED" || r.revision > 0);
const noteOk = (r: Row) => !needsNote(r) || r.note.trim().length >= 5;

export function AttendanceDialog({ open, slotId, date, startMinute, title, subtitle, onClose }: { open: boolean; slotId: string; date: string; startMinute?: number; title: string; subtitle?: string; onClose: (saved: boolean) => void }) {
  const [rows, setRows] = useState<Row[]>([]);
  const [active, setActive] = useState(true);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [showConduct, setShowConduct] = useState(false);
  const future = lessonNotStarted(date, startMinute);
  const phone = useMediaQuery(useTheme().breakpoints.down("sm"));

  useEffect(() => {
    if (!open || !slotId) return;
    let live = true;
    setLoading(true);
    setError("");
    setRows([]);
    const q = `slotId=${encodeURIComponent(slotId)}&date=${date}`;
    Promise.all([api(`attendance?${q}`), api(`grades/conduct?${q}`).catch(() => ({ items: [] }))])
      .then(([d, c]: [{ active: boolean; items: { id: string; student: { id: string; code: string; fullName: string }; attendance: { status: Status; note: string; revision: number }[] }[] }, { items: { studentId: string; mark: number }[] }]) => {
        if (!live) return;
        setActive(d.active);
        const conduct = new Map(c.items.map((x) => [x.studentId, x.mark]));
        setShowConduct(conduct.size > 0);
        setRows(
          d.items.map((i) => {
            const a = i.attendance[0];
            const cm = conduct.get(i.student.id) ?? null;
            return { id: i.id, studentId: i.student.id, code: i.student.code, name: i.student.fullName, conductSaved: cm, conduct: cm, saved: a?.status ?? "", status: a?.status ?? "", savedNote: a?.note ?? "", note: a?.note ?? "", revision: a?.revision ?? 0 };
          }),
        );
      })
      .catch((e) => live && setError(e.message))
      .finally(() => live && setLoading(false));
    return () => {
      live = false;
    };
  }, [open, slotId, date]);

  const edits = rows.filter(changed);
  const conductEdits = rows.filter(conductChanged);
  const invalid = edits.filter((r) => !noteOk(r));
  const counts = useMemo(() => Object.fromEntries([...OPTIONS.map((o) => [o.value, rows.filter((r) => r.status === o.value).length]), ["", rows.filter((r) => !r.status).length]]), [rows]);
  const readOnly = !active || future || busy;
  const set = (id: string, patch: Partial<Row>) => setRows((list) => list.map((r) => (r.id === id ? { ...r, ...patch } : r)));

  async function save() {
    setBusy(true);
    setError("");
    try {
      if (edits.length) await post("attendance/bulk", { slotId, date, items: edits.map((r) => ({ enrollmentId: r.id, status: r.status, note: r.note.trim(), revision: r.revision })) });
      if (conductEdits.length) await post("grades/conduct", { slotId, date, items: conductEdits.map((r) => ({ studentId: r.studentId, mark: r.conduct })) });
      onClose(true);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onClose={() => !busy && onClose(false)} fullWidth fullScreen={phone} maxWidth="md" scroll="paper">
      <DialogTitle sx={{ pb: 1 }}>
        {title}
        {subtitle && <Typography variant="body2" color="text.secondary">{subtitle}</Typography>}
        {!!rows.length && (
          <Stack direction="row" gap={0.75} flexWrap="wrap" sx={{ mt: 1.5 }} alignItems="center">
            {OPTIONS.map((o) => <StatusPill key={o.value} label={`${o.label}: ${counts[o.value]}`} tint={o.tint} />)}
            <StatusPill label={`Belgilanmagan: ${counts[""]}`} tint="slate" />
            <Box sx={{ flex: 1 }} />
            <FormControlLabel control={<Switch size="small" checked={showConduct} onChange={(e) => setShowConduct(e.target.checked)} />} label={<Typography variant="body2">Xulq bahosi</Typography>} sx={{ mr: 0 }} />
            <Button size="small" startIcon={<DoneAllRounded />} disabled={readOnly || !counts[""]} onClick={() => setRows((list) => list.map((r) => (r.status ? r : { ...r, status: "PRESENT" })))}>
              Qolganlar keldi
            </Button>
          </Stack>
        )}
      </DialogTitle>
      <DialogContent dividers sx={{ p: 0 }}>
        {(loading || busy) && <LinearProgress />}
        {error && <Alert severity="error" sx={{ m: 2 }}>{error}</Alert>}
        {future && <Alert severity="info" sx={{ m: 2 }}>Dars hali boshlanmagan: davomat dars boshlanganda ochiladi.</Alert>}
        {!active && <Alert severity="info" sx={{ m: 2 }}>Dars bekor qilingan. Faqat ko‘rish mumkin.</Alert>}
        {!loading && !error && !rows.length && <EmptyState compact title="O‘quvchi biriktirilmagan" />}
        {rows.map((r, i) => (
          <Box key={r.id} sx={{ px: { xs: 2, sm: 3 }, py: 1.5, borderTop: i ? `1px solid ${tokens.border}` : 0, bgcolor: changed(r) ? tokens.primarySoft : undefined }}>
            <Stack direction={{ xs: "column", sm: "row" }} gap={{ xs: 1, sm: 2 }} alignItems={{ sm: "center" }}>
              <Stack direction="row" gap={1.25} alignItems="center" sx={{ flex: 1, minWidth: 0 }}>
                <Typography variant="caption" color="text.secondary" sx={{ width: 20, textAlign: "right", fontVariantNumeric: "tabular-nums" }}>{i + 1}</Typography>
                <NameAvatar name={r.name} size={32} />
                <Box sx={{ minWidth: 0 }}>
                  <Typography fontWeight={600} noWrap>{r.name}</Typography>
                  <Typography variant="caption" color="text.secondary">{r.code}{r.revision > 0 && r.saved ? " · saqlangan" : ""}</Typography>
                </Box>
              </Stack>
              <ToggleButtonGroup exclusive size="small" value={r.status || null} disabled={readOnly} onChange={(_, v: Status | null) => v && set(r.id, { status: v })} aria-label={`${r.name} davomati`} fullWidth={phone} sx={{ width: { xs: "100%", sm: "auto" } }}>
                {OPTIONS.map((o) => (
                  <ToggleButton
                    key={o.value}
                    value={o.value}
                    sx={{
                      px: { xs: 0.5, sm: 1.5 },
                      flex: { xs: 1, sm: "none" },
                      minHeight: 40,
                      textTransform: "none",
                      fontWeight: 600,
                      "&.Mui-selected, &.Mui-selected:hover": { bgcolor: tints[o.tint].bg, color: tints[o.tint].fg, borderColor: tints[o.tint].fg },
                    }}
                  >
                    {o.label}
                  </ToggleButton>
                ))}
              </ToggleButtonGroup>
            </Stack>
            {showConduct && (
              <Stack direction="row" alignItems="center" gap={1} sx={{ mt: 1, pl: { sm: 7.5 } }}>
                <Typography variant="caption" color="text.secondary" sx={{ width: 40 }}>Xulq</Typography>
                <ToggleButtonGroup
                  exclusive
                  size="small"
                  value={r.conduct}
                  disabled={readOnly || r.status === "ABSENT" || r.status === "EXCUSED"}
                  onChange={(_, v: number | null) => set(r.id, { conduct: v })}
                  aria-label={`${r.name} xulqi`}
                >
                  {CONDUCT.map((o) => (
                    <ToggleButton key={o.value} value={o.value} sx={{ px: 1.25, minHeight: 32, textTransform: "none", fontSize: 13, "&.Mui-selected, &.Mui-selected:hover": { bgcolor: tints[o.tint].bg, color: tints[o.tint].fg, borderColor: tints[o.tint].fg } }}>
                      {o.label}
                    </ToggleButton>
                  ))}
                </ToggleButtonGroup>
              </Stack>
            )}
            {(needsNote(r) || (r.status === "EXCUSED" && r.note)) && (
              <TextField
                size="small"
                fullWidth
                sx={{ mt: 1, pl: { sm: 7.5 } }}
                value={r.note}
                disabled={readOnly}
                onChange={(e) => set(r.id, { note: e.target.value })}
                placeholder={r.revision > 0 ? "Tuzatish sababi (kamida 5 belgi)" : "Sabab (kamida 5 belgi)"}
                error={!noteOk(r) && r.note.length > 0}
                slotProps={{ htmlInput: { maxLength: 500, "aria-label": `${r.name}: izoh` } }}
              />
            )}
          </Box>
        ))}
      </DialogContent>
      <DialogActions sx={{ px: 3, py: 1.5 }}>
        <Typography variant="body2" color={invalid.length ? "error" : "text.secondary"} sx={{ flex: 1 }}>
          {invalid.length ? `${invalid.length} ta o‘quvchiga sabab yozing` : edits.length + conductEdits.length ? `${edits.length + conductEdits.length} ta o‘zgarish saqlanmagan` : rows.length ? "O‘zgarish yo‘q" : ""}
        </Typography>
        <Button onClick={() => onClose(false)} disabled={busy}>Yopish</Button>
        <Button variant="contained" onClick={save} disabled={readOnly || (!edits.length && !conductEdits.length) || !!invalid.length}>Saqlash</Button>
      </DialogActions>
    </Dialog>
  );
}
