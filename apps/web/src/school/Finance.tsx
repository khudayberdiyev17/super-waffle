import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import {
  Alert,
  Autocomplete,
  Box,
  Button,
  Chip,
  IconButton,
  InputAdornment,
  LinearProgress,
  Menu,
  MenuItem,
  Paper,
  Skeleton,
  Stack,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  Typography,
  type TextFieldProps,
} from "@mui/material";
import AddRounded from "@mui/icons-material/AddRounded";
import RemoveRounded from "@mui/icons-material/RemoveRounded";
import SwapHorizRounded from "@mui/icons-material/SwapHorizRounded";
import MoreVertRounded from "@mui/icons-material/MoreVertRounded";
import UndoRounded from "@mui/icons-material/UndoRounded";
import PaymentsOutlined from "@mui/icons-material/PaymentsOutlined";
import CreditCardOutlined from "@mui/icons-material/CreditCardOutlined";
import AccountBalanceOutlined from "@mui/icons-material/AccountBalanceOutlined";
import PhoneIphoneOutlined from "@mui/icons-material/PhoneIphoneOutlined";
import TrendingUpRounded from "@mui/icons-material/TrendingUpRounded";
import TrendingDownRounded from "@mui/icons-material/TrendingDownRounded";
import AccountBalanceWalletOutlined from "@mui/icons-material/AccountBalanceWalletOutlined";
import ReportProblemOutlined from "@mui/icons-material/ReportProblemOutlined";
import CategoryOutlined from "@mui/icons-material/CategoryOutlined";
import ChevronLeftRounded from "@mui/icons-material/ChevronLeftRounded";
import ChevronRightRounded from "@mui/icons-material/ChevronRightRounded";
import { api, post } from "../api";
import { DataTable, FormDialog, SearchField, SelectField, Toolbar, qs, todayIso, toast, useAction, useDebounced, useLoad, type Column } from "../kit";
import { IconTile, PageHeader, Section, StatCard, StatusPill, uzDate } from "../ui";
import { tokens, type Tint } from "../theme";

/* ───────────── shared types & helpers ───────────── */
export type AccountType = "CASH" | "CARD" | "BANK" | "ONLINE";
export type Account = { id: string; name: string; type: AccountType; active: boolean; balance: number };
export type Category = { id: string; name: string; kind: "INCOME" | "EXPENSE"; system: string | null; active: boolean; _count?: { transactions: number } };
export type Kind = "INCOME" | "EXPENSE" | "TRANSFER";
export type Tx = {
  id: string;
  kind: Kind;
  amount: number;
  occurredOn: string;
  note: string;
  createdAt: string;
  voidedAt: string | null;
  voidReason: string | null;
  payrollMonth: string | null;
  account: { id: string; name: string; type: AccountType };
  toAccount: { id: string; name: string; type: AccountType } | null;
  category: { id: string; name: string; system: string | null } | null;
  student: { id: string; fullName: string; code: string } | null;
  employee: { id: string; name: string } | null;
  createdBy: { id: string; name: string };
};
export type StudentOption = { id: string; fullName: string; code: string; currentClass?: { name: string } | null };

/** Chart colours: validated categorical pair (blue = kirim, orange = chiqim). */
export const FLOW = { in: "#2563EB", out: "#EA580C" };
const fmt = new Intl.NumberFormat("ru-RU");
/** 1250000 → "1 250 000". */
export const num = (n: number) => fmt.format(Math.round(n));
/** 1250000 → "1 250 000 so‘m". */
export const som = (n: number) => `${num(n)} so‘m`;
/** Compact form for KPI tiles: 1 250 000 → "1,25 mln". */
export function short(n: number) {
  const a = Math.abs(n);
  if (a >= 1e9) return `${(n / 1e9).toLocaleString("ru-RU", { maximumFractionDigits: 2 })} mlrd`;
  if (a >= 1e6) return `${(n / 1e6).toLocaleString("ru-RU", { maximumFractionDigits: 2 })} mln`;
  return num(n);
}
const MONTHS = ["Yanvar", "Fevral", "Mart", "Aprel", "May", "Iyun", "Iyul", "Avgust", "Sentabr", "Oktabr", "Noyabr", "Dekabr"];
const MONTHS_SHORT = ["Yan", "Fev", "Mar", "Apr", "May", "Iyun", "Iyul", "Avg", "Sen", "Okt", "Noy", "Dek"];
/** "2026-09" → "Sentabr 2026". */
export const monthName = (k: string, shortName = false) => `${(shortName ? MONTHS_SHORT : MONTHS)[Number(k.slice(5, 7)) - 1]} ${k.slice(0, 4)}`;
export const thisMonthKey = () => todayIso().slice(0, 7);
export function shiftMonth(k: string, n: number) {
  const d = new Date(Date.UTC(Number(k.slice(0, 4)), Number(k.slice(5, 7)) - 1 + n, 1));
  return d.toISOString().slice(0, 7);
}
export const ACCOUNT_TYPES: Record<AccountType, { label: string; icon: ReactNode; tint: Tint }> = {
  CASH: { label: "Naqd", icon: <PaymentsOutlined />, tint: "green" },
  CARD: { label: "Plastik / terminal", icon: <CreditCardOutlined />, tint: "blue" },
  BANK: { label: "Bank hisobi", icon: <AccountBalanceOutlined />, tint: "violet" },
  ONLINE: { label: "Onlayn to‘lov", icon: <PhoneIphoneOutlined />, tint: "teal" },
};
export const KIND: Record<Kind, { label: string; tint: Tint; sign: string }> = {
  INCOME: { label: "Kirim", tint: "blue", sign: "+" },
  EXPENSE: { label: "Chiqim", tint: "orange", sign: "−" },
  TRANSFER: { label: "O‘tkazma", tint: "slate", sign: "" },
};
export const ROLE_LABEL: Record<string, string> = { TEACHER: "O‘qituvchi", ADMIN: "Administrator", FINANCE: "Hisobchi" };

