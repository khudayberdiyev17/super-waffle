import { useCallback } from "react";
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { router, useFocusEffect } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { Empty, ErrorView, Loading } from "../../components/ui";
import { AppBar } from "../../components/shell";
import type { Today } from "../../lib/api";
import { longDate, time, todayIso } from "../../lib/format";
import { c } from "../../lib/theme";
import { useLoad } from "../../lib/useLoad";

/** Past lessons of the last weeks whose topic is still empty; a tap opens the lesson with the topic sheet. */
export default function Debt() {
  const { data, error, loading, reload } = useLoad<Today>(`teacher/today?on=${todayIso()}`);
  useFocusEffect(
    useCallback(() => {
      void reload();
    }, [reload]),
  );
  const debt = data?.debt ?? [];
  return (
    <View style={{ flex: 1 }}>
      <AppBar title="Mavzusi yozilmagan" />
      {!data ? (
        error ? (
          <ErrorView message={error} onRetry={reload} />
        ) : (
          <Loading />
        )
      ) : (
        <ScrollView contentContainerStyle={{ padding: 16, gap: 10, paddingBottom: 32 }} refreshControl={<RefreshControl refreshing={loading} onRefresh={reload} colors={[c.primary]} />}>
          {debt.length === 0 ? (
            <Empty icon="checkmark-done-circle-outline" tone={c.success} title="Hamma darsning mavzusi yozilgan" />
          ) : (
            <View style={st.banner}>
              <Text style={st.bannerValue}>{debt.length}</Text>
              <Text style={st.bannerText}>ta o'tgan darsning mavzusi yozilmagan. Darsni bosib, mavzuni kiriting.</Text>
            </View>
          )}
          {debt.map((d) => (
            <Pressable
              key={d.slotId + d.date}
              accessibilityRole="button"
              onPress={() => router.push({ pathname: "/lesson/[slotId]", params: { slotId: d.slotId, date: d.date, sheet: "topic" } })}
              style={({ pressed }) => [st.card, pressed && { opacity: 0.8 }]}
            >
              <View style={[st.stripe, { backgroundColor: c.danger }]} />
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={st.meta}>
                  {longDate(d.date)} · {time(d.startMinute)}
                </Text>
                <Text style={st.cls}>{d.schoolClass}</Text>
                <Text style={st.subject}>{d.subject.name}</Text>
              </View>
              <Ionicons name="create-outline" size={22} color={c.primary} />
            </Pressable>
          ))}
        </ScrollView>
      )}
    </View>
  );
}

const st = StyleSheet.create({
  banner: { flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: c.dangerSoft, borderRadius: 16, padding: 14 },
  bannerValue: { fontSize: 28, fontWeight: "800", color: c.danger },
  bannerText: { flex: 1, fontSize: 14, color: c.danger },
  card: { flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: c.card, borderRadius: 16, borderWidth: 1, borderColor: c.border, padding: 14, paddingLeft: 18, overflow: "hidden" },
  stripe: { position: "absolute", left: 0, top: 0, bottom: 0, width: 5 },
  meta: { fontSize: 14, color: c.primary, fontWeight: "600" },
  cls: { fontSize: 20, fontWeight: "800", color: c.fg },
  subject: { fontSize: 15, color: c.fgSoft },
});
