/**
 * Coins: the administrator's Gemifikatsiya page (gifts, orders, pupils, rules), the teacher's
 * "give coins" page, and the pupil's wallet with the gift shop. The auction is in Auction.tsx.
 */
import { useEffect, useState, type ReactNode } from "react";
import { Link as RouterLink, useLocation } from "react-router-dom";
import { Alert, Box, Button, ButtonBase, Checkbox, Chip, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, IconButton, InputAdornment, LinearProgress, MenuItem, Pagination, Paper, Skeleton, Stack, Switch, Tab, Tabs, TextField, Tooltip, Typography } from "@mui/material";
import AddRounded from "@mui/icons-material/AddRounded";
import AddPhotoAlternateOutlined from "@mui/icons-material/AddPhotoAlternateOutlined";
import CardGiftcardOutlined from "@mui/icons-material/CardGiftcardOutlined";
import EditOutlined from "@mui/icons-material/EditOutlined";
import EmojiEventsOutlined from "@mui/icons-material/EmojiEventsOutlined";
import EventAvailableOutlined from "@mui/icons-material/EventAvailableOutlined";
import GavelRounded from "@mui/icons-material/GavelRounded";
import LocalFireDepartmentOutlined from "@mui/icons-material/LocalFireDepartmentOutlined";
import PersonOutlineRounded from "@mui/icons-material/PersonOutlineRounded";
import ShoppingBagOutlined from "@mui/icons-material/ShoppingBagOutlined";
import StarOutlineRounded from "@mui/icons-material/StarOutlineRounded";
import ThumbUpOutlined from "@mui/icons-material/ThumbUpOutlined";
import UndoRounded from "@mui/icons-material/UndoRounded";
import WalletOutlined from "@mui/icons-material/AccountBalanceWalletOutlined";
import { api, can, post, type User } from "../api";
import { DataTable, FormDialog, SearchField, todayIso, useAction, useDebounced, useLoad, qs } from "../kit";
import { EmptyState, IconTile, PageHeader, Section, StatCard, StatusPill, uzDate, uzDateTime } from "../ui";
import { tokens, type Tint } from "../theme";
import { useCabinet } from "./Cabinet";
import { Auctions } from "./Auction";

/* ───────────── shared ───────────── */
const nf = new Intl.NumberFormat("ru-RU");
export const num = (n: number) => nf.format(n).replace(/\u00a0/g, " ");

export type CoinKind = "ACADEMIC" | "SYSTEM";
export const KINDS: Record<CoinKind, string> = { ACADEMIC: "Akademik", SYSTEM: "Tizim" };

