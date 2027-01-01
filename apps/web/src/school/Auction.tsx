/**
 * NIS auction: the administrator's lots, the pupil's live bidding page (parents only watch),
 * and the big screen for the hall.
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useParams } from "react-router-dom";
import { Alert, Box, Button, Chip, FormControlLabel, InputAdornment, Paper, Skeleton, Stack, Switch, TextField, Typography } from "@mui/material";
import AddRounded from "@mui/icons-material/AddRounded";
import FullscreenRounded from "@mui/icons-material/FullscreenRounded";
import GavelRounded from "@mui/icons-material/GavelRounded";
import TvRounded from "@mui/icons-material/TvRounded";
import { post } from "../api";
import { DataTable, FormDialog, useAction, useLoad, qs } from "../kit";
import { EmptyState, PageHeader, Section, StatusPill, uzDateTime } from "../ui";
import { tokens, type Tint } from "../theme";
import { useCabinet } from "./Cabinet";
import { CoinIcon, Coins, coinsChanged, GiftImage, num, ReasonDialog, useGiftPicture } from "./Coins";

type Pupil = { id: string; fullName: string; className: string | null };
type Lot = {
  id: string;
  name: string;
  description: string;
  imageId: string | null;
  startPrice: number;
  step: number;
  startsAt: string;
  endsAt: string;
  status: "OPEN" | "SOLD" | "UNSOLD" | "GIVEN" | "CANCELLED";
  price: number;
  minBid: number;
  note: string;
  leader: Pupil | null;
  bidCount: number;
  bids: { id: string; amount: number; createdAt: string; student: Pupil }[];
};
type Phase = "SOON" | "LIVE" | Exclude<Lot["status"], "OPEN">;
const PHASE: Record<Phase, { label: string; tint: Tint }> = {
  SOON: { label: "Kutilmoqda", tint: "blue" },
  LIVE: { label: "Savdo ketyapti", tint: "red" },
  SOLD: { label: "Sotildi", tint: "orange" },
  GIVEN: { label: "Topshirildi", tint: "green" },
  UNSOLD: { label: "Taklif bo‘lmadi", tint: "slate" },
  CANCELLED: { label: "Bekor qilindi", tint: "slate" },
};
/** An open lot whose time is over waits for the server to close it, so it already counts as ended here. */
const phaseOf = (l: Lot, now: number): Phase => (l.status !== "OPEN" ? l.status : now < Date.parse(l.startsAt) ? "SOON" : now < Date.parse(l.endsAt) ? "LIVE" : l.leader ? "SOLD" : "UNSOLD");

/** The server's time, ticking: a phone with a wrong clock must not see a wrong countdown. */
function useServerNow(stamp: string | undefined) {
  const shift = useRef(0);
  const [, tick] = useState(0);
  useEffect(() => {
    if (stamp) shift.current = Date.parse(stamp) - Date.now();
  }, [stamp]);
  useEffect(() => {
    const t = setInterval(() => tick((n) => n + 1), 500);
    return () => clearInterval(t);
  }, []);
  return Date.now() + shift.current;
}

/** Asks again after every answer, so a slow network never piles up requests. Rests while the tab is hidden. */
function usePoll(reload: () => Promise<void>, ms: number) {
  useEffect(() => {
    let live = true,
      t = 0;
    const next = () => {
      t = window.setTimeout(async () => {
        if (!document.hidden) await reload();
        if (live) next();
      }, ms);
    };
    next();
    const shown = () => void (document.hidden || reload());
    document.addEventListener("visibilitychange", shown);
    return () => {
      live = false;
      clearTimeout(t);
      document.removeEventListener("visibilitychange", shown);
    };
  }, [reload, ms]);
}

