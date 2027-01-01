/**
 * The home page of every role: a board of widgets each account arranges for itself (saved on the server).
 * In edit mode a card dragged onto another card swaps with it, a widget dragged from the list on the right is
 * put where it is dropped, and the X in a card's corner takes it off. Every drag also has a button for it
 * (arrows on the card, a click in the list), so the keyboard and touch screens can do the same.
 */
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { Link as RouterLink } from "react-router-dom";
import { Alert, Box, Button, ButtonBase, IconButton, Paper, Skeleton, Stack, Tooltip, Typography } from "@mui/material";
import TuneRounded from "@mui/icons-material/TuneRounded";
import CloseRounded from "@mui/icons-material/CloseRounded";
import CheckRounded from "@mui/icons-material/CheckRounded";
import RestartAltRounded from "@mui/icons-material/RestartAltRounded";
import ChevronLeftRounded from "@mui/icons-material/ChevronLeftRounded";
import ChevronRightRounded from "@mui/icons-material/ChevronRightRounded";
import SwapHorizRounded from "@mui/icons-material/SwapHorizRounded";
import AddRounded from "@mui/icons-material/AddRounded";
import WidgetsOutlined from "@mui/icons-material/WidgetsOutlined";
import ArrowForwardRounded from "@mui/icons-material/ArrowForwardRounded";
import { api, post, type User } from "./api";
import { navFor } from "./nav";
import { EmptyState, IconTile, PageHeader } from "./ui";
import { SearchField, toast } from "./kit";
import { tokens, type Tint } from "./theme";

/* ───────────── shared data: widgets that read the same address send one request ───────────── */
type Entry = { data: unknown; error: string; loading: boolean };
const FIRST: Entry = { data: null, error: "", loading: true };
class Store {
  private map = new Map<string, Entry>();
  private subs = new Set<() => void>();
  subscribe = (f: () => void) => {
    this.subs.add(f);
    return () => void this.subs.delete(f);
  };
  peek = (path: string | null) => (path && this.map.get(path)) || FIRST;
  private set(path: string, e: Entry) {
    this.map.set(path, e);
    this.subs.forEach((f) => f());
  }
  want(path: string) {
    if (!this.map.has(path)) void this.load(path);
  }
  async load(path: string) {
    this.set(path, { ...this.peek(path), error: "", loading: true });
    try {
      this.set(path, { data: await api(path), error: "", loading: false });
    } catch (e) {
      this.set(path, { ...this.peek(path), error: (e as Error).message, loading: false });
    }
  }
}
const Data = createContext<Store>(new Store());
export const HomeData = ({ children }: { children: ReactNode }) => {
  const [store] = useState(() => new Store());
  return <Data.Provider value={store}>{children}</Data.Provider>;
};
/** Like useLoad, but shared by the widgets of one board. A null path waits. */
export function useHome<T>(path: string | null) {
  const store = useContext(Data);
  const e = useSyncExternalStore(store.subscribe, () => store.peek(path));
  useEffect(() => {
    if (path) store.want(path);
  }, [store, path]);
  return { data: e.data as T | null, error: e.error, loading: e.loading, reload: useCallback(() => (path ? store.load(path) : Promise.resolve()), [store, path]) };
}

/* ───────────── widgets ───────────── */
/** s: a small card (four in a row); m: half the width; l: the full width. */
export type Widget = { id: string; title: string; icon: ReactNode; tint?: Tint; group: string; size: "s" | "m" | "l"; node: ReactNode };
const SIZE = { s: "Kichik", m: "Yarim", l: "Keng" } as const;
const span = (size: Widget["size"]) => ({ xs: size === "s" ? "span 6" : "span 12", lg: size === "s" ? "span 3" : size === "m" ? "span 6" : "span 12" });
/** The server's limit as well. */
const MAX = 100;