/** Academic coins are gold with an N, system coins teal with a T, so the two differ without colour too. */
export function CoinIcon({ size = 20, kind = "ACADEMIC" }: { size?: number; kind?: CoinKind }) {
  if (kind === "SYSTEM")
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden style={{ flexShrink: 0, display: "block" }}>
        <circle cx="12" cy="12" r="11" fill="#115E59" />
        <circle cx="12" cy="11.4" r="10" fill="#2DD4BF" />
        <circle cx="12" cy="11.4" r="7.4" fill="#0F766E" />
        <path d="M8.3 7.8h7.400v1.800h-2.750v5.600h-1.900V9.600H8.300z" fill="#F0FDFA" />
      </svg>
    );
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden style={{ flexShrink: 0, display: "block" }}>
      <circle cx="12" cy="12" r="11" fill="#D97706" />
      <circle cx="12" cy="11.4" r="10" fill="#FBBF24" />
      <circle cx="12" cy="11.4" r="7.4" fill="#F59E0B" />
      <path d="M8.6 15.2V7.8h1.9l3 4.4V7.8h1.9v7.4h-1.8l-3.1-4.5v4.5z" fill="#FFFBEB" />
    </svg>
  );
}
/** 5 is already the highest mark; 9 of 10 and 86 of 100 are not. */
const fromMark = (n: number) => (n === 5 ? "5" : `${n}+`);
export const Coins = ({ value, sign, strike, size = 18, kind }: { value: number; sign?: boolean; strike?: boolean; size?: number; kind?: CoinKind }) => (
  <Stack direction="row" component="span" alignItems="center" gap={0.6} sx={{ display: "inline-flex", fontWeight: 700, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap", color: strike ? tokens.muted : sign ? (value < 0 ? tokens.danger : tokens.success) : "inherit", textDecoration: strike ? "line-through" : "none" }}>
    <CoinIcon size={size} kind={kind} />
    {sign && value > 0 ? "+" : value < 0 ? "−" : ""}
    {num(Math.abs(value))}
  </Stack>
);

const SOURCES: Record<string, { label: string; icon: ReactNode; tint: Tint }> = {
  MARK: { label: "A’lo baho", icon: <StarOutlineRounded />, tint: "blue" },
  STREAK: { label: "Davomat seriyasi", icon: <LocalFireDepartmentOutlined />, tint: "orange" },
  CONDUCT: { label: "A’lo xulq", icon: <ThumbUpOutlined />, tint: "green" },
  PAYMENT: { label: "O‘z vaqtida to‘lov", icon: <WalletOutlined />, tint: "teal" },
  TEACHER: { label: "Rag‘bat", icon: <PersonOutlineRounded />, tint: "violet" },
  SPEND: { label: "Sarflandi", icon: <CardGiftcardOutlined />, tint: "slate" },
  GAME: { label: "O‘yindan", icon: <EmojiEventsOutlined />, tint: "orange" },
  VISIT: { label: "Har kungi kirish", icon: <EventAvailableOutlined />, tint: "teal" },
  VISIT_STREAK: { label: "Kirish seriyasi", icon: <LocalFireDepartmentOutlined />, tint: "orange" },
};
const ORDER: Record<string, { label: string; tint: Tint }> = {
  PENDING: { label: "Kutilmoqda", tint: "orange" },
  GIVEN: { label: "Berildi", tint: "green" },
  CANCELLED: { label: "Bekor qilindi", tint: "slate" },
};
type Entry = { id: string; kind: CoinKind; source: string; amount: number; reason: string; onDate: string; createdAt: string; voidedAt: string | null; voidReason: string; givenBy?: string | null };
type Reward = { id: string; name: string; description: string; price: number; stock: number | null; active: boolean; imageId: string | null };

/** Lets the top bar refresh its number after a purchase. */
const CHANGED = "edunis:coins";
export const coinsChanged = () => window.dispatchEvent(new Event(CHANGED));

export function GiftImage({ id, name, height = 150 }: { id: string | null; name: string; height?: number }) {
  if (id) return <Box component="img" src={`/api/coins/image/${id}`} alt={name} loading="lazy" sx={{ width: "100%", height, objectFit: "cover", display: "block", bgcolor: tokens.surface }} />;
  return (
    <Box aria-hidden sx={{ height, display: "grid", placeItems: "center", bgcolor: "#FFF7E6", color: "#D97706", "& svg": { fontSize: Math.min(56, height * 0.5) } }}>
      <CardGiftcardOutlined />
    </Box>
  );
}

/** One movement: reason, date, who gave it, amount. */
function EntryRow({ e, action }: { e: Entry; action?: ReactNode }) {
  const s = SOURCES[e.source] ?? SOURCES.TEACHER;
  return (
    <Stack direction="row" alignItems="center" gap={1.5} sx={{ py: 1.25, "& + &": { borderTop: `1px solid ${tokens.border}` } }}>
      <IconTile icon={s.icon} tint={e.voidedAt ? "slate" : s.tint} size={38} />
      <Box sx={{ flex: 1, minWidth: 0 }}>
        <Typography fontWeight={600} sx={{ overflowWrap: "anywhere" }}>{e.reason}</Typography>
        <Typography variant="body2" color="text.secondary">
          {[uzDate(e.onDate), s.label, e.givenBy].filter(Boolean).join(" · ")}
        </Typography>
        {e.voidedAt && <Typography variant="caption" color="text.secondary">Bekor qilingan: {e.voidReason}</Typography>}
      </Box>
      <Coins kind={e.kind} value={e.amount} sign strike={!!e.voidedAt} />
      {action}
    </Stack>
  );
}

/* ───────────── top bar chip (pupil) ───────────── */
export function CoinChip() {
  const { pathname } = useLocation();
  const [balance, setBalance] = useState<{ academic: number; system: number } | null>(null);
  useEffect(() => {
    let live = true;
    const load = async () => {
      try {
        const id = (await api("cabinet/children")).items[0]?.id;
        const b = id ? await api(`coins/balance/${id}`) : null;
        if (live) setBalance(b);
      } catch {
        /* The chip is only a shortcut; the page itself reports errors. */
      }
    };
    void load();
    window.addEventListener(CHANGED, load);
    return () => {
      live = false;
      window.removeEventListener(CHANGED, load);
    };
  }, [pathname]);
  if (balance === null) return null;
  return (
    <Tooltip title="Coinlarim: nima uchun olganimni ko‘rish">
      <ButtonBase component={RouterLink} to="/portal/coin" aria-label={`Coinlarim: akademik ${balance.academic}, tizim ${balance.system}`} sx={{ px: 1.25, gap: 1.25, height: 36, borderRadius: 999, border: "1px solid #FCD34D", bgcolor: "#FFFBEB", color: "#92400E", fontSize: "0.95rem", "&:hover": { bgcolor: "#FEF3C7" }, "&.Mui-focusVisible": { outline: `2px solid ${tokens.primary}` } }}>
        <Coins value={balance.academic} size={22} />
        <Coins kind="SYSTEM" value={balance.system} size={22} />
      </ButtonBase>
    </Tooltip>
  );
}

/* ───────────── administrator: Gemifikatsiya ───────────── */
const RULE_FIELDS = ["mark", "marksPerDay", "streak", "streakDays", "conduct", "conductPerDay", "payment", "teacherMonthly", "teacherMax", "visit", "visitStreak", "visitDays", "auctionShare"] as const;
type RuleKey = (typeof RULE_FIELDS)[number];
type Rules = Record<RuleKey, number> & { startsOn: string };
type Overview = { earned: number; spent: number; academic: number; system: number; pending: number; topMark: number; rules: Rules; limits: Record<RuleKey, { min: number; max: number }> };

export function GamificationPage({ user }: { user: User }) {
  const [tab, setTab] = useState("rewards");
  const manage = can(user, "coins.manage");
  const { data, error, loading, reload } = useLoad<Overview>("coins/admin/overview");
  return (
    <Box>
      <PageHeader title="Gemifikatsiya" />
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      <Box sx={{ display: "grid", gridTemplateColumns: { xs: "repeat(2, minmax(0,1fr))", lg: "repeat(4, minmax(0,1fr))" }, gap: 2, mb: 3 }}>
        <StatCard icon={<CoinIcon size={24} />} label="O‘quvchilardagi akademik coin" tint="orange" loading={loading && !data} value={num(data?.academic ?? 0)} />
        <StatCard icon={<CoinIcon size={24} kind="SYSTEM" />} label="O‘quvchilardagi tizim coin" tint="teal" loading={loading && !data} value={num(data?.system ?? 0)} />
        <StatCard icon={<ShoppingBagOutlined />} label="Sarflangan coin" tint="blue" loading={loading && !data} value={num(data?.spent ?? 0)} />
        <StatCard icon={<CardGiftcardOutlined />} label="Berilishi kerak bo‘lgan sovg‘a" tint={data?.pending ? "red" : "slate"} loading={loading && !data} value={data?.pending ?? 0} onClick={() => setTab("orders")} />
      </Box>
      <Tabs value={tab} onChange={(_, v) => setTab(v)} variant="scrollable" allowScrollButtonsMobile sx={{ mb: 2.5 }}>
        <Tab value="rewards" label="Sovg‘alar" />
        <Tab value="orders" label={data?.pending ? `Buyurtmalar (${data.pending})` : "Buyurtmalar"} />
        <Tab value="auction" label="NIS auksion" />
        <Tab value="students" label="O‘quvchilar" />
        <Tab value="rules" label="Coin qoidalari" />
      </Tabs>
      {tab === "rewards" && <Rewards manage={manage} />}
      {tab === "orders" && <Orders manage={manage} onChanged={() => void reload()} />}
      {tab === "auction" && <Auctions manage={manage} onChanged={() => void reload()} />}
      {tab === "students" && <Students manage={manage} onChanged={() => void reload()} />}
      {tab === "rules" && data && <RulesForm key={JSON.stringify(data.rules)} data={data} manage={manage} onSaved={() => void reload()} />}
    </Box>
  );
}

function Rewards({ manage }: { manage: boolean }) {
  const { data, error, loading, reload } = useLoad<{ items: (Reward & { ordered: number })[] }>("coins/admin/rewards");
  const [edit, setEdit] = useState<Reward | "new" | null>(null);
  if (error) return <Alert severity="error">{error}</Alert>;
  const add = manage && <Button variant="contained" startIcon={<AddRounded />} onClick={() => setEdit("new")}>Sovg‘a qo‘shish</Button>;
  return (
    <>
      {!!data?.items.length && <Stack direction="row" justifyContent="flex-end" sx={{ mb: 2 }}>{add}</Stack>}
      {loading && !data ? (
        <Skeleton variant="rounded" height={240} />
      ) : data?.items.length ? (
        <Box sx={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(230px, 1fr))", gap: 2 }}>
          {data.items.map((r) => (
            <Paper key={r.id} variant="outlined" sx={{ overflow: "hidden", display: "flex", flexDirection: "column" }}>
              <Box sx={{ opacity: r.active ? 1 : 0.5 }}><GiftImage id={r.imageId} name={r.name} /></Box>
              <Stack gap={0.75} sx={{ p: 2, flex: 1 }}>
                <Stack direction="row" justifyContent="space-between" alignItems="flex-start" gap={1}>
                  <Typography fontWeight={700} sx={{ overflowWrap: "anywhere" }}>{r.name}</Typography>
                  {manage && <IconButton size="small" aria-label={`${r.name}: tahrirlash`} onClick={() => setEdit(r)} sx={{ mt: -0.5, mr: -0.5 }}><EditOutlined fontSize="small" /></IconButton>}
                </Stack>
                {r.description && <Typography variant="body2" color="text.secondary" sx={{ overflowWrap: "anywhere" }}>{r.description}</Typography>}
                <Box sx={{ flex: 1 }} />
                <Stack direction="row" justifyContent="space-between" alignItems="center" flexWrap="wrap" gap={1}>
                  <Coins value={r.price} size={22} />
                  {!r.active ? <StatusPill label="Yashirin" tint="slate" /> : r.stock === 0 ? <StatusPill label="Tugagan" tint="red" /> : <StatusPill label={r.stock === null ? "Cheklanmagan" : `${r.stock} ta bor`} tint="green" />}
                </Stack>
                <Typography variant="caption" color="text.secondary">{r.ordered} marta olingan</Typography>
              </Stack>
            </Paper>
          ))}
        </Box>
      ) : (
        <Section><EmptyState icon={<CardGiftcardOutlined />} title="Hali sovg‘a yo‘q" description="Sovg‘a nomi, rasmi va narxini kiriting. O‘quvchilar uni ilovadagi do‘konda ko‘radi." action={add || undefined} /></Section>
      )}
      {edit && <RewardDialog reward={edit === "new" ? null : edit} onClose={() => setEdit(null)} onDone={() => { setEdit(null); void reload(); }} />}
    </>
  );
}

/** Shrinks a photo before upload: gift cards are small and phones often use mobile data. */
async function shrink(file: File): Promise<Blob> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const k = Math.min(1, 900 / Math.max(img.naturalWidth, img.naturalHeight));
    const cv = document.createElement("canvas");
    cv.width = Math.max(1, Math.round(img.naturalWidth * k));
    cv.height = Math.max(1, Math.round(img.naturalHeight * k));
    const g = cv.getContext("2d")!;
    g.fillStyle = "#fff";
    g.fillRect(0, 0, cv.width, cv.height);
    g.drawImage(img, 0, 0, cv.width, cv.height);
    const blob = await new Promise<Blob | null>((ok) => cv.toBlob(ok, "image/jpeg", 0.85));
    if (!blob) throw new Error();
    return blob;
  } catch {
    throw new Error("Rasmni ochib bo‘lmadi. JPG, PNG yoki WEBP tanlang.");
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Picture field of a gift or an auction lot: shows the choice, and upload() returns the id to save. */
export function useGiftPicture(initial: string | null, name: string, busy: boolean, setError: (e: string) => void) {
  const [image, setImage] = useState<{ blob: Blob; url: string } | null>(null);
  const [imageId, setImageId] = useState(initial);
  useEffect(() => () => void (image && URL.revokeObjectURL(image.url)), [image]);
  const pick = async (file?: File) => {
    if (!file) return;
    setError("");
    try {
      const blob = await shrink(file);
      setImage({ blob, url: URL.createObjectURL(blob) });
    } catch (e) {
      setError((e as Error).message);
    }
  };
  const upload = async (): Promise<string | null> => (image ? (await api("files", { method: "POST", headers: { "Content-Type": "application/octet-stream", "x-file-name": "sovga.jpg" }, body: image.blob })).id : imageId);
  const node = (
    <>
      <Box sx={{ borderRadius: 2, overflow: "hidden", border: `1px solid ${tokens.border}` }}>
        {image ? <Box component="img" src={image.url} alt="Tanlangan rasm" sx={{ width: "100%", height: 200, objectFit: "cover", display: "block" }} /> : <GiftImage id={imageId} name={name} height={200} />}
      </Box>
      <Stack direction="row" gap={1}>
        <Button component="label" variant="outlined" startIcon={<AddPhotoAlternateOutlined />} disabled={busy}>
          {image || imageId ? "Rasmni almashtirish" : "Rasm yuklash"}
          <input type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = ""; }} />
        </Button>
        {(image || imageId) && <Button color="inherit" disabled={busy} onClick={() => { setImage(null); setImageId(null); }}>Olib tashlash</Button>}
      </Stack>
    </>
  );
  return { node, upload };
}

