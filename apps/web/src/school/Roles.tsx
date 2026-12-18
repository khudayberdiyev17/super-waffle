import { useEffect, useMemo, useState } from "react";
import { Link as RouterLink } from "react-router-dom";
import { Alert, Box, Button, Checkbox, Chip, Collapse, IconButton, ListItemIcon, Menu, MenuItem, Skeleton, Stack, TextField, Tooltip, Typography } from "@mui/material";
import AddRounded from "@mui/icons-material/AddRounded";
import MoreVertRounded from "@mui/icons-material/MoreVertRounded";
import EditOutlined from "@mui/icons-material/EditOutlined";
import DeleteOutlineRounded from "@mui/icons-material/DeleteOutlineRounded";
import ContentCopyRounded from "@mui/icons-material/ContentCopyRounded";
import ShieldOutlined from "@mui/icons-material/ShieldOutlined";
import WorkspacePremiumOutlined from "@mui/icons-material/WorkspacePremiumOutlined";
import ExpandMoreRounded from "@mui/icons-material/ExpandMoreRounded";
import LockOutlined from "@mui/icons-material/LockOutlined";
import CheckRounded from "@mui/icons-material/CheckRounded";
import ArrowBackRounded from "@mui/icons-material/ArrowBackRounded";
import { post } from "../api";
import { EmptyState, IconTile, NameAvatar, PageHeader, Section } from "../ui";
import { FormDialog, useAction, useLoad } from "../kit";
import { tokens } from "../theme";

type Action = { key: string; label: string };
type Resource = { key: string; label: string; hint?: string; actions: Action[] };
type Group = { key: string; label: string; resources: Resource[] };
export type StaffRole = {
  id: string;
  name: string;
  description: string | null;
  permissions: string[];
  users: { id: string; name: string; phone: string | null }[];
};
type RolesData = { catalog: Group[]; items: StaffRole[] };

const keysOf = (r: Resource) => r.actions.map((a) => `${r.key}.${a.key}`);
const allKeys = (catalog: Group[]) => catalog.flatMap((g) => g.resources.flatMap(keysOf));

/** Short human summary of what a role opens, by module. */
function summary(catalog: Group[], perms: string[]) {
  const set = new Set(perms);
  return catalog.flatMap((g) => g.resources.filter((r) => keysOf(r).some((k) => set.has(k))).map((r) => r.label));
}

export function RolesPage() {
  const { data, loading, error, reload } = useLoad<RolesData>("roles");
  const [dialog, setDialog] = useState<null | { role?: StaffRole; copy?: boolean }>(null);
  const [menu, setMenu] = useState<null | { el: HTMLElement; r: StaffRole }>(null);
  const act = useAction();
  const remove = async (r: StaffRole) => {
    setMenu(null);
    if (!confirm(`“${r.name}” roli o‘chirilsinmi?`)) return;
    if (await act.run(() => post(`roles/${r.id}/delete`, {}), "Rol o‘chirildi")) void reload();
  };
  return (
    <Box>
      <PageHeader
        title="Rollar"
        actions={<Button variant="contained" startIcon={<AddRounded />} onClick={() => setDialog({})} disabled={!data}>Rol qo‘shish</Button>}
      />
      {(error || act.error) && <Alert severity="error" sx={{ mb: 2 }}>{error || act.error}</Alert>}
      <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", md: "repeat(2, minmax(0,1fr))", xl: "repeat(3, minmax(0,1fr))" }, gap: 2 }}>
        <OwnerCard />
        {loading && !data && [0, 1].map((i) => <Skeleton key={i} variant="rounded" height={188} />)}
        {data?.items.map((r) => (
          <RoleCard key={r.id} role={r} catalog={data.catalog} onEdit={() => setDialog({ role: r })} onMenu={(el) => setMenu({ el, r })} />
        ))}
      </Box>
      {data && !data.items.length && (
        <Section sx={{ mt: 2 }}>
          <EmptyState
            title="Hali rol yo‘q"
            description="Masalan: “Hisobchi”, “O‘quv ishlari bo‘yicha direktor o‘rinbosari” yoki “Kotib”. Har biriga kerakli bo‘limlarni belgilang."
            action={<Button variant="outlined" startIcon={<AddRounded />} onClick={() => setDialog({})}>Birinchi rolni yaratish</Button>}
          />
        </Section>
      )}
      <Menu anchorEl={menu?.el} open={!!menu} onClose={() => setMenu(null)}>
        <MenuItem onClick={() => { setDialog({ role: menu!.r }); setMenu(null); }}><ListItemIcon><EditOutlined fontSize="small" /></ListItemIcon>Tahrirlash</MenuItem>
        <MenuItem onClick={() => { setDialog({ role: menu!.r, copy: true }); setMenu(null); }}><ListItemIcon><ContentCopyRounded fontSize="small" /></ListItemIcon>Nusxa olish</MenuItem>
        <MenuItem onClick={() => remove(menu!.r)} sx={{ color: tokens.danger }}><ListItemIcon><DeleteOutlineRounded fontSize="small" sx={{ color: tokens.danger }} /></ListItemIcon>O‘chirish</MenuItem>
      </Menu>
      {data && <RoleDialog state={dialog} catalog={data.catalog} onClose={() => setDialog(null)} onDone={() => { setDialog(null); void reload(); }} />}
    </Box>
  );
}

