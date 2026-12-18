import { useCallback, useEffect, useState } from "react";
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { router, useFocusEffect } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { Empty, ErrorView, Loading, useToast } from "../../components/ui";
import { AppBar, Sheet, SheetAction } from "../../components/shell";
import type { TaskListItem, Today, TodayItem } from "../../lib/api";
import { addDays, longDate, parseDate, time, todayIso, WEEKDAYS, weekdayIndex } from "../../lib/format";
import { c } from "../../lib/theme";
import { useLoad } from "../../lib/useLoad";

/** Minutes since midnight, refreshed every 30 s so the "now" stripe moves on its own. */
function useNowMinute() {
  const read = () => {
    const d = new Date();
    return d.getHours() * 60 + d.getMinutes();
  };
  const [now, setNow] = useState(read);
  useEffect(() => {
    const t = setInterval(() => setNow(read()), 30_000);
    return () => clearInterval(t);
  }, []);
  return now;
}

type State = "now" | "missed" | "done" | "upcoming";
/** Left stripe: orange while the lesson runs, red once it ended without attendance, blue when attendance is taken. */
const STRIPE: Record<State, string | null> = { now: c.warning, missed: c.danger, done: c.primary, upcoming: null };
const taken = (it: TodayItem) => it.students > 0 && it.attendanceMarked >= it.students;

function lessonState(it: TodayItem, day: string, today: string, now: number): State {
  const ended = day < today || (day === today && now >= it.endMinute);
  if (day === today && now >= it.startMinute && now < it.endMinute) return "now";
  if (!ended) return "upcoming";
  return taken(it) || it.students === 0 ? "done" : "missed";
}

export default function Home() {
  const [day, setDay] = useState(todayIso());
  const { data, error, loading, reload } = useLoad<Today>(`teacher/today?on=${day}`);
  const tasks = useLoad<{ items: TaskListItem[] }>("tasks?status=active");
  const [picked, setPicked] = useState<TodayItem | null>(null);
  const toast = useToast();
  const now = useNowMinute();
  const today = todayIso();
  useFocusEffect(
    useCallback(() => {
      void reload();
      void tasks.reload();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [reload]),
  );
  const monday = addDays(day, -weekdayIndex(day));
  const week = Array.from({ length: 6 }, (_, i) => addDays(monday, i));
  const waiting = tasks.data?.items.reduce((n, t) => n + t.counts.waiting, 0) ?? 0;

  const open = (slotId: string, date: string, sheet?: "topic") => router.push({ pathname: "/lesson/[slotId]", params: { slotId, date, ...(sheet ? { sheet } : {}) } });
  const tap = (it: TodayItem) => setPicked(it);

  return (
    <View style={{ flex: 1 }}>
      <AppBar
        title="Edunis"
        actions={[
          { icon: "stats-chart", label: "Davomat statistikasi", onPress: () => router.push("/stats") },
          { icon: "checkmark-done-circle-outline", label: "Topshiriqlar", onPress: () => router.push("/tasks"), badge: waiting },
        ]}
      />
      <View style={st.strip}>
        <Pressable accessibilityRole="button" accessibilityLabel="Oldingi hafta" onPress={() => setDay(addDays(day, -7))} style={st.arrow} hitSlop={6}>
          <Ionicons name="chevron-back" size={22} color={c.fgSoft} />
        </Pressable>
        {week.map((d) => {
          const active = d === day;
          const isToday = d === today;
          return (
            <Pressable
              key={d}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              accessibilityLabel={`${longDate(d)}${isToday ? ", bugun" : ""}`}
              onPress={() => setDay(d)}
              style={[st.day, active ? st.dayOn : isToday ? st.dayToday : null]}
            >
              <Text style={[st.dayName, active && { color: "#fff" }, !active && isToday && { color: c.primary }]}>{WEEKDAYS[weekdayIndex(d)]}</Text>
              <Text style={[st.dayNum, active && { color: "#fff" }, !active && isToday && { color: c.primary }]}>{parseDate(d).getDate()}</Text>
            </Pressable>
          );
        })}
        <Pressable accessibilityRole="button" accessibilityLabel="Keyingi hafta" onPress={() => setDay(addDays(day, 7))} style={st.arrow} hitSlop={6}>
          <Ionicons name="chevron-forward" size={22} color={c.fgSoft} />
        </Pressable>
      </View>

      {!data && error ? (
        <ErrorView message={error} onRetry={reload} />
      ) : !data ? (
        <Loading />
      ) : (
        <ScrollView contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 40 }} refreshControl={<RefreshControl refreshing={loading} onRefresh={reload} colors={[c.primary]} />}>
          {day !== today ? (
            <Pressable onPress={() => setDay(today)} hitSlop={8} style={st.backToday}>
              <Ionicons name="return-down-back" size={16} color={c.primary} />
              <Text style={{ color: c.primary, fontWeight: "700", fontSize: 14 }}>Bugunga qaytish</Text>
            </Pressable>
          ) : null}
          {data.items.length === 0 ? (
            <Empty icon="cafe-outline" title="Bu kunda dars yo'q" text="Boshqa kunni tanlang." />
          ) : (
            data.items.map((it, i) => <LessonCard key={it.slotId} it={it} n={i + 1} state={lessonState(it, day, today, now)} onPress={() => tap(it)} />)
          )}

        </ScrollView>
      )}

      <Sheet visible={!!picked} title={picked ? `${picked.schoolClass}${picked.group ? ` · ${picked.group}` : ""} · ${picked.subject.name}` : ""} onClose={() => setPicked(null)}>
        {picked ? (
          <View style={{ gap: 4 }}>
            <Text style={st.sheetMeta}>
              {longDate(day)} · {time(picked.startMinute)}–{time(picked.endMinute)}
              {picked.room ? ` · ${picked.room}` : ""} · {picked.students} o'quvchi
            </Text>
            <SheetAction
              icon="person-add"
              label="Davomat va baholash"
              hint={day > today ? "Dars hali boshlanmagan" : `Belgilangan: ${picked.attendanceMarked}/${picked.students}${picked.marks ? ` · ${picked.marks} baho` : ""}`}
              disabled={day > today}
              onPress={() => {
                setPicked(null);
                open(picked.slotId, day);
              }}
              tone={c.success}
            />
            <SheetAction
              icon="book"
              label="Mavzu va uyga vazifa"
              hint={picked.topic ? `Mavzu: ${picked.topic}` : "Mavzu hali yozilmagan"}
              onPress={() => {
                setPicked(null);
                open(picked.slotId, day, "topic");
              }}
            />
          </View>
        ) : null}
      </Sheet>
      {toast.node}
    </View>
  );
}