function RewardDialog({ reward, onClose, onDone }: { reward: Reward | null; onClose: () => void; onDone: () => void }) {
  const [f, setF] = useState({ name: reward?.name ?? "", description: reward?.description ?? "", price: String(reward?.price ?? ""), stock: reward?.stock == null ? "" : String(reward.stock), active: reward?.active ?? true });
  const { busy, error, setError, run } = useAction();
  const picture = useGiftPicture(reward?.imageId ?? null, f.name || "Sovg‘a", busy, setError);
  const save = () =>
    run(async () => {
      const id = await picture.upload();
      await post(reward ? `coins/admin/rewards/${reward.id}` : "coins/admin/rewards", { name: f.name, description: f.description, price: Number(f.price), stock: f.stock === "" ? null : Number(f.stock), active: f.active, imageId: id });
      onDone();
    }, "Sovg‘a saqlandi");
  const digits = (v: string) => v.replace(/\D/g, "").slice(0, 7);
  return (
    <FormDialog open title={reward ? "Sovg‘ani tahrirlash" : "Yangi sovg‘a"} onClose={onClose} onSubmit={save} busy={busy} error={error}>
      {picture.node}
      <TextField label="Sovg‘a nomi" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} required slotProps={{ htmlInput: { maxLength: 80 } }} />
      <TextField label="Izoh (ixtiyoriy)" value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} slotProps={{ htmlInput: { maxLength: 400 } }} />
      <Stack direction={{ xs: "column", sm: "row" }} gap={2}>
        <TextField fullWidth label="Narxi, coin" value={f.price} onChange={(e) => setF({ ...f, price: digits(e.target.value) })} required slotProps={{ htmlInput: { inputMode: "numeric" }, input: { startAdornment: <InputAdornment position="start"><CoinIcon /></InputAdornment> } }} />
        <TextField fullWidth label="Nechta bor" value={f.stock} onChange={(e) => setF({ ...f, stock: digits(e.target.value) })} helperText="Bo‘sh qoldirilsa cheklanmagan" slotProps={{ htmlInput: { inputMode: "numeric" } }} />
      </Stack>
      <FormControlLabel control={<Switch checked={f.active} onChange={(e) => setF({ ...f, active: e.target.checked })} />} label="Do‘konda ko‘rinsin" />
    </FormDialog>
  );
}

