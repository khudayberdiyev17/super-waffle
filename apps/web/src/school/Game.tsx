/** NIS GAME in the dashboard: the pupil's door to the game page, and the administrator's settings. */
import { useEffect, useMemo, useRef, useState } from "react";
import { Alert, Box, Button, Chip, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, IconButton, InputAdornment, Paper, Skeleton, Stack, Switch, Tab, Tabs, TextField, Typography } from "@mui/material";
import AddRounded from "@mui/icons-material/AddRounded";
import BedtimeOutlined from "@mui/icons-material/BedtimeOutlined";
import EmojiEventsOutlined from "@mui/icons-material/EmojiEventsOutlined";
import GroupsOutlined from "@mui/icons-material/GroupsOutlined";
import PersonOffOutlined from "@mui/icons-material/PersonOffOutlined";
import RemoveRounded from "@mui/icons-material/RemoveRounded";
import RotateRightRounded from "@mui/icons-material/RotateRightRounded";
import SportsEsportsOutlined from "@mui/icons-material/SportsEsportsOutlined";
import { can, post, type User } from "../api";
import { DataTable, SearchField, SelectField, hhmm, useAction, useLoad } from "../kit";
import { EmptyState, PageHeader, Section, StatCard, StatusPill, uzDateTime } from "../ui";
import { Coins } from "./Coins";
import { tokens } from "../theme";

export function CabinetGamePage() {
  const { busy, error, run } = useAction();
  return (
    <Paper variant="outlined" sx={{ p: { xs: 3, sm: 5 }, bgcolor: "#0E7C86", color: "#fff", textAlign: "center" }}>
      <SportsEsportsOutlined sx={{ fontSize: 64, color: "#FFD75E" }} />
      <Typography component="h1" sx={{ fontFamily: tokens.heading, fontWeight: 800, fontSize: "2rem" }}>NIS GAME</Typography>
      <Typography sx={{ maxWidth: 460, mx: "auto", my: 2 }}>Qal’angni qur, konlardan oltin yig‘, devor bilan o‘ra. Tizim coinlaring o‘yinda oltinga aylanadi. Dars vaqtida va kechasi o‘yin yopiq.</Typography>
      {error && <Alert severity="error" sx={{ mb: 2, textAlign: "left" }}>{error}</Alert>}
      <Button size="large" variant="contained" color="secondary" disabled={busy} onClick={() => void run(async () => window.location.assign((await post("game/ticket", {})).path))}>O‘ynash</Button>
    </Paper>
  );
}

type Player = { id: string; fullName: string; className: string | null; coins: number; started: boolean; nick: string; gold: number; castle: number; power: number; trophies: number; league: string; wins: number; seenAt: string | null; minutesToday: number };
const DAY = 86400000;
/** Not opened for a week: worth asking why. */
const IDLE_DAYS = 7;
const num = (n: number) => n.toLocaleString("ru-RU").replace(/\u00a0/g, " ");
const daysAgo = (p: Player) => (p.seenAt ? Math.floor((Date.now() - new Date(p.seenAt).getTime()) / DAY) : Infinity);
const stateOf = (p: Player) => (!p.started ? "never" : daysAgo(p) >= IDLE_DAYS ? "idle" : "active");
const STATE = { active: { label: "Faol", tint: "green" }, idle: { label: "Faol emas", tint: "orange" }, never: { label: "Hali kirmagan", tint: "slate" } } as const;
type StateKey = keyof typeof STATE;
const SORTS: Record<string, { label: string; by: (a: Player, b: Player) => number }> = {
  best: { label: "Eng zo‘rlar", by: () => 0 },
  coins: { label: "Tizim coini ko‘plar", by: (a, b) => b.coins - a.coins },
  gold: { label: "Oltini ko‘plar", by: (a, b) => b.gold - a.gold },
  seen: { label: "Oxirgi kirganlar", by: (a, b) => (b.seenAt ?? "").localeCompare(a.seenAt ?? "") },
  idle: { label: "Ko‘pdan beri kirmaganlar", by: (a, b) => Number(b.started) - Number(a.started) || (a.seenAt ?? "").localeCompare(b.seenAt ?? "") },
  name: { label: "Ism bo‘yicha", by: (a, b) => a.fullName.localeCompare(b.fullName) },
};
const seenText = (p: Player) => {
  const d = daysAgo(p);
  return !p.seenAt ? "" : d < 1 ? uzDateTime(p.seenAt) : `${d} kun oldin`;
};

