import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { Animated, Dimensions, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { router, usePathname, type Href } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Constants from "expo-constants";
import { isFamily, useAuth } from "../lib/auth";
import { formatPhone, initials } from "../lib/format";
import { c, radius } from "../lib/theme";

type IconName = keyof typeof Ionicons.glyphMap;

/* ───── Drawer (side menu) ───── */
const DrawerCtx = createContext<{ open: () => void }>({ open: () => undefined });
export const useDrawer = () => useContext(DrawerCtx);

/** Main sections, in the order of the side menu. */
type Section = { href: string; label: string; icon: IconName; only?: "PARENT" | "STUDENT" };
/** Family home; typed routes list it only as "/family/index", but the URL is "/family". */
export const FAMILY_HOME = "/family" as Href;
export const SECTIONS: Section[] = [
  { href: "/", label: "Asosiy", icon: "home" },
  { href: "/journal", label: "Jurnal", icon: "book" },
  { href: "/seasonal", label: "Mavsumiy baholash", icon: "ribbon" },
  { href: "/performance", label: "O'zlashtirish", icon: "trending-up" },
  { href: "/debt", label: "Mavzusi yozilmagan", icon: "alert-circle" },
  { href: "/stats", label: "Davomat statistikasi", icon: "bar-chart" },
  { href: "/tasks", label: "Topshiriqlar", icon: "checkmark-done-circle" },
  { href: "/coins", label: "Coin berish", icon: "star" },
  { href: "/profile", label: "Profil", icon: "person-circle" },
];

/** Parent and student cabinet sections; payments are a parent's matter only. */
export const FAMILY_SECTIONS: Section[] = [
  { href: "/family", label: "Asosiy", icon: "home" },
  { href: "/family/coins", label: "Coinlar va sovg'alar", icon: "gift" },
  { href: "/family/auction", label: "NIS auksion", icon: "hammer" },
  { href: "/family/game", label: "NIS GAME", icon: "game-controller", only: "STUDENT" },
  { href: "/family/diary", label: "Kundalik", icon: "book" },
  { href: "/family/marks", label: "Baholar", icon: "star" },
  { href: "/family/attendance", label: "Davomat", icon: "calendar" },
  { href: "/family/timetable", label: "Dars jadvali", icon: "time" },
  { href: "/family/tasks", label: "Topshiriqlar", icon: "checkmark-done-circle" },
  { href: "/family/payments", label: "To'lovlar", icon: "wallet", only: "PARENT" },
  { href: "/family/profile", label: "Profil", icon: "person-circle" },
];

/** Home screen of the signed-in role, used when "back" has nowhere to go. */
export const homeOf = (role?: string | null): Href => (isFamily(role) ? FAMILY_HOME : "/");

const WIDTH = Math.min(320, Dimensions.get("window").width * 0.82);

export function DrawerProvider({ children }: { children: ReactNode }) {
  const [visible, setVisible] = useState(false);
  const x = useRef(new Animated.Value(-WIDTH)).current;
  const insets = useSafeAreaInsets();
  const path = usePathname();
  const { user, server, signOut } = useAuth();

  useEffect(() => {
    if (visible) Animated.timing(x, { toValue: 0, duration: 220, useNativeDriver: true }).start();
  }, [visible, x]);
  const close = (after?: () => void) =>
    Animated.timing(x, { toValue: -WIDTH, duration: 180, useNativeDriver: true }).start(() => {
      setVisible(false);
      after?.();
    });
  const sections = isFamily(user?.role) ? FAMILY_SECTIONS.filter((s) => !s.only || user?.role === s.only) : SECTIONS;
  const go = (href: Section["href"]) => close(() => (path === href ? undefined : router.replace(href as Href)));

  return (
    <DrawerCtx.Provider value={{ open: () => setVisible(true) }}>
      {children}
      <Modal visible={visible} transparent animationType="fade" statusBarTranslucent onRequestClose={() => close()}>
        <Pressable accessibilityLabel="Menyuni yopish" style={st.backdrop} onPress={() => close()} />
        <Animated.View style={[st.drawer, { width: WIDTH, paddingTop: insets.top + 16, paddingBottom: insets.bottom + 8, transform: [{ translateX: x }] }]}>
          <View style={st.drawerHead}>
            <Avatar name={user?.name ?? ""} size={56} />
            <View style={{ flex: 1 }}>
              <Text style={st.drawerName} numberOfLines={2}>
                {user?.name}
              </Text>
              {user?.phone ? <Text style={st.drawerPhone}>{formatPhone(user.phone)}</Text> : null}
            </View>
          </View>
          <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingVertical: 8 }}>
            {sections.map((s) => {
              const on = path === s.href;
              return (
                <Pressable key={s.href} accessibilityRole="button" accessibilityState={{ selected: on }} onPress={() => go(s.href)} style={({ pressed }) => [st.item, on && { backgroundColor: c.primarySoft }, pressed && { backgroundColor: c.surface }]}>
                  <Ionicons name={s.icon} size={22} color={c.primary} />
                  <Text style={[st.itemText, on && { color: c.primary }]}>{s.label}</Text>
                  <Ionicons name="chevron-forward" size={18} color={c.muted} />
                </Pressable>
              );
            })}
            <Pressable accessibilityRole="button" onPress={() => close(() => router.push("/password"))} style={({ pressed }) => [st.item, pressed && { backgroundColor: c.surface }]}>
              <Ionicons name="lock-closed" size={22} color={c.primary} />
              <Text style={st.itemText}>Parolni o'zgartirish</Text>
              <Ionicons name="chevron-forward" size={18} color={c.muted} />
            </Pressable>
          </ScrollView>
          <View style={st.drawerFoot}>
            <Pressable accessibilityRole="button" onPress={() => close(() => void signOut())} style={({ pressed }) => [st.item, pressed && { backgroundColor: c.dangerSoft }]}>
              <Ionicons name="log-out-outline" size={22} color={c.danger} />
              <Text style={[st.itemText, { color: c.danger }]}>Chiqish</Text>
            </Pressable>
            <Text style={st.server} numberOfLines={1}>
              {server.replace(/^https?:\/\//, "")} · v{Constants.expoConfig?.version ?? ""}
            </Text>
          </View>
        </Animated.View>
      </Modal>
    </DrawerCtx.Provider>
  );
}

/* ───── Coloured top bar ───── */
export type BarAction = { icon: IconName; label: string; onPress: () => void; disabled?: boolean; badge?: number };

export function AppBar({ title, subtitle, back, actions = [], right }: { title: string; subtitle?: string; back?: boolean; actions?: BarAction[]; right?: ReactNode }) {
  const insets = useSafeAreaInsets();
  const drawer = useDrawer();
  const { user } = useAuth();
  return (
    <View style={[st.bar, { paddingTop: insets.top }]}>
      <View style={st.barRow}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={back ? "Orqaga" : "Menyu"}
          onPress={back ? () => (router.canGoBack() ? router.back() : router.replace(homeOf(user?.role))) : drawer.open}
          hitSlop={8}
          style={st.barBtn}
        >
          <Ionicons name={back ? "arrow-back" : "menu"} size={26} color="#fff" />
        </Pressable>
        <View style={{ flex: 1, alignItems: "center" }}>
          <Text style={st.barTitle} numberOfLines={1}>
            {title}
          </Text>
          {subtitle ? (
            <Text style={st.barSub} numberOfLines={1}>
              {subtitle}
            </Text>
          ) : null}
        </View>
        <View style={{ flexDirection: "row", minWidth: 44, justifyContent: "flex-end", alignItems: "center" }}>
          {right}
          {actions.map((a) => (
            <Pressable key={a.label} accessibilityRole="button" accessibilityLabel={a.label} accessibilityState={{ disabled: !!a.disabled }} disabled={a.disabled} onPress={a.onPress} hitSlop={6} style={[st.barBtn, a.disabled && { opacity: 0.4 }]}>
              <Ionicons name={a.icon} size={24} color="#fff" />
              {a.badge ? (
                <View style={st.badge}>
                  <Text style={st.badgeText}>{a.badge > 99 ? "99+" : a.badge}</Text>
                </View>
              ) : null}
            </Pressable>
          ))}
        </View>
      </View>
    </View>
  );
}

/* ───── Bottom sheet ───── */
export function Sheet({ visible, title, onClose, children, right }: { visible: boolean; title: string; onClose: () => void; children: ReactNode; right?: ReactNode }) {
  const insets = useSafeAreaInsets();
  const height = Dimensions.get("window").height;
  const [mounted, setMounted] = useState(visible);
  // The backdrop fades in place and only the panel slides; Modal's own "slide" moved the dark backdrop
  // together with the panel, which showed as a dark band over the top edge of the sheet.
  const y = useRef(new Animated.Value(height)).current;
  const fade = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (visible) {
      setMounted(true);
      Animated.parallel([
        Animated.timing(y, { toValue: 0, duration: 260, useNativeDriver: true }),
        Animated.timing(fade, { toValue: 1, duration: 200, useNativeDriver: true }),
      ]).start();
    } else {
      Animated.parallel([
        Animated.timing(y, { toValue: height, duration: 200, useNativeDriver: true }),
        Animated.timing(fade, { toValue: 0, duration: 200, useNativeDriver: true }),
      ]).start(() => setMounted(false));
    }
  }, [visible, y, fade, height]);
  return (
    <Modal visible={mounted} transparent animationType="none" statusBarTranslucent navigationBarTranslucent onRequestClose={onClose}>
      <Animated.View style={[st.backdrop, { opacity: fade }]}>
        <Pressable accessibilityLabel="Yopish" style={{ flex: 1 }} onPress={onClose} />
      </Animated.View>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={st.sheetWrap} pointerEvents="box-none">
        <Animated.View style={[st.sheet, { paddingBottom: insets.bottom + 16, transform: [{ translateY: y }] }]}>
          <View style={st.handle} />
          <View style={st.sheetHead}>
            <Text style={st.sheetTitle} numberOfLines={2}>
              {title}
            </Text>
            {right}
          </View>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 14, paddingHorizontal: 16, paddingTop: 4 }} style={{ maxHeight: height * 0.72 }}>
            {children}
          </ScrollView>
        </Animated.View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

