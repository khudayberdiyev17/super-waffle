import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import { Empty, ErrorView, Loading } from "../../components/ui";
import { AppBar } from "../../components/shell";
import type { Assignment } from "../../lib/api";
import { c, markColor } from "../../lib/theme";
import { useLoad } from "../../lib/useLoad";

/** Every class-subject the teacher teaches; a tap opens its term journal. */
export default function Journal() {
  const { data, error, loading, reload } = useLoad<{ maxMark: number; items: Assignment[] }>("teacher/assignments");
  return (
    <View style={{ flex: 1 }}>
      <AppBar title="Jurnal" />
      {!data ? (
        error ? (
          <ErrorView message={error} onRetry={reload} />
        ) : (
          <Loading />
        )
      ) : (
        <ScrollView contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 32 }} refreshControl={<RefreshControl refreshing={loading} onRefresh={reload} colors={[c.primary]} />}>
          {data.items.length === 0 ? <Empty icon="book-outline" title="Sizga dars biriktirilmagan" text="Ma'muriyat dars yuklamasini kiritgach shu yerda chiqadi." /> : null}
          {data.items.map((a) => (
            <Pressable key={a.id} accessibilityRole="button" onPress={() => router.push({ pathname: "/journal/[id]", params: { id: a.id } })} style={({ pressed }) => [st.card, pressed && { opacity: 0.8 }]}>
              <View style={[st.badge, { backgroundColor: (a.subject.color || c.primary) + "1F" }]}>
                <Text style={[st.badgeText, { color: a.subject.color || c.primary }]}>{a.schoolClass.name}</Text>
              </View>
              <View style={{ flex: 1, gap: 3 }}>
                <Text style={st.title} numberOfLines={1}>
                  {a.subject.name}
                  {a.group ? <Text style={{ color: c.muted, fontWeight: "600" }}> · {a.group}</Text> : null}
                </Text>
                <Text style={st.meta} numberOfLines={1}>
                  {a.students} o'quvchi · {a.lessons} dars
                </Text>
                {a.lessons ? (
                  <View style={st.track}>
                    <View style={[st.fill, { width: `${Math.round((a.withTopic / a.lessons) * 100)}%` }]} />
                  </View>
                ) : null}
              </View>
              <View style={{ alignItems: "center", minWidth: 44 }}>
                <Text style={[st.avg, { color: a.average != null ? markColor(a.average, data.maxMark) : c.muted }]}>{a.average != null ? a.average.toFixed(1) : "—"}</Text>
                <Text style={{ fontSize: 11, color: c.muted }}>o'rtacha</Text>
              </View>
            </Pressable>
          ))}
        </ScrollView>
      )}
    </View>
  );
}

const st = StyleSheet.create({
  card: { flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: c.card, borderRadius: 16, borderWidth: 1, borderColor: c.border, padding: 14 },
  badge: { width: 56, height: 56, borderRadius: 14, alignItems: "center", justifyContent: "center" },
  badgeText: { fontSize: 16, fontWeight: "800" },
  title: { fontSize: 17, fontWeight: "800", color: c.fg },
  meta: { fontSize: 13, color: c.muted },
  track: { height: 5, borderRadius: 3, backgroundColor: c.surface, overflow: "hidden", marginTop: 4 },
  fill: { height: 5, borderRadius: 3, backgroundColor: c.success },
  avg: { fontSize: 20, fontWeight: "800" },
});