type Order = { id: string; name: string; price: number; status: string; note: string; createdAt: string; imageId: string | null; student: { id: string; fullName: string; className: string | null } };
function Orders({ manage, onChanged }: { manage: boolean; onChanged: () => void }) {
  const [status, setStatus] = useState("PENDING"),
    [page, setPage] = useState(1),
    [cancel, setCancel] = useState<Order | null>(null);
  const { data, error, loading, reload } = useLoad<{ items: Order[]; total: number }>(`coins/admin/orders${qs({ status, page })}`);
  const act = useAction();
  const done = () => { void reload(); onChanged(); };
  return (
    <>
      <Stack direction="row" gap={1} flexWrap="wrap" sx={{ mb: 2 }}>
        {[["PENDING", "Kutilmoqda"], ["GIVEN", "Berilgan"], ["CANCELLED", "Bekor qilingan"], ["", "Barchasi"]].map(([k, l]) => (
          <Chip key={k} label={l} color={status === k ? "primary" : "default"} variant={status === k ? "filled" : "outlined"} onClick={() => { setStatus(k); setPage(1); }} />
        ))}
      </Stack>
      {act.error && <Alert severity="error" sx={{ mb: 2 }}>{act.error}</Alert>}
      <DataTable
        columns={[
          { key: "s", label: "O‘quvchi", render: (o) => <><Typography fontWeight={600}>{o.student.fullName}</Typography><Typography variant="caption" color="text.secondary">{o.student.className ?? "Sinfsiz"}</Typography></> },
          { key: "g", label: "Sovg‘a", render: (o) => o.name },
          { key: "p", label: "Narxi", render: (o) => <Coins value={o.price} /> },
          { key: "d", label: "Vaqti", render: (o) => uzDateTime(o.createdAt) },
          { key: "st", label: "Holati", render: (o) => <><StatusPill {...ORDER[o.status]} />{o.note && <Typography variant="caption" component="p" color="text.secondary">{o.note}</Typography>}</> },
          { key: "a", label: "", align: "right", render: (o) => manage && o.status === "PENDING" && (
            <Stack direction="row" gap={1} justifyContent="flex-end">
              <Button size="small" color="inherit" disabled={act.busy} onClick={() => setCancel(o)}>Bekor qilish</Button>
              <Button size="small" variant="contained" disabled={act.busy} onClick={() => void act.run(async () => { await post(`coins/admin/orders/${o.id}/give`, {}); done(); }, "Sovg‘a berildi deb belgilandi")}>Berildi</Button>
            </Stack>
          ) },
        ]}
        rows={data?.items} rowKey={(o) => o.id} loading={loading} error={error} page={page} total={data?.total} onPage={setPage}
        empty={status === "PENDING" ? "Kutayotgan buyurtma yo‘q" : "Buyurtma yo‘q"}
      />
      {cancel && <ReasonDialog title="Buyurtmani bekor qilish" hint={`${cancel.student.fullName}: ${cancel.name}. ${num(cancel.price)} coin o‘quvchiga qaytadi.`} onClose={() => setCancel(null)} onSubmit={async (note) => { await post(`coins/admin/orders/${cancel.id}/cancel`, { note }); setCancel(null); done(); }} />}
    </>
  );
}

export function ReasonDialog({ title, hint, onClose, onSubmit }: { title: string; hint: string; onClose: () => void; onSubmit: (reason: string) => Promise<void> }) {
  const [reason, setReason] = useState("");
  const { busy, error, run } = useAction();
  return (
    <FormDialog open maxWidth="xs" title={title} subtitle={hint} onClose={onClose} busy={busy} error={error} submitLabel="Tasdiqlash" onSubmit={() => void run(() => onSubmit(reason), "Bajarildi")}>
      <TextField autoFocus required label="Sababi" value={reason} onChange={(e) => setReason(e.target.value)} slotProps={{ htmlInput: { maxLength: 200 } }} />
    </FormDialog>
  );
}

