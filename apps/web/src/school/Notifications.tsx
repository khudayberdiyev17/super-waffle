/**
 * Sozlamalar → Xabarnomalar: which events reach parents, through which channel, and the message log.
 * Credentials (Eskiz login, Telegram worker token) live in the server's environment, never here.
 */
import { useEffect, useState } from "react";
import { Alert, Box, Button, FormControlLabel, LinearProgress, MenuItem, Stack, Switch, TextField, ToggleButton, ToggleButtonGroup, Typography } from "@mui/material";
import SendRounded from "@mui/icons-material/SendRounded";
import { post } from "../api";
import { PageHeader, Section, StatusPill, uzDateTime } from "../ui";
import { DataTable, PhoneField, phoneValue, qs, useAction, useLoad } from "../kit";
import type { Tint } from "../theme";

type Settings = {
  enabled: boolean;
  telegram: boolean;
  sms: boolean;
  absent: boolean;
  absentMode: "FIRST" | "EACH";
  lowMark: boolean;
  lowMarkMax: number;
  debt: boolean;
  debtDay: number;
  debtMin: number;
  delay: number;
};
type Status = { eskiz: boolean; eskizFrom: string; telegramToken: boolean; telegramSeen: string | null };
type Item = { id: string; kind: string; phone: string; recipient: string; text: string; channel: string; status: string; error: string; attempts: number; createdAt: string; sentAt: string | null };

const KIND: Record<string, string> = { ABSENT: "Darsga kelmadi", LOW_MARK: "Past baho", DEBT: "Qarzdorlik", TEST: "Sinov" };
const STATUS: Record<string, { label: string; tint: Tint }> = {
  PENDING: { label: "Navbatda", tint: "blue" },
  SENDING: { label: "Yuborilmoqda", tint: "orange" },
  SENT: { label: "Yuborildi", tint: "green" },
  FAILED: { label: "Xato", tint: "red" },
  CANCELLED: { label: "Bekor qilindi", tint: "slate" },
};

