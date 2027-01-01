import { useEffect, useState, type ReactNode } from "react";
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import type { CabinetChild, DiaryLesson } from "../lib/api";
import { useFamily } from "../lib/family";
import { time } from "../lib/format";
import { ATT, c, markColor } from "../lib/theme";
import { CoinChip } from "./coin";
import { AppBar, Avatar, Sheet, type BarAction } from "./shell";
import { Empty, ErrorView, Loading } from "./ui";

const childLine = (ch: CabinetChild) => (ch.schoolClass ? `${ch.schoolClass.name}-sinf · ${ch.schoolClass.year}` : "Sinf biriktirilmagan");

/**
 * Screen frame for the family cabinet: AppBar whose subtitle names the child on screen.
 * A parent with several children taps the people icon to switch. The body renders only
 * once a child is known, so screens can rely on `child`.
 */
export function FamilyScreen({
  title,
  actions = [],
  refreshing,
  onRefresh,
  scroll = true,
  children,
}: {
  title: string;
  actions?: BarAction[];
  refreshing?: boolean;
  onRefresh?: () => void;
  scroll?: boolean;
  children: (child: CabinetChild) => ReactNode;
}) {
  const fam = useFamily();
  const [switching, setSwitching] = useState(false);
  // Each screen opened asks for the balance again, so new coins show without a restart.
  const { reloadCoins } = fam;
  useEffect(() => reloadCoins(), [reloadCoins]);
  const many = fam.parent && fam.children.length > 1;
  const bar = (
    <AppBar
      title={title}
      right={fam.coins == null ? undefined : <CoinChip academic={fam.coins.academic} system={fam.coins.system} />}
      subtitle={fam.child ? (fam.parent ? fam.child.fullName : fam.child.schoolClass ? `${fam.child.schoolClass.name}-sinf` : undefined) : undefined}
      actions={[...actions, ...(many ? [{ icon: "people" as const, label: "Farzandni tanlash", onPress: () => setSwitching(true) }] : [])]}
    />
  );
  let body: ReactNode;
  if (!fam.child && fam.loading) body = <Loading />;
  else if (!fam.child && fam.error) body = <ErrorView message={fam.error} onRetry={() => void fam.reload()} />;
  else if (!fam.child)
    body = (
      <Empty
        icon="people-outline"
        title={fam.parent ? "Farzand biriktirilmagan" : "Profil biriktirilmagan"}
        text="Maktab ma'muriyati akkauntingizni o'quvchiga bog'lagach, ma'lumotlar shu yerda ko'rinadi."
      />
    );
  else if (!scroll) body = children(fam.child);
  else
    body = (
      <ScrollView
        contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 40 }}
        refreshControl={onRefresh ? <RefreshControl refreshing={!!refreshing} onRefresh={onRefresh} colors={[c.primary]} /> : undefined}
      >
        {children(fam.child)}
      </ScrollView>
    );
  return (
    <View style={{ flex: 1 }}>
      {bar}
      {body}
      <Sheet visible={switching} title="Farzandni tanlang" onClose={() => setSwitching(false)}>
        {fam.children.map((ch) => {
          const on = ch.id === fam.child?.id;
          return (
            <Pressable
              key={ch.id}
              accessibilityRole="radio"
              accessibilityState={{ selected: on }}
              onPress={() => {
                fam.pick(ch.id);
                setSwitching(false);
              }}
              style={({ pressed }) => [k.childRow, on && { borderColor: c.primary, backgroundColor: c.primarySoft }, pressed && { opacity: 0.75 }]}
            >
              <Avatar name={ch.fullName} size={46} />
              <View style={{ flex: 1 }}>
                <Text style={k.childName}>{ch.fullName}</Text>
                <Text style={k.childSub}>{childLine(ch)}</Text>
              </View>
              {on ? <Ionicons name="checkmark-circle" size={22} color={c.primary} /> : null}
            </Pressable>
          );
        })}
      </Sheet>
    </View>
  );
}

export function SectionTitle({ title, right }: { title: string; right?: ReactNode }) {
  return (
    <View style={k.secHead}>
      <Text style={k.secTitle}>{title}</Text>
      {right}
    </View>
  );
}