type StudentRow = { id: string; code: string; fullName: string; className: string | null; earned: number; spent: number; academic: number; system: number };
function Students({ manage, onChanged }: { manage: boolean; onChanged: () => void }) {
  const [q, setQ] = useState(""),
    [page, setPage] = useState(1),
    [open, setOpen] = useState<string | null>(null);
  const dq = useDebounced(q);
  const { data, error, loading, reload } = useLoad<{ items: StudentRow[]; total: number }>(`coins/admin/students${qs({ q: dq, page })}`);
  return (
    <>
      <Box sx={{ mb: 2 }}><SearchField value={q} onChange={(v) => { setQ(v); setPage(1); }} placeholder="Ism yoki ID" /></Box>
      <DataTable
        columns={[
          { key: "n", label: "№", width: 56, render: (_, i) => (page - 1) * 25 + i + 1 },
          { key: "s", label: "O‘quvchi", render: (s) => <Typography fontWeight={600}>{s.fullName}</Typography> },
          { key: "c", label: "Sinf", render: (s) => s.className ?? "—" },
          { key: "e", label: "Yig‘gan", align: "right", render: (s) => num(s.earned) },
          { key: "sp", label: "Sarflagan", align: "right", render: (s) => num(s.spent) },
          { key: "b", label: "Akademik", align: "right", render: (s) => <Coins value={s.academic} /> },
          { key: "sy", label: "Tizim", align: "right", render: (s) => <Coins kind="SYSTEM" value={s.system} /> },
          { key: "a", label: "", align: "right", render: (s) => <Button size="small" onClick={() => setOpen(s.id)}>Tarixi</Button> },
        ]}
        rows={data?.items} rowKey={(s) => s.id} loading={loading} error={error} page={page} total={data?.total} onPage={setPage} minWidth={640} empty="O‘quvchi topilmadi"
      />
      {open && <StudentDialog id={open} manage={manage} onClose={() => setOpen(null)} onChanged={() => { void reload(); onChanged(); }} />}
    </>
  );
}

function StudentDialog({ id, manage, onClose, onChanged }: { id: string; manage: boolean; onClose: () => void; onChanged: () => void }) {
  const { data, error, reload } = useLoad<{ student: StudentRow; academic: number; system: number; items: Entry[] }>(`coins/admin/students/${id}`);
  const [voiding, setVoiding] = useState<Entry | null>(null);
  const [give, setGive] = useState<{ amount: string; reason: string; kind: CoinKind }>({ amount: "", reason: "", kind: "ACADEMIC" });
  const { busy, error: actError, run } = useAction();
  const done = () => { void reload(); onChanged(); };
  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="sm">
      <DialogTitle>
        {data?.student.fullName ?? "O‘quvchi"}
        <Stack direction="row" gap={1} alignItems="center" sx={{ mt: 0.5 }}><Typography variant="body2" color="text.secondary">Akademik:</Typography><Coins value={data?.academic ?? 0} /><Typography variant="body2" color="text.secondary">Tizim:</Typography><Coins kind="SYSTEM" value={data?.system ?? 0} /></Stack>
      </DialogTitle>
      <DialogContent dividers>
        {(error || actError) && <Alert severity="error" sx={{ mb: 2 }}>{error || actError}</Alert>}
        {manage && (
          <Stack component="form" direction={{ xs: "column", sm: "row" }} gap={1} sx={{ mb: 2 }} onSubmit={(e) => { e.preventDefault(); void run(async () => { await post("coins/give", { studentIds: [id], amount: Number(give.amount), reason: give.reason, kind: give.kind }); setGive({ ...give, amount: "", reason: "" }); done(); }, "Coin berildi"); }}>
            <TextField select size="small" label="Turi" value={give.kind} onChange={(e) => setGive({ ...give, kind: e.target.value as CoinKind })} sx={{ minWidth: 130 }}>{(Object.keys(KINDS) as CoinKind[]).map((k) => <MenuItem key={k} value={k}>{KINDS[k]}</MenuItem>)}</TextField>
            <TextField size="small" label="Coin" required value={give.amount} onChange={(e) => setGive({ ...give, amount: e.target.value.replace(/\D/g, "").slice(0, 4) })} sx={{ width: { sm: 100 } }} slotProps={{ htmlInput: { inputMode: "numeric" } }} />
            <TextField size="small" label="Nima uchun" required fullWidth value={give.reason} onChange={(e) => setGive({ ...give, reason: e.target.value })} slotProps={{ htmlInput: { maxLength: 150 } }} />
            <Button type="submit" variant="contained" disabled={busy}>Berish</Button>
          </Stack>
        )}
        {!data ? <Skeleton height={120} /> : data.items.length ? data.items.map((e) => (
          <EntryRow key={e.id} e={e} action={manage && !e.voidedAt && e.source !== "SPEND" ? <Tooltip title="Bekor qilish"><IconButton size="small" aria-label={`Bekor qilish: ${e.reason}`} onClick={() => setVoiding(e)}><UndoRounded fontSize="small" /></IconButton></Tooltip> : undefined} />
        )) : <EmptyState compact title="Hali coin olmagan" />}
      </DialogContent>
      <DialogActions><Button onClick={onClose}>Yopish</Button></DialogActions>
      {voiding && <ReasonDialog title="Coinni bekor qilish" hint={`${voiding.reason}: ${num(voiding.amount)} coin olib tashlanadi.`} onClose={() => setVoiding(null)} onSubmit={async (reason) => { await post(`coins/admin/entries/${voiding.id}/void`, { reason }); setVoiding(null); done(); }} />}
    </Dialog>
  );
}