export function NotificationsPage() {
  const cfg = useLoad<{ settings: Settings; status: Status }>("notify/settings");
  const [s, setS] = useState<Settings | null>(null);
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const log = useLoad<{ items: Item[]; total: number; week: Record<string, number> }>(`notify/log${qs({ status, page })}`);
  const [testPhone, setTestPhone] = useState("");
  const [testChannel, setTestChannel] = useState("SMS");
  const act = useAction();
  useEffect(() => setS(cfg.data?.settings ?? null), [cfg.data]);
  useEffect(() => setPage(1), [status]);
  if (!s || !cfg.data) return <LinearProgress />;
  const st = cfg.data.status;
  const set = (patch: Partial<Settings>) => setS({ ...s, ...patch });
  const telegramAlive = st.telegramSeen && Date.now() - new Date(st.telegramSeen).getTime() < 5 * 60000;
  const save = async () => {
    if (await act.run(() => post("notify/settings", s), "Sozlamalar saqlandi")) void cfg.reload();
  };
  return (
    <Box>
      <PageHeader title="Xabarnomalar" />
      {act.error && <Alert severity="error" sx={{ mb: 2 }}>{act.error}</Alert>}
      <Stack direction={{ xs: "column", lg: "row" }} gap={2} alignItems="flex-start">
        <Section title="Qachon xabar boradi" sx={{ flex: 1, width: "100%" }}>
          <Stack gap={2}>
            <FormControlLabel control={<Switch checked={s.enabled} onChange={(e) => set({ enabled: e.target.checked })} />} label={<b>Xabarnomalar yoqilgan</b>} />
            <Stack gap={1} sx={{ opacity: s.enabled ? 1 : 0.6 }}>
              <FormControlLabel control={<Switch checked={s.absent} onChange={(e) => set({ absent: e.target.checked })} />} label="Darsga kelmasa" />
              {s.absent && (
                <ToggleButtonGroup exclusive size="small" value={s.absentMode} onChange={(_, v) => v && set({ absentMode: v })} sx={{ ml: 6 }}>
                  <ToggleButton value="FIRST">Kuniga bitta (birinchi qoldirilgan dars)</ToggleButton>
                  <ToggleButton value="EACH">Har bir dars uchun</ToggleButton>
                </ToggleButtonGroup>
              )}
              <FormControlLabel control={<Switch checked={s.lowMark} onChange={(e) => set({ lowMark: e.target.checked })} />} label="Past baho olsa" />
              {s.lowMark && (
                <TextField select size="small" label="Past baho" value={s.lowMarkMax} onChange={(e) => set({ lowMarkMax: Number(e.target.value) })} sx={{ ml: 6, maxWidth: 220 }}>
                  {[1, 2, 3].map((m) => <MenuItem key={m} value={m}>{m} va undan past</MenuItem>)}
                </TextField>
              )}
              <FormControlLabel control={<Switch checked={s.debt} onChange={(e) => set({ debt: e.target.checked })} />} label="To‘lovdan qarzi bo‘lsa (oyiga bir marta)" />
              {s.debt && (
                <Stack direction={{ xs: "column", sm: "row" }} gap={2} sx={{ ml: 6 }}>
                  <TextField size="small" type="number" label="Har oyning shu kunidan" sx={{ minWidth: 200 }} value={s.debtDay} onChange={(e) => set({ debtDay: Math.max(1, Math.min(28, Number(e.target.value) || 1)) })} slotProps={{ htmlInput: { min: 1, max: 28 } }} />
                  <TextField size="small" type="number" label="Qarz kamida, so‘m" sx={{ minWidth: 200 }} value={s.debtMin} onChange={(e) => set({ debtMin: Math.max(0, Number(e.target.value) || 0) })} slotProps={{ htmlInput: { min: 0, step: 10000 } }} />
                </Stack>
              )}
            </Stack>
            <TextField size="small" type="number" label="Kutish vaqti, daqiqa" value={s.delay} onChange={(e) => set({ delay: Math.max(0, Math.min(120, Number(e.target.value) || 0)) })} helperText="O‘qituvchi xato belgilasa, shu vaqt ichida tuzatsa xabar ketmaydi" sx={{ maxWidth: 320 }} />
            <Box>
              <Button variant="contained" onClick={save} disabled={act.busy}>Saqlash</Button>
            </Box>
          </Stack>
        </Section>
        <Section title="Kanallar" sx={{ flex: 1, width: "100%" }}>
          <Stack gap={2}>
            <Box>
              <FormControlLabel control={<Switch checked={s.telegram} onChange={(e) => set({ telegram: e.target.checked })} />} label={<b>Telegram</b>} />
              <Stack direction="row" gap={1} flexWrap="wrap" sx={{ ml: 6 }}>
                <StatusPill label={st.telegramToken ? "Token sozlangan" : "Token sozlanmagan"} tint={st.telegramToken ? "green" : "red"} />
                <StatusPill label={telegramAlive ? "Bot ishlayapti" : st.telegramSeen ? `Oxirgi aloqa ${uzDateTime(st.telegramSeen)}` : "Bot ulanmagan"} tint={telegramAlive ? "green" : "orange"} />
              </Stack>
              <Typography variant="body2" color="text.secondary" sx={{ ml: 6, mt: 1 }}>Maktabning Telegram akkaunti orqali yuboriladi. Ulash: Sozlamalar → Integratsiyalar.</Typography>
            </Box>
            <Box>
              <FormControlLabel control={<Switch checked={s.sms} onChange={(e) => set({ sms: e.target.checked })} />} label={<b>SMS (Eskiz)</b>} />
              <Stack direction="row" gap={1} flexWrap="wrap" sx={{ ml: 6 }}>
                <StatusPill label={st.eskiz ? `Eskiz sozlangan · ${st.eskizFrom}` : "Eskiz sozlanmagan"} tint={st.eskiz ? "green" : "red"} />
              </Stack>
              <Typography variant="body2" color="text.secondary" sx={{ ml: 6, mt: 1 }}>Eskiz ma’lumotlari Sozlamalar → Integratsiyalar sahifasida kiritiladi. Telegram bo‘lmagan raqamlarga ham SMS ketadi.</Typography>
            </Box>
            <Stack direction={{ xs: "column", sm: "row" }} gap={1} alignItems={{ sm: "flex-start" }}>
              <PhoneField size="small" label="Sinov uchun o‘z raqamingiz" value={testPhone} onChange={setTestPhone} sx={{ flex: 1 }} />
              <TextField select size="small" value={testChannel} onChange={(e) => setTestChannel(e.target.value)} sx={{ width: 140 }}>
                <MenuItem value="SMS">SMS</MenuItem>
                <MenuItem value="TELEGRAM">Telegram</MenuItem>
              </TextField>
              <Button
                startIcon={<SendRounded />}
                disabled={!phoneValue(testPhone) || act.busy}
                onClick={async () => {
                  if (await act.run(() => post("notify/test", { phone: phoneValue(testPhone), channel: testChannel }), "Sinov xabari navbatga qo‘yildi")) void log.reload();
                }}
              >
                Sinov
              </Button>
            </Stack>
          </Stack>
        </Section>
      </Stack>
      <Section
        title="Yuborilgan xabarlar"
        subtitle={log.data ? `Oxirgi 7 kun: ${log.data.week.SENT ?? 0} yuborildi, ${log.data.week.FAILED ?? 0} xato, ${log.data.week.PENDING ?? 0} navbatda` : undefined}
        actions={
          <ToggleButtonGroup exclusive size="small" value={status} onChange={(_, v) => setStatus(v ?? "")}>
            <ToggleButton value="SENT">Yuborilgan</ToggleButton>
            <ToggleButton value="PENDING">Navbatda</ToggleButton>
            <ToggleButton value="FAILED">Xato</ToggleButton>
          </ToggleButtonGroup>
        }
        padded={false}
        sx={{ mt: 2 }}
      >
        <DataTable
          rows={log.data?.items}
          loading={log.loading}
          error={log.error}
          rowKey={(r) => r.id}
          page={page}
          total={log.data?.total}
          onPage={setPage}
          empty="Hali xabar yo‘q"
          columns={[
            { key: "d", label: "Vaqt", render: (r) => uzDateTime(r.createdAt) },
            { key: "k", label: "Sabab", render: (r) => KIND[r.kind] ?? r.kind },
            { key: "r", label: "Kimga", render: (r) => <Box><Typography fontWeight={600} fontSize={14}>{r.recipient || "—"}</Typography><Typography variant="caption" color="text.secondary">+{r.phone}</Typography></Box> },
            { key: "t", label: "Matn", render: (r) => <Typography variant="body2" sx={{ maxWidth: 420 }}>{r.text}</Typography> },
            { key: "c", label: "Kanal", render: (r) => (r.channel === "TELEGRAM" ? "Telegram" : "SMS") },
            {
              key: "s",
              label: "Holat",
              render: (r) => (
                <Stack gap={0.5} alignItems="flex-start">
                  <StatusPill label={STATUS[r.status]?.label ?? r.status} tint={STATUS[r.status]?.tint ?? "slate"} />
                  {r.error && <Typography variant="caption" color="text.secondary" sx={{ maxWidth: 220 }}>{r.error}</Typography>}
                  {(r.status === "FAILED" || r.status === "CANCELLED") && (
                    <Button size="small" onClick={async () => { if (await act.run(() => post(`notify/${r.id}/retry`, {}), "Qayta navbatga qo‘yildi")) void log.reload(); }}>Qayta yuborish</Button>
                  )}
                </Stack>
              ),
            },
          ]}
        />
      </Section>
    </Box>
  );
}
