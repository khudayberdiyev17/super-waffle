import { useEffect, useState } from "react";
import {
  Alert,
  Box,
  Button,
  Checkbox,
  Drawer,
  FormControlLabel,
  IconButton,
  Link,
  Menu,
  MenuItem,
  Paper,
  Stack,
  Tab,
  Tabs,
  TextField,
  Tooltip,
  Typography,
} from "@mui/material";
import AddRounded from "@mui/icons-material/AddRounded";
import CloseRounded from "@mui/icons-material/CloseRounded";
import MoreVertRounded from "@mui/icons-material/MoreVertRounded";
import GroupAddOutlined from "@mui/icons-material/GroupAddOutlined";
import ReportProblemOutlined from "@mui/icons-material/ReportProblemOutlined";
import PeopleAltOutlined from "@mui/icons-material/PeopleAltOutlined";
import EventBusyOutlined from "@mui/icons-material/EventBusyOutlined";
import SavingsOutlined from "@mui/icons-material/SavingsOutlined";
import PaymentsOutlined from "@mui/icons-material/PaymentsOutlined";
import NoteAddOutlined from "@mui/icons-material/NoteAddOutlined";
import { post } from "../api";
import { DataTable, FormDialog, SearchField, SelectField, Toolbar, YearSelect, RELATIONS, qs, toast, todayIso, useAction, useClasses, useDebounced, useLoad, useSetup, type Column } from "../kit";
import { NameAvatar, PageHeader, StatCard, StatusPill, uzDate, uzDateTime } from "../ui";
import { tokens } from "../theme";
import { Amount, MoneyField, MonthField, StudentSearch, TxDialog, monthName, num, short, som, thisMonthKey, type StudentOption, type Tx, type TxPreset } from "./Finance";

type Guardian = { fullName: string; phone: string; relation: string };
type ContractRow = {
  id: string;
  number: string;
  monthlyFee: number;
  discount: number;
  startsOn: string;
  endsOn: string;
  months: number;
  total: number;
  closedAt: string | null;
  note: string;
  student: { id: string; fullName: string; code: string; archivedAt: string | null };
  schoolClass: { id: string; name: string } | null;
  charged: number;
  paid: number;
  balance: number;
};
type NoContractRow = { student: { id: string; fullName: string; code: string }; schoolClass: { id: string; name: string } | null };
type ContractsResponse = { mode: "contracts" | "none"; items: (ContractRow | NoContractRow)[]; total: number; counts: { active: number; closed: number; none: number } };

/** Balance badge: red debt, neutral zero, blue advance. */
function BalanceCell({ balance }: { balance: number }) {
  if (balance > 0) return <Amount value={balance} kind="DEBT" />;
  if (balance < 0)
    return (
      <Tooltip title="Oldindan to‘langan">
        <Typography component="span" sx={{ color: tokens.primaryDark, fontWeight: 600, fontVariantNumeric: "tabular-nums" }}>
          +{num(-balance)}
        </Typography>
      </Tooltip>
    );
  return <StatusPill label="To‘langan" tint="green" />;
}

