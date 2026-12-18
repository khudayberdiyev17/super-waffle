import type { ReactNode } from "react";
import { Box, Paper, Skeleton, Stack, Typography } from "@mui/material";
import InboxOutlined from "@mui/icons-material/InboxOutlined";
import { tints, tokens, type Tint } from "./theme";

/** Title row at the top of every page: heading, optional description, actions on the right. */
export function PageHeader({
  title,
  description,
  actions,
  eyebrow,
}: {
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
  eyebrow?: string;
}) {
  return (
    <Stack
      direction={{ xs: "column", sm: "row" }}
      justifyContent="space-between"
      alignItems={{ xs: "flex-start", sm: "flex-end" }}
      gap={2}
      sx={{ mb: 3 }}
    >
      <Box sx={{ minWidth: 0 }}>
        {eyebrow && (
          <Typography variant="overline" color="primary" component="p">
            {eyebrow}
          </Typography>
        )}
        <Typography variant="h3" component="h1">
          {title}
        </Typography>
        {description && (
          <Typography color="text.secondary" sx={{ mt: 0.5, maxWidth: 720 }}>
            {description}
          </Typography>
        )}
      </Box>
      {actions && (
        <Stack direction="row" gap={1} flexWrap="wrap" sx={{ flexShrink: 0 }}>
          {actions}
        </Stack>
      )}
    </Stack>
  );
}

/** Bordered white surface with an optional header row. */
export function Section({
  title,
  subtitle,
  actions,
  children,
  padded = true,
  sx,
}: {
  title?: ReactNode;
  subtitle?: ReactNode;
  actions?: ReactNode;
  children?: ReactNode;
  padded?: boolean;
  sx?: object;
}) {
  return (
    <Paper variant="outlined" sx={{ overflow: "hidden", ...sx }}>
      {(title || actions) && (
        <Stack
          direction={{ xs: "column", sm: "row" }}
          justifyContent="space-between"
          alignItems={{ xs: "flex-start", sm: "center" }}
          gap={1.5}
          sx={{ px: 2.5, py: 2, borderBottom: `1px solid ${tokens.border}` }}
        >
          <Box sx={{ minWidth: 0 }}>
            {title && (
              <Typography variant="h6" component="h2">
                {title}
              </Typography>
            )}
            {subtitle && (
              <Typography variant="body2" color="text.secondary">
                {subtitle}
              </Typography>
            )}
          </Box>
          {actions && (
            <Stack direction="row" gap={1} flexWrap="wrap" alignItems="center">
              {actions}
            </Stack>
          )}
        </Stack>
      )}
      <Box sx={padded ? { p: 2.5 } : undefined}>{children}</Box>
    </Paper>
  );
}

/** Square tinted icon tile. */
export function IconTile({ icon, tint = "blue", size = 40 }: { icon: ReactNode; tint?: Tint; size?: number }) {
  return (
    <Box
      aria-hidden
      sx={{
        width: size,
        height: size,
        flexShrink: 0,
        borderRadius: 2,
        display: "grid",
        placeItems: "center",
        bgcolor: tints[tint].bg,
        color: tints[tint].fg,
        "& svg": { fontSize: size * 0.5 },
      }}
    >
      {icon}
    </Box>
  );
}

/** KPI card: icon, value, label, optional hint. */
export function StatCard({
  icon,
  label,
  value,
  hint,
  tint = "blue",
  loading = false,
  onClick,
}: {
  icon: ReactNode;
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  tint?: Tint;
  loading?: boolean;
  onClick?: () => void;
}) {
  return (
    <Paper
      variant="outlined"
      component={onClick ? "button" : "div"}
      onClick={onClick}
      sx={{
        p: { xs: 1.75, sm: 2.25 },
        display: "flex",
        flexDirection: { xs: "column", sm: "row" },
        gap: { xs: 1.25, sm: 2 },
        alignItems: "flex-start",
        textAlign: "left",
        width: "100%",
        font: "inherit",
        color: "inherit",
        cursor: onClick ? "pointer" : "default",
        transition: `border-color 150ms ${tokens.ease}, box-shadow 150ms ${tokens.ease}`,
        ...(onClick && {
          "&:hover": { borderColor: tokens.borderStrong, boxShadow: "0 4px 14px -6px rgba(15,23,42,.12)" },
          "&:focus-visible": { outline: `2px solid ${tokens.primary}`, outlineOffset: 2 },
        }),
      }}
    >
      <IconTile icon={icon} tint={tint} />
      <Box sx={{ minWidth: 0 }}>
        {loading ? (
          <Skeleton width={48} height={34} />
        ) : (
          <Typography
            sx={{ fontFamily: tokens.heading, fontSize: "1.625rem", fontWeight: 600, lineHeight: 1.2, fontVariantNumeric: "tabular-nums" }}
          >
            {value}
          </Typography>
        )}
        <Typography variant="body2" color="text.secondary" sx={{ mt: 0.25 }}>
          {label}
        </Typography>
        {hint && (
          <Typography variant="caption" sx={{ color: tokens.fgSoft, display: "block", mt: 0.5 }}>
            {hint}
          </Typography>
        )}
      </Box>
    </Paper>
  );
}

