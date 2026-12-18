import { useEffect, useState } from "react";
import { Alert, Box, Button, IconButton, Menu, MenuItem, Paper, Stack, TextField, ToggleButton, ToggleButtonGroup, Tooltip, Typography } from "@mui/material";
import AddRounded from "@mui/icons-material/AddRounded";
import MoreVertRounded from "@mui/icons-material/MoreVertRounded";
import UndoRounded from "@mui/icons-material/UndoRounded";
import RequestQuoteOutlined from "@mui/icons-material/RequestQuoteOutlined";
import TaskAltOutlined from "@mui/icons-material/TaskAltOutlined";
import HourglassBottomOutlined from "@mui/icons-material/HourglassBottomOutlined";
import ErrorOutlineOutlined from "@mui/icons-material/ErrorOutlineOutlined";
import EmojiEventsOutlined from "@mui/icons-material/EmojiEventsOutlined";
import GavelOutlined from "@mui/icons-material/GavelOutlined";
import { post } from "../api";
import { DataTable, FormDialog, SelectField, Toolbar, todayIso, toast, useAction, useLoad, type Column } from "../kit";
import { NameAvatar, PageHeader, StatCard, StatusPill, uzDateTime } from "../ui";
import { tokens } from "../theme";
import { Amount, MoneyField, MonthStepper, ROLE_LABEL, monthName, num, short, som, thisMonthKey, useAccounts } from "./Finance";

type Rule = { type: "FIXED" | "PER_LESSON"; amount: number } | null;
type PayRow = {
  user: { id: string; name: string; role: string; phone: string | null; active: boolean };
  rule: Rule;
  lessons: number;
  base: number;
  bonus: number;
  penalty: number;
  total: number;
  paid: number;
  remaining: number;
};
type Sheet = { month: string; rows: PayRow[]; totals: { base: number; bonus: number; penalty: number; total: number; paid: number; remaining: number }; noRule: number };

/** Month kept in the session so Ish haqi and Bonus va jarima stay in step. */
function useFinanceMonth() {
  const [m, setM] = useState(() => sessionStorage.getItem("edunis.finMonth") || thisMonthKey());
  return [m, (v: string) => (sessionStorage.setItem("edunis.finMonth", v), setM(v))] as const;
}