/** Amount with sign and tabular figures, coloured by direction (text stays readable). */
export function Amount({ value, kind, strike, strong }: { value: number; kind?: Kind | "DEBT" | "PLAIN"; strike?: boolean; strong?: boolean }) {
  const color = kind === "INCOME" ? tokens.primaryDark : kind === "EXPENSE" ? "#C2410C" : kind === "DEBT" ? tokens.danger : tokens.fg;
  const sign = kind === "INCOME" ? "+" : kind === "EXPENSE" ? "−" : "";
  return (
    <Typography component="span" sx={{ fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap", fontWeight: strong ? 700 : 600, color, textDecoration: strike ? "line-through" : undefined, opacity: strike ? 0.55 : 1 }}>
      {sign}
      {num(value)}
    </Typography>
  );
}

/** Money input that shows thousands separators and returns an integer. */
export function MoneyField({ value, onChange, label = "Summa", ...rest }: { value: number | ""; onChange: (v: number | "") => void; label?: string } & Omit<TextFieldProps, "value" | "onChange">) {
  return (
    <TextField
      label={label}
      value={value === "" ? "" : num(value)}
      onChange={(e) => {
        const d = e.target.value.replace(/\D/g, "").slice(0, 10);
        onChange(d ? Number(d) : "");
      }}
      slotProps={{ htmlInput: { inputMode: "numeric" }, input: { endAdornment: <InputAdornment position="end">so‘m</InputAdornment> } }}
      {...rest}
    />
  );
}
export function MonthField(props: { label: string; value: string; onChange: (v: string) => void } & Omit<TextFieldProps, "value" | "onChange">) {
  const { label, value, onChange, ...rest } = props;
  return <TextField type="month" label={label} value={value} onChange={(e) => onChange(e.target.value)} slotProps={{ inputLabel: { shrink: true } }} {...rest} />;
}
/** ‹ Sentabr 2026 › month stepper for monthly sheets. */
export function MonthStepper({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <Paper variant="outlined" sx={{ display: "inline-flex", alignItems: "center", borderRadius: 2 }}>
      <IconButton aria-label="Oldingi oy" onClick={() => onChange(shiftMonth(value, -1))} size="small" sx={{ m: 0.5 }}>
        <ChevronLeftRounded />
      </IconButton>
      <Typography sx={{ minWidth: 140, textAlign: "center", fontWeight: 600, fontFamily: tokens.heading, fontSize: "0.95rem" }}>{monthName(value)}</Typography>
      <IconButton aria-label="Keyingi oy" onClick={() => onChange(shiftMonth(value, 1))} size="small" sx={{ m: 0.5 }}>
        <ChevronRightRounded />
      </IconButton>
    </Paper>
  );
}

export function useAccounts() {
  return useLoad<Account[]>("finance/accounts");
}
export function useCategories() {
  return useLoad<Category[]>("finance/categories");
}

/** Single-student search box over the students list. */
export function StudentSearch({ value, onChange, label = "O‘quvchi", helperText, disabled }: { value: StudentOption | null; onChange: (v: StudentOption | null) => void; label?: string; helperText?: ReactNode; disabled?: boolean }) {
  const [input, setInput] = useState("");
  const [options, setOptions] = useState<StudentOption[]>([]);
  const dq = useDebounced(input);
  useEffect(() => {
    let live = true;
    api(`students${qs({ q: dq, status: "active" })}`)
      .then((r) => live && setOptions(r.items ?? []))
      .catch(() => live && setOptions([]));
    return () => {
      live = false;
    };
  }, [dq]);
  return (
    <Autocomplete
      value={value}
      options={value && !options.some((o) => o.id === value.id) ? [value, ...options] : options}
      disabled={disabled}
      filterOptions={(x) => x}
      getOptionLabel={(o) => o.fullName}
      isOptionEqualToValue={(a, b) => a.id === b.id}
      onChange={(_, v) => onChange(v)}
      inputValue={input}
      onInputChange={(_, v) => setInput(v)}
      renderOption={(props, o) => (
        <li {...props} key={o.id}>
          <Box>
            <Typography>{o.fullName}</Typography>
            <Typography variant="caption" color="text.secondary">
              {o.code}
              {o.currentClass ? ` · ${o.currentClass.name}` : ""}
            </Typography>
          </Box>
        </li>
      )}
      renderInput={(p) => <TextField {...p} label={label} placeholder="Ism yoki ID bo‘yicha qidiring" helperText={helperText} />}
      noOptionsText="O‘quvchi topilmadi"
    />
  );
}

/* ───────────── operation dialog (kirim / chiqim / o‘tkazma) ───────────── */
export type TxPreset = { kind?: Kind; student?: StudentOption | null; accountId?: string; amount?: number; categorySystem?: string; lockKind?: boolean };
export function TxDialog({ preset, onClose, onDone }: { preset: TxPreset | null; onClose: () => void; onDone: () => void }) {
  const accounts = useAccounts();
  const cats = useCategories();
  const { busy, error, setError, run } = useAction();
  const [kind, setKind] = useState<Kind>("INCOME");
  const [amount, setAmount] = useState<number | "">("");
  const [occurredOn, setOccurredOn] = useState(todayIso());
  const [accountId, setAccountId] = useState("");
  const [toAccountId, setToAccountId] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [student, setStudent] = useState<StudentOption | null>(null);
  const [note, setNote] = useState("");
  const [debt, setDebt] = useState<number | null>(null);
  const open = !!preset;
  const active = (accounts.data ?? []).filter((a) => a.active);
  const catList = (cats.data ?? []).filter((c) => c.kind === kind && c.active && c.system !== "OPENING" && c.system !== "SALARY");
  const cat = catList.find((c) => c.id === categoryId);
  useEffect(() => {
    if (!preset) return;
    setKind(preset.kind ?? "INCOME");
    setAmount(preset.amount ?? "");
    setOccurredOn(todayIso());
    setToAccountId("");
    setStudent(preset.student ?? null);
    setNote("");
    setError("");
    setCategoryId("");
    setAccountId(preset.accountId ?? "");
  }, [preset, setError]);
  // Sensible defaults once lists arrive: first till, tuition category for incoming money.
  useEffect(() => {
    if (!open) return;
    if (!accountId && active[0]) setAccountId(active[0].id);
    if (!categoryId && kind !== "TRANSFER") {
      const want = preset?.categorySystem ?? (kind === "INCOME" ? "TUITION" : undefined);
      const c = catList.find((x) => (want ? x.system === want : !x.system)) ?? catList[0];
      if (c) setCategoryId(c.id);
    }
  }, [open, active, catList, accountId, categoryId, kind, preset]);
  useEffect(() => {
    setDebt(null);
    if (!student) return;
    let live = true;
    api(`finance/students/${student.id}/ledger`).then((r) => live && setDebt(r.balance)).catch(() => undefined);
    return () => {
      live = false;
    };
  }, [student]);
  const needsStudent = cat?.system === "TUITION" || cat?.system === "REFUND";
  const from = active.find((a) => a.id === accountId);
  const submit = () => {
    if (!amount) return setError("Summani kiriting");
    if (needsStudent && !student) return setError("O‘quvchini tanlang");
    void run(async () => {
      await post("finance/transactions", {
        kind,
        amount,
        occurredOn,
        accountId,
        ...(kind === "TRANSFER" ? { toAccountId } : { categoryId, studentId: student?.id ?? null }),
        note,
      });
      onDone();
    }, kind === "INCOME" ? "Kirim saqlandi" : kind === "EXPENSE" ? "Chiqim saqlandi" : "O‘tkazma saqlandi");
  };
  return (
    <FormDialog
      open={open}
      title={preset?.student ? `To‘lov: ${preset.student.fullName}` : "Yangi amal"}
      subtitle="Amal kassa qoldig‘iga darhol ta’sir qiladi. Xato kiritilsa, uni bekor qilish mumkin."
      onClose={onClose}
      onSubmit={submit}
      busy={busy}
      error={error}
      submitLabel="Saqlash"
    >
      {!preset?.lockKind && (
        <ToggleButtonGroup
          exclusive
          fullWidth
          value={kind}
          onChange={(_, v) => {
            if (!v) return;
            setKind(v);
            setCategoryId("");
          }}
          size="small"
        >
          <ToggleButton value="INCOME">
            <AddRounded fontSize="small" sx={{ mr: 0.5 }} /> Kirim
          </ToggleButton>
          <ToggleButton value="EXPENSE">
            <RemoveRounded fontSize="small" sx={{ mr: 0.5 }} /> Chiqim
          </ToggleButton>
          <ToggleButton value="TRANSFER">
            <SwapHorizRounded fontSize="small" sx={{ mr: 0.5 }} /> O‘tkazma
          </ToggleButton>
        </ToggleButtonGroup>
      )}
      <Stack direction={{ xs: "column", sm: "row" }} gap={2}>
        <MoneyField value={amount} onChange={setAmount} required autoFocus fullWidth />
        <TextField type="date" label="Sana" value={occurredOn} onChange={(e) => setOccurredOn(e.target.value)} slotProps={{ inputLabel: { shrink: true }, htmlInput: { max: todayIso() } }} sx={{ minWidth: 170 }} />
      </Stack>
      <Stack direction={{ xs: "column", sm: "row" }} gap={2}>
        <SelectField
          label={kind === "TRANSFER" ? "Qaysi kassadan" : kind === "INCOME" ? "Qaysi kassaga" : "Qaysi kassadan"}
          value={accountId}
          onChange={setAccountId}
          options={active.map((a) => ({ value: a.id, label: `${a.name} · ${num(a.balance)}` }))}
          fullWidth
          required
          helperText={kind !== "INCOME" && from ? `Qoldiq: ${som(from.balance)}` : undefined}
        />
        {kind === "TRANSFER" ? (
          <SelectField label="Qaysi kassaga" value={toAccountId} onChange={setToAccountId} options={active.filter((a) => a.id !== accountId).map((a) => ({ value: a.id, label: a.name }))} fullWidth required />
        ) : (
          <SelectField label="Kategoriya" value={categoryId} onChange={setCategoryId} options={catList.map((c) => ({ value: c.id, label: c.name }))} fullWidth required />
        )}
      </Stack>
      {kind !== "TRANSFER" && (needsStudent || kind === "INCOME") && (
        <StudentSearch
          value={student}
          onChange={setStudent}
          disabled={!!preset?.student}
          label={needsStudent ? "O‘quvchi *" : "O‘quvchi (ixtiyoriy)"}
          helperText={
            debt === null ? (needsStudent ? "To‘lov shu o‘quvchining hisobiga yoziladi." : undefined) : debt > 0 ? (
              <Box component="span" sx={{ color: tokens.danger, fontWeight: 600 }}>
                Joriy qarz: {som(debt)}
              </Box>
            ) : debt < 0 ? (
              `Oldindan to‘langan: ${som(-debt)}`
            ) : (
              "Qarzi yo‘q"
            )
          }
        />
      )}
      {debt !== null && debt > 0 && amount === "" && (
        <Button size="small" sx={{ alignSelf: "flex-start", mt: -1 }} onClick={() => setAmount(debt)}>
          Qarzni to‘liq yopish: {som(debt)}
        </Button>
      )}
      <TextField label="Izoh" value={note} onChange={(e) => setNote(e.target.value)} multiline minRows={2} slotProps={{ htmlInput: { maxLength: 300 } }} />
      {kind === "EXPENSE" && <Alert severity="info">Ish haqi to‘lovlari “Ish haqi” sahifasidan kiritiladi: u yerda hisoblangan summa va qoldiq ko‘rinadi.</Alert>}
    </FormDialog>
  );
}

/** Void confirmation with a required reason. */
export function VoidDialog({ tx, onClose, onDone }: { tx: Tx | null; onClose: () => void; onDone: () => void }) {
  const { busy, error, setError, run } = useAction();
  const [reason, setReason] = useState("");
  useEffect(() => {
    setReason("");
    setError("");
  }, [tx, setError]);
  return (
    <FormDialog
      open={!!tx}
      title="Amalni bekor qilish"
      subtitle={tx ? `${KIND[tx.kind].label} · ${som(tx.amount)} · ${uzDate(tx.occurredOn, { year: true })}` : undefined}
      onClose={onClose}
      busy={busy}
      error={error}
      submitLabel="Bekor qilish"
      onSubmit={() =>
        void run(async () => {
          await post(`finance/transactions/${tx!.id}/void`, { reason });
          onDone();
        }, "Amal bekor qilindi")
      }
    >
      <Alert severity="warning">Amal o‘chirilmaydi: tarixda “bekor qilingan” bo‘lib qoladi va qoldiqlarga ta’sir qilmaydi.</Alert>
      <TextField label="Sabab" value={reason} onChange={(e) => setReason(e.target.value)} required multiline minRows={2} slotProps={{ htmlInput: { maxLength: 300 } }} />
    </FormDialog>
  );
}

/** One-line description of an operation for lists. */
export function TxTitle({ t, hideCategory }: { t: Tx; hideCategory?: boolean }) {
  const main = t.kind === "TRANSFER" ? `${t.account.name} → ${t.toAccount?.name}` : t.student?.fullName ?? t.employee?.name ?? t.category?.name ?? "—";
  const sub = [!hideCategory && t.kind !== "TRANSFER" && (t.student || t.employee) ? t.category?.name : null, t.payrollMonth ? monthName(t.payrollMonth.slice(0, 7)) : null, t.note].filter(Boolean).join(" · ");
  return (
    <Box sx={{ minWidth: 0 }}>
      <Typography sx={{ fontWeight: 600, textDecoration: t.voidedAt ? "line-through" : undefined }} noWrap>
        {main}
      </Typography>
      {sub && (
        <Typography variant="caption" color="text.secondary" noWrap component="p" sx={{ maxWidth: 380 }}>
          {sub}
        </Typography>
      )}
    </Box>
  );
}

/* ───────────── Kassa ───────────── */
type Overview = {
  accounts: (Account & { createdAt: string; inToday: number; outToday: number; opsToday: number })[];
  total: number;
  month: { key: string; income: number; expense: number; tuition: number; accrued: number };
  debt: { total: number; students: number };
  recent: Tx[];
};
export function CashPage() {
  const nav = useNavigate();
  const { data, loading, error, reload } = useLoad<Overview>("finance/overview");
  const [txOpen, setTxOpen] = useState<TxPreset | null>(null);
  const [edit, setEdit] = useState<Partial<Account> | null>(null);
  const [menu, setMenu] = useState<{ el: HTMLElement; a: Account } | null>(null);
  const collected = data && data.month.accrued ? Math.min(100, Math.round((data.month.tuition / data.month.accrued) * 100)) : null;
  const active = data?.accounts.filter((a) => a.active) ?? [];
  const closed = data?.accounts.filter((a) => !a.active) ?? [];
  return (
    <Box>
      <PageHeader
        title="Kassa"
        actions={
          <>
            <Button variant="contained" startIcon={<AddRounded />} onClick={() => setTxOpen({ kind: "INCOME" })}>
              Kirim
            </Button>
            <Button variant="outlined" startIcon={<RemoveRounded />} onClick={() => setTxOpen({ kind: "EXPENSE" })}>
              Chiqim
            </Button>
            <Button variant="outlined" color="inherit" startIcon={<SwapHorizRounded />} onClick={() => setTxOpen({ kind: "TRANSFER" })}>
              O‘tkazma
            </Button>
          </>
        }
      />
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr 1fr", lg: "repeat(4, 1fr)" }, gap: 2, mb: 3 }}>
        <StatCard icon={<AccountBalanceWalletOutlined />} label="Jami qoldiq" value={data ? short(data.total) : "—"} hint={data ? som(data.total) : undefined} loading={loading && !data} />
        <StatCard icon={<TrendingUpRounded />} label={`Kirim · ${data ? monthName(data.month.key) : ""}`} value={data ? short(data.month.income) : "—"} tint="blue" loading={loading && !data} onClick={() => nav(`/portal/moliya/tranzaksiyalar?kind=INCOME&period=month`)} />
        <StatCard icon={<TrendingDownRounded />} label={`Chiqim · ${data ? monthName(data.month.key) : ""}`} value={data ? short(data.month.expense) : "—"} tint="orange" loading={loading && !data} onClick={() => nav(`/portal/moliya/tranzaksiyalar?kind=EXPENSE&period=month`)} />
        <StatCard icon={<ReportProblemOutlined />} label="Umumiy qarzdorlik" value={data ? short(data.debt.total) : "—"} hint={data ? `${data.debt.students} ta o‘quvchi` : undefined} tint="red" loading={loading && !data} onClick={() => nav("/portal/moliya/qarzdorlar")} />
      </Box>

      {data && data.month.accrued > 0 && (
        <Paper variant="outlined" sx={{ p: 2.5, mb: 3 }}>
          <Stack direction={{ xs: "column", sm: "row" }} justifyContent="space-between" gap={1} sx={{ mb: 1.25 }}>
            <Typography sx={{ fontWeight: 600 }}>O‘qish to‘lovi yig‘ilishi · {monthName(data.month.key)}</Typography>
            <Typography color="text.secondary" sx={{ fontVariantNumeric: "tabular-nums" }}>
              Tushdi <b style={{ color: tokens.fg }}>{som(data.month.tuition)}</b> / hisoblandi {som(data.month.accrued)}
            </Typography>
          </Stack>
          <LinearProgress variant="determinate" value={collected ?? 0} sx={{ height: 10, borderRadius: 5, bgcolor: tokens.surface }} aria-label="Yig‘ilish darajasi" />
          <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 0.75 }}>
            {collected}% yig‘ildi. Oldingi oylar qarzi va oldindan to‘lovlar ham shu oyda tushgan bo‘lishi mumkin.
          </Typography>
        </Paper>
      )}

      <Section
        title="Kassalar"
        subtitle="Kassani bosing: uning amallari ochiladi"
        actions={
          <Button size="small" startIcon={<AddRounded />} onClick={() => setEdit({ type: "CASH" })}>
            Kassa qo‘shish
          </Button>
        }
        sx={{ mb: 3 }}
      >
        <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr", xl: "repeat(4, 1fr)" }, gap: 2 }}>
          {loading && !data
            ? Array.from({ length: 4 }, (_, i) => <Skeleton key={i} variant="rounded" height={132} />)
            : active.map((a) => (
                <Paper
                  key={a.id}
                  variant="outlined"
                  component="button"
                  onClick={() => nav(`/portal/moliya/tranzaksiyalar?accountId=${a.id}`)}
                  sx={{ p: 2, textAlign: "left", font: "inherit", color: "inherit", cursor: "pointer", position: "relative", "&:hover": { borderColor: tokens.borderStrong }, "&:focus-visible": { outline: `2px solid ${tokens.primary}`, outlineOffset: 2 } }}
                >
                  <Stack direction="row" gap={1.5} alignItems="center" sx={{ mb: 1.5, pr: 4 }}>
                    <IconTile icon={ACCOUNT_TYPES[a.type].icon} tint={ACCOUNT_TYPES[a.type].tint} size={36} />
                    <Box sx={{ minWidth: 0 }}>
                      <Typography sx={{ fontWeight: 600 }} noWrap>
                        {a.name}
                      </Typography>
                      <Typography variant="caption" color="text.secondary">
                        {ACCOUNT_TYPES[a.type].label}
                      </Typography>
                    </Box>
                  </Stack>
                  <Typography sx={{ fontFamily: tokens.heading, fontSize: "1.4rem", fontWeight: 600, fontVariantNumeric: "tabular-nums", color: a.balance < 0 ? tokens.danger : tokens.fg }}>
                    {num(a.balance)} <Box component="span" sx={{ fontSize: "0.85rem", color: tokens.muted, fontWeight: 500 }}>so‘m</Box>
                  </Typography>
                  <Stack direction="row" gap={2} sx={{ mt: 1 }}>
                    <Typography variant="caption" sx={{ color: tokens.primaryDark, fontVariantNumeric: "tabular-nums" }}>
                      Bugun +{num(a.inToday)}
                    </Typography>
                    <Typography variant="caption" sx={{ color: "#C2410C", fontVariantNumeric: "tabular-nums" }}>
                      −{num(a.outToday)}
                    </Typography>
                  </Stack>
                  <IconButton
                    size="small"
                    aria-label={`${a.name} amallari`}
                    component="span"
                    onClick={(e) => {
                      e.stopPropagation();
                      setMenu({ el: e.currentTarget, a });
                    }}
                    sx={{ position: "absolute", top: 8, right: 8 }}
                  >
                    <MoreVertRounded fontSize="small" />
                  </IconButton>
                </Paper>
              ))}
        </Box>
        {closed.length > 0 && (
          <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 2 }}>
            Yopilgan kassalar: {closed.map((a) => a.name).join(", ")}
          </Typography>
        )}
      </Section>

      <Section
        title="So‘nggi amallar"
        padded={false}
        actions={
          <Button size="small" onClick={() => nav("/portal/moliya/tranzaksiyalar")}>
            Barchasi
          </Button>
        }
      >
        {data && !data.recent.length ? (
          <Box sx={{ p: 4, textAlign: "center" }}>
            <Typography color="text.secondary">Hali amal kiritilmagan. Birinchi kirimni yuqoridagi “Kirim” tugmasi bilan kiriting.</Typography>
          </Box>
        ) : (
          (data?.recent ?? []).map((t) => (
            <Stack key={t.id} direction="row" alignItems="center" gap={2} sx={{ px: 2.5, py: 1.5, borderTop: `1px solid ${tokens.border}`, "&:first-of-type": { borderTop: 0 } }}>
              <IconTile icon={t.kind === "INCOME" ? <AddRounded /> : t.kind === "EXPENSE" ? <RemoveRounded /> : <SwapHorizRounded />} tint={KIND[t.kind].tint} size={34} />
              <Box sx={{ flex: 1, minWidth: 0 }}>
                <TxTitle t={t} />
              </Box>
              <Box sx={{ textAlign: "right" }}>
                <Amount value={t.amount} kind={t.kind} strike={!!t.voidedAt} />
                <Typography variant="caption" color="text.secondary" component="p">
                  {uzDate(t.occurredOn)} · {t.account.name}
                </Typography>
              </Box>
            </Stack>
          ))
        )}
      </Section>

      <Menu anchorEl={menu?.el} open={!!menu} onClose={() => setMenu(null)}>
        <MenuItem
          onClick={() => {
            setTxOpen({ kind: "INCOME", accountId: menu!.a.id });
            setMenu(null);
          }}
        >
          Shu kassaga kirim
        </MenuItem>
        <MenuItem
          onClick={() => {
            setTxOpen({ kind: "TRANSFER", accountId: menu!.a.id });
            setMenu(null);
          }}
        >
          Boshqa kassaga o‘tkazish
        </MenuItem>
        <MenuItem
          onClick={() => {
            setEdit(menu!.a);
            setMenu(null);
          }}
        >
          Tahrirlash
        </MenuItem>
        <MenuItem
          sx={{ color: tokens.danger }}
          onClick={async () => {
            const a = menu!.a;
            setMenu(null);
            try {
              await post(`finance/accounts/${a.id}/update`, { active: false });
              toast("Kassa yopildi");
              void reload();
            } catch (e) {
              toast((e as Error).message, "error");
            }
          }}
        >
          Kassani yopish
        </MenuItem>
      </Menu>
      <TxDialog
        preset={txOpen}
        onClose={() => setTxOpen(null)}
        onDone={() => {
          setTxOpen(null);
          void reload();
        }}
      />
      <AccountDialog
        value={edit}
        onClose={() => setEdit(null)}
        onDone={() => {
          setEdit(null);
          void reload();
        }}
      />
    </Box>
  );
}

