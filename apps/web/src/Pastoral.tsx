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
import { uzDateTime } from "./ui";
const kinds: Record<string, string> = {
  EVENT: "Tadbirlar",
  TASK: "Mas’ul topshiriqlar",
  CASE: "Suhbat va murojaatlar",
};
const statuses: Record<string, string> = {
  OPEN: "Rejalashtirilgan",
  IN_PROGRESS: "Jarayonda",
  DONE: "Bajarildi",
  CANCELLED: "Bekor qilindi",
};
const evidence: Record<string, string> = {
  FACT: "Tasdiqlangan fakt",
  OBSERVATION: "Xodim kuzatuvi",
  UNVERIFIED: "Tekshirilmagan ma’lumot",
};
type Item = {
  id: string;
  kind: string;
  title: string;
  description?: string;
  evidenceType?: string;
  ownerId?: string;
  status: string;
  startsOn: string;
  dueOn: string;
  revision: number;
  owner: { name: string };
  student?: { code: string; fullName: string } | null;
  logs?: {
    id: string;
    beforeStatus: string | null;
    afterStatus: string;
    note: string;
    createdAt: string;
    actor: { name: string };
  }[];
};
export function Pastoral({ admin }: { admin: boolean }) {
  const [kind, setKind] = useState("EVENT"),
    [status, setStatus] = useState(""),
    [page, setPage] = useState(1),
    [items, setItems] = useState<Item[]>([]),
    [total, setTotal] = useState(0),
    [refresh, setRefresh] = useState(0),
    [loading, setLoading] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [dialogError, setDialogError] = useState(""),
    [creating, setCreating] = useState(false),
    [detail, setDetail] = useState<Item | null>(null),
    [owners, setOwners] = useState<
      { id: string; name: string; role: string }[]
    >([]);
  useEffect(() => {
    let live = true;
    setLoading(true);
    setItems([]);
    setError("");
    api(
      `pastoral?kind=${kind}&page=${page}${status ? "&status=" + status : ""}`,
    )
      .then((r) => {
        if (live) {
          setItems(r.items);
          setTotal(r.total);
        }
      })
      .catch((e) => live && setError(e.message))
      .finally(() => live && setLoading(false));
    return () => {
      live = false;
    };
  }, [kind, status, page, refresh]);
  useEffect(() => {
    if (!admin) return;
    let live = true;
    api("pastoral/owners")
      .then((r) => live && setOwners(r))
      .catch((e) => live && setError(e.message));
    return () => {
      live = false;
    };
  }, [admin]);
  async function open(id: string) {
    setBusy(true);
    setError("");
    setDialogError("");
    try {
      setDetail(await api("pastoral/" + id));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Xato");
    } finally {
      setBusy(false);
    }
  }
  async function save(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const body: Record<string, unknown> = {};
    new FormData(e.currentTarget).forEach((v, k) => {
      body[k] = v;
    });
    setBusy(true);
    setDialogError("");
    try {
      if (creating) {
        if (!body.studentCode) delete body.studentCode;
        await post("pastoral", { ...body, kind });
      } else
        await post(`pastoral/${detail!.id}/update`, {
          ...body,
          revision: detail!.revision,
        });
      setCreating(false);
      setDetail(null);
      setRefresh((n) => n + 1);
    } catch (e) {
      setDialogError(e instanceof Error ? e.message : "Xato");
    } finally {
      setBusy(false);
    }
  }
  return (
    <Box>
      <Typography color="text.secondary" sx={{ mb: 2 }}>
        Admin barcha yozuvlarni, mas’ul xodim faqat o‘ziga biriktirilganlarini
        ko‘radi.
      </Typography>
      <Stack direction={{ xs: "column", sm: "row" }} spacing={1} sx={{ mb: 2 }}>
        {Object.entries(kinds).map(([k, label]) => (
          <Button
            key={k}
            variant={kind === k ? "contained" : "outlined"}
            onClick={() => {
              setKind(k);
              setPage(1);
            }}
          >
            {label}
          </Button>
        ))}
      </Stack>
      {kind === "CASE" && (
        <Alert severity="info" sx={{ mb: 2 }}>
          Maxfiy yozuvlar. Fakt, kuzatuv va tekshirilmagan ma’lumotni alohida
          belgilang.
        </Alert>
      )}
      <Stack direction="row" spacing={2} sx={{ mb: 2 }}>
        <TextField
          select
          label="Holat"
          value={status}
          onChange={(e) => {
            setStatus(e.target.value);
            setPage(1);
          }}
          sx={{ minWidth: 200 }}
        >
          <MenuItem value="">Barchasi</MenuItem>
          {Object.entries(statuses).map(([k, l]) => (
            <MenuItem key={k} value={k}>
              {l}
            </MenuItem>
          ))}
        </TextField>
        {admin && (
          <Button
            onClick={() => {
              setCreating(true);
              setDialogError("");
            }}
          >
            Yangi yozuv
          </Button>
        )}
        <Button onClick={() => setRefresh((n) => n + 1)}>Yangilash</Button>
      </Stack>
      {error && <Alert severity="error">{error}</Alert>}
      {loading && <LinearProgress />}
      <Stack spacing={2}>
        {items.map((i) => (
          <Paper key={i.id} variant="outlined" sx={{ p: 2 }}>
            <Stack direction="row" justifyContent="space-between">
              <Typography variant="h6">{i.title}</Typography>
              <Chip label={statuses[i.status]} />
            </Stack>
            <Typography>
              {i.owner.name} · {i.startsOn.slice(0, 10)} —{" "}
              {i.dueOn.slice(0, 10)}
            </Typography>
            {i.student && (
              <Typography>
                {i.student.fullName} · {i.student.code}
              </Typography>
            )}
            <Button disabled={busy} onClick={() => open(i.id)}>
              Batafsil va tarix
            </Button>
          </Paper>
        ))}
      </Stack>
      {!loading && !error && !items.length && (
        <Typography>Yozuv yo‘q.</Typography>
      )}
      <Stack direction="row" spacing={2} sx={{ my: 2 }}>
        <Button
          disabled={page === 1 || loading}
          onClick={() => setPage((n) => n - 1)}
        >
          Oldingi
        </Button>
        <Typography>
          {page}-sahifa · Jami {total}
        </Typography>
        <Button
          disabled={page * 20 >= total || loading}
          onClick={() => setPage((n) => n + 1)}
        >
          Keyingi
        </Button>
      </Stack>
      <Dialog
        open={creating || !!detail}
        onClose={() => {
          if (!busy) {
            setCreating(false);
            setDetail(null);
          }
        }}
        fullWidth
        maxWidth="md"
      >
        <Box component="form" onSubmit={save}>
          <DialogTitle>
            {creating ? kinds[kind] + " — yangi yozuv" : detail?.title}
          </DialogTitle>
          <DialogContent>
            <Stack spacing={2} sx={{ pt: 1 }}>
              {dialogError && <Alert severity="error">{dialogError}</Alert>}
              {creating ? (
                <>
                  <TextField
                    name="title"
                    label="Sarlavha"
                    required
                    slotProps={{ htmlInput: { maxLength: 150 } }}
                  />
                  <TextField
                    name="description"
                    label="Tavsif"
                    multiline
                    minRows={3}
                    required
                    slotProps={{ htmlInput: { maxLength: 5000 } }}
                  />
                  {kind === "CASE" && (
                    <TextField
                      select
                      name="evidenceType"
                      label="Ma’lumot turi"
                      defaultValue="UNVERIFIED"
                    >
                      {Object.entries(evidence).map(([k, l]) => (
                        <MenuItem key={k} value={k}>
                          {l}
                        </MenuItem>
                      ))}
                    </TextField>
                  )}
                  <TextField
                    name="studentCode"
                    label="O‘quvchi kodi"
                    required={kind === "CASE"}
                    helperText={kind === "CASE" ? "Majburiy" : "Ixtiyoriy"}
                  />
                  <TextField
                    name="startsOn"
                    type="date"
                    label="Boshlanish sanasi"
                    required
                    slotProps={{ inputLabel: { shrink: true } }}
                  />
                </>
              ) : (
                <>
                  <Typography sx={{ whiteSpace: "pre-wrap" }}>
                    {detail?.description}
                  </Typography>
                  {detail?.kind === "CASE" && (
                    <Chip label={evidence[detail.evidenceType!]} />
                  )}
                  <TextField
                    select
                    name="status"
                    label="Yangi holat"
                    defaultValue={detail?.status}
                  >
                    {Object.entries(statuses)
                      .filter(([k]) => admin || k !== "CANCELLED")
                      .map(([k, l]) => (
                        <MenuItem key={k} value={k}>
                          {l}
                        </MenuItem>
                      ))}
                  </TextField>
                  <TextField
                    name="note"
                    label="Natija / izoh / o‘zgartirish sababi"
                    required
                    multiline
                    minRows={2}
                    slotProps={{ htmlInput: { minLength: 5, maxLength: 2000 } }}
                  />
                </>
              )}
              {admin && (
                <>
                  <TextField
                    select
                    name="ownerId"
                    label="Mas’ul"
                    defaultValue={detail?.ownerId || ""}
                    required
                  >
                    {owners.map((o) => (
                      <MenuItem key={o.id} value={o.id}>
                        {o.name} · {o.role}
                      </MenuItem>
                    ))}
                  </TextField>
                  <TextField
                    name="dueOn"
                    type="date"
                    label="Muddat / qayta ko‘rish sanasi"
                    defaultValue={detail?.dueOn.slice(0, 10) || ""}
                    required
                    slotProps={{ inputLabel: { shrink: true } }}
                  />
                </>
              )}
              {detail && (
                <>
                  <Typography variant="h6">Oxirgi 50 o‘zgarish</Typography>
                  {detail.logs?.map((l) => (
                    <Box
                      key={l.id}
                      sx={{ borderBottom: "1px solid #ddd", pb: 1 }}
                    >
                      <Typography>
                        {uzDateTime(l.createdAt)}{" "}
                        · {l.actor.name}
                      </Typography>
                      <Typography>
                        {l.beforeStatus ? statuses[l.beforeStatus] + " → " : ""}
                        {statuses[l.afterStatus]}
                      </Typography>
                      <Typography sx={{ whiteSpace: "pre-wrap" }}>
                        {l.note}
                      </Typography>
                    </Box>
                  ))}
                </>
              )}
            </Stack>
          </DialogContent>
          <DialogActions>
            <Button
              disabled={busy}
              onClick={() => {
                setCreating(false);
                setDetail(null);
              }}
            >
              Yopish
            </Button>
            <Button
              type="submit"
              variant="contained"
              disabled={
                busy ||
                (!admin &&
                  !!detail &&
                  ["DONE", "CANCELLED"].includes(detail.status))
              }
            >
              Saqlash
            </Button>
          </DialogActions>
        </Box>
      </Dialog>
    </Box>
  );
}
