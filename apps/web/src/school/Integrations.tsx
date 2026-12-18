/**
 * Sozlamalar → Integratsiyalar (owner only): Eskiz SMS, the Telegram worker and parent message templates.
 * Secret fields are write-only: the server says whether a value is saved, never what it is.
 */
import { useEffect, useMemo, useState } from "react";
import { Alert, Box, Button, Chip, IconButton, InputAdornment, LinearProgress, Stack, Tab, Tabs, TextField, Tooltip, Typography } from "@mui/material";
import ContentCopyRounded from "@mui/icons-material/ContentCopyRounded";
import VisibilityRounded from "@mui/icons-material/VisibilityRounded";
import VisibilityOffRounded from "@mui/icons-material/VisibilityOffRounded";
import SmsOutlined from "@mui/icons-material/SmsOutlined";
import TelegramIcon from "@mui/icons-material/Telegram";
import NotesRounded from "@mui/icons-material/NotesRounded";
import { post } from "../api";
import { PageHeader, Section, StatusPill, uzDateTime } from "../ui";
import { FormDialog, toast, useAction, useLoad } from "../kit";
import { tokens } from "../theme";

type Kind = "ABSENT" | "LOW_MARK" | "DEBT" | "TEST";
type Data = {
  keyOk: boolean;
  eskiz: { email: string; from: string; passwordSet: boolean; passwordUnreadable: boolean; source: "db" | "env" | null };
  telegram: { apiId: string; apiHashSet: boolean; tokenSet: boolean; envToken: boolean; seen: string | null };
  templates: Record<Kind, string>;
  defaults: Record<Kind, string>;
  placeholders: Record<Kind, string[]>;
};

const KIND_LABEL: Record<Kind, string> = { ABSENT: "Darsga kelmadi", LOW_MARK: "Past baho", DEBT: "Qarzdorlik", TEST: "Sinov xabari" };
const PLACEHOLDER_LABEL: Record<string, string> = { oquvchi: "o‘quvchi F.I.Sh.", sana: "sana", vaqt: "dars vaqti", fan: "fan", baho: "baho", shkala: "baho shkalasi", summa: "qarz summasi", oy: "oy", maktab: "maktab nomi" };
const SAMPLE: Record<string, string> = { oquvchi: "Karimov Jasur", sana: "10-dekabr", vaqt: "09:00", fan: "Matematika", baho: "2", shkala: "5", summa: "450 000", oy: "dekabr", maktab: "Ziyo maktabi" };

/** GSM-7 basic set; anything else (‘ ’ ʻ, Cyrillic) makes the SMS Unicode: 70 characters per part instead of 160. */
const GSM = "@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !\"#¤%&'()*+,-./0123456789:;<=>?¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà^{}\\[~]|€";
function smsParts(text: string) {
  const unicode = [...text].some((c) => !GSM.includes(c));
  const len = [...text].length + (unicode ? 0 : [...text].filter((c) => "^{}\\[~]|€".includes(c)).length);
  const single = unicode ? 70 : 160;
  const multi = unicode ? 67 : 153;
  return { unicode, len, parts: len <= single ? 1 : Math.ceil(len / multi) };
}
const fill = (t: string) => t.replace(/\{([a-z]+)\}/g, (m, k: string) => SAMPLE[k] ?? m).replace(/[ \t]{2,}/g, " ").replace(/ +([.,!?])/g, "$1").trim();

function SecretField({ label, set, value, onChange, helper }: { label: string; set: boolean; value: string; onChange: (v: string) => void; helper?: string }) {
  const [show, setShow] = useState(false);
  return (
    <TextField
      label={label}
      type={show ? "text" : "password"}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      autoComplete="new-password"
      placeholder={set ? "•••••••• (saqlangan)" : ""}
      helperText={helper ?? (set ? "Saqlangan. O‘zgartirish uchun yangisini kiriting, aks holda bo‘sh qoldiring." : undefined)}
      slotProps={{
        inputLabel: { shrink: set || !!value || undefined },
        input: {
          endAdornment: (
            <InputAdornment position="end">
              <IconButton aria-label={show ? "Yashirish" : "Ko‘rsatish"} onClick={() => setShow(!show)} edge="end" size="small">
                {show ? <VisibilityOffRounded fontSize="small" /> : <VisibilityRounded fontSize="small" />}
              </IconButton>
            </InputAdornment>
          ),
        },
      }}
    />
  );
}

