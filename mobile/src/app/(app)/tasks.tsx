import { useCallback, useState } from "react";
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { router, useFocusEffect } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Chip, Empty, ErrorView, Loading, useToast } from "../../components/ui";
import { AppBar, Sheet, Tile } from "../../components/shell";
import { TaskForm } from "../../components/taskForm";
import type { Assignment, TaskListItem } from "../../lib/api";
import { addDays, dueLabel, todayIso } from "../../lib/format";
import { c } from "../../lib/theme";
import { useLoad } from "../../lib/useLoad";

const FILTERS = [
  { key: "wait", label: "Tekshirish kerak", test: (t: TaskListItem) => t.counts.waiting > 0 },
  { key: "open", label: "Muddati kelmagan", test: (t: TaskListItem) => t.dueOn >= todayIso() },
  { key: "late", label: "Muddati o'tgan", test: (t: TaskListItem) => t.dueOn < todayIso() },
  { key: "all", label: "Hammasi", test: () => true },
];

export default function TasksScreen() {
  const { data, error, loading, reload } = useLoad<{ items: TaskListItem[] }>("tasks?status=active");
  const [filter, setFilter] = useState("wait");
  const [adding, setAdding] = useState(false);
  const toast = useToast();
  const insets = useSafeAreaInsets();
  useFocusEffect(
    useCallback(() => {
      void reload();
    }, [reload]),
  );
  const today = todayIso();

  return (
    <View style={{ flex: 1 }}>
      <AppBar title="Topshiriqlar" />
      {!data ? (
        error ? (
          <ErrorView message={error} onRetry={reload} />
        ) : (
          <Loading />
        )
      ) : (
        <ScrollView contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 110 + insets.bottom }} refreshControl={<RefreshControl refreshing={loading} onRefresh={reload} colors={[c.primary]} />}>
          <Summary items={data.items} today={today} />
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
            {FILTERS.map((f) => (
              <Chip key={f.key} label={`${f.label} (${data.items.filter(f.test).length})`} active={filter === f.key} onPress={() => setFilter(f.key)} />
            ))}
          </ScrollView>
          <List items={data.items.filter(FILTERS.find((f) => f.key === filter)!.test)} today={today} filter={filter} />
        </ScrollView>
      )}
      <Pressable accessibilityRole="button" accessibilityLabel="Yangi topshiriq" onPress={() => setAdding(true)} style={({ pressed }) => [st.fab, { bottom: 24 + insets.bottom }, pressed && { opacity: 0.85 }]}>
        <Ionicons name="add" size={30} color="#fff" />
      </Pressable>
      {adding ? (
        <NewTask
          onClose={() => setAdding(false)}
          onDone={async () => {
            setAdding(false);
            await reload();
            toast.show("Topshiriq berildi");
          }}
          onError={(m) => toast.show(m, "error")}
        />
      ) : null}
      {toast.node}
    </View>
  );
}

function Summary({ items, today }: { items: TaskListItem[]; today: string }) {
  const waiting = items.reduce((n, t) => n + t.counts.waiting, 0);
  const submitted = items.reduce((n, t) => n + t.counts.submitted, 0);
  const roster = items.reduce((n, t) => n + t.counts.roster, 0);
  const late = items.filter((t) => t.dueOn < today).length;
  const soon = items.filter((t) => t.dueOn >= today && t.dueOn <= addDays(today, 1)).length;
  return (
    <>
      <View style={st.hero}>
        <View style={{ flex: 1, gap: 4 }}>
          <Text style={st.heroLabel}>Faol topshiriqlar</Text>
          <Text style={st.heroValue}>{items.length}</Text>
          <Text style={st.heroSub}>
            Topshirildi {submitted}/{roster}
          </Text>
        </View>
        <View style={st.heroBox}>
          <Text style={st.heroBoxValue}>{waiting}</Text>
          <Text style={st.heroBoxLabel}>tekshirilmagan</Text>
        </View>
      </View>
      <View style={{ flexDirection: "row", gap: 8 }}>
        <Tile icon="alert-circle" value={late} label="Muddati o'tgan" fg={c.danger} bg={c.dangerSoft} />
        <Tile icon="time" value={soon} label="Bugun-ertaga" fg={c.warning} bg={c.warningSoft} />
      </View>
    </>
  );
}