function LessonCard({ it, n, state, onPress }: { it: TodayItem; n: number; state: State; onPress: () => void }) {
  const stripe = STRIPE[state];
  const done = taken(it);
  const label = state === "upcoming" ? null : done ? "Davomat qilingan" : "Davomat qilinmagan";
  return (
    <Pressable accessibilityRole="button" accessibilityHint={label ?? undefined} onPress={onPress} style={({ pressed }) => [st.card, pressed && { opacity: 0.8 }]}>
      {stripe ? <View style={[st.stripe, { backgroundColor: stripe }]} /> : null}
      <View style={{ flex: 1, gap: 2 }}>
        <View style={st.cardTop}>
          <Text style={st.cardMeta} numberOfLines={1}>
            {n}-dars{it.room ? `, #${it.room}` : ""}
          </Text>
          <Text style={st.cardTime}>
            {time(it.startMinute)}–{time(it.endMinute)}
          </Text>
        </View>
        <Text style={st.cardClass}>
          {it.schoolClass}
          {it.group ? <Text style={st.cardGroup}> · {it.group}</Text> : null}
        </Text>
        <Text style={st.cardSubject} numberOfLines={1}>
          {it.subject.name}
        </Text>
        {state !== "upcoming" ? (
          <View style={st.cardFoot}>
            {label ? (
              <View style={[st.statePill, { backgroundColor: done ? c.primarySoft : c.dangerSoft }]}>
                <Ionicons name={done ? "checkmark-circle" : "alert-circle"} size={14} color={done ? c.primary : c.danger} />
                <Text style={[st.stateText, { color: done ? c.primary : c.danger }]}>{label}</Text>
              </View>
            ) : null}
            {state === "now" ? <Text style={[st.stateText, { color: c.warning }]}>Hozir davom etmoqda</Text> : null}
            <Mini ok={!!it.topic} label="Mavzu" />
            {it.marks ? <Mini ok label={`${it.marks} baho`} /> : null}
          </View>
        ) : null}
      </View>
    </Pressable>
  );
}

function Mini({ ok, label }: { ok: boolean; label: string }) {
  return (
    <View style={st.mini}>
      <Ionicons name={ok ? "checkmark-circle" : "ellipse-outline"} size={14} color={ok ? c.success : c.muted} />
      <Text style={{ fontSize: 13, color: ok ? c.success : c.muted, fontWeight: "600" }}>{label}</Text>
    </View>
  );
}

const st = StyleSheet.create({
  strip: { flexDirection: "row", alignItems: "center", backgroundColor: c.card, paddingVertical: 10, paddingHorizontal: 4, borderBottomWidth: 1, borderBottomColor: c.border },
  arrow: { width: 32, height: 48, alignItems: "center", justifyContent: "center" },
  day: { flex: 1, alignItems: "center", justifyContent: "center", borderRadius: 14, minHeight: 60, marginHorizontal: 2, borderWidth: 1.5, borderColor: "transparent" },
  dayOn: { backgroundColor: c.primary, borderColor: c.primary },
  dayToday: { borderColor: c.primary, backgroundColor: c.primarySoft },
  dayName: { fontSize: 13, color: c.muted, fontWeight: "600" },
  dayNum: { fontSize: 19, color: c.fg, fontWeight: "700", marginTop: 2 },
  backToday: { flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "flex-end" },
  card: { flexDirection: "row", backgroundColor: c.card, borderRadius: 16, borderWidth: 1, borderColor: c.border, paddingVertical: 14, paddingHorizontal: 18, overflow: "hidden" },
  stripe: { position: "absolute", left: 0, top: 0, bottom: 0, width: 5 },
  cardTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 },
  cardMeta: { flex: 1, fontSize: 14, color: c.primary, fontWeight: "600" },
  cardTime: { fontSize: 14, color: c.primary, fontWeight: "600" },
  cardClass: { fontSize: 24, fontWeight: "800", color: c.fg, marginTop: 2 },
  cardGroup: { fontSize: 15, fontWeight: "600", color: c.muted },
  cardSubject: { fontSize: 16, color: c.fgSoft },
  cardFoot: { flexDirection: "row", flexWrap: "wrap", gap: 10, marginTop: 8, alignItems: "center" },
  statePill: { flexDirection: "row", alignItems: "center", gap: 4, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 3 },
  stateText: { fontSize: 13, fontWeight: "700" },
  mini: { flexDirection: "row", alignItems: "center", gap: 4 },
  sheetMeta: { color: c.muted, fontSize: 14, textAlign: "center", marginBottom: 8 },
});
