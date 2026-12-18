import { useState } from "react";
import { Alert, Box, Paper, Stack, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, TextField, ToggleButton, ToggleButtonGroup, Tooltip, Typography } from "@mui/material";
import TrendingUpRounded from "@mui/icons-material/TrendingUpRounded";
import TrendingDownRounded from "@mui/icons-material/TrendingDownRounded";
import AccountBalanceWalletOutlined from "@mui/icons-material/AccountBalanceWalletOutlined";
import PercentRounded from "@mui/icons-material/PercentRounded";
import LoginRounded from "@mui/icons-material/LoginRounded";
import LogoutRounded from "@mui/icons-material/LogoutRounded";
import { Toolbar, todayIso, useLoad } from "../kit";
import { IconTile, PageHeader, Section, StatCard, uzDate } from "../ui";
import { tokens } from "../theme";
import { ACCOUNT_TYPES, FLOW, MonthField, monthName, num, short, som, shiftMonth, thisMonthKey, type AccountType } from "./Finance";

/** Grouped in/out bars per period with legend and per-bar tooltip (one y-scale). */
function FlowBars({ items, label }: { items: { key: string; label: string; in: number; out: number }[]; label: string }) {
  const max = Math.max(1, ...items.flatMap((i) => [i.in, i.out]));
  const dense = items.length > 16;
  return (
    <Box role="img" aria-label={label}>
      <Stack direction="row" gap={2} sx={{ mb: 1.5 }}>
        {[
          { c: FLOW.in, t: "Kirim" },
          { c: FLOW.out, t: "Chiqim" },
        ].map((l) => (
          <Stack key={l.t} direction="row" gap={0.75} alignItems="center">
            <Box sx={{ width: 10, height: 10, borderRadius: 0.5, bgcolor: l.c }} />
            <Typography variant="caption" color="text.secondary">
              {l.t}
            </Typography>
          </Stack>
        ))}
      </Stack>
      <Box sx={{ overflowX: "auto" }}>
        <Stack direction="row" alignItems="flex-end" gap={dense ? 0.5 : 1.5} sx={{ height: 200, minWidth: items.length * (dense ? 18 : 56), borderBottom: `1px solid ${tokens.border}`, px: 0.5 }}>
          {items.map((i) => (
            <Tooltip key={i.key} title={`${i.label}: kirim ${num(i.in)} · chiqim ${num(i.out)} · farq ${num(i.in - i.out)}`} placement="top">
              <Stack direction="row" alignItems="flex-end" gap="2px" sx={{ flex: 1, height: "100%", cursor: "default", "&:hover > div": { opacity: 0.85 } }}>
                <Box sx={{ flex: 1, height: `${(i.in / max) * 100}%`, minHeight: i.in ? 2 : 0, bgcolor: FLOW.in, borderRadius: "4px 4px 0 0" }} />
                <Box sx={{ flex: 1, height: `${(i.out / max) * 100}%`, minHeight: i.out ? 2 : 0, bgcolor: FLOW.out, borderRadius: "4px 4px 0 0" }} />
              </Stack>
            </Tooltip>
          ))}
        </Stack>
        <Stack direction="row" gap={dense ? 0.5 : 1.5} sx={{ minWidth: items.length * (dense ? 18 : 56), px: 0.5, mt: 0.75 }}>
          {items.map((i, n) => (
            <Typography key={i.key} variant="caption" color="text.secondary" sx={{ flex: 1, textAlign: "center", whiteSpace: "nowrap", visibility: dense && n % 5 !== 0 ? "hidden" : undefined }}>
              {i.label}
            </Typography>
          ))}
        </Stack>
      </Box>
    </Box>
  );
}

