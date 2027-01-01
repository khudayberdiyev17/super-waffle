import { useState } from "react";
import { Linking, Platform, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { FamilyScreen } from "../../components/familyKit";
import { Button, Card, useToast } from "../../components/ui";
import { gameLink } from "../../lib/api";
import { c } from "../../lib/theme";

const FACTS: { icon: keyof typeof Ionicons.glyphMap; text: string }[] = [
  { icon: "hammer", text: "Qal'angni qur, konlardan oltin yig', devor bilan o'ra." },
  { icon: "flame", text: "Tizim coinlaring o'yinda oltinga aylanadi. Ularni har kuni kirib yig'asan." },
  { icon: "time", text: "Dars vaqtida va kechasi o'yin yopiq. Konlar baribir ishlayveradi." },
];

/** Door to NIS GAME. The game is a web page, so it opens in the phone's browser and needs no new app version. */
export default function GameScreen() {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const play = async () => {
    setBusy(true);
    try {
      const url = await gameLink();
      if (Platform.OS === "web") window.location.assign(url);
      else await Linking.openURL(url);
    } catch (e) {
      toast.show((e as Error).message, "error");
    } finally {
      setBusy(false);
    }
  };
  return (
    <View style={{ flex: 1 }}>
      <FamilyScreen title="NIS GAME">
        {() => (
          <>
            <View style={st.hero}>
              <Ionicons name="shield" size={64} color="#FFD75E" />
              <Text style={st.name}>NIS GAME</Text>
              <Text style={st.sub}>O'z qal'angni qur</Text>
            </View>
            <Card style={{ gap: 14 }}>
              {FACTS.map((f) => (
                <View key={f.icon} style={st.fact}>
                  <Ionicons name={f.icon} size={22} color="#0E7C86" />
                  <Text style={st.text}>{f.text}</Text>
                </View>
              ))}
            </Card>
            <Button title="O'ynash" busy={busy} onPress={() => void play()} />
          </>
        )}
      </FamilyScreen>
      {toast.node}
    </View>
  );
}

const st = StyleSheet.create({
  hero: { backgroundColor: "#0E7C86", borderRadius: 20, paddingVertical: 30, alignItems: "center", gap: 6 },
  name: { color: "#fff", fontSize: 28, fontWeight: "900" },
  sub: { color: "#D5F1EF", fontSize: 16, fontWeight: "600" },
  fact: { flexDirection: "row", gap: 12, alignItems: "center" },
  text: { flex: 1, fontSize: 15, lineHeight: 21, color: c.fgSoft },
});
