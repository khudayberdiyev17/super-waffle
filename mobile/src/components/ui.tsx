import { useEffect, useRef, useState, type ReactNode } from "react";
import { ActivityIndicator, Animated, Pressable, StyleSheet, Text, TextInput, View, type StyleProp, type TextInputProps, type ViewStyle } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { c, radius } from "../lib/theme";

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[s.card, style]}>{children}</View>;
}

export function Button({
  title,
  onPress,
  variant = "primary",
  icon,
  busy,
  disabled,
  style,
}: {
  title: string;
  onPress: () => void;
  variant?: "primary" | "outline" | "danger" | "ghost";
  icon?: keyof typeof Ionicons.glyphMap;
  busy?: boolean;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const off = disabled || busy;
  const fg = variant === "primary" ? "#fff" : variant === "danger" ? c.danger : c.primary;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!off, busy: !!busy }}
      onPress={onPress}
      disabled={off}
      style={({ pressed }) => [
        s.btn,
        variant === "primary" && { backgroundColor: c.primary },
        variant === "outline" && { borderWidth: 1, borderColor: c.primary, backgroundColor: c.card },
        variant === "danger" && { borderWidth: 1, borderColor: c.danger, backgroundColor: c.card },
        off && { opacity: 0.5 },
        pressed && { opacity: 0.8 },
        style,
      ]}
    >
      {busy ? <ActivityIndicator color={fg} /> : icon ? <Ionicons name={icon} size={18} color={fg} /> : null}
      <Text style={[s.btnText, { color: fg }]}>{title}</Text>
    </Pressable>
  );
}

export function Field({ label, ...props }: TextInputProps & { label: string }) {
  return (
    <View style={{ gap: 6 }}>
      <Text style={s.label}>{label}</Text>
      <TextInput placeholderTextColor={c.muted} {...props} style={[s.input, props.multiline && { minHeight: 90, textAlignVertical: "top" }, props.style]} />
    </View>
  );
}

export function Chip({ label, active, onPress, color }: { label: string; active?: boolean; onPress?: () => void; color?: string }) {
  const tint = color ?? c.primary;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: !!active }}
      onPress={onPress}
      hitSlop={4}
      style={[s.chip, active ? { backgroundColor: tint, borderColor: tint } : { backgroundColor: c.card }]}
    >
      <Text style={[s.chipText, { color: active ? "#fff" : c.fgSoft }]}>{label}</Text>
    </Pressable>
  );
}

export function Empty({ icon, title, text, action, tone = c.primary }: { icon: keyof typeof Ionicons.glyphMap; title: string; text?: string; action?: ReactNode; tone?: string }) {
  return (
    <View style={s.empty}>
      <View style={s.emptyIll}>
        <View style={s.emptyIcon}>
          <Ionicons name={icon} size={32} color={tone} />
        </View>
      </View>
      <Text style={s.emptyTitle}>{title}</Text>
      {text ? <Text style={s.emptyText}>{text}</Text> : null}
      {action}
    </View>
  );
}

export function ErrorView({ message, onRetry }: { message: string; onRetry: () => void }) {
  return <Empty icon="cloud-offline-outline" tone={c.danger} title="Xatolik yuz berdi" text={message} action={<Button title="Qayta urinish" variant="outline" icon="refresh" onPress={onRetry} style={{ marginTop: 6, paddingHorizontal: 24 }} />} />;
}

export function Loading() {
  return (
    <View style={s.empty}>
      <ActivityIndicator color={c.primary} size="large" />
    </View>
  );
}

/** Small bottom toast; call show(text, kind). */
export function useToast() {
  const [msg, setMsg] = useState<{ text: string; kind: "ok" | "error" } | null>(null);
  const opacity = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!msg) return;
    Animated.timing(opacity, { toValue: 1, duration: 150, useNativeDriver: true }).start();
    const t = setTimeout(() => Animated.timing(opacity, { toValue: 0, duration: 200, useNativeDriver: true }).start(() => setMsg(null)), msg.kind === "error" ? 3500 : 1800);
    return () => clearTimeout(t);
  }, [msg, opacity]);
  const node = msg ? (
    <Animated.View pointerEvents="none" accessibilityLiveRegion="polite" style={[s.toast, { opacity }]}>
      <Ionicons name={msg.kind === "error" ? "close-circle" : "checkmark-circle"} size={22} color={msg.kind === "error" ? "#F87171" : "#4ADE80"} />
      <Text style={s.toastText}>{msg.text}</Text>
    </Animated.View>
  ) : null;
  return { show: (text: string, kind: "ok" | "error" = "ok") => setMsg({ text, kind }), node };
}

export const s = StyleSheet.create({
  card: { backgroundColor: c.card, borderRadius: radius, borderWidth: 1, borderColor: c.border, padding: 14 },
  btn: { minHeight: 48, borderRadius: radius, paddingHorizontal: 16, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 },
  btnText: { fontSize: 16, fontWeight: "600" },
  label: { fontSize: 14, fontWeight: "600", color: c.fgSoft },
  input: { minHeight: 48, borderWidth: 1, borderColor: c.border, borderRadius: radius, paddingHorizontal: 14, paddingVertical: 10, fontSize: 16, color: c.fg, backgroundColor: c.card },
  chip: { minHeight: 36, paddingHorizontal: 12, borderRadius: 18, borderWidth: 1, borderColor: c.border, alignItems: "center", justifyContent: "center" },
  chipText: { fontSize: 14, fontWeight: "600" },
  empty: { flex: 1, alignItems: "center", justifyContent: "center", padding: 32, gap: 10, minHeight: 280 },
  emptyIll: { width: 120, height: 120, borderRadius: 60, backgroundColor: c.surface, alignItems: "center", justifyContent: "center", marginBottom: 6 },
  emptyIcon: { width: 72, height: 72, borderRadius: 36, backgroundColor: c.card, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: c.border },
  emptyTitle: { fontSize: 17, fontWeight: "700", color: c.fg, textAlign: "center" },
  emptyText: { fontSize: 15, color: c.muted, textAlign: "center", lineHeight: 21 },
  toast: { position: "absolute", left: 16, right: 16, bottom: 32, borderRadius: 16, padding: 14, flexDirection: "row", gap: 10, alignItems: "center", backgroundColor: "#1E2433" },
  toastText: { color: "#fff", fontSize: 15, flex: 1 },
});
