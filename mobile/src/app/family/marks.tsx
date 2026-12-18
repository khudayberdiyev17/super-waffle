import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { FamilyScreen, MarkBadge } from "../../components/familyKit";
import { Chip, Empty, ErrorView, Loading } from "../../components/ui";
import type { CabinetChild, CabinetMarks } from "../../lib/api";
import { useFamily } from "../../lib/family";
import { longDate } from "../../lib/format";
import { KIND, scoreColor } from "../../lib/seasonal";
import { c, markColor } from "../../lib/theme";
import { useLoad } from "../../lib/useLoad";

export default function Marks() {
  return <FamilyScreen title="Baholar">{(child) => <Body child={child} />}</FamilyScreen>;
}

function Body({ child }: { child: CabinetChild }) {
  const fam = useFamily();
  const [term, setTerm] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const { data, error, reload } = useLoad<CabinetMarks>(`cabinet/${child.id}/marks${term ? `?termId=${term}` : ""}`);
  if (error && !data) return <ErrorView message={error} onRetry={() => void reload()} />;
  if (!data) return <Loading />;
  const subjects = [...data.subjects].sort((a, b) => (b.marks.length + b.seasonal.length) - (a.marks.length + a.seasonal.length));
  const all = data.subjects.flatMap((s) => s.marks.map((m) => m.mark));
  const avg = all.length ? Math.round((all.reduce((x, y) => x + y, 0) / all.length) * 10) / 10 : null;
  return (
    <>
      {data.terms.length ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          {data.terms.map((t) => (
            <Chip key={t.id} label={`${t.number}-chorak`} active={(term ?? data.term) === t.id} onPress={() => setTerm(t.id)} />
          ))}
        </ScrollView>
      ) : null}
      <View style={st.hero}>
        <View>
          <Text style={st.heroLabel}>Chorak o'rtachasi</Text>
          <Text style={[st.heroValue, avg != null && { color: markColor(avg, fam.maxMark) }]}>{avg ?? "—"}</Text>
        </View>
        <View style={{ alignItems: "flex-end" }}>
          <Text style={st.heroLabel}>Baholar soni</Text>
          <Text style={st.heroCount}>{all.length}</Text>
        </View>
      </View>
      {subjects.length === 0 ? <Empty icon="star-outline" title="Fanlar topilmadi" /> : null}
      {subjects.map((s) => {
        const key = s.subject.id ?? s.subject.name;
        const expanded = open === key;
        return (
          <View key={key} style={st.card}>
            <Pressable accessibilityRole="button" accessibilityState={{ expanded }} onPress={() => setOpen(expanded ? null : key)} style={st.head}>
              <View style={[st.dot, { backgroundColor: s.subject.color }]} />
              <View style={{ flex: 1 }}>
                <Text style={st.subject}>{s.subject.name}</Text>
                {s.teacher ? <Text style={st.teacher}>{s.teacher}</Text> : null}
              </View>
              <View style={[st.avg, { backgroundColor: s.average != null ? markColor(s.average, fam.maxMark) + "14" : c.surface }]}>
                <Text style={[st.avgText, { color: s.average != null ? markColor(s.average, fam.maxMark) : c.muted }]}>{s.average ?? "—"}</Text>
              </View>
              <Ionicons name={expanded ? "chevron-up" : "chevron-down"} size={18} color={c.muted} />
            </Pressable>
            {s.marks.length ? (
              <View style={st.strip}>
                {s.marks.map((m) => (
                  <MarkBadge key={m.id} mark={m.mark} max={fam.maxMark} size={30} />
                ))}
              </View>
            ) : (
              <Text style={st.none}>Kundalik baho yo'q</Text>
            )}
            {s.seasonal.length ? (
              <View style={[st.strip, { paddingTop: 0 }]}>
                {s.seasonal.map((g) => (
                  <View key={g.id} style={[st.score, { borderColor: KIND[g.kind].fg + "55", backgroundColor: KIND[g.kind].bg }]}>
                    <Text style={[st.scoreKind, { color: KIND[g.kind].fg }]}>{g.kind === "SUMMATIVE" ? "SB" : "FB"}</Text>
                    <Text style={[st.scoreVal, { color: scoreColor(g.score) }]}>{g.score}</Text>
                  </View>
                ))}
              </View>
            ) : null}
            {expanded ? (
              <View style={st.details}>
                {s.marks.map((m) => (
                  <View key={m.id} style={st.detailRow}>
                    <Text style={st.detailDate}>{longDate(m.date)}</Text>
                    <Text style={st.detailText} numberOfLines={2}>
                      {m.topic ?? "Mavzu yozilmagan"}
                      {m.comment ? ` · ${m.comment}` : ""}
                    </Text>
                    <MarkBadge mark={m.mark} max={fam.maxMark} size={28} />
                  </View>
                ))}
                {s.seasonal.map((g) => (
                  <View key={g.id} style={st.detailRow}>
                    <Text style={st.detailDate}>{longDate(g.date)}</Text>
                    <Text style={st.detailText} numberOfLines={2}>
                      {KIND[g.kind].label}: {g.title}
                    </Text>
                    <Text style={[st.scoreVal, { color: scoreColor(g.score) }]}>{g.score}</Text>
                  </View>
                ))}
                {!s.marks.length && !s.seasonal.length ? <Text style={st.none}>Bu chorakda baho yo'q</Text> : null}
              </View>
            ) : null}
          </View>
        );
      })}
    </>
  );
}

const st = StyleSheet.create({
  hero: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", backgroundColor: c.card, borderRadius: 18, borderWidth: 1, borderColor: c.border, padding: 16 },
  heroLabel: { fontSize: 13, color: c.muted, fontWeight: "600" },
  heroValue: { fontSize: 34, fontWeight: "800", color: c.fg },
  heroCount: { fontSize: 24, fontWeight: "800", color: c.fg },
  card: { backgroundColor: c.card, borderRadius: 14, borderWidth: 1, borderColor: c.border, overflow: "hidden" },
  head: { flexDirection: "row", alignItems: "center", gap: 10, padding: 14, minHeight: 60 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  subject: { fontSize: 16, fontWeight: "700", color: c.fg },
  teacher: { fontSize: 13, color: c.muted, marginTop: 1 },
  avg: { minWidth: 44, height: 32, borderRadius: 10, alignItems: "center", justifyContent: "center", paddingHorizontal: 8 },
  avgText: { fontSize: 16, fontWeight: "800" },
  strip: { flexDirection: "row", flexWrap: "wrap", gap: 6, paddingHorizontal: 14, paddingBottom: 12 },
  none: { color: c.muted, fontSize: 14, paddingHorizontal: 14, paddingBottom: 12 },
  score: { flexDirection: "row", alignItems: "center", gap: 4, borderWidth: 1, borderRadius: 10, paddingHorizontal: 8, height: 30 },
  scoreKind: { fontSize: 11, fontWeight: "800" },
  scoreVal: { fontSize: 15, fontWeight: "800" },
  details: { borderTopWidth: 1, borderTopColor: c.border, paddingHorizontal: 14, paddingVertical: 6 },
  detailRow: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 8 },
  detailDate: { width: 78, fontSize: 13, color: c.muted },
  detailText: { flex: 1, fontSize: 14, color: c.fgSoft },
});