/* ───────────── Shartnomalar ───────────── */
export function ContractsPage() {
  const setup = useSetup();
  const classes = useClasses(setup.yearId);
  const [tab, setTab] = useState<"active" | "closed" | "none">("active");
  const [classId, setClassId] = useState("");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const dq = useDebounced(q);
  const path = setup.yearId ? `finance/contracts${qs({ yearId: setup.yearId, status: tab, classId, q: dq, page })}` : null;
  const { data, loading, error, reload } = useLoad<ContractsResponse>(path);
  useEffect(() => setPage(1), [tab, classId, dq, setup.yearId]);
  const [create, setCreate] = useState<{ student?: StudentOption | null } | null>(null);
  const [bulk, setBulk] = useState(false);
  const [edit, setEdit] = useState<ContractRow | null>(null);
  const [closing, setClosing] = useState<ContractRow | null>(null);
  const [ledger, setLedger] = useState<string | null>(null);
  const [menu, setMenu] = useState<{ el: HTMLElement; c: ContractRow } | null>(null);
  const year = setup.years.find((y) => y.id === setup.yearId);
  const contractCols: Column<ContractRow>[] = [
    { key: "no", label: "№", width: 100, render: (c) => <Typography variant="body2" sx={{ fontVariantNumeric: "tabular-nums", fontWeight: 600 }}>{c.number}</Typography> },
    {
      key: "student",
      label: "O‘quvchi",
      render: (c) => (
        <Stack direction="row" gap={1.25} alignItems="center">
          <NameAvatar name={c.student.fullName} size={30} />
          <Box sx={{ minWidth: 0 }}>
            <Typography sx={{ fontWeight: 600 }} noWrap>
              {c.student.fullName}
            </Typography>
            <Typography variant="caption" color="text.secondary">
              {c.student.code}
              {c.schoolClass ? ` · ${c.schoolClass.name}` : ""}
            </Typography>
          </Box>
        </Stack>
      ),
    },
    { key: "period", label: "Muddat", render: (c) => <Typography variant="body2" sx={{ whiteSpace: "nowrap" }}>{monthName(c.startsOn, true)} – {monthName(c.endsOn, true)} <Box component="span" sx={{ color: tokens.muted }}>· {c.months} oy</Box></Typography> },
    {
      key: "fee",
      label: "Oylik",
      align: "right",
      render: (c) => (
        <Box>
          <Amount value={c.monthlyFee - c.discount} />
          {c.discount > 0 && (
            <Typography variant="caption" sx={{ display: "block", color: tokens.muted, fontVariantNumeric: "tabular-nums" }}>
              chegirma {num(c.discount)}
            </Typography>
          )}
        </Box>
      ),
    },
    { key: "total", label: "Shartnoma summasi", align: "right", render: (c) => <Amount value={c.total} /> },
    { key: "paid", label: "To‘langan", align: "right", render: (c) => <Amount value={c.paid} kind="INCOME" /> },
    { key: "bal", label: "Qarz", align: "right", render: (c) => <BalanceCell balance={c.balance} /> },
    {
      key: "act",
      label: "",
      width: 48,
      render: (c) => (
        <IconButton
          size="small"
          aria-label="Shartnoma amallari"
          onClick={(e) => {
            e.stopPropagation();
            setMenu({ el: e.currentTarget, c });
          }}
        >
          <MoreVertRounded fontSize="small" />
        </IconButton>
      ),
    },
  ];
  const noneCols: Column<NoContractRow>[] = [
    {
      key: "student",
      label: "O‘quvchi",
      render: (r) => (
        <Stack direction="row" gap={1.25} alignItems="center">
          <NameAvatar name={r.student.fullName} size={30} />
          <Box>
            <Typography sx={{ fontWeight: 600 }}>{r.student.fullName}</Typography>
            <Typography variant="caption" color="text.secondary">{r.student.code}</Typography>
          </Box>
        </Stack>
      ),
    },
    { key: "class", label: "Sinf", render: (r) => r.schoolClass?.name ?? "—" },
    {
      key: "act",
      label: "",
      align: "right",
      render: (r) => (
        <Button size="small" startIcon={<AddRounded />} onClick={() => setCreate({ student: { id: r.student.id, fullName: r.student.fullName, code: r.student.code, currentClass: r.schoolClass } })}>
          Shartnoma tuzish
        </Button>
      ),
    },
  ];
  return (
    <Box>
      <PageHeader
        title="Shartnomalar"
        actions={
          <>
            <Button variant="outlined" startIcon={<GroupAddOutlined />} onClick={() => setBulk(true)} disabled={!setup.yearId}>
              Sinf uchun
            </Button>
            <Button variant="contained" startIcon={<AddRounded />} onClick={() => setCreate({})} disabled={!setup.yearId}>
              Shartnoma tuzish
            </Button>
          </>
        }
      />
      <Tabs value={tab} onChange={(_, v) => setTab(v)} sx={{ mb: 2, borderBottom: `1px solid ${tokens.border}` }}>
        <Tab value="active" label={`Faol · ${data?.counts.active ?? "…"}`} />
        <Tab value="closed" label={`Yopilgan · ${data?.counts.closed ?? "…"}`} />
        <Tab value="none" label={`Shartnomasiz · ${data?.counts.none ?? "…"}`} sx={data?.counts.none ? { color: tokens.warning } : undefined} />
      </Tabs>
      <Toolbar>
        <YearSelect years={setup.years} value={setup.yearId} onChange={setup.setYearId} />
        <SelectField size="small" label="Sinf" value={classId} onChange={setClassId} empty="Barcha sinflar" options={(classes.data ?? []).map((c) => ({ value: c.id, label: c.name }))} sx={{ minWidth: 150 }} />
        <SearchField value={q} onChange={setQ} placeholder={tab === "none" ? "O‘quvchi ismi" : "Ism yoki shartnoma raqami"} />
      </Toolbar>
      {tab === "none" && !!data?.counts.none && (
        <Alert severity="warning" sx={{ mb: 2 }}>
          Bu o‘quvchilar {year?.name} o‘quv yilida sinfga biriktirilgan, lekin shartnomasi yo‘q. Ularga to‘lov hisoblanmaydi.
        </Alert>
      )}
      {data?.mode === "none" ? (
        <DataTable columns={noneCols} rows={data.items as NoContractRow[]} loading={loading} error={error} rowKey={(r) => r.student.id} page={page} total={data.total} onPage={setPage} empty="Hammaning shartnomasi bor" minWidth={600} />
      ) : (
        <DataTable
          columns={contractCols}
          rows={data?.mode === "contracts" ? (data.items as ContractRow[]) : loading ? null : []}
          loading={loading}
          error={error}
          rowKey={(c) => c.id}
          onRowClick={(c) => setLedger(c.student.id)}
          page={page}
          total={data?.total}
          onPage={setPage}
          empty={tab === "closed" ? "Yopilgan shartnoma yo‘q" : "Shartnoma topilmadi"}
          emptyHint={tab === "active" ? "“Shartnoma tuzish” yoki butun sinf uchun “Sinf uchun” tugmasidan foydalaning." : undefined}
          minWidth={1050}
        />
      )}
      <Menu anchorEl={menu?.el} open={!!menu} onClose={() => setMenu(null)}>
        <MenuItem onClick={() => (setLedger(menu!.c.student.id), setMenu(null))}>Hisob-kitobni ochish</MenuItem>
        {!menu?.c.closedAt && <MenuItem onClick={() => (setEdit(menu!.c), setMenu(null))}>Tahrirlash</MenuItem>}
        {!menu?.c.closedAt && (
          <MenuItem sx={{ color: tokens.danger }} onClick={() => (setClosing(menu!.c), setMenu(null))}>
            Shartnomani yopish
          </MenuItem>
        )}
      </Menu>
      <ContractDialog
        open={!!create || !!edit}
        yearId={setup.yearId}
        yearRange={year ? [year.startsOn.slice(0, 7), year.endsOn.slice(0, 7)] : null}
        student={create?.student ?? null}
        contract={edit}
        onClose={() => (setCreate(null), setEdit(null))}
        onDone={() => (setCreate(null), setEdit(null), void reload())}
      />
      <BulkDialog
        open={bulk}
        yearId={setup.yearId}
        yearRange={year ? [year.startsOn.slice(0, 7), year.endsOn.slice(0, 7)] : null}
        classes={classes.data ?? []}
        onClose={() => setBulk(false)}
        onDone={() => (setBulk(false), void reload())}
      />
      <CloseDialog contract={closing} onClose={() => setClosing(null)} onDone={() => (setClosing(null), void reload())} />
      <LedgerDrawer studentId={ledger} onClose={() => setLedger(null)} onChanged={() => void reload()} />
    </Box>
  );
}

