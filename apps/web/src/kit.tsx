import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import {
  Alert,
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  InputAdornment,
  LinearProgress,
  MenuItem,
  Pagination,
  Paper,
  Skeleton,
  Snackbar,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Typography,
  type TextFieldProps,
} from "@mui/material";
import SearchRounded from "@mui/icons-material/SearchRounded";
import CloseRounded from "@mui/icons-material/CloseRounded";
import { api } from "./api";
import { EmptyState } from "./ui";
import { tokens } from "./theme";

/* ───── data loading ───── */
export function useLoad<T>(path: string | null, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(!!path);
  const seq = useRef(0);
  const reload = useCallback(async () => {
    if (!path) {
      setData(null);
      setLoading(false);
      return;
    }
    const n = ++seq.current;
    setLoading(true);
    setError("");
    try {
      const r = await api(path);
      if (n === seq.current) setData(r);
    } catch (e) {
      if (n === seq.current) setError((e as Error).message);
    } finally {
      if (n === seq.current) setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path, ...deps]);
  useEffect(() => {
    void reload();
  }, [reload]);
  return { data, setData, error, loading, reload };
}

export const qs = (o: Record<string, string | number | undefined | null | false>) => {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(o)) if (v !== undefined && v !== null && v !== "" && v !== false) p.set(k, String(v));
  const s = p.toString();
  return s ? "?" + s : "";
};

/** Debounced value for search inputs. */
export function useDebounced<T>(value: T, ms = 300) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

/* ───── academic year context (shared across pages) ───── */
export type Year = { id: string; name: string; startsOn: string; endsOn: string };
export type Subject = { id: string; name: string; color?: string; active?: boolean; seasonal?: boolean };
/** enabled=false skips the request (teachers may not read academics/setup). */
export function useSetup(enabled = true) {
  const { data, reload } = useLoad<{ years: Year[]; subjects: Subject[] }>(enabled ? "academics/setup" : null);
  const [yearId, setYearIdState] = useState(() => sessionStorage.getItem("edunis.yearId") || "");
  useEffect(() => {
    if (!data?.years.length) return;
    if (!data.years.some((y) => y.id === yearId)) {
      const today = new Date().toISOString().slice(0, 10);
      const cur = data.years.find((y) => y.startsOn.slice(0, 10) <= today && y.endsOn.slice(0, 10) >= today) ?? data.years[0];
      setYearIdState(cur.id);
      sessionStorage.setItem("edunis.yearId", cur.id);
    }
  }, [data, yearId]);
  const setYearId = (id: string) => {
    setYearIdState(id);
    sessionStorage.setItem("edunis.yearId", id);
  };
  return { years: data?.years ?? [], subjects: data?.subjects ?? [], yearId, setYearId, reload, ready: !!data };
}
export type ClassRow = { id: string; name: string; grade: number; language?: string; maxStudents?: number | null; revision: number; homeroomTeacher?: { id: string; name: string } | null; room?: { id: string; name: string; building: string } | null; _count?: { enrollments: number } };
export function useClasses(yearId: string) {
  return useLoad<ClassRow[]>(yearId ? `academics/classes?yearId=${yearId}` : null);
}
export type Teacher = { id: string; name: string; email?: string };
export function useTeachers() {
  return useLoad<Teacher[]>("teaching/teachers");
}
export type Term = { id: string; number: number; startsOn: string; endsOn: string; closed: boolean };

/* ───── toast ───── */
type ToastMsg = { text: string; tone: "success" | "error" | "info" };
const listeners = new Set<(m: ToastMsg) => void>();
export const toast = (text: string, tone: ToastMsg["tone"] = "success") => listeners.forEach((l) => l({ text, tone }));
export function Toaster() {
  const [msg, setMsg] = useState<ToastMsg | null>(null);
  useEffect(() => {
    const l = (m: ToastMsg) => setMsg(m);
    listeners.add(l);
    return () => void listeners.delete(l);
  }, []);
  return (
    <Snackbar open={!!msg} autoHideDuration={3500} onClose={() => setMsg(null)} anchorOrigin={{ vertical: "bottom", horizontal: "right" }}>
      {msg ? (
        <Alert severity={msg.tone} variant="filled" onClose={() => setMsg(null)} sx={{ minWidth: 280 }}>
          {msg.text}
        </Alert>
      ) : undefined}
    </Snackbar>
  );
}