/** One row in an action sheet: tinted icon tile + label. */
export function SheetAction({ icon, label, hint, onPress, disabled, tone = c.primary }: { icon: IconName; label: string; hint?: string; onPress: () => void; disabled?: boolean; tone?: string }) {
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ disabled: !!disabled }} disabled={disabled} onPress={onPress} style={({ pressed }) => [st.action, pressed && { backgroundColor: c.surface }, disabled && { opacity: 0.45 }]}>
      <View style={[st.actionIcon, { backgroundColor: tone + "1A" }]}>
        <Ionicons name={icon} size={22} color={tone} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={st.actionText}>{label}</Text>
        {hint ? <Text style={st.actionHint}>{hint}</Text> : null}
      </View>
      <Ionicons name="chevron-forward" size={18} color={c.muted} />
    </Pressable>
  );
}

/** Dropdown box that opens a bottom sheet with the options. */
export function Select<T extends string>({ label, value, options, onChange, disabled, style }: { label: string; value: T | null; options: { value: T; label: string }[]; onChange: (v: T) => void; disabled?: boolean; style?: object }) {
  const [open, setOpen] = useState(false);
  const cur = options.find((o) => o.value === value);
  return (
    <>
      <Pressable accessibilityRole="button" accessibilityLabel={`${label}: ${cur?.label ?? "tanlanmagan"}`} disabled={disabled} onPress={() => setOpen(true)} style={[st.select, disabled && { opacity: 0.5 }, style]}>
        <Text style={[st.selectText, !cur && { color: c.muted }]} numberOfLines={1}>
          {cur?.label ?? label}
        </Text>
        <Ionicons name="chevron-down" size={18} color={c.muted} />
      </Pressable>
      <Sheet visible={open} title={label} onClose={() => setOpen(false)}>
        {options.length === 0 ? <Text style={{ color: c.muted, textAlign: "center" }}>Variant yo'q</Text> : null}
        {options.map((o) => {
          const on = o.value === value;
          return (
            <Pressable
              key={o.value}
              accessibilityRole="radio"
              accessibilityState={{ selected: on }}
              onPress={() => {
                onChange(o.value);
                setOpen(false);
              }}
              style={({ pressed }) => [st.option, on && { backgroundColor: c.primarySoft, borderColor: c.primary }, pressed && { opacity: 0.7 }]}
            >
              <Text style={[st.optionText, on && { color: c.primary }]}>{o.label}</Text>
              {on ? <Ionicons name="checkmark-circle" size={20} color={c.primary} /> : null}
            </Pressable>
          );
        })}
      </Sheet>
    </>
  );
}

/* ───── Small pieces ───── */
export function Avatar({ name, size = 44, badge }: { name: string; size?: number; badge?: number }) {
  return (
    <View style={{ width: size, height: size }}>
      <View style={[st.avatar, { width: size, height: size, borderRadius: size / 2 }]}>
        <Text style={[st.avatarText, { fontSize: size * 0.34 }]}>{initials(name)}</Text>
      </View>
      {badge != null ? (
        <View style={st.avatarBadge}>
          <Text style={st.avatarBadgeText}>{badge}</Text>
        </View>
      ) : null}
    </View>
  );
}

/** Tinted stat tile: icon, big number, label. */
export function Tile({ icon, value, label, fg, bg, style }: { icon: IconName; value: string | number; label: string; fg: string; bg: string; style?: object }) {
  return (
    <View style={[st.tile, { backgroundColor: bg }, style]}>
      <Ionicons name={icon} size={18} color={fg} />
      <Text style={[st.tileValue, { color: fg }]}>{value}</Text>
      <Text style={[st.tileLabel, { color: fg }]} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

/** Soft illustration for empty and error states. */
export function Illustration({ icon, tone = c.primary }: { icon: IconName; tone?: string }) {
  return (
    <View style={[st.ill1, { backgroundColor: tone + "12" }]}>
      <View style={[st.ill2, { backgroundColor: tone + "1F" }]}>
        <Ionicons name={icon} size={34} color={tone} />
      </View>
      <View style={[st.dot, { top: 14, right: 18, backgroundColor: c.warning + "66" }]} />
      <View style={[st.dot, { bottom: 18, left: 14, width: 8, height: 8, backgroundColor: c.primary + "55" }]} />
    </View>
  );
}

export const st = StyleSheet.create({
  backdrop: { ...StyleSheet.absoluteFill, backgroundColor: "rgba(15,23,42,0.45)" },
  drawer: { position: "absolute", top: 0, bottom: 0, left: 0, backgroundColor: c.card, borderTopRightRadius: 20, borderBottomRightRadius: 20 },
  drawerHead: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 18, paddingBottom: 16, borderBottomWidth: 1, borderBottomColor: c.border },
  drawerName: { fontSize: 17, fontWeight: "800", color: c.fg },
  drawerPhone: { fontSize: 14, color: c.muted, marginTop: 2 },
  item: { flexDirection: "row", alignItems: "center", gap: 14, minHeight: 54, paddingHorizontal: 18, marginHorizontal: 8, borderRadius: 12 },
  itemText: { flex: 1, fontSize: 16, fontWeight: "600", color: c.fg },
  drawerFoot: { borderTopWidth: 1, borderTopColor: c.border, paddingTop: 6 },
  server: { color: c.muted, fontSize: 12, paddingHorizontal: 26, paddingTop: 4 },
  bar: { backgroundColor: c.primary },
  barRow: { flexDirection: "row", alignItems: "center", height: 58, paddingHorizontal: 6 },
  barBtn: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  barTitle: { color: "#fff", fontSize: 19, fontWeight: "800" },
  barSub: { color: "rgba(255,255,255,0.85)", fontSize: 13, marginTop: 1 },
  badge: { position: "absolute", top: 4, right: 2, minWidth: 18, height: 18, borderRadius: 9, backgroundColor: c.danger, alignItems: "center", justifyContent: "center", paddingHorizontal: 4, borderWidth: 1.5, borderColor: c.primary },
  badgeText: { color: "#fff", fontSize: 10, fontWeight: "800" },
  sheetWrap: { flex: 1, justifyContent: "flex-end" },
  sheet: { backgroundColor: c.card, borderTopLeftRadius: 22, borderTopRightRadius: 22, paddingTop: 8 },
  handle: { alignSelf: "center", width: 44, height: 5, borderRadius: 3, backgroundColor: c.border, marginBottom: 8 },
  sheetHead: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 10, paddingHorizontal: 16, paddingBottom: 12, minHeight: 36 },
  sheetTitle: { flex: 1, fontSize: 18, fontWeight: "800", color: c.fg, textAlign: "center" },
  action: { flexDirection: "row", alignItems: "center", gap: 14, minHeight: 60, borderRadius: radius, paddingHorizontal: 4 },
  actionIcon: { width: 46, height: 46, borderRadius: 14, alignItems: "center", justifyContent: "center" },
  actionText: { fontSize: 16, fontWeight: "700", color: c.fg },
  actionHint: { fontSize: 13, color: c.muted, marginTop: 2 },
  select: { flex: 1, flexDirection: "row", alignItems: "center", gap: 8, minHeight: 52, borderRadius: 14, borderWidth: 1, borderColor: c.border, backgroundColor: c.card, paddingHorizontal: 14 },
  selectText: { flex: 1, fontSize: 16, fontWeight: "600", color: c.fg },
  option: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 52, borderRadius: 12, borderWidth: 1, borderColor: c.border, paddingHorizontal: 14 },
  optionText: { flex: 1, fontSize: 16, color: c.fg, fontWeight: "600" },
  avatar: { backgroundColor: c.primarySoft, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: c.primary + "22" },
  avatarText: { color: c.primary, fontWeight: "800" },
  avatarBadge: { position: "absolute", right: -2, bottom: -2, minWidth: 20, height: 20, borderRadius: 10, backgroundColor: c.primary, alignItems: "center", justifyContent: "center", borderWidth: 2, borderColor: c.card, paddingHorizontal: 3 },
  avatarBadgeText: { color: "#fff", fontSize: 10, fontWeight: "800" },
  tile: { flex: 1, borderRadius: 14, padding: 12, gap: 4, minHeight: 92 },
  tileValue: { fontSize: 24, fontWeight: "800" },
  tileLabel: { fontSize: 13, fontWeight: "600" },
  ill1: { width: 128, height: 128, borderRadius: 64, alignItems: "center", justifyContent: "center" },
  ill2: { width: 76, height: 76, borderRadius: 38, alignItems: "center", justifyContent: "center" },
  dot: { position: "absolute", width: 12, height: 12, borderRadius: 6 },
});