function left(ms: number) {
  const s = Math.max(0, Math.ceil(ms / 1000)),
    d = Math.floor(s / 86400),
    h = Math.floor((s % 86400) / 3600),
    two = (n: number) => String(n).padStart(2, "0");
  if (d) return `${d} kun ${h} soat`;
  return h ? `${h}:${two(Math.floor((s % 3600) / 60))}:${two(s % 60)}` : `${two(Math.floor(s / 60))}:${two(s % 60)}`;
}
const who = (p: Pupil) => (p.className ? `${p.fullName}, ${p.className}` : p.fullName);

/* ───────────── pupil and parent ───────────── */
type Feed = { now: string; academic: number; system: number; share: number; canBid: boolean; items: Lot[] };

export function CabinetAuctionPage() {
  const { child } = useCabinet();
  const { data, error, loading, reload } = useLoad<Feed>(`coins/auctions/${child.id}`);
  const now = useServerNow(data?.now);
  const live = !!data?.items.some((l) => phaseOf(l, now) === "LIVE" || (l.status === "OPEN" && Math.abs(Date.parse(l.startsAt) - now) < 60000));
  usePoll(reload, live ? 2500 : 20000);
  const [bidding, setBidding] = useState<string | null>(null);
  const lot = data?.items.find((l) => l.id === bidding);
  const open = data?.items.filter((l) => l.status === "OPEN") ?? [],
    past = data?.items.filter((l) => l.status !== "OPEN") ?? [];
  return (
    <Box>
      <PageHeader title="NIS auksion" />
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      {loading && !data ? <Skeleton variant="rounded" height={280} /> : data && (
        <>
          <Stack direction="row" gap={2} flexWrap="wrap" alignItems="center" sx={{ mb: 2.5 }}>
            <Typography component="span" sx={{ display: "inline-flex", gap: 1, alignItems: "center" }}>Akademik: <Coins value={data.academic} size={22} /></Typography>
            <Typography component="span" sx={{ display: "inline-flex", gap: 1, alignItems: "center" }}>Tizim: <Coins kind="SYSTEM" value={data.system} size={22} /></Typography>
          </Stack>
          {open.length ? (
            <Box sx={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(min(100%, 300px), 1fr))", gap: 2 }}>
              {open.map((l) => <LotCard key={l.id} lot={l} now={now} me={child.id} canBid={data.canBid} onBid={() => setBidding(l.id)} />)}
            </Box>
          ) : (
            <Section><EmptyState icon={<GavelRounded />} title="Hozir savdo yo‘q" description="Yangi auksion e’lon qilinsa, shu yerda chiqadi." /></Section>
          )}
          {!!past.length && (
            <Box sx={{ mt: 3 }}>
              <Section title="Tugagan savdolar">
                {past.map((l) => (
                  <Stack key={l.id} direction="row" alignItems="center" gap={1.5} flexWrap="wrap" sx={{ py: 1.25, "& + &": { borderTop: `1px solid ${tokens.border}` } }}>
                    <Box sx={{ flex: 1, minWidth: 160 }}>
                      <Typography fontWeight={600}>{l.name}</Typography>
                      <Typography variant="body2" color="text.secondary">{l.leader ? (l.leader.id === child.id ? (data.canBid ? "Siz yutdingiz" : "Farzandingiz yutdi") : who(l.leader)) : uzDateTime(l.endsAt)}</Typography>
                    </Box>
                    {l.leader && <Coins value={l.price} />}
                    <StatusPill {...PHASE[l.status as Phase]} />
                  </Stack>
                ))}
              </Section>
            </Box>
          )}
          {lot && <BidDialog key={lot.id} lot={lot} feed={data} me={child.id} live={phaseOf(lot, now) === "LIVE"} time={left(Date.parse(lot.endsAt) - now)} onClose={() => setBidding(null)} onDone={() => { setBidding(null); void reload(); coinsChanged(); }} reload={reload} />}
        </>
      )}
    </Box>
  );
}