/* ───────────── Ish haqi ───────────── */
export function PayrollPage() {
  const [month, setMonth] = useFinanceMonth();
  const { data, loading, error, reload } = useLoad<Sheet>(`finance/payroll?month=${month}`);
  const [filter, setFilter] = useState<"all" | "due" | "norule">("all");
  const [rule, setRule] = useState<PayRow | null>(null);
  const [pay, setPay] = useState<PayRow | null>(null);
  const [adj, setAdj] = useState<{ row: PayRow; kind: "BONUS" | "PENALTY" } | null>(null);
  const [menu, setMenu] = useState<{ el: HTMLElement; r: PayRow } | null>(null);
  const rows = (data?.rows ?? []).filter((r) => (filter === "due" ? r.remaining > 0 : filter === "norule" ? !r.rule : true));
  const t = data?.totals;
  const cols: Column<PayRow>[] = [
    {
      key: "who",
      label: "Xodim",
      render: (r) => (
        <Stack direction="row" gap={1.25} alignItems="center">
          <NameAvatar name={r.user.name} size={30} />
          <Box sx={{ minWidth: 0 }}>
            <Typography sx={{ fontWeight: 600 }} noWrap>
              {r.user.name}
            </Typography>
            <Typography variant="caption" color="text.secondary" component="div">
              {ROLE_LABEL[r.user.role] ?? r.user.role}
              {!r.user.active ? " · nofaol" : ""}
              {" · "}
              {!r.rule ? (
                <Box component="button" type="button" onClick={() => setRule(r)} sx={{ all: "unset", cursor: "pointer", color: tokens.warning, fontWeight: 600, "&:hover, &:focus-visible": { textDecoration: "underline" } }}>
                  maosh belgilanmagan
                </Box>
              ) : r.rule.type === "FIXED" ? (
                "oylik maosh"
              ) : (
                `${num(r.rule.amount)} × ${r.lessons} dars`
              )}
            </Typography>
          </Box>
        </Stack>
      ),
    },
    { key: "base", label: "Asosiy", align: "right", render: (r) => <Amount value={r.base} /> },
    {
      key: "adj",
      label: "Bonus / jarima",
      align: "right",
      render: (r) =>
        r.bonus || r.penalty ? (
          <Stack alignItems="flex-end">
            {!!r.bonus && <Amount value={r.bonus} kind="INCOME" />}
            {!!r.penalty && <Amount value={r.penalty} kind="EXPENSE" />}
          </Stack>
        ) : (
          <Typography color="text.secondary">—</Typography>
        ),
    },
    { key: "total", label: "Hisoblandi", align: "right", render: (r) => <Amount value={r.total} strong /> },
    { key: "paid", label: "To‘landi", align: "right", render: (r) => <Amount value={r.paid} /> },
    {
      key: "rem",
      label: "Qoldiq",
      align: "right",
      render: (r) => (r.total > 0 && r.remaining <= 0 ? <StatusPill label="To‘langan" tint="green" /> : r.remaining > 0 ? <Amount value={r.remaining} kind="DEBT" /> : <Typography color="text.secondary">—</Typography>),
    },
    {
      key: "act",
      label: "",
      width: 132,
      align: "right",
      render: (r) => (
        <Stack direction="row" gap={0.5} justifyContent="flex-end">
          <Button size="small" variant={r.remaining > 0 ? "contained" : "text"} disabled={r.remaining <= 0} onClick={() => setPay(r)}>
            To‘lash
          </Button>
          <IconButton size="small" aria-label={`${r.user.name}: boshqa amallar`} onClick={(e) => setMenu({ el: e.currentTarget, r })}>
            <MoreVertRounded fontSize="small" />
          </IconButton>
        </Stack>
      ),
    },
  ];
  return (
    <Box>
      <PageHeader title="Ish haqi" actions={<MonthStepper value={month} onChange={setMonth} />} />
      <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr 1fr", lg: "repeat(4, 1fr)" }, gap: 2, mb: 3 }}>
        <StatCard icon={<RequestQuoteOutlined />} label="Hisoblangan" value={t ? short(t.total) : "—"} hint={t ? `Bonus +${num(t.bonus)} · jarima −${num(t.penalty)}` : undefined} loading={loading && !data} />
        <StatCard icon={<TaskAltOutlined />} label="To‘langan" value={t ? short(t.paid) : "—"} tint="green" loading={loading && !data} />
        <StatCard icon={<HourglassBottomOutlined />} label="To‘lanishi kerak" value={t ? short(Math.max(0, t.remaining)) : "—"} tint="orange" loading={loading && !data} onClick={() => setFilter("due")} />
        <StatCard icon={<ErrorOutlineOutlined />} label="Maosh belgilanmagan" value={data?.noRule ?? "—"} hint="Ular uchun summa hisoblanmaydi" tint="red" loading={loading && !data} onClick={() => setFilter("norule")} />
      </Box>
      <Toolbar>
        <ToggleButtonGroup exclusive size="small" value={filter} onChange={(_, v) => v && setFilter(v)}>
          <ToggleButton value="all">Barchasi</ToggleButton>
          <ToggleButton value="due">To‘lanmagan</ToggleButton>
          <ToggleButton value="norule">Maoshsiz</ToggleButton>
        </ToggleButtonGroup>
      </Toolbar>
      <DataTable columns={cols} rows={data ? rows : null} loading={loading} error={error} rowKey={(r) => r.user.id} empty="Xodim topilmadi" minWidth={940} />
      <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 1.5 }}>
        “Darsbay” hisobda jurnalda shu oy ochilgan darslar sanaladi. To‘lov kassadan “Ish haqi” chiqimi bo‘lib yoziladi.
      </Typography>
      <Menu anchorEl={menu?.el} open={!!menu} onClose={() => setMenu(null)}>
        <MenuItem onClick={() => (setRule(menu!.r), setMenu(null))}>Maosh sozlamasi</MenuItem>
        <MenuItem onClick={() => (setAdj({ row: menu!.r, kind: "BONUS" }), setMenu(null))}>Bonus qo‘shish</MenuItem>
        <MenuItem onClick={() => (setAdj({ row: menu!.r, kind: "PENALTY" }), setMenu(null))}>Jarima qo‘shish</MenuItem>
      </Menu>
      <RuleDialog row={rule} onClose={() => setRule(null)} onDone={() => (setRule(null), void reload())} />
      <PayDialog row={pay} month={month} onClose={() => setPay(null)} onDone={() => (setPay(null), void reload())} />
      <AdjustmentDialog
        open={!!adj}
        month={month}
        preset={adj ? { userId: adj.row.user.id, name: adj.row.user.name, kind: adj.kind } : null}
        people={data?.rows ?? []}
        onClose={() => setAdj(null)}
        onDone={() => (setAdj(null), void reload())}
      />
    </Box>
  );
}

