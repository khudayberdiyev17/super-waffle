import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Box, Button, IconButton, Stack, TextField, ToggleButton, ToggleButtonGroup, Tooltip, Typography } from "@mui/material";
import TuneRounded from "@mui/icons-material/TuneRounded";
import AddRounded from "@mui/icons-material/AddRounded";
import DeleteOutlineRounded from "@mui/icons-material/DeleteOutlineRounded";
import ChecklistRounded from "@mui/icons-material/ChecklistRounded";
import GroupsOutlined from "@mui/icons-material/GroupsOutlined";
import WarningAmberRounded from "@mui/icons-material/WarningAmberRounded";
import ScheduleRounded from "@mui/icons-material/ScheduleRounded";
import { post } from "../api";
import { PageHeader, StatCard, uzDate } from "../ui";
import { ColorDot, DataTable, FormDialog, SearchField, SelectField, Toolbar, YearSelect, pct, qs, scoreTint, useAction, useDebounced, useLoad, useSetup } from "../kit";
import { tints, tokens } from "../theme";

type Overview = {
  items: { assignmentId: string; name: string; subject: { id: string; name: string; color: string }; teacher: string; topics: number; students: number; lastEntry: string | null; average: number | null; below70: number }[];
  summary: { groups: number; subjects: number; average: number | null; below70: number; stale: number };
};
export function ChecklistPage() {
  const setup = useSetup();
  const nav = useNavigate();
  const [q, setQ] = useState("");
  const [items, setItems] = useState(false);
  const dq = useDebounced(q);
  const { data, loading, error, reload } = useLoad<Overview>(setup.yearId ? `journal/checklist/overview${qs({ yearId: setup.yearId, q: dq })}` : null);
  const s = data?.summary;
  return (
    <Box>
      <PageHeader
        title="Cheklist"
        actions={<Button variant="contained" startIcon={<TuneRounded />} onClick={() => setItems(true)}>Bandlarni sozlash</Button>}
      />
      <Box sx={{ display: "grid", gap: 2, gridTemplateColumns: { xs: "1fr 1fr", md: "repeat(4, 1fr)" }, mb: 2 }}>
        <StatCard icon={<GroupsOutlined />} label="Guruhlar" value={s?.groups ?? 0} hint={`${s?.subjects ?? 0} fan`} loading={loading && !data} />
        <StatCard icon={<ChecklistRounded />} tint="green" label="O‘rtacha natija" value={pct(s?.average)} loading={loading && !data} />
        <StatCard icon={<WarningAmberRounded />} tint="red" label="70% dan past o‘quvchilar" value={s?.below70 ?? 0} loading={loading && !data} />
        <StatCard icon={<ScheduleRounded />} tint="orange" label="7 kundan beri to‘ldirilmagan" value={s?.stale ?? 0} loading={loading && !data} />
      </Box>
      <Toolbar actions={<YearSelect years={setup.years} value={setup.yearId} onChange={setup.setYearId} />}>
        <SearchField value={q} onChange={setQ} placeholder="Sinf, fan yoki o‘qituvchi" />
      </Toolbar>
      <DataTable
        rows={data?.items}
        loading={loading}
        error={error}
        rowKey={(r) => r.assignmentId}
        onRowClick={(r) => nav(`/portal/jurnal/${r.assignmentId}`)}
        empty="Cheklist yuritilayotgan guruh yo‘q"
        emptyHint="Avval fan uchun cheklist bandlarini sozlang."
        columns={[
          { key: "n", label: "Guruh", render: (r) => <Stack direction="row" gap={1} alignItems="center"><ColorDot color={r.subject.color} /><Typography fontWeight={600}>{r.name}</Typography></Stack> },
          { key: "t", label: "O‘qituvchi", render: (r) => r.teacher },
          { key: "to", label: "Mavzular", align: "right", render: (r) => r.topics },
          { key: "s", label: "O‘quvchilar", align: "right", render: (r) => r.students },
          { key: "a", label: "O‘rtacha", align: "right", render: (r) => <Box component="b" sx={{ color: r.average === null ? tokens.muted : tints[scoreTint(r.average)].fg }}>{pct(r.average)}</Box> },
          { key: "b", label: "<70%", align: "right", render: (r) => <Box component="span" sx={{ color: r.below70 ? tokens.danger : undefined }}>{r.below70}</Box> },
          { key: "l", label: "Oxirgi kiritish", render: (r) => (r.lastEntry ? uzDate(r.lastEntry) : <Typography variant="body2" color="warning.main">kiritilmagan</Typography>) },
        ]}
      />
      <ItemsDialog open={items} onClose={() => setItems(false)} onSaved={() => void reload()} />
    </Box>
  );
}

