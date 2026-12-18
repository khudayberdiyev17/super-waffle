import { alpha, createTheme } from "@mui/material";
import "@fontsource-variable/lexend";
import "@fontsource-variable/source-sans-3";

/*
 * Edunis design tokens.
 * Source: ui-ux-pro-max design system — "App Shell" pattern, Flat Design,
 * density 8 (dashboard). Fonts: Lexend (headings) + Source Sans 3 (body).
 */
export const tokens = {
  primary: "#2563EB",
  primaryDark: "#1D4ED8",
  primarySoft: "#EFF4FF",
  accent: "#EA580C",
  bg: "#F6F8FB",
  card: "#FFFFFF",
  fg: "#0F172A",
  fgSoft: "#334155",
  muted: "#64748B",
  border: "#E2E8F0",
  borderStrong: "#CBD5E1",
  surface: "#F1F5F9",
  success: "#15803D",
  warning: "#B45309",
  danger: "#DC2626",
  info: "#0369A1",
  sidebar: "#0B1220",
  sidebarHover: "#162033",
  sidebarActive: "#1E2A44",
  sidebarText: "#94A3B8",
  sidebarTextStrong: "#E2E8F0",
  heading: '"Lexend Variable", "Segoe UI", system-ui, sans-serif',
  body: '"Source Sans 3 Variable", "Segoe UI", system-ui, sans-serif',
  radius: 10,
  ease: "cubic-bezier(0.2, 0, 0, 1)",
};

/** Tinted colour pairs for KPI icons and status chips (bg / fg, AA contrast). */
export const tints = {
  blue: { bg: "#EFF4FF", fg: "#1D4ED8" },
  green: { bg: "#ECFDF3", fg: "#15803D" },
  orange: { bg: "#FFF4EC", fg: "#C2410C" },
  red: { bg: "#FEF2F2", fg: "#B91C1C" },
  violet: { bg: "#F4F1FF", fg: "#6D28D9" },
  teal: { bg: "#ECFDFB", fg: "#0F766E" },
  slate: { bg: "#F1F5F9", fg: "#334155" },
} as const;
export type Tint = keyof typeof tints;

const heading = { fontFamily: tokens.heading, letterSpacing: "-0.01em" };

