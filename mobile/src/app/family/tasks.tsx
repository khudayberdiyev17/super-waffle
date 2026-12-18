import { useEffect, useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { FamilyScreen } from "../../components/familyKit";
import { FileAttach } from "../../components/fileAttach";
import { Sheet } from "../../components/shell";
import {
  Button,
  Card,
  Chip,
  Empty,
  ErrorView,
  Field,
  Loading,
  useToast,
} from "../../components/ui";
import {
  api,
  type CabinetChild,
  type FileMeta,
  type StudentTask,
  type TaskState,
} from "../../lib/api";
import { useFamily } from "../../lib/family";
import { dueLabel, todayIso } from "../../lib/format";
import { c } from "../../lib/theme";
import { useLoad } from "../../lib/useLoad";

const STATE: Record<TaskState, { label: string; fg: string; bg: string }> = {
  OPEN: { label: "Bajarilmagan", fg: c.primary, bg: c.primarySoft },
  MISSING: { label: "Muddati o'tgan", fg: c.danger, bg: c.dangerSoft },
  RETURNED: { label: "Qaytarilgan", fg: c.warning, bg: c.warningSoft },
  SUBMITTED: { label: "Yuborilgan", fg: c.info, bg: c.infoSoft },
  LATE: { label: "Kech yuborilgan", fg: c.warning, bg: c.warningSoft },
  REVIEWED: { label: "Tekshirilgan", fg: c.success, bg: c.successSoft },
};
const TABS = {
  todo: { label: "Bajarish kerak", states: ["OPEN", "MISSING", "RETURNED"] },
  sent: { label: "Yuborilgan", states: ["SUBMITTED", "LATE"] },
  done: { label: "Tekshirilgan", states: ["REVIEWED"] },
} as const;
type Tab = keyof typeof TABS;

export default function Tasks() {
  return (
    <FamilyScreen title="Topshiriqlar" scroll={false}>
      {(child) => <Body child={child} />}
    </FamilyScreen>
  );
}

function Body({ child }: { child: CabinetChild }) {
  const fam = useFamily();
  const toast = useToast();
  const [tab, setTab] = useState<Tab>("todo");
  const [answering, setAnswering] = useState<StudentTask | null>(null);
  const { data, error, reload } = useLoad<{
    items: StudentTask[];
    maxMark: number;
  }>(`tasks/student/${child.id}`);
  if (error && !data)
    return <ErrorView message={error} onRetry={() => void reload()} />;
  if (!data) return <Loading />;
  const groups = Object.fromEntries(
    (Object.keys(TABS) as Tab[]).map((t) => [
      t,
      data.items.filter((i) =>
        (TABS[t].states as readonly string[]).includes(i.state),
      ),
    ]),
  ) as Record<Tab, StudentTask[]>;
  const list = [...groups[tab]].sort((a, b) =>
    tab === "todo"
      ? a.dueOn.localeCompare(b.dueOn)
      : b.dueOn.localeCompare(a.dueOn),
  );
  // Own scroll view, so the toast sits over the screen bottom rather than inside the list.
  return (
    <View style={{ flex: 1 }}>
      <ScrollView
        contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 40 }}
      >
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: 8 }}
        >
          {(Object.keys(TABS) as Tab[]).map((t) => (
            <Chip
              key={t}
              label={`${TABS[t].label} (${groups[t].length})`}
              active={tab === t}
              onPress={() => setTab(t)}
            />
          ))}
        </ScrollView>
        {list.length === 0 ? (
          <Empty
            icon="checkmark-done-circle-outline"
            tone={tab === "todo" ? c.success : c.primary}
            title={
              tab === "todo"
                ? "Bajariladigan topshiriq yo'q"
                : "Bu ro'yxat bo'sh"
            }
            text={
              tab === "todo"
                ? "Yangi topshiriq berilganda shu yerda ko'rinadi."
                : undefined
            }
          />
        ) : null}
        {list.map((t) => {
          const s = STATE[t.state];
          return (
            <Card key={t.id} style={{ gap: 8 }}>
              <View
                style={{ flexDirection: "row", alignItems: "center", gap: 8 }}
              >
                <View style={[st.dot, { backgroundColor: t.subject.color }]} />
                <Text style={st.meta} numberOfLines={1}>
                  {t.subject.name} · {t.teacher}
                </Text>
                <View
                  style={[
                    st.pill,
                    { backgroundColor: s.bg, marginLeft: "auto" },
                  ]}
                >
                  <Text style={[st.pillText, { color: s.fg }]}>{s.label}</Text>
                </View>
              </View>
              <Text style={st.title}>{t.title}</Text>
              <View
                style={{ flexDirection: "row", alignItems: "center", gap: 6 }}
              >
                <Ionicons
                  name="calendar-outline"
                  size={15}
                  color={t.state === "MISSING" ? c.danger : c.muted}
                />
                <Text
                  style={[
                    st.meta,
                    t.state === "MISSING" && { color: c.danger },
                  ]}
                >
                  Muddat: {dueLabel(t.dueOn)}
                </Text>
                {t.submission?.mark != null ? (
                  <View
                    style={[
                      st.pill,
                      { backgroundColor: c.successSoft, marginLeft: "auto" },
                    ]}
                  >
                    <Text style={[st.pillText, { color: c.success }]}>
                      Baho: {t.submission.mark}/{data.maxMark}
                    </Text>
                  </View>
                ) : null}
              </View>
              {t.description ? (
                <Text style={st.desc}>{t.description}</Text>
              ) : null}
              {t.file ? (
                <View style={st.file}>
                  <Ionicons name="attach" size={16} color={c.muted} />
                  <Text style={st.meta} numberOfLines={1}>
                    {t.file.name} (faylni web-saytdan oching)
                  </Text>
                </View>
              ) : null}
              {t.submission ? (
                <View style={st.answer}>
                  <Text style={st.answerHead}>Javob</Text>
                  {t.submission.answer ? (
                    <Text style={st.desc}>{t.submission.answer}</Text>
                  ) : null}
                  {t.submission.file ? (
                    <View style={st.file}>
                      <Ionicons name="document-attach" size={16} color={c.primary} />
                      <Text style={st.meta} numberOfLines={1}>
                        {t.submission.file.name}
                      </Text>
                    </View>
                  ) : null}
                  {t.submission.feedback ? (
                    <View
                      style={[
                        st.feedback,
                        t.state === "RETURNED" && {
                          backgroundColor: c.warningSoft,
                        },
                      ]}
                    >
                      <Text style={st.desc}>
                        <Text style={{ fontWeight: "700" }}>O'qituvchi: </Text>
                        {t.submission.feedback}
                      </Text>
                    </View>
                  ) : null}
                </View>
              ) : null}
              {!fam.parent && t.state !== "REVIEWED" ? (
                <Button
                  title={
                    t.submission ? "Javobni o'zgartirish" : "Javob yuborish"
                  }
                  icon="send"
                  variant={t.submission ? "outline" : "primary"}
                  onPress={() => setAnswering(t)}
                />
              ) : null}
            </Card>
          );
        })}
      </ScrollView>
      <AnswerSheet
        task={answering}
        studentId={child.id}
        onClose={(saved) => {
          setAnswering(null);
          if (saved) {
            toast.show("Javob yuborildi");
            void reload();
          }
        }}
        onError={(m) => toast.show(m, "error")}
      />
      {toast.node}
    </View>
  );
}

