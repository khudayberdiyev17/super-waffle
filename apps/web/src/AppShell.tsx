import { WeatherChip } from "./Weather";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link as RouterLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import {
  Box,
  ButtonBase,
  Collapse,
  Divider,
  Drawer,
  IconButton,
  InputBase,
  ListItemIcon,
  Menu,
  MenuItem,
  Stack,
  Tooltip,
  Typography,
  useMediaQuery,
} from "@mui/material";
import MenuRounded from "@mui/icons-material/MenuRounded";
import ExpandMoreRounded from "@mui/icons-material/ExpandMoreRounded";
import SearchRounded from "@mui/icons-material/SearchRounded";
import LogoutRounded from "@mui/icons-material/LogoutRounded";
import UnfoldMoreRounded from "@mui/icons-material/UnfoldMoreRounded";
import ChevronRightRounded from "@mui/icons-material/ChevronRightRounded";
import CalendarTodayOutlined from "@mui/icons-material/CalendarTodayOutlined";
import { api, type User } from "./api";
import { findNav, navFor, type NavItem } from "./nav";
import { theme, tokens } from "./theme";
import { NameAvatar, uzDate } from "./ui";
import { Toaster } from "./kit";
import { CoinChip } from "./school/Coins";

const SIDEBAR = 264;
const roleLabel: Record<string, string> = {
  ADMIN: "Administrator",
  TEACHER: "O‘qituvchi",
  FINANCE: "Hisobchi",
  PARENT: "Ota-ona",
  STUDENT: "O‘quvchi",
};

/**
 * EduNIS brand. On light backgrounds the full wordmark image is used; on the dark sidebar and the
 * login hero (light = true) the mark sits beside white lettering, because the wordmark's "Edu" is navy.
 */
export function Logo({ light = false, size = 22 }: { light?: boolean; size?: number }) {
  if (!light) return <Box component="img" src="/edunis-logo.png" alt="EduNIS — NIS AI maktabi" sx={{ height: size * 1.9, width: "auto", display: "block" }} />;
  return (
    <Stack direction="row" alignItems="center" gap={1.25}>
      <Box component="img" src="/edunis-mark.png" alt="" aria-hidden sx={{ width: size + 14, height: size + 14, borderRadius: 2, display: "block" }} />
      <Box>
        <Typography sx={{ fontFamily: tokens.heading, fontWeight: 750, fontSize: size * 0.95, letterSpacing: "-0.02em", lineHeight: 1.05, color: "#fff" }}>
          Edu<Box component="span" sx={{ color: "#60A5FA" }}>NIS</Box>
        </Typography>
        <Typography sx={{ fontSize: Math.max(9, size * 0.38), fontWeight: 700, letterSpacing: "0.18em", color: "rgba(255,255,255,.6)", lineHeight: 1.4 }}>NIS AI MAKTABI</Typography>
      </Box>
    </Stack>
  );
}

const today = () => uzDate(new Date(), { weekday: true });

function SoonDot() {
  return (
    <Box
      component="span"
      sx={{
        ml: "auto",
        fontSize: "0.65rem",
        fontWeight: 700,
        letterSpacing: "0.04em",
        px: 0.75,
        py: 0.1,
        borderRadius: 1,
        color: "#7C8BA5",
        border: "1px solid #26324A",
        textTransform: "uppercase",
        flexShrink: 0,
      }}
    >
      Tez kunda
    </Box>
  );
}

const rowSx = (active: boolean) => ({
  width: "100%",
  justifyContent: "flex-start",
  gap: 1.5,
  px: 1.5,
  py: 0.9,
  minHeight: 40,
  borderRadius: 2,
  fontSize: "0.9rem",
  fontWeight: active ? 600 : 500,
  color: active ? "#fff" : tokens.sidebarText,
  bgcolor: active ? tokens.sidebarActive : "transparent",
  position: "relative" as const,
  transition: `background-color 150ms ${tokens.ease}, color 150ms ${tokens.ease}`,
  "&:hover": { bgcolor: active ? tokens.sidebarActive : tokens.sidebarHover, color: tokens.sidebarTextStrong },
  "&.Mui-focusVisible": { outline: "2px solid #60A5FA", outlineOffset: -2 },
  "& .nav-icon": { display: "flex", color: active ? "#93C5FD" : "#7C8BA5", "& svg": { fontSize: 20 } },
  ...(active && {
    "&::before": {
      content: '""',
      position: "absolute",
      left: -12,
      top: 8,
      bottom: 8,
      width: 3,
      borderRadius: "0 3px 3px 0",
      bgcolor: "#60A5FA",
    },
  }),
});