function RulesForm({ data, manage, onSaved }: { data: Overview; manage: boolean; onSaved: () => void }) {
  const [v, setV] = useState<Record<string, string>>(() => Object.fromEntries(RULE_FIELDS.map((k) => [k, String(data.rules[k])])));
  const [startsOn, setStartsOn] = useState(data.rules.startsOn);
  const { busy, error, run } = useAction();
  const field = (k: RuleKey, label: string, coin: CoinKind | null = null) => (
    <TextField size="small" label={label} value={v[k]} disabled={!manage} required onChange={(e) => setV({ ...v, [k]: e.target.value.replace(/\D/g, "").slice(0, 6) })} sx={{ width: { xs: "100%", sm: 190 } }} slotProps={{ htmlInput: { inputMode: "numeric" }, input: coin ? { startAdornment: <InputAdornment position="start"><CoinIcon size={18} kind={coin} /></InputAdornment> } : undefined }} />
  );
  const row = (icon: ReactNode, tint: Tint, title: string, hint: string, inputs: ReactNode) => (
    <Stack direction={{ xs: "column", md: "row" }} gap={2} alignItems={{ md: "center" }} sx={{ py: 2, "& + &": { borderTop: `1px solid ${tokens.border}` } }}>
      <Stack direction="row" gap={1.5} sx={{ flex: 1, minWidth: 0 }}>
        <IconTile icon={icon} tint={tint} />
        <Box><Typography fontWeight={600}>{title}</Typography><Typography variant="body2" color="text.secondary">{hint}</Typography></Box>
      </Stack>
      <Stack direction={{ xs: "column", sm: "row" }} gap={1.5}>{inputs}</Stack>
    </Stack>
  );
  return (
    <Section title="Coin nima uchun beriladi" subtitle="0 yozilsa, shu manba o‘chadi. O‘zgarish faqat keyingi coinlarga ta’sir qiladi, oldin berilgani o‘zgarmaydi.">
      <form onSubmit={(e) => { e.preventDefault(); void run(async () => { await post("coins/admin/rules", { ...Object.fromEntries(RULE_FIELDS.map((k) => [k, Number(v[k])])), startsOn }); onSaved(); }, "Qoidalar saqlandi"); }}>
        {error && <Alert severity="error" sx={{ mb: 1 }}>{error}</Alert>}
        {row(<StarOutlineRounded />, "blue", "A’lo baho", `Darsda yoki topshiriqda ${fromMark(data.topMark)} baho.`, <>{field("mark", "Har biriga", "ACADEMIC")}{field("marksPerDay", "Kuniga ko‘pi bilan")}</>)}
        {row(<LocalFireDepartmentOutlined />, "orange", "Davomat seriyasi", "Sababsiz dars qoldirmagan kunlar. Sababli (kasal) kun seriyani uzmaydi.", <>{field("streak", "Har seriyaga", "ACADEMIC")}{field("streakDays", "Necha o‘quv kuni")}</>)}
        {row(<ThumbUpOutlined />, "green", "A’lo xulq", "O‘qituvchi darsda xulqqa 5 qo‘yganda.", <>{field("conduct", "Har biriga", "ACADEMIC")}{field("conductPerDay", "Kuniga ko‘pi bilan")}</>)}
        {row(<WalletOutlined />, "teal", "O‘z vaqtida to‘lov", "Shu oygacha hisoblangan to‘lov oy tugaguncha to‘liq yopilganda.", field("payment", "Oyiga", "ACADEMIC"))}
        {row(<PersonOutlineRounded />, "violet", "O‘qituvchi beradigan coin", "Har bir o‘qituvchining limiti. Har oy boshida yangilanadi.", <>{field("teacherMax", "Bir martada", "ACADEMIC")}{field("teacherMonthly", "Oyiga jami", "ACADEMIC")}</>)}
        {row(<LocalFireDepartmentOutlined />, "teal", "Har kuni kirish", "O‘quvchi sayt yoki ilovaga kirgan kun. Bir kun qoldirsa, seriya noldan boshlanadi.", <>{field("visit", "Har kunga", "SYSTEM")}{field("visitStreak", "Seriya uchun", "SYSTEM")}{field("visitDays", "Necha kun ketma-ket")}</>)}
        {row(<GavelRounded />, "orange", "NIS auksion", "Taklifning qancha foizini tizim coin bilan to‘lash mumkin.", field("auctionShare", "Ko‘pi bilan, %"))}
        {row(<EventAvailableOutlined />, "slate", "Hisoblash boshlangan sana", "Undan oldingi baho va davomatga coin berilmaydi.", <TextField size="small" type="date" label="Sana" value={startsOn} disabled={!manage} required onChange={(e) => setStartsOn(e.target.value)} sx={{ width: { xs: "100%", sm: 190 } }} slotProps={{ inputLabel: { shrink: true }, htmlInput: { max: todayIso() } }} />)}
        {manage && <Stack direction="row" justifyContent="flex-end" sx={{ pt: 2 }}><Button type="submit" variant="contained" disabled={busy}>{busy ? "Saqlanmoqda…" : "Saqlash"}</Button></Stack>}
      </form>
    </Section>
  );
}

/* ───────────── teacher ───────────── */
type TeacherData = { groups: { id: string; name: string; students: { id: string; fullName: string }[] }[]; limit: number; used: number; maxOnce: number; recent: (Entry & { student: string })[] };
const REASONS = ["Darsda faol qatnashdi", "Do‘stiga yordam berdi", "Qiyin masalani yechdi", "Tozalik va tartib uchun"];

