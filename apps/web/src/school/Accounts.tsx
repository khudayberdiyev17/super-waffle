import { useEffect, useState } from "react";
import { Alert, Autocomplete, Box, Button, ButtonBase, Chip, IconButton, InputAdornment, ListItemIcon, Menu, MenuItem, Stack, Tab, Tabs, TextField, Tooltip, Typography } from "@mui/material";
import PersonAddAltRounded from "@mui/icons-material/PersonAddAltRounded";
import MoreVertRounded from "@mui/icons-material/MoreVertRounded";
import EditOutlined from "@mui/icons-material/EditOutlined";
import KeyRounded from "@mui/icons-material/KeyRounded";
import BlockRounded from "@mui/icons-material/BlockRounded";
import CheckCircleOutlineRounded from "@mui/icons-material/CheckCircleOutlineRounded";
import LinkRounded from "@mui/icons-material/LinkRounded";
import AutorenewRounded from "@mui/icons-material/AutorenewRounded";
import ContentCopyRounded from "@mui/icons-material/ContentCopyRounded";
import SchoolOutlined from "@mui/icons-material/SchoolOutlined";
import FamilyRestroomRounded from "@mui/icons-material/FamilyRestroomRounded";
import BackpackOutlined from "@mui/icons-material/BackpackOutlined";
import AdminPanelSettingsOutlined from "@mui/icons-material/AdminPanelSettingsOutlined";
import AccountBalanceWalletOutlined from "@mui/icons-material/AccountBalanceWalletOutlined";
import { api, isBoss, post, type User } from "../api";
import { useRoles, type StaffRole } from "./Roles";
import { NameAvatar, PageHeader, StatusPill, uzDate } from "../ui";
import { DataTable, FormDialog, PhoneField, SearchField, SelectField, Toolbar, formatPhone, makePassword, phoneValue, qs, toast, useAction, useDebounced, useLoad } from "../kit";
import { tints, tokens, type Tint } from "../theme";

type Role = "ADMIN" | "TEACHER" | "FINANCE" | "PARENT" | "STUDENT";
type Account = {
  id: string;
  name: string;
  phone: string | null;
  role: Role;
  active: boolean;
  reviewStatus: string;
  createdAt: string;
  studentLinks: { id: string; kind: string; student: { id: string; code: string; fullName: string } }[];
  staffRole: { id: string; name: string } | null;
};
const FULL = "Maktab rahbari (to‘liq huquq)";
/** Role picker for administrator accounts: a staff role, or none for full access. */
function StaffRoleField({ value, onChange, roles }: { value: string; onChange: (v: string) => void; roles: StaffRole[] }) {
  return (
    <SelectField
      label="Rol"
      value={value}
      onChange={onChange}
      empty={FULL}
      options={roles.map((r) => ({ value: r.id, label: r.name }))}
      helperText={value ? "Xodim faqat shu rolda belgilangan bo‘limlarni ko‘radi" : "Barcha bo‘limlar, rollar va xodim akkauntlari ochiq"}
    />
  );
}
type StudentOption = { id: string; code: string; fullName: string; currentClass?: { name: string } | null };
const ROLE: Record<Role, { label: string; many: string; tint: Tint; icon: React.ReactNode; hint: string }> = {
  TEACHER: { label: "O‘qituvchi", many: "O‘qituvchilar", tint: "blue", icon: <SchoolOutlined />, hint: "Jurnal, davomat va o‘z darslari" },
  PARENT: { label: "Ota-ona", many: "Ota-onalar", tint: "green", icon: <FamilyRestroomRounded />, hint: "Farzandining baho, davomat va uy vazifasi" },
  STUDENT: { label: "O‘quvchi", many: "O‘quvchilar", tint: "orange", icon: <BackpackOutlined />, hint: "O‘z baholari, jadvali va uy vazifasi" },
  FINANCE: { label: "Hisobchi", many: "Hisobchilar", tint: "teal", icon: <AccountBalanceWalletOutlined />, hint: "Kassa, to‘lovlar, qarzdorlar va ish haqi" },
  ADMIN: { label: "Administrator", many: "Adminlar", tint: "violet", icon: <AdminPanelSettingsOutlined />, hint: "Ma’muriyat xodimi: ruxsatlar rol bo‘yicha" },
};
const showPhone = (p: string | null) => (p ? formatPhone(p) : "—");