function LotCard({ lot: l, now, me, canBid, onBid }: { lot: Lot; now: number; me: string; canBid: boolean; onBid: () => void }) {
  const phase = phaseOf(l, now),
    mine = l.leader?.id === me,
    rest = Date.parse(l.endsAt) - now;
  return (
    <Paper variant="outlined" sx={{ overflow: "hidden", display: "flex", flexDirection: "column", ...(mine && { borderColor: tokens.success }) }}>
      <GiftImage id={l.imageId} name={l.name} height={180} />
      <Stack gap={1} sx={{ p: 2, flex: 1 }}>
        <Stack direction="row" justifyContent="space-between" alignItems="center" gap={1}>
          <StatusPill {...PHASE[phase]} />
          <Typography fontWeight={700} sx={{ fontVariantNumeric: "tabular-nums", color: phase === "LIVE" && rest < 30000 ? tokens.danger : "inherit" }}>
            {phase === "LIVE" ? left(rest) : phase === "SOON" ? uzDateTime(l.startsAt) : ""}
          </Typography>
        </Stack>
        <Typography fontWeight={700} sx={{ overflowWrap: "anywhere" }}>{l.name}</Typography>
        {l.description && <Typography variant="body2" color="text.secondary" sx={{ overflowWrap: "anywhere" }}>{l.description}</Typography>}
        <Box sx={{ flex: 1 }} />
        <Stack direction="row" justifyContent="space-between" alignItems="flex-end" gap={1}>
          <Box sx={{ minWidth: 0 }}>
            <Typography variant="body2" color="text.secondary">{l.leader ? "Eng yuqori taklif" : "Boshlang‘ich narx"}</Typography>
            <Box sx={{ fontSize: "1.4rem" }}><Coins value={l.leader ? l.price : l.startPrice} size={26} /></Box>
          </Box>
          <Typography variant="body2" color="text.secondary">{l.bidCount} ta taklif</Typography>
        </Stack>
        {l.leader && <Typography variant="body2" fontWeight={600} sx={{ color: mine ? tokens.success : "inherit", overflowWrap: "anywhere" }}>{mine ? (canBid ? "Siz oldindasiz" : "Farzandingiz oldinda") : who(l.leader)}</Typography>}
        {canBid && phase === "LIVE" && <Button variant="contained" size="large" disabled={mine} onClick={onBid}>{mine ? "Taklifingiz eng yuqori" : "Taklif berish"}</Button>}
      </Stack>
    </Paper>
  );
}

function BidDialog({ lot, feed, me, live, time, onClose, onDone, reload }: { lot: Lot; feed: Feed; me: string; live: boolean; time: string; onClose: () => void; onDone: () => void; reload: () => Promise<void> }) {
  const [amount, setAmount] = useState(String(lot.minBid)),
    [mix, setMix] = useState(false);
  const act = useAction();
  const n = Number(amount) || 0,
    most = Math.min(Math.floor((n * feed.share) / 100), Math.max(0, feed.system)),
    system = mix ? most : 0,
    academic = n - system;
  const problem = !live ? "Savdo tugadi" : lot.leader?.id === me ? "Taklifingiz eng yuqori" : n < lot.minBid ? `Kamida ${num(lot.minBid)} coin` : academic > feed.academic ? `Akademik coin yetmaydi: ${num(academic)} kerak, sizda ${num(feed.academic)}` : "";
  const send = () => {
    if (problem) return act.setError(problem);
    void act.run(async () => {
      try {
        await post("coins/bid", { studentId: me, auctionId: lot.id, amount: n, system });
        onDone();
      } catch (e) {
        await reload();
        throw e;
      }
    }, "Taklif qabul qilindi");
  };
  const row = (label: string, value: ReactNode) => <Stack direction="row" justifyContent="space-between" gap={1}><Typography color="text.secondary">{label}</Typography>{value}</Stack>;
  return (
    <FormDialog open maxWidth="xs" title={lot.name} subtitle={live ? `Tugashiga ${time} qoldi` : "Savdo tugadi"} onClose={onClose} onSubmit={send} busy={act.busy} error={act.error} submitLabel={`${num(n)} coin taklif qilish`}>
      {row(lot.leader ? "Hozirgi taklif" : "Boshlang‘ich narx", <Coins value={lot.leader ? lot.price : lot.startPrice} />)}
      <TextField autoFocus label="Taklifingiz" required value={amount} onChange={(e) => setAmount(e.target.value.replace(/\D/g, "").slice(0, 7))} error={!!problem} helperText={problem || " "} slotProps={{ htmlInput: { inputMode: "numeric" }, input: { startAdornment: <InputAdornment position="start"><CoinIcon /></InputAdornment> } }} />
      <Stack direction="row" gap={1} flexWrap="wrap">
        {[0, 2, 5].map((k) => lot.minBid + k * lot.step).map((v) => <Chip key={v} label={num(v)} variant={v === n ? "filled" : "outlined"} color={v === n ? "primary" : "default"} onClick={() => setAmount(String(v))} sx={{ height: 40, px: 1 }} />)}
      </Stack>
      {feed.share > 0 && <FormControlLabel control={<Switch checked={mix} onChange={(e) => setMix(e.target.checked)} />} label={`Tizim coindan ham olinsin (narxning ${feed.share}% igacha)`} />}
      {row("Akademik coin", <Coins value={academic} />)}
      {mix && row("Tizim coin", <Coins kind="SYSTEM" value={system} />)}
      <Typography variant="body2" color="text.secondary">Coin hozir yechiladi. Kimdir yuqori taklif bersa, darhol qaytadi.</Typography>
    </FormDialog>
  );
}

