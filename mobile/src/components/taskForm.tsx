import { useState } from "react";
import { Text, View } from "react-native";
import { Button, Chip, Field } from "./ui";
import { api, type FileMeta } from "../lib/api";
import { FileAttach } from "./fileAttach";
import { addDays, longDate } from "../lib/format";
import { c } from "../lib/theme";

/** New task for one class-subject: title, description, an optional file and a due date picked with quick chips. */
export function TaskForm({ assignmentId, today, onDone, onCancel, onError }: { assignmentId: string | null; today: string; onDone: () => void | Promise<void>; onCancel: () => void; onError: (m: string) => void }) {
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [due, setDue] = useState(addDays(today, 2));
  const [busy, setBusy] = useState(false);
  const [file, setFile] = useState<FileMeta | null>(null);
  const [uploading, setUploading] = useState(false);
  const quick = [
    { label: "Ertaga", d: addDays(today, 1) },
    { label: "3 kun", d: addDays(today, 3) },
    { label: "1 hafta", d: addDays(today, 7) },
  ];
  const create = async () => {
    if (!assignmentId) return;
    setBusy(true);
    try {
      await api("tasks", { assignmentId, title: title.trim(), description: description.trim(), assignedOn: today, dueOn: due, graded: true, fileId: file?.id ?? null });
      await onDone();
    } catch (e) {
      onError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <View style={{ gap: 14 }}>
      <Field label="Topshiriq nomi" value={title} onChangeText={setTitle} placeholder="masalan: 12-mashq" maxLength={150} />
      <Field label="Tavsif" value={description} onChangeText={setDescription} placeholder="Nima qilish kerak" multiline maxLength={5000} />
      <FileAttach value={file} onChange={setFile} onError={onError} onBusy={setUploading} />
      <View style={{ gap: 8 }}>
        <Text style={{ fontSize: 14, fontWeight: "600", color: c.fgSoft }}>Muddat: {longDate(due)}</Text>
        <View style={{ flexDirection: "row", gap: 6, flexWrap: "wrap" }}>
          {quick.map((q) => (
            <Chip key={q.label} label={q.label} active={due === q.d} onPress={() => setDue(q.d)} />
          ))}
          <Chip label="−1 kun" onPress={() => setDue(due > addDays(today, 1) ? addDays(due, -1) : due)} />
          <Chip label="+1 kun" onPress={() => setDue(addDays(due, 1))} />
        </View>
      </View>
      <View style={{ flexDirection: "row", gap: 10 }}>
        <Button title="Bekor qilish" variant="outline" onPress={onCancel} style={{ flex: 1 }} />
        <Button title="Berish" icon="send" onPress={create} busy={busy} disabled={!assignmentId || title.trim().length < 2 || uploading} style={{ flex: 1 }} />
      </View>
    </View>
  );
}