/** Mark in a rounded square, coloured by the school's scale. */
export function MarkBadge({ mark, max, size = 34 }: { mark: number; max: number; size?: number }) {
  const fg = markColor(mark, max);
  return (
    <View style={[k.mark, { width: size, height: size, borderColor: fg + "55", backgroundColor: fg + "14" }]}>
      <Text style={[k.markText, { color: fg, fontSize: size * 0.47 }]}>{mark}</Text>
    </View>
  );
}

export function AttPill({ status }: { status: keyof typeof ATT }) {
  const a = ATT[status];
  return (
    <View style={[k.pill, { backgroundColor: a.bg }]}>
      <Text style={[k.pillText, { color: a.fg }]}>{a.label}</Text>
    </View>
  );
}

/** One diary lesson: time, subject, teacher, topic, homework, mark and attendance. */
export function LessonRow({ l, max, showHomework = true }: { l: DiaryLesson; max: number; showHomework?: boolean }) {
  const color = l.subject?.color ?? c.primary;
  return (
    <View style={k.lesson}>
      <View style={[k.stripe, { backgroundColor: color }]} />
      <View style={k.lessonTime}>
        <Text style={k.timeMain}>{time(l.startMinute)}</Text>
        <Text style={k.timeSub}>{time(l.endMinute)}</Text>
      </View>
      <View style={{ flex: 1, gap: 4 }}>
        <Text style={k.lessonSubject} numberOfLines={2}>
          {l.subject?.name ?? "Dars"}
          {l.group ? ` · ${l.group}` : ""}
        </Text>
        {l.teacher ? (
          <Text style={k.lessonMeta} numberOfLines={1}>
            {l.teacher}
            {l.room ? ` · ${l.room}` : ""}
          </Text>
        ) : null}
        {l.topic ? (
          <Text style={k.lessonTopic}>
            <Text style={{ fontWeight: "700" }}>Mavzu: </Text>
            {l.topic}
          </Text>
        ) : null}
        {showHomework && l.homework ? (
          <View style={k.hw}>
            <Ionicons name="home-outline" size={15} color={c.warning} />
            <Text style={k.hwText}>{l.homework}</Text>
          </View>
        ) : null}
        {l.comment ? <Text style={k.lessonMeta}>Izoh: {l.comment}</Text> : null}
        {l.attendance && l.attendance !== "PRESENT" ? (
          <View style={{ flexDirection: "row" }}>
            <AttPill status={l.attendance} />
          </View>
        ) : null}
      </View>
      {l.mark != null ? <MarkBadge mark={l.mark} max={max} /> : null}
    </View>
  );
}

export const k = StyleSheet.create({
  childRow: { flexDirection: "row", alignItems: "center", gap: 12, padding: 12, borderRadius: 14, borderWidth: 1, borderColor: c.border, minHeight: 64 },
  childName: { fontSize: 16, fontWeight: "700", color: c.fg },
  childSub: { fontSize: 13, color: c.muted, marginTop: 2 },
  secHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 6 },
  secTitle: { fontSize: 17, fontWeight: "800", color: c.fg },
  mark: { borderRadius: 10, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  markText: { fontWeight: "800" },
  pill: { borderRadius: 8, paddingHorizontal: 8, paddingVertical: 3 },
  pillText: { fontSize: 12, fontWeight: "700" },
  lesson: { flexDirection: "row", gap: 12, backgroundColor: c.card, borderRadius: 14, borderWidth: 1, borderColor: c.border, padding: 12, paddingLeft: 16, overflow: "hidden", alignItems: "flex-start" },
  stripe: { position: "absolute", left: 0, top: 0, bottom: 0, width: 4 },
  lessonTime: { width: 48 },
  timeMain: { fontSize: 15, fontWeight: "800", color: c.fg },
  timeSub: { fontSize: 13, color: c.muted },
  lessonSubject: { fontSize: 16, fontWeight: "700", color: c.fg },
  lessonMeta: { fontSize: 13, color: c.muted },
  lessonTopic: { fontSize: 14, color: c.fgSoft, lineHeight: 20 },
  hw: { flexDirection: "row", gap: 6, backgroundColor: c.warningSoft, borderRadius: 10, padding: 8, alignItems: "flex-start" },
  hwText: { flex: 1, fontSize: 14, color: c.fgSoft, lineHeight: 20 },
});