export function GameAdminPage({ user }: { user: User }) {
  const [tab, setTab] = useState("players");
  return (
    <Box>
      <PageHeader title="NIS GAME" />
      <Tabs value={tab} onChange={(_, v) => setTab(v)} sx={{ mb: 2.5 }}>
        <Tab value="players" label="O‘quvchilar" />
        <Tab value="rules" label="Vaqt va sozlamalar" />
      </Tabs>
      {tab === "players" ? <Players /> : <GameRules manage={can(user, "coins.manage")} />}
    </Box>
  );
}

function Players() {
  const { data, error, loading } = useLoad<{ items: Player[] }>("coins/admin/game/players");
  const [q, setQ] = useState(""),
    [state, setState] = useState<StateKey | "">(""),
    [cls, setCls] = useState(""),
    [sort, setSort] = useState("best"),
    [page, setPage] = useState(1),
    [open, setOpen] = useState<string | null>(null);
  const all = useMemo(() => data?.items ?? [], [data]);
  const place = useMemo(() => new Map(all.filter((p) => p.started).map((p, i) => [p.id, i + 1])), [all]);
  const count = (k: StateKey) => all.filter((p) => stateOf(p) === k).length;
  const classes = useMemo(() => [...new Set(all.map((p) => p.className).filter((c): c is string => !!c))].sort((a, b) => a.localeCompare(b, "uz", { numeric: true })), [all]);
  const rows = useMemo(() => {
    const s = q.trim().toLowerCase();
    // sort() is stable, so equal rows keep the server's order: the strongest first.
    return all.filter((p) => (!state || stateOf(p) === state) && (!cls || p.className === cls) && (!s || p.fullName.toLowerCase().includes(s) || p.nick.toLowerCase().includes(s))).sort(SORTS[sort].by);
  }, [all, q, state, cls, sort]);
  const set = <T,>(f: (v: T) => void) => (v: T) => { f(v); setPage(1); };
  const best = all.find((p) => p.started);
  const first = loading && !data;
  const pick = (k: StateKey) => set(setState)(state === k ? "" : k);
  return (
    <>
      <Box sx={{ display: "grid", gridTemplateColumns: { xs: "repeat(2, minmax(0,1fr))", lg: "repeat(4, minmax(0,1fr))" }, gap: 2, mb: 2.5 }}>
        <StatCard icon={<EmojiEventsOutlined />} label="Eng zo‘r o‘yinchi" tint="orange" loading={first} value={<Typography component="span" sx={{ fontWeight: 800, fontSize: "1.05rem", lineHeight: 1.3, display: "block", overflowWrap: "anywhere" }}>{best?.fullName ?? "—"}</Typography>} onClick={best ? () => setOpen(best.id) : undefined} />
        <StatCard icon={<GroupsOutlined />} label="Faol" tint="green" loading={first} value={count("active")} onClick={() => pick("active")} />
        <StatCard icon={<BedtimeOutlined />} label={`Faol emas (${IDLE_DAYS}+ kun)`} tint="red" loading={first} value={count("idle")} onClick={() => pick("idle")} />
        <StatCard icon={<PersonOffOutlined />} label="Hali kirmagan" tint="slate" loading={first} value={count("never")} onClick={() => pick("never")} />
      </Box>
      <Stack direction="row" flexWrap="wrap" gap={1.5} alignItems="center" sx={{ mb: 2 }}>
        <SearchField value={q} onChange={set(setQ)} placeholder="Ism yoki qal’a nomi" />
        <SelectField size="small" label="Sinf" value={cls} onChange={set(setCls)} empty="Hammasi" options={classes.map((c) => ({ value: c, label: c }))} sx={{ minWidth: 120 }} />
        <SelectField size="small" label="Tartib" value={sort} onChange={set(setSort)} options={Object.entries(SORTS).map(([value, s]) => ({ value, label: s.label }))} sx={{ minWidth: 220 }} />
        {(Object.keys(STATE) as StateKey[]).map((k) => <Chip key={k} label={STATE[k].label} color={state === k ? "primary" : "default"} variant={state === k ? "filled" : "outlined"} onClick={() => pick(k)} aria-pressed={state === k} />)}
      </Stack>
      <DataTable
        columns={[
          { key: "n", label: "O‘rin", width: 64, render: (p) => <b>{place.get(p.id) ?? "—"}</b> },
          { key: "s", label: "O‘quvchi", render: (p) => <><Typography fontWeight={600}>{p.fullName}</Typography><Typography variant="caption" color="text.secondary">{[p.className, p.nick].filter(Boolean).join(" · ")}</Typography></> },
          { key: "c", label: "Tizim coin", align: "right", render: (p) => <Coins kind="SYSTEM" value={p.coins} /> },
          { key: "g", label: "Oltin", align: "right", sx: { whiteSpace: "nowrap" }, render: (p) => (p.started ? num(p.gold) : "—") },
          { key: "k", label: "Qal’a", align: "right", sx: { whiteSpace: "nowrap" }, render: (p) => (p.started ? `${p.castle}-daraja` : "—") },
          { key: "t", label: "Kubok", align: "right", render: (p) => (p.started ? <>{num(p.trophies)}<Typography variant="caption" color="text.secondary" display="block">{p.league}</Typography></> : "—") },
          { key: "w", label: "G‘alaba", align: "right", render: (p) => (p.started ? p.wins : "—") },
          { key: "m", label: "Bugun", align: "right", render: (p) => (p.minutesToday ? `${p.minutesToday} daq` : "—") },
          { key: "st", label: "Oxirgi kirgan", render: (p) => <><StatusPill {...STATE[stateOf(p)]} />{p.seenAt && <Typography variant="caption" color="text.secondary" display="block" noWrap>{seenText(p)}</Typography>}</> },
          { key: "a", label: "", align: "right", render: (p) => p.started && <Button size="small" onClick={() => setOpen(p.id)}>Bazasi</Button> },
        ]}
        rows={data && rows.slice((page - 1) * 25, page * 25)} rowKey={(p) => p.id} loading={loading} error={error} page={page} total={rows.length} onPage={setPage} minWidth={900} empty="O‘quvchi topilmadi"
      />
      {open && <BaseDialog id={open} onClose={() => setOpen(null)} />}
    </>
  );
}

