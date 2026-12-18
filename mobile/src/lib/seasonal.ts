import { c } from "./theme";

/** Seasonal assessment kinds with their label and colours. */
export const KIND: Record<string, { label: string; fg: string; bg: string }> = {
  FORMATIVE: { label: "Formativ", fg: c.primary, bg: c.primarySoft },
  SUMMATIVE: { label: "Summativ", fg: c.warning, bg: c.warningSoft },
  MONTHLY_EXAM: { label: "Oylik imtihon", fg: c.info, bg: c.infoSoft },
};

/** Colour for a 0–100 score, on the same bands as O'zlashtirish (86 / 71 / 56). */
export const scoreColor = (v: number) => (v >= 86 ? c.success : v >= 71 ? c.primary : v >= 56 ? c.warning : c.danger);