export function AccountsPage({ user }: { user: User }) {
  const boss = isBoss(user);
  const roles = useRoles(boss).data?.items ?? [];
  const mayEdit = (a: Account) => boss || (a.role !== "ADMIN" && a.role !== "FINANCE");
  const [role, setRole] = useState<"" | Role>("");
  const [status, setStatus] = useState<"active" | "inactive" | "pending">("active");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const dq = useDebounced(q);
  useEffect(() => setPage(1), [role, status, dq]);
  const { data, loading, error, reload } = useLoad<{ items: Account[]; total: number; counts: Partial<Record<Role, number>> }>(`admin/users${qs({ role, status, q: dq, page })}`);
  const [create, setCreate] = useState<Role | null>(null);
  const [menu, setMenu] = useState<null | { el: HTMLElement; a: Account }>(null);
  const [edit, setEdit] = useState<Account | null>(null);
  const [pass, setPass] = useState<Account | null>(null);
  const [links, setLinks] = useState<Account | null>(null);
  const [issued, setIssued] = useState<null | { name: string; phone: string; password: string }>(null);
  const act = useAction();
  const counts = data?.counts ?? {};
  const all = Object.values(counts).reduce((n, c) => n + (c ?? 0), 0);
  const toggle = async (a: Account) => {
    setMenu(null);
    if (a.active && !confirm(`${a.name} akkaunti o‘chirilsinmi? U tizimga kira olmaydi.`)) return;
    if (await act.run(() => post(`admin/users/${a.id}/status`, { active: !a.active }), a.active ? "Akkaunt o‘chirildi" : "Akkaunt faollashtirildi")) void reload();
  };
  return (
    <Box>
      <PageHeader
        title="Akkauntlar"
        actions={<Button variant="contained" startIcon={<PersonAddAltRounded />} onClick={() => setCreate("PARENT")}>Akkaunt yaratish</Button>}
      />
      <Tabs value={role} onChange={(_, v) => setRole(v)} sx={{ mb: 2, borderBottom: `1px solid ${tokens.border}` }} variant="scrollable">
        <Tab value="" label={`Hammasi · ${all}`} />
        {(["TEACHER", "PARENT", "STUDENT", "FINANCE", "ADMIN"] as Role[]).map((r) => <Tab key={r} value={r} label={`${ROLE[r].many} · ${counts[r] ?? 0}`} />)}
      </Tabs>
      <Toolbar>
        <SearchField value={q} onChange={setQ} placeholder="Ism, telefon yoki farzand ismi" />
        <Stack direction="row" gap={0.75}>
          {([["active", "Faol"], ["pending", "Tasdiq kutayotgan"], ["inactive", "O‘chirilgan"]] as const).map(([v, l]) => (
            <Chip key={v} label={l} onClick={() => setStatus(v)} color={status === v ? "primary" : "default"} variant={status === v ? "filled" : "outlined"} />
          ))}
        </Stack>
      </Toolbar>
      {act.error && <Alert severity="error" sx={{ mb: 2 }}>{act.error}</Alert>}
      <DataTable
        rows={data?.items}
        loading={loading}
        error={error}
        rowKey={(a) => a.id}
        page={page}
        total={data?.total}
        onPage={setPage}
        empty={status === "pending" ? "Tasdiq kutayotgan akkaunt yo‘q" : "Akkaunt topilmadi"}
        emptyHint={status === "active" ? "“Akkaunt yaratish” tugmasi bilan telefon va parol bering." : undefined}
        columns={[
          { key: "n", label: "Foydalanuvchi", render: (a) => <Stack direction="row" gap={1.25} alignItems="center"><NameAvatar name={a.name} size={32} /><Typography fontWeight={600}>{a.name}</Typography></Stack> },
          { key: "p", label: "Telefon", render: (a) => (a.phone ? <Typography sx={{ fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" }}>{showPhone(a.phone)}</Typography> : <Button size="small" color="warning" onClick={() => setEdit(a)}>Raqam yo‘q — kira olmaydi</Button>) },
          {
            key: "r",
            label: "Rol",
            render: (a) =>
              a.role === "ADMIN" ? (
                <Stack gap={0.25} alignItems="flex-start">
                  <StatusPill label={a.staffRole?.name ?? "Maktab rahbari"} tint={a.staffRole ? "blue" : ROLE.ADMIN.tint} />
                  {!a.staffRole && <Typography variant="caption" color="text.secondary">To‘liq huquq</Typography>}
                </Stack>
              ) : (
                <StatusPill label={ROLE[a.role].label} tint={ROLE[a.role].tint} />
              ),
          },
          {
            key: "s",
            label: "Bog‘langan o‘quvchi",
            render: (a) =>
              a.role === "PARENT" || a.role === "STUDENT" ? (
                a.studentLinks.length ? (
                  <Stack direction="row" gap={0.5} flexWrap="wrap">{a.studentLinks.map((l) => <Chip key={l.id} size="small" label={l.student.fullName} />)}</Stack>
                ) : (
                  <Button size="small" color="warning" startIcon={<LinkRounded />} onClick={() => setLinks(a)}>Bog‘lanmagan</Button>
                )
              ) : (
                <Typography color="text.secondary">—</Typography>
              ),
          },
          { key: "c", label: "Yaratilgan", render: (a) => uzDate(a.createdAt) },
          {
            key: "a",
            label: "",
            align: "right",
            width: 56,
            render: (a) => (
              mayEdit(a) ? <IconButton aria-label={`${a.name} amallari`} onClick={(e) => setMenu({ el: e.currentTarget, a })}><MoreVertRounded /></IconButton> : null
            ),
          },
        ]}
      />
      <Menu anchorEl={menu?.el} open={!!menu} onClose={() => setMenu(null)}>
        <MenuItem onClick={() => { setEdit(menu!.a); setMenu(null); }}><ListItemIcon><EditOutlined fontSize="small" /></ListItemIcon>{menu?.a.role === "ADMIN" && boss && menu.a.id !== user.id ? "Tahrirlash va rol" : "Ism va telefon"}</MenuItem>
        <MenuItem onClick={() => { setPass(menu!.a); setMenu(null); }}><ListItemIcon><KeyRounded fontSize="small" /></ListItemIcon>Yangi parol berish</MenuItem>
        {menu && (menu.a.role === "PARENT" || menu.a.role === "STUDENT") && <MenuItem onClick={() => { setLinks(menu!.a); setMenu(null); }}><ListItemIcon><LinkRounded fontSize="small" /></ListItemIcon>O‘quvchiga bog‘lash</MenuItem>}
        {menu && (menu.a.active && menu.a.reviewStatus === "APPROVED" ? (
          <MenuItem onClick={() => toggle(menu.a)} sx={{ color: tokens.danger }}><ListItemIcon><BlockRounded fontSize="small" sx={{ color: tokens.danger }} /></ListItemIcon>Akkauntni o‘chirish</MenuItem>
        ) : (
          <MenuItem onClick={() => toggle({ ...menu.a, active: false })}><ListItemIcon><CheckCircleOutlineRounded fontSize="small" /></ListItemIcon>{menu.a.active ? "Tasdiqlash" : "Qayta faollashtirish"}</MenuItem>
        ))}
      </Menu>
      <CreateDialog boss={boss} roles={roles} role={create} onClose={() => setCreate(null)} onDone={(c) => { setCreate(null); setIssued(c); void reload(); }} />
      <EditDialog roles={boss ? roles : null} self={user.id} account={edit} onClose={() => setEdit(null)} onDone={() => { setEdit(null); void reload(); }} />
      <PasswordDialog account={pass} onClose={() => setPass(null)} onDone={(c) => { setPass(null); setIssued(c); }} />
      <LinksDialog account={links} onClose={() => setLinks(null)} onDone={() => { setLinks(null); void reload(); }} />
      <IssuedDialog issued={issued} onClose={() => setIssued(null)} />
    </Box>
  );
}

function PasswordInput({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <TextField
      label="Parol"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      required
      autoComplete="off"
      helperText="Kamida 8 belgi. “Yaratish” tugmasi tasodifiy parol beradi."
      slotProps={{
        htmlInput: { minLength: 8, maxLength: 128, style: { fontFamily: "ui-monospace, Consolas, monospace", letterSpacing: "0.04em" } },
        input: { endAdornment: <InputAdornment position="end"><Button size="small" startIcon={<AutorenewRounded />} onClick={() => onChange(makePassword())}>Yaratish</Button></InputAdornment> },
      }}
    />
  );
}

function StudentPicker({ value, onChange, single }: { value: StudentOption[]; onChange: (v: StudentOption[]) => void; single?: boolean }) {
  const [input, setInput] = useState("");
  const [options, setOptions] = useState<StudentOption[]>([]);
  const dq = useDebounced(input);
  useEffect(() => {
    let live = true;
    api(`students${qs({ q: dq, status: "active" })}`).then((r) => live && setOptions(r.items ?? [])).catch(() => live && setOptions([]));
    return () => {
      live = false;
    };
  }, [dq]);
  return (
    <Autocomplete
      multiple
      value={value}
      options={options}
      filterOptions={(x) => x}
      getOptionLabel={(o) => o.fullName}
      isOptionEqualToValue={(a, b) => a.id === b.id}
      onChange={(_, v) => onChange(single ? v.slice(-1) : v)}
      inputValue={input}
      onInputChange={(_, v) => setInput(v)}
      renderOption={(props, o) => (
        <li {...props} key={o.id}>
          <Box>
            <Typography>{o.fullName}</Typography>
            <Typography variant="caption" color="text.secondary">{o.code}{o.currentClass ? ` · ${o.currentClass.name}` : ""}</Typography>
          </Box>
        </li>
      )}
      renderInput={(p) => <TextField {...p} label={single ? "O‘quvchi" : "Farzandlari"} placeholder="Ism bo‘yicha qidiring" helperText={single ? "Akkaunt shu o‘quvchining kabinetini ochadi." : "Ota-ona faqat bog‘langan farzandlarining ma’lumotini ko‘radi."} />}
      noOptionsText="O‘quvchi topilmadi"
    />
  );
}

function CreateDialog({ boss, roles, role: initial, onClose, onDone }: { boss: boolean; roles: StaffRole[]; role: Role | null; onClose: () => void; onDone: (c: { name: string; phone: string; password: string }) => void }) {
  const [role, setRole] = useState<Role>("PARENT");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("+998 ");
  const [password, setPassword] = useState("");
  const [students, setStudents] = useState<StudentOption[]>([]);
  const [staffRole, setStaffRole] = useState("");
  const act = useAction();
  useEffect(() => {
    if (!initial) return;
    setRole(initial);
    // New administrators start limited to the first role; full access is an explicit choice.
    setStaffRole(roles[0]?.id ?? "");
    setName("");
    setPhone("+998 ");
    setPassword(makePassword());
    setStudents([]);
    act.setError("");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initial]);
  const family = role === "PARENT" || role === "STUDENT";
  const submit = async () => {
    const p = phoneValue(phone);
    if (!p) return act.setError("Telefon raqamini to‘liq kiriting");
    if (family && !students.length) return act.setError(role === "STUDENT" ? "O‘quvchini tanlang" : "Kamida bitta farzandni tanlang");
    const r = await act.run(() => post("admin/users", { role, name: name.trim(), phone: p, password, studentIds: family ? students.map((s) => s.id) : undefined, staffRoleId: role === "ADMIN" ? staffRole || null : undefined }), "Akkaunt yaratildi");
    if (r) onDone({ name: name.trim(), phone: p, password });
  };
  return (
    <FormDialog open={!!initial} title="Akkaunt yaratish" maxWidth="sm" onClose={onClose} onSubmit={submit} submitLabel="Yaratish" busy={act.busy} error={act.error}>
      <Box sx={{ display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: 1 }}>
        {(["TEACHER", "PARENT", "STUDENT", "FINANCE", "ADMIN"] as Role[]).filter((r) => boss || (r !== "ADMIN" && r !== "FINANCE")).map((r) => {
          const on = role === r;
          return (
            <ButtonBase
              key={r}
              onClick={() => { setRole(r); setStudents([]); }}
              aria-pressed={on}
              sx={{ justifyContent: "flex-start", textAlign: "left", gap: 1.25, p: 1.5, borderRadius: 2, border: `1.5px solid ${on ? tokens.primary : tokens.border}`, bgcolor: on ? tokens.primarySoft : tokens.card, "&.Mui-focusVisible": { outline: `2px solid ${tokens.primary}` } }}
            >
              <Box sx={{ color: tints[ROLE[r].tint].fg, display: "grid" }}>{ROLE[r].icon}</Box>
              <Box>
                <Typography fontWeight={700} variant="body2">{ROLE[r].label}</Typography>
                <Typography variant="caption" color="text.secondary">{ROLE[r].hint}</Typography>
              </Box>
            </ButtonBase>
          );
        })}
      </Box>
      <TextField label="F.I.Sh." value={name} onChange={(e) => setName(e.target.value)} required autoComplete="off" />
      <PhoneField value={phone} onChange={setPhone} required helperText="Shu raqam bilan tizimga kiradi" />
      <PasswordInput value={password} onChange={setPassword} />
      {family && <StudentPicker value={students} onChange={setStudents} single={role === "STUDENT"} />}
      {role === "ADMIN" && <StaffRoleField value={staffRole} onChange={setStaffRole} roles={roles} />}
    </FormDialog>
  );
}

function EditDialog({ roles, self, account, onClose, onDone }: { roles: StaffRole[] | null; self: string; account: Account | null; onClose: () => void; onDone: () => void }) {
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("+998 ");
  const [staffRole, setStaffRole] = useState("");
  const act = useAction();
  // Only the owner assigns roles, and never to their own account.
  const withRole = !!roles && account?.role === "ADMIN" && account.id !== self;
  useEffect(() => {
    if (!account) return;
    setStaffRole(account.staffRole?.id ?? "");
    setName(account.name);
    setPhone(account.phone ? formatPhone(account.phone) : "+998 ");
    act.setError("");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [account]);
  const submit = async () => {
    const p = phoneValue(phone);
    if (!p) return act.setError("Telefon raqamini to‘liq kiriting");
    if (await act.run(() => post(`admin/users/${account!.id}/update`, { name: name.trim(), phone: p, ...(withRole ? { staffRoleId: staffRole || null } : {}) }), "Saqlandi")) onDone();
  };
  return (
    <FormDialog open={!!account} title="Akkauntni tahrirlash" onClose={onClose} onSubmit={submit} busy={act.busy} error={act.error}>
      <TextField label="F.I.Sh." value={name} onChange={(e) => setName(e.target.value)} required />
      <PhoneField value={phone} onChange={setPhone} required helperText="Raqam o‘zgarsa, foydalanuvchi yangi raqam bilan kiradi" />
      {withRole && <StaffRoleField value={staffRole} onChange={setStaffRole} roles={roles!} />}
    </FormDialog>
  );
}

function PasswordDialog({ account, onClose, onDone }: { account: Account | null; onClose: () => void; onDone: (c: { name: string; phone: string; password: string }) => void }) {
  const [password, setPassword] = useState("");
  const act = useAction();
  useEffect(() => {
    if (account) setPassword(makePassword());
    act.setError("");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [account]);
  const submit = async () => {
    if (await act.run(() => post(`admin/users/${account!.id}/password`, { password }), "Parol yangilandi")) onDone({ name: account!.name, phone: account!.phone ?? "", password });
  };
  return (
    <FormDialog open={!!account} title="Yangi parol berish" subtitle={account?.name} onClose={onClose} onSubmit={submit} submitLabel="Parolni almashtirish" busy={act.busy} error={act.error}>
      <Alert severity="info">Eski parol darhol ishlamay qoladi va foydalanuvchining ochiq seanslari yopiladi.</Alert>
      <PasswordInput value={password} onChange={setPassword} />
    </FormDialog>
  );
}

function LinksDialog({ account, onClose, onDone }: { account: Account | null; onClose: () => void; onDone: () => void }) {
  const [students, setStudents] = useState<StudentOption[]>([]);
  const act = useAction();
  useEffect(() => {
    if (account) setStudents(account.studentLinks.map((l) => l.student));
    act.setError("");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [account]);
  const submit = async () => {
    const before = new Set(account!.studentLinks.map((l) => l.student.id));
    const after = new Set(students.map((s) => s.id));
    const add = [...after].filter((id) => !before.has(id));
    const remove = [...before].filter((id) => !after.has(id));
    if (await act.run(() => post(`admin/users/${account!.id}/students`, { add, remove }), "Bog‘lanishlar saqlandi")) onDone();
  };
  return (
    <FormDialog open={!!account} title="O‘quvchiga bog‘lash" subtitle={account?.name} onClose={onClose} onSubmit={submit} busy={act.busy} error={act.error}>
      <StudentPicker value={students} onChange={setStudents} single={account?.role === "STUDENT"} />
    </FormDialog>
  );
}

/** Shown once after an account or password is issued, so the admin can hand the login over. */
function IssuedDialog({ issued, onClose }: { issued: null | { name: string; phone: string; password: string }; onClose: () => void }) {
  const text = issued ? `EduNIS\nLogin: ${formatPhone(issued.phone)}\nParol: ${issued.password}\nKirish: ${location.origin}/login` : "";
  const copy = async () => {
    await navigator.clipboard.writeText(text);
    toast("Nusxa olindi");
  };
  return (
    <FormDialog open={!!issued} title="Kirish ma’lumotlari" subtitle={issued?.name} onClose={onClose} extraActions={<Button startIcon={<ContentCopyRounded />} onClick={copy}>Nusxa olish</Button>}>
      <Alert severity="warning">Parolni faqat egasiga shaxsan yoki SMS orqali bering. Bu oyna yopilgach parol qayta ko‘rsatilmaydi.</Alert>
      <Box sx={{ p: 2, borderRadius: 2, bgcolor: tokens.surface, fontFamily: "ui-monospace, Consolas, monospace", whiteSpace: "pre-wrap", fontSize: 15 }}>{text}</Box>
      <Tooltip title="Foydalanuvchi kirgach, parolni administrator almashtirishi mumkin"><Typography variant="caption" color="text.secondary">Login — telefon raqam.</Typography></Tooltip>
    </FormDialog>
  );
}