function RuleDialog({ row, onClose, onDone }: { row: PayRow | null; onClose: () => void; onDone: () => void }) {
  const { busy, error, setError, run } = useAction();
  const [type, setType] = useState<"FIXED" | "PER_LESSON">("FIXED");
  const [amount, setAmount] = useState<number | "">("");
  useEffect(() => {
    if (!row) return;
    setType(row.rule?.type ?? (row.user.role === "TEACHER" ? "PER_LESSON" : "FIXED"));
    setAmount(row.rule?.amount ?? "");
    setError("");
  }, [row, setError]);
  return (
    <FormDialog
      open={!!row}
      title="Maosh sozlamasi"
      subtitle={row?.user.name}
      onClose={onClose}
      busy={busy}
      error={error}
      onSubmit={() =>
        void run(async () => {
          await post("finance/payroll/rules", { userId: row!.user.id, type, amount: amount || 0 });
          onDone();
        }, "Maosh saqlandi")
      }
      extraActions={
        row?.rule ? (
          <Button
            color="error"
            disabled={busy}
            onClick={() =>
              void run(async () => {
                await post("finance/payroll/rules", { userId: row.user.id, type: null });
                onDone();
              }, "Maosh sozlamasi olib tashlandi")
            }
          >
            Olib tashlash
          </Button>
        ) : undefined
      }
    >
      <ToggleButtonGroup exclusive fullWidth size="small" value={type} onChange={(_, v) => v && setType(v)}>
        <ToggleButton value="FIXED">Oylik maosh</ToggleButton>
        <ToggleButton value="PER_LESSON">Darsbay</ToggleButton>
      </ToggleButtonGroup>
      <MoneyField label={type === "FIXED" ? "Oylik maosh" : "Bir dars narxi"} value={amount} onChange={setAmount} required autoFocus />
      <Alert severity="info">
        {type === "FIXED" ? "Har oy shu summa hisoblanadi." : "Oy davomida jurnalda ochilgan har bir dars uchun shu summa hisoblanadi."} O‘zgarish o‘tgan va joriy oylar hisobiga ham ta’sir qiladi; allaqachon to‘langan pul o‘zgarmaydi.
      </Alert>
    </FormDialog>
  );
}

function PayDialog({ row, month, onClose, onDone }: { row: PayRow | null; month: string; onClose: () => void; onDone: () => void }) {
  const accounts = useAccounts();
  const { busy, error, setError, run } = useAction();
  const [amount, setAmount] = useState<number | "">("");
  const [accountId, setAccountId] = useState("");
  const [occurredOn, setOccurredOn] = useState(todayIso());
  const [note, setNote] = useState("");
  const active = (accounts.data ?? []).filter((a) => a.active);
  useEffect(() => {
    if (!row) return;
    setAmount(Math.max(0, row.remaining));
    setOccurredOn(todayIso());
    setNote("");
    setError("");
    void accounts.reload();
  }, [row]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!accountId && active[0]) setAccountId(active[0].id);
  }, [active, accountId]);
  const acc = active.find((a) => a.id === accountId);
  return (
    <FormDialog
      open={!!row}
      title={`Ish haqi to‘lash · ${monthName(month)}`}
      subtitle={row ? `${row.user.name} · qoldiq ${som(Math.max(0, row.remaining))}` : undefined}
      onClose={onClose}
      busy={busy}
      error={error}
      submitLabel="To‘lash"
      onSubmit={() =>
        void run(async () => {
          await post("finance/payroll/pay", { userId: row!.user.id, month, amount: amount || 0, accountId, occurredOn, note });
          onDone();
        }, "Ish haqi to‘landi")
      }
    >
      <MoneyField value={amount} onChange={setAmount} required autoFocus helperText="Avans bo‘lsa, qoldiqdan kichik summa kiriting." />
      <Stack direction={{ xs: "column", sm: "row" }} gap={2}>
        <SelectField label="Kassa" value={accountId} onChange={setAccountId} options={active.map((a) => ({ value: a.id, label: a.name }))} fullWidth required helperText={acc ? `Qoldiq: ${som(acc.balance)}` : undefined} />
        <TextField type="date" label="Sana" value={occurredOn} onChange={(e) => setOccurredOn(e.target.value)} slotProps={{ inputLabel: { shrink: true }, htmlInput: { max: todayIso() } }} sx={{ minWidth: 170 }} />
      </Stack>
      <TextField label="Izoh" value={note} onChange={(e) => setNote(e.target.value)} placeholder={`${month} ish haqi`} slotProps={{ htmlInput: { maxLength: 300 } }} />
    </FormDialog>
  );
}

