import type { ReactNode } from "react";
import { Image, Pressable, StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { imageUrl, type CoinEntry, type CoinKind } from "../lib/api";
import { longDate } from "../lib/format";
import { c } from "../lib/theme";

export const num = (n: number) => String(Math.abs(n)).replace(/\B(?=(\d{3})+(?!\d))/g, " ");

const FACE: Record<CoinKind, { edge: string; rim: string; face: string; letter: string }> = {
  ACADEMIC: { edge: "#D97706", rim: "#FBBF24", face: "#F59E0B", letter: "N" },
  SYSTEM: { edge: "#115E59", rim: "#2DD4BF", face: "#0F766E", letter: "T" },
};

/** The school coin, drawn with plain views so it needs no image file. Academic is gold with N, system teal with T. */
export function CoinIcon({ size = 20, kind = "ACADEMIC" }: { size?: number; kind?: CoinKind }) {
  const f = FACE[kind] ?? FACE.ACADEMIC;
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: f.edge, alignItems: "center" }}>
      <View style={{ width: size, height: size * 0.92, borderRadius: size / 2, backgroundColor: f.rim, alignItems: "center", justifyContent: "center" }}>
        <View style={{ width: size * 0.68, height: size * 0.68, borderRadius: size / 2, backgroundColor: f.face, alignItems: "center", justifyContent: "center" }}>
          <Text allowFontScaling={false} style={{ color: "#FFFBEB", fontWeight: "900", fontSize: size * 0.42, lineHeight: size * 0.52 }}>
            {f.letter}
          </Text>
        </View>
      </View>
    </View>
  );
}

export function CoinValue({ value, sign, strike, size = 16, color = c.fg, kind }: { value: number; kind?: CoinKind; sign?: boolean; strike?: boolean; size?: number; color?: string }) {
  const fg = strike ? c.muted : sign ? (value < 0 ? c.danger : c.success) : color;
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
      <CoinIcon size={size * 1.2} kind={kind} />
      <Text style={{ fontSize: size, fontWeight: "800", color: fg, textDecorationLine: strike ? "line-through" : "none" }}>
        {value < 0 ? "−" : sign ? "+" : ""}
        {num(value)}
      </Text>
    </View>
  );
}

/** Balance in the top bar; a tap opens the list of what the coins were given for. */
export function CoinChip({ academic, system }: { academic: number; system: number }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`Coinlarim: akademik ${academic}, tizim ${system}`} hitSlop={8} onPress={() => router.replace("/family/coins")} style={({ pressed }) => [st.chip, pressed && { opacity: 0.8 }]}>
      <CoinValue value={academic} size={14} color="#78350F" />
      <CoinValue kind="SYSTEM" value={system} size={14} color="#134E4A" />
    </Pressable>
  );
}

const SOURCES: Record<string, { label: string; icon: keyof typeof Ionicons.glyphMap; tone: string }> = {
  MARK: { label: "A'lo baho", icon: "star", tone: c.primary },
  STREAK: { label: "Davomat seriyasi", icon: "flame", tone: "#EA580C" },
  CONDUCT: { label: "A'lo xulq", icon: "thumbs-up", tone: c.success },
  PAYMENT: { label: "O'z vaqtida to'lov", icon: "wallet", tone: "#0F766E" },
  TEACHER: { label: "Rag'bat", icon: "person", tone: "#6D28D9" },
  SPEND: { label: "Sarflandi", icon: "gift", tone: c.muted },
  GAME: { label: "O'yindan", icon: "game-controller", tone: "#EA580C" },
  VISIT: { label: "Har kungi kirish", icon: "calendar", tone: "#0F766E" },
  VISIT_STREAK: { label: "Kirish seriyasi", icon: "flame", tone: "#EA580C" },
};

export function CoinRow({ e, title }: { e: CoinEntry; title?: string }) {
  const s = SOURCES[e.source] ?? SOURCES.TEACHER;
  const tone = e.voidedAt ? c.muted : s.tone;
  return (
    <View style={st.row}>
      <View style={[st.icon, { backgroundColor: tone + "1A" }]}>
        <Ionicons name={s.icon} size={20} color={tone} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={st.title}>{title ?? e.reason}</Text>
        <Text style={st.sub}>{[longDate(e.onDate), title ? e.reason : s.label, e.givenBy].filter(Boolean).join(" · ")}</Text>
        {e.voidedAt ? <Text style={st.sub}>Bekor qilingan: {e.voidReason}</Text> : null}
      </View>
      <CoinValue kind={e.kind} value={e.amount} sign strike={!!e.voidedAt} />
    </View>
  );
}

export function GiftImage({ id, height }: { id: string | null; height: number }) {
  if (id) return <Image source={{ uri: imageUrl(id) }} accessibilityIgnoresInvertColors style={{ width: "100%", height, backgroundColor: c.surface }} resizeMode="cover" />;
  return (
    <View style={{ height, alignItems: "center", justifyContent: "center", backgroundColor: "#FFF7E6" }}>
      <Ionicons name="gift" size={44} color="#D97706" />
    </View>
  );
}

/** Row of equal-width tabs. */
export function Segments<T extends string>({ value, options, onChange }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }): ReactNode {
  return (
    <View style={st.segs} accessibilityRole="tablist">
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable key={o.value} accessibilityRole="tab" accessibilityState={{ selected: on }} onPress={() => onChange(o.value)} style={[st.seg, on && st.segOn]}>
            <Text style={[st.segText, on && { color: c.primary }]} numberOfLines={1}>
              {o.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const st = StyleSheet.create({
  chip: { height: 34, borderRadius: 17, paddingHorizontal: 9, backgroundColor: "#FEF3C7", flexDirection: "row", alignItems: "center", gap: 8 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: c.card, borderRadius: 14, borderWidth: 1, borderColor: c.border, padding: 12 },
  icon: { width: 40, height: 40, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  title: { fontSize: 15, fontWeight: "700", color: c.fg },
  sub: { fontSize: 13, color: c.muted, marginTop: 2 },
  segs: { flexDirection: "row", backgroundColor: c.border, borderRadius: 14, padding: 4, gap: 4 },
  seg: { flex: 1, minHeight: 44, borderRadius: 11, alignItems: "center", justifyContent: "center" },
  segOn: { backgroundColor: c.card },
  segText: { fontSize: 14, fontWeight: "700", color: c.fgSoft },
});