function NavTree({ items, filter, onNavigate }: { items: NavItem[]; filter: string; onNavigate: () => void }) {
  const { pathname } = useLocation();
  const activeGroup = items.find((i) => i.children?.some((c) => c.to === pathname))?.label;
  const [open, setOpen] = useState<Record<string, boolean>>(() => (activeGroup ? { [activeGroup]: true } : {}));
  useEffect(() => {
    if (activeGroup) setOpen((o) => ({ ...o, [activeGroup]: true }));
  }, [activeGroup]);

  const q = filter.trim().toLowerCase();
  const visible = items
    .map((item) => {
      if (!q) return item;
      const hit = item.label.toLowerCase().includes(q);
      const kids = item.children?.filter((c) => c.label.toLowerCase().includes(q));
      if (hit) return item;
      if (kids?.length) return { ...item, children: kids };
      return null;
    })
    .filter(Boolean) as NavItem[];

  return (
    <Stack component="ul" gap={0.25} sx={{ listStyle: "none", m: 0, p: 0 }}>
      {visible.map((item) => {
        if (!item.children) {
          const active = pathname === item.to;
          return (
            <li key={item.label}>
              <ButtonBase
                component={RouterLink}
                to={item.to!}
                onClick={onNavigate}
                aria-current={active ? "page" : undefined}
                sx={rowSx(active)}
              >
                <span className="nav-icon">{item.icon}</span>
                <span>{item.label}</span>
                {item.soon && <SoonDot />}
              </ButtonBase>
            </li>
          );
        }
        const expanded = !!q || !!open[item.label];
        const groupActive = item.children.some((c) => c.to === pathname);
        const id = "nav-" + item.label.replace(/\W+/g, "-");
        let lastGroup: string | undefined;
        return (
          <li key={item.label}>
            <ButtonBase
              onClick={() => setOpen((o) => ({ ...o, [item.label]: !o[item.label] }))}
              aria-expanded={expanded}
              aria-controls={id}
              sx={{ ...rowSx(false), ...(groupActive && { color: tokens.sidebarTextStrong }) }}
            >
              <span className="nav-icon">{item.icon}</span>
              <span>{item.label}</span>
              <ExpandMoreRounded
                sx={{
                  ml: "auto",
                  fontSize: 18,
                  color: "#5B6B85",
                  transform: expanded ? "rotate(180deg)" : "none",
                  transition: `transform 200ms ${tokens.ease}`,
                }}
              />
            </ButtonBase>
            <Collapse in={expanded} timeout={180}>
              <Box
                component="ul"
                id={id}
                sx={{ listStyle: "none", m: 0, p: 0, pl: 2.25, ml: 2.1, my: 0.5, borderLeft: "1px solid #1F2A40" }}
              >
                {item.children.map((leaf) => {
                  const active = pathname === leaf.to;
                  const header = leaf.group && leaf.group !== lastGroup ? leaf.group : null;
                  lastGroup = leaf.group;
                  return (
                    <li key={leaf.to}>
                      {header && (
                        <Typography
                          component="p"
                          sx={{ fontSize: "0.68rem", fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase", color: "#7DA6FF", px: 1.5, pt: 1.25, pb: 0.5 }}
                        >
                          {header}
                        </Typography>
                      )}
                      <ButtonBase
                        component={RouterLink}
                        to={leaf.to}
                        onClick={onNavigate}
                        aria-current={active ? "page" : undefined}
                        sx={{ ...rowSx(active), minHeight: 36, py: 0.6, fontSize: "0.86rem", "&::before": undefined }}
                      >
                        <Box component="span" sx={{ flex: 1, minWidth: 0, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", textAlign: "left" }}>
                          {leaf.label}
                        </Box>
                        {leaf.soon && (
                          <Tooltip title="Tez kunda" placement="right">
                            <Box component="span" aria-label="tez kunda" sx={{ width: 6, height: 6, borderRadius: "50%", bgcolor: "#3B4A66", flexShrink: 0 }} />
                          </Tooltip>
                        )}
                      </ButtonBase>
                    </li>
                  );
                })}
              </Box>
            </Collapse>
          </li>
        );
      })}
      {!visible.length && (
        <Typography variant="body2" sx={{ color: tokens.sidebarText, px: 1.5, py: 2 }}>
          “{filter}” bo‘yicha bo‘lim topilmadi.
        </Typography>
      )}
    </Stack>
  );
}

function Sidebar({ user, onLogout, onNavigate }: { user: User; onLogout: () => void; onNavigate: () => void }) {
  const items = navFor(user);
  const [filter, setFilter] = useState("");
  const [menu, setMenu] = useState<HTMLElement | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        searchRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <Box
      component="nav"
      aria-label="Asosiy menyu"
      sx={{ width: SIDEBAR, height: "100%", bgcolor: tokens.sidebar, display: "flex", flexDirection: "column", color: tokens.sidebarText }}
    >
      <Box sx={{ px: 2.5, pt: 2.5, pb: 2 }}>
        <Logo light />
      </Box>
      <Box sx={{ px: 2, pb: 1.5 }}>
        <Box
          component="label"
          sx={{
            display: "flex",
            alignItems: "center",
            gap: 1,
            px: 1.25,
            height: 38,
            borderRadius: 2,
            bgcolor: "#121B2C",
            border: "1px solid #1F2A40",
            "&:focus-within": { borderColor: "#3B82F6" },
          }}
        >
          <SearchRounded sx={{ fontSize: 18, color: "#64748B" }} />
          <InputBase
            inputRef={searchRef}
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            onKeyDown={(e) => e.key === "Escape" && setFilter("")}
            placeholder="Tezkor qidiruv"
            inputProps={{ "aria-label": "Menyudan qidirish" }}
            sx={{ flex: 1, color: tokens.sidebarTextStrong, fontSize: "0.88rem", "& input::placeholder": { color: "#64748B", opacity: 1 } }}
          />
          <Box component="kbd" sx={{ fontFamily: "inherit", fontSize: "0.68rem", color: "#64748B", border: "1px solid #26324A", borderRadius: 1, px: 0.6 }}>
            Ctrl K
          </Box>
        </Box>
      </Box>
      <Box
        sx={{
          flex: 1,
          overflowY: "auto",
          px: 1.5,
          pb: 2,
          scrollbarWidth: "thin",
          scrollbarColor: "#26324A transparent",
        }}
      >
        <NavTree items={items} filter={filter} onNavigate={onNavigate} />
      </Box>
      <Divider sx={{ borderColor: "#1A2438" }} />
      <ButtonBase
        onClick={(e) => setMenu(e.currentTarget)}
        aria-haspopup="menu"
        aria-label="Profil menyusi"
        sx={{
          m: 1.5,
          p: 1,
          gap: 1.25,
          borderRadius: 2,
          justifyContent: "flex-start",
          textAlign: "left",
          "&:hover": { bgcolor: tokens.sidebarHover },
          "&.Mui-focusVisible": { outline: "2px solid #60A5FA" },
        }}
      >
        <NameAvatar name={user.name} size={34} />
        <Box sx={{ minWidth: 0, flex: 1 }}>
          <Typography noWrap sx={{ fontSize: "0.88rem", fontWeight: 600, color: tokens.sidebarTextStrong }}>
            {user.name}
          </Typography>
          <Typography noWrap sx={{ fontSize: "0.75rem", color: "#64748B" }}>
            {user.staffRole?.name ?? roleLabel[user.role] ?? user.role}
          </Typography>
        </Box>
        <UnfoldMoreRounded sx={{ fontSize: 18, color: "#64748B" }} />
      </ButtonBase>
      <Menu
        anchorEl={menu}
        open={!!menu}
        onClose={() => setMenu(null)}
        anchorOrigin={{ vertical: "top", horizontal: "left" }}
        transformOrigin={{ vertical: "bottom", horizontal: "left" }}
      >
        <Box sx={{ px: 2, py: 1, minWidth: 220 }}>
          <Typography variant="subtitle2">{user.name}</Typography>
          <Typography variant="body2" color="text.secondary" noWrap>
            {user.phone ?? user.email}
          </Typography>
        </Box>
        <Divider />
        <MenuItem
          onClick={() => {
            setMenu(null);
            onLogout();
          }}
        >
          <ListItemIcon>
            <LogoutRounded fontSize="small" />
          </ListItemIcon>
          Chiqish
        </MenuItem>
      </Menu>
    </Box>
  );
}

export function useLogout(onLogout: () => void, to = "/staff/login") {
  const navigate = useNavigate();
  return async () => {
    try {
      await api("auth/logout", { method: "POST" });
    } finally {
      onLogout();
      navigate(to, { replace: true });
    }
  };
}

export function AppShell({ user, onLogout }: { user: User; onLogout: () => void }) {
  const desktop = useMediaQuery(theme.breakpoints.up("lg"));
  const [mobileOpen, setMobileOpen] = useState(false);
  const { pathname } = useLocation();
  const logout = useLogout(onLogout);
  const crumbs = useMemo(() => {
    const hit = findNav(navFor(user), pathname);
    if (!hit) return ["Bosh sahifa"];
    return hit.leaf ? [hit.item.label, hit.leaf.label] : [hit.item.label];
  }, [pathname, user]);
  useEffect(() => {
    document.title = `${crumbs[crumbs.length - 1]} · EduNIS`;
    window.scrollTo(0, 0);
  }, [crumbs]);

  const sidebar = <Sidebar user={user} onLogout={logout} onNavigate={() => setMobileOpen(false)} />;

  return (
    <Box sx={{ display: "flex", minHeight: "100vh" }}>
      <Box
        component="a"
        href="#main"
        sx={{
          position: "absolute",
          left: 8,
          top: -48,
          zIndex: 2000,
          bgcolor: tokens.fg,
          color: "#fff",
          px: 2,
          py: 1,
          borderRadius: 1,
          "&:focus": { top: 8 },
        }}
      >
        Asosiy kontentga o‘tish
      </Box>
      {desktop ? (
        <Box sx={{ width: SIDEBAR, flexShrink: 0 }}>
          <Box sx={{ position: "fixed", inset: "0 auto 0 0", width: SIDEBAR }}>{sidebar}</Box>
        </Box>
      ) : (
        <Drawer open={mobileOpen} onClose={() => setMobileOpen(false)} PaperProps={{ sx: { border: 0 } }}>
          {sidebar}
        </Drawer>
      )}
      <Box sx={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column" }}>
        <Box
          component="header"
          sx={{
            position: "sticky",
            top: 0,
            zIndex: 10,
            height: 60,
            display: "flex",
            alignItems: "center",
            gap: 1.5,
            px: { xs: 2, md: 4 },
            bgcolor: "rgba(246,248,251,.85)",
            backdropFilter: "saturate(180%) blur(8px)",
            borderBottom: `1px solid ${tokens.border}`,
          }}
        >
          {!desktop && (
            <IconButton aria-label="Menyuni ochish" onClick={() => setMobileOpen(true)} edge="start">
              <MenuRounded />
            </IconButton>
          )}
          <Stack component="ol" direction="row" alignItems="center" gap={0.5} sx={{ listStyle: "none", m: 0, p: 0, minWidth: 0 }} aria-label="Joylashuv">
            {crumbs.map((c, i) => (
              <Stack key={c} component="li" direction="row" alignItems="center" gap={0.5} sx={{ minWidth: 0 }}>
                {i > 0 && <ChevronRightRounded sx={{ fontSize: 18, color: tokens.borderStrong }} />}
                <Typography
                  noWrap
                  aria-current={i === crumbs.length - 1 ? "page" : undefined}
                  sx={{ fontSize: "0.9rem", fontWeight: i === crumbs.length - 1 ? 600 : 500, color: i === crumbs.length - 1 ? tokens.fg : tokens.muted }}
                >
                  {c}
                </Typography>
              </Stack>
            ))}
          </Stack>
          <Box sx={{ flex: 1 }} />
          {user.role === "STUDENT" && <CoinChip />}
          <WeatherChip />
          <Tooltip title="Bugungi sana (Toshkent)">
            <Stack
              direction="row"
              alignItems="center"
              gap={1}
              sx={{ display: { xs: "none", sm: "flex" }, px: 1.5, height: 34, borderRadius: 2, border: `1px solid ${tokens.border}`, bgcolor: tokens.card, color: tokens.fgSoft, fontSize: "0.85rem", fontWeight: 500 }}
            >
              <CalendarTodayOutlined sx={{ fontSize: 16, color: tokens.muted }} />
              {today()}
            </Stack>
          </Tooltip>
        </Box>
        <Box component="main" id="main" tabIndex={-1} sx={{ flex: 1, px: { xs: 2, md: 4 }, py: { xs: 3, md: 4 }, maxWidth: 1480, width: "100%", mx: "auto", outline: "none" }}>
          <Outlet />
          <Toaster />
        </Box>
      </Box>
    </Box>
  );
}