type SubjectItems = { id: string; name: string; color: string; checklistItems: { id: string; band: string; code: string; name: string; description: string }[] };
type Row = { code: string; name: string; description: string };
function ItemsDialog({ open, onClose, onSaved }: { open: boolean; onClose: () => void; onSaved: () => void }) {
  const { data, reload } = useLoad<SubjectItems[]>(open ? "journal/checklist/items" : null);
  const [subjectId, setSubjectId] = useState("");
  const [band, setBand] = useState("SECONDARY");
  const [rows, setRows] = useState<Row[]>([]);
  const act = useAction();
  const subject = data?.find((s) => s.id === (subjectId || data[0]?.id));
  useEffect(() => {
    setRows((subject?.checklistItems ?? []).filter((i) => i.band === band).map((i) => ({ code: i.code, name: i.name, description: i.description })));
    act.setError("");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [subject, band]);
  const set = (i: number, patch: Partial<Row>) => setRows(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const save = async () => {
    if (!subject) return;
    if (rows.some((r) => !r.code.trim() || !r.name.trim())) return act.setError("Har bir bandga kod va nom kiriting");
    if (await act.run(() => post("journal/checklist/items", { subjectId: subject.id, band, items: rows }), "Cheklist bandlari saqlandi")) {
      void reload();
      onSaved();
    }
  };
  return (
    <FormDialog open={open} title="Cheklist bandlari" subtitle="O‘zgartirilganda baho qo‘yilgan eski bandlar tarixda saqlanadi; yangi bandlar keyingi mavzulardan qo‘llanadi." maxWidth="md" onClose={onClose} onSubmit={save} busy={act.busy} error={act.error}>
      <Stack direction={{ xs: "column", sm: "row" }} gap={2} alignItems={{ sm: "center" }}>
        <SelectField label="Fan" value={subject?.id ?? ""} onChange={setSubjectId} options={(data ?? []).map((s) => ({ value: s.id, label: s.name }))} sx={{ minWidth: 220 }} />
        <ToggleButtonGroup exclusive size="small" value={band} onChange={(_, v) => v && setBand(v)}>
          <ToggleButton value="PRIMARY">1–4-sinflar</ToggleButton>
          <ToggleButton value="SECONDARY">5–11-sinflar</ToggleButton>
        </ToggleButtonGroup>
      </Stack>
      {rows.map((r, i) => (
        <Stack key={i} direction={{ xs: "column", sm: "row" }} gap={1.5} alignItems={{ sm: "flex-start" }}>
          <TextField size="small" label="Kod" value={r.code} onChange={(e) => set(i, { code: e.target.value.toUpperCase().slice(0, 4) })} sx={{ width: 90 }} />
          <TextField size="small" label="Nomi" value={r.name} onChange={(e) => set(i, { name: e.target.value })} sx={{ flex: 1 }} slotProps={{ htmlInput: { maxLength: 80 } }} />
          <TextField size="small" label="Tavsif" value={r.description} onChange={(e) => set(i, { description: e.target.value })} sx={{ flex: 2 }} slotProps={{ htmlInput: { maxLength: 300 } }} />
          <Tooltip title="O‘chirish"><IconButton aria-label="Bandni o‘chirish" onClick={() => setRows(rows.filter((_, j) => j !== i))}><DeleteOutlineRounded /></IconButton></Tooltip>
        </Stack>
      ))}
      {!rows.length && <Typography color="text.secondary">Bu fan va sinflar oralig‘i uchun band yo‘q.</Typography>}
      <Box>
        <Button startIcon={<AddRounded />} disabled={rows.length >= 4} onClick={() => setRows([...rows, { code: `B${rows.length + 1}`, name: "", description: "" }])}>Band qo‘shish</Button>
        <Typography variant="caption" color="text.secondary" sx={{ ml: 1 }}>Ko‘pi bilan 4 ta band. Masalan: Tinglash, O‘qish, Yozish, Gapirish.</Typography>
      </Box>
    </FormDialog>
  );
}