/** Run an async action with busy state + error capture. */
export function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const run = useCallback(async <T,>(fn: () => Promise<T>, ok?: string) => {
    setBusy(true);
    setError("");
    try {
      const r = await fn();
      if (ok) toast(ok);
      return r;
    } catch (e) {
      setError((e as Error).message);
      return undefined;
    } finally {
      setBusy(false);
    }
  }, []);
  return { busy, error, setError, run };
}

/* ───── form dialog ───── */
export function FormDialog({
  open,
  title,
  subtitle,
  onClose,
  onSubmit,
  busy,
  error,
  submitLabel = "Saqlash",
  children,
  maxWidth = "sm",
  extraActions,
}: {
  open: boolean;
  title: string;
  subtitle?: ReactNode;
  onClose: () => void;
  onSubmit?: () => void;
  busy?: boolean;
  error?: string;
  submitLabel?: string;
  children: ReactNode;
  maxWidth?: "xs" | "sm" | "md" | "lg" | "xl";
  extraActions?: ReactNode;
}) {
  return (
    <Dialog open={open} onClose={busy ? undefined : onClose} fullWidth maxWidth={maxWidth} scroll="paper">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onSubmit?.();
        }}
        style={{ display: "contents" }}
      >
        <DialogTitle sx={{ pr: 7 }}>
          {title}
          {subtitle && (
            <Typography variant="body2" color="text.secondary" component="span" sx={{ display: "block", mt: 0.5 }}>
              {subtitle}
            </Typography>
          )}
          <IconButton aria-label="Yopish" onClick={onClose} disabled={busy} sx={{ position: "absolute", right: 12, top: 12 }}>
            <CloseRounded />
          </IconButton>
        </DialogTitle>
        <DialogContent dividers>
          <Stack gap={2}>
            {error && <Alert severity="error">{error}</Alert>}
            {children}
          </Stack>
        </DialogContent>
        <DialogActions sx={{ px: 3, py: 2 }}>
          {extraActions}
          <Box sx={{ flex: 1 }} />
          <Button onClick={onClose} disabled={busy} color="inherit">
            Bekor qilish
          </Button>
          {onSubmit && (
            <Button type="submit" variant="contained" disabled={busy}>
              {busy ? "Saqlanmoqda…" : submitLabel}
            </Button>
          )}
        </DialogActions>
      </form>
    </Dialog>
  );
}

/* ───── inputs ───── */
export function SearchField({ value, onChange, placeholder = "Qidirish", sx }: { value: string; onChange: (v: string) => void; placeholder?: string; sx?: object }) {
  return (
    <TextField
      size="small"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      slotProps={{
        input: {
          startAdornment: (
            <InputAdornment position="start">
              <SearchRounded fontSize="small" />
            </InputAdornment>
          ),
          inputProps: { "aria-label": placeholder },
        },
      }}
      sx={{ minWidth: 240, ...sx }}
    />
  );
}
export function SelectField({
  label,
  value,
  onChange,
  options,
  empty,
  ...rest
}: { label: string; value: string; onChange: (v: string) => void; options: { value: string; label: ReactNode }[]; empty?: string } & Omit<TextFieldProps, "onChange" | "value">) {
  return (
    <TextField select label={label} value={value} onChange={(e) => onChange(e.target.value)} {...rest}>
      {empty !== undefined && <MenuItem value="">{empty}</MenuItem>}
      {options.map((o) => (
        <MenuItem key={o.value} value={o.value}>
          {o.label}
        </MenuItem>
      ))}
    </TextField>
  );
}
export function YearSelect({ years, value, onChange }: { years: Year[]; value: string; onChange: (v: string) => void }) {
  return <SelectField size="small" label="O‘quv yili" value={value} onChange={onChange} options={years.map((y) => ({ value: y.id, label: y.name }))} sx={{ minWidth: 150 }} />;
}

