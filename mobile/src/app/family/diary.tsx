import { useEffect, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { FamilyScreen, LessonRow } from "../../components/familyKit";
import { Empty, ErrorView, Loading } from "../../components/ui";
import type { CabinetChild, DiaryWeek } from "../../lib/api";
import { useFamily } from "../../lib/family";
import { addDays, longDate, parseDate, todayIso, WEEKDAYS, weekdayIndex } from "../../lib/format";
import { c } from "../../lib/theme";
import { useLoad } from "../../lib/useLoad";

const mondayOf = (d: string) => addDays(d, -weekdayIndex(d));

export default function Diary() {
  return (
    <FamilyScreen title="Kundalik" scroll={false}>
      {(child) => <Body child={child} />}
    </FamilyScreen>
  );
}

function Body({ child }: { child: CabinetChild }) {
  const fam = useFamily();
  const today = todayIso();
  const [day, setDay] = useState(today);
  const week = mondayOf(day);
  const { data, error, reload } = useLoad<DiaryWeek>(`cabinet/${child.id}/diary?week=${week}`);
  // Sunday has no lessons: open the diary on Monday's week instead.
  useEffect(() => {
    if (weekdayIndex(today) === 6) setDay(addDays(today, 1));
  }, [today]);
  const days = Array.from({ length: 6 }, (_, i) => addDays(week, i));
  const lessons = data?.days.find((d) => d.date === day)?.lessons ?? [];
  return (
    <View style={{ flex: 1 }}>
      <View style={st.strip}>
        <View style={st.stripHead}>
          <Pressable accessibilityRole="button" accessibilityLabel="Oldingi hafta" hitSlop={8} onPress={() => setDay(addDays(day, -7))} style={st.arrow}>
            <Ionicons name="chevron-back" size={22} color={c.primary} />
          </Pressable>
          <Text style={st.range}>
            {longDate(week)} – {longDate(addDays(week, 5))}
          </Text>
          <Pressable accessibilityRole="button" accessibilityLabel="Keyingi hafta" hitSlop={8} onPress={() => setDay(addDays(day, 7))} style={st.arrow}>
            <Ionicons name="chevron-forward" size={22} color={c.primary} />
          </Pressable>
        </View>
        <View style={st.days}>
          {days.map((d, i) => {
            const on = d === day,
              isToday = d === today;
            return (
              <Pressable
                key={d}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                accessibilityLabel={`${WEEKDAYS[i]}, ${longDate(d)}`}
                onPress={() => setDay(d)}
                style={[st.day, on && { backgroundColor: c.primary }, !on && isToday && { borderColor: c.primary }]}
              >
                <Text style={[st.dayName, on && { color: "#fff" }]}>{WEEKDAYS[i]}</Text>
                <Text style={[st.dayNum, on && { color: "#fff" }]}>{parseDate(d).getDate()}</Text>
              </Pressable>
            );
          })}
        </View>
        {week !== mondayOf(today) || day !== today ? (
          <Pressable accessibilityRole="button" onPress={() => setDay(weekdayIndex(today) === 6 ? addDays(today, 1) : today)} hitSlop={6}>
            <Text style={st.back}>Bugunga qaytish</Text>
          </Pressable>
        ) : null}
      </View>
      {error && !data ? (
        <ErrorView message={error} onRetry={() => void reload()} />
      ) : !data ? (
        <Loading />
      ) : (
        <ScrollView contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 40 }}>
          <Text style={st.dayTitle}>
            {WEEKDAYS[weekdayIndex(day)]}, {longDate(day)}
          </Text>
          {lessons.length ? lessons.map((l) => <LessonRow key={l.slotId} l={l} max={fam.maxMark} />) : <Empty icon="sunny-outline" title="Bu kunda dars yo'q" />}
        </ScrollView>
      )}
    </View>
  );
}

const st = StyleSheet.create({
  strip: { backgroundColor: c.card, borderBottomWidth: 1, borderBottomColor: c.border, paddingHorizontal: 12, paddingBottom: 12, paddingTop: 8, gap: 8 },
  stripHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  arrow: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  range: { fontSize: 16, fontWeight: "700", color: c.fg },
  days: { flexDirection: "row", gap: 6 },
  day: { flex: 1, alignItems: "center", paddingVertical: 8, borderRadius: 12, borderWidth: 1.5, borderColor: "transparent", backgroundColor: c.surface, minHeight: 56, justifyContent: "center" },
  dayName: { fontSize: 13, fontWeight: "600", color: c.muted },
  dayNum: { fontSize: 18, fontWeight: "800", color: c.fg },
  back: { color: c.primary, fontWeight: "700", textAlign: "center", fontSize: 14 },
  dayTitle: { fontSize: 17, fontWeight: "800", color: c.fg },
});
