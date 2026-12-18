import { useMemo, useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Button, Empty, ErrorView, Loading, useToast } from "../../components/ui";
import { AppBar, Avatar, Select } from "../../components/shell";
import { api, type Assignment, type SeasonalSheet } from "../../lib/api";
import { addDays, longDate, todayIso, weekdayIndex } from "../../lib/format";
import { scoreColor } from "../../lib/seasonal";
import { c } from "../../lib/theme";
import { useLoad } from "../../lib/useLoad";

type Kind = "FORMATIVE" | "SUMMATIVE";
const KINDS: { value: Kind; label: string }[] = [
  { value: "FORMATIVE", label: "Formativ" },
  { value: "SUMMATIVE", label: "Summativ" },
];

/** Baho qo'shish: pick type, date, class and subject, then give every pupil a 0–100 score. */
export default function NewAssessment() {
  const p = useLocalSearchParams<{ assignmentId?: string; kind?: string; heldOn?: string; title?: string }>();
  const list = useLoad<{ items: Assignment[] }>("teacher/assignments");
  const seasonal = useMemo(() => (list.data?.items ?? []).filter((a) => a.subject.seasonal), [list.data]);
  const today = todayIso();
  const [kind, setKind] = useState<Kind | null>(p.kind === "FORMATIVE" || p.kind === "SUMMATIVE" ? p.kind : null);
  const [heldOn, setHeldOn] = useState<string>(p.heldOn ?? today);
  const [assignmentId, setAssignmentId] = useState<string | null>(p.assignmentId ?? null);
  const [pickedClass, setPickedClass] = useState<string | null>(null);
  const editing = !!p.title;

  const classId = pickedClass ?? seasonal.find((a) => a.id === assignmentId)?.schoolClass.id ?? null;
  const classes = useMemo(() => {
    const m = new Map<string, string>();
    for (const a of seasonal) m.set(a.schoolClass.id, a.schoolClass.name);
    return [...m].map(([value, label]) => ({ value, label }));
  }, [seasonal]);
  const subjects = seasonal.filter((a) => a.schoolClass.id === classId).map((a) => ({ value: a.id, label: `${a.subject.name}${a.group ? ` (${a.group})` : ""}` }));
  // The last three weeks without Sundays; future dates are refused by the server.
  const dates = useMemo(() => {
    const out: { value: string; label: string }[] = [];
    for (let i = 0; out.length < 18 && i < 30; i++) {
      const d = addDays(today, -i);
      if (weekdayIndex(d) === 6) continue;
      out.push({ value: d, label: i === 0 ? `Bugun, ${longDate(d)}` : longDate(d) });
    }
    if (p.heldOn && !out.some((o) => o.value === p.heldOn)) out.push({ value: p.heldOn, label: longDate(p.heldOn) });
    return out;
  }, [today, p.heldOn]);

  const path = kind && assignmentId ? `seasonal/sheet?assignmentId=${encodeURIComponent(assignmentId)}&kind=${kind}&heldOn=${heldOn}${p.title ? `&title=${encodeURIComponent(p.title)}` : ""}` : null;
  const sheet = useLoad<SeasonalSheet>(path);

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <AppBar title={editing ? "Bahoni tahrirlash" : "Baho qo'shish"} back />
      {!list.data ? (
        list.error ? (
          <ErrorView message={list.error} onRetry={list.reload} />
        ) : (
          <Loading />
        )
      ) : (
        <>
          <View style={st.filters}>
            <View style={st.line}>
              <Select label="Turini tanlang" value={kind} options={KINDS} onChange={setKind} disabled={editing} />
              <Select label="Sanani tanlang" value={heldOn} options={dates} onChange={setHeldOn} disabled={editing} />
            </View>
            <View style={st.line}>
              <Select
                label="Sinfni tanlang"
                value={classId}
                options={classes}
                disabled={editing}
                onChange={(v) => {
                  setPickedClass(v);
                  const only = seasonal.filter((a) => a.schoolClass.id === v);
                  setAssignmentId(only.length === 1 ? only[0].id : null);
                }}
              />
              <Select label="Fanni tanlang" value={assignmentId} options={subjects} onChange={setAssignmentId} disabled={editing || !classId} />
            </View>
          </View>
          {!path ? (
            <Empty icon="options-outline" title="Tur, sinf va fanni tanlang" text="Shundan keyin o'quvchilar ro'yxati chiqadi." />
          ) : !sheet.data ? (
            sheet.error ? (
              <ErrorView message={sheet.error} onRetry={sheet.reload} />
            ) : (
              <Loading />
            )
          ) : (
            <Scores key={path} data={sheet.data} assignmentId={assignmentId!} kind={kind!} heldOn={heldOn} title={p.title} />
          )}
        </>
      )}
    </KeyboardAvoidingView>
  );
}

