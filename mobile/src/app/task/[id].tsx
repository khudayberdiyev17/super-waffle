import { useMemo, useState } from "react";
import { KeyboardAvoidingView, Modal, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { useLocalSearchParams } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { SafeAreaView } from "react-native-safe-area-context";
import { Button, Card, Chip, Empty, ErrorView, Field, Loading, useToast } from "../../components/ui";
import { api, type TaskDetail } from "../../lib/api";
import { dueLabel, longDate } from "../../lib/format";
import { c, markColor } from "../../lib/theme";
import { useLoad } from "../../lib/useLoad";
import { AppBar } from "../../components/shell";

const STATES: Record<string, { label: string; fg: string; bg: string }> = {
  SUBMITTED: { label: "Tekshirilmagan", fg: c.primary, bg: c.primarySoft },
  LATE: { label: "Kech topshirdi", fg: c.warning, bg: c.warningSoft },
  REVIEWED: { label: "Tekshirildi", fg: c.success, bg: c.successSoft },
  RETURNED: { label: "Qaytarildi", fg: c.warning, bg: c.warningSoft },
  MISSING: { label: "Topshirmadi", fg: c.danger, bg: c.dangerSoft },
  OPEN: { label: "Kutilmoqda", fg: c.muted, bg: c.surface },
};
const FILTERS = [
  { key: "wait", label: "Tekshirish", test: (s: string) => s === "SUBMITTED" || s === "LATE" },
  { key: "done", label: "Tekshirilgan", test: (s: string) => s === "REVIEWED" || s === "RETURNED" },
  { key: "none", label: "Topshirmagan", test: (s: string) => s === "MISSING" || s === "OPEN" },
  { key: "all", label: "Hammasi", test: () => true },
];
type Row = TaskDetail["rows"][number];

export default function TaskScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data, error, loading, reload } = useLoad<TaskDetail>(id ? `tasks/${encodeURIComponent(id)}` : null);
  const [filter, setFilter] = useState("wait");
  const [open, setOpen] = useState<Row | null>(null);
  const toast = useToast();
  const counts = useMemo(() => Object.fromEntries(FILTERS.map((f) => [f.key, data?.rows.filter((r) => f.test(r.state)).length ?? 0])), [data]);

  if (!data)
    return (
      <View style={{ flex: 1 }}>
        <AppBar title="Topshiriq" back />
        {error ? <ErrorView message={error} onRetry={reload} /> : <Loading />}
      </View>
    );
  const t = data.task;
  const rows = data.rows.filter((r) => FILTERS.find((f) => f.key === filter)!.test(r.state));

  return (
    <View style={{ flex: 1 }}>
      <AppBar title={t.title} subtitle={`${t.assignment.schoolClass.name} · ${t.assignment.subject.name}`} back />
      <ScrollView contentContainerStyle={{ padding: 16, gap: 10, paddingBottom: 40 }} refreshControl={<RefreshControl refreshing={loading} onRefresh={reload} colors={[c.primary]} />}>
        <Card style={{ gap: 6 }}>
          <Text style={st.title}>{t.title}</Text>
          <Text style={{ color: c.muted, fontSize: 14 }}>
            Berilgan: {longDate(t.assignedOn)} · Muddat: {dueLabel(t.dueOn)}
            {t.graded ? " · Baholanadi" : ""}
          </Text>
          {t.description ? <Text style={{ color: c.fgSoft, fontSize: 15, lineHeight: 21 }}>{t.description}</Text> : null}
        </Card>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
          {FILTERS.map((f) => (
            <Chip key={f.key} label={`${f.label} (${counts[f.key]})`} active={filter === f.key} onPress={() => setFilter(f.key)} />
          ))}
        </ScrollView>
        {rows.length === 0 ? <Empty icon="checkmark-done-outline" title="Bu bo'limda hech kim yo'q" /> : null}
        {rows.map((r) => {
          const stt = STATES[r.state] ?? STATES.OPEN;
          return (
            <Pressable key={r.student.id} disabled={!r.submission} onPress={() => setOpen(r)} style={({ pressed }) => pressed && { opacity: 0.75 }}>
              <Card style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                <View style={{ flex: 1, gap: 4 }}>
                  <Text style={st.name}>{r.student.fullName}</Text>
                  <View style={[st.pill, { backgroundColor: stt.bg }]}>
                    <Text style={{ color: stt.fg, fontSize: 13, fontWeight: "700" }}>{stt.label}</Text>
                  </View>
                </View>
                {r.submission?.mark != null ? <Text style={[st.mark, { color: markColor(r.submission.mark, data.maxMark) }]}>{r.submission.mark}</Text> : null}
                {r.submission ? <Ionicons name="chevron-forward" size={20} color={c.muted} /> : null}
              </Card>
            </Pressable>
          );
        })}
      </ScrollView>
      <Review
        row={open}
        data={data}
        onClose={() => setOpen(null)}
        onSaved={async (msg) => {
          setOpen(null);
          await reload();
          toast.show(msg);
        }}
        onError={(m) => toast.show(m, "error")}
      />
      {toast.node}
    </View>
  );
}

