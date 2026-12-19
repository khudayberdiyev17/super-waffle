import { useState } from "react";
import { ActivityIndicator, Linking, Platform, Pressable, StyleSheet, Text } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { fileLink } from "../lib/api";
import { c } from "../lib/theme";

/** A file attached to a task or an answer; a tap downloads it through the phone's browser. */
export function FileLink({ file, onError }: { file: { id: string; name: string }; onError: (m: string) => void }) {
  const [busy, setBusy] = useState(false);
  const open = async () => {
    setBusy(true);
    try {
      const url = await fileLink(file.id);
      // The server answers with an attachment, so on the web the page stays open (and no pop-up is blocked).
      if (Platform.OS === "web") window.location.assign(url);
      else await Linking.openURL(url);
    } catch (e) {
      onError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Pressable onPress={() => void open()} disabled={busy} accessibilityRole="button" accessibilityLabel={`Faylni yuklab olish: ${file.name}`} style={({ pressed }) => [st.box, pressed && { opacity: 0.7 }]}>
      <Ionicons name="document-attach" size={20} color={c.primary} />
      <Text style={st.name} numberOfLines={1}>
        {file.name}
      </Text>
      {busy ? <ActivityIndicator color={c.primary} /> : <Ionicons name="download-outline" size={22} color={c.primary} />}
    </Pressable>
  );
}

const st = StyleSheet.create({
  box: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 48, paddingHorizontal: 12, borderRadius: 10, backgroundColor: c.primarySoft },
  name: { flex: 1, fontSize: 14, fontWeight: "600", color: c.fg },
});