function AccountDialog({ value, onClose, onDone }: { value: Partial<Account> | null; onClose: () => void; onDone: () => void }) {
  const { busy, error, setError, run } = useAction();
  const [name, setName] = useState("");
  const [type, setType] = useState<AccountType>("CASH");
  const [opening, setOpening] = useState<number | "">("");
  useEffect(() => {
    setName(value?.name ?? "");
    setType(value?.type ?? "CASH");
    setOpening("");
    setError("");
  }, [value, setError]);
  const isNew = !value?.id;
  return (
    <FormDialog
      open={!!value}
      title={isNew ? "Yangi kassa" : "Kassani tahrirlash"}
      onClose={onClose}
      busy={busy}
      error={error}
      onSubmit={() =>
        void run(async () => {
          if (isNew) await post("finance/accounts", { name, type, opening: opening || 0 });
          else await post(`finance/accounts/${value!.id}/update`, { name, type });
          onDone();
        }, "Saqlandi")
      }
    >
      <TextField label="Nomi" value={name} onChange={(e) => setName(e.target.value)} required autoFocus placeholder="Masalan: Asosiy kassa" />
      <Box sx={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 1 }}>
        {(Object.keys(ACCOUNT_TYPES) as AccountType[]).map((k) => (
          <Paper
            key={k}
            variant="outlined"
            component="button"
            type="button"
            onClick={() => setType(k)}
            aria-pressed={type === k}
            sx={{ p: 1.25, display: "flex", gap: 1, alignItems: "center", font: "inherit", cursor: "pointer", borderColor: type === k ? tokens.primary : undefined, bgcolor: type === k ? tokens.primarySoft : undefined }}
          >
            <IconTile icon={ACCOUNT_TYPES[k].icon} tint={ACCOUNT_TYPES[k].tint} size={30} />
            <Typography variant="body2" sx={{ fontWeight: 600 }}>
              {ACCOUNT_TYPES[k].label}
            </Typography>
          </Paper>
        ))}
      </Box>
      {isNew && <MoneyField label="Boshlang‘ich qoldiq" value={opening} onChange={setOpening} helperText="Kassada hozir bor pul. Bu summa foyda-zarar hisobotiga kirmaydi." />}
    </FormDialog>
  );
}