function Scores({ data, assignmentId, kind, heldOn, title }: { data: SeasonalSheet; assignmentId: string; kind: Kind; heldOn: string; title?: string }) {
  const init = () => Object.fromEntries(data.rows.map((r) => [r.student.id, r.score == null ? "" : String(r.score)]));
  const [scores, setScores] = useState<Record<string, string>>(init);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const insets = useSafeAreaInsets();
  const parse = (v: string) => (v.trim() === "" ? null : Number(v));
  const bad = data.rows.filter((r) => {
    const n = parse(scores[r.student.id] ?? "");
    return n !== null && (!Number.isInteger(n) || n < 0 || n > 100);
  }).length;
  const changed = data.rows.filter((r) => parse(scores[r.student.id] ?? "") !== r.score).length;
  const filled = data.rows.filter((r) => parse(scores[r.student.id] ?? "") !== null).length;

  const save = async () => {
    setBusy(true);
    try {
      await api("seasonal", { assignmentId, kind, heldOn, title: title ?? data.title, rows: data.rows.map((r) => ({ studentId: r.student.id, score: parse(scores[r.student.id] ?? ""), note: r.note })) });
      toast.show("Baholar saqlandi");
      setTimeout(() => (router.canGoBack() ? router.back() : router.replace("/seasonal")), 700);
    } catch (e) {
      toast.show((e as Error).message, "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={{ padding: 16, gap: 10, paddingBottom: 110 + insets.bottom }} keyboardShouldPersistTaps="handled">
        <View style={st.head}>
          <Text style={st.headTitle} numberOfLines={1}>
            {data.title}
          </Text>
          <Text style={{ color: c.muted, fontSize: 13 }}>
            {data.term ? `${data.term.number}-chorak · ` : ""}
            {filled}/{data.rows.length} baholandi · 0–100 ball
          </Text>
        </View>
        {!data.canEdit ? (
          <View style={st.notice}>
            <Ionicons name="lock-closed" size={18} color={c.warning} />
            <Text style={{ color: c.warning, flex: 1, fontSize: 14 }}>{data.term ? "Chorak yopilgan: o'zgartirib bo'lmaydi." : "Bu sana hech qaysi chorakka tushmaydi."}</Text>
          </View>
        ) : null}
        {data.rows.length === 0 ? <Empty icon="people-outline" title="Ro'yxatda o'quvchi yo'q" /> : null}
        {data.rows.map((r, i) => {
          const v = scores[r.student.id] ?? "";
          const n = parse(v);
          const wrong = n !== null && (!Number.isInteger(n) || n < 0 || n > 100);
          return (
            <View key={r.student.id} style={st.row}>
              <Avatar name={r.student.fullName} badge={i + 1} size={40} />
              <Text style={st.name} numberOfLines={2}>
                {r.student.fullName}
              </Text>
              <TextInput
                value={v}
                editable={data.canEdit}
                onChangeText={(t) => setScores({ ...scores, [r.student.id]: t.replace(/[^0-9]/g, "") })}
                keyboardType="number-pad"
                maxLength={3}
                placeholder="—"
                placeholderTextColor={c.muted}
                accessibilityLabel={`${r.student.fullName} balli`}
                style={[st.input, n !== null && !wrong && { borderColor: scoreColor(n), color: scoreColor(n) }, wrong && { borderColor: c.danger, backgroundColor: c.dangerSoft }]}
              />
            </View>
          );
        })}
      </ScrollView>
      {data.canEdit ? (
        <View style={[st.footer, { paddingBottom: insets.bottom + 12 }]}>
          {bad ? <Text style={{ color: c.danger, fontSize: 13, textAlign: "center" }}>Ball 0 dan 100 gacha butun son bo'lishi kerak.</Text> : null}
          <Button title={changed ? `Saqlash (${changed})` : "Saqlash"} icon="save" onPress={save} busy={busy} disabled={!changed || bad > 0} />
        </View>
      ) : null}
      {toast.node}
    </View>
  );
}

const st = StyleSheet.create({
  filters: { gap: 10, padding: 16, paddingBottom: 6 },
  line: { flexDirection: "row", gap: 10 },
  head: { gap: 2 },
  headTitle: { fontSize: 17, fontWeight: "800", color: c.fg },
  notice: { flexDirection: "row", gap: 8, backgroundColor: c.warningSoft, padding: 12, borderRadius: 12, alignItems: "center" },
  row: { flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: c.card, borderRadius: 14, borderWidth: 1, borderColor: c.border, padding: 10, paddingLeft: 12 },
  name: { flex: 1, fontSize: 15, fontWeight: "700", color: c.fg },
  input: { width: 72, height: 48, borderRadius: 12, borderWidth: 1.5, borderColor: c.border, textAlign: "center", fontSize: 20, fontWeight: "800", color: c.fg, backgroundColor: c.bg },
  footer: { position: "absolute", left: 0, right: 0, bottom: 0, gap: 6, paddingHorizontal: 16, paddingTop: 12, backgroundColor: c.card, borderTopWidth: 1, borderTopColor: c.border },
});
