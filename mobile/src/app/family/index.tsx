import { Pressable, StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { FamilyScreen, LessonRow, MarkBadge, SectionTitle } from "../../components/familyKit";
import { Avatar, Tile } from "../../components/shell";
import { Card, Empty, ErrorView, Loading } from "../../components/ui";
import type { CabinetChild, Overview } from "../../lib/api";
import { useFamily, money } from "../../lib/family";
import { longDate, todayIso, WEEKDAYS, weekdayIndex } from "../../lib/format";
import { c } from "../../lib/theme";
import { useLoad } from "../../lib/useLoad";

export default function FamilyHome() {
  return <FamilyScreen title="Asosiy">{(child) => <Body child={child} />}</FamilyScreen>;
}

function Body({ child }: { child: CabinetChild }) {
  const fam = useFamily();
  const { data, error, reload } = useLoad<Overview>(`cabinet/${child.id}/overview`);
  if (error && !data) return <ErrorView message={error} onRetry={() => void reload()} />;
  if (!data) return <Loading />;
  const t = todayIso();
  const att = data.attendance;
  const rate = att.total ? Math.round(((att.present + att.late) / att.total) * 100) : null;
  return (
    <>
      <View style={st.hero}>
        <Avatar name={child.fullName} size={58} />
        <View style={{ flex: 1 }}>
          <Text style={st.heroName} numberOfLines={2}>
            {child.fullName}
          </Text>
          <Text style={st.heroSub}>
            {data.schoolClass ? `${data.schoolClass.name}-sinf · ${data.schoolClass.year}` : "Sinf biriktirilmagan"}
          </Text>
          {data.schoolClass?.homeroomTeacher ? <Text style={st.heroSub}>Sinf rahbari: {data.schoolClass.homeroomTeacher}</Text> : null}
        </View>
      </View>

      <View style={{ flexDirection: "row", gap: 10 }}>
        <Tile icon="star" value={data.average ?? "—"} label="O'rtacha baho" fg={c.primary} bg={c.primarySoft} />
        <Tile icon="calendar" value={rate == null ? "—" : `${rate}%`} label="Davomat" fg={c.success} bg={c.successSoft} />
        <Tile icon="close-circle" value={att.absent} label="Kelmagan" fg={c.danger} bg={c.dangerSoft} />
      </View>

      {data.balance ? (
        <Pressable accessibilityRole="button" onPress={() => router.push("/family/payments")} style={({ pressed }) => [st.money, pressed && { opacity: 0.85 }]}>
          <View style={[st.moneyIcon, { backgroundColor: data.balance.balance > 0 ? c.dangerSoft : c.successSoft }]}>
            <Ionicons name="wallet" size={22} color={data.balance.balance > 0 ? c.danger : c.success} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={st.moneyLabel}>{data.balance.balance > 0 ? "To'lov qarzi" : "To'lov holati"}</Text>
            <Text style={[st.moneyValue, { color: data.balance.balance > 0 ? c.danger : c.success }]}>
              {data.balance.balance > 0 ? money(data.balance.balance) : data.balance.balance < 0 ? `Oldindan to'langan: ${money(-data.balance.balance)}` : "Qarz yo'q"}
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={c.muted} />
        </Pressable>
      ) : null}

      <SectionTitle
        title={`Bugungi darslar · ${WEEKDAYS[weekdayIndex(t)]}, ${longDate(t)}`}
      />
      {data.today.length ? (
        data.today.map((l) => <LessonRow key={l.slotId} l={l} max={fam.maxMark} />)
      ) : (
        <Card>
          <Text style={{ color: c.muted, textAlign: "center" }}>Bugun dars yo'q</Text>
        </Card>
      )}

      <SectionTitle
        title="So'nggi baholar"
        right={
          <Pressable accessibilityRole="link" onPress={() => router.push("/family/marks")} hitSlop={8}>
            <Text style={st.link}>Barchasi</Text>
          </Pressable>
        }
      />
      {data.marks.length ? (
        <Card style={{ padding: 0 }}>
          {data.marks.map((m, i) => (
            <View key={m.id} style={[st.markRow, i > 0 && st.sep]}>
              <View style={[st.dot, { backgroundColor: m.subject.color }]} />
              <View style={{ flex: 1 }}>
                <Text style={st.markSubject}>{m.subject.name}</Text>
                <Text style={st.markDate}>
                  {longDate(m.date)}
                  {m.comment ? ` · ${m.comment}` : ""}
                </Text>
              </View>
              <MarkBadge mark={m.mark} max={fam.maxMark} />
            </View>
          ))}
        </Card>
      ) : (
        <Card>
          <Text style={{ color: c.muted, textAlign: "center" }}>Hali baho qo'yilmagan</Text>
        </Card>
      )}

      <SectionTitle title="Uyga vazifalar (7 kun)" />
      {data.homework.length ? (
        data.homework.map((h) => (
          <Card key={h.id} style={{ gap: 6 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <View style={[st.dot, { backgroundColor: h.subject.color }]} />
              <Text style={st.markSubject}>{h.subject.name}</Text>
              <Text style={[st.markDate, { marginLeft: "auto" }]}>{longDate(h.date)}</Text>
            </View>
            <Text style={{ color: c.fgSoft, fontSize: 15, lineHeight: 21 }}>{h.text}</Text>
          </Card>
        ))
      ) : (
        <Empty icon="home-outline" title="Uyga vazifa yo'q" text="So'nggi bir haftada uyga vazifa berilmagan." />
      )}
    </>
  );
}

const st = StyleSheet.create({
  hero: { flexDirection: "row", alignItems: "center", gap: 14, backgroundColor: c.card, borderRadius: 18, borderWidth: 1, borderColor: c.border, padding: 16 },
  heroName: { fontSize: 19, fontWeight: "800", color: c.fg },
  heroSub: { fontSize: 14, color: c.muted, marginTop: 2 },
  money: { flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: c.card, borderRadius: 14, borderWidth: 1, borderColor: c.border, padding: 14, minHeight: 64 },
  moneyIcon: { width: 44, height: 44, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  moneyLabel: { fontSize: 13, color: c.muted, fontWeight: "600" },
  moneyValue: { fontSize: 17, fontWeight: "800", marginTop: 2 },
  link: { color: c.primary, fontWeight: "700", fontSize: 15 },
  markRow: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 14, paddingVertical: 10, minHeight: 56 },
  sep: { borderTopWidth: 1, borderTopColor: c.border },
  dot: { width: 10, height: 10, borderRadius: 5 },
  markSubject: { fontSize: 15, fontWeight: "700", color: c.fg },
  markDate: { fontSize: 13, color: c.muted, marginTop: 1 },
});