function Header({ icon, title, status }: { icon: React.ReactNode; title: string; status: React.ReactNode }) {
  return (
    <Stack direction="row" alignItems="center" gap={1.5} sx={{ mb: 2 }}>
      <Box sx={{ width: 40, height: 40, borderRadius: 2, display: "grid", placeItems: "center", bgcolor: tokens.primarySoft, color: tokens.primary }} aria-hidden>
        {icon}
      </Box>
      <Typography variant="h6" component="h2" sx={{ flex: 1 }}>{title}</Typography>
      {status}
    </Stack>
  );
}

function EskizCard({ data, reload }: { data: Data; reload: () => void }) {
  const e = data.eskiz;
  const [f, setF] = useState({ email: e.email, password: "", from: e.from });
  const [check, setCheck] = useState<{ ok: boolean; balance?: number | null; message?: string } | null>(null);
  const act = useAction();
  useEffect(() => setF({ email: e.email, password: "", from: e.from }), [e.email, e.from]);
  const save = async () => {
    if (await act.run(() => post("integrations/eskiz", f), "Eskiz sozlamalari saqlandi")) {
      setCheck(null);
      reload();
    }
  };
  return (
    <Section>
      <Header
        icon={<SmsOutlined />}
        title="Eskiz SMS"
        status={<StatusPill label={e.source === "db" ? "Ulangan" : e.source === "env" ? "Server .env orqali ulangan" : "Ulanmagan"} tint={e.source ? "green" : "slate"} />}
      />
      <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
        notify.eskiz.uz akkauntingiz ma’lumotlari. SMS jo‘natishdan oldin Eskiz kabinetida xabar shablonlarini moderatsiyadan o‘tkazing: matn quyidagi shablonlar bilan bir xil bo‘lishi kerak.
      </Typography>
      <Stack gap={2}>
        {act.error && <Alert severity="error">{act.error}</Alert>}
        {e.passwordUnreadable && <Alert severity="warning">Saqlangan parolni o‘qib bo‘lmadi (server kaliti o‘zgargan). Parolni qayta kiriting.</Alert>}
        <TextField label="Email (Eskiz login)" type="email" value={f.email} onChange={(x) => setF({ ...f, email: x.target.value })} autoComplete="off" />
        <SecretField label="Parol (Eskiz)" set={e.passwordSet} value={f.password} onChange={(v) => setF({ ...f, password: v })} />
        <TextField label="Jo‘natuvchi nomi (nickname)" value={f.from} onChange={(x) => setF({ ...f, from: x.target.value })} helperText="Eskiz tasdiqlagan nom. Tasdiqlanmagan bo‘lsa 4546." slotProps={{ htmlInput: { maxLength: 11 } }} />
        {check && (check.ok ? <Alert severity="success">Ulanish ishlayapti.{check.balance != null ? ` SMS balansi: ${check.balance.toLocaleString("ru-RU")}` : ""}</Alert> : <Alert severity="error">{check.message}</Alert>)}
        <Stack direction="row" gap={1} flexWrap="wrap">
          <Button variant="contained" onClick={save} disabled={act.busy}>Saqlash</Button>
          <Button onClick={async () => { const r = await act.run(() => post("integrations/eskiz/check", {}) as Promise<{ ok: boolean; balance?: number | null; message?: string }>); if (r) setCheck(r); }} disabled={act.busy || !e.source}>
            Ulanishni tekshirish
          </Button>
          {e.passwordSet && (
            <Button color="error" onClick={async () => { if (window.confirm("Eskiz ma’lumotlarini o‘chirasizmi? SMS yuborish to‘xtaydi.") && (await act.run(() => post("integrations/eskiz", { clear: true }), "Eskiz o‘chirildi"))) reload(); }} disabled={act.busy}>
              Uzish
            </Button>
          )}
        </Stack>
      </Stack>
    </Section>
  );
}