function LinkCard({ to, icon, title, tint }: { to: string; icon: ReactNode; title: string; tint: Tint }) {
  return (
    <Paper
      variant="outlined"
      component={RouterLink}
      to={to}
      sx={{
        p: { xs: 1.75, sm: 2.25 },
        display: "flex",
        alignItems: "center",
        gap: { xs: 1.25, sm: 2 },
        minHeight: 72,
        color: "inherit",
        textDecoration: "none",
        transition: `border-color 150ms ${tokens.ease}, box-shadow 150ms ${tokens.ease}`,
        "&:hover": { borderColor: tokens.borderStrong, boxShadow: "0 4px 14px -6px rgba(15,23,42,.12)" },
        "&:hover .arrow": { color: tokens.primary },
        "&:focus-visible": { outline: `2px solid ${tokens.primary}`, outlineOffset: 2 },
      }}
    >
      <IconTile icon={icon} tint={tint} />
      <Typography fontWeight={600} sx={{ flex: 1, minWidth: 0, lineHeight: 1.3, overflowWrap: "anywhere" }}>
        {title}
      </Typography>
      <ArrowForwardRounded className="arrow" sx={{ display: { xs: "none", sm: "block" }, fontSize: 18, color: tokens.muted }} />
    </Paper>
  );
}

/** A button widget for every page in the account's own menu. */
export function linkWidgets(user: User): Widget[] {
  return navFor(user)
    .flatMap((i) => (i.children ? i.children.map((c) => ({ label: c.label, to: c.to, icon: i.icon })) : i.to ? [{ label: i.label, to: i.to, icon: i.icon }] : []))
    .filter((l) => l.to !== "/portal")
    .map((l) => ({
      id: "link-" + l.to.replace("/portal/", "").replace(/[^a-z0-9]+/g, "-"),
      title: l.label,
      icon: l.icon,
      tint: "slate",
      group: "Tezkor tugmalar",
      size: "s",
      node: <LinkCard to={l.to} icon={l.icon} title={l.label} tint="blue" />,
    }));
}