function TermsFields({
  fee,
  setFee,
  discount,
  setDiscount,
  start,
  setStart,
  end,
  setEnd,
}: {
  fee: number | "";
  setFee: (v: number | "") => void;
  discount: number | "";
  setDiscount: (v: number | "") => void;
  start: string;
  setStart: (v: string) => void;
  end: string;
  setEnd: (v: string) => void;
}) {
  const months = start && end && end >= start ? (Number(end.slice(0, 4)) - Number(start.slice(0, 4))) * 12 + Number(end.slice(5)) - Number(start.slice(5)) + 1 : 0;
  const net = (fee || 0) - (discount || 0);
  return (
    <>
      <Stack direction={{ xs: "column", sm: "row" }} gap={2}>
        <MoneyField label="Oylik to‘lov" value={fee} onChange={setFee} required fullWidth />
        <MoneyField label="Oylik chegirma" value={discount} onChange={setDiscount} fullWidth helperText="Masalan, aka-uka yoki imtiyoz uchun" />
      </Stack>
      <Stack direction={{ xs: "column", sm: "row" }} gap={2}>
        <MonthField label="Birinchi oy" value={start} onChange={setStart} required fullWidth />
        <MonthField label="Oxirgi oy" value={end} onChange={setEnd} required fullWidth />
      </Stack>
      {months > 0 && net > 0 && (
        <Paper variant="outlined" sx={{ p: 1.5, bgcolor: tokens.surface, display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 1 }}>
          <Typography variant="body2" color="text.secondary">
            {months} oy × {som(net)}
          </Typography>
          <Typography variant="body2" sx={{ fontWeight: 700 }}>
            Jami: {som(months * net)}
          </Typography>
        </Paper>
      )}
    </>
  );
}

