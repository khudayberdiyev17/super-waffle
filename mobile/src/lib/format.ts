export const WEEKDAYS = ["Du", "Se", "Ch", "Pa", "Ju", "Sh", "Ya"];
export const MONTHS = ["yanvar", "fevral", "mart", "aprel", "may", "iyun", "iyul", "avgust", "sentabr", "oktabr", "noyabr", "dekabr"];

const pad = (n: number) => String(n).padStart(2, "0");
/** Local calendar date as YYYY-MM-DD. */
export const isoDate = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const parseDate = (s: string) => {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d);
};
export const addDays = (s: string, n: number) => {
  const d = parseDate(s);
  d.setDate(d.getDate() + n);
  return isoDate(d);
};
export const todayIso = () => isoDate(new Date());
export const time = (min: number) => `${pad(Math.floor(min / 60))}:${pad(min % 60)}`;
export const weekdayIndex = (s: string) => (parseDate(s).getDay() + 6) % 7;
export function longDate(s: string) {
  const d = parseDate(s);
  return `${d.getDate()}-${MONTHS[d.getMonth()]}`;
}
export function dueLabel(due: string, today = todayIso()) {
  if (due === today) return "Bugun";
  if (due === addDays(today, 1)) return "Ertaga";
  if (due < today) return `${longDate(due)} (o'tgan)`;
  return longDate(due);
}
export function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join("");
}

/** Uzbek phone as typed or stored → "+998 90 000 00 01" (partial input is formatted as far as it goes). */
export function formatPhone(raw: string | null | undefined) {
  let d = String(raw ?? "").replace(/\D/g, "");
  if (!d) return "";
  if (!d.startsWith("998")) d = ("998" + d).slice(0, 12);
  d = d.slice(0, 12);
  const parts = [d.slice(0, 3), d.slice(3, 5), d.slice(5, 8), d.slice(8, 10), d.slice(10, 12)].filter(Boolean);
  return "+" + parts.join(" ");
}
/** The form the API stores: "+998900000001". */
export const phoneDigits = (formatted: string) => "+" + formatted.replace(/\D/g, "");
