import { useMemo, useState } from "react";
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Chip, Empty, ErrorView, Loading } from "../../components/ui";
import { AppBar, Avatar, Tile } from "../../components/shell";
import type { Assignment, AttendanceReport } from "../../lib/api";
import { MONTHS, todayIso } from "../../lib/format";
import { c } from "../../lib/theme";
import { useLoad } from "../../lib/useLoad";

const shift = (m: string, n: number) => {
  const [y, mo] = m.split("-").map(Number);
  const d = new Date(y, mo - 1 + n, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
};
const pct = (part: number, total: number) => (total ? Math.round((part / total) * 100) : 0);

/** Monthly attendance of one of the teacher's classes (only the teacher's own lessons are counted). */
export default function Stats() {
  const list = useLoad<{ items: Assignment[] }>("teacher/assignments");
  const classes = useMemo(() => {
    const m = new Map<string, string>();
    for (const a of list.data?.items ?? []) m.set(a.schoolClass.id, a.schoolClass.name);
    return [...m].map(([id, name]) => ({ id, name }));
  }, [list.data]);
  const [picked, setPicked] = useState<string | null>(null);
  const [month, setMonth] = useState(todayIso().slice(0, 7));
  const classId = picked ?? classes[0]?.id ?? null;
  const { data, error, loading, reload } = useLoad<AttendanceReport>(classId ? `attendance-report?classId=${classId}&month=${month}` : null);

  const sum = useMemo(() => {
    const n = { PRESENT: 0, LATE: 0, ABSENT: 0, EXCUSED: 0, total: 0 };
    for (const r of data?.items ?? []) for (const k of Object.keys(n) as (keyof typeof n)[]) n[k] += r[k];
    return n;
  }, [data]);
  const came = sum.PRESENT + sum.LATE;
  const rate = pct(came, sum.total);
  const [y, mo] = month.split("-").map(Number);

  return (
    <View style={{ flex: 1 }}>
      <AppBar title="Davomat statistikasi" />
      {!list.data ? (
        list.error ? (
          <ErrorView message={list.error} onRetry={list.reload} />
        ) : (
          <Loading />
        )
      ) : classes.length === 0 ? (
        <Empty icon="people-outline" title="Sizga sinf biriktirilmagan" />
      ) : (
        <ScrollView contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 32 }} refreshControl={<RefreshControl refreshing={loading} onRefresh={reload} colors={[c.primary]} />}>
          <View style={st.monthRow}>
            <Pressable accessibilityRole="button" accessibilityLabel="Oldingi oy" onPress={() => setMonth(shift(month, -1))} style={st.arrow} hitSlop={6}>
              <Ionicons name="chevron-back" size={22} color={c.fgSoft} />
            </Pressable>
            <Text style={st.month}>
              {MONTHS[mo - 1]} {y}
            </Text>
            <Pressable accessibilityRole="button" accessibilityLabel="Keyingi oy" disabled={month >= todayIso().slice(0, 7)} onPress={() => setMonth(shift(month, 1))} style={[st.arrow, month >= todayIso().slice(0, 7) && { opacity: 0.3 }]} hitSlop={6}>
              <Ionicons name="chevron-forward" size={22} color={c.fgSoft} />
            </Pressable>
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
            {classes.map((k) => (
              <Chip key={k.id} label={k.name} active={k.id === classId} onPress={() => setPicked(k.id)} />
            ))}
          </ScrollView>

          {!data ? (
            error ? (
              <ErrorView message={error} onRetry={reload} />
            ) : (
              <Loading />
            )
          ) : sum.total === 0 ? (
            <Empty icon="stats-chart-outline" title="Bu oyda davomat yo'q" />
          ) : (
            <>
              <View style={st.card}>
                <View style={{ flexDirection: "row", alignItems: "baseline", justifyContent: "space-between" }}>
                  <Text style={st.cardLabel}>Davomat darajasi</Text>
                  <Text style={[st.rate, { color: rate >= 90 ? c.success : rate >= 75 ? c.warning : c.danger }]}>{rate}%</Text>
                </View>
                <View style={st.track} accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: rate }}>
                  <View style={[st.fill, { width: `${rate}%`, backgroundColor: rate >= 90 ? c.success : rate >= 75 ? c.warning : c.danger }]} />
                </View>
              </View>
              <View style={{ flexDirection: "row", gap: 8 }}>
                <Tile icon="layers" value={sum.total} label="Jami" fg={c.primary} bg={c.primarySoft} />
                <Tile icon="checkmark-circle" value={came} label="Keldi" fg={c.success} bg={c.successSoft} />
              </View>
              <View style={{ flexDirection: "row", gap: 8 }}>
                <Tile icon="document-text" value={sum.EXCUSED} label="Sababli" fg={c.info} bg={c.infoSoft} />
                <Tile icon="close-circle" value={sum.ABSENT} label="Kelmadi" fg={c.danger} bg={c.dangerSoft} />
              </View>
              <Text style={st.h2}>O'quvchilar</Text>
              {[...data.items]
                .sort((a, b) => pct(a.PRESENT + a.LATE, a.total) - pct(b.PRESENT + b.LATE, b.total))
                .map((r) => {
                  const p = pct(r.PRESENT + r.LATE, r.total);
                  const col = p >= 90 ? c.success : p >= 75 ? c.warning : c.danger;
                  return (
                    <View key={r.id} style={st.row}>
                      <Avatar name={r.fullName} size={40} />
                      <View style={{ flex: 1, gap: 2 }}>
                        <Text style={st.name} numberOfLines={1}>
                          {r.fullName}
                        </Text>
                        <Text style={{ fontSize: 13, color: c.muted }}>
                          {r.PRESENT + r.LATE}/{r.total} dars{r.ABSENT ? ` · ${r.ABSENT} kelmagan` : ""}
                          {r.EXCUSED ? ` · ${r.EXCUSED} sababli` : ""}
                        </Text>
                      </View>
                      <View style={[st.badge, { backgroundColor: col + "1A" }]}>
                        <Text style={{ color: col, fontWeight: "800", fontSize: 14 }}>{p}%</Text>
                      </View>
                    </View>
                  );
                })}
            </>
          )}
        </ScrollView>
      )}
    </View>
  );
}

const st = StyleSheet.create({
  monthRow: { flexDirection: "row", alignItems: "center", backgroundColor: c.card, borderRadius: 14, borderWidth: 1, borderColor: c.border },
  arrow: { width: 48, height: 48, alignItems: "center", justifyContent: "center" },
  month: { flex: 1, textAlign: "center", fontSize: 17, fontWeight: "800", color: c.fg, textTransform: "capitalize" },
  card: { backgroundColor: c.card, borderRadius: 16, borderWidth: 1, borderColor: c.border, padding: 16, gap: 10 },
  cardLabel: { fontSize: 15, fontWeight: "700", color: c.fgSoft },
  rate: { fontSize: 28, fontWeight: "800" },
  track: { height: 10, borderRadius: 5, backgroundColor: c.surface, overflow: "hidden" },
  fill: { height: 10, borderRadius: 5 },
  h2: { fontSize: 16, fontWeight: "800", color: c.fg, marginTop: 4 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: c.card, borderRadius: 14, borderWidth: 1, borderColor: c.border, padding: 12 },
  name: { fontSize: 15, fontWeight: "700", color: c.fg },
  badge: { minWidth: 56, height: 32, borderRadius: 10, alignItems: "center", justifyContent: "center", paddingHorizontal: 8 },
});
