import { useEffect, useState } from "react";
import { Alert, Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, IconButton, LinearProgress, MenuItem, Paper, Stack, TextField, Tooltip, Typography } from "@mui/material";
import RefreshRounded from "@mui/icons-material/RefreshRounded";
import EventBusyOutlined from "@mui/icons-material/EventBusyOutlined";
import { EmptyState, Section, StatusPill } from "./ui";
import { tokens, type Tint } from "./theme";
import { api, post } from "./api";
import { AttendanceDialog } from "./QuickAttendance";
export function DailyLessons({ classId = "", family = false }: { classId?: string; family?: boolean }) {
  const [on, setOn] = useState(new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Tashkent" }));
  const [items, setItems] = useState<{ id: string; startMinute: number; endMinute: number; schoolClass: { name: string }; subject: string; teacher: string; total: number; marked: number; unmarked: number; attendancePercent: number | null; canEdit: boolean; children?: { name: string; status: string }[] }[]>([]);
  const [error, setError] = useState(""), [loading, setLoading] = useState(false), [reload, setReload] = useState(0), [slot, setSlot] = useState("");
  useEffect(() => { let live = true; setLoading(true); setError(""); setItems([]); setSlot(""); api(`academic-operations/daily?on=${on}&classId=${encodeURIComponent(classId)}`).then(d => { if (live) setItems(d); }).catch(e => { if (live) setError(e.message); }).finally(() => { if (live) setLoading(false); }); return () => { live = false; }; }, [on, classId, reload]);
  const clock = (n: number) => `${String(Math.floor(n / 60)).padStart(2, "0")}:${String(n % 60).padStart(2, "0")}`;
  const labels: Record<string, string> = { PRESENT: "Keldi", ABSENT: "Kelmadi", LATE: "Kechikdi", EXCUSED: "Sababli", UNMARKED: "Belgilanmagan" };
  const tone: Record<string, Tint> = { PRESENT: "green", ABSENT: "red", LATE: "orange", EXCUSED: "blue", UNMARKED: "slate" };
  return <Section
    title={family ? "Farzandingiz darslari" : "Kunlik darslar va davomat"}
    subtitle={family ? "Tanlangan kundagi darslar va davomat holati" : "Davomat = (Keldi + Kechikdi) / sinf tarkibi. Barcha belgilar kiritilmaguncha foiz ko‘rsatilmaydi."}
    actions={<><TextField type="date" label="Sana" value={on} onChange={e => setOn(e.target.value)} slotProps={{ inputLabel: { shrink: true } }} sx={{ width: 170 }} /><Tooltip title="Yangilash"><IconButton aria-label="Yangilash" onClick={() => setReload(r => r + 1)}><RefreshRounded fontSize="small" /></IconButton></Tooltip></>}
    padded={false}>
    {loading && <LinearProgress />}
    {error && <Alert severity="error" sx={{ m: 2 }}>{error}</Alert>}
    {!loading && !error && !items.length && <EmptyState compact title="Bu sanada dars yo‘q" description="Boshqa sanani tanlang yoki dars jadvalini to‘ldiring." icon={<EventBusyOutlined />} />}
    <Stack component="ul" sx={{ listStyle: "none", m: 0, p: 0 }}>
      {items.map(i => {
        const pct = i.attendancePercent;
        return <Stack component="li" key={i.id} direction={{ xs: "column", sm: "row" }} gap={2} alignItems={{ sm: "center" }} sx={{ px: 2.5, py: 1.75, borderTop: `1px solid ${tokens.border}`, "&:first-of-type": { borderTop: 0 } }}>
          <Box sx={{ width: 92, flexShrink: 0 }}>
            <Typography sx={{ fontFamily: tokens.heading, fontWeight: 600, fontVariantNumeric: "tabular-nums" }}>{clock(i.startMinute)}</Typography>
            <Typography variant="caption" color="text.secondary">{clock(i.endMinute)} gacha</Typography>
          </Box>
          <Box sx={{ flex: 1, minWidth: 0 }}>
            <Typography fontWeight={600}>{i.subject} <Box component="span" sx={{ color: tokens.muted, fontWeight: 500 }}>· {i.schoolClass.name}</Box></Typography>
            <Typography variant="body2" color="text.secondary">{i.teacher}</Typography>
            {family && <Stack direction="row" gap={1} flexWrap="wrap" sx={{ mt: 1 }}>{i.children?.map(c => <StatusPill key={c.name} label={`${c.name}: ${labels[c.status]}`} tint={tone[c.status] ?? "slate"} />)}</Stack>}
          </Box>
          {!family && <Box sx={{ width: { sm: 220 }, flexShrink: 0 }}>
            <Stack direction="row" justifyContent="space-between"><Typography variant="caption" color="text.secondary">{i.marked}/{i.total} belgilangan</Typography><Typography variant="caption" fontWeight={700}>{pct === null ? "—" : pct + "%"}</Typography></Stack>
            <LinearProgress variant="determinate" value={i.total ? (i.marked / i.total) * 100 : 0} sx={{ mt: 0.75, height: 6, borderRadius: 3 }} color={i.unmarked ? "warning" : "success"} />
          </Box>}
          {i.canEdit && <Button variant="outlined" size="small" onClick={() => setSlot(i.id)} sx={{ flexShrink: 0 }}>Davomat</Button>}
        </Stack>;
      })}
    </Stack>
    <AttendanceDialog open={!!slot} slotId={slot} date={on} startMinute={items.find(i => i.id === slot)?.startMinute} title={`Davomat · ${items.find(i => i.id === slot)?.subject ?? ""} · ${items.find(i => i.id === slot)?.schoolClass.name ?? ""}`} subtitle={on} onClose={saved => { setSlot(""); if (saved) setReload(r => r + 1); }} />
  </Section>;
}
export function Homeroom({ classId }: { classId: string }) {
  const [item, setItem] = useState<{ id: string; revision: number; homeroomTeacherId: string | null; homeroomTeacher: { name: string } | null } | null>(null);
  const [teachers, setTeachers] = useState<{ id: string; name: string }[]>([]), [teacherId, setTeacherId] = useState(""), [reason, setReason] = useState(""), [error, setError] = useState(""), [busy, setBusy] = useState(false), [reload, setReload] = useState(0);
  useEffect(() => { let live = true; setItem(null); setError(""); Promise.all([api("academic-operations/classes"), api("teaching/teachers")]).then(([classes, staff]) => { if (!live) return; const c = classes.find((c: { id: string }) => c.id === classId); setItem(c || null); setTeacherId(c?.homeroomTeacherId || ""); setTeachers(staff); }).catch(e => { if (live) setError(e.message); }); return () => { live = false; }; }, [classId, reload]);
  return <Paper variant="outlined" sx={{ p: 3 }}><Stack spacing={2}><Typography variant="h6">Sinf rahbari: {item?.homeroomTeacher?.name || "Biriktirilmagan"}</Typography>{error && <Alert severity="error">{error}</Alert>}<TextField select label="O‘qituvchi" value={teacherId} onChange={e => setTeacherId(e.target.value)}><MenuItem value="">Biriktirishni olib tashlash</MenuItem>{teachers.map(t => <MenuItem key={t.id} value={t.id}>{t.name}</MenuItem>)}</TextField><TextField label="Tayinlash / almashtirish sababi" value={reason} onChange={e => setReason(e.target.value)} /><Button disabled={busy || !item || reason.trim().length < 5} onClick={async () => { if (!item) return; setBusy(true); setError(""); try { await post("academic-operations/homeroom", { classId, teacherId: teacherId || null, revision: item.revision, reason }); setReason(""); setReload(r => r + 1); } catch (e) { setError((e as Error).message); } finally { setBusy(false); } }}>Saqlash</Button></Stack></Paper>;
}
export function TermControl({ yearId }: { yearId: string }) {
  const [terms, setTerms] = useState<{ id: string; number: number; closed: boolean; revision: number }[]>([]), [reload, setReload] = useState(0), [error, setError] = useState(""), [reason, setReason] = useState(""), [busy, setBusy] = useState(false);
  useEffect(() => { let live = true; api(`learning/terms?yearId=${yearId}`).then(d => { if (live) setTerms(d); }).catch(e => { if (live) setError(e.message); }); return () => { live = false; }; }, [yearId, reload]);
  return <Paper variant="outlined" sx={{ p: 3 }}><Stack spacing={2}><Typography variant="h6">Chorakni yopish / qayta ochish</Typography><Alert severity="info">Yopish butun o‘quv yilining tanlangan choragiga ta’sir qiladi: yangi baholash, baho va import bloklanadi. Natijalar joriy hisobda ko‘rsatiladi.</Alert>{error && <Alert severity="error">{error}</Alert>}<TextField label="Qaror sababi" value={reason} onChange={e => setReason(e.target.value)} /><Stack direction="row" gap={1} flexWrap="wrap">{terms.map(t => <Button key={t.id} disabled={busy || reason.trim().length < 5} onClick={async () => { setBusy(true); setError(""); try { await post("academic-operations/term-state", { termId: t.id, revision: t.revision, closed: !t.closed, reason }); setReason(""); setReload(r => r + 1); } catch (e) { setError((e as Error).message); } finally { setBusy(false); } }}>{t.number}-chorak: {t.closed ? "Qayta ochish" : "Yopish"}</Button>)}<Button onClick={() => setReload(r => r + 1)}>Yangilash</Button></Stack></Stack></Paper>;
}