function AdjustmentDialog({
  open,
  month,
  preset,
  people,
  onClose,
  onDone,
}: {
  open: boolean;
  month: string;
  preset: { userId: string; name: string; kind: "BONUS" | "PENALTY" } | null;
  people: { user: { id: string; name: string } }[];
  onClose: () => void;
  onDone: () => void;
}) {
  const { busy, error, setError, run } = useAction();
  const [kind, setKind] = useState<"BONUS" | "PENALTY">("BONUS");
  const [userId, setUserId] = useState("");
  const [amount, setAmount] = useState<number | "">("");
  const [reason, setReason] = useState("");
  useEffect(() => {
    if (!open) return;
    setKind(preset?.kind ?? "BONUS");
    setUserId(preset?.userId ?? "");
    setAmount("");
    setReason("");
    setError("");
  }, [open, preset, setError]);
  return (
    <FormDialog
      open={open}
      title={`${kind === "BONUS" ? "Bonus" : "Jarima"} · ${monthName(month)}`}
      onClose={onClose}
      busy={busy}
      error={error}
      onSubmit={() =>
        void run(async () => {
          await post("finance/adjustments", { userId, month, kind, amount: amount || 0, reason });
          onDone();
        }, kind === "BONUS" ? "Bonus qo‘shildi" : "Jarima qo‘shildi")
      }
    >
      <ToggleButtonGroup exclusive fullWidth size="small" value={kind} onChange={(_, v) => v && setKind(v)}>
        <ToggleButton value="BONUS">Bonus</ToggleButton>
        <ToggleButton value="PENALTY">Jarima</ToggleButton>
      </ToggleButtonGroup>
      <SelectField label="Xodim" value={userId} onChange={setUserId} options={people.map((p) => ({ value: p.user.id, label: p.user.name }))} required disabled={!!preset} />
      <MoneyField value={amount} onChange={setAmount} required />
      <TextField label="Sabab" value={reason} onChange={(e) => setReason(e.target.value)} required multiline minRows={2} placeholder={kind === "BONUS" ? "Masalan: olimpiada g‘olibini tayyorlagani uchun" : "Masalan: darsga 3 marta kechikkan"} slotProps={{ htmlInput: { maxLength: 300 } }} />
    </FormDialog>
  );
}