/* ───── data table ───── */
export type Column<T> = { key: string; label: ReactNode; render: (row: T, index: number) => ReactNode; align?: "left" | "right" | "center"; width?: number | string; sx?: object };
export function DataTable<T>({
  columns,
  rows,
  loading,
  error,
  empty = "Ma’lumot topilmadi",
  emptyHint,
  emptyAction,
  rowKey,
  onRowClick,
  page,
  total,
  pageSize = 25,
  onPage,
  dense,
  minWidth = 720,
}: {
  columns: Column<T>[];
  rows: T[] | undefined | null;
  loading?: boolean;
  error?: string;
  empty?: string;
  emptyHint?: string;
  emptyAction?: ReactNode;
  rowKey: (r: T) => string;
  onRowClick?: (r: T) => void;
  page?: number;
  total?: number;
  pageSize?: number;
  onPage?: (p: number) => void;
  dense?: boolean;
  minWidth?: number;
}) {
  const pages = total !== undefined ? Math.max(1, Math.ceil(total / pageSize)) : 1;
  return (
    <Paper variant="outlined" sx={{ overflow: "hidden" }}>
      {loading && rows && <LinearProgress sx={{ height: 2 }} />}
      {error && (
        <Alert severity="error" sx={{ m: 2 }}>
          {error}
        </Alert>
      )}
      <TableContainer>
        <Table size={dense ? "small" : "medium"} sx={{ minWidth }}>
          <TableHead>
            <TableRow>
              {columns.map((c) => (
                <TableCell key={c.key} align={c.align} sx={{ width: c.width, whiteSpace: "nowrap", ...c.sx }}>
                  {c.label}
                </TableCell>
              ))}
            </TableRow>
          </TableHead>
          <TableBody>
            {loading && !rows
              ? Array.from({ length: 5 }, (_, i) => (
                  <TableRow key={i}>
                    {columns.map((c) => (
                      <TableCell key={c.key}>
                        <Skeleton />
                      </TableCell>
                    ))}
                  </TableRow>
                ))
              : rows?.map((r, i) => (
                  <TableRow
                    key={rowKey(r)}
                    hover={!!onRowClick}
                    onClick={onRowClick ? () => onRowClick(r) : undefined}
                    sx={onRowClick ? { cursor: "pointer" } : undefined}
                  >
                    {columns.map((c) => (
                      <TableCell key={c.key} align={c.align} sx={c.sx}>
                        {c.render(r, i)}
                      </TableCell>
                    ))}
                  </TableRow>
                ))}
          </TableBody>
        </Table>
      </TableContainer>
      {!loading && rows && !rows.length && (
        <Box sx={{ py: 2 }}>
          <EmptyState title={empty} description={emptyHint} action={emptyAction} />
        </Box>
      )}
      {total !== undefined && total > pageSize && onPage && (
        <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ px: 2, py: 1.5, borderTop: `1px solid ${tokens.border}` }}>
          <Typography variant="body2" color="text.secondary">
            Jami: {total}
          </Typography>
          <Pagination page={page ?? 1} count={pages} onChange={(_, p) => onPage(p)} shape="rounded" size="small" />
        </Stack>
      )}
    </Paper>
  );
}

/** Toolbar row for list pages: filters on the left, actions on the right. */
export function Toolbar({ children, actions }: { children?: ReactNode; actions?: ReactNode }) {
  return (
    <Stack direction={{ xs: "column", md: "row" }} gap={1.5} justifyContent="space-between" alignItems={{ xs: "stretch", md: "center" }} sx={{ mb: 2 }}>
      <Stack direction="row" gap={1.5} flexWrap="wrap" alignItems="center">
        {children}
      </Stack>
      {actions && (
        <Stack direction="row" gap={1} flexWrap="wrap" alignItems="center">
          {actions}
        </Stack>
      )}
    </Stack>
  );
}

