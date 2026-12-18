import { useState } from "react";
import { ScrollView, Text, View } from "react-native";
import { router } from "expo-router";
import { Button, Field, useToast } from "../components/ui";
import { AppBar } from "../components/shell";
import { api } from "../lib/api";
import { c } from "../lib/theme";

export default function Password() {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [again, setAgain] = useState("");
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const mismatch = again.length > 0 && again !== next;
  const save = async () => {
    setBusy(true);
    try {
      await api("auth/password", { current, next });
      toast.show("Parol o'zgartirildi");
      setTimeout(() => router.back(), 900);
    } catch (e) {
      toast.show((e as Error).message, "error");
    } finally {
      setBusy(false);
    }
  };
  return (
    <View style={{ flex: 1 }}>
      <AppBar title="Parolni o'zgartirish" back />
      <ScrollView contentContainerStyle={{ padding: 16, gap: 14 }} keyboardShouldPersistTaps="handled">
        <Field label="Joriy parol" value={current} onChangeText={setCurrent} secureTextEntry autoCapitalize="none" autoComplete="current-password" />
        <Field label="Yangi parol" value={next} onChangeText={setNext} secureTextEntry autoCapitalize="none" autoComplete="new-password" />
        <Field label="Yangi parolni takrorlang" value={again} onChangeText={setAgain} secureTextEntry autoCapitalize="none" autoComplete="new-password" />
        <Text style={{ color: mismatch ? c.danger : c.muted, fontSize: 14 }}>{mismatch ? "Parollar mos emas" : "Kamida 8 belgi. Boshqa qurilmalardagi seanslar yopiladi."}</Text>
        <Button title="Saqlash" onPress={save} busy={busy} disabled={!current || next.length < 8 || next !== again} />
      </ScrollView>
      {toast.node}
    </View>
  );
}
