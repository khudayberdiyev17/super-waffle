import { useMemo, useState } from "react";
import { RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { useLocalSearchParams } from "expo-router";
import { Chip, Empty, ErrorView, Loading } from "../../components/ui";
import { AppBar, Avatar, Tile } from "../../components/shell";
import type { JournalGrid } from "../../lib/api";
import { todayIso } from "../../lib/format";
import { c, markColor } from "../../lib/theme";
import { useLoad } from "../../lib/useLoad";

/** One class-subject for one term: each pupil's marks in date order, average and missed lessons. */
export default function JournalSheet() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [termId, setTermId] = useState<string | null>(null);
  const { data, error, loading, reload } = useLoad<JournalGrid>(id ? `journal?assignmentId=${encodeURIComponent(id)}${termId ? `&termId=${termId}` : ""}` : null);

  const rows = useMemo(() => {
    if (!data) return [];
    const order = new Map(data.lessons.map((l, i) => [l.lessonId, i]));
    return data.students.map((s) => {
      const marks = data.marks.filter((m) => m.studentId === s.studentId).sort((a, b) => (order.get(a.lessonId) ?? 0) - (order.get(b.lessonId) ?? 0));
      const ids = new Set(s.enrollments.map((e) => e.id));
      const missed = data.attendance.filter((a) => ids.has(a.enrollmentId) && a.status === "ABSENT").length;
      const avg = marks.length ? marks.reduce((n, m) => n + m.mark, 0) / marks.length : null;
      return { ...s, marks, missed, avg };
    });
  }, [data]);

  const title = data ? `${data.assignment.schoolClass.name} · ${data.assignment.subject.name}` : "Jurnal";
  if (!data)
    return (
      <View style={{ flex: 1 }}>
        <AppBar title={title} back />
        {error ? <ErrorView message={error} onRetry={reload} /> : <Loading />}
      </View>
    );

  const today = todayIso();
  const held = data.lessons.filter((l) => !l.cancelled && l.date <= today).length;
  const withTopic = data.lessons.filter((l) => l.topic).length;
  const all = data.marks.map((m) => m.mark);
  const classAvg = all.length ? all.reduce((a, b) => a + b, 0) / all.length : null;

  return (
    <View style={{ flex: 1 }}>
      <AppBar title={title} subtitle={data.assignment.group?.name} back />
      <ScrollView contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 32 }} refreshControl={<RefreshControl refreshing={loading} onRefresh={reload} colors={[c.primary]} />}>
        {data.terms.length ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
            {data.terms.map((t) => (
              <Chip key={t.id} label={`${t.number}-chorak`} active={data.term?.id === t.id} onPress={() => setTermId(t.id)} />
            ))}
          </ScrollView>
        ) : null}
        {!data.term ? (
          <Empty icon="calendar-outline" title="Chorak topilmadi" />
        ) : (
          <>
            <View style={{ flexDirection: "row", gap: 8 }}>
              <Tile icon="calendar" value={held} label="O'tilgan dars" fg={c.primary} bg={c.primarySoft} />
              <Tile icon="book" value={withTopic} label="Mavzu yozilgan" fg={c.success} bg={c.successSoft} />
              <Tile icon="star" value={classAvg != null ? classAvg.toFixed(1) : "—"} label="O'rtacha" fg={c.warning} bg={c.warningSoft} />
            </View>
            {rows.length === 0 ? <Empty icon="people-outline" title="Ro'yxatda o'quvchi yo'q" /> : null}
            {rows.map((r, i) => (
              <View key={r.studentId} style={st.row}>
                <Avatar name={r.fullName} badge={i + 1} size={40} />
                <View style={{ flex: 1, gap: 6 }}>
                  <Text style={st.name} numberOfLines={1}>
                    {r.fullName}
                  </Text>
                  <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 4 }}>
                    {r.marks.length === 0 ? <Text style={{ color: c.muted, fontSize: 13 }}>Baho yo'q</Text> : null}
                    {r.marks.map((m) => (
                      <View key={m.lessonId} style={[st.mark, { backgroundColor: markColor(m.mark, data.maxMark) + "1F" }]}>
                        <Text style={{ fontSize: 13, fontWeight: "800", color: markColor(m.mark, data.maxMark) }}>{m.mark}</Text>
                      </View>
                    ))}
                  </View>
                  {r.missed ? <Text style={{ color: c.danger, fontSize: 12, fontWeight: "600" }}>{r.missed} ta dars qoldirgan</Text> : null}
                </View>
                <Text style={[st.avg, { color: r.avg != null ? markColor(r.avg, data.maxMark) : c.muted }]}>{r.avg != null ? r.avg.toFixed(1) : "—"}</Text>
              </View>
            ))}
          </>
        )}
      </ScrollView>
    </View>
  );
}

const st = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: c.card, borderRadius: 16, borderWidth: 1, borderColor: c.border, padding: 12 },
  name: { fontSize: 15, fontWeight: "700", color: c.fg },
  mark: { minWidth: 26, height: 24, borderRadius: 7, alignItems: "center", justifyContent: "center", paddingHorizontal: 5 },
  avg: { fontSize: 20, fontWeight: "800", minWidth: 40, textAlign: "right" },
});