function TelegramCard({ data, reload }: { data: Data; reload: () => void }) {
  const t = data.telegram;
  const [f, setF] = useState({ apiId: t.apiId, apiHash: "" });
  const [token, setToken] = useState("");
  const act = useAction();
  useEffect(() => setF({ apiId: t.apiId, apiHash: "" }), [t.apiId]);
  const alive = t.seen && Date.now() - new Date(t.seen).getTime() < 5 * 60000;
  return (
    <Section>
      <Header
        icon={<TelegramIcon />}
        title="Telegram"
        status={<StatusPill label={alive ? "Worker ishlayapti" : t.seen ? `Oxirgi aloqa ${uzDateTime(t.seen)}` : "Worker ulanmagan"} tint={alive ? "green" : "slate"} />}
      />
      <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
        Xabarlar maktabning Telegram akkauntidan yuboriladi. API ID va API hash ni shu akkaunt bilan my.telegram.org → API development tools bo‘limidan oling.
      </Typography>
      <Alert severity="warning" sx={{ mb: 2 }}>Alohida maktab raqamidan foydalaning. Telegram notanishlarga ko‘p yozgan akkauntni cheklashi yoki bloklashi mumkin.</Alert>
      <Stack gap={2}>
        {act.error && <Alert severity="error">{act.error}</Alert>}
        <TextField label="API ID" value={f.apiId} onChange={(x) => setF({ ...f, apiId: x.target.value.replace(/\D/g, "") })} slotProps={{ htmlInput: { inputMode: "numeric", maxLength: 12 } }} />
        <SecretField label="API hash" set={t.apiHashSet} value={f.apiHash} onChange={(v) => setF({ ...f, apiHash: v.trim() })} />
        <Stack direction="row" gap={1} flexWrap="wrap">
          <Button variant="contained" onClick={async () => { if (await act.run(() => post("integrations/telegram", f), "Telegram ma’lumotlari saqlandi")) reload(); }} disabled={act.busy}>Saqlash</Button>
        </Stack>
        <Box sx={{ pt: 2, borderTop: `1px solid ${tokens.border}` }}>
          <Typography fontWeight={600}>Worker tokeni</Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
            {t.tokenSet ? "Token yaratilgan." : t.envToken ? "Server .env faylidagi token ishlatilmoqda." : "Token yo‘q."} Yangi token yaratilsa, eskisi ishlamay qoladi (.env dagi token esa ishlashda davom etadi).
          </Typography>
          <Button variant="outlined" onClick={async () => { if (t.tokenSet && !window.confirm("Yangi token yaratilsa, eski token bilan ishlayotgan worker to‘xtaydi. Davom etasizmi?")) return; const r = await act.run(() => post("integrations/telegram/token", {}) as Promise<{ token: string }>); if (r) { setToken(r.token); reload(); } }} disabled={act.busy}>
            {t.tokenSet ? "Yangi token yaratish" : "Token yaratish"}
          </Button>
        </Box>
      </Stack>
      <FormDialog open={!!token} title="Worker tokeni" subtitle="Faqat hozir ko‘rsatiladi" onClose={() => setToken("")} submitLabel="Nusxa oldim" onSubmit={() => setToken("")}>
        <Alert severity="info">Tokenni EduNIS papkasidagi <b>.env</b> fayliga <code>TELEGRAM_WORKER_TOKEN=…</code> qatoriga yozing va workerni qayta ishga tushiring. Uni hech kimga yubormang.</Alert>
        <TextField
          value={token}
          label="TELEGRAM_WORKER_TOKEN"
          slotProps={{ input: { readOnly: true, sx: { fontFamily: "monospace" }, endAdornment: <InputAdornment position="end"><Tooltip title="Nusxa olish"><IconButton aria-label="Nusxa olish" onClick={() => void navigator.clipboard.writeText(token).then(() => toast("Nusxa olindi"))}><ContentCopyRounded fontSize="small" /></IconButton></Tooltip></InputAdornment> } }}
        />
        <Typography variant="body2" color="text.secondary">Keyin: <code>docker compose --profile telegram run --rm telegram python login.py</code> (bir marta), so‘ng <code>docker compose --profile telegram up -d telegram</code>.</Typography>
      </FormDialog>
    </Section>
  );
}