type Building = { id: string; kind: string; name: string; x: number; y: number; size: number; level: number; busy: boolean; gold: number; hold: number };
type Base = { student: { fullName: string; className: string | null }; nick: string; gold: number; capacity: number; grid: number; buildings: Building[]; battles: { id: string; mine: boolean; rival: string; at: string; stars: number; percent: number; loot: number; trophies: number }[] };
type Point = [number, number];
type World = {
  view: { yaw: number };
  setBase(list: Building[]): void;
  fit(): void;
  resize(): void;
  pan(from: Point, to: Point): void;
  zoom(by: number, x: number, y: number): void;
  render(seconds: number): void;
  dispose(): void;
};
type Scene = { createWorld(canvas: HTMLCanvasElement, grid: number, options: { calm: boolean }): Promise<World> };
type Folk = { createFolk(world: World, options: { calm: boolean }): { set(list: Building[], count: number): void; step(seconds: number): void } };
/** The game page's own 3D scene, loaded only when a base is opened. */
const SCENE = "/game/scene.js";
const FOLK = "/game/folk.js";

function BaseDialog({ id, onClose }: { id: string; onClose: () => void }) {
  const { data, error } = useLoad<Base>(`coins/admin/game/players/${id}`);
  const groups = useMemo(() => {
    const m = new Map<string, Building[]>();
    for (const b of data?.buildings ?? []) m.set(b.name, [...(m.get(b.name) ?? []), b]);
    return [...m];
  }, [data]);
  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="md">
      <DialogTitle>
        {data?.student.fullName ?? "Baza"}
        {data && <Typography variant="body2" color="text.secondary">{[data.student.className, data.nick, `oltin ${num(data.gold)} / ${num(data.capacity)}`].filter(Boolean).join(" · ")}</Typography>}
      </DialogTitle>
      <DialogContent dividers>
        {error && <Alert severity="error">{error}</Alert>}
        {!data ? !error && <Skeleton variant="rounded" height={420} /> : (
          <>
            <BaseMap base={data} />
            <Stack direction="row" flexWrap="wrap" gap={1} sx={{ my: 2 }}>
              {groups.map(([name, list]) => {
                const top = Math.max(...list.map((b) => b.level));
                return <Chip key={name} variant="outlined" label={`${name}: ${list.length} ta${top > 0 && list[0].kind !== "hut" ? `, ${top}-daraja` : ""}`} />;
              })}
            </Stack>
            <Typography component="h3" fontWeight={700} sx={{ mb: 1 }}>So‘nggi janglar</Typography>
            {data.battles.length ? data.battles.map((b) => (
              <Stack key={b.id} direction="row" justifyContent="space-between" gap={2} sx={{ py: 1, borderBottom: 1, borderColor: "divider" }}>
                <Box><Typography fontWeight={600}>{b.mine ? `Hujum: ${b.rival}` : `Himoya: ${b.rival} hujum qildi`}</Typography><Typography variant="caption" color="text.secondary">{uzDateTime(b.at)}</Typography></Box>
                <Box sx={{ textAlign: "right", whiteSpace: "nowrap" }}><StatusPill label={(b.mine ? b.stars > 0 : b.stars < 1) ? "Yutdi" : "Yutqazdi"} tint={(b.mine ? b.stars > 0 : b.stars < 1) ? "green" : "red"} /><Typography variant="caption" color="text.secondary" display="block">{b.percent}%, oltin {b.mine ? "+" : b.loot ? "−" : ""}{num(b.loot)}</Typography></Box>
              </Stack>
            )) : <EmptyState compact title="Hali jang bo‘lmagan" />}
          </>
        )}
      </DialogContent>
      <DialogActions><Button onClick={onClose}>Yopish</Button></DialogActions>
    </Dialog>
  );
}