function ContractDialog({
  open,
  yearId,
  yearRange,
  student: initialStudent,
  contract,
  onClose,
  onDone,
}: {
  open: boolean;
  yearId: string;
  yearRange: [string, string] | null;
  student: StudentOption | null;
  contract: ContractRow | null;
  onClose: () => void;
  onDone: () => void;
}) {
  const { busy, error, setError, run } = useAction();
  const [student, setStudent] = useState<StudentOption | null>(null);
  const [fee, setFee] = useState<number | "">("");
  const [discount, setDiscount] = useState<number | "">("");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [note, setNote] = useState("");
  const [recalc, setRecalc] = useState(false);
  useEffect(() => {
    if (!open) return;
    setError("");
    setRecalc(false);
    if (contract) {
      setStudent({ id: contract.student.id, fullName: contract.student.fullName, code: contract.student.code });
      setFee(contract.monthlyFee);
      setDiscount(contract.discount || "");
      setStart(contract.startsOn);
      setEnd(contract.endsOn);
      setNote(contract.note);
    } else {
      setStudent(initialStudent);
      setFee("");
      setDiscount("");
      setStart(yearRange?.[0] ?? thisMonthKey());
      setEnd(yearRange?.[1] ?? thisMonthKey());
      setNote("");
    }
  }, [open, contract, initialStudent, yearRange?.[0], yearRange?.[1], setError]); // eslint-disable-line react-hooks/exhaustive-deps
  const changedMoney = contract && (fee !== contract.monthlyFee || (discount || 0) !== contract.discount);
  return (
    <FormDialog
      open={open}
      title={contract ? `Shartnoma ${contract.number}` : "Yangi shartnoma"}
      subtitle={contract ? contract.student.fullName : "Oylik to‘lov har oy boshida o‘quvchi hisobiga yoziladi."}
      onClose={onClose}
      busy={busy}
      error={error}
      onSubmit={() => {
        if (!student) return setError("O‘quvchini tanlang");
        void run(async () => {
          const terms = { monthlyFee: fee || 0, discount: discount || 0, startsOn: start, endsOn: end, note };
          if (contract) await post(`finance/contracts/${contract.id}/update`, { ...terms, recalculate: recalc });
          else await post("finance/contracts", { ...terms, studentId: student.id, yearId });
          onDone();
        }, "Shartnoma saqlandi");
      }}
    >
      {!contract && <StudentSearch value={student} onChange={setStudent} />}
      <TermsFields fee={fee} setFee={setFee} discount={discount} setDiscount={setDiscount} start={start} setStart={setStart} end={end} setEnd={setEnd} />
      <TextField label="Izoh" value={note} onChange={(e) => setNote(e.target.value)} multiline minRows={2} slotProps={{ htmlInput: { maxLength: 300 } }} />
      {changedMoney && (
        <FormControlLabel
          control={<Checkbox checked={recalc} onChange={(e) => setRecalc(e.target.checked)} />}
          label="Allaqachon hisoblangan oylarni ham yangi summa bilan qayta hisoblash"
        />
      )}
      {changedMoney && !recalc && <Alert severity="info">Yangi summa faqat hali hisoblanmagan oylarga qo‘llanadi.</Alert>}
    </FormDialog>
  );
}

