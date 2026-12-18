import { useMemo, useState } from "react";
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Button, Empty, ErrorView, Field, Loading, useToast } from "../../components/ui";
import { AppBar, Avatar, Sheet } from "../../components/shell";
import { TaskForm } from "../../components/taskForm";
import { api, type Lesson, type LessonStudent } from "../../lib/api";
import { dueLabel, longDate, time } from "../../lib/format";
import { ATT, c, markColor, type AttStatus } from "../../lib/theme";
import { useLoad } from "../../lib/useLoad";

export default function LessonScreen() {
  const { slotId, date, sheet } = useLocalSearchParams<{ slotId: string; date: string; sheet?: string }>();
  const { data, error, reload, loading } = useLoad<Lesson>(slotId && date ? `teacher/lesson?slotId=${encodeURIComponent(slotId)}&date=${date}` : null);
  const [draft, setDraft] = useState<Record<string, AttStatus>>({});
  const [busy, setBusy] = useState(false);
  const [student, setStudent] = useState<LessonStudent | null>(null);
  const [topicOpen, setTopicOpen] = useState(sheet === "topic");
  const toast = useToast();
  const insets = useSafeAreaInsets();

  const counts = useMemo(() => {
    const n = { PRESENT: 0, LATE: 0, ABSENT: 0, EXCUSED: 0, none: 0 };
    for (const s of data?.students ?? []) n[(draft[s.enrollmentId] ?? s.attendance?.status ?? "none") as keyof typeof n]++;
    return n;
  }, [data, draft]);

  if (!data)
    return (
      <View style={{ flex: 1 }}>
        <AppBar title="Dars" back />
        {error ? <ErrorView message={error} onRetry={reload} /> : <Loading />}
      </View>
    );

  // Attendance, topic and marks open once the lesson has begun (the server checks the same).
  const clock = new Date();
  const future = data.date > data.today || (data.date === data.today && clock.getHours() * 60 + clock.getMinutes() < data.slot.startMinute);
  const locked = !data.editable ? (data.term?.closed ? "Chorak yopilgan: o'zgartirib bo'lmaydi." : "Bu dars faol emas.") : null;
  const readOnly = !!locked || future;
  const statusOf = (s: LessonStudent) => draft[s.enrollmentId] ?? s.attendance?.status ?? null;
  // Quick ticks only create new records; a saved record is corrected in the student sheet, where the reason is asked.
  const changed = data.students.filter((s) => draft[s.enrollmentId] && draft[s.enrollmentId] !== s.attendance?.status);

  // Teachers mark only the absent pupils: a tick toggles "Kelmadi"; ✓ saves everyone still unmarked as "Keldi".
  const tick = (s: LessonStudent) => {
    if (s.attendance) return setStudent(s);
    const next = { ...draft };
    if (next[s.enrollmentId] === "ABSENT") delete next[s.enrollmentId];
    else next[s.enrollmentId] = "ABSENT";
    setDraft(next);
  };
  const unmarked = data.students.filter((s) => !statusOf(s));
  const toSave = [...changed.map((s) => ({ s, status: draft[s.enrollmentId] })), ...unmarked.map((s) => ({ s, status: "PRESENT" as AttStatus }))];
  // ✓ saves and returns to the screen the lesson was opened from (normally the home screen).
  const leave = () => (router.canGoBack() ? router.back() : router.replace("/"));
  const saveAll = async () => {
    if (!toSave.length) return leave();
    setBusy(true);
    try {
      await api("attendance/bulk", { slotId: data.slot.id, date: data.date, items: toSave.map(({ s, status }) => ({ enrollmentId: s.enrollmentId, status, note: "", revision: 0 })) });
      setDraft({});
      toast.show("Davomat saqlandi");
      setTimeout(leave, 600);
    } catch (e) {
      toast.show((e as Error).message, "error");
      setBusy(false);
    }
  };

  return (
    <View style={{ flex: 1 }}>
      <AppBar
        title={data.assignment.subject.name}
        subtitle={`${data.assignment.schoolClass}${data.assignment.group ? ` · ${data.assignment.group}` : ""} · ${time(data.slot.startMinute)}–${time(data.slot.endMinute)}`}
        back
        actions={[
          { icon: "document-text-outline", label: "Mavzu va topshiriq", onPress: () => setTopicOpen(true) },
          ...(!readOnly ? [{ icon: "checkmark-done" as const, label: "Saqlash va chiqish", onPress: saveAll, disabled: busy }] : []),
        ]}
      />
      <ScrollView contentContainerStyle={{ padding: 16, gap: 10, paddingBottom: 120 + insets.bottom }} refreshControl={<RefreshControl refreshing={loading} onRefresh={reload} colors={[c.primary]} />}>
        <Text style={st.date}>
          {longDate(data.date)}
          {data.slot.room ? ` · #${data.slot.room}` : ""} · {data.students.length} o'quvchi
        </Text>
        {locked || future ? (
          <View style={st.notice}>
            <Ionicons name="information-circle" size={20} color={c.info} />
            <Text style={{ color: c.info, flex: 1, fontSize: 14 }}>{locked ?? `Dars hali boshlanmagan. Davomat va mavzu ${time(data.slot.startMinute)} da ochiladi.`}</Text>
          </View>
        ) : null}

        {data.students.length ? (
          <View style={st.summary}>
            {(Object.keys(ATT) as AttStatus[]).map((k) => (
              <View key={k} style={[st.sumItem, { backgroundColor: ATT[k].bg }]}>
                <Text style={[st.sumNum, { color: ATT[k].fg }]}>{counts[k]}</Text>
                <Text style={[st.sumLabel, { color: ATT[k].fg }]}>{ATT[k].label}</Text>
              </View>
            ))}
          </View>
        ) : (
          <Empty icon="people-outline" title="Ro'yxatda o'quvchi yo'q" />
        )}
        {!readOnly && counts.none ? (
          <View style={st.hintBox}>
            <Ionicons name="information-circle" size={18} color={c.primary} />
            <Text style={{ color: c.primary, fontSize: 14, flex: 1 }}>Kelmaganlarni belgilang. ✓ bosilganda qolgan {unmarked.length} o'quvchi "Keldi" deb saqlanadi.</Text>
          </View>
        ) : null}

        {data.students.map((s, i) => {
          const cur = statusOf(s);
          const pending = !!draft[s.enrollmentId] && draft[s.enrollmentId] !== s.attendance?.status;
          return (
            <Pressable key={s.enrollmentId} accessibilityRole="button" accessibilityHint="Baho, xulq va izoh" onPress={() => setStudent(s)} style={({ pressed }) => [st.row, pressed && { backgroundColor: c.surface }]}>
              <Avatar name={s.student.fullName} badge={i + 1} />
              <View style={{ flex: 1, gap: 3 }}>
                <Text style={st.name} numberOfLines={1}>
                  {s.student.fullName}
                </Text>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                  <Text style={{ fontSize: 13, fontWeight: "700", color: cur ? ATT[cur].fg : c.muted }}>{cur ? ATT[cur].label : "Belgilanmagan"}</Text>
                  {pending ? <Text style={{ fontSize: 12, color: c.warning }}>· saqlanmagan</Text> : null}
                  {s.mark ? (
                    <View style={[st.pill, { backgroundColor: markColor(s.mark.mark, data.maxMark) }]}>
                      <Text style={st.pillText}>{s.mark.mark}</Text>
                    </View>
                  ) : null}
                  {s.conduct != null ? <Text style={{ fontSize: 12, color: c.muted }}>Xulq {s.conduct}</Text> : null}
                </View>
              </View>
              {!readOnly ? (
                <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: cur === "ABSENT" }} accessibilityLabel={`${s.student.fullName}: kelmadi`} onPress={() => tick(s)} hitSlop={10} style={[st.box, cur ? { backgroundColor: ATT[cur].fg, borderColor: ATT[cur].fg } : null]}>
                  {cur ? <Ionicons name={cur === "ABSENT" ? "close" : cur === "EXCUSED" ? "document-text" : "checkmark"} size={20} color="#fff" /> : null}
                </Pressable>
              ) : null}
            </Pressable>
          );
        })}
      </ScrollView>

      {!readOnly && toSave.length ? (
        <View style={[st.footer, { paddingBottom: insets.bottom + 12 }]}>
          <Button title={unmarked.length ? `Saqlash · ${counts.ABSENT} kelmadi, ${unmarked.length + counts.PRESENT} keldi` : `Davomatni saqlash (${toSave.length})`} icon="checkmark-done" onPress={saveAll} busy={busy} />
        </View>
      ) : null}

      {student ? (
        <StudentSheet
          key={student.enrollmentId}
          s={student}
          data={data}
          initial={statusOf(student)}
          readOnly={readOnly}
          onClose={() => setStudent(null)}
          onSaved={async (msg) => {
            const rest = { ...draft };
            delete rest[student.enrollmentId];
            setDraft(rest);
            setStudent(null);
            await reload();
            toast.show(msg);
          }}
          onError={(m) => toast.show(m, "error")}
        />
      ) : null}
      {topicOpen ? (
        <TopicSheet
          data={data}
          readOnly={!!locked || future}
          onClose={() => setTopicOpen(false)}
          onSaved={async (msg) => {
            setTopicOpen(false);
            await reload();
            toast.show(msg);
          }}
          onError={(m) => toast.show(m, "error")}
        />
      ) : null}
      {toast.node}
    </View>
  );
}

