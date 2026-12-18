import { useCallback, useState } from "react";
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Chip, Empty, ErrorView, Loading } from "../../components/ui";
import { AppBar, Tile } from "../../components/shell";
import type { JournalGrid } from "../../lib/api";
import { longDate } from "../../lib/format";
import { c } from "../../lib/theme";
import { useLoad } from "../../lib/useLoad";
import { KIND, scoreColor } from "../../lib/seasonal";

/** One class-subject: the term's formative and summative assessments, newest first. */
export default function AssessmentList() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [termId, setTermId] = useState<string | null>(null);
  const { data, error, loading, reload } = useLoad<JournalGrid>(id ? `journal?assignmentId=${encodeURIComponent(id)}${termId ? `&termId=${termId}` : ""}` : null);
  const insets = useSafeAreaInsets();
  useFocusEffect(
    useCallback(() => {
      void reload();
    }, [reload]),
  );
  const title = data ? `${data.assignment.schoolClass.name} · ${data.assignment.subject.name}` : "Mavsumiy baholash";
  if (!data)
    return (
      <View style={{ flex: 1 }}>
        <AppBar title={title} back />
        {error ? <ErrorView message={error} onRetry={reload} /> : <Loading />}
      </View>
    );

  const list = [...data.assessments].sort((a, b) => b.heldOn.localeCompare(a.heldOn));
  const roster = data.students.length;
  const avgOf = (g: { score: number }[]) => (g.length ? g.reduce((n, x) => n + x.score, 0) / g.length : null);
  const all = data.assessments.flatMap((a) => a.grades);
  const total = avgOf(all);
  const canAdd = !!data.term && !data.term.closed;
  const add = () => router.push({ pathname: "/assessment/new", params: { assignmentId: data.assignment.id } });

  return (
    <View style={{ flex: 1 }}>
      <AppBar title={title} subtitle="Mavsumiy baholash" back actions={canAdd ? [{ icon: "add-circle-outline", label: "Baho qo'shish", onPress: add }] : []} />
      <ScrollView contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 110 + insets.bottom }} refreshControl={<RefreshControl refreshing={loading} onRefresh={reload} colors={[c.primary]} />}>
        {data.terms.length ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
            {data.terms.map((t) => (
              <Chip key={t.id} label={`${t.number}-chorak`} active={data.term?.id === t.id} onPress={() => setTermId(t.id)} />
            ))}
          </ScrollView>
        ) : null}
        <View style={{ flexDirection: "row", gap: 8 }}>
          <Tile icon="create" value={data.assessments.filter((a) => a.kind === "FORMATIVE").length} label="Formativ" fg={c.primary} bg={c.primarySoft} />
          <Tile icon="school" value={data.assessments.filter((a) => a.kind === "SUMMATIVE").length} label="Summativ" fg={c.warning} bg={c.warningSoft} />
          <Tile icon="analytics" value={total != null ? `${Math.round(total)}` : "—"} label="O'rtacha ball" fg={c.success} bg={c.successSoft} />
        </View>
        {list.length === 0 ? <Empty icon="ribbon-outline" title="Bu chorakda baholash yo'q" text={canAdd ? "Yangi baholashni + tugmasi bilan qo'shing." : undefined} /> : null}
        {list.map((a) => {
          const k = KIND[a.kind] ?? KIND.FORMATIVE;
          const avg = avgOf(a.grades);
          return (
            <Pressable
              key={a.id}
              accessibilityRole="button"
              disabled={a.kind === "MONTHLY_EXAM"}
              onPress={() => router.push({ pathname: "/assessment/new", params: { assignmentId: data.assignment.id, kind: a.kind, heldOn: a.heldOn, title: a.title } })}
              style={({ pressed }) => [st.card, pressed && { opacity: 0.8 }]}
            >
              <View style={{ flex: 1, gap: 4 }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                  <View style={[st.kind, { backgroundColor: k.bg }]}>
                    <Text style={{ color: k.fg, fontSize: 12, fontWeight: "800" }}>{k.label}</Text>
                  </View>
                  <Text style={{ color: c.muted, fontSize: 13 }}>{longDate(a.heldOn)}</Text>
                </View>
                <Text style={st.title} numberOfLines={2}>
                  {a.title}
                </Text>
                <Text style={{ color: c.muted, fontSize: 13 }}>
                  Baholangan {a.grades.length}/{roster}
                </Text>
              </View>
              <View style={{ alignItems: "center", minWidth: 52 }}>
                <Text style={[st.avg, { color: avg != null ? scoreColor(avg) : c.muted }]}>{avg != null ? Math.round(avg) : "—"}</Text>
                <Text style={{ fontSize: 11, color: c.muted }}>o'rtacha</Text>
              </View>
              {a.kind !== "MONTHLY_EXAM" ? <Ionicons name="chevron-forward" size={18} color={c.muted} /> : null}
            </Pressable>
          );
        })}
      </ScrollView>
      {canAdd ? (
        <Pressable accessibilityRole="button" accessibilityLabel="Baho qo'shish" onPress={add} style={({ pressed }) => [st.fab, { bottom: 24 + insets.bottom }, pressed && { opacity: 0.85 }]}>
          <Ionicons name="add" size={30} color="#fff" />
        </Pressable>
      ) : null}
    </View>
  );
}

const st = StyleSheet.create({
  card: { flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: c.card, borderRadius: 16, borderWidth: 1, borderColor: c.border, padding: 14 },
  kind: { borderRadius: 8, paddingHorizontal: 8, paddingVertical: 3 },
  title: { fontSize: 16, fontWeight: "800", color: c.fg },
  avg: { fontSize: 22, fontWeight: "800" },
  fab: { position: "absolute", right: 20, width: 60, height: 60, borderRadius: 30, backgroundColor: c.primary, alignItems: "center", justifyContent: "center", elevation: 6, shadowColor: "#000", shadowOpacity: 0.2, shadowRadius: 8, shadowOffset: { width: 0, height: 4 } },
});