export const theme = createTheme({
  palette: {
    primary: { main: tokens.primary, dark: tokens.primaryDark, contrastText: "#fff" },
    secondary: { main: tokens.accent, contrastText: "#fff" },
    success: { main: tokens.success },
    warning: { main: tokens.warning },
    error: { main: tokens.danger },
    info: { main: tokens.info },
    background: { default: tokens.bg, paper: tokens.card },
    text: { primary: tokens.fg, secondary: tokens.muted },
    divider: tokens.border,
  },
  shape: { borderRadius: tokens.radius },
  typography: {
    fontFamily: tokens.body,
    fontSize: 15,
    h1: { ...heading, fontWeight: 650, fontSize: "2.25rem" },
    h2: { ...heading, fontWeight: 650, fontSize: "1.875rem" },
    h3: { ...heading, fontWeight: 600, fontSize: "1.5rem" },
    h4: { ...heading, fontWeight: 600, fontSize: "1.375rem" },
    h5: { ...heading, fontWeight: 600, fontSize: "1.125rem" },
    h6: { ...heading, fontWeight: 600, fontSize: "1rem" },
    subtitle1: { fontWeight: 600 },
    subtitle2: { fontWeight: 600, fontSize: "0.875rem" },
    body1: { fontSize: "0.9375rem", lineHeight: 1.55 },
    body2: { fontSize: "0.875rem", lineHeight: 1.5 },
    button: { fontWeight: 600, textTransform: "none", letterSpacing: 0 },
    overline: { fontWeight: 700, letterSpacing: "0.08em", fontSize: "0.6875rem" },
  },
  transitions: { easing: { easeInOut: tokens.ease, easeOut: tokens.ease } },
  components: {
    MuiCssBaseline: {
      styleOverrides: {
        body: { backgroundColor: tokens.bg, WebkitFontSmoothing: "antialiased" },
        "::selection": { background: alpha(tokens.primary, 0.18) },
        "@media (prefers-reduced-motion: reduce)": {
          "*, *::before, *::after": {
            animationDuration: "0.01ms !important",
            transitionDuration: "0.01ms !important",
          },
        },
      },
    },
    MuiButtonBase: { defaultProps: { disableRipple: true } },
    MuiButton: {
      defaultProps: { disableElevation: true },
      styleOverrides: {
        root: {
          borderRadius: 8,
          minHeight: 38,
          paddingInline: 14,
          transition: `background-color 150ms ${tokens.ease}, border-color 150ms ${tokens.ease}, color 150ms ${tokens.ease}`,
          "&.Mui-focusVisible": { outline: `2px solid ${tokens.primary}`, outlineOffset: 2 },
        },
        sizeSmall: { minHeight: 32, paddingInline: 10, fontSize: "0.8125rem" },
        sizeLarge: { minHeight: 46, fontSize: "1rem" },
        outlined: {
          borderColor: tokens.border,
          color: tokens.fgSoft,
          backgroundColor: tokens.card,
          "&:hover": { borderColor: tokens.borderStrong, backgroundColor: tokens.surface },
        },
        text: { "&:hover": { backgroundColor: tokens.primarySoft } },
      },
    },
    MuiIconButton: {
      styleOverrides: {
        root: {
          borderRadius: 8,
          "&.Mui-focusVisible": { outline: `2px solid ${tokens.primary}`, outlineOffset: 2 },
        },
      },
    },
    MuiPaper: {
      defaultProps: { elevation: 0 },
      styleOverrides: {
        root: { backgroundImage: "none" },
        outlined: { borderColor: tokens.border },
        rounded: { borderRadius: 12 },
      },
    },
    MuiCard: {
      defaultProps: { variant: "outlined" },
      styleOverrides: { root: { borderRadius: 12, borderColor: tokens.border } },
    },
    MuiTextField: { defaultProps: { size: "small" } },
    MuiOutlinedInput: {
      styleOverrides: {
        root: {
          borderRadius: 8,
          backgroundColor: tokens.card,
          "& .MuiOutlinedInput-notchedOutline": { borderColor: tokens.border },
          "&:hover .MuiOutlinedInput-notchedOutline": { borderColor: tokens.borderStrong },
          "&.Mui-focused .MuiOutlinedInput-notchedOutline": { borderWidth: 1.5 },
        },
        input: { paddingBlock: 9 },
      },
    },
    MuiInputLabel: { styleOverrides: { root: { fontSize: "0.9rem" } } },
    MuiFormHelperText: { styleOverrides: { root: { marginInline: 2 } } },
    MuiChip: {
      styleOverrides: {
        root: { borderRadius: 6, fontWeight: 600, fontSize: "0.8125rem" },
        sizeSmall: { height: 24 },
        filled: { backgroundColor: tokens.surface, color: tokens.fgSoft },
        colorPrimary: { backgroundColor: tokens.primarySoft, color: tokens.primaryDark },
        clickable: { "&:hover": { backgroundColor: "#E2E8F0" } },
      },
    },
    MuiAlert: {
      styleOverrides: {
        root: { borderRadius: 10, alignItems: "center", fontSize: "0.9rem", border: "1px solid" },
        standardInfo: { backgroundColor: "#F0F7FF", borderColor: "#CFE3FB", color: "#0C4A6E" },
        standardSuccess: { backgroundColor: "#F0FDF4", borderColor: "#BBF7D0", color: "#14532D" },
        standardWarning: { backgroundColor: "#FFFBEB", borderColor: "#FDE68A", color: "#78350F" },
        standardError: { backgroundColor: "#FEF2F2", borderColor: "#FECACA", color: "#7F1D1D" },
      },
    },
    MuiLinearProgress: {
      styleOverrides: {
        root: { height: 3, borderRadius: 2, backgroundColor: tokens.primarySoft },
      },
    },
    MuiDialog: {
      styleOverrides: {
        paper: { borderRadius: 14, border: `1px solid ${tokens.border}`, boxShadow: "0 24px 48px -12px rgba(15,23,42,.25)" },
      },
    },
    MuiDialogTitle: {
      styleOverrides: { root: { ...heading, fontWeight: 600, fontSize: "1.125rem", paddingBottom: 8 } },
    },
    MuiDialogActions: { styleOverrides: { root: { padding: "12px 24px 20px" } } },
    MuiMenu: {
      styleOverrides: {
        paper: { border: `1px solid ${tokens.border}`, boxShadow: "0 12px 32px -8px rgba(15,23,42,.18)" },
      },
    },
    MuiMenuItem: { styleOverrides: { root: { fontSize: "0.9rem", minHeight: 38 } } },
    MuiTableCell: {
      styleOverrides: {
        root: { borderColor: tokens.border, paddingBlock: 11, fontSize: "0.9rem" },
        head: {
          backgroundColor: "#F8FAFC",
          color: tokens.muted,
          fontWeight: 700,
          fontSize: "0.75rem",
          textTransform: "uppercase",
          letterSpacing: "0.04em",
          whiteSpace: "nowrap",
        },
      },
    },
    MuiTableRow: {
      styleOverrides: { root: { "&.MuiTableRow-hover:hover": { backgroundColor: "#F8FAFC" } } },
    },
    MuiTabs: {
      styleOverrides: {
        root: { minHeight: 40 },
        indicator: { height: 2, borderRadius: 2 },
      },
    },
    MuiTab: {
      styleOverrides: { root: { minHeight: 40, textTransform: "none", fontWeight: 600, paddingInline: 12 } },
    },
    MuiTooltip: {
      styleOverrides: { tooltip: { backgroundColor: tokens.fg, fontSize: "0.8rem", borderRadius: 6 } },
    },
    MuiSkeleton: { styleOverrides: { root: { backgroundColor: tokens.surface } } },
  },
});
