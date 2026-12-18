import { StyleSheet, Text, View } from "react-native";
import { AttPill, FamilyScreen, SectionTitle } from "../../components/familyKit";
import { Tile } from "../../components/shell";
import { Card, Empty, ErrorView, Loading } from "../../components/ui";
import type { CabinetAttendance, CabinetChild } from "../../lib/api";
import { longDate, MONTHS, time } from "../../lib/format";
import { ATT, c } from "../../lib/theme";
import { useLoad } from "../../lib/useLoad";

export default function Attendance() {
  return <FamilyScreen title="Davomat">{(child) => <Body child={child} />}</FamilyScreen>;
}

function Body({ child }: { child: CabinetChild }) {
  const { data, error, reload } = useLoad<CabinetAttendance>(`cabinet/${child.id}/attendance`);
  if (error && !data) return <ErrorView message={error} onRetry={() => void reload()} />;
  if (!data) return <Loading />;
  const n = data.counts;
  const rate = data.total ? Math.round(((n.PRESENT + n.LATE) / data.total) * 100) : null;
  return (
    <>
      <View style={st.hero}>
        <Text style={st.heroLabel}>O'quv yili bo'yicha qatnashish</Text>
        <Text style={st.heroValue}>{rate == null ? "—" : `${rate}%`}</Text>
        <View style={st.bar}>
          {(["PRESENT", "LATE", "EXCUSED", "ABSENT"] as const).map((k) =>
            n[k] ? <View key={k} style={{ flex: n[k], backgroundColor: ATT[k].fg }} /> : null,
          )}
        </View>
        <Text style={st.heroSub}>{data.total} ta dars belgilangan</Text>
      </View>
      <View style={{ flexDirection: "row", gap: 10 }}>
        <Tile icon="checkmark-circle" value={n.PRESENT} label="Keldi" fg={ATT.PRESENT.fg} bg={ATT.PRESENT.bg} />
        <Tile icon="time" value={n.LATE} label="Kechikdi" fg={ATT.LATE.fg} bg={ATT.LATE.bg} />
      </View>
      <View style={{ flexDirection: "row", gap: 10 }}>
        <Tile icon="document-text" value={n.EXCUSED} label="Sababli" fg={ATT.EXCUSED.fg} bg={ATT.EXCUSED.bg} />
        <Tile icon="close-circle" value={n.ABSENT} label="Kelmadi" fg={ATT.ABSENT.fg} bg={ATT.ABSENT.bg} />
      </View>

      {data.months.length ? (
        <>
          <SectionTitle title="Oylar kesimida" />
          <Card style={{ gap: 12 }}>
            {[...data.months].reverse().map((m) => {
              const total = m.PRESENT + m.LATE + m.ABSENT + m.EXCUSED;
              const missed = m.ABSENT + m.EXCUSED;
              const month = MONTHS[Number(m.month.slice(5, 7)) - 1];
              return (
                <View key={m.month} style={{ gap: 6 }}>
                  <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
                    <Text style={st.month}>{month[0].toUpperCase() + month.slice(1)}</Text>
                    <Text style={st.monthSub}>
                      {total ? Math.round(((m.PRESENT + m.LATE) / total) * 100) : 0}% · {missed} qoldirgan
                      {m.LATE ? ` · ${m.LATE} kechikkan` : ""}
                    </Text>
                  </View>
                  <View style={[st.bar, { height: 8 }]}>
                    {(["PRESENT", "LATE", "EXCUSED", "ABSENT"] as const).map((k) =>
                      m[k] ? <View key={k} style={{ flex: m[k], backgroundColor: ATT[k].fg }} /> : null,
                    )}
                  </View>
                </View>
              );
            })}
          </Card>
        </>
      ) : null}

      <SectionTitle title="Qoldirilgan va kechikkan darslar" />
      {data.items.length ? (
        <Card style={{ padding: 0 }}>
          {data.items.map((it, i) => (
            <View key={it.id} style={[st.row, i > 0 && { borderTopWidth: 1, borderTopColor: c.border }]}>
              <View style={[st.dot, { backgroundColor: it.subject.color }]} />
              <View style={{ flex: 1 }}>
                <Text style={st.subject}>{it.subject.name}</Text>
                <Text style={st.monthSub}>
                  {longDate(it.date)} · {time(it.startMinute)}
                </Text>
              </View>
              <AttPill status={it.status} />
            </View>
          ))}
        </Card>
      ) : (
        <Empty icon="happy-outline" tone={c.success} title="Qoldirilgan dars yo'q" text="Barakalla! Hamma darslarga vaqtida kelgan." />
      )}
    </>
  );
}

const st = StyleSheet.create({
  hero: { backgroundColor: c.card, borderRadius: 18, borderWidth: 1, borderColor: c.border, padding: 16, gap: 8 },
  heroLabel: { fontSize: 13, color: c.muted, fontWeight: "600" },
  heroValue: { fontSize: 34, fontWeight: "800", color: c.fg },
  heroSub: { fontSize: 13, color: c.muted },
  bar: { flexDirection: "row", height: 10, borderRadius: 5, overflow: "hidden", backgroundColor: c.surface, gap: 2 },
  month: { fontSize: 15, fontWeight: "700", color: c.fg },
  monthSub: { fontSize: 13, color: c.muted },
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 14, paddingVertical: 10, minHeight: 56 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  subject: { fontSize: 15, fontWeight: "700", color: c.fg },
});