export function GiveCoinsPage() {
  const { data, error, loading, reload } = useLoad<TeacherData>("coins/teacher");
  const [groupId, setGroupId] = useState(""),
    [picked, setPicked] = useState<string[]>([]),
    [amount, setAmount] = useState("5"),
    [reason, setReason] = useState("");
  const act = useAction();
  const group = data?.groups.find((g) => g.id === groupId) ?? data?.groups[0];
  const left = Math.max(0, (data?.limit ?? 0) - (data?.used ?? 0));
  const total = picked.length * (Number(amount) || 0);
  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  return (
    <Box>
      <PageHeader title="Coin berish" />
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      {loading && !data ? <Skeleton variant="rounded" height={260} /> : data && !group ? <Section><EmptyState title="Sizga sinf biriktirilmagan" /></Section> : data && group && (
        <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", lg: "minmax(0,1.4fr) minmax(0,1fr)" }, gap: 3, alignItems: "start" }}>
          <Section title="O‘quvchilar" subtitle={`Bu oy ${num(left)} coin qoldi (limit ${num(data.limit)})`}>
            <LinearProgress variant="determinate" value={data.limit ? Math.min(100, (data.used / data.limit) * 100) : 100} aria-label="Oylik limit" sx={{ mb: 2, height: 6, borderRadius: 3 }} />
            <Stack direction="row" gap={1} flexWrap="wrap" sx={{ mb: 1.5 }}>
              {data.groups.map((g) => <Chip key={g.id} label={g.name} color={g.id === group.id ? "primary" : "default"} variant={g.id === group.id ? "filled" : "outlined"} onClick={() => { setGroupId(g.id); setPicked([]); }} />)}
            </Stack>
            <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" }, columnGap: 2 }}>
              {group.students.map((s) => <FormControlLabel key={s.id} control={<Checkbox checked={picked.includes(s.id)} onChange={() => toggle(s.id)} />} label={s.fullName} />)}
            </Box>
            {!group.students.length && <EmptyState compact title="O‘quvchi yo‘q" />}
          </Section>
          <Stack gap={3}>
            <Section title="Coin va sabab">
              <Stack component="form" gap={2} onSubmit={(e) => { e.preventDefault(); void act.run(async () => { await post("coins/give", { studentIds: picked, amount: Number(amount), reason }); setPicked([]); setReason(""); void reload(); }, "Coin berildi"); }}>
                {act.error && <Alert severity="error">{act.error}</Alert>}
                <TextField label={`Har biriga (1–${data.maxOnce})`} required value={amount} onChange={(e) => setAmount(e.target.value.replace(/\D/g, "").slice(0, 4))} slotProps={{ htmlInput: { inputMode: "numeric" }, input: { startAdornment: <InputAdornment position="start"><CoinIcon /></InputAdornment> } }} />
                <TextField label="Nima uchun" required value={reason} onChange={(e) => setReason(e.target.value)} slotProps={{ htmlInput: { maxLength: 150 } }} />
                <Stack direction="row" gap={0.75} flexWrap="wrap">{REASONS.map((r) => <Chip key={r} size="small" label={r} variant="outlined" onClick={() => setReason(r)} />)}</Stack>
                <Button type="submit" variant="contained" disabled={act.busy || !picked.length || !total || total > left}>{picked.length ? `${picked.length} o‘quvchiga jami ${num(total)} coin berish` : "O‘quvchini tanlang"}</Button>
              </Stack>
            </Section>
            <Section title="Oxirgi berganlarim">{data.recent.length ? data.recent.map((e) => <EntryRow key={e.id} e={{ ...e, reason: `${e.student}: ${e.reason}` }} />) : <EmptyState compact title="Hali coin bermagansiz" />}</Section>
          </Stack>
        </Box>
      )}
    </Box>
  );
}

/* ───────────── pupil and parent ───────────── */
type Wallet = { academic: number; system: number; earned: number; spent: number; visits: { days: number; goal: number; coins: number; daily: number }; streak: { days: number; goal: number; coins: number }; rules: { mark: number; topMark: number; conduct: number; payment: number; streak: number; streakDays: number }; items: Entry[]; total: number; pageSize: number };
type Shop = { balance: number; canBuy: boolean; rewards: Reward[]; orders: { id: string; name: string; price: number; status: string; note: string; createdAt: string }[] };

