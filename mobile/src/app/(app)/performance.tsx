import { useMemo, useState } from "react";
import { RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { Button, Chip, Empty, ErrorView, Loading } from "../../components/ui";
import { AppBar, Tile } from "../../components/shell";
import type { Assignment, JournalGrid, Performance as Perf } from "../../lib/api";
import { scoreColor } from "../../lib/seasonal";
import { c } from "../../lib/theme";
import { useLoad } from "../../lib/useLoad";

const fmt = (v: number | null) => (v == null ? "—" : `${Math.round(v)}`);

/** O'zlashtirish: per pupil and subject, lesson marks + formative + summative as one 0–100 score. */
export default function PerformanceScreen() {
  const list = useLoad<{ items: Assignment[] }>("teacher/assignments");
  const first = list.data?.items[0]?.id;
  // Terms come with any journal of the current year.
  const terms = useLoad<JournalGrid>(first ? `journal?assignmentId=${encodeURIComponent(first)}` : null);
  const [termId, setTermId] = useState<string | null>(null);
  const [classId, setClassId] = useState<string | null>(null);
  const [subjectId, setSubjectId] = useState<string | null>(null);
  const [page, setPage] = useState(1);

  const classes = useMemo(() => {
    const m = new Map<string, string>();
    for (const a of list.data?.items ?? []) m.set(a.schoolClass.id, a.schoolClass.name);
    return [...m];
  }, [list.data]);
  const subjects = useMemo(() => {
    const m = new Map<string, string>();
    for (const a of list.data?.items ?? []) if (!classId || a.schoolClass.id === classId) m.set(a.subject.id, a.subject.name);
    return [...m];
  }, [list.data, classId]);

  const q = [termId && `termId=${termId}`, classId && `classId=${classId}`, subjectId && `subjectId=${subjectId}`, `page=${page}`].filter(Boolean).join("&");
  const { data, error, loading, reload } = useLoad<Perf>(list.data?.items.length ? `analytics/performance?${q}` : null);
  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;
  const reset = (f: () => void) => {
    f();
    setPage(1);
  };

  return (
    <View style={{ flex: 1 }}>
      <AppBar title="O'zlashtirish" />
      {!list.data ? (
        list.error ? (
          <ErrorView message={list.error} onRetry={list.reload} />
        ) : (
          <Loading />
        )
      ) : list.data.items.length === 0 ? (
        <Empty icon="trending-up-outline" title="Sizga dars biriktirilmagan" />
      ) : (
        <ScrollView contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 32 }} refreshControl={<RefreshControl refreshing={loading} onRefresh={reload} colors={[c.primary]} />}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
            <Chip label="O'quv yili" active={!termId} onPress={() => reset(() => setTermId(null))} />
            {(terms.data?.terms ?? []).map((t) => (
              <Chip key={t.id} label={`${t.number}-chorak`} active={termId === t.id} onPress={() => reset(() => setTermId(t.id))} />
            ))}
          </ScrollView>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
            <Chip label="Barcha sinflar" active={!classId} onPress={() => reset(() => (setClassId(null), setSubjectId(null)))} />
            {classes.map(([id, name]) => (
              <Chip key={id} label={name} active={classId === id} onPress={() => reset(() => (setClassId(id), setSubjectId(null)))} />
            ))}
          </ScrollView>
          {subjects.length > 1 ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
              <Chip label="Barcha fanlar" active={!subjectId} onPress={() => reset(() => setSubjectId(null))} />
              {subjects.map(([id, name]) => (
                <Chip key={id} label={name} active={subjectId === id} onPress={() => reset(() => setSubjectId(id))} />
              ))}
            </ScrollView>
          ) : null}

          {!data ? (
            error ? (
              <ErrorView message={error} onRetry={reload} />
            ) : (
              <Loading />
            )
          ) : (
            <>
              <View style={st.hero}>
                <View style={{ flex: 1 }}>
                  <Text style={st.heroLabel}>O'rtacha o'zlashtirish</Text>
                  <Text style={st.heroValue}>{data.summary.average != null ? `${Math.round(data.summary.average)}%` : "—"}</Text>
                  <Text style={st.heroSub}>{data.total} ta o'quvchi-fan</Text>
                </View>
                <View style={st.track}>
                  <View style={[st.fill, { height: `${Math.round(data.summary.average ?? 0)}%` }]} />
                </View>
              </View>
              <View style={{ flexDirection: "row", gap: 8 }}>
                <Tile icon="trophy" value={data.summary.excellent} label="A'lo 86+" fg={c.success} bg={c.successSoft} />
                <Tile icon="thumbs-up" value={data.summary.good} label="Yaxshi 71+" fg={c.primary} bg={c.primarySoft} />
              </View>
              <View style={{ flexDirection: "row", gap: 8 }}>
                <Tile icon="remove-circle" value={data.summary.satisfactory} label="Qoniqarli 56+" fg={c.warning} bg={c.warningSoft} />
                <Tile icon="alert-circle" value={data.summary.weak} label="Past" fg={c.danger} bg={c.dangerSoft} />
              </View>
              {data.items.length === 0 ? <Empty icon="analytics-outline" title="Baho hali yo'q" text="Dars, formativ yoki summativ baho qo'yilgach shu yerda chiqadi." /> : null}
              {data.items.map((r, i) => {
                const col = r.total != null ? scoreColor(r.total) : c.muted;
                return (
                  <View key={r.studentId + (r.subject?.id ?? "")} style={st.row}>
                    <Text style={st.rank}>{(page - 1) * data.pageSize + i + 1}</Text>
                    <View style={{ flex: 1, gap: 3 }}>
                      <Text style={st.name} numberOfLines={1}>
                        {r.fullName}
                      </Text>
                      <Text style={{ fontSize: 13, color: c.muted }} numberOfLines={1}>
                        {r.className} · {r.subject?.name ?? ""}
                      </Text>
                      <Text style={{ fontSize: 12, color: c.fgSoft }}>
                        Dars {fmt(r.lessonAverage)} · F {fmt(r.formative)} · S {fmt(r.summative)}
                      </Text>
                    </View>
                    <View style={[st.badge, { backgroundColor: col + "1A" }]}>
                      <Text style={{ color: col, fontWeight: "800", fontSize: 16 }}>{r.total != null ? `${Math.round(r.total)}%` : "—"}</Text>
                    </View>
                  </View>
                );
              })}
              {pages > 1 ? (
                <View style={{ flexDirection: "row", gap: 10, alignItems: "center" }}>
                  <Button title="Oldingi" variant="outline" icon="chevron-back" onPress={() => setPage(page - 1)} disabled={page <= 1} style={{ flex: 1 }} />
                  <Text style={{ color: c.muted, fontWeight: "700" }}>
                    {page}/{pages}
                  </Text>
                  <Button title="Keyingi" variant="outline" onPress={() => setPage(page + 1)} disabled={page >= pages} style={{ flex: 1 }} />
                </View>
              ) : null}
            </>
          )}
        </ScrollView>
      )}
    </View>
  );
}

const st = StyleSheet.create({
  hero: { flexDirection: "row", alignItems: "center", gap: 16, backgroundColor: c.primary, borderRadius: 20, padding: 18 },
  heroLabel: { color: "rgba(255,255,255,0.85)", fontSize: 14, fontWeight: "600" },
  heroValue: { color: "#fff", fontSize: 36, fontWeight: "800" },
  heroSub: { color: "rgba(255,255,255,0.85)", fontSize: 13 },
  track: { width: 14, height: 76, borderRadius: 7, backgroundColor: "rgba(255,255,255,0.22)", justifyContent: "flex-end", overflow: "hidden" },
  fill: { width: 14, borderRadius: 7, backgroundColor: "#fff" },
  row: { flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: c.card, borderRadius: 14, borderWidth: 1, borderColor: c.border, padding: 12 },
  rank: { width: 26, textAlign: "center", fontSize: 15, fontWeight: "800", color: c.muted },
  name: { fontSize: 15, fontWeight: "700", color: c.fg },
  badge: { minWidth: 64, height: 36, borderRadius: 10, alignItems: "center", justifyContent: "center", paddingHorizontal: 8 },
});