function List({ items, today, filter }: { items: TaskListItem[]; today: string; filter: string }) {
  if (items.length === 0) return <Empty icon="checkmark-done-circle-outline" title={filter === "wait" ? "Tekshiriladigan javob yo'q" : "Topshiriq yo'q"} text="Yangi topshiriqni pastdagi + tugmasi bilan bering." />;
  return (
    <>
      {items.map((t) => (
        <Pressable key={t.id} accessibilityRole="button" onPress={() => router.push({ pathname: "/task/[id]", params: { id: t.id } })} style={({ pressed }) => [st.card, pressed && { opacity: 0.8 }]}>
          <View style={[st.stripe, { backgroundColor: t.assignment.subject.color || c.primary }]} />
          <View style={{ flex: 1, gap: 3 }}>
            <Text style={st.meta}>
              {t.assignment.schoolClass.name}
              {t.assignment.group ? ` · ${t.assignment.group.name}` : ""} · {t.assignment.subject.name}
            </Text>
            <Text style={st.title}>{t.title}</Text>
            <Text style={{ fontSize: 14, color: t.dueOn < today ? c.danger : c.fgSoft }}>Muddat: {dueLabel(t.dueOn, today)}</Text>
            <View style={st.track}>
              <View style={[st.fill, { width: `${t.counts.roster ? Math.round((t.counts.submitted / t.counts.roster) * 100) : 0}%` }]} />
            </View>
            <Text style={{ fontSize: 13, color: c.muted }}>
              Topshirgan {t.counts.submitted}/{t.counts.roster}
              {t.counts.reviewed ? ` · tekshirilgan ${t.counts.reviewed}` : ""}
            </Text>
          </View>
          {t.counts.waiting ? (
            <View style={st.count}>
              <Text style={{ color: "#fff", fontWeight: "800", fontSize: 13 }}>{t.counts.waiting}</Text>
            </View>
          ) : null}
          <Ionicons name="chevron-forward" size={18} color={c.muted} />
        </Pressable>
      ))}
    </>
  );
}

/** FAB sheet: pick the class-subject first, then the usual task form. */
function NewTask({ onClose, onDone, onError }: { onClose: () => void; onDone: () => Promise<void>; onError: (m: string) => void }) {
  const { data, error } = useLoad<{ items: Assignment[] }>("teacher/assignments");
  const [picked, setPicked] = useState<string | null>(null);
  return (
    <Sheet visible title="Yangi topshiriq" onClose={onClose}>
      <View style={{ gap: 8 }}>
        <Text style={{ fontSize: 14, fontWeight: "700", color: c.fgSoft }}>Sinf va fan</Text>
        {error ? <Text style={{ color: c.danger }}>{error}</Text> : null}
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
          {(data?.items ?? []).map((a) => (
            <Chip key={a.id} label={`${a.schoolClass.name}${a.group ? ` (${a.group})` : ""} · ${a.subject.name}`} active={picked === a.id} onPress={() => setPicked(a.id)} />
          ))}
        </View>
      </View>
      <TaskForm assignmentId={picked} today={todayIso()} onCancel={onClose} onDone={onDone} onError={onError} />
    </Sheet>
  );
}

const st = StyleSheet.create({
  hero: { flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: c.primary, borderRadius: 20, padding: 18 },
  heroLabel: { color: "rgba(255,255,255,0.85)", fontSize: 14, fontWeight: "600" },
  heroValue: { color: "#fff", fontSize: 34, fontWeight: "800" },
  heroSub: { color: "rgba(255,255,255,0.85)", fontSize: 13 },
  heroBox: { backgroundColor: "rgba(255,255,255,0.16)", borderRadius: 16, paddingVertical: 12, paddingHorizontal: 16, alignItems: "center" },
  heroBoxValue: { color: "#fff", fontSize: 26, fontWeight: "800" },
  heroBoxLabel: { color: "rgba(255,255,255,0.9)", fontSize: 12 },
  card: { flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: c.card, borderRadius: 16, borderWidth: 1, borderColor: c.border, padding: 14, paddingLeft: 18, overflow: "hidden" },
  stripe: { position: "absolute", left: 0, top: 0, bottom: 0, width: 5 },
  meta: { fontSize: 13, color: c.primary, fontWeight: "600" },
  title: { fontSize: 17, fontWeight: "800", color: c.fg },
  track: { height: 5, borderRadius: 3, backgroundColor: c.surface, overflow: "hidden", marginTop: 4 },
  fill: { height: 5, borderRadius: 3, backgroundColor: c.success },
  count: { minWidth: 26, height: 26, borderRadius: 13, backgroundColor: c.primary, alignItems: "center", justifyContent: "center", paddingHorizontal: 6 },
  fab: { position: "absolute", right: 20, width: 60, height: 60, borderRadius: 30, backgroundColor: c.primary, alignItems: "center", justifyContent: "center", elevation: 6, shadowColor: "#000", shadowOpacity: 0.2, shadowRadius: 8, shadowOffset: { width: 0, height: 4 } },
});