type SheetProps = { data: Lesson; readOnly: boolean; onClose: () => void; onSaved: (msg: string) => Promise<void>; onError: (m: string) => void };

/* ───── One pupil: attendance, mark, conduct ───── */
function StudentSheet({ s, data, initial, readOnly, onClose, onSaved, onError }: SheetProps & { s: LessonStudent; initial: AttStatus | null }) {
  const [status, setStatus] = useState<AttStatus | null>(initial);
  const [note, setNote] = useState("");
  const [mark, setMark] = useState<number | null>(s.mark?.mark ?? null);
  const [conduct, setConduct] = useState<number | null>(s.conduct);
  const [busy, setBusy] = useState(false);
  const scale = Array.from({ length: data.maxMark }, (_, i) => i + 1).filter((m) => data.maxMark > 5 || m >= 2);
  const attChanged = !!status && status !== s.attendance?.status;
  // The server asks for a reason when a saved status is corrected or a pupil is excused.
  const needsNote = attChanged && ((s.attendance?.revision ?? 0) > 0 || status === "EXCUSED");
  const away = status === "ABSENT" || status === "EXCUSED";
  const markChanged = mark !== (s.mark?.mark ?? null);
  const conductChanged = conduct !== s.conduct;
  const dirty = attChanged || markChanged || conductChanged;

  const save = async () => {
    setBusy(true);
    try {
      if (attChanged) await api("attendance/bulk", { slotId: data.slot.id, date: data.date, items: [{ enrollmentId: s.enrollmentId, status, note: needsNote ? note.trim() : (s.attendance?.note ?? ""), revision: s.attendance?.revision ?? 0 }] });
      if (markChanged) await api("journal/mark", { slotId: data.slot.id, date: data.date, studentId: s.student.id, mark, comment: s.mark?.comment ?? "", revision: s.mark?.revision ?? 0 });
      if (conductChanged) await api("grades/conduct", { slotId: data.slot.id, date: data.date, items: [{ studentId: s.student.id, mark: conduct, comment: "" }] });
      await onSaved("Saqlandi");
    } catch (e) {
      onError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const clear = () => {
    setStatus(s.attendance?.status ?? null);
    setNote("");
    setMark(null);
    setConduct(null);
  };

  return (
    <Sheet visible title={s.student.fullName} onClose={onClose}>
      <View style={{ gap: 8 }}>
        <Text style={st.label}>Davomat</Text>
        <View style={{ flexDirection: "row", gap: 6 }}>
          {(Object.keys(ATT) as AttStatus[]).map((k) => {
            const on = status === k;
            return (
              <Pressable key={k} disabled={readOnly} accessibilityRole="radio" accessibilityState={{ selected: on, disabled: readOnly }} onPress={() => setStatus(k)} style={[st.seg, { borderColor: on ? ATT[k].fg : c.border, backgroundColor: on ? ATT[k].bg : c.card }, readOnly && !on && { opacity: 0.5 }]}>
                <Text style={{ fontSize: 13, fontWeight: "700", color: on ? ATT[k].fg : c.muted }}>{ATT[k].label}</Text>
              </Pressable>
            );
          })}
        </View>
        {s.attendance?.note ? <Text style={{ color: c.muted, fontSize: 13 }}>Izoh: {s.attendance.note}</Text> : null}
      </View>
      {needsNote ? <Field label={status === "EXCUSED" ? "Sababi (kamida 5 belgi)" : "Tuzatish sababi (kamida 5 belgi)"} value={note} onChangeText={setNote} placeholder="masalan: kasal, ma'lumotnoma bor" maxLength={500} /> : null}

      <View style={{ gap: 8 }}>
        <Text style={st.label}>Baho{away ? " (dars qoldirgan)" : ""}</Text>
        <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
          {scale.map((m) => {
            const on = mark === m;
            const col = markColor(m, data.maxMark);
            const off = readOnly || (away && !on);
            return (
              <Pressable key={m} disabled={off} accessibilityRole="radio" accessibilityState={{ selected: on, disabled: off }} accessibilityLabel={`Baho ${m}`} onPress={() => setMark(on ? null : m)} style={[st.markBtn, { borderColor: on ? col : c.border, backgroundColor: on ? col : c.card }, off && !on && { opacity: 0.4 }]}>
                <Text style={{ fontSize: 18, fontWeight: "800", color: on ? "#fff" : col }}>{m}</Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      <View style={{ gap: 8 }}>
        <Text style={st.label}>Xulq (ixtiyoriy)</Text>
        <View style={{ flexDirection: "row", gap: 8 }}>
          {[2, 3, 4, 5].map((m) => {
            const on = conduct === m;
            const col = markColor(m, 5);
            return (
              <Pressable key={m} disabled={readOnly} accessibilityRole="radio" accessibilityState={{ selected: on }} accessibilityLabel={`Xulq ${m}`} onPress={() => setConduct(on ? null : m)} style={[st.markBtn, { borderColor: on ? col : c.border, backgroundColor: on ? col : c.card }, readOnly && !on && { opacity: 0.4 }]}>
                <Text style={{ fontSize: 18, fontWeight: "800", color: on ? "#fff" : col }}>{m}</Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      {!readOnly ? (
        <View style={{ flexDirection: "row", gap: 10, marginTop: 4 }}>
          <Button title="Tozalash" variant="outline" onPress={clear} style={{ flex: 1 }} />
          <Button title="Saqlash" onPress={save} busy={busy} disabled={!dirty || (needsNote && note.trim().length < 5)} style={{ flex: 1 }} />
        </View>
      ) : (
        <Button title="Yopish" variant="outline" onPress={onClose} />
      )}
    </Sheet>
  );
}

/* ───── Topic, homework and tasks ───── */
function TopicSheet({ data, readOnly, onClose, onSaved, onError }: SheetProps) {
  const [topic, setTopic] = useState(data.lesson.topic);
  const [topicId, setTopicId] = useState<string | null>(data.lesson.topicId);
  const [homework, setHomework] = useState(data.lesson.homework);
  const [busy, setBusy] = useState(false);
  const [adding, setAdding] = useState(false);
  const dirty = topic !== data.lesson.topic || topicId !== data.lesson.topicId || homework !== data.lesson.homework;
  const save = async () => {
    setBusy(true);
    try {
      await api("journal/lesson", { slotId: data.slot.id, date: data.date, topic, topicId, homework, revision: data.lesson.revision });
      await onSaved("Mavzu saqlandi");
    } catch (e) {
      onError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (adding)
    return (
      <Sheet visible title="Yangi topshiriq" onClose={() => setAdding(false)}>
        <TaskForm assignmentId={data.assignment.id} today={data.today} onCancel={() => setAdding(false)} onDone={() => onSaved("Topshiriq berildi")} onError={onError} />
      </Sheet>
    );

  return (
    <Sheet visible title="Mavzu va topshiriq" onClose={onClose}>
      {data.topics.length ? (
        <View style={{ gap: 6 }}>
          <Text style={st.label}>Ish rejadan tanlang</Text>
          {data.topics.map((t) => {
            const on = topicId === t.id;
            return (
              <Pressable
                key={t.id}
                disabled={readOnly}
                accessibilityRole="radio"
                accessibilityState={{ selected: on }}
                onPress={() => {
                  setTopicId(on ? null : t.id);
                  if (!on) setTopic(t.title);
                }}
                style={[st.topicRow, on && { borderColor: c.primary, backgroundColor: c.primarySoft }]}
              >
                <Text style={[st.topicNum, on && { color: c.primary }]}>{t.order}</Text>
                <Text style={{ flex: 1, fontSize: 15, color: c.fg }}>{t.title}</Text>
                {t.used ? <Ionicons name="checkmark-circle" size={18} color={c.success} accessibilityLabel="O'tilgan" /> : null}
              </Pressable>
            );
          })}
        </View>
      ) : null}
      <Field label="Mavzu" value={topic} onChangeText={setTopic} editable={!readOnly} placeholder="Mavzuni yozing" maxLength={300} />
      <Field label="Uyga vazifa" value={homework} onChangeText={setHomework} editable={!readOnly} placeholder="masalan: 34-bet, 12-mashq" multiline maxLength={3000} />
      {!readOnly ? (
        <View style={{ flexDirection: "row", gap: 10 }}>
          <Button title="Bekor qilish" variant="outline" onPress={onClose} style={{ flex: 1 }} />
          <Button title="Saqlash" onPress={save} busy={busy} disabled={!dirty} style={{ flex: 1 }} />
        </View>
      ) : null}

      <View style={st.divider} />
      <View style={{ flexDirection: "row", alignItems: "center" }}>
        <Text style={[st.label, { flex: 1 }]}>Topshiriqlar</Text>
        {!readOnly ? (
          <Pressable accessibilityRole="button" onPress={() => setAdding(true)} hitSlop={8} style={st.addBtn}>
            <Ionicons name="add" size={18} color={c.primary} />
            <Text style={{ color: c.primary, fontWeight: "700" }}>Berish</Text>
          </Pressable>
        ) : null}
      </View>
      {data.tasks.length === 0 ? <Text style={{ color: c.muted, fontSize: 14 }}>Faol topshiriq yo'q.</Text> : null}
      {data.tasks.map((t) => (
        <Pressable
          key={t.id}
          onPress={() => {
            onClose();
            router.push({ pathname: "/task/[id]", params: { id: t.id } });
          }}
          style={({ pressed }) => [st.taskRow, pressed && { backgroundColor: c.surface }]}
        >
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={{ fontSize: 15, fontWeight: "700", color: c.fg }}>{t.title}</Text>
            <Text style={{ fontSize: 13, color: t.dueOn < data.today ? c.danger : c.muted }}>
              {dueLabel(t.dueOn, data.today)} · {t.submitted}/{data.students.length} topshirdi{t.waiting ? ` · ${t.waiting} tekshirilmagan` : ""}
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={c.muted} />
        </Pressable>
      ))}
    </Sheet>
  );
}

const st = StyleSheet.create({
  date: { color: c.muted, fontSize: 14 },
  notice: { flexDirection: "row", gap: 8, backgroundColor: c.infoSoft, padding: 12, borderRadius: 12, alignItems: "flex-start" },
  summary: { flexDirection: "row", gap: 6 },
  sumItem: { flex: 1, borderRadius: 12, paddingVertical: 8, alignItems: "center" },
  sumNum: { fontSize: 18, fontWeight: "800" },
  sumLabel: { fontSize: 12, fontWeight: "600" },
  hintBox: { flexDirection: "row", alignItems: "center", gap: 8, borderRadius: 12, backgroundColor: c.primarySoft, padding: 12 },
  allBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, minHeight: 44, borderRadius: 12, borderWidth: 1, borderColor: c.primary, borderStyle: "dashed", backgroundColor: c.primarySoft },
  row: { flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: c.card, borderRadius: 16, borderWidth: 1, borderColor: c.border, padding: 12, minHeight: 68 },
  name: { fontSize: 16, fontWeight: "700", color: c.fg },
  pill: { minWidth: 22, height: 20, borderRadius: 6, alignItems: "center", justifyContent: "center", paddingHorizontal: 5 },
  pillText: { color: "#fff", fontWeight: "800", fontSize: 12 },
  box: { width: 32, height: 32, borderRadius: 9, borderWidth: 2, borderColor: c.border, alignItems: "center", justifyContent: "center" },
  footer: { position: "absolute", left: 0, right: 0, bottom: 0, paddingHorizontal: 16, paddingTop: 12, backgroundColor: c.card, borderTopWidth: 1, borderTopColor: c.border },
  label: { fontSize: 14, fontWeight: "700", color: c.fgSoft },
  seg: { flex: 1, minHeight: 42, borderWidth: 1.5, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  markBtn: { width: 50, height: 46, borderWidth: 1.5, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  topicRow: { flexDirection: "row", alignItems: "center", gap: 10, padding: 10, borderRadius: 10, borderWidth: 1, borderColor: c.border, minHeight: 44 },
  topicNum: { width: 24, fontWeight: "800", color: c.muted },
  divider: { height: 1, backgroundColor: c.border, marginVertical: 4 },
  addBtn: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 10, minHeight: 36, borderRadius: 18, backgroundColor: c.primarySoft },
  taskRow: { flexDirection: "row", alignItems: "center", gap: 10, padding: 12, borderRadius: 12, borderWidth: 1, borderColor: c.border },
});