/** The base in 3D, drawn by the game's own scene. */
function BaseMap({ base }: { base: Base }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const world = useRef<World | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");
  useEffect(() => {
    let live = true,
      frame = 0;
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const watch = new ResizeObserver(() => world.current?.resize());
    void (async () => {
      const [scene, folk] = await Promise.all([import(/* @vite-ignore */ SCENE) as Promise<Scene>, import(/* @vite-ignore */ FOLK) as Promise<Folk>]);
      if (!live || !ref.current) return;
      const w = await scene.createWorld(ref.current, base.grid, { calm });
      if (!live) return w.dispose();
      world.current = w;
      w.setBase(base.buildings);
      w.fit();
      const people = folk.createFolk(w, { calm });
      people.set(base.buildings, base.buildings.filter((b) => b.kind === "hut" && b.level > 0).length);
      watch.observe(ref.current);
      setState("ready");
      let last = performance.now();
      const draw = (t: number) => {
        frame = requestAnimationFrame(draw);
        const dt = Math.min(0.1, (t - last) / 1000);
        last = t;
        people.step(dt);
        w.render(dt);
      };
      frame = requestAnimationFrame(draw);
    })().catch(() => live && setState("failed"));
    return () => {
      live = false;
      cancelAnimationFrame(frame);
      watch.disconnect();
      world.current?.dispose();
      world.current = null;
    };
  }, [base]);
  const drag = useRef<Point | null>(null);
  const middle = (): Point => {
    const r = ref.current!.getBoundingClientRect();
    return [r.left + r.width / 2, r.top + r.height / 2];
  };
  if (state === "failed") return <Alert severity="warning">Bazani chizib bo‘lmadi. Sahifani yangilang.</Alert>;
  return (
    <Box sx={{ position: "relative", height: { xs: 340, sm: 460 }, borderRadius: 2, overflow: "hidden", bgcolor: "#8FD3EE" }}>
      <canvas
        ref={ref}
        role="img"
        aria-label={`${base.student.fullName} qurgan baza`}
        style={{ width: "100%", height: "100%", display: "block", touchAction: "none", cursor: "grab" }}
        onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); drag.current = [e.clientX, e.clientY]; }}
        onPointerMove={(e) => {
          if (!drag.current) return;
          const to: Point = [e.clientX, e.clientY];
          world.current?.pan(drag.current, to);
          drag.current = to;
        }}
        onPointerUp={() => (drag.current = null)}
        onPointerCancel={() => (drag.current = null)}
      />
      {state === "loading" && <Box sx={{ position: "absolute", inset: 0, display: "grid", placeItems: "center" }}><CircularProgress aria-label="Baza yuklanmoqda" /></Box>}
      {state === "ready" && (
        <Stack gap={1} sx={{ position: "absolute", top: 10, right: 10 }}>
          {[
            { label: "Kattalashtirish", icon: <AddRounded />, act: () => world.current?.zoom(1.3, ...middle()) },
            { label: "Kichiklashtirish", icon: <RemoveRounded />, act: () => world.current?.zoom(1 / 1.3, ...middle()) },
            { label: "Aylantirish", icon: <RotateRightRounded />, act: () => { if (world.current) world.current.view.yaw += Math.PI / 4; } },
          ].map((b) => (
            <IconButton key={b.label} aria-label={b.label} onClick={b.act} sx={{ width: 44, height: 44, bgcolor: "background.paper", boxShadow: 1, "&:hover": { bgcolor: "background.paper" } }}>{b.icon}</IconButton>
          ))}
        </Stack>
      )}
    </Box>
  );
}

