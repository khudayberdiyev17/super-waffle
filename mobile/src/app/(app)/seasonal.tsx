import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Empty, ErrorView, Loading } from "../../components/ui";
import { AppBar } from "../../components/shell";
import type { Assignment } from "../../lib/api";
import { c } from "../../lib/theme";
import { useLoad } from "../../lib/useLoad";

/** Mavsumiy baholash: the teacher's seasonally assessed class-subjects; "+" adds a formative/summative score sheet. */
export default function Seasonal() {
  const { data, error, loading, reload } = useLoad<{ items: Assignment[] }>("teacher/assignments");
  const insets = useSafeAreaInsets();
  const items = (data?.items ?? []).filter((a) => a.subject.seasonal);
  const add = () => router.push("/assessment/new");
  return (
    <View style={{ flex: 1 }}>
      <AppBar title="Mavsumiy baholash" actions={items.length ? [{ icon: "add-circle-outline", label: "Baho qo'shish", onPress: add }] : []} />
      {!data ? (
        error ? (
          <ErrorView message={error} onRetry={reload} />
        ) : (
          <Loading />
        )
      ) : (
        <ScrollView contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 110 + insets.bottom }} refreshControl={<RefreshControl refreshing={loading} onRefresh={reload} colors={[c.primary]} />}>
          {items.length === 0 ? (
            <Empty icon="ribbon-outline" title="Mavsumiy baholanadigan fan yo'q" text="Fan sozlamasida mavsumiy baholash yoqilgan bo'lsa, shu yerda chiqadi." />
          ) : (
            <View style={st.info}>
              <Ionicons name="information-circle" size={20} color={c.info} />
              <Text style={{ flex: 1, color: c.info, fontSize: 14 }}>Formativ va summativ baholar 0–100 ball. Sinfni tanlab, o'tkazilgan baholashlarni ko'ring yoki yangisini qo'shing.</Text>
            </View>
          )}
          {items.map((a) => (
            <Pressable key={a.id} accessibilityRole="button" onPress={() => router.push({ pathname: "/assessment/[id]", params: { id: a.id } })} style={({ pressed }) => [st.card, pressed && { opacity: 0.8 }]}>
              <View style={[st.badge, { backgroundColor: (a.subject.color || c.primary) + "1F" }]}>
                <Text style={[st.badgeText, { color: a.subject.color || c.primary }]}>{a.schoolClass.name}</Text>
              </View>
              <View style={{ flex: 1, gap: 3 }}>
                <Text style={st.title} numberOfLines={1}>
                  {a.subject.name}
                  {a.group ? <Text style={{ color: c.muted, fontWeight: "600" }}> · {a.group}</Text> : null}
                </Text>
                <Text style={st.meta}>{a.students} o'quvchi</Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={c.muted} />
            </Pressable>
          ))}
        </ScrollView>
      )}
      {items.length ? (
        <Pressable accessibilityRole="button" accessibilityLabel="Baho qo'shish" onPress={add} style={({ pressed }) => [st.fab, { bottom: 24 + insets.bottom }, pressed && { opacity: 0.85 }]}>
          <Ionicons name="add" size={30} color="#fff" />
        </Pressable>
      ) : null}
    </View>
  );
}

const st = StyleSheet.create({
  info: { flexDirection: "row", gap: 8, backgroundColor: c.infoSoft, padding: 12, borderRadius: 12, alignItems: "flex-start" },
  card: { flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: c.card, borderRadius: 16, borderWidth: 1, borderColor: c.border, padding: 14 },
  badge: { width: 56, height: 56, borderRadius: 14, alignItems: "center", justifyContent: "center" },
  badgeText: { fontSize: 16, fontWeight: "800" },
  title: { fontSize: 17, fontWeight: "800", color: c.fg },
  meta: { fontSize: 13, color: c.muted },
  fab: { position: "absolute", right: 20, width: 60, height: 60, borderRadius: 30, backgroundColor: c.primary, alignItems: "center", justifyContent: "center", elevation: 6, shadowColor: "#000", shadowOpacity: 0.2, shadowRadius: 8, shadowOffset: { width: 0, height: 4 } },
});