/* ───────────── Tranzaksiyalar ───────────── */
type Period = "today" | "week" | "month" | "custom" | "all";
function periodRange(p: Period, from: string, to: string) {
  const t = todayIso();
  if (p === "today") return { from: t, to: t };
  if (p === "week") {
    const d = new Date(t + "T00:00:00Z");
    d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
    return { from: d.toISOString().slice(0, 10), to: t };
  }
  if (p === "month") return { from: t.slice(0, 8) + "01", to: t };
  if (p === "custom") return { from, to };
  return { from: "", to: "" };
}
export function TransactionsPage() {
  const [sp] = useSearchParams();
  const [period, setPeriod] = useState<Period>((sp.get("period") as Period) || "all");
  const [from, setFrom] = useState(todayIso().slice(0, 8) + "01");
  const [to, setTo] = useState(todayIso());
  const [kind, setKind] = useState(sp.get("kind") ?? "");
  const [accountId, setAccountId] = useState(sp.get("accountId") ?? "");
  const [categoryId, setCategoryId] = useState("");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const dq = useDebounced(q);
  const accounts = useAccounts();
  const cats = useCategories();
  const range = periodRange(period, from, to);
  const path = `finance/transactions${qs({ ...range, kind, accountId, categoryId, q: dq, page })}`;
  const { data, loading, error, reload } = useLoad<{ items: Tx[]; total: number; sums: { income: number; expense: number; transfer: number } }>(path);
  useEffect(() => setPage(1), [period, from, to, kind, accountId, categoryId, dq]);
  const [txOpen, setTxOpen] = useState<TxPreset | null>(null);
  const [voiding, setVoiding] = useState<Tx | null>(null);
  const [catsOpen, setCatsOpen] = useState(false);
  const acc = accounts.data?.find((a) => a.id === accountId);
  const columns: Column<Tx>[] = [
    {
      key: "date",
      label: "Sana",
      width: 120,
      render: (t) => (
        <Box>
          <Typography variant="body2" sx={{ whiteSpace: "nowrap" }}>{uzDate(t.occurredOn, { year: true })}</Typography>
          <Typography variant="caption" color="text.secondary" noWrap component="p" sx={{ maxWidth: 120 }}>{t.createdBy.name}</Typography>
        </Box>
      ),
    },
    {
      key: "kind",
      label: "Turi",
      width: 120,
      render: (t) => (t.voidedAt ? <Tooltip title={t.voidReason ?? ""}><span><StatusPill label="Bekor qilingan" tint="slate" /></span></Tooltip> : <StatusPill label={KIND[t.kind].label} tint={KIND[t.kind].tint} />),
    },
    { key: "what", label: "Tavsif", render: (t) => <TxTitle t={t} hideCategory /> },
    { key: "cat", label: "Kategoriya", render: (t) => <Typography variant="body2" color="text.secondary">{t.category?.name ?? "Kassalar o‘rtasida"}</Typography> },
    { key: "acc", label: "Kassa", render: (t) => <Typography variant="body2" noWrap>{t.kind === "TRANSFER" ? `${t.account.name} → ${t.toAccount?.name}` : t.account.name}</Typography> },
    { key: "amount", label: "Summa", align: "right", render: (t) => <Amount value={t.amount} kind={t.kind} strike={!!t.voidedAt} /> },
    {
      key: "act",
      label: "",
      width: 48,
      render: (t) =>
        !t.voidedAt && (
          <Tooltip title="Bekor qilish">
            <IconButton size="small" aria-label="Amalni bekor qilish" onClick={() => setVoiding(t)}>
              <UndoRounded fontSize="small" />
            </IconButton>
          </Tooltip>
        ),
    },
  ];
  const net = (data?.sums.income ?? 0) - (data?.sums.expense ?? 0);
  return (
    <Box>
      <PageHeader
        title="Tranzaksiyalar"
        actions={
          <>
            <Button variant="outlined" color="inherit" startIcon={<CategoryOutlined />} onClick={() => setCatsOpen(true)}>
              Kategoriyalar
            </Button>
            <Button variant="contained" startIcon={<AddRounded />} onClick={() => setTxOpen({ kind: "INCOME", accountId: accountId || undefined })}>
              Amal qo‘shish
            </Button>
          </>
        }
      />
      <Toolbar>
        <ToggleButtonGroup exclusive size="small" value={period} onChange={(_, v) => v && setPeriod(v)}>
          <ToggleButton value="all">Hammasi</ToggleButton>
          <ToggleButton value="today">Bugun</ToggleButton>
          <ToggleButton value="week">Hafta</ToggleButton>
          <ToggleButton value="month">Oy</ToggleButton>
          <ToggleButton value="custom">Davr</ToggleButton>
        </ToggleButtonGroup>
        {period === "custom" && (
          <>
            <TextField size="small" type="date" label="Dan" value={from} onChange={(e) => setFrom(e.target.value)} slotProps={{ inputLabel: { shrink: true } }} />
            <TextField size="small" type="date" label="Gacha" value={to} onChange={(e) => setTo(e.target.value)} slotProps={{ inputLabel: { shrink: true } }} />
          </>
        )}
        <SelectField size="small" label="Turi" value={kind} onChange={setKind} empty="Barchasi" options={(Object.keys(KIND) as Kind[]).map((k) => ({ value: k, label: KIND[k].label }))} sx={{ minWidth: 130 }} />
        <SelectField size="small" label="Kassa" value={accountId} onChange={setAccountId} empty="Barcha kassalar" options={(accounts.data ?? []).map((a) => ({ value: a.id, label: a.name }))} sx={{ minWidth: 170 }} />
        <SelectField size="small" label="Kategoriya" value={categoryId} onChange={setCategoryId} empty="Barchasi" options={(cats.data ?? []).filter((c) => !kind || c.kind === kind).map((c) => ({ value: c.id, label: c.name }))} sx={{ minWidth: 170 }} />
        <SearchField value={q} onChange={setQ} placeholder="O‘quvchi, xodim yoki izoh" />
      </Toolbar>
      <Stack direction="row" gap={1} flexWrap="wrap" sx={{ mb: 2 }}>
        <Chip label={`Kirim: ${som(data?.sums.income ?? 0)}`} sx={{ bgcolor: "#EFF4FF", color: tokens.primaryDark, fontWeight: 600 }} />
        <Chip label={`Chiqim: ${som(data?.sums.expense ?? 0)}`} sx={{ bgcolor: "#FFF4EC", color: "#C2410C", fontWeight: 600 }} />
        <Chip label={`Farq: ${net < 0 ? "−" : ""}${som(Math.abs(net))}`} variant="outlined" sx={{ fontWeight: 600 }} />
        {acc && <Chip label={`${acc.name} qoldig‘i: ${som(acc.balance)}`} variant="outlined" onDelete={() => setAccountId("")} />}
      </Stack>
      <DataTable
        columns={columns}
        rows={data?.items}
        loading={loading}
        error={error}
        rowKey={(t) => t.id}
        page={page}
        total={data?.total}
        onPage={setPage}
        empty="Amallar topilmadi"
        emptyHint="Filtrlarni o‘zgartiring yoki yangi amal qo‘shing."
        minWidth={900}
      />
      <TxDialog
        preset={txOpen}
        onClose={() => setTxOpen(null)}
        onDone={() => {
          setTxOpen(null);
          void reload();
          void accounts.reload();
        }}
      />
      <VoidDialog
        tx={voiding}
        onClose={() => setVoiding(null)}
        onDone={() => {
          setVoiding(null);
          void reload();
          void accounts.reload();
        }}
      />
      <CategoriesDialog open={catsOpen} onClose={() => setCatsOpen(false)} onChanged={() => void cats.reload()} />
    </Box>
  );
}