function BulkDialog({ open, yearId, yearRange, classes, onClose, onDone }: { open: boolean; yearId: string; yearRange: [string, string] | null; classes: { id: string; name: string; _count?: { enrollments: number } }[]; onClose: () => void; onDone: () => void }) {
  const { busy, error, setError, run } = useAction();
  const [classId, setClassId] = useState("");
  const [fee, setFee] = useState<number | "">("");
  const [discount, setDiscount] = useState<number | "">("");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  useEffect(() => {
    if (!open) return;
    setError("");
    setClassId("");
    setFee("");
    setDiscount("");
    setStart(yearRange?.[0] ?? thisMonthKey());
    setEnd(yearRange?.[1] ?? thisMonthKey());
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <FormDialog
      open={open}
      title="Sinf uchun shartnomalar"
      subtitle="Sinfdagi shartnomasi yo‘q har bir o‘quvchiga bir xil shartnoma tuziladi. Mavjud shartnomalar o‘zgarmaydi."
      onClose={onClose}
      busy={busy}
      error={error}
      submitLabel="Tuzish"
      onSubmit={() =>
        void run(async () => {
          const r = await post("finance/contracts/bulk", { classId, yearId, monthlyFee: fee || 0, discount: discount || 0, startsOn: start, endsOn: end });
          onDone();
          return r;
        }).then((r) => r && alertDone(r))
      }
    >
      <SelectField label="Sinf" value={classId} onChange={setClassId} options={classes.map((c) => ({ value: c.id, label: `${c.name}${c._count ? ` · ${c._count.enrollments} o‘quvchi` : ""}` }))} required />
      <TermsFields fee={fee} setFee={setFee} discount={discount} setDiscount={setDiscount} start={start} setStart={setStart} end={end} setEnd={setEnd} />
    </FormDialog>
  );
}
function alertDone(r: { created: number; skipped: number }) {
  toast(`${r.created} ta shartnoma tuzildi${r.skipped ? `, ${r.skipped} tasi oldindan bor edi` : ""}`, r.created ? "success" : "info");
}

function CloseDialog({ contract, onClose, onDone }: { contract: ContractRow | null; onClose: () => void; onDone: () => void }) {
  const { busy, error, setError, run } = useAction();
  const [last, setLast] = useState("");
  const [reason, setReason] = useState("");
  useEffect(() => {
    if (!contract) return;
    setError("");
    setReason("");
    const cur = thisMonthKey();
    setLast(cur < contract.startsOn ? contract.startsOn : cur > contract.endsOn ? contract.endsOn : cur);
  }, [contract, setError]);
  return (
    <FormDialog
      open={!!contract}
      title="Shartnomani yopish"
      subtitle={contract ? `${contract.number} · ${contract.student.fullName}` : undefined}
      onClose={onClose}
      busy={busy}
      error={error}
      submitLabel="Yopish"
      onSubmit={() =>
        void run(async () => {
          await post(`finance/contracts/${contract!.id}/close`, { lastMonth: last, reason });
          onDone();
        }, "Shartnoma yopildi")
      }
    >
      <Alert severity="warning">Tanlangan oydan keyingi oylar uchun to‘lov hisoblanmaydi va hisoblangan bo‘lsa olib tashlanadi. Bu amalni qaytarib bo‘lmaydi.</Alert>
      <MonthField label="Oxirgi to‘lanadigan oy" value={last} onChange={setLast} required slotProps={{ htmlInput: { min: contract?.startsOn, max: contract?.endsOn }, inputLabel: { shrink: true } }} />
      <TextField label="Sabab" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Masalan: boshqa maktabga o‘tdi" slotProps={{ htmlInput: { maxLength: 300 } }} />
    </FormDialog>
  );
}

/* ───────────── O‘quvchi hisob-kitobi (drawer) ───────────── */
type Ledger = {
  student: { id: string; fullName: string; code: string; phone: string | null; archivedAt: string | null };
  schoolClass: { name: string } | null;
  guardians: Guardian[];
  contracts: { id: string; number: string; monthlyFee: number; discount: number; startsOn: string; endsOn: string; closedAt: string | null; year: { name: string } }[];
  entries: { id: string; date: string; month?: string; label: string; charge: number; payment: number; balance: number; voided?: boolean; meta?: Tx }[];
  balance: number;
  notes: { id: string; text: string; promisedOn: string | null; createdAt: string; createdBy: { name: string } }[];
};
export function LedgerDrawer({ studentId, onClose, onChanged }: { studentId: string | null; onClose: () => void; onChanged?: () => void }) {
  const { data, loading, error, reload } = useLoad<Ledger>(studentId ? `finance/students/${studentId}/ledger` : null);
  const [tab, setTab] = useState<"ledger" | "notes">("ledger");
  const [pay, setPay] = useState<TxPreset | null>(null);
  const [noteOpen, setNoteOpen] = useState(false);
  useEffect(() => setTab("ledger"), [studentId]);
  const changed = () => {
    void reload();
    onChanged?.();
  };
  const s = data?.student;
  return (
    <Drawer anchor="right" open={!!studentId} onClose={onClose} slotProps={{ paper: { sx: { width: { xs: "100%", sm: 600 } } } }}>
      <Stack sx={{ height: "100%" }}>
        <Stack direction="row" gap={2} alignItems="center" sx={{ p: 2.5, borderBottom: `1px solid ${tokens.border}` }}>
          {s && <NameAvatar name={s.fullName} size={52} />}
          <Box sx={{ flex: 1, minWidth: 0 }}>
            <Typography variant="h5" component="h2" noWrap>
              {s?.fullName ?? "…"}
            </Typography>
            <Typography variant="body2" color="text.secondary">
              {s?.code}
              {data?.schoolClass ? ` · ${data.schoolClass.name}` : ""}
              {s?.archivedAt ? " · arxivda" : ""}
            </Typography>
          </Box>
          <IconButton aria-label="Yopish" onClick={onClose}>
            <CloseRounded />
          </IconButton>
        </Stack>
        {error && <Alert severity="error" sx={{ m: 2 }}>{error}</Alert>}
        {data && (
          <Box sx={{ p: 2.5, borderBottom: `1px solid ${tokens.border}` }}>
            <Stack direction="row" justifyContent="space-between" alignItems="flex-end" gap={2} flexWrap="wrap">
              <Box>
                <Typography variant="body2" color="text.secondary">
                  {data.balance > 0 ? "Qarz" : data.balance < 0 ? "Oldindan to‘langan" : "Balans"}
                </Typography>
                <Typography sx={{ fontFamily: tokens.heading, fontSize: "1.75rem", fontWeight: 600, fontVariantNumeric: "tabular-nums", color: data.balance > 0 ? tokens.danger : data.balance < 0 ? tokens.primaryDark : tokens.success }}>
                  {som(Math.abs(data.balance))}
                </Typography>
              </Box>
              <Stack direction="row" gap={1}>
                <Button variant="outlined" startIcon={<NoteAddOutlined />} onClick={() => setNoteOpen(true)}>
                  Izoh / va’da
                </Button>
                <Button
                  variant="contained"
                  startIcon={<PaymentsOutlined />}
                  onClick={() => setPay({ kind: "INCOME", lockKind: true, categorySystem: "TUITION", student: { id: s!.id, fullName: s!.fullName, code: s!.code }, amount: data.balance > 0 ? data.balance : undefined })}
                >
                  To‘lov qabul qilish
                </Button>
              </Stack>
            </Stack>
            <Stack gap={0.5} sx={{ mt: 2 }}>
              {data.contracts.map((c) => (
                <Typography key={c.id} variant="body2" color="text.secondary">
                  Shartnoma <b style={{ color: tokens.fg }}>{c.number}</b> · {c.year.name} · {som(c.monthlyFee - c.discount)}/oy · {monthName(c.startsOn, true)} – {monthName(c.endsOn, true)}
                  {c.closedAt ? " · yopilgan" : ""}
                </Typography>
              ))}
              {!data.contracts.length && <Alert severity="warning">Shartnoma tuzilmagan: oylik to‘lov hisoblanmaydi.</Alert>}
              {data.guardians.map((g) => (
                <Typography key={g.phone + g.fullName} variant="body2" color="text.secondary">
                  {RELATIONS[g.relation] ?? "Ota-ona"}: {g.fullName} ·{" "}
                  <Link href={`tel:${g.phone}`} underline="hover">
                    {g.phone}
                  </Link>
                </Typography>
              ))}
            </Stack>
          </Box>
        )}
        <Tabs value={tab} onChange={(_, v) => setTab(v)} sx={{ px: 2, borderBottom: `1px solid ${tokens.border}` }}>
          <Tab value="ledger" label="Hisob-kitob" />
          <Tab value="notes" label={`Izohlar${data?.notes.length ? ` · ${data.notes.length}` : ""}`} />
        </Tabs>
        <Box sx={{ flex: 1, overflow: "auto" }}>
          {loading && !data && <Typography sx={{ p: 3 }} color="text.secondary">Yuklanmoqda…</Typography>}
          {tab === "ledger" &&
            data &&
            (data.entries.length ? (
              data.entries.map((e) => (
                <Stack key={e.id} direction="row" alignItems="center" gap={2} sx={{ px: 2.5, py: 1.25, borderBottom: `1px solid ${tokens.border}`, opacity: e.voided ? 0.55 : 1 }}>
                  <Box sx={{ flex: 1, minWidth: 0 }}>
                    <Typography variant="body2" sx={{ fontWeight: 600, textDecoration: e.voided ? "line-through" : undefined }}>
                      {e.month ? `${monthName(e.month)} · oylik to‘lov` : e.label}
                    </Typography>
                    <Typography variant="caption" color="text.secondary">
                      {uzDate(e.date, { year: true })}
                      {e.meta?.note ? ` · ${e.meta.note}` : ""}
                      {e.voided ? ` · bekor qilingan` : ""}
                    </Typography>
                  </Box>
                  <Box sx={{ width: 110, textAlign: "right" }}>{e.charge ? <Amount value={e.charge} kind="EXPENSE" strike={e.voided} /> : <Amount value={e.payment} kind="INCOME" strike={e.voided} />}</Box>
                  <Typography variant="caption" sx={{ width: 100, textAlign: "right", color: e.balance > 0 ? tokens.danger : tokens.muted, fontVariantNumeric: "tabular-nums" }}>
                    {e.balance > 0 ? `qarz ${num(e.balance)}` : e.balance < 0 ? `avans ${num(-e.balance)}` : "0"}
                  </Typography>
                </Stack>
              ))
            ) : (
              <Typography sx={{ p: 3 }} color="text.secondary">
                Hali hisoblangan oy yoki to‘lov yo‘q.
              </Typography>
            ))}
          {tab === "notes" &&
            data &&
            (data.notes.length ? (
              data.notes.map((n) => (
                <Box key={n.id} sx={{ px: 2.5, py: 1.5, borderBottom: `1px solid ${tokens.border}` }}>
                  <Typography variant="body2">{n.text}</Typography>
                  <Stack direction="row" gap={1} alignItems="center" sx={{ mt: 0.5 }} flexWrap="wrap">
                    {n.promisedOn && <StatusPill label={`Va’da: ${uzDate(n.promisedOn, { year: true })}`} tint={n.promisedOn.slice(0, 10) < todayIso() ? "red" : "orange"} />}
                    <Typography variant="caption" color="text.secondary">
                      {n.createdBy.name} · {uzDateTime(n.createdAt)}
                    </Typography>
                  </Stack>
                </Box>
              ))
            ) : (
              <Typography sx={{ p: 3 }} color="text.secondary">
                Ota-ona bilan suhbatlar va to‘lov va’dalarini shu yerga yozing.
              </Typography>
            ))}
        </Box>
      </Stack>
      <TxDialog preset={pay} onClose={() => setPay(null)} onDone={() => (setPay(null), changed())} />
      <NoteDialog studentId={noteOpen ? studentId : null} onClose={() => setNoteOpen(false)} onDone={() => (setNoteOpen(false), changed())} />
    </Drawer>
  );
}

function NoteDialog({ studentId, onClose, onDone }: { studentId: string | null; onClose: () => void; onDone: () => void }) {
  const { busy, error, setError, run } = useAction();
  const [text, setText] = useState("");
  const [promisedOn, setPromisedOn] = useState("");
  useEffect(() => {
    setText("");
    setPromisedOn("");
    setError("");
  }, [studentId, setError]);
  return (
    <FormDialog
      open={!!studentId}
      title="Izoh yoki to‘lov va’dasi"
      onClose={onClose}
      busy={busy}
      error={error}
      onSubmit={() =>
        void run(async () => {
          await post(`finance/students/${studentId}/notes`, { text, promisedOn: promisedOn || null });
          onDone();
        }, "Izoh saqlandi")
      }
    >
      <TextField label="Izoh" value={text} onChange={(e) => setText(e.target.value)} required multiline minRows={3} autoFocus placeholder="Masalan: otasi bilan gaplashildi, oy oxirigacha to‘laydi" slotProps={{ htmlInput: { maxLength: 500 } }} />
      <TextField type="date" label="Va’da qilingan sana (ixtiyoriy)" value={promisedOn} onChange={(e) => setPromisedOn(e.target.value)} slotProps={{ inputLabel: { shrink: true }, htmlInput: { min: todayIso() } }} />
    </FormDialog>
  );
}

/* ───────────── Qarzdorlar ───────────── */
type DebtorRow = {
  student: { id: string; fullName: string; code: string; archived: boolean };
  schoolClass: { id: string; name: string } | null;
  guardians: Guardian[];
  charged: number;
  paid: number;
  balance: number;
  monthsOwed: number | null;
  lastPayment: { occurredOn: string; amount: number } | null;
  lastNote: { text: string; promisedOn: string | null; createdAt: string } | null;
  promise: "overdue" | "today" | "upcoming" | null;
};
export function DebtorsPage() {
  const setup = useSetup();
  const classes = useClasses(setup.yearId);
  const [classId, setClassId] = useState("");
  const [q, setQ] = useState("");
  const [min, setMin] = useState("");
  const [page, setPage] = useState(1);
  const dq = useDebounced(q);
  const { data, loading, error, reload } = useLoad<{ items: DebtorRow[]; total: number; summary: { debt: number; students: number; overdue: number; today: number; advance: number } }>(
    `finance/debtors${qs({ classId, q: dq, min, page })}`,
  );
  useEffect(() => setPage(1), [classId, dq, min]);
  const [ledger, setLedger] = useState<string | null>(null);
  const [pay, setPay] = useState<TxPreset | null>(null);
  const cols: Column<DebtorRow>[] = [
    {
      key: "student",
      label: "O‘quvchi",
      render: (r) => (
        <Stack direction="row" gap={1.25} alignItems="center">
          <NameAvatar name={r.student.fullName} size={30} />
          <Box sx={{ minWidth: 0 }}>
            <Typography sx={{ fontWeight: 600 }} noWrap>
              {r.student.fullName}
            </Typography>
            <Typography variant="caption" color="text.secondary">
              {r.student.code}
              {r.schoolClass ? ` · ${r.schoolClass.name}` : ""}
              {r.student.archived ? " · arxivda" : ""}
            </Typography>
          </Box>
        </Stack>
      ),
    },
    {
      key: "parent",
      label: "Ota-ona",
      render: (r) =>
        r.guardians[0] ? (
          <Box onClick={(e) => e.stopPropagation()}>
            <Typography variant="body2" noWrap>
              {r.guardians[0].fullName}
            </Typography>
            <Link href={`tel:${r.guardians[0].phone}`} variant="caption" underline="hover">
              {r.guardians[0].phone}
            </Link>
          </Box>
        ) : (
          <Typography variant="caption" color="text.secondary">
            Kiritilmagan
          </Typography>
        ),
    },
    {
      key: "debt",
      label: "Qarz",
      align: "right",
      render: (r) => (
        <Box>
          <Amount value={r.balance} kind="DEBT" strong />
          {r.monthsOwed !== null && (
            <Typography variant="caption" sx={{ display: "block", color: tokens.muted }}>
              ≈ {r.monthsOwed.toLocaleString("ru-RU")} oylik
            </Typography>
          )}
        </Box>
      ),
    },
    {
      key: "last",
      label: "Oxirgi to‘lov",
      render: (r) =>
        r.lastPayment ? (
          <Box>
            <Typography variant="body2">{uzDate(r.lastPayment.occurredOn, { year: true })}</Typography>
            <Typography variant="caption" color="text.secondary" sx={{ fontVariantNumeric: "tabular-nums" }}>
              {num(r.lastPayment.amount)}
            </Typography>
          </Box>
        ) : (
          <Typography variant="caption" color="text.secondary">
            To‘lov qilmagan
          </Typography>
        ),
    },
    {
      key: "note",
      label: "Izoh / va’da",
      render: (r) =>
        r.lastNote ? (
          <Box sx={{ maxWidth: 260 }}>
            {r.promise && (
              <StatusPill
                label={r.promise === "overdue" ? `Va’da o‘tdi · ${uzDate(r.lastNote.promisedOn!)}` : r.promise === "today" ? "Va’da: bugun" : `Va’da · ${uzDate(r.lastNote.promisedOn!)}`}
                tint={r.promise === "overdue" ? "red" : r.promise === "today" ? "orange" : "blue"}
              />
            )}
            <Typography variant="caption" color="text.secondary" component="p" noWrap sx={{ mt: 0.25 }}>
              {r.lastNote.text}
            </Typography>
          </Box>
        ) : (
          <Typography variant="caption" color="text.secondary">
            —
          </Typography>
        ),
    },
    {
      key: "act",
      label: "",
      align: "right",
      render: (r) => (
        <Button
          size="small"
          variant="outlined"
          onClick={(e) => {
            e.stopPropagation();
            setPay({ kind: "INCOME", lockKind: true, categorySystem: "TUITION", student: { id: r.student.id, fullName: r.student.fullName, code: r.student.code }, amount: r.balance });
          }}
        >
          To‘lov
        </Button>
      ),
    },
  ];
  const sm = data?.summary;
  return (
    <Box>
      <PageHeader title="Qarzdorlar bilan ishlash" />
      <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr 1fr", lg: "repeat(4, 1fr)" }, gap: 2, mb: 3 }}>
        <StatCard icon={<ReportProblemOutlined />} label="Umumiy qarz" value={sm ? short(sm.debt) : "—"} hint={sm ? som(sm.debt) : undefined} tint="red" loading={loading && !data} />
        <StatCard icon={<PeopleAltOutlined />} label="Qarzdor o‘quvchilar" value={sm?.students ?? "—"} tint="orange" loading={loading && !data} />
        <StatCard icon={<EventBusyOutlined />} label="Va’da muddati o‘tgan" value={sm?.overdue ?? "—"} hint={sm?.today ? `Bugun: ${sm.today} ta va’da` : "Bugun va’da yo‘q"} tint="violet" loading={loading && !data} />
        <StatCard icon={<SavingsOutlined />} label="Oldindan to‘langan" value={sm ? short(sm.advance) : "—"} hint="Kelgusi oylar hisobiga" tint="blue" loading={loading && !data} />
      </Box>
      <Toolbar>
        <SelectField size="small" label="Sinf" value={classId} onChange={setClassId} empty="Barcha sinflar" options={(classes.data ?? []).map((c) => ({ value: c.id, label: c.name }))} sx={{ minWidth: 150 }} />
        <SelectField
          size="small"
          label="Qarz miqdori"
          value={min}
          onChange={setMin}
          empty="Har qanday"
          options={[
            { value: "1000000", label: "1 mln dan ortiq" },
            { value: "3000000", label: "3 mln dan ortiq" },
            { value: "5000000", label: "5 mln dan ortiq" },
            { value: "10000000", label: "10 mln dan ortiq" },
          ]}
          sx={{ minWidth: 170 }}
        />
        <SearchField value={q} onChange={setQ} placeholder="O‘quvchi ismi yoki ID" />
      </Toolbar>
      <DataTable
        columns={cols}
        rows={data?.items}
        loading={loading}
        error={error}
        rowKey={(r) => r.student.id}
        onRowClick={(r) => setLedger(r.student.id)}
        page={page}
        total={data?.total}
        onPage={setPage}
        empty="Qarzdor yo‘q"
        emptyHint="Barcha shartnomalar bo‘yicha to‘lovlar o‘z vaqtida tushgan."
        minWidth={1000}
      />
      <LedgerDrawer studentId={ledger} onClose={() => setLedger(null)} onChanged={() => void reload()} />
      <TxDialog preset={pay} onClose={() => setPay(null)} onDone={() => (setPay(null), void reload())} />
    </Box>
  );
}
