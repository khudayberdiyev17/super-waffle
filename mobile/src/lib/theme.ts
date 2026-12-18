/** Edunis mobile tokens: the same palette as the web app (apps/web/src/theme.ts). */
export const c = {
  primary: "#2563EB",
  primaryDark: "#1D4ED8",
  primarySoft: "#EFF4FF",
  bg: "#F6F8FB",
  card: "#FFFFFF",
  fg: "#0F172A",
  fgSoft: "#334155",
  muted: "#64748B",
  border: "#E2E8F0",
  surface: "#F1F5F9",
  success: "#15803D",
  successSoft: "#ECFDF3",
  warning: "#B45309",
  warningSoft: "#FFF7ED",
  danger: "#DC2626",
  dangerSoft: "#FEF2F2",
  info: "#0369A1",
  infoSoft: "#F0F9FF",
};

export const radius = 12;

/** Attendance states with their label and colours (text always shown, never colour alone). */
export const ATT = {
  PRESENT: { label: "Keldi", short: "K", fg: c.success, bg: c.successSoft },
  LATE: { label: "Kechikdi", short: "Ke", fg: c.warning, bg: c.warningSoft },
  ABSENT: { label: "Kelmadi", short: "Y", fg: c.danger, bg: c.dangerSoft },
  EXCUSED: { label: "Sababli", short: "S", fg: c.info, bg: c.infoSoft },
} as const;
export type AttStatus = keyof typeof ATT;

/** Colour for a mark on a 5- or 10-point scale. */
export function markColor(mark: number, max: number) {
  const r = mark / max;
  if (r >= 0.85) return c.success;
  if (r >= 0.65) return c.primary;
  if (r >= 0.5) return c.warning;
  return c.danger;
}