/* ───────────── Bonus va jarima ───────────── */
type Adj = { id: string; kind: "BONUS" | "PENALTY"; amount: number; reason: string; createdAt: string; voidedAt: string | null; user: { id: string; name: string; role: string }; createdBy: { name: string } };
export function AdjustmentsPage() {
  const [month, setMonth] = useFinanceMonth();
  const { data, loading, error, reload } = useLoad<Adj[]>(`finance/adjustments?month=${month}`);
  const people = useLoad<{ id: string; name: string }[]>("finance/employees");
  const [kind, setKind] = useState<"" | "BONUS" | "PENALTY">("");
  const [open, setOpen] = useState(false);
  const live = (data ?? []).filter((a) => !a.voidedAt);
  const bonus = live.filter((a) => a.kind === "BONUS").reduce((s, a) => s + a.amount, 0);
  const penalty = live.filter((a) => a.kind === "PENALTY").reduce((s, a) => s + a.amount, 0);
  const rows = (data ?? []).filter((a) => !kind || a.kind === kind);
  const cols: Column<Adj>[] = [
    {
      key: "who",
      label: "Xodim",
      render: (a) => (
        <Stack direction="row" gap={1.25} alignItems="center" sx={{ opacity: a.voidedAt ? 0.55 : 1 }}>
          <NameAvatar name={a.user.name} size={30} />
          <Box>
            <Typography sx={{ fontWeight: 600 }}>{a.user.name}</Typography>
            <Typography variant="caption" color="text.secondary">
              {ROLE_LABEL[a.user.role] ?? a.user.role}
            </Typography>
          </Box>
        </Stack>
      ),
    },
    { key: "kind", label: "Turi", render: (a) => (a.voidedAt ? <StatusPill label="Bekor qilingan" tint="slate" /> : <StatusPill label={a.kind === "BONUS" ? "Bonus" : "Jarima"} tint={a.kind === "BONUS" ? "green" : "red"} />) },
    { key: "amount", label: "Summa", align: "right", render: (a) => <Amount value={a.amount} kind={a.kind === "BONUS" ? "INCOME" : "EXPENSE"} strike={!!a.voidedAt} /> },
    { key: "reason", label: "Sabab", render: (a) => <Typography variant="body2" sx={{ maxWidth: 360 }}>{a.reason}</Typography> },
    { key: "by", label: "Kiritdi", render: (a) => <Typography variant="caption" color="text.secondary">{a.createdBy.name} · {uzDateTime(a.createdAt)}</Typography> },
    {
      key: "act",
      label: "",
      width: 48,
      render: (a) =>
        !a.voidedAt && (
          <Tooltip title="Bekor qilish">
            <IconButton
              size="small"
              aria-label="Bekor qilish"
              onClick={async () => {
                try {
                  await post(`finance/adjustments/${a.id}/void`, {});
                  toast("Bekor qilindi");
                  void reload();
                } catch (e) {
                  toast((e as Error).message, "error");
                }
              }}
            >
              <UndoRounded fontSize="small" />
            </IconButton>
          </Tooltip>
        ),
    },
  ];
  return (
    <Box>
      <PageHeader
        title="Bonus va jarima"
        actions={
          <>
            <MonthStepper value={month} onChange={setMonth} />
            <Button variant="contained" startIcon={<AddRounded />} onClick={() => setOpen(true)}>
              Qo‘shish
            </Button>
          </>
        }
      />
      <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr 1fr", lg: "repeat(3, 1fr)" }, gap: 2, mb: 3 }}>
        <StatCard icon={<EmojiEventsOutlined />} label="Bonuslar" value={short(bonus)} hint={`${live.filter((a) => a.kind === "BONUS").length} ta yozuv`} tint="green" loading={loading && !data} onClick={() => setKind("BONUS")} />
        <StatCard icon={<GavelOutlined />} label="Jarimalar" value={short(penalty)} hint={`${live.filter((a) => a.kind === "PENALTY").length} ta yozuv`} tint="red" loading={loading && !data} onClick={() => setKind("PENALTY")} />
        <Paper variant="outlined" sx={{ p: 2.25, display: { xs: "none", lg: "block" } }}>
          <Typography variant="body2" color="text.secondary">
            Ish haqiga ta’siri
          </Typography>
          <Typography sx={{ fontFamily: tokens.heading, fontSize: "1.5rem", fontWeight: 600, fontVariantNumeric: "tabular-nums" }}>
            {bonus - penalty >= 0 ? "+" : "−"}
            {num(Math.abs(bonus - penalty))}
          </Typography>
        </Paper>
      </Box>
      <Toolbar>
        <ToggleButtonGroup exclusive size="small" value={kind} onChange={(_, v) => v !== null && setKind(v)}>
          <ToggleButton value="">Barchasi</ToggleButton>
          <ToggleButton value="BONUS">Bonuslar</ToggleButton>
          <ToggleButton value="PENALTY">Jarimalar</ToggleButton>
        </ToggleButtonGroup>
      </Toolbar>
      <DataTable columns={cols} rows={data ? rows : null} loading={loading} error={error} rowKey={(a) => a.id} empty={`${monthName(month)} uchun yozuv yo‘q`} emptyHint="Bonus yoki jarimani “Qo‘shish” tugmasi bilan kiriting." minWidth={900} />
      <AdjustmentDialog open={open} month={month} preset={null} people={(people.data ?? []).map((p) => ({ user: p }))} onClose={() => setOpen(false)} onDone={() => (setOpen(false), void reload())} />
    </Box>
  );
}