/** Calm empty state for tables and lists. */
export function EmptyState({
  title = "Ma’lumot topilmadi",
  description,
  icon,
  action,
  compact = false,
}: {
  title?: string;
  description?: ReactNode;
  icon?: ReactNode;
  action?: ReactNode;
  compact?: boolean;
}) {
  return (
    <Stack alignItems="center" textAlign="center" sx={{ py: compact ? 3 : 6, px: 2 }}>
      <Box
        aria-hidden
        sx={{
          width: compact ? 44 : 56,
          height: compact ? 44 : 56,
          borderRadius: "50%",
          display: "grid",
          placeItems: "center",
          bgcolor: tokens.surface,
          color: tokens.muted,
          mb: 1.5,
          "& svg": { fontSize: compact ? 22 : 28 },
        }}
      >
        {icon ?? <InboxOutlined />}
      </Box>
      <Typography variant="subtitle1" component="p">
        {title}
      </Typography>
      {description && (
        <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5, maxWidth: 380 }}>
          {description}
        </Typography>
      )}
      {action && <Box sx={{ mt: 2 }}>{action}</Box>}
    </Stack>
  );
}

const avatarTints: Tint[] = ["blue", "green", "orange", "violet", "teal", "red"];
export function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join("");
}
/** Initials avatar with a stable colour per name. */
export function NameAvatar({ name, size = 32 }: { name: string; size?: number }) {
  let h = 0;
  for (const c of name) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const t = tints[avatarTints[h % avatarTints.length]];
  return (
    <Box
      aria-hidden
      sx={{
        width: size,
        height: size,
        borderRadius: "50%",
        flexShrink: 0,
        bgcolor: t.bg,
        color: t.fg,
        display: "grid",
        placeItems: "center",
        fontSize: size * 0.38,
        fontWeight: 700,
        fontFamily: tokens.heading,
      }}
    >
      {initials(name) || "?"}
    </Box>
  );
}

/** Small coloured status pill. */
export function StatusPill({ label, tint = "slate" }: { label: string; tint?: Tint }) {
  return (
    <Box
      component="span"
      sx={{
        display: "inline-flex",
        alignItems: "center",
        gap: 0.75,
        px: 1,
        py: 0.25,
        borderRadius: 1.5,
        fontSize: "0.78rem",
        fontWeight: 600,
        whiteSpace: "nowrap",
        bgcolor: tints[tint].bg,
        color: tints[tint].fg,
        "&::before": { content: '""', width: 6, height: 6, borderRadius: "50%", bgcolor: "currentColor" },
      }}
    >
      {label}
    </Box>
  );
}

const UZ_MONTHS = ["yanvar", "fevral", "mart", "aprel", "may", "iyun", "iyul", "avgust", "sentabr", "oktabr", "noyabr", "dekabr"];
const UZ_DAYS = ["Yakshanba", "Dushanba", "Seshanba", "Chorshanba", "Payshanba", "Juma", "Shanba"];
/** Uzbek date label in Tashkent time, e.g. "Seshanba, 8-dekabr" or "8-dekabr, 2026". (Browsers lack uz-UZ month names.) */
export function uzDate(input: string | Date = new Date(), opts: { weekday?: boolean; year?: boolean } = {}) {
  const d = typeof input === "string" && /^\d{4}-\d{2}-\d{2}$/.test(input) ? new Date(input + "T12:00:00+05:00") : new Date(input);
  if (Number.isNaN(d.getTime())) return "";
  const [y, m, day] = d.toLocaleDateString("en-CA", { timeZone: "Asia/Tashkent" }).split("-").map(Number);
  const wd = UZ_DAYS[new Date(Date.UTC(y, m - 1, day)).getUTCDay()];
  let s = `${day}-${UZ_MONTHS[m - 1]}`;
  if (opts.year) s += `, ${y}`;
  return opts.weekday ? `${wd}, ${s}` : s;
}
/** "8-dekabr, 2026 · 14:05" in Tashkent time. */
export function uzDateTime(input: string | Date) {
  const d = new Date(input);
  if (Number.isNaN(d.getTime())) return "";
  const t = d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Tashkent" });
  return `${uzDate(d, { year: true })} · ${t}`;
}