/* ───────────── settings ───────────── */
const NUMS = ["dailyMinutes", "goldPerCoin", "monthlyCap", "dailyAttacks", "seasonPrize"] as const;
type Num = (typeof NUMS)[number];
type Rules = Record<Num | "opensAt" | "closesAt", number> & { enabled: boolean; lessonLock: boolean };
type Info = { rules: Rules; players: number; today: number; battles: number };
function GameRules({ manage }: { manage: boolean }) {
  const { data, error, reload } = useLoad<Info>("coins/admin/game");
  if (error) return <Alert severity="error">{error}</Alert>;
  if (!data) return <Skeleton variant="rounded" height={320} />;
  return <RulesForm key={JSON.stringify(data.rules)} data={data} manage={manage} onSaved={() => void reload()} />;
}
const minuteOf = (v: string) => Number(v.slice(0, 2)) * 60 + Number(v.slice(3, 5));
function RulesForm({ data, manage, onSaved }: { data: Info; manage: boolean; onSaved: () => void }) {
  const r = data.rules;
  const [v, setV] = useState({ enabled: r.enabled, lessonLock: r.lessonLock, opensAt: hhmm(r.opensAt), closesAt: hhmm(r.closesAt), ...(Object.fromEntries(NUMS.map((k) => [k, String(r[k])])) as Record<Num, string>) });
  const { busy, error, run } = useAction();
  const number = (k: Num, label: string, unit: string, hint?: string) => (
    <TextField label={label} value={v[k]} disabled={!manage} required helperText={hint} onChange={(e) => setV({ ...v, [k]: e.target.value.replace(/\D/g, "").slice(0, 4) })} slotProps={{ htmlInput: { inputMode: "numeric" }, input: { endAdornment: <InputAdornment position="end">{unit}</InputAdornment> } }} />
  );
  const time = (k: "opensAt" | "closesAt", label: string) => <TextField type="time" label={label} value={v[k]} disabled={!manage} required onChange={(e) => setV({ ...v, [k]: e.target.value })} slotProps={{ inputLabel: { shrink: true } }} />;
  const wrong = !!v.opensAt && !!v.closesAt && v.opensAt >= v.closesAt;
  const grid = { display: "grid", gridTemplateColumns: { xs: "1fr", sm: "repeat(2, 1fr)", lg: "repeat(3, 1fr)" }, gap: 2 };
  return (
    <form onSubmit={(e) => { e.preventDefault(); void run(async () => { await post("coins/admin/game", { enabled: v.enabled, lessonLock: v.lessonLock, opensAt: minuteOf(v.opensAt), closesAt: minuteOf(v.closesAt), ...Object.fromEntries(NUMS.map((k) => [k, Number(v[k])])) }); onSaved(); }, "Sozlamalar saqlandi"); }}>
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      <Stack gap={2.5}>
        <Section title="O‘yin vaqti">
          <Stack sx={{ mb: 2 }}>
            <FormControlLabel control={<Switch checked={v.enabled} disabled={!manage} onChange={(e) => setV({ ...v, enabled: e.target.checked })} />} label="O‘yin ochiq" />
            <FormControlLabel control={<Switch checked={v.lessonLock} disabled={!manage} onChange={(e) => setV({ ...v, lessonLock: e.target.checked })} />} label="Dars vaqtida yopilsin (o‘quvchining birinchi darsidan oxirgisigacha)" />
          </Stack>
          <Box sx={grid}>
            {time("opensAt", "Ochilish vaqti")}
            {time("closesAt", "Yopilish vaqti")}
            {number("dailyMinutes", "Har o‘quvchiga kuniga", "daqiqa")}
          </Box>
          {wrong && <Alert severity="warning" sx={{ mt: 2 }}>Yopilish vaqti ochilish vaqtidan keyin bo‘lsin.</Alert>}
        </Section>
        <Section title="Coin va hujumlar">
          <Box sx={grid}>
            {number("goldPerCoin", "1 tizim coin narxi", "oltin", "O‘yindagi oltinga almashish kursi")}
            {number("monthlyCap", "O‘yindan qaytadigan coin", "oyiga", "Oylik oltinning 5 foizi, ko‘pi bilan shuncha")}
            {number("dailyAttacks", "Kuniga hujum", "marta", "0 bo‘lsa, hujum yopiq")}
            {number("seasonPrize", "Oylik turnir: 1-o‘rin", "coin", "2-o‘rin 70%, 3-o‘rin 50%. Ligalar: Kumush 10%, Oltin 25%, Olmos 50%")}
          </Box>
        </Section>
        {manage && <Stack direction="row" justifyContent="flex-end"><Button type="submit" variant="contained" disabled={busy || wrong}>Saqlash</Button></Stack>}
      </Stack>
    </form>
  );
}