function OwnerCard() {
  return (
    <Section sx={{ height: "100%", bgcolor: tokens.surface }}>
      <Stack direction="row" gap={1.5} alignItems="flex-start">
        <IconTile icon={<WorkspacePremiumOutlined />} tint="violet" />
        <Box sx={{ minWidth: 0 }}>
          <Typography variant="h6" component="h2">Maktab rahbari</Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
            Rol biriktirilmagan administrator. Barcha bo‘limlarga to‘liq kiradi, rollar va xodim akkauntlarini faqat u boshqaradi.
          </Typography>
          <Chip size="small" icon={<LockOutlined />} label="Tizim roli · o‘zgarmaydi" sx={{ mt: 1.5 }} />
        </Box>
      </Stack>
    </Section>
  );
}

function RoleCard({ role, catalog, onEdit, onMenu }: { role: StaffRole; catalog: Group[]; onEdit: () => void; onMenu: (el: HTMLElement) => void }) {
  const mods = summary(catalog, role.permissions);
  const total = allKeys(catalog).length;
  return (
    <Section sx={{ height: "100%" }}>
      <Stack gap={1.5}>
        <Stack direction="row" gap={1.5} alignItems="flex-start">
          <IconTile icon={<ShieldOutlined />} tint="blue" />
          <Box sx={{ minWidth: 0, flex: 1 }}>
            <Typography variant="h6" component="h2" noWrap title={role.name}>{role.name}</Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mt: 0.25, display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" }}>
              {role.description || "Izoh yo‘q"}
            </Typography>
          </Box>
          <IconButton aria-label={`${role.name} amallari`} onClick={(e) => onMenu(e.currentTarget)} sx={{ mt: -0.5, mr: -1 }}><MoreVertRounded /></IconButton>
        </Stack>
        <Box>
          <Typography variant="caption" color="text.secondary">Ochiq bo‘limlar · {role.permissions.length}/{total} ruxsat</Typography>
          <Stack direction="row" gap={0.5} flexWrap="wrap" sx={{ mt: 0.5 }}>
            {mods.slice(0, 6).map((m) => <Chip key={m} size="small" label={m} variant="outlined" />)}
            {mods.length > 6 && <Chip size="small" label={`+${mods.length - 6}`} />}
          </Stack>
        </Box>
        <Stack direction="row" alignItems="center" justifyContent="space-between" sx={{ pt: 1.5, borderTop: `1px solid ${tokens.border}` }}>
          {role.users.length ? (
            <Tooltip title={role.users.map((u) => u.name).join(", ")}>
              <Stack direction="row" alignItems="center" gap={1}>
                <Stack direction="row" sx={{ "& > *:not(:first-of-type)": { ml: -1 } }}>
                  {role.users.slice(0, 4).map((u) => <Box key={u.id} sx={{ borderRadius: "50%", border: `2px solid ${tokens.card}` }}><NameAvatar name={u.name} size={26} /></Box>)}
                </Stack>
                <Typography variant="body2" color="text.secondary">{role.users.length} ta xodim</Typography>
              </Stack>
            </Tooltip>
          ) : (
            <Typography variant="body2" color="text.secondary">Xodim biriktirilmagan</Typography>
          )}
          <Button size="small" onClick={onEdit}>Ruxsatlar</Button>
        </Stack>
      </Stack>
    </Section>
  );
}