function Review({ row, data, onClose, onSaved, onError }: { row: Row | null; data: TaskDetail; onClose: () => void; onSaved: (msg: string) => Promise<void>; onError: (m: string) => void }) {
  const s = row?.submission;
  const [mark, setMark] = useState<number | null>(null);
  const [feedback, setFeedback] = useState("");
  const [busy, setBusy] = useState(false);
  const [key, setKey] = useState<string | null>(null);
  if (s && key !== s.id + s.revision) {
    setKey(s.id + s.revision);
    setMark(s.mark);
    setFeedback(s.feedback);
  }
  const send = async (status: "REVIEWED" | "RETURNED") => {
    if (!s) return;
    setBusy(true);
    try {
      await api("tasks/review", { submissionId: s.id, status, mark: status === "REVIEWED" && data.task.graded ? mark : null, feedback: feedback.trim(), revision: s.revision });
      await onSaved(status === "REVIEWED" ? "Javob tekshirildi" : "Javob qaytarildi");
    } catch (e) {
      onError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const scale = Array.from({ length: data.maxMark }, (_, i) => i + 1).filter((m) => data.maxMark > 5 || m >= 2);
  return (
    <Modal visible={!!s} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <SafeAreaView style={{ flex: 1, backgroundColor: c.bg }}>
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
          <View style={st.sheetHead}>
            <Text style={[st.title, { flex: 1 }]} numberOfLines={1}>
              {row?.student.fullName}
            </Text>
            <Pressable accessibilityRole="button" accessibilityLabel="Yopish" onPress={onClose} hitSlop={10} style={{ padding: 4 }}>
              <Ionicons name="close" size={26} color={c.fg} />
            </Pressable>
          </View>
          {s ? (
            <ScrollView contentContainerStyle={{ padding: 16, gap: 12 }} keyboardShouldPersistTaps="handled">
              <Card style={{ gap: 6 }}>
                <Text style={{ color: c.muted, fontSize: 13 }}>Yuborilgan: {longDate(s.submittedAt.slice(0, 10))}</Text>
                <Text style={{ fontSize: 16, color: c.fg, lineHeight: 22 }}>{s.answer || "Matn yozilmagan"}</Text>
                {s.file ? (
                  <View style={st.file}>
                    <Ionicons name="document-attach" size={18} color={c.primary} />
                    <Text style={{ flex: 1, color: c.fgSoft }} numberOfLines={1}>
                      {s.file.name}
                    </Text>
                    <Text style={{ color: c.muted, fontSize: 12 }}>Web'da ochiladi</Text>
                  </View>
                ) : null}
              </Card>
              {data.canEdit ? (
                <>
                  {data.task.graded ? (
                    <View style={{ gap: 8 }}>
                      <Text style={st.label}>Baho</Text>
                      <View style={{ flexDirection: "row", gap: 6, flexWrap: "wrap" }}>
                        {scale.map((m) => {
                          const on = mark === m;
                          const col = markColor(m, data.maxMark);
                          return (
                            <Pressable key={m} accessibilityRole="radio" accessibilityState={{ selected: on }} onPress={() => setMark(on ? null : m)} style={[st.markBtn, { borderColor: on ? col : c.border, backgroundColor: on ? col : c.card }]}>
                              <Text style={{ fontSize: 17, fontWeight: "800", color: on ? "#fff" : col }}>{m}</Text>
                            </Pressable>
                          );
                        })}
                      </View>
                    </View>
                  ) : null}
                  <Field label="Izoh" value={feedback} onChangeText={setFeedback} multiline placeholder="O'quvchiga izoh" maxLength={2000} />
                  <Button title="Tekshirildi" icon="checkmark-circle" onPress={() => send("REVIEWED")} busy={busy} />
                  <Button title="Qayta ishlashga qaytarish" variant="outline" icon="arrow-undo" onPress={() => send("RETURNED")} disabled={busy || feedback.trim().length < 3} />
                  <Text style={{ color: c.muted, fontSize: 13, textAlign: "center" }}>Qaytarish uchun izohda sababini yozing.</Text>
                </>
              ) : null}
            </ScrollView>
          ) : null}
        </KeyboardAvoidingView>
      </SafeAreaView>
    </Modal>
  );
}

const st = StyleSheet.create({
  title: { fontSize: 18, fontWeight: "800", color: c.fg },
  name: { fontSize: 16, fontWeight: "600", color: c.fg },
  pill: { alignSelf: "flex-start", paddingHorizontal: 8, paddingVertical: 2, borderRadius: 8 },
  mark: { fontSize: 22, fontWeight: "800", minWidth: 28, textAlign: "center" },
  sheetHead: { flexDirection: "row", alignItems: "center", padding: 16, borderBottomWidth: 1, borderBottomColor: c.border, backgroundColor: c.card },
  file: { flexDirection: "row", alignItems: "center", gap: 8, padding: 10, borderRadius: 10, backgroundColor: c.surface, marginTop: 4 },
  label: { fontSize: 14, fontWeight: "600", color: c.fgSoft },
  markBtn: { width: 48, height: 44, borderWidth: 1.5, borderRadius: 10, alignItems: "center", justifyContent: "center" },
});