/** A pupil answers with text, a file, or both. */
function AnswerSheet({
  task,
  studentId,
  onClose,
  onError,
}: {
  task: StudentTask | null;
  studentId: string;
  onClose: (saved: boolean) => void;
  onError: (m: string) => void;
}) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [file, setFile] = useState<FileMeta | null>(null);
  const [uploading, setUploading] = useState(false);
  useEffect(() => {
    setText(task?.submission?.answer ?? "");
    const f = task?.submission?.file;
    setFile(f ? { id: f.id, name: f.name, size: 0 } : null);
  }, [task]);
  const send = async () => {
    if (!task) return;
    if (!text.trim() && !file) return onError("Javob yozing yoki fayl biriktiring");
    setBusy(true);
    try {
      await api("tasks/submit", {
        homeworkId: task.id,
        studentId,
        answer: text.trim(),
        fileId: file?.id ?? null,
        revision: task.submission?.revision ?? 0,
      });
      onClose(true);
    } catch (e) {
      onError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Sheet
      visible={!!task}
      title={task?.title ?? ""}
      onClose={() => onClose(false)}
    >
      {task && task.dueOn < todayIso() ? (
        <View style={[st.feedback, { backgroundColor: c.warningSoft }]}>
          <Text style={st.desc}>
            Muddat o'tgan. Javob "kech yuborilgan" deb belgilanadi.
          </Text>
        </View>
      ) : null}
      <Field
        label="Javob"
        value={text}
        onChangeText={setText}
        multiline
        maxLength={5000}
        placeholder="Javobingizni yozing"
      />
      <FileAttach
        value={file}
        onChange={setFile}
        onError={onError}
        onBusy={setUploading}
      />
      <Text style={st.meta}>
        O'qituvchi tekshirgunga qadar javobni o'zgartirish mumkin.
      </Text>
      <Button
        title="Yuborish"
        icon="send"
        busy={busy}
        disabled={uploading}
        onPress={() => void send()}
      />
    </Sheet>
  );
}

const st = StyleSheet.create({
  dot: { width: 10, height: 10, borderRadius: 5 },
  meta: { fontSize: 13, color: c.muted, flexShrink: 1 },
  pill: { borderRadius: 8, paddingHorizontal: 8, paddingVertical: 3 },
  pillText: { fontSize: 12, fontWeight: "700" },
  title: { fontSize: 17, fontWeight: "800", color: c.fg },
  desc: { fontSize: 15, color: c.fgSoft, lineHeight: 21 },
  file: { flexDirection: "row", alignItems: "center", gap: 6 },
  answer: {
    borderTopWidth: 1,
    borderTopColor: c.border,
    borderStyle: "dashed",
    paddingTop: 8,
    gap: 6,
  },
  answerHead: { fontSize: 13, fontWeight: "700", color: c.muted },
  feedback: { backgroundColor: c.infoSoft, borderRadius: 10, padding: 10 },
});
