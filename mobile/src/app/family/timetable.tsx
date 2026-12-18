import { useEffect, useRef, useState, type ComponentRef } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { FamilyScreen } from "../../components/familyKit";
import { Chip, Empty, ErrorView, Loading } from "../../components/ui";
import type { CabinetChild, CabinetTimetable } from "../../lib/api";
import { time, todayIso, weekdayIndex } from "../../lib/format";
import { c } from "../../lib/theme";
import { useLoad } from "../../lib/useLoad";

const DAYS = ["Dushanba", "Seshanba", "Chorshanba", "Payshanba", "Juma", "Shanba"];

export default function Timetable() {
  return <FamilyScreen title="Dars jadvali">{(child) => <Body child={child} />}</FamilyScreen>;
}

function Body({ child }: { child: CabinetChild }) {
  const [day, setDay] = useState(Math.min(weekdayIndex(todayIso()), 5) + 1);
  const { data, error, reload } = useLoad<CabinetTimetable>(`cabinet/${child.id}/timetable`);
  const strip = useRef<ComponentRef<typeof ScrollView>>(null);
  // Keep the chosen day's chip in view (Thursday–Saturday start off-screen on a phone).
  useEffect(() => {
    if (data) strip.current?.scrollTo({ x: Math.max(0, (day - 2) * 110), animated: false });
  }, [data, day]);
  if (error && !data) return <ErrorView message={error} onRetry={() => void reload()} />;
  if (!data) return <Loading />;
  const slots = data.slots.filter((s) => s.weekday === day);
  const periodOf = (m: number) => data.periods.find((p) => p.startMinute === m)?.number;
  return (
    <>
      <ScrollView ref={strip} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
        {DAYS.map((d, i) => (
          <Chip key={d} label={`${d} (${data.slots.filter((s) => s.weekday === i + 1).length})`} active={day === i + 1} onPress={() => setDay(i + 1)} />
        ))}
      </ScrollView>
      <Text style={st.dayTitle}>
        {DAYS[day - 1]} · {slots.length} ta dars
      </Text>
      {slots.length ? (
        slots.map((s) => {
          const n = periodOf(s.startMinute);
          return (
            <View key={s.id} style={st.row}>
              <View style={[st.num, { backgroundColor: s.subject.color + "1A" }]}>
                <Text style={[st.numText, { color: s.subject.color }]}>{n ?? "•"}</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={st.subject}>
                  {s.subject.name}
                  {s.group ? ` · ${s.group}` : ""}
                </Text>
                <Text style={st.meta}>
                  {s.teacher}
                  {s.room ? ` · ${s.room}` : ""}
                </Text>
              </View>
              <View style={{ alignItems: "flex-end" }}>
                <Text style={st.time}>{time(s.startMinute)}</Text>
                <Text style={st.meta}>{time(s.endMinute)}</Text>
              </View>
            </View>
          );
        })
      ) : (
        <Empty icon="sunny-outline" title="Bu kunda dars yo'q" />
      )}
    </>
  );
}

const st = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: c.card, borderRadius: 14, borderWidth: 1, borderColor: c.border, padding: 12, minHeight: 64 },
  num: { width: 40, height: 40, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  numText: { fontSize: 17, fontWeight: "800" },
  subject: { fontSize: 16, fontWeight: "700", color: c.fg },
  meta: { fontSize: 13, color: c.muted, marginTop: 1 },
  time: { fontSize: 15, fontWeight: "800", color: c.fg },
  dayTitle: { fontSize: 17, fontWeight: "800", color: c.fg },
});
