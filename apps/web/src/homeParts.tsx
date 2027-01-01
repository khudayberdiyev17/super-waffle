/** Small pieces shared by the home page widgets of all roles. */
import type { ReactNode } from "react";
import { Link as RouterLink, useNavigate } from "react-router-dom";
import { Alert, Box, Button, Skeleton, Stack, Typography } from "@mui/material";
import ArrowForwardRounded from "@mui/icons-material/ArrowForwardRounded";
import { EmptyState, Section, StatCard } from "./ui";
import { tokens, type Tint } from "./theme";

export function greeting() {
  const h = Number(new Date().toLocaleString("en-GB", { hour: "2-digit", hour12: false, timeZone: "Asia/Tashkent" }));
  return h < 11 ? "Xayrli tong" : h < 17 ? "Xayrli kun" : "Xayrli kech";
}

type Loaded = { error: string; loading: boolean; data: unknown };
/** A number card that says so when its data did not load, instead of showing a false zero. */
export function Stat({ from, icon, label, value, hint, tint, to }: { from: Loaded; icon: ReactNode; label: string; value: ReactNode; hint?: ReactNode; tint?: Tint; to?: string }) {
  const navigate = useNavigate();
  const failed = !!from.error && !from.data;
  return <StatCard icon={icon} label={label} loading={from.loading && !from.data} value={failed ? "—" : value} hint={failed ? "Yuklanmadi" : hint} tint={failed ? "slate" : tint} onClick={to ? () => navigate(to) : undefined} />;
}

/** A short list with a link to the full page. */
export function ListCard<T>({ title, subtitle, to, more = "Barchasi", from, items, empty, row, rowKey }: { title: string; subtitle?: string; to?: string; more?: string; from: Loaded; items: T[] | undefined; empty: string; row: (t: T) => ReactNode; rowKey: (t: T) => string }) {
  return (
    <Section title={title} subtitle={subtitle} actions={to && <Button size="small" component={RouterLink} to={to} endIcon={<ArrowForwardRounded />}>{more}</Button>}>
      {from.error && !from.data ? (
        <Alert severity="error">{from.error}</Alert>
      ) : !items ? (
        <Stack gap={1.5}>{[0, 1, 2].map((i) => <Skeleton key={i} variant="rounded" height={44} />)}</Stack>
      ) : items.length ? (
        <Stack>
          {items.map((t) => (
            <Stack key={rowKey(t)} direction="row" alignItems="center" gap={1.5} sx={{ py: 1, minHeight: 52, "& + &": { borderTop: `1px solid ${tokens.border}` } }}>
              {row(t)}
            </Stack>
          ))}
        </Stack>
      ) : (
        <EmptyState compact title={empty} />
      )}
    </Section>
  );
}

/** Two lines of text that fill the row. */
export const Lines = ({ top, bottom }: { top: ReactNode; bottom?: ReactNode }) => (
  <Box sx={{ flex: 1, minWidth: 0 }}>
    <Typography fontWeight={600} noWrap>{top}</Typography>
    {bottom && <Typography variant="body2" color="text.secondary" noWrap>{bottom}</Typography>}
  </Box>
);

/** A share of 100 as a thin bar with its number. */
export const Bar = ({ value, max, label }: { value: number; max: number; label: ReactNode }) => (
  <Stack direction="row" alignItems="center" gap={1.5} sx={{ flex: 1 }}>
    <Box sx={{ flex: 1, height: 6, borderRadius: 3, bgcolor: tokens.surface, overflow: "hidden" }}>
      <Box sx={{ width: `${max ? Math.min(100, (value / max) * 100) : 0}%`, height: "100%", bgcolor: tokens.primary, borderRadius: 3 }} />
    </Box>
    <Typography variant="body2" sx={{ minWidth: 36, textAlign: "right", fontVariantNumeric: "tabular-nums", fontWeight: 600 }}>{label}</Typography>
  </Stack>
);