function RoleDialog({ state, catalog, onClose, onDone }: { state: null | { role?: StaffRole; copy?: boolean }; catalog: Group[]; onClose: () => void; onDone: () => void }) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [perms, setPerms] = useState<Set<string>>(new Set());
  const act = useAction();
  const editing = state?.role && !state.copy ? state.role : null;
  useEffect(() => {
    if (!state) return;
    setName(state.role ? (state.copy ? `${state.role.name} (nusxa)` : state.role.name) : "");
    setDescription(state.role?.description ?? "");
    setPerms(new Set(state.role?.permissions ?? []));
    act.setError("");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);
  const all = useMemo(() => allKeys(catalog), [catalog]);
  const submit = async () => {
    if (!perms.size) return act.setError("Kamida bitta ruxsat belgilang");
    const body = { name: name.trim(), description: description.trim() || null, permissions: [...perms] };
    const ok = await act.run(() => (editing ? post(`roles/${editing.id}/update`, body) : post("roles", body)), editing ? "Rol saqlandi" : "Rol yaratildi");
    if (ok) onDone();
  };
  const setMany = (keys: string[], on: boolean) =>
    setPerms((s) => {
      const n = new Set(s);
      keys.forEach((k) => (on ? n.add(k) : n.delete(k)));
      return n;
    });
  /** Any action implies seeing the page, so ticking one adds "view"; clearing "view" clears the resource. */
  const toggle = (r: Resource, a: Action) =>
    setPerms((s) => {
      const n = new Set(s),
        k = `${r.key}.${a.key}`,
        view = `${r.key}.view`;
      if (n.has(k)) {
        if (a.key === "view") keysOf(r).forEach((x) => n.delete(x));
        else n.delete(k);
      } else {
        n.add(k);
        if (r.actions.some((x) => x.key === "view")) n.add(view);
      }
      return n;
    });
  const everything = perms.size === all.length;
  return (
    <FormDialog
      open={!!state}
      title={editing ? "Rolni tahrirlash" : "Yangi rol"}
      subtitle={editing && editing.users.length ? `O‘zgarish ${editing.users.length} ta xodimga darhol ta’sir qiladi` : undefined}
      maxWidth="md"
      onClose={onClose}
      onSubmit={submit}
      submitLabel={editing ? "Saqlash" : "Yaratish"}
      busy={act.busy}
      error={act.error}
    >
      <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", sm: "minmax(0,1fr) minmax(0,1.4fr)" }, gap: 2 }}>
        <TextField label="Rol nomi" value={name} onChange={(e) => setName(e.target.value)} required autoFocus slotProps={{ htmlInput: { maxLength: 60 } }} placeholder="Masalan: Kotib" />
        <TextField label="Izoh" value={description} onChange={(e) => setDescription(e.target.value)} slotProps={{ htmlInput: { maxLength: 300 } }} placeholder="Bu rol nima uchun kerak" />
      </Box>
      <Stack direction="row" alignItems="center" justifyContent="space-between" sx={{ px: 1.5, py: 1, borderRadius: 2, bgcolor: tokens.surface }}>
        <Stack direction="row" alignItems="center" component="label" sx={{ cursor: "pointer" }}>
          <Checkbox checked={everything} indeterminate={!!perms.size && !everything} onChange={() => setMany(all, !everything)} />
          <Typography fontWeight={600}>Barcha ruxsatlar</Typography>
        </Stack>
        <Typography variant="body2" color="text.secondary" sx={{ fontVariantNumeric: "tabular-nums" }}>{perms.size} / {all.length} tanlandi</Typography>
      </Stack>
      <Stack gap={1.25}>
        {catalog.map((g) => (
          <PermissionGroup key={g.key} group={g} perms={perms} onAll={setMany} onToggle={toggle} />
        ))}
      </Stack>
    </FormDialog>
  );
}

