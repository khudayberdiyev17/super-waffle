import { useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import * as DocumentPicker from "expo-document-picker";
import { type FileMeta, MAX_UPLOAD, uploadFile } from "../lib/api";
import { c } from "../lib/theme";

const size = (n: number) => (n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`);

/**
 * "Fayl biriktirish" row: picks one file, uploads it at once and shows it with a remove cross.
 * The server has the final say on what is allowed; this only stops oversize files early.
 */
export function FileAttach({ value, onChange, onError, onBusy }: { value: FileMeta | null; onChange: (f: FileMeta | null) => void; onError: (m: string) => void; onBusy?: (b: boolean) => void }) {
  const [busy, setBusy] = useState(false);
  const pick = async () => {
    const r = await DocumentPicker.getDocumentAsync({ multiple: false, copyToCacheDirectory: true });
    if (r.canceled || !r.assets?.length) return;
    const a = r.assets[0];
    if (a.size !== undefined && a.size > MAX_UPLOAD) return onError("Fayl 30 MB dan oshmasin");
    setBusy(true);
    onBusy?.(true);
    try {
      onChange(await uploadFile({ uri: a.uri, name: a.name, size: a.size, file: a.file }));
    } catch (e) {
      onError((e as Error).message);
    } finally {
      setBusy(false);
      onBusy?.(false);
    }
  };
  if (value)
    return (
      <View style={[st.box, st.attached]}>
        <Ionicons name="document-attach" size={22} color={c.primary} />
        <View style={{ flex: 1 }}>
          <Text style={st.name} numberOfLines={1}>
            {value.name}
          </Text>
          <Text style={st.hint}>{size(value.size)}</Text>
        </View>
        <Pressable onPress={() => onChange(null)} hitSlop={10} accessibilityRole="button" accessibilityLabel="Faylni olib tashlash" style={st.remove}>
          <Ionicons name="close" size={20} color={c.muted} />
        </Pressable>
      </View>
    );
  return (
    <Pressable onPress={() => void pick()} disabled={busy} accessibilityRole="button" accessibilityLabel="Fayl biriktirish" style={({ pressed }) => [st.box, pressed && { opacity: 0.7 }]}>
      {busy ? <ActivityIndicator color={c.primary} /> : <Ionicons name="attach" size={22} color={c.primary} />}
      <View style={{ flex: 1 }}>
        <Text style={st.name}>{busy ? "Yuklanmoqda…" : "Fayl biriktirish"}</Text>
        <Text style={st.hint}>Hujjat, rasm, arxiv, kod, audio/video · 30 MB gacha</Text>
      </View>
    </Pressable>
  );
}

const st = StyleSheet.create({
  box: { flexDirection: "row", alignItems: "center", gap: 12, borderWidth: 1.5, borderStyle: "dashed", borderColor: c.border, borderRadius: 12, padding: 12, minHeight: 56 },
  attached: { borderStyle: "solid", borderColor: c.primary, backgroundColor: c.primarySoft },
  name: { fontSize: 15, fontWeight: "700", color: c.fg },
  hint: { fontSize: 12, color: c.muted, marginTop: 1 },
  remove: { width: 36, height: 36, alignItems: "center", justifyContent: "center" },
});