const cellNum = { fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" } as const;
const sticky = { position: "sticky", left: 0, bgcolor: tokens.card, zIndex: 1, minWidth: 220 } as const;

/* ───────────── Foyda va zarar (P&L) ───────────── */
type PL = {
  months: string[];
  income: { id: string; name: string; values: number[]; total: number }[];
  expense: { id: string; name: string; values: number[]; total: number }[];
  totals: { income: number[]; expense: number[]; net: number[] };
  accrued: number[];
};
export function ProfitLossPage() {
  const [to, setTo] = useState(thisMonthKey());
  const [from, setFrom] = useState(shiftMonth(thisMonthKey(), -5));
  const valid = from && to && from <= to;
  const { data, loading, error } = useLoad<PL>(valid ? `finance/reports/pl?from=${from}&to=${to}` : null);
  const sum = (a: number[] = []) => a.reduce((x, y) => x + y, 0);
  const inc = sum(data?.totals.income),
    exp = sum(data?.totals.expense),
    net = inc - exp;
  const margin = inc ? Math.round((net / inc) * 100) : null;
  const tuition = data?.income.find((r) => r.name === "O‘qish to‘lovi");
  const row = (label: string, values: number[], opts: { bold?: boolean; tone?: "in" | "out" | "net"; indent?: boolean } = {}) => (
    <TableRow key={label} sx={opts.bold ? { "& td": { fontWeight: 700, bgcolor: tokens.surface } } : undefined}>
      <TableCell sx={{ ...sticky, pl: opts.indent ? 4 : 2, ...(opts.bold ? { bgcolor: tokens.surface } : {}) }}>{label}</TableCell>
      {values.map((v, i) => (
        <TableCell key={i} align="right" sx={{ ...cellNum, color: opts.tone === "net" ? (v < 0 ? tokens.danger : tokens.success) : undefined }}>
          {v ? (opts.tone === "net" && v < 0 ? "−" : "") + num(Math.abs(v)) : "—"}
        </TableCell>
      ))}
      <TableCell align="right" sx={{ ...cellNum, fontWeight: 700 }}>
        {(() => {
          const t = sum(values);
          return (opts.tone === "net" && t < 0 ? "−" : "") + num(Math.abs(t));
        })()}
      </TableCell>
    </TableRow>
  );
  return (
    <Box>
      <PageHeader title="Moliya hisobotlari (P&L)" />
      <Toolbar>
        <MonthField size="small" label="Dan" value={from} onChange={setFrom} />
        <MonthField size="small" label="Gacha" value={to} onChange={setTo} />
        <ToggleButtonGroup
          exclusive
          size="small"
          value=""
          onChange={(_, v: number) => {
            if (!v) return;
            setTo(thisMonthKey());
            setFrom(shiftMonth(thisMonthKey(), -(v - 1)));
          }}
        >
          <ToggleButton value={3}>3 oy</ToggleButton>
          <ToggleButton value={6}>6 oy</ToggleButton>
          <ToggleButton value={12}>12 oy</ToggleButton>
        </ToggleButtonGroup>
      </Toolbar>
      {!valid && <Alert severity="warning" sx={{ mb: 2 }}>Davrni to‘g‘ri tanlang.</Alert>}
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr 1fr", lg: "repeat(4, 1fr)" }, gap: 2, mb: 3 }}>
        <StatCard icon={<TrendingUpRounded />} label="Jami kirim" value={data ? short(inc) : "—"} hint={tuition ? `O‘qish to‘lovi: ${short(tuition.total)}` : undefined} tint="blue" loading={loading && !data} />
        <StatCard icon={<TrendingDownRounded />} label="Jami chiqim" value={data ? short(exp) : "—"} tint="orange" loading={loading && !data} />
        <StatCard icon={<AccountBalanceWalletOutlined />} label="Sof natija" value={data ? (net < 0 ? "−" : "") + short(Math.abs(net)) : "—"} hint={data ? som(net) : undefined} tint={net < 0 ? "red" : "green"} loading={loading && !data} />
        <StatCard icon={<PercentRounded />} label="Rentabellik" value={margin === null ? "—" : `${margin}%`} hint="Sof natija / kirim" tint="violet" loading={loading && !data} />
      </Box>
      {data && (
        <>
          <Section title="Oylar bo‘yicha" sx={{ mb: 3 }}>
            <FlowBars label="Oylar bo‘yicha kirim va chiqim" items={data.months.map((m, i) => ({ key: m, label: monthName(m, true), in: data.totals.income[i], out: data.totals.expense[i] }))} />
          </Section>
          <Paper variant="outlined" sx={{ overflow: "hidden" }}>
            <TableContainer>
              <Table size="small" sx={{ minWidth: 300 + data.months.length * 120 }}>
                <TableHead>
                  <TableRow>
                    <TableCell sx={sticky}>Moddalar</TableCell>
                    {data.months.map((m) => (
                      <TableCell key={m} align="right" sx={{ whiteSpace: "nowrap" }}>
                        {monthName(m, true)}
                      </TableCell>
                    ))}
                    <TableCell align="right">Jami</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {row("Kirimlar", data.totals.income, { bold: true })}
                  {data.income.map((r) => row(r.name, r.values, { indent: true }))}
                  {row("Chiqimlar", data.totals.expense, { bold: true })}
                  {data.expense.map((r) => row(r.name, r.values, { indent: true }))}
                  {row("Sof natija", data.totals.net, { bold: true, tone: "net" })}
                  {row("Hisoblangan o‘qish to‘lovi", data.accrued, { indent: true })}
                  <TableRow>
                    <TableCell sx={{ ...sticky, pl: 4 }}>Yig‘ilish darajasi</TableCell>
                    {data.months.map((m, i) => {
                      const got = tuition?.values[i] ?? 0,
                        due = data.accrued[i];
                      return (
                        <TableCell key={m} align="right" sx={cellNum}>
                          {due ? `${Math.round((got / due) * 100)}%` : "—"}
                        </TableCell>
                      );
                    })}
                    <TableCell align="right" sx={{ ...cellNum, fontWeight: 700 }}>
                      {sum(data.accrued) ? `${Math.round(((tuition?.total ?? 0) / sum(data.accrued)) * 100)}%` : "—"}
                    </TableCell>
                  </TableRow>
                </TableBody>
              </Table>
            </TableContainer>
          </Paper>
          {!data.income.length && !data.expense.length && (
            <Typography color="text.secondary" sx={{ mt: 2 }}>
              Tanlangan davrda kirim yoki chiqim kiritilmagan.
            </Typography>
          )}
        </>
      )}
    </Box>
  );
}

/* ───────────── Pul oqimi ───────────── */
type CF = {
  group: "day" | "month";
  opening: number;
  closing: number;
  in: number;
  out: number;
  buckets: { key: string; in: number; out: number; net: number; closing: number }[];
  accounts: { id: string; name: string; type: AccountType; active: boolean; opening: number; in: number; out: number; closing: number }[];
};
export function CashflowPage() {
  const t = todayIso();
  const [group, setGroup] = useState<"day" | "month">("day");
  const [from, setFrom] = useState(t.slice(0, 8) + "01");
  const [to, setTo] = useState(t);
  const valid = from && to && from <= to;
  const { data, loading, error } = useLoad<CF>(valid ? `finance/reports/cashflow?from=${from}&to=${to}&group=${group}` : null);
  const label = (k: string) => (group === "month" ? monthName(k, true) : uzDate(k));
  return (
    <Box>
      <PageHeader title="Pul oqimi" />
      <Toolbar>
        <TextField size="small" type="date" label="Dan" value={from} onChange={(e) => setFrom(e.target.value)} slotProps={{ inputLabel: { shrink: true } }} />
        <TextField size="small" type="date" label="Gacha" value={to} onChange={(e) => setTo(e.target.value)} slotProps={{ inputLabel: { shrink: true } }} />
        <ToggleButtonGroup exclusive size="small" value={group} onChange={(_, v) => v && setGroup(v)}>
          <ToggleButton value="day">Kunlik</ToggleButton>
          <ToggleButton value="month">Oylik</ToggleButton>
        </ToggleButtonGroup>
      </Toolbar>
      {!valid && <Alert severity="warning" sx={{ mb: 2 }}>Davrni to‘g‘ri tanlang.</Alert>}
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr 1fr", lg: "repeat(4, 1fr)" }, gap: 2, mb: 3 }}>
        <StatCard icon={<LoginRounded />} label="Davr boshidagi qoldiq" value={data ? short(data.opening) : "—"} hint={data ? som(data.opening) : undefined} tint="slate" loading={loading && !data} />
        <StatCard icon={<TrendingUpRounded />} label="Kirim" value={data ? short(data.in) : "—"} tint="blue" loading={loading && !data} />
        <StatCard icon={<TrendingDownRounded />} label="Chiqim" value={data ? short(data.out) : "—"} tint="orange" loading={loading && !data} />
        <StatCard icon={<LogoutRounded />} label="Davr oxiridagi qoldiq" value={data ? short(data.closing) : "—"} hint={data ? som(data.closing) : undefined} tint="green" loading={loading && !data} />
      </Box>
      {data && (
        <>
          <Section title={group === "day" ? "Kunlar bo‘yicha" : "Oylar bo‘yicha"} sx={{ mb: 3 }}>
            <FlowBars label="Davr bo‘yicha kirim va chiqim" items={data.buckets.map((b) => ({ key: b.key, label: label(b.key), in: b.in, out: b.out }))} />
          </Section>
          <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", xl: "1.2fr 1fr" }, gap: 3, alignItems: "start" }}>
            <Section title="Davrlar" padded={false}>
              <TableContainer sx={{ maxHeight: 460 }}>
                <Table size="small" stickyHeader>
                  <TableHead>
                    <TableRow>
                      <TableCell>Davr</TableCell>
                      <TableCell align="right">Kirim</TableCell>
                      <TableCell align="right">Chiqim</TableCell>
                      <TableCell align="right">Farq</TableCell>
                      <TableCell align="right">Qoldiq</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {data.buckets
                      .filter((b) => group === "month" || b.in || b.out)
                      .map((b) => (
                        <TableRow key={b.key} hover>
                          <TableCell sx={{ whiteSpace: "nowrap" }}>{group === "month" ? monthName(b.key) : uzDate(b.key, { weekday: true })}</TableCell>
                          <TableCell align="right" sx={{ ...cellNum, color: tokens.primaryDark }}>{b.in ? "+" + num(b.in) : "—"}</TableCell>
                          <TableCell align="right" sx={{ ...cellNum, color: "#C2410C" }}>{b.out ? "−" + num(b.out) : "—"}</TableCell>
                          <TableCell align="right" sx={{ ...cellNum, color: b.net < 0 ? tokens.danger : tokens.fg }}>{b.net < 0 ? "−" : ""}{num(Math.abs(b.net))}</TableCell>
                          <TableCell align="right" sx={{ ...cellNum, fontWeight: 600 }}>{num(b.closing)}</TableCell>
                        </TableRow>
                      ))}
                  </TableBody>
                </Table>
              </TableContainer>
              {!data.buckets.some((b) => b.in || b.out) && (
                <Typography color="text.secondary" sx={{ p: 2.5 }}>
                  Bu davrda pul harakati bo‘lmagan.
                </Typography>
              )}
            </Section>
            <Section title="Kassalar kesimida" subtitle="O‘tkazmalar shu yerda ko‘rinadi" padded={false}>
              {data.accounts.map((a) => (
                <Stack key={a.id} direction="row" gap={1.5} alignItems="center" sx={{ px: 2.5, py: 1.5, borderTop: `1px solid ${tokens.border}`, "&:first-of-type": { borderTop: 0 } }}>
                  <IconTile icon={ACCOUNT_TYPES[a.type].icon} tint={ACCOUNT_TYPES[a.type].tint} size={34} />
                  <Box sx={{ flex: 1, minWidth: 0 }}>
                    <Typography sx={{ fontWeight: 600 }} noWrap>
                      {a.name}
                    </Typography>
                    <Typography variant="caption" color="text.secondary" sx={{ fontVariantNumeric: "tabular-nums" }}>
                      {num(a.opening)} · <span style={{ color: tokens.primaryDark }}>+{num(a.in)}</span> · <span style={{ color: "#C2410C" }}>−{num(a.out)}</span>
                    </Typography>
                  </Box>
                  <Typography sx={{ ...cellNum, fontWeight: 700 }}>{num(a.closing)}</Typography>
                </Stack>
              ))}
            </Section>
          </Box>
        </>
      )}
    </Box>
  );
}
