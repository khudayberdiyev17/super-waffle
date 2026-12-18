import { useEffect, useState } from "react";
import { Alert, Box, Button, Chip, Dialog, DialogActions, DialogContent, DialogTitle, LinearProgress, MenuItem, Paper, Stack, TextField, Typography } from "@mui/material";
import { api, post } from "./api";
import { uzDateTime } from "./ui";
type Item = { id: string; title: string; description: string; category: string; organizer: string; award: string; achievedOn: string; certificateNumber: string; certificateUrl: string; status: string; revision: number; members: { student: { id: string; fullName: string; code: string } }[] };
type History = { id: string; createdAt: string; actor: { name: string }; details: { before?: string; after?: string; note?: string } };
const labels: Record<string, string> = { PENDING: "Tasdiq kutilmoqda", APPROVED: "Tasdiqlangan", REJECTED: "Rad etilgan", REVOKED: "Bekor qilingan" };
const empty = { title: "", description: "", category: "", organizer: "", award: "", achievedOn: "", certificateNumber: "", certificateUrl: "", studentCodes: "" };
export function Achievements({ admin = false, family = false }: { admin?: boolean; family?: boolean }) {
  const [data, setData] = useState<{ items: Item[]; total: number }>({ items: [], total: 0 });
  const [page, setPage] = useState(1), [status, setStatus] = useState(""), [reload, setReload] = useState(0);
  const [error, setError] = useState(""), [loading, setLoading] = useState(true), [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false), [form, setForm] = useState(empty);
  const [review, setReview] = useState<{ item: Item; status: string } | null>(null), [note, setNote] = useState("");
  const [history, setHistory] = useState<History[] | null>(null);
  useEffect(() => {
    let active = true; setLoading(true); setError("");
    api(`achievements?page=${page}&status=${status}`).then(d => { if (active) setData(d); }).catch(e => { if (active) setError(e.message); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [page, status, reload]);
  async function save() {
    setBusy(true); setError("");
    try {
      if (review) await post(`achievements/${review.item.id}/review`, { revision: review.item.revision, status: review.status, note });
      else await post("achievements", { ...form, studentCodes: form.studentCodes.split(/[\s,;]+/).filter(Boolean) });
      setOpen(false); setReview(null); setForm(empty); setNote(""); setReload(r => r + 1);
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  return <Stack spacing={2} sx={{ mt: family ? 3 : 0 }}>
    {family && <Typography variant="h5">Yutuqlar portfoliosi</Typography>}
    <Stack direction="row" gap={2} flexWrap="wrap" alignItems="center">
      {!family && <><Button variant="contained" onClick={() => { setError(""); setOpen(true); }}>Yutuq qo‘shish</Button>
        <TextField select label="Holat" value={status} onChange={e => { setStatus(e.target.value); setPage(1); }} sx={{ minWidth: 210 }} size="small"><MenuItem value="">Barchasi</MenuItem>{Object.entries(labels).map(([k, v]) => <MenuItem key={k} value={k}>{v}</MenuItem>)}</TextField></>}
      <Button onClick={() => setReload(r => r + 1)} disabled={loading}>Yangilash</Button>
    </Stack>
    {error && !open && !review && <Alert severity="error">{error}</Alert>}
    {loading ? <LinearProgress /> : !error && <>
      {!data.items.length && <Alert severity="info">{family ? "Tasdiqlangan yutuqlar hozircha yo‘q." : "Yutuqlar topilmadi."}</Alert>}
      {data.items.map(item => <Paper key={item.id} variant="outlined" sx={{ p: 3 }}>
        <Stack spacing={1}>
          <Box><Chip size="small" color={item.status === "APPROVED" ? "success" : "default"} label={labels[item.status]} /></Box>
          <Typography variant="h6">{item.title}</Typography>
          <Typography>{item.award} · {item.category} · {item.achievedOn.slice(0, 10)}</Typography>
          <Typography color="text.secondary">Tashkilotchi: {item.organizer}</Typography>
          <Typography>{item.description}</Typography>
          <Typography>{item.members.map(m => `${m.student.fullName} (${m.student.code})`).join(", ")}</Typography>
          {item.certificateNumber && <Typography>Sertifikat: {item.certificateNumber}</Typography>}
          {item.certificateUrl && <Box><Button component="a" href={item.certificateUrl} target="_blank" rel="noopener noreferrer">Sertifikatni ochish</Button></Box>}
          {!family && <Stack direction="row" gap={1} flexWrap="wrap">
            <Button onClick={async () => { try { setHistory(await api(`achievements/${item.id}/history`)); } catch (e) { setError((e as Error).message); } }}>Tarix</Button>
            {admin && (item.status === "PENDING" ? ["APPROVED", "REJECTED"] : item.status === "APPROVED" ? ["REVOKED"] : ["PENDING"]).map(s => <Button key={s} onClick={() => { setError(""); setNote(""); setReview({ item, status: s }); }}>{s === "APPROVED" ? "Tasdiqlash" : s === "REJECTED" ? "Rad etish" : s === "REVOKED" ? "Bekor qilish" : "Qayta ko‘rib chiqish"}</Button>)}
          </Stack>}
        </Stack>
      </Paper>)}
      <Stack direction="row" gap={2} alignItems="center"><Button disabled={page <= 1} onClick={() => setPage(p => p - 1)}>Oldingi</Button><Typography>{page}-sahifa · {data.total} ta</Typography><Button disabled={page * 20 >= data.total} onClick={() => setPage(p => p + 1)}>Keyingi</Button></Stack>
    </>}
    <Dialog open={open || !!review} onClose={() => { if (!busy) { setOpen(false); setReview(null); setError(""); } }} fullWidth maxWidth="sm">
      <DialogTitle>{review ? labels[review.status] : "Yangi yutuq"}</DialogTitle>
      <DialogContent><Stack spacing={2} sx={{ pt: 1 }}>
        {error && <Alert severity="error">{error}</Alert>}
        {review ? <><Typography>{review.item.title}</Typography><TextField label="Qaror sababi" multiline minRows={2} value={note} onChange={e => setNote(e.target.value)} inputProps={{ maxLength: 500 }} /></> : <>
          <Alert severity="info">Yutuq admin tasdig‘idan keyin oilaning portfoliosida ko‘rinadi. Jamoaviy yutuq uchun bir nechta o‘quvchi kodini kiriting.</Alert>
          {(Object.entries({ title: "Yutuq nomi", description: "Tavsif", category: "Yo‘nalish (fan, sport, san’at…)", organizer: "Tashkilotchi", award: "Mukofot / egallagan o‘rin", studentCodes: "O‘quvchi kodlari (vergul bilan)", achievedOn: "Yutuq sanasi", certificateNumber: "Sertifikat raqami (ixtiyoriy)", certificateUrl: "Sertifikat HTTPS havolasi (ixtiyoriy)" }) as [keyof typeof empty, string][]).map(([k, label]) => <TextField key={k} label={label} type={k === "achievedOn" ? "date" : "text"} InputLabelProps={k === "achievedOn" ? { shrink: true } : undefined} multiline={k === "description"} minRows={k === "description" ? 3 : undefined} value={form[k]} onChange={e => setForm(f => ({ ...f, [k]: e.target.value }))} />)}
        </>}
      </Stack></DialogContent>
      <DialogActions><Button disabled={busy} onClick={() => { setOpen(false); setReview(null); setError(""); }}>Yopish</Button><Button variant="contained" disabled={busy || (!!review && note.trim().length < 5)} onClick={save}>{busy ? "Saqlanmoqda…" : "Saqlash"}</Button></DialogActions>
    </Dialog>
    <Dialog open={history !== null} onClose={() => setHistory(null)} fullWidth><DialogTitle>Yutuq tarixi</DialogTitle><DialogContent><Stack spacing={2}>{history?.map(h => <Box key={h.id}><Typography>{h.details.before ? `${labels[h.details.before]} → ${labels[h.details.after || ""]}` : "Yaratildi"}</Typography><Typography>{h.details.note}</Typography><Typography color="text.secondary">{h.actor.name} · {uzDateTime(h.createdAt)}</Typography></Box>)}</Stack></DialogContent><DialogActions><Button onClick={() => setHistory(null)}>Yopish</Button></DialogActions></Dialog>
  </Stack>;
}
