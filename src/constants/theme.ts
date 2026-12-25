/**
 * Single source of truth untuk design tokens aplikasi Nota Sales Mringin.
 * Mengikuti wireframe resmi di folder wireframes/ (#3D4FB5 + #F7F8FC + #FFFFFF).
 */

import "@/global.css";
import { Platform } from "react-native";

export const Colors = {
  light: {
    text: "#1F1F1F",
    background: "#F7F8FC",
    backgroundElement: "#FFFFFF",
    backgroundSelected: "#E8EBFA",
    textSecondary: "#5F6377",
  },
  dark: {
    text: "#FFFFFF",
    background: "#12131A",
    backgroundElement: "#1E202B",
    backgroundSelected: "#2A325C",
    textSecondary: "#A3A8BD",
  },
} as const;

export type ThemeColor = keyof typeof Colors.light & keyof typeof Colors.dark;

export const FontFamily = {
  headingSemiBold: "Poppins_600SemiBold",
  headingBold: "Poppins_700Bold",
  headingExtraBold: "Poppins_800ExtraBold",
  bodyRegular: "Poppins_400Regular",
  bodyMedium: "Poppins_500Medium",
  bodySemiBold: "Poppins_600SemiBold",
  bodyBold: "Poppins_700Bold",
} as const;

export const Fonts = {
  sans: FontFamily.bodyRegular,
  display: FontFamily.headingExtraBold,
  serif: Platform.select({ ios: "ui-serif", default: "serif" }) ?? "serif",
  rounded: FontFamily.headingSemiBold,
  mono: Platform.select({ ios: "ui-monospace", default: "monospace" }) ?? "monospace",
} as const;

export const Spacing = {
  half: 2,
  one: 4,
  two: 8,
  three: 16,
  four: 24,
  five: 32,
  six: 64,
} as const;

export const BottomTabInset = Platform.select({ ios: 50, android: 80 }) ?? 0;
export const MaxContentWidth = 800;

export const WireframeTheme = {
  colors: {
    primary: "#3D4FB5",
    primaryDark: "#2E3D91",
    onPrimary: "#FFFFFF",
    primaryContainer: "#E8EBFA",
    onPrimaryContainer: "#3D4FB5",
    surface: "#F7F8FC",
    card: "#FFFFFF",
    onSurface: "#1F1F1F",
    muted: "#5F6377",
    outline: "#E6E9F4",
    divider: "#EEF0F7",
    error: "#C62828",
    errorBg: "#FDECEC",
    errorBorder: "#F5C2C2",
    success: "#1B7F4B",
    successBg: "#E8F5EE",
    successBorder: "#BDE5CE",
    warning: "#F5A623",
    warningBg: "#FEF4E1",
    warningBorder: "#F7D99C",
    onWarning: "#1F1F1F",
    pageBackdrop: "#E9ECF5",
  },
  radius: {
    sm: 8,
    md: 12,
    lg: 18,
    xl: 22,
    sheet: 28,
    full: 9999,
  },
} as const;

export function formatRupiah(amount: number): string {
  return `Rp${Math.round(amount).toLocaleString("id-ID")}`;
}

export function formatShortDate(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString("id-ID", {
      day: "numeric",
      month: "short",
      year: "numeric",
    });
  } catch {
    return iso;
  }
}

export function formatShortTime(iso: string): string {
  try {
    return new Date(iso).toLocaleTimeString("id-ID", {
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return "";
  }
}