function TemplatesCard({ data, reload }: { data: Data; reload: () => void }) {
  const [tab, setTab] = useState<Kind>("ABSENT");
  const [tpl, setTpl] = useState(data.templates);
  const act = useAction();
  useEffect(() => setTpl(data.templates), [data.templates]);
  const dirty = (Object.keys(tpl) as Kind[]).some((k) => tpl[k] !== data.templates[k]);
  const preview = useMemo(() => fill(tpl[tab]), [tpl, tab]);
  const sms = smsParts(preview);
  const insert = (p: string) => setTpl({ ...tpl, [tab]: `${tpl[tab].replace(/\s+$/, "")} {${p}}` });
  return (
    <Section>
      <Header icon={<NotesRounded />} title="Xabar shablonlari" status={dirty ? <StatusPill label="Saqlanmagan" tint="orange" /> : null} />
      <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
        Ota-onaga boradigan matnlar. Jingalak qavsdagi so‘zlar o‘rniga haqiqiy ma’lumot qo‘yiladi. SMS uchun bu matnlarni Eskiz kabinetida ham shablon sifatida tasdiqlating.
      </Typography>
      <Tabs value={tab} onChange={(_, v) => setTab(v)} variant="scrollable" sx={{ mb: 2, borderBottom: `1px solid ${tokens.border}` }}>
        {(Object.keys(KIND_LABEL) as Kind[]).map((k) => <Tab key={k} value={k} label={KIND_LABEL[k]} />)}
      </Tabs>
      <Stack gap={1.5}>
        {act.error && <Alert severity="error">{act.error}</Alert>}
        <TextField label={`${KIND_LABEL[tab]}: matn`} value={tpl[tab]} onChange={(e) => setTpl({ ...tpl, [tab]: e.target.value })} multiline minRows={3} slotProps={{ htmlInput: { maxLength: 600 } }} />
        <Stack direction="row" gap={0.75} flexWrap="wrap" alignItems="center">
          <Typography variant="caption" color="text.secondary" sx={{ mr: 0.5 }}>Qo‘shish:</Typography>
          {data.placeholders[tab].map((p) => <Chip key={p} size="small" variant="outlined" label={`{${p}} · ${PLACEHOLDER_LABEL[p] ?? p}`} onClick={() => insert(p)} />)}
        </Stack>
        <Box sx={{ p: 2, borderRadius: 2, bgcolor: tokens.surface }}>
          <Typography variant="caption" color="text.secondary">Namuna</Typography>
          <Typography sx={{ whiteSpace: "pre-wrap" }}>{preview}</Typography>
          <Typography variant="caption" color={sms.parts > 1 ? "warning.main" : "text.secondary"} component="p" sx={{ mt: 1 }}>
            {sms.len} belgi · {sms.parts} ta SMS{sms.unicode ? " · Unicode (o‘ va g‘ dagi ‘ belgisi tufayli bitta SMS 70 belgi). Oddiy ' ishlatsangiz 160 belgigacha bitta SMS bo‘ladi." : ""}
          </Typography>
        </Box>
        <Stack direction="row" gap={1} flexWrap="wrap">
          <Button variant="contained" disabled={!dirty || act.busy} onClick={async () => { if (await act.run(() => post("integrations/templates", tpl), "Shablonlar saqlandi")) reload(); }}>Saqlash</Button>
          <Button disabled={tpl[tab] === data.defaults[tab]} onClick={() => setTpl({ ...tpl, [tab]: data.defaults[tab] })}>Standart matnga qaytarish</Button>
          {dirty && <Button onClick={() => setTpl(data.templates)}>Bekor qilish</Button>}
        </Stack>
      </Stack>
    </Section>
  );
}

export function IntegrationsPage() {
  const { data, error, loading, reload } = useLoad<Data>("integrations");
  return (
    <Box>
      <PageHeader title="Integratsiyalar" />
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      {loading && !data && <LinearProgress />}
      {data && (
        <Stack gap={2}>
          {!data.keyOk && <Alert severity="warning">Serverda SECRETS_KEY yoki POSTGRES_PASSWORD o‘rnatilmagan: parol va kalitlarni saqlab bo‘lmaydi.</Alert>}
          <Box sx={{ display: "grid", gap: 2, gridTemplateColumns: { xs: "1fr", lg: "1fr 1fr" }, alignItems: "start" }}>
            <EskizCard data={data} reload={reload} />
            <TelegramCard data={data} reload={reload} />
          </Box>
          <TemplatesCard data={data} reload={reload} />
        </Stack>
      )}
    </Box>
  );
}