/* ───────────── administrator ───────────── */
const local = (d: Date) => new Date(d.getTime() + 5 * 3600000).toISOString().slice(0, 16);
const tashkent = (v: string) => `${v}:00+05:00`;

export function Auctions({ manage, onChanged }: { manage: boolean; onChanged: () => void }) {
  const [page, setPage] = useState(1),
    [edit, setEdit] = useState<Lot | "new" | null>(null),
    [cancel, setCancel] = useState<Lot | null>(null);
  const { data, error, loading, reload } = useLoad<{ now: string; items: Lot[]; total: number }>(`coins/admin/auctions${qs({ page })}`);
  const now = useServerNow(data?.now);
  usePoll(reload, data?.items.some((l) => phaseOf(l, now) === "LIVE") ? 4000 : 30000);
  const act = useAction();
  const done = () => { void reload(); onChanged(); };
  return (
    <>
      {manage && <Stack direction="row" justifyContent="flex-end" sx={{ mb: 2 }}><Button variant="contained" startIcon={<AddRounded />} onClick={() => setEdit("new")}>Auksion ochish</Button></Stack>}
      {act.error && <Alert severity="error" sx={{ mb: 2 }}>{act.error}</Alert>}
      <DataTable
        columns={[
          { key: "n", label: "Buyum", render: (l) => <Stack direction="row" gap={1.5} alignItems="center"><Box sx={{ width: 56, borderRadius: 1.5, overflow: "hidden", flexShrink: 0 }}><GiftImage id={l.imageId} name={l.name} height={44} /></Box><Box><Typography fontWeight={600}>{l.name}</Typography><Typography variant="caption" color="text.secondary">Boshi {num(l.startPrice)}, qadam {num(l.step)}</Typography></Box></Stack> },
          { key: "t", label: "Vaqti", render: (l) => <><Typography variant="body2">{uzDateTime(l.startsAt)}</Typography><Typography variant="body2" color="text.secondary">{phaseOf(l, now) === "LIVE" ? `${left(Date.parse(l.endsAt) - now)} qoldi` : `tugashi ${uzDateTime(l.endsAt)}`}</Typography></> },
          { key: "p", label: "Eng yuqori taklif", render: (l) => l.leader ? <><Coins value={l.price} /><Typography variant="caption" component="p" color="text.secondary">{who(l.leader)} · {l.bidCount} ta taklif</Typography></> : "—" },
          { key: "s", label: "Holati", render: (l) => <><StatusPill {...PHASE[phaseOf(l, now)]} />{l.note && <Typography variant="caption" component="p" color="text.secondary">{l.note}</Typography>}</> },
          { key: "a", label: "", align: "right", render: (l) => {
            const phase = phaseOf(l, now);
            return (
              <Stack direction="row" gap={0.5} flexWrap="wrap" justifyContent="flex-end" sx={{ "& .MuiButton-root": { whiteSpace: "nowrap", flexShrink: 0 } }}>
                {(phase === "SOON" || phase === "LIVE" || phase === "SOLD") && <Button size="small" startIcon={<TvRounded />} href={`/ekran/auksion/${l.id}`} target="_blank" rel="noopener">Katta ekran</Button>}
                {manage && l.status === "OPEN" && !l.bidCount && <Button size="small" onClick={() => setEdit(l)}>Tahrirlash</Button>}
                {manage && (l.status === "OPEN" || l.status === "SOLD") && <Button size="small" color="inherit" disabled={act.busy} onClick={() => setCancel(l)}>Bekor qilish</Button>}
                {manage && l.status === "SOLD" && <Button size="small" variant="contained" disabled={act.busy} onClick={() => void act.run(async () => { await post(`coins/admin/auctions/${l.id}/give`, {}); done(); }, "Topshirildi deb belgilandi")}>Topshirildi</Button>}
              </Stack>
            );
          } },
        ]}
        rows={data?.items} rowKey={(l) => l.id} loading={loading && !data} error={error} page={page} total={data?.total} onPage={setPage} minWidth={960} empty="Hali auksion ochilmagan"
      />
      {edit && <LotDialog lot={edit === "new" ? null : edit} onClose={() => setEdit(null)} onDone={() => { setEdit(null); done(); }} />}
      {cancel && <ReasonDialog title="Auksionni bekor qilish" hint={cancel.leader ? `${cancel.name}. ${num(cancel.price)} coin ${cancel.leader.fullName}ga qaytadi.` : cancel.name} onClose={() => setCancel(null)} onSubmit={async (note) => { await post(`coins/admin/auctions/${cancel.id}/cancel`, { note }); setCancel(null); done(); }} />}
    </>
  );
}