/* ───────────── board ───────────── */
type Drag = { id: string; from: "board" | "list" };
const END = "end";
const still = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export function HomeBoard({ user, widgets, defaults, title, eyebrow, actions }: { user: User; widgets: Widget[]; defaults: string[]; title?: string; eyebrow?: string; actions?: ReactNode }) {
  const [saved, setSaved] = useState<string[] | null>(null);
  const [ready, setReady] = useState(false);
  const [draft, setDraft] = useState<string[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [said, setSaid] = useState("");
  const byId = useMemo(() => new Map(widgets.map((w) => [w.id, w])), [widgets]);
  const known = useCallback((ids: string[]) => ids.filter((id) => byId.has(id)), [byId]);
  useEffect(() => {
    let live = true;
    api("home")
      .then((r) => live && setSaved(Array.isArray(r.widgets) ? r.widgets : null))
      .catch(() => undefined) // The default set is shown instead.
      .finally(() => live && setReady(true));
    return () => {
      live = false;
    };
  }, [user.id]);
  const edit = draft !== null;
  const ids = known(draft ?? saved ?? defaults);

  /* Cards glide to their new places (FLIP). */
  const grid = useRef<HTMLDivElement>(null);
  const before = useRef<Map<string, DOMRect> | null>(null);
  const cards = () => Array.from(grid.current?.querySelectorAll<HTMLElement>("[data-w]") ?? []);
  const change = (next: string[], words: string) => {
    before.current = new Map(cards().map((c) => [c.dataset.w!, c.getBoundingClientRect()]));
    setDraft(next);
    setSaid(words);
  };
  useLayoutEffect(() => {
    const old = before.current;
    before.current = null;
    if (!old || still()) return;
    for (const c of cards()) {
      const a = old.get(c.dataset.w!),
        b = c.getBoundingClientRect();
      if (!a) c.animate([{ opacity: 0, transform: "scale(.96)" }, { opacity: 1, transform: "none" }], { duration: 200, easing: tokens.ease });
      else if (a.left !== b.left || a.top !== b.top) c.animate([{ transform: `translate(${a.left - b.left}px, ${a.top - b.top}px)` }, { transform: "none" }], { duration: 220, easing: tokens.ease });
    }
  }, [draft]);

  const name = (id: string) => byId.get(id)?.title ?? "";
  const swap = (a: string, b: string) =>
    b === END ? change([...ids.filter((id) => id !== a), a], `${name(a)} oxiriga surildi`) : change(ids.map((id) => (id === a ? b : id === b ? a : id)), `${name(a)} va ${name(b)} o‘rin almashdi`);
  const add = (id: string, at: string) => {
    if (ids.length >= MAX) return toast(`Bosh sahifaga ${MAX} tagacha vidjet qo‘yiladi`, "error");
    const i = at === END ? ids.length : ids.indexOf(at);
    change([...ids.slice(0, i), id, ...ids.slice(i)], `${name(id)} qo‘yildi`);
    setTimeout(() => cards().find((c) => c.dataset.w === id)?.scrollIntoView({ block: "nearest", behavior: still() ? "auto" : "smooth" }));
  };
  const remove = (id: string) => {
    const next = ids[ids.indexOf(id) + 1] ?? ids[ids.indexOf(id) - 1];
    change(ids.filter((x) => x !== id), `${name(id)} olib tashlandi`);
    // Keyboard users stay on the board instead of falling back to the top of the page.
    setTimeout(() => cards().find((c) => c.dataset.w === next)?.querySelector<HTMLElement>("[data-x]")?.focus({ preventScroll: true }));
  };
  const step = (id: string, by: 1 | -1) => {
    const other = ids[ids.indexOf(id) + by];
    if (!other) return;
    swap(id, other);
    setTimeout(() => {
      const c = cards().find((x) => x.dataset.w === id);
      c?.querySelector<HTMLElement>(`[data-step="${by}"]:not(:disabled), [data-step]:not(:disabled)`)?.focus({ preventScroll: true });
      c?.scrollIntoView({ block: "nearest" });
    });
  };

  /* Dragging with the mouse or a pen. A finger scrolls the page and uses the buttons. */
  const [drag, setDrag] = useState<Drag | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const ghost = useRef<HTMLDivElement>(null);
  const point = useRef({ x: 0, y: 0 });
  const dropped = useRef(false);
  const stop = useRef<(() => void) | null>(null);
  useEffect(() => () => stop.current?.(), []);
  // The handlers live for a whole drag, so they call the latest version of these.
  const act = useRef({ swap, add });
  act.current = { swap, add };
  const begin = (e: ReactPointerEvent, d: Drag) => {
    if (!edit || e.button !== 0 || e.pointerType === "touch" || (e.target as HTMLElement).closest("[data-tool]")) return;
    stop.current?.();
    const from = { x: e.clientX, y: e.clientY };
    let on = false,
      target: string | null = null,
      timer = 0;
    const place = () => {
      const { x, y } = point.current;
      if (ghost.current) ghost.current.style.transform = `translate(${x + 14}px, ${y + 14}px)`;
      const el = document.elementFromPoint(x, y);
      const card = el?.closest<HTMLElement>("[data-w]")?.dataset.w;
      const next = card ? (card === d.id ? null : card) : el?.closest(d.from === "list" ? "[data-board]" : "[data-end]") ? END : null;
      if (next !== target) setOver((target = next));
    };
    const move = (m: PointerEvent) => {
      point.current = { x: m.clientX, y: m.clientY };
      if (!on) {
        if (Math.hypot(m.clientX - from.x, m.clientY - from.y) < 5) return;
        on = true;
        setDrag(d);
        document.body.style.cursor = "grabbing";
        // Near the top or bottom edge the page scrolls by itself.
        timer = window.setInterval(() => {
          const { y } = point.current;
          const by = y < 130 ? y - 130 : y > innerHeight - 70 ? y - innerHeight + 70 : 0;
          if (by) {
            window.scrollBy(0, Math.max(-18, Math.min(18, by / 4)));
            place();
          }
        }, 16);
      }
      place();
    };
    const end = () => {
      stop.current = null;
      clearInterval(timer);
      document.body.style.cursor = "";
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", end);
      window.removeEventListener("keydown", key);
      setDrag(null);
      setOver(null);
    };
    const up = () => {
      if (on) {
        // The click that follows a drag must not also press the list button.
        dropped.current = true;
        setTimeout(() => (dropped.current = false));
        if (target && d.from === "list") act.current.add(d.id, target);
        else if (target) act.current.swap(d.id, target);
      }
      end();
    };
    const key = (k: KeyboardEvent) => k.key === "Escape" && end();
    stop.current = end;
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", end);
    window.addEventListener("keydown", key);
  };
  useLayoutEffect(() => {
    if (drag && ghost.current) ghost.current.style.transform = `translate(${point.current.x + 14}px, ${point.current.y + 14}px)`;
  }, [drag]);

  const save = async () => {
    if (!draft) return;
    setBusy(true);
    setError("");
    const same = ids.length === known(defaults).length && known(defaults).every((id, i) => id === ids[i]);
    try {
      const r = await post("home", { widgets: same ? null : ids });
      setSaved(r.widgets);
      setDraft(null);
      toast("Bosh sahifa saqlandi");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const tune = !edit && (
    <Button variant="outlined" startIcon={<TuneRounded />} disabled={!ready} onClick={() => setDraft(ids)}>
      Sozlash
    </Button>
  );
  const moving = drag && byId.get(drag.id);

  return (
    <Box>
      {title ? (
        <PageHeader eyebrow={eyebrow} title={title} actions={<>{actions}{tune}</>} />
      ) : (
        !edit && <Stack direction="row" justifyContent="flex-end" gap={1} sx={{ mb: 2 }}>{actions}{tune}</Stack>
      )}
      {edit && (
        <Paper
          variant="outlined"
          sx={{ position: "sticky", top: 68, zIndex: 9, mb: 2.5, px: 2, py: 1.25, display: "flex", alignItems: "center", flexWrap: "wrap", gap: 1, borderColor: tokens.primary, boxShadow: "0 8px 24px -12px rgba(15,23,42,.25)" }}
        >
          <TuneRounded sx={{ color: tokens.primary }} />
          <Typography fontWeight={700} component="h2" sx={{ flex: 1, minWidth: 120 }}>
            Bosh sahifani sozlash
          </Typography>
          <Button startIcon={<RestartAltRounded />} disabled={busy} onClick={() => change(known(defaults), "Asl holiga qaytarildi")}>
            Asl holi
          </Button>
          <Button variant="outlined" disabled={busy} onClick={() => { setDraft(null); setError(""); }}>
            Bekor qilish
          </Button>
          <Button variant="contained" startIcon={<CheckRounded />} disabled={busy} onClick={() => void save()}>
            Saqlash
          </Button>
        </Paper>
      )}
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      <Box role="status" sx={{ position: "absolute", width: "1px", height: "1px", overflow: "hidden", clipPath: "inset(50%)" }}>{said}</Box>

      <Box sx={{ display: "grid", gridTemplateColumns: { xs: "minmax(0,1fr)", md: edit ? "minmax(0,1fr) 288px" : "minmax(0,1fr)" }, gap: 3, alignItems: "start" }}>
        <Box
          ref={grid}
          data-board
          sx={{ order: { xs: 2, md: 1 }, display: "grid", gridTemplateColumns: "repeat(12, minmax(0,1fr))", gap: { xs: 1.5, md: 2.5 }, userSelect: edit ? "none" : undefined, minHeight: edit ? 320 : undefined, alignContent: "start" }}
        >
          {!ready
            ? [0, 1, 2, 3].map((i) => <Skeleton key={i} variant="rounded" height={104} sx={{ gridColumn: span("s") }} />)
            : ids.map((id, i) => {
                const w = byId.get(id)!;
                return (
                  <Box
                    key={id}
                    data-w={edit ? id : undefined}
                    role={edit ? "group" : undefined}
                    aria-label={edit ? w.title : undefined}
                    onPointerDown={edit ? (e) => begin(e, { id, from: "board" }) : undefined}
                    sx={{
                      gridColumn: span(w.size),
                      minWidth: 0,
                      position: "relative",
                      ...(edit && {
                        cursor: "grab",
                        borderRadius: "12px",
                        outline: `2px dashed ${tokens.borderStrong}`,
                        outlineOffset: 3,
                        opacity: drag?.id === id ? 0.4 : 1,
                        "&:hover, &:focus-within": { outlineColor: tokens.primary, zIndex: 2 },
                        "& .tool": { opacity: 0, transition: `opacity 120ms ${tokens.ease}` },
                        [drag ? "& .never" : "&:hover .tool, &:focus-within .tool"]: { opacity: 1 },
                        "@media (hover: none)": { "& .tool": { opacity: 1 } },
                      }),
                      ...(over === id && { outline: `3px solid ${tokens.primary}`, zIndex: 2 }),
                    }}
                  >
                    <Box
                      inert={edit}
                      sx={{
                        height: "100%",
                        "& > *": { height: "100%" },
                        // Tall lists are cut short while arranging, so the whole board stays in reach.
                        ...(edit && w.size !== "s" && { maxHeight: 200, overflow: "hidden", borderRadius: 3, maskImage: "linear-gradient(#000 60%, transparent)" }),
                      }}
                    >
                      {w.node}
                    </Box>
                    {edit && (
                      <>
                        <Paper data-tool className="tool" elevation={2} sx={{ position: "absolute", top: -14, left: "50%", transform: "translateX(-50%)", display: "flex", borderRadius: 999, cursor: "default" }}>
                          <IconButton data-step={-1} size="small" disabled={!i} aria-label={`${w.title}: oldinga surish`} onClick={() => step(id, -1)}>
                            <ChevronLeftRounded fontSize="small" />
                          </IconButton>
                          <IconButton data-step={1} size="small" disabled={i === ids.length - 1} aria-label={`${w.title}: keyinga surish`} onClick={() => step(id, 1)}>
                            <ChevronRightRounded fontSize="small" />
                          </IconButton>
                        </Paper>
                        <Tooltip title="Olib tashlash" placement="top">
                          <IconButton
                            data-tool
                            data-x
                            className="tool"
                            aria-label={`${w.title}: olib tashlash`}
                            onClick={() => remove(id)}
                            sx={{ position: "absolute", top: -14, right: { xs: -8, md: -14 }, width: 34, height: 34, borderRadius: "50%", bgcolor: tokens.danger, color: "#fff", border: "2px solid #fff", boxShadow: 2, "&:hover": { bgcolor: "#B91C1C" }, "&.Mui-focusVisible": { outline: `2px solid ${tokens.primary}`, outlineOffset: 2 }, "&::after": { content: '""', position: "absolute", inset: -7 } }}
                          >
                            <CloseRounded sx={{ fontSize: 20 }} />
                          </IconButton>
                        </Tooltip>
                      </>
                    )}
                    {over === id && drag && (
                      <Stack
                        direction="row"
                        alignItems="center"
                        gap={0.75}
                        sx={{ position: "absolute", left: "50%", top: "50%", transform: "translate(-50%,-50%)", px: 1.5, py: 0.75, borderRadius: 999, bgcolor: tokens.primary, color: "#fff", fontWeight: 600, fontSize: "0.85rem", whiteSpace: "nowrap", pointerEvents: "none" }}
                      >
                        {drag.from === "list" ? <AddRounded fontSize="small" /> : <SwapHorizRounded fontSize="small" />}
                        {drag.from === "list" ? "Shu yerga" : "Almashtirish"}
                      </Stack>
                    )}
                  </Box>
                );
              })}
          {edit && (
            <Stack
              data-end
              alignItems="center"
              justifyContent="center"
              sx={{ gridColumn: "span 12", minHeight: 76, borderRadius: 3, border: `2px dashed ${over === END ? tokens.primary : tokens.borderStrong}`, bgcolor: over === END ? tokens.primarySoft : "transparent", color: over === END ? tokens.primaryDark : tokens.muted, fontWeight: 600, textAlign: "center", px: 2 }}
            >
              Vidjetni shu yerga torting
            </Stack>
          )}
          {ready && !edit && !ids.length && (
            <Paper variant="outlined" sx={{ gridColumn: "span 12" }}>
              <EmptyState icon={<WidgetsOutlined />} title="Bosh sahifa bo‘sh" description="Kerakli vidjetlarni o‘zingiz tanlab qo‘ying." action={<Button variant="contained" startIcon={<TuneRounded />} onClick={() => setDraft([])}>Sozlash</Button>} />
            </Paper>
          )}
        </Box>
        {edit && <Shelf widgets={widgets.filter((w) => !ids.includes(w.id))} dragging={drag?.from === "list" ? drag.id : null} onDown={(e, id) => begin(e, { id, from: "list" })} onAdd={(id) => !dropped.current && add(id, END)} />}
      </Box>

      {moving && (
        <Paper ref={ghost} elevation={8} sx={{ position: "fixed", top: 0, left: 0, zIndex: 1400, pointerEvents: "none", display: "flex", alignItems: "center", gap: 1.25, pl: 1, pr: 2, py: 1, borderRadius: 3, maxWidth: 280, border: `1.5px solid ${tokens.primary}` }}>
          <IconTile icon={moving.icon} tint={moving.tint} size={34} />
          <Typography fontWeight={600} noWrap>{moving.title}</Typography>
        </Paper>
      )}
    </Box>
  );
}

/** The list on the right: every widget that is not on the board yet. */
function Shelf({ widgets, dragging, onDown, onAdd }: { widgets: Widget[]; dragging: string | null; onDown: (e: ReactPointerEvent, id: string) => void; onAdd: (id: string) => void }) {
  const [q, setQ] = useState("");
  const plain = (s: string) => s.toLowerCase().replace(/[‘’'`]/g, "");
  const found = widgets.filter((w) => plain(w.title).includes(plain(q.trim())));
  const groups = [...new Set(found.map((w) => w.group))];
  return (
    <Paper
      variant="outlined"
      component="aside"
      aria-label="Vidjetlar ro‘yxati"
      sx={{ order: { xs: 1, md: 2 }, position: { md: "sticky" }, top: 140, maxHeight: { xs: 300, md: "calc(100vh - 160px)" }, display: "flex", flexDirection: "column", overflow: "hidden", userSelect: "none" }}
    >
      <Box sx={{ p: 1.5, borderBottom: `1px solid ${tokens.border}` }}>
        <Typography variant="h6" component="h3" sx={{ mb: 1 }}>Vidjetlar</Typography>
        <SearchField value={q} onChange={setQ} placeholder="Vidjet qidirish" sx={{ minWidth: 0, width: "100%" }} />
      </Box>
      <Box sx={{ overflowY: "auto", p: 1 }}>
        {!found.length && <EmptyState compact title={q ? "Topilmadi" : "Hammasi qo‘yilgan"} />}
        {groups.map((g) => (
          <Box key={g} sx={{ mb: 1 }}>
            <Typography variant="overline" component="h4" color="text.secondary" sx={{ px: 1 }}>{g}</Typography>
            <Stack component="ul" gap={0.5} sx={{ listStyle: "none", m: 0, p: 0 }}>
              {found.filter((w) => w.group === g).map((w) => (
                <li key={w.id}>
                  <ButtonBase
                    onPointerDown={(e) => onDown(e, w.id)}
                    onClick={() => onAdd(w.id)}
                    aria-label={`${w.title}: qo‘yish`}
                    sx={{ width: "100%", minHeight: 48, justifyContent: "flex-start", gap: 1.25, px: 1, py: 0.75, borderRadius: 2, textAlign: "left", cursor: "grab", opacity: dragging === w.id ? 0.4 : 1, "&:hover": { bgcolor: tokens.surface }, "&:hover .plus": { color: tokens.primary }, "&.Mui-focusVisible": { outline: `2px solid ${tokens.primary}`, outlineOffset: -2 } }}
                  >
                    <IconTile icon={w.icon} tint={w.tint} size={32} />
                    <Box sx={{ flex: 1, minWidth: 0 }}>
                      <Typography variant="body2" fontWeight={600} sx={{ lineHeight: 1.25 }}>{w.title}</Typography>
                      {g !== "Tezkor tugmalar" && <Typography variant="caption" color="text.secondary">{SIZE[w.size]}</Typography>}
                    </Box>
                    <AddRounded className="plus" sx={{ fontSize: 20, color: tokens.muted }} />
                  </ButtonBase>
                </li>
              ))}
            </Stack>
          </Box>
        ))}
      </Box>
    </Paper>
  );
}