/* ───── helpers ───── */
/** Formats typed digits as "+998 90 123 45 67". */
export function formatPhone(raw: string) {
  let d = raw.replace(/\D/g, "");
  if (d.startsWith("998")) d = d.slice(3);
  d = d.slice(0, 9);
  const parts = [d.slice(0, 2), d.slice(2, 5), d.slice(5, 7), d.slice(7, 9)].filter(Boolean);
  return "+998" + (parts.length ? " " + parts.join(" ") : "");
}
/** "+998 90 123 45 67" → "+998901234567"; null when incomplete. */
export const phoneValue = (v: string) => (v.replace(/\D/g, "").length === 12 ? "+" + v.replace(/\D/g, "") : null);
export function PhoneField({ value, onChange, label = "Telefon raqami", ...rest }: { value: string; onChange: (v: string) => void; label?: string } & Omit<TextFieldProps, "onChange" | "value">) {
  return <TextField type="tel" label={label} value={value || "+998 "} onChange={(e) => onChange(formatPhone(e.target.value))} slotProps={{ htmlInput: { maxLength: 17, inputMode: "tel" } }} {...rest} />;
}
/** Random readable password (no look-alike characters). */
export function makePassword(len = 10) {
  const abc = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const a = new Uint32Array(len);
  crypto.getRandomValues(a);
  return [...a].map((n) => abc[n % abc.length]).join("");
}
export const todayIso = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Tashkent" });
/** Minutes since midnight, Tashkent time. */
export const nowMinuteTashkent = () => {
  const [h, m] = new Date().toLocaleTimeString("en-GB", { timeZone: "Asia/Tashkent", hour12: false }).split(":").map(Number);
  return (h % 24) * 60 + m;
};
/** True until the lesson on that date has begun: attendance, topic and marks wait until then. */
export const lessonNotStarted = (date: string, startMinute = 0) => date > todayIso() || (date === todayIso() && nowMinuteTashkent() < startMinute);
export const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
export const WEEKDAYS = ["Dushanba", "Seshanba", "Chorshanba", "Payshanba", "Juma", "Shanba", "Yakshanba"];
export const WEEKDAYS_SHORT = ["Du", "Se", "Ch", "Pa", "Ju", "Sh", "Ya"];
export const LANGUAGES: Record<string, string> = { uz: "O‘zbek", ru: "Rus", en: "Ingliz" };
export const RELATIONS: Record<string, string> = { FATHER: "Otasi", MOTHER: "Onasi", GUARDIAN: "Vasiy", BROTHER: "Akasi", SISTER: "Opasi", GRANDPARENT: "Buvisi / bobosi", OTHER: "Boshqa", PARENT: "Ota-ona" };
export const LEVELS: Record<string, string> = { HIGH: "Yuqori", MEDIUM: "O‘rta", BASIC: "Boshlang‘ich", NONE: "Darajasiz" };
export function pct(v: number | null | undefined) {
  return v === null || v === undefined ? "—" : `${v}%`;
}
/** Colour for a 0–100 score, matching the school's 5-band scale. */
export function scoreTint(v: number | null | undefined): "green" | "blue" | "orange" | "red" | "slate" {
  if (v === null || v === undefined) return "slate";
  if (v >= 86) return "green";
  if (v >= 71) return "blue";
  if (v >= 56) return "orange";
  return "red";
}
export function ColorDot({ color, size = 10 }: { color?: string; size?: number }) {
  return <Box component="span" aria-hidden sx={{ display: "inline-block", width: size, height: size, borderRadius: "50%", bgcolor: color || tokens.primary, flexShrink: 0 }} />;
}