function LotDialog({ lot, onClose, onDone }: { lot: Lot | null; onClose: () => void; onDone: () => void }) {
  const [f, setF] = useState(() => ({
    name: lot?.name ?? "",
    description: lot?.description ?? "",
    startPrice: String(lot?.startPrice ?? ""),
    step: String(lot?.step ?? 5),
    startsAt: local(lot ? new Date(lot.startsAt) : new Date()),
    endsAt: local(lot ? new Date(lot.endsAt) : new Date(Date.now() + 3600000)),
  }));
  const act = useAction();
  const picture = useGiftPicture(lot?.imageId ?? null, f.name || "Buyum", act.busy, act.setError);
  const set = (k: keyof typeof f, digits = false) => (e: { target: { value: string } }) => setF({ ...f, [k]: digits ? e.target.value.replace(/\D/g, "").slice(0, 7) : e.target.value });
  const save = () =>
    act.run(async () => {
      const imageId = await picture.upload();
      await post(lot ? `coins/admin/auctions/${lot.id}` : "coins/admin/auctions", { name: f.name, description: f.description, imageId, startPrice: Number(f.startPrice), step: Number(f.step), startsAt: tashkent(f.startsAt), endsAt: tashkent(f.endsAt) });
      onDone();
    }, "Auksion saqlandi");
  const coin = { startAdornment: <InputAdornment position="start"><CoinIcon /></InputAdornment> };
  return (
    <FormDialog open title={lot ? "Auksionni tahrirlash" : "Yangi auksion"} onClose={onClose} onSubmit={() => void save()} busy={act.busy} error={act.error}>
      {picture.node}
      <TextField label="Buyum nomi" required value={f.name} onChange={set("name")} slotProps={{ htmlInput: { maxLength: 80 } }} />
      <TextField label="Izoh (ixtiyoriy)" value={f.description} onChange={set("description")} slotProps={{ htmlInput: { maxLength: 400 } }} />
      <Stack direction={{ xs: "column", sm: "row" }} gap={2}>
        <TextField fullWidth required label="Boshlang‘ich narx" value={f.startPrice} onChange={set("startPrice", true)} slotProps={{ htmlInput: { inputMode: "numeric" }, input: coin }} />
        <TextField fullWidth required label="Narx qadami" value={f.step} onChange={set("step", true)} slotProps={{ htmlInput: { inputMode: "numeric" }, input: coin }} />
      </Stack>
      <Stack direction={{ xs: "column", sm: "row" }} gap={2}>
        <TextField fullWidth required type="datetime-local" label="Boshlanishi" value={f.startsAt} onChange={set("startsAt")} slotProps={{ inputLabel: { shrink: true } }} />
        <TextField fullWidth required type="datetime-local" label="Tugashi" value={f.endsAt} onChange={set("endsAt")} helperText="Oxirgi 30 soniyada taklif tushsa, vaqt 30 soniyaga uzayadi" slotProps={{ inputLabel: { shrink: true } }} />
      </Stack>
    </FormDialog>
  );
}

