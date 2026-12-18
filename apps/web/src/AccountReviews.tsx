import { useEffect, useState } from "react";
import {
  Alert,
  Box,
  Button,
  Chip,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  LinearProgress,
  MenuItem,
  Paper,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import { api, post } from "./api";
import { uzDate, uzDateTime } from "./ui";
type Status = "PENDING" | "APPROVED" | "REJECTED";
type Account = {
  id: string;
  name: string;
  phone: string | null;
  role: string;
  reviewStatus: Status;
  createdAt: string;
};
type History = {
  id: string;
  decision: Status;
  reason: string;
  createdAt: string;
  actor: { name: string };
  target: Account;
};
const labels = {
  PENDING: "Kutilmoqda",
  APPROVED: "Tasdiqlangan",
  REJECTED: "Rad etilgan",
};
export function AccountReviews() {
  const [filter, setFilter] = useState<Status | "HISTORY">("PENDING"),
    [page, setPage] = useState(1),
    [reload, setReload] = useState(0),
    [items, setItems] = useState<Account[]>([]),
    [history, setHistory] = useState<History[]>([]),
    [total, setTotal] = useState(0),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(""),
    [success, setSuccess] = useState("");
  const [choice, setChoice] = useState<{
      account: Account;
      decision: "APPROVED" | "REJECTED";
    } | null>(null),
    [reason, setReason] = useState(""),
    [saving, setSaving] = useState(false),
    [dialogError, setDialogError] = useState("");
  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    setItems([]);
    setHistory([]);
    api(
      filter === "HISTORY"
        ? `admin/accounts/history?page=${page}`
        : `admin/accounts?status=${filter}&page=${page}`,
    )
      .then((data) => {
        if (active) {
          setTotal(data.total);
          if (filter === "HISTORY") setHistory(data.items);
          else setItems(data.items);
        }
      })
      .catch((e) => {
        if (active) setError(e.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [filter, page, reload]);
  function select(account: Account, decision: "APPROVED" | "REJECTED") {
    setChoice({ account, decision });
    setReason("");
    setDialogError("");
    setSuccess("");
  }
  async function save() {
    if (!choice) return;
    setSaving(true);
    setDialogError("");
    try {
      await post(`admin/accounts/${choice.account.id}/review`, {
        decision: choice.decision,
        reason: reason.trim(),
      });
      setChoice(null);
      setSuccess("Qaror saqlandi va audit jurnaliga yozildi.");
      setReload((n) => n + 1);
    } catch (e) {
      setDialogError(e instanceof Error ? e.message : "Saqlashda xato");
    } finally {
      setSaving(false);
    }
  }
  return (
    <Box>
      <Alert severity="info" sx={{ mb: 3 }}>
        Tasdiqlashdan oldin shaxsni maktab tartibida tekshiring. Bu qaror
        telefon egaligini avtomatik tasdiqlamaydi va o‘quvchi ma’lumotlarini
        bog‘lamaydi.
      </Alert>
      <Stack direction={{ xs: "column", sm: "row" }} spacing={2} sx={{ mb: 3 }}>
        <TextField
          select
          label="Holat"
          value={filter}
          onChange={(e) => {
            setFilter(e.target.value as typeof filter);
            setPage(1);
            setSuccess("");
          }}
          sx={{ minWidth: 220 }}
        >
          {Object.entries(labels).map(([key, label]) => (
            <MenuItem key={key} value={key}>
              {label}
            </MenuItem>
          ))}
          <MenuItem value="HISTORY">Qarorlar tarixi</MenuItem>
        </TextField>
        <Button disabled={loading} onClick={() => setReload((n) => n + 1)}>
          Yangilash
        </Button>
      </Stack>
      {success && (
        <Alert severity="success" sx={{ mb: 2 }}>
          {success}
        </Alert>
      )}
      {error && <Alert severity="error">{error}</Alert>}
      {loading && <LinearProgress />}
      {!loading && !error && (
        <>
          <Typography color="text.secondary" sx={{ mb: 2 }}>
            Jami: {total}
          </Typography>
          <Stack spacing={2}>
            {filter === "HISTORY"
              ? history.map((row) => (
                  <Paper key={row.id} variant="outlined" sx={{ p: 3 }}>
                    <Stack direction="row" spacing={2} flexWrap="wrap">
                      <Typography fontWeight={700}>
                        {row.target.name}
                      </Typography>
                      <Chip size="small" label={labels[row.decision]} />
                    </Stack>
                    <Typography variant="body2" sx={{ my: 1 }}>
                      {row.target.phone} · {row.actor.name} ·{" "}
                      {uzDateTime(row.createdAt)}
                    </Typography>
                    <Typography sx={{ overflowWrap: "anywhere" }}>
                      {row.reason}
                    </Typography>
                  </Paper>
                ))
              : items.map((account) => (
                  <Paper key={account.id} variant="outlined" sx={{ p: 3 }}>
                    <Stack
                      direction={{ xs: "column", sm: "row" }}
                      spacing={2}
                      justifyContent="space-between"
                    >
                      <Box sx={{ minWidth: 0 }}>
                        <Typography
                          fontWeight={700}
                          sx={{ overflowWrap: "anywhere" }}
                        >
                          {account.name}
                        </Typography>
                        <Typography sx={{ my: 1 }}>{account.phone}</Typography>
                        <Typography variant="body2" color="text.secondary">
                          {account.role === "PARENT" ? "Ota-ona" : "O‘quvchi"} ·{" "}
                          {uzDate(account.createdAt, { year: true })}
                        </Typography>
                      </Box>
                      {filter === "PENDING" ? (
                        <Stack direction="row" spacing={1} alignItems="center">
                          <Button
                            variant="outlined"
                            color="error"
                            onClick={() => select(account, "REJECTED")}
                          >
                            Rad etish
                          </Button>
                          <Button
                            variant="contained"
                            onClick={() => select(account, "APPROVED")}
                          >
                            Tasdiqlash
                          </Button>
                        </Stack>
                      ) : (
                        <Chip label={labels[account.reviewStatus]} />
                      )}
                    </Stack>
                  </Paper>
                ))}
            {(filter === "HISTORY" ? history : items).length === 0 && (
              <Paper variant="outlined" sx={{ p: 4 }}>
                <Typography>Bu sahifada yozuvlar yo‘q.</Typography>
              </Paper>
            )}
          </Stack>
          <Stack direction="row" spacing={2} alignItems="center" sx={{ mt: 3 }}>
            <Button disabled={page === 1} onClick={() => setPage((n) => n - 1)}>
              Oldingi
            </Button>
            <Typography>{page}-sahifa</Typography>
            <Button
              disabled={page * 20 >= total}
              onClick={() => setPage((n) => n + 1)}
            >
              Keyingi
            </Button>
          </Stack>
        </>
      )}
      <Dialog
        open={Boolean(choice)}
        onClose={() => {
          if (!saving) setChoice(null);
        }}
        fullWidth
        maxWidth="sm"
      >
        <DialogTitle>
          {choice?.decision === "APPROVED"
            ? "Akkauntni tasdiqlash"
            : "Akkauntni rad etish"}
        </DialogTitle>
        <DialogContent>
          <Typography sx={{ mb: 2, overflowWrap: "anywhere" }}>
            {choice?.account.name} · {choice?.account.phone}
          </Typography>
          <Typography variant="body2" sx={{ mb: 2 }}>
            Qaror va izoh administratorlar ko‘radigan tarixda saqlanadi. Ushbu
            bosqichda qarorni qayta o‘zgartirish mavjud emas.
          </Typography>
          {dialogError && (
            <Alert severity="error" sx={{ mb: 2 }}>
              {dialogError}
            </Alert>
          )}
          <TextField
            autoFocus
            fullWidth
            multiline
            minRows={3}
            label="Qaror izohi"
            value={reason}
            disabled={saving}
            onChange={(e) => setReason(e.target.value)}
            helperText={`${reason.trim().length}/500 belgi; kamida 5 belgi. Maxfiy hujjat ma’lumotlarini kiritmang.`}
            slotProps={{ htmlInput: { maxLength: 500 } }}
          />
        </DialogContent>
        <DialogActions>
          <Button disabled={saving} onClick={() => setChoice(null)}>
            Bekor qilish
          </Button>
          <Button
            variant="contained"
            disabled={
              saving || reason.trim().length < 5 || reason.trim().length > 500
            }
            onClick={save}
          >
            {saving ? "Saqlanmoqda…" : "Qarorni saqlash"}
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
