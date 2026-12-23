import { useState } from "react";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { CoinRow, CoinValue, num } from "../../components/coin";
import { AppBar } from "../../components/shell";
import { Button, Card, Chip, Empty, ErrorView, Field, Loading, useToast } from "../../components/ui";
import { api, type TeacherCoins } from "../../lib/api";
import { c } from "../../lib/theme";
import { useLoad } from "../../lib/useLoad";

const REASONS = ["Darsda faol qatnashdi", "Do'stiga yordam berdi", "Qiyin masalani yechdi", "Tozalik va tartib uchun"];

/** A teacher rewards pupils they teach, within the monthly limit set by the school. */
export default function GiveCoins() {
  const { data, error, reload } = useLoad<TeacherCoins>("coins/teacher");
  const [groupId, setGroupId] = useState<string | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const [amount, setAmount] = useState("5");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const group = data?.groups.find((g) => g.id === groupId) ?? data?.groups[0];
  const left = Math.max(0, (data?.limit ?? 0) - (data?.used ?? 0));
  const total = picked.length * (Number(amount) || 0);
  const give = async () => {
    setBusy(true);
    try {
      await api("coins/give", { studentIds: picked, amount: Number(amount), reason });
      toast.show("Coin berildi");
      setPicked([]);
      setReason("");
      await reload();
    } catch (e) {
      toast.show((e as Error).message, "error");
    } finally {
      setBusy(false);
    }
  };
  return (
    <View style={{ flex: 1 }}>
      <AppBar title="Coin berish" />
      {!data ? (
        error ? (
          <ErrorView message={error} onRetry={() => void reload()} />
        ) : (
          <Loading />
        )
      ) : !group ? (
        <Empty icon="people-outline" title="Sizga sinf biriktirilmagan" />
      ) : (
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 60 }}>
            <Card style={st.limit}>
              <Text style={{ color: "#92400E", fontWeight: "600", flex: 1 }}>Bu oy qolgan limitingiz</Text>
              <CoinValue value={left} size={20} color="#78350F" />
            </Card>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
              {data.groups.map((g) => (
                <Chip
                  key={g.id}
                  label={g.name}
                  active={g.id === group.id}
                  onPress={() => {
                    setGroupId(g.id);
                    setPicked([]);
                  }}
                />
              ))}
            </ScrollView>
            <Card style={{ padding: 0 }}>
              {group.students.map((s, i) => {
                const on = picked.includes(s.id);
                return (
                  <Pressable key={s.id} accessibilityRole="checkbox" accessibilityState={{ checked: on }} onPress={() => setPicked((p) => (on ? p.filter((x) => x !== s.id) : [...p, s.id]))} style={[st.pupil, i > 0 && { borderTopWidth: 1, borderTopColor: c.border }]}>
                    <Ionicons name={on ? "checkbox" : "square-outline"} size={24} color={on ? c.primary : c.muted} />
                    <Text style={{ flex: 1, fontSize: 16, color: c.fg, fontWeight: on ? "700" : "500" }}>{s.fullName}</Text>
                  </Pressable>
                );
              })}
            </Card>
            <Field label={`Har biriga nechta coin (1–${data.maxOnce})`} keyboardType="number-pad" value={amount} onChangeText={(v) => setAmount(v.replace(/\D/g, "").slice(0, 4))} />
            <Field label="Nima uchun (o'quvchi ko'radi)" value={reason} onChangeText={setReason} maxLength={150} />
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
              {REASONS.map((r) => (
                <Chip key={r} label={r} active={reason === r} onPress={() => setReason(r)} />
              ))}
            </View>
            {total > left ? <Text style={{ color: c.danger, fontWeight: "600" }}>Limit yetmaydi: {num(left)} coin qoldi</Text> : null}
            <Button title={picked.length ? `${picked.length} o'quvchiga jami ${num(total)} coin` : "O'quvchini tanlang"} busy={busy} disabled={!picked.length || !total || total > left || reason.trim().length < 3} onPress={() => void give()} />
            {data.recent.length ? <Text style={{ fontSize: 17, fontWeight: "800", color: c.fg }}>Oxirgi berganlarim</Text> : null}
            {data.recent.map((e) => (
              <CoinRow key={e.id} e={e} title={e.student} />
            ))}
          </ScrollView>
        </KeyboardAvoidingView>
      )}
      {toast.node}
    </View>
  );
}

const st = StyleSheet.create({
  limit: { flexDirection: "row", alignItems: "center", backgroundColor: "#FFFBEB", borderColor: "#FCD34D" },
  pupil: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 52, paddingHorizontal: 14 },
});