/* ───────────── big screen ───────────── */
const INK = "#F8FAFC",
  SOFT = "#B6C2D6",
  GOLD = "#FBBF24";
/** Text that grows with the screen and still fits its height, so nothing scrolls on a 16:9 monitor. */
const big = (min: number, vw: number, max: number) => `clamp(${min}rem, min(${vw}vw, ${vw * 1.5}vh), ${max}rem)`;

/** Full-window page for the monitor in the hall: readable from the back row, nothing to click. */
export function AuctionScreen() {
  const { id = "" } = useParams();
  const { data, error, reload } = useLoad<{ now: string; lot: Lot }>(`coins/admin/auctions/${id}`);
  usePoll(reload, 1000);
  const now = useServerNow(data?.now);
  const l = data?.lot;
  useEffect(() => {
    document.title = l ? `${l.name} · NIS auksion` : "NIS auksion";
  }, [l]);
  if (!l) return <Box sx={{ minHeight: "100dvh", display: "grid", placeItems: "center", bgcolor: "#0B1220", color: INK, fontSize: "1.5rem" }}>{error || "Yuklanmoqda…"}</Box>;
  const phase = phaseOf(l, now),
    rest = Date.parse(phase === "SOON" ? l.startsAt : l.endsAt) - now,
    hot = phase === "LIVE" && rest < 30000,
    won = phase === "SOLD" || phase === "GIVEN";
  return (
    <Box sx={{ minHeight: "100dvh", bgcolor: "#0B1220", color: INK, p: { xs: 2, md: "min(3vw, 4.5vh)" }, display: "flex", flexDirection: "column", gap: { xs: 2, md: "min(2vw, 3vh)" } }}>
      <Stack direction="row" alignItems="center" justifyContent="space-between" gap={2}>
        <Typography component="h1" sx={{ fontFamily: tokens.heading, fontWeight: 700, fontSize: big(1.4, 2.4, 3) }}>NIS auksion</Typography>
        <Stack direction="row" alignItems="center" gap={2}>
          {error && <Typography sx={{ color: "#FCA5A5" }}>Aloqa uzildi, qayta ulanmoqda…</Typography>}
          <Button startIcon={<FullscreenRounded />} onClick={() => void (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen())} sx={{ color: SOFT, minHeight: 44 }}>To‘liq ekran</Button>
        </Stack>
      </Stack>
      <Box sx={{ flex: 1, display: "grid", gridTemplateColumns: { xs: "1fr", md: "minmax(0, 1fr) minmax(0, 1.15fr)" }, gap: { xs: 2, md: "min(3vw, 4.5vh)" }, alignItems: "center" }}>
        <Box>
          <Box sx={{ borderRadius: 4, overflow: "hidden", bgcolor: "#16213A", aspectRatio: "4 / 3", display: "grid", placeItems: "center" }}>
            {l.imageId ? <Box component="img" src={`/api/coins/image/${l.imageId}`} alt={l.name} sx={{ width: "100%", height: "100%", objectFit: "contain" }} /> : <GavelRounded sx={{ fontSize: "12vw", color: GOLD }} />}
          </Box>
          <Typography sx={{ mt: 2, fontFamily: tokens.heading, fontWeight: 700, fontSize: big(1.5, 3, 4), lineHeight: 1.15, overflowWrap: "anywhere" }}>{l.name}</Typography>
          {l.description && <Typography sx={{ color: SOFT, fontSize: big(1, 1.5, 2), overflowWrap: "anywhere" }}>{l.description}</Typography>}
        </Box>
        <Stack gap={{ xs: 1.5, md: "min(1.6vw, 2.4vh)" }}>
          <Typography aria-live="polite" sx={{ fontSize: big(1.2, 2.2, 3), fontWeight: 700, color: won ? GOLD : hot ? "#FCA5A5" : SOFT }}>
            {won ? "Sotildi!" : phase === "UNSOLD" ? "Savdo tugadi, taklif bo‘lmadi" : phase === "CANCELLED" ? "Auksion bekor qilindi" : phase === "SOON" ? "Boshlanishiga" : hot ? "Tugayapti!" : "Tugashiga"}
          </Typography>
          {(phase === "SOON" || phase === "LIVE") && <Typography sx={{ fontFamily: tokens.heading, fontWeight: 700, fontSize: big(2.6, 6.5, 9), lineHeight: 1, fontVariantNumeric: "tabular-nums", color: hot ? "#FCA5A5" : INK }}>{left(rest)}</Typography>}
          <Box key={l.price} sx={{ bgcolor: "#16213A", borderRadius: 4, p: { xs: 2, md: "min(2vw, 3vh)" }, border: `3px solid ${l.leader ? GOLD : "#24324F"}`, "@keyframes raise": { from: { backgroundColor: "#3B2F0B" }, to: { backgroundColor: "#16213A" } }, "@media (prefers-reduced-motion: no-preference)": { animation: l.leader ? "raise 900ms ease-out" : "none" } }}>
            <Typography sx={{ color: SOFT, fontSize: big(1, 1.5, 2) }}>{won ? "Yakuniy narx" : l.leader ? "Eng yuqori taklif" : "Boshlang‘ich narx"}</Typography>
            <Box sx={{ color: GOLD, fontFamily: tokens.heading, fontSize: big(3, 8, 11), lineHeight: 1.1, "& svg": { width: "0.8em", height: "0.8em" } }}><Coins value={l.leader ? l.price : l.startPrice} /></Box>
            {l.leader && <Typography sx={{ fontWeight: 700, fontSize: big(1.3, 2.8, 3.8), lineHeight: 1.2, overflowWrap: "anywhere" }}>{who(l.leader)}</Typography>}
          </Box>
          {phase === "LIVE" && <Typography sx={{ color: SOFT, fontSize: big(1, 1.6, 2.2) }}>Keyingi taklif kamida {num(l.minBid)} coin</Typography>}
          {l.bids.length > 1 && (
            <Box>
              {l.bids.slice(1, 4).map((b) => (
                <Stack key={b.id} direction="row" justifyContent="space-between" gap={2} sx={{ py: "0.4em", borderTop: "1px solid #24324F", color: SOFT, fontSize: big(1, 1.5, 2) }}>
                  <span>{who(b.student)}</span><span style={{ fontVariantNumeric: "tabular-nums" }}>{num(b.amount)}</span>
                </Stack>
              ))}
            </Box>
          )}
        </Stack>
      </Box>
    </Box>
  );
}