export function CabinetCoinsPage() {
  const { child } = useCabinet();
  const [tab, setTab] = useState("history"),
    [page, setPage] = useState(1),
    [kind, setKind] = useState<CoinKind | "">(""),
    [buying, setBuying] = useState<Reward | null>(null);
  const wallet = useLoad<Wallet>(`coins/wallet/${child.id}${qs({ page, kind })}`);
  const shop = useLoad<Shop>(`coins/shop/${child.id}`);
  const act = useAction();
  const w = wallet.data;
  const refresh = () => { void wallet.reload(); void shop.reload(); coinsChanged(); };
  const buy = (r: Reward) => act.run(async () => { await post("coins/buy", { studentId: child.id, rewardId: r.id, price: r.price }); setBuying(null); setTab("orders"); refresh(); }, "Buyurtma berildi. Sovg‘ani maktabdan oling.");
  return (
    <Box>
      <PageHeader title="Coinlarim" />
      {(wallet.error || shop.error) && <Alert severity="error" sx={{ mb: 2 }}>{wallet.error || shop.error}</Alert>}
      <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" }, gap: 2, mb: 3 }}>
        <Paper variant="outlined" sx={{ p: 2.5, bgcolor: "#FFFBEB", borderColor: "#FCD34D" }}>
          <Typography variant="body2" sx={{ color: "#92400E" }}>Akademik coin</Typography>
          <Box sx={{ fontSize: "2rem", color: "#78350F", fontFamily: tokens.heading }}>{w ? <Coins value={w.academic} size={34} /> : <Skeleton width={90} />}</Box>
          <Typography variant="body2" sx={{ color: "#92400E" }}>Sovg‘a va auksion uchun</Typography>
        </Paper>
        <Paper variant="outlined" sx={{ p: 2.5, bgcolor: "#F0FDFA", borderColor: "#5EEAD4" }}>
          <Typography variant="body2" sx={{ color: "#115E59" }}>Tizim coin</Typography>
          <Box sx={{ fontSize: "2rem", color: "#134E4A", fontFamily: tokens.heading }}>{w ? <Coins kind="SYSTEM" value={w.system} size={34} /> : <Skeleton width={90} />}</Box>
          <Typography variant="body2" sx={{ color: "#115E59" }}>NIS GAME uchun</Typography>
        </Paper>
        {!!w?.streak.coins && (
          <Paper variant="outlined" sx={{ p: 2.5 }}>
            <Stack direction="row" gap={1} alignItems="center"><LocalFireDepartmentOutlined sx={{ color: tokens.accent }} /><Typography fontWeight={700}>Davomat seriyasi: {w.streak.days} / {w.streak.goal} kun</Typography></Stack>
            <LinearProgress variant="determinate" color="secondary" value={Math.min(100, (w.streak.days / w.streak.goal) * 100)} aria-label="Davomat seriyasi" sx={{ my: 1.5, height: 10, borderRadius: 5 }} />
            <Typography variant="body2" color="text.secondary">Yana {Math.max(0, w.streak.goal - w.streak.days)} o‘quv kuni dars qoldirmasa, {w.streak.coins} coin. Bugungi kun ertaga qo‘shiladi.</Typography>
          </Paper>
        )}
        {!!(w?.visits.coins || w?.visits.daily) && (
          <Paper variant="outlined" sx={{ p: 2.5 }}>
            <Stack direction="row" gap={1} alignItems="center"><EventAvailableOutlined sx={{ color: "#0F766E" }} /><Typography fontWeight={700}>Kirish seriyasi: {w.visits.days} kun</Typography></Stack>
            <LinearProgress variant="determinate" value={((w.visits.days % w.visits.goal || (w.visits.days ? w.visits.goal : 0)) / w.visits.goal) * 100} aria-label="Kirish seriyasi" sx={{ my: 1.5, height: 10, borderRadius: 5, "& .MuiLinearProgress-bar": { bgcolor: "#0F766E" } }} />
            <Typography variant="body2" color="text.secondary">{[w.visits.daily && `Har kuni ${w.visits.daily} coin`, w.visits.coins && `har ${w.visits.goal} kunda yana ${w.visits.coins} coin`].filter(Boolean).join(", ")}. Bir kun qoldirsa, noldan boshlanadi.</Typography>
          </Paper>
        )}
      </Box>
      <Tabs value={tab} onChange={(_, v) => setTab(v)} sx={{ mb: 2 }}>
        <Tab value="history" label="Tarix" /><Tab value="shop" label="Sovg‘alar" /><Tab value="orders" label="Buyurtmalar" />
      </Tabs>
      {act.error && !buying && <Alert severity="error" sx={{ mb: 2 }}>{act.error}</Alert>}
      {tab === "history" && w && (
        <Section title="Coin nima uchun olingan" subtitle={[w.rules.mark && `${fromMark(w.rules.topMark)} baho: ${w.rules.mark}`, w.rules.conduct && `a’lo xulq: ${w.rules.conduct}`, w.rules.streak && `${w.rules.streakDays} kun davomat: ${w.rules.streak}`, w.rules.payment && `o‘z vaqtida to‘lov: ${w.rules.payment}`].filter(Boolean).join(" · ")}>
          <Stack direction="row" gap={1} flexWrap="wrap" sx={{ mb: 1 }}>
            {(["", "ACADEMIC", "SYSTEM"] as const).map((k) => <Chip key={k} label={k ? KINDS[k] : "Barchasi"} color={kind === k ? "primary" : "default"} variant={kind === k ? "filled" : "outlined"} onClick={() => { setKind(k); setPage(1); }} />)}
          </Stack>
          {w.items.length ? w.items.map((e) => <EntryRow key={e.id} e={e} />) : <EmptyState compact title="Hali coin yo‘q" description="A’lo baho ol, dars qoldirma: birinchi coinlaring shu yerda chiqadi." />}
          {w.total > w.pageSize && <Pagination sx={{ mt: 2 }} page={page} count={Math.ceil(w.total / w.pageSize)} onChange={(_, p) => setPage(p)} size="small" />}
        </Section>
      )}
      {tab === "shop" && shop.data && (shop.data.rewards.length ? (
        <Box sx={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(210px, 1fr))", gap: 2 }}>
          {shop.data.rewards.map((r) => {
            const lack = r.price - shop.data!.balance;
            return (
              <Paper key={r.id} variant="outlined" sx={{ overflow: "hidden", display: "flex", flexDirection: "column" }}>
                <GiftImage id={r.imageId} name={r.name} />
                <Stack gap={1} sx={{ p: 2, flex: 1 }}>
                  <Typography fontWeight={700}>{r.name}</Typography>
                  {r.description && <Typography variant="body2" color="text.secondary">{r.description}</Typography>}
                  <Box sx={{ flex: 1 }} />
                  <Coins value={r.price} size={22} />
                  {r.stock === 0 ? <Button disabled variant="outlined">Tugagan</Button> : lack > 0 ? <Button disabled variant="outlined">Yana {num(lack)} akademik coin kerak</Button> : shop.data!.canBuy ? <Button variant="contained" onClick={() => { act.setError(""); setBuying(r); }}>Olish</Button> : <Typography variant="body2" color="success.main">Coin yetadi</Typography>}
                </Stack>
              </Paper>
            );
          })}
        </Box>
      ) : <Section><EmptyState icon={<CardGiftcardOutlined />} title="Do‘kon hali bo‘sh" description="Maktab sovg‘alarni qo‘shgach shu yerda ko‘rinadi." /></Section>)}
      {tab === "orders" && shop.data && (
        <Section>
          {shop.data.orders.length ? shop.data.orders.map((o) => (
            <Stack key={o.id} direction="row" alignItems="center" gap={1.5} flexWrap="wrap" sx={{ py: 1.25, "& + &": { borderTop: `1px solid ${tokens.border}` } }}>
              <Box sx={{ flex: 1, minWidth: 140 }}><Typography fontWeight={600}>{o.name}</Typography><Typography variant="body2" color="text.secondary">{uzDateTime(o.createdAt)}{o.note ? ` · ${o.note}` : ""}</Typography></Box>
              <Coins value={o.price} /><StatusPill {...ORDER[o.status]} />
              {o.status === "PENDING" && shop.data!.canBuy && <Button size="small" color="inherit" disabled={act.busy} onClick={() => void act.run(async () => { await post(`coins/orders/${o.id}/cancel`, { studentId: child.id }); refresh(); }, "Bekor qilindi, coin qaytdi")}>Bekor qilish</Button>}
            </Stack>
          )) : <EmptyState compact title="Hali sovg‘a olmagansiz" />}
        </Section>
      )}
      {buying && (
        <FormDialog open maxWidth="xs" title="Sovg‘ani olasizmi?" onClose={() => setBuying(null)} onSubmit={() => void buy(buying)} busy={act.busy} error={act.error} submitLabel="Ha, olaman">
          <Typography>{buying.name}</Typography>
          <Stack direction="row" gap={1}><Typography color="text.secondary">Narxi:</Typography><Coins value={buying.price} /></Stack>
          <Stack direction="row" gap={1}><Typography color="text.secondary">Keyin qoladi:</Typography><Coins value={(shop.data?.balance ?? 0) - buying.price} /></Stack>
        </FormDialog>
      )}
    </Box>
  );
}
