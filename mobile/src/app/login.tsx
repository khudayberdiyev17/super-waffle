import { useState } from "react";
import { Image, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { Button, Field } from "../components/ui";
import { DEFAULT_SERVER, SAME_ORIGIN, useAuth } from "../lib/auth";
import { formatPhone, phoneDigits } from "../lib/format";
import { c } from "../lib/theme";

export default function Login() {
  const { server: saved, signIn } = useAuth();
  const [server, setServer] = useState(saved || DEFAULT_SERVER);
  const [showServer, setShowServer] = useState(!(saved || DEFAULT_SERVER));
  const [phone, setPhone] = useState("+998 ");
  const [password, setPassword] = useState("");
  const [hide, setHide] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    setError(null);
    setBusy(true);
    try {
      await signIn(server, phoneDigits(phone), password);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: c.bg }}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <ScrollView contentContainerStyle={st.wrap} keyboardShouldPersistTaps="handled">
          <Image source={require("../../assets/brand.png")} style={st.logo} resizeMode="contain" accessibilityIgnoresInvertColors />
          <Text style={st.title}>
            Edu<Text style={{ color: c.primary }}>NIS</Text>
          </Text>
          <Text style={st.sub}>O'qituvchi, ota-ona va o'quvchilar uchun</Text>

          <View style={{ gap: 16, marginTop: 28 }}>
            {showServer ? (
              <Field label="Maktab server manzili" value={server} onChangeText={setServer} placeholder="masalan: 192.168.1.10:5173" autoCapitalize="none" autoCorrect={false} keyboardType="url" />
            ) : null}
            <Field label="Telefon raqam" value={phone} onChangeText={(v) => setPhone(formatPhone(v) || "+998 ")} placeholder="+998 90 000 00 01" maxLength={17} keyboardType="phone-pad" autoComplete="tel" textContentType="telephoneNumber" />
            <View>
              <Field label="Parol" value={password} onChangeText={setPassword} secureTextEntry={hide} autoCapitalize="none" autoComplete="password" textContentType="password" onSubmitEditing={submit} />
              <Pressable accessibilityRole="button" accessibilityLabel={hide ? "Parolni ko'rsatish" : "Parolni yashirish"} onPress={() => setHide(!hide)} style={st.eye} hitSlop={8}>
                <Ionicons name={hide ? "eye-outline" : "eye-off-outline"} size={22} color={c.muted} />
              </Pressable>
            </View>
            {error ? (
              <View style={st.error} accessibilityLiveRegion="polite">
                <Ionicons name="alert-circle" size={18} color={c.danger} />
                <Text style={st.errorText}>{error}</Text>
              </View>
            ) : null}
            <Button title="Kirish" onPress={submit} busy={busy} disabled={phoneDigits(phone).length !== 13 || !password} />
            {!showServer && !SAME_ORIGIN ? (
              <Pressable onPress={() => setShowServer(true)} style={{ alignSelf: "center", padding: 8 }}>
                <Text style={{ color: c.primary, fontWeight: "600" }}>Server manzilini o'zgartirish</Text>
              </Pressable>
            ) : null}
          </View>
          <Text style={st.note}>Login va parolni maktab ma'muriyati beradi.</Text>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const st = StyleSheet.create({
  wrap: { flexGrow: 1, justifyContent: "center", padding: 24, maxWidth: 480, width: "100%", alignSelf: "center" },
  logo: { width: 84, height: 84, borderRadius: 20, alignSelf: "center" },
  title: { fontSize: 28, fontWeight: "800", color: c.fg, textAlign: "center", marginTop: 14 },
  sub: { fontSize: 16, color: c.muted, textAlign: "center", marginTop: 4 },
  eye: { position: "absolute", right: 12, bottom: 13 },
  error: { flexDirection: "row", gap: 8, backgroundColor: c.dangerSoft, borderRadius: 10, padding: 12, alignItems: "flex-start" },
  errorText: { color: c.danger, flex: 1, fontSize: 15 },
  note: { color: c.muted, textAlign: "center", marginTop: 28, fontSize: 14 },
});
