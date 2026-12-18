import { StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { FamilyScreen, SectionTitle } from "../../components/familyKit";
import { Card, Empty, ErrorView, Loading } from "../../components/ui";
import type { CabinetChild, CabinetPayments } from "../../lib/api";
import { money, useFamily } from "../../lib/family";
import { longDate, MONTHS } from "../../lib/format";
import { c } from "../../lib/theme";
import { useLoad } from "../../lib/useLoad";

const monthName = (ym: string) => `${MONTHS[Number(ym.slice(5, 7)) - 1]} ${ym.slice(0, 4)}`;
const METHOD: Record<string, string> = { CASH: "naqd", CARD: "karta", BANK: "bank", ONLINE: "onlayn" };

export default function Payments() {
  const fam = useFamily();
  return (
    <FamilyScreen title="To'lovlar">
      {(child) => (fam.parent ? <Body child={child} /> : <Empty icon="lock-closed-outline" title="To'lovlar faqat ota-onaga ko'rinadi" />)}
    </FamilyScreen>
  );
}

function Body({ child }: { child: CabinetChild }) {
  const { data, error, reload } = useLoad<CabinetPayments>(`cabinet/${child.id}/payments`);
  if (error && !data) return <ErrorView message={error} onRetry={() => void reload()} />;
  if (!data) return <Loading />;
  const debt = data.summary.balance;
  return (
    <>
      <View style={[st.hero, { backgroundColor: debt > 0 ? c.danger : c.success }]}>
        <Text style={st.heroLabel}>{debt > 0 ? "Joriy qarz" : debt < 0 ? "Oldindan to'langan" : "Qarz yo'q"}</Text>
        <Text style={st.heroValue}>{money(Math.abs(debt))}</Text>
        <View style={st.heroRow}>
          <View>
            <Text style={st.heroSmall}>Hisoblangan</Text>
            <Text style={st.heroSmallValue}>{money(data.summary.charged)}</Text>
          </View>
          <View style={{ alignItems: "flex-end" }}>
            <Text style={st.heroSmall}>To'langan</Text>
            <Text style={st.heroSmallValue}>{money(data.summary.paid)}</Text>
          </View>
        </View>
      </View>

      {data.contracts.length ? (
        <>
          <SectionTitle title="Shartnomalar" />
          {data.contracts.map((k) => (
            <Card key={k.id} style={{ gap: 4 }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <Ionicons name="document-text" size={18} color={c.primary} />
                <Text style={st.title}>№ {k.number}</Text>
                <Text style={[st.meta, { marginLeft: "auto" }]}>{k.year.name}</Text>
              </View>
              <Text style={st.meta}>
                {monthName(k.startsOn)} – {monthName(k.endsOn)}
                {k.closedAt ? " · yopilgan" : ""}
              </Text>
              <Text style={st.body}>
                Oylik: <Text style={{ fontWeight: "800" }}>{money(k.monthlyFee)}</Text>
                {k.discount ? ` · chegirma ${money(k.discount)}` : ""}
              </Text>
            </Card>
          ))}
        </>
      ) : null}

      <SectionTitle title="Hisob-kitob tarixi" />
      {data.entries.length ? (
        <Card style={{ padding: 0 }}>
          {data.entries.map((e, i) => {
            const pay = e.type === "PAYMENT";
            const tone = pay ? c.success : e.type === "REFUND" ? c.warning : c.fgSoft;
            return (
              <View key={e.id} style={[st.row, i > 0 && { borderTopWidth: 1, borderTopColor: c.border }]}>
                <View style={[st.icon, { backgroundColor: tone + "1A" }]}>
                  <Ionicons name={pay ? "arrow-down" : e.type === "REFUND" ? "arrow-up" : "receipt-outline"} size={18} color={tone} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={st.title}>{pay ? "To'lov" : e.type === "REFUND" ? "Qaytarildi" : `Hisoblandi · ${e.month ? monthName(e.month) : ""}`}</Text>
                  <Text style={st.meta}>
                    {longDate(e.date)} {e.date.slice(0, 4)}
                    {e.method ? ` · ${METHOD[e.method] ?? e.method.toLowerCase()}` : ""}
                  </Text>
                </View>
                <Text style={[st.amount, { color: tone }]}>
                  {pay ? "+" : e.type === "REFUND" ? "−" : ""}
                  {money(e.amount)}
                </Text>
              </View>
            );
          })}
        </Card>
      ) : (
        <Empty icon="wallet-outline" title="Hisob-kitob yo'q" />
      )}
    </>
  );
}

const st = StyleSheet.create({
  hero: { borderRadius: 18, padding: 18, gap: 4 },
  heroLabel: { color: "rgba(255,255,255,0.9)", fontSize: 14, fontWeight: "600" },
  heroValue: { color: "#fff", fontSize: 30, fontWeight: "800" },
  heroRow: { flexDirection: "row", justifyContent: "space-between", marginTop: 10 },
  heroSmall: { color: "rgba(255,255,255,0.85)", fontSize: 12 },
  heroSmallValue: { color: "#fff", fontSize: 15, fontWeight: "700" },
  title: { fontSize: 15, fontWeight: "700", color: c.fg },
  meta: { fontSize: 13, color: c.muted },
  body: { fontSize: 15, color: c.fgSoft },
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 14, paddingVertical: 10, minHeight: 60 },
  icon: { width: 38, height: 38, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  amount: { fontSize: 15, fontWeight: "800" },
});
