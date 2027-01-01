/** Thin client for the Edunis API. The session token travels as a Bearer header. */
let base = "";
let token: string | null = null;
let onUnauthorized: (() => void) | null = null;

export function configure(server: string, t: string | null) {
  base = normalizeServer(server);
  token = t;
}
export function setUnauthorizedHandler(fn: (() => void) | null) {
  onUnauthorized = fn;
}
export function normalizeServer(s: string) {
  let v = s.trim().replace(/\/+$/, "");
  if (v && !/^https?:\/\//i.test(v)) v = "http://" + v;
  return v;
}

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

export async function api<T>(path: string, body?: unknown): Promise<T> {
  let r: Response;
  try {
    r = await fetch(`${base}/api/${path}`, {
      method: body === undefined ? "GET" : "POST",
      headers: {
        Accept: "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError("Serverga ulanib bo'lmadi. Internetni tekshiring.", 0);
  }
  const text = await r.text();
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }
  if (!r.ok) {
    if (r.status === 401 && token) onUnauthorized?.();
    const m = (data as { message?: unknown } | null)?.message;
    throw new ApiError(Array.isArray(m) ? m.join(", ") : typeof m === "string" ? m : `Xatolik (${r.status})`, r.status);
  }
  return data as T;
}

export type FileMeta = { id: string; name: string; size: number; mime?: string };
export const MAX_UPLOAD = 30 * 1024 * 1024;

/**
 * Sends a picked file to api/files as the raw request body. The server screens the content
 * (type signature, macros, archive contents) and answers with a readable error if it refuses it.
 */
export async function uploadFile(f: { uri: string; name: string; size?: number; file?: Blob }): Promise<FileMeta> {
  if (f.size !== undefined && f.size > MAX_UPLOAD) throw new ApiError("Fayl 30 MB dan oshmasin", 413);
  let blob: Blob;
  try {
    blob = f.file ?? (await (await fetch(f.uri)).blob());
  } catch {
    throw new ApiError("Faylni o'qib bo'lmadi", 0);
  }
  if (blob.size > MAX_UPLOAD) throw new ApiError("Fayl 30 MB dan oshmasin", 413);
  let r: Response;
  try {
    r = await fetch(`${base}/api/files`, {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/octet-stream",
        "x-file-name": encodeURIComponent(f.name),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: blob,
    });
  } catch {
    throw new ApiError("Serverga ulanib bo'lmadi. Internetni tekshiring.", 0);
  }
  const data = (await r.json().catch(() => null)) as (FileMeta & { message?: unknown }) | null;
  if (!r.ok) {
    if (r.status === 401 && token) onUnauthorized?.();
    if (r.status === 413) throw new ApiError("Fayl 30 MB dan oshmasin", 413);
    throw new ApiError(typeof data?.message === "string" ? data.message : "Fayl yuklanmadi", r.status);
  }
  return data as FileMeta;
}

/** Address of a stored file that works for two minutes without the session token. */
export async function fileLink(id: string) {
  const { path } = await api<{ path: string }>(`files/${encodeURIComponent(id)}/link`, {});
  return `${base}/api/${path}`;
}

/** One-visit link to NIS GAME for the signed-in pupil. */
export async function gameLink() {
  return base + (await api<{ path: string }>("game/ticket", {})).path;
}

/** Picture of a gift in the coin shop. */
export const imageUrl = (id: string) => `${base}/api/coins/image/${encodeURIComponent(id)}`;

/* ───── Response types ───── */
export type CoinKind = "ACADEMIC" | "SYSTEM";
export type CoinEntry = { id: string; kind: CoinKind; source: string; amount: number; reason: string; onDate: string; voidedAt: string | null; voidReason: string; givenBy?: string | null };
export type CoinWallet = {
  academic: number;
  system: number;
  visits: { days: number; goal: number; coins: number; daily: number };
  earned: number;
  spent: number;
  streak: { days: number; goal: number; coins: number };
  rules: { mark: number; topMark: number; conduct: number; payment: number; streak: number; streakDays: number };
  items: CoinEntry[];
  total: number;
  pageSize: number;
};
export type Reward = { id: string; name: string; description: string; price: number; stock: number | null; imageId: string | null };
export type CoinShop = { balance: number; canBuy: boolean; rewards: Reward[]; orders: { id: string; name: string; price: number; status: string; note: string; createdAt: string }[] };
export type AuctionLot = {
  id: string;
  name: string;
  description: string;
  imageId: string | null;
  startPrice: number;
  step: number;
  startsAt: string;
  endsAt: string;
  status: "OPEN" | "SOLD" | "UNSOLD" | "GIVEN" | "CANCELLED";
  price: number;
  minBid: number;
  leader: { id: string; fullName: string; className: string | null } | null;
  bidCount: number;
};
export type AuctionFeed = { now: string; academic: number; system: number; share: number; canBid: boolean; items: AuctionLot[] };
export type TeacherCoins = { groups: { id: string; name: string; students: { id: string; fullName: string }[] }[]; limit: number; used: number; maxOnce: number; recent: (CoinEntry & { student: string })[] };
export type User = { id: string; name: string; phone: string | null; role: string };
export type Subject = { id: string; name: string; color: string };
export type TodayItem = {
  slotId: string;
  assignmentId: string;
  startMinute: number;
  endMinute: number;
  room: string | null;
  schoolClass: string;
  group: string | null;
  subject: Subject;
  students: number;
  attendanceMarked: number;
  topic: string | null;
  homework: string | null;
  marks: number;
};
export type Today = {
  date: string;
  items: TodayItem[];
  debt: { date: string; slotId: string; assignmentId: string; startMinute: number; schoolClass: string; subject: { name: string; color: string } }[];
};
export type LessonStudent = {
  enrollmentId: string;
  student: { id: string; code: string; fullName: string };
  attendance: { status: "PRESENT" | "ABSENT" | "LATE" | "EXCUSED"; note: string; revision: number } | null;
  mark: { mark: number; comment: string; revision: number } | null;
  conduct: number | null;
};
export type Lesson = {
  date: string;
  today: string;
  slot: { id: string; startMinute: number; endMinute: number; room: string | null };
  assignment: { id: string; schoolClass: string; group: string | null; subject: Subject };
  term: { id: string; number: number; closed: boolean } | null;
  editable: boolean;
  maxMark: number;
  lesson: { topic: string; topicId: string | null; homework: string; revision: number };
  students: LessonStudent[];
  topics: { id: string; order: number; title: string; used: number }[];
  tasks: { id: string; title: string; assignedOn: string; dueOn: string; graded: boolean; submitted: number; waiting: number }[];
};
export type TaskListItem = {
  id: string;
  title: string;
  dueOn: string;
  assignedOn: string;
  active: boolean;
  assignment: { schoolClass: { name: string }; subject: { name: string; color: string }; group: { name: string } | null };
  counts: { roster: number; submitted: number; reviewed: number; waiting: number; missing: number };
};
export type Submission = {
  id: string;
  answer: string;
  file: { id: string; name: string; size: number } | null;
  submittedAt: string;
  status: string;
  mark: number | null;
  feedback: string;
  revision: number;
};
export type TaskDetail = {
  task: { id: string; title: string; description: string; assignedOn: string; dueOn: string; graded: boolean; assignment: { schoolClass: { name: string }; subject: { name: string; color: string } } };
  maxMark: number;
  canEdit: boolean;
  rows: { student: { id: string; fullName: string }; state: string; submission: Submission | null }[];
};
export type Assignment = {
  id: string;
  schoolClass: { id: string; name: string; grade: number };
  subject: Subject & { seasonal?: boolean };
  group: string | null;
  students: number;
  lessons: number;
  withTopic: number;
  marks: number;
  average: number | null;
};
export type JournalGrid = {
  assignment: { id: string; schoolClass: { id: string; name: string }; subject: Subject; group: { name: string } | null };
  terms: { id: string; number: number }[];
  term: { id: string; number: number; closed?: boolean } | null;
  maxMark: number;
  students: { studentId: string; fullName: string; enrollments: { id: string }[] }[];
  lessons: { slotId: string; date: string; lessonId: string | null; topic: string; cancelled: boolean }[];
  marks: { lessonId: string; studentId: string; mark: number }[];
  attendance: { enrollmentId: string; status: "PRESENT" | "ABSENT" | "LATE" | "EXCUSED"; lessonDate: string }[];
  assessments: { id: string; title: string; kind: string; heldOn: string; grades: { studentId: string; score: number }[] }[];
};
export type SeasonalSheet = {
  assessment: { id: string; title: string } | null;
  title: string;
  term: { id: string; number: number; closed: boolean } | null;
  canEdit: boolean;
  rows: { student: { id: string; code: string; fullName: string }; score: number | null; note: string; revision: number }[];
};
export type Performance = {
  items: { studentId: string; fullName: string; className: string; subject?: { id: string; name: string; color: string }; lessonAverage: number | null; lessonMarks: number; formative: number | null; summative: number | null; total: number | null }[];
  total: number;
  page: number;
  pageSize: number;
  summary: { average: number | null; excellent: number; good: number; satisfactory: number; weak: number };
};
export type AttendanceReport = {
  month: string;
  total: number;
  items: { id: string; code: string; fullName: string; PRESENT: number; ABSENT: number; LATE: number; EXCUSED: number; total: number }[];
};

/* ───── Family cabinet (parents and students) ───── */
export type CabinetChild = {
  id: string;
  code: string | null;
  fullName: string;
  birthDate: string | null;
  archivedAt: string | null;
  schoolClass: { name: string; grade: number; homeroomTeacher: string | null; year: string } | null;
};
export type CabinetChildren = { role: "PARENT" | "STUDENT"; maxMark: number; items: CabinetChild[] };
export type SubjectRef = { id?: string; name: string; color: string; seasonal?: boolean };
export type DiaryLesson = {
  slotId: string;
  startMinute: number;
  endMinute: number;
  room: string | null;
  subject: SubjectRef | null;
  teacher: string | null;
  group: string | null;
  topic: string | null;
  homework: string | null;
  mark: number | null;
  comment: string | null;
  attendance: "PRESENT" | "LATE" | "ABSENT" | "EXCUSED" | null;
};
export type Balance = { charged: number; paid: number; balance: number };
export type Overview = {
  schoolClass: { name: string; homeroomTeacher: string | null; year: string } | null;
  today: DiaryLesson[];
  marks: { id: string; mark: number; comment: string | null; date: string; subject: SubjectRef }[];
  average: number | null;
  attendance: { total: number; present: number; late: number; absent: number; excused: number };
  homework: { id: string; date: string; text: string; subject: SubjectRef }[];
  balance: Balance | null;
};
export type DiaryWeek = { from: string; to: string; days: { date: string; weekday: number; lessons: DiaryLesson[] }[] };
export type CabinetTimetable = {
  periods: { number: number; startMinute: number; endMinute: number }[];
  slots: { id: string; weekday: number; startMinute: number; endMinute: number; room: string | null; subject: SubjectRef; teacher: string; group: string | null }[];
};
export type CabinetMarks = {
  terms: { id: string; number: number; startsOn: string; endsOn: string; closed: boolean }[];
  term: string | null;
  subjects: {
    subject: SubjectRef;
    teacher: string | null;
    average: number | null;
    marks: { id: string; mark: number; comment: string | null; date: string; topic: string | null }[];
    seasonal: { id: string; score: number; title: string; kind: "FORMATIVE" | "SUMMATIVE"; date: string }[];
  }[];
};
export type CabinetAttendance = {
  total: number;
  counts: Record<"PRESENT" | "LATE" | "ABSENT" | "EXCUSED", number>;
  months: { month: string; PRESENT: number; LATE: number; ABSENT: number; EXCUSED: number }[];
  items: { id: string; date: string; status: "LATE" | "ABSENT" | "EXCUSED"; startMinute: number; subject: SubjectRef }[];
};
export type TaskState = "OPEN" | "MISSING" | "RETURNED" | "SUBMITTED" | "LATE" | "REVIEWED";
export type StudentTask = {
  id: string;
  title: string;
  description: string;
  assignedOn: string;
  dueOn: string;
  graded: boolean;
  file: { id: string; name: string } | null;
  subject: SubjectRef;
  teacher: string;
  state: TaskState;
  submission: { id: string; answer: string; file: { id: string; name: string } | null; submittedAt: string; status: string; mark: number | null; feedback: string | null; revision: number } | null;
};
export type CabinetPayments = {
  contracts: { id: string; number: string; monthlyFee: number; discount: number; startsOn: string; endsOn: string; closedAt: string | null; year: { name: string } }[];
  summary: Balance;
  entries: { id: string; date: string; type: "CHARGE" | "PAYMENT" | "REFUND"; month: string | null; amount: number; method: string | null; balance: number }[];
};