function CategoriesDialog({ open, onClose, onChanged }: { open: boolean; onClose: () => void; onChanged: () => void }) {
  const { data, reload } = useCategories();
  const { busy, error, run } = useAction();
  const [name, setName] = useState("");
  const [kind, setKind] = useState<"INCOME" | "EXPENSE">("EXPENSE");
  const groups = useMemo(() => (["INCOME", "EXPENSE"] as const).map((k) => ({ k, list: (data ?? []).filter((c) => c.kind === k) })), [data]);
  const refresh = () => {
    void reload();
    onChanged();
  };
  return (
    <FormDialog open={open} title="Kirim va chiqim kategoriyalari" subtitle="Tizim kategoriyalarini o‘chirib bo‘lmaydi; ular avtomatik hisob-kitobda ishlatiladi." onClose={onClose} busy={busy} error={error} maxWidth="md">
      <Stack direction={{ xs: "column", sm: "row" }} gap={1.5}>
        <SelectField size="small" label="Turi" value={kind} onChange={(v) => setKind(v as "INCOME" | "EXPENSE")} options={[{ value: "INCOME", label: "Kirim" }, { value: "EXPENSE", label: "Chiqim" }]} sx={{ minWidth: 130 }} />
        <TextField size="small" label="Yangi kategoriya" value={name} onChange={(e) => setName(e.target.value)} sx={{ flex: 1 }} />
        <Button
          variant="contained"
          disabled={!name.trim() || busy}
          onClick={() =>
            void run(async () => {
              await post("finance/categories", { name, kind });
              setName("");
              refresh();
            }, "Kategoriya qo‘shildi")
          }
        >
          Qo‘shish
        </Button>
      </Stack>
      <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", md: "1fr 1fr" }, gap: 2 }}>
        {groups.map((g) => (
          <Box key={g.k}>
            <Typography variant="overline" color="text.secondary">
              {g.k === "INCOME" ? "Kirimlar" : "Chiqimlar"}
            </Typography>
            <Stack gap={0.75}>
              {g.list.map((c) => (
                <Stack key={c.id} direction="row" alignItems="center" gap={1} sx={{ px: 1.5, py: 1, border: `1px solid ${tokens.border}`, borderRadius: 2, opacity: c.active ? 1 : 0.55 }}>
                  <Typography variant="body2" sx={{ flex: 1, fontWeight: 500 }}>
                    {c.name}
                  </Typography>
                  {c.system && <StatusPill label="Tizim" tint="slate" />}
                  <Typography variant="caption" color="text.secondary">
                    {c._count?.transactions ?? 0} ta
                  </Typography>
                  {!c.system && (
                    <Button
                      size="small"
                      color={c.active ? "inherit" : "primary"}
                      onClick={() =>
                        void run(async () => {
                          await post(`finance/categories/${c.id}/update`, { active: !c.active });
                          refresh();
                        })
                      }
                    >
                      {c.active ? "O‘chirish" : "Yoqish"}
                    </Button>
                  )}
                </Stack>
              ))}
            </Stack>
          </Box>
        ))}
      </Box>
    </FormDialog>
  );
}
