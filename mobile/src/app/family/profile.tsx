import { formatPhone } from "../../lib/format";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import Constants from "expo-constants";
import { AppBar, Avatar } from "../../components/shell";
import { useAuth } from "../../lib/auth";
import { useFamily } from "../../lib/family";
import { c } from "../../lib/theme";

export default function FamilyProfile() {
  const { user, server, signOut } = useAuth();
  const fam = useFamily();
  if (!user) return null;
  return (
    <View style={{ flex: 1 }}>
      <AppBar title="Profil" />
      <ScrollView contentContainerStyle={{ padding: 16, gap: 14 }}>
        <View style={st.hero}>
          <Avatar name={user.name} size={84} />
          <Text style={st.name}>{user.name}</Text>
          {user.phone ? <Text style={{ color: c.muted, fontSize: 15 }}>{formatPhone(user.phone)}</Text> : null}
          <View style={st.role}>
            <Text style={{ color: c.primary, fontWeight: "700", fontSize: 13 }}>{fam.parent ? "Ota-ona" : "O'quvchi"}</Text>
          </View>
        </View>

        {fam.children.length ? (
          <View style={st.group}>
            <Text style={st.groupTitle}>{fam.parent ? "Farzandlarim" : "O'quvchi"}</Text>
            {fam.children.map((ch) => {
              const on = ch.id === fam.child?.id;
              return (
                <Pressable
                  key={ch.id}
                  accessibilityRole={fam.parent ? "radio" : "text"}
                  accessibilityState={{ selected: on }}
                  disabled={!fam.parent}
                  onPress={() => fam.pick(ch.id)}
                  style={({ pressed }) => [st.row, pressed && { backgroundColor: c.surface }]}
                >
                  <Avatar name={ch.fullName} size={40} />
                  <View style={{ flex: 1 }}>
                    <Text style={st.rowTitle}>{ch.fullName}</Text>
                    <Text style={st.rowSub}>
                      {ch.schoolClass ? `${ch.schoolClass.name}-sinf · ${ch.schoolClass.year}` : "Sinf biriktirilmagan"}
                      {ch.schoolClass?.homeroomTeacher ? `\nSinf rahbari: ${ch.schoolClass.homeroomTeacher}` : ""}
                    </Text>
                  </View>
                  {fam.parent && on ? <Ionicons name="checkmark-circle" size={22} color={c.primary} /> : null}
                </Pressable>
              );
            })}
          </View>
        ) : null}

        <View style={st.group}>
          <Row icon="lock-closed" label="Parolni o'zgartirish" onPress={() => router.push("/password")} />
          <View style={st.sep} />
          <Row icon="log-out-outline" label="Chiqish" onPress={() => void signOut()} danger />
        </View>
        <View style={[st.group, { padding: 14, gap: 4 }]}>
          <Text style={{ color: c.muted, fontSize: 13 }}>Server</Text>
          <Text style={{ color: c.fgSoft, fontSize: 15 }}>{server}</Text>
          <Text style={{ color: c.muted, fontSize: 13, marginTop: 6 }}>Ilova versiyasi {Constants.expoConfig?.version ?? ""}</Text>
        </View>
      </ScrollView>
    </View>
  );
}

function Row({ icon, label, onPress, danger }: { icon: keyof typeof Ionicons.glyphMap; label: string; onPress: () => void; danger?: boolean }) {
  const tone = danger ? c.danger : c.primary;
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [st.row, pressed && { backgroundColor: c.surface }]}>
      <View style={[st.rowIcon, { backgroundColor: tone + "1A" }]}>
        <Ionicons name={icon} size={20} color={tone} />
      </View>
      <Text style={{ flex: 1, fontSize: 16, fontWeight: "600", color: danger ? c.danger : c.fg }}>{label}</Text>
      <Ionicons name="chevron-forward" size={18} color={c.muted} />
    </Pressable>
  );
}

const st = StyleSheet.create({
  hero: { alignItems: "center", gap: 6, paddingVertical: 22, backgroundColor: c.card, borderRadius: 20, borderWidth: 1, borderColor: c.border },
  name: { fontSize: 20, fontWeight: "800", color: c.fg, marginTop: 8, textAlign: "center", paddingHorizontal: 16 },
  role: { backgroundColor: c.primarySoft, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 4, marginTop: 4 },
  group: { backgroundColor: c.card, borderRadius: 16, borderWidth: 1, borderColor: c.border, overflow: "hidden" },
  groupTitle: { fontSize: 13, fontWeight: "700", color: c.muted, paddingHorizontal: 14, paddingTop: 12 },
  sep: { height: 1, backgroundColor: c.border, marginLeft: 64 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, padding: 14, minHeight: 60 },
  rowIcon: { width: 38, height: 38, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  rowTitle: { fontSize: 16, fontWeight: "700", color: c.fg },
  rowSub: { fontSize: 13, color: c.muted, marginTop: 2, lineHeight: 18 },
});