function PermissionGroup({ group, perms, onAll, onToggle }: { group: Group; perms: Set<string>; onAll: (keys: string[], on: boolean) => void; onToggle: (r: Resource, a: Action) => void }) {
  const [open, setOpen] = useState(true);
  const keys = group.resources.flatMap(keysOf);
  const on = keys.filter((k) => perms.has(k)).length;
  return (
    <Box sx={{ border: `1px solid ${tokens.border}`, borderRadius: 2, overflow: "hidden" }}>
      <Stack direction="row" alignItems="center" sx={{ pl: 0.5, pr: 1, py: 0.25, bgcolor: tokens.card }}>
        <Checkbox
          checked={on === keys.length}
          indeterminate={on > 0 && on < keys.length}
          onChange={() => onAll(keys, on !== keys.length)}
          slotProps={{ input: { "aria-label": `${group.label}: hammasi` } }}
        />
        <Typography fontWeight={700} sx={{ flex: 1 }}>{group.label}</Typography>
        <Typography variant="caption" color="text.secondary" sx={{ mr: 1, fontVariantNumeric: "tabular-nums" }}>{on}/{keys.length}</Typography>
        <IconButton size="small" aria-label={open ? "Yig‘ish" : "Yoyish"} aria-expanded={open} onClick={() => setOpen(!open)}>
          <ExpandMoreRounded sx={{ transform: open ? "rotate(180deg)" : "none", transition: "transform 160ms" }} />
        </IconButton>
      </Stack>
      <Collapse in={open}>
        {group.resources.map((r) => (
          <Stack
            key={r.key}
            direction={{ xs: "column", sm: "row" }}
            alignItems={{ xs: "flex-start", sm: "center" }}
            gap={{ xs: 0.5, sm: 2 }}
            sx={{ px: 2, py: 1, borderTop: `1px solid ${tokens.border}`, "&:hover": { bgcolor: tokens.surface } }}
          >
            <Box sx={{ flex: 1, minWidth: 0, pl: { sm: 4.5 } }}>
              <Typography variant="body2" fontWeight={600}>{r.label}</Typography>
              {r.hint && <Typography variant="caption" color="text.secondary">{r.hint}</Typography>}
            </Box>
            <Stack direction="row" gap={0.5} flexWrap="wrap">
              {r.actions.map((a) => {
                const k = `${r.key}.${a.key}`,
                  checked = perms.has(k);
                return (
                  <Chip
                    key={a.key}
                    label={a.label}
                    clickable
                    onClick={() => onToggle(r, a)}
                    icon={checked ? <CheckRounded /> : undefined}
                    variant="outlined"
                    role="checkbox"
                    aria-checked={checked}
                    aria-label={`${r.label}: ${a.label}`}
                    sx={{
                      minWidth: 104,
                      fontWeight: checked ? 600 : 500,
                      ...(checked
                        ? { bgcolor: tokens.primary, borderColor: tokens.primary, color: "#fff", "& .MuiChip-icon": { color: "#fff" }, "&.MuiChip-clickable:hover, &.Mui-focusVisible": { bgcolor: tokens.primaryDark } }
                        : { color: tokens.muted }),
                    }}
                  />
                );
              })}
            </Stack>
          </Stack>
        ))}
      </Collapse>
    </Box>
  );
}

/** Shown when a role-limited staff member opens a page their role does not include. */
export function NoAccess() {
  return (
    <Section>
      <Stack alignItems="center" textAlign="center" sx={{ py: { xs: 5, md: 8 }, px: 2 }}>
        <IconTile icon={<LockOutlined />} tint="orange" size={56} />
        <Typography variant="h4" component="h1" sx={{ mt: 2.5 }}>Bu bo‘lim sizga ochilmagan</Typography>
        <Typography color="text.secondary" sx={{ mt: 1, maxWidth: 440 }}>
          Rolingizda bu bo‘lim uchun ruxsat yo‘q. Kerak bo‘lsa, maktab rahbaridan rolingizga qo‘shishni so‘rang.
        </Typography>
        <Button variant="contained" component={RouterLink} to="/portal" startIcon={<ArrowBackRounded />} sx={{ mt: 3 }}>Bosh sahifaga</Button>
      </Stack>
    </Section>
  );
}

export function useRoles(enabled: boolean) {
  return useLoad<RolesData>(enabled ? "roles" : null);
}
