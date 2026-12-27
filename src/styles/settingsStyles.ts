import { StyleSheet } from "react-native";
import { FontFamily, WireframeTheme } from "@/constants/theme";

const C = WireframeTheme.colors;

/**
 * External StyleSheet (Modul 1) untuk layar Pengaturan dan Notifikasi.
 */
export const settingsStyles = StyleSheet.create({
  content: {
    flexGrow: 1,
    justifyContent: "space-between",
    padding: 16,
    paddingBottom: 24,
    gap: 20,
  },
  topGroup: {
    gap: 12,
  },
  profileCard: {
    backgroundColor: C.card,
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    borderColor: C.outline,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  avatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: C.primaryContainer,
    justifyContent: "center",
    alignItems: "center",
  },
  name: {
    fontSize: 16,
    fontFamily: FontFamily.headingExtraBold,
    color: C.onSurface,
  },
  email: {
    fontSize: 12,
    fontFamily: FontFamily.bodyRegular,
    color: C.muted,
    marginTop: 2,
  },
  rolePill: {
    backgroundColor: C.primaryContainer,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 9999,
  },
  roleText: {
    color: C.primary,
    fontSize: 12,
    fontFamily: FontFamily.headingBold,
  },
  menuCard: {
    backgroundColor: C.card,
    borderRadius: 18,
    padding: 15,
    borderWidth: 1,
    borderColor: C.outline,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  iconCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    justifyContent: "center",
    alignItems: "center",
  },
  menuTitle: {
    fontSize: 14,
    fontFamily: FontFamily.headingBold,
    color: C.onSurface,
  },
  menuSub: {
    fontSize: 12,
    fontFamily: FontFamily.bodyRegular,
    color: C.muted,
    marginTop: 2,
  },
  syncCard: {
    backgroundColor: C.card,
    borderRadius: 18,
    padding: 15,
    borderWidth: 1,
    borderColor: C.outline,
    gap: 12,
  },
  syncHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  syncBtn: {
    backgroundColor: C.primaryContainer,
    paddingVertical: 11,
    borderRadius: 9999,
    alignItems: "center",
  },
  syncBtnText: {
    color: C.primary,
    fontSize: 13,
    fontFamily: FontFamily.headingBold,
  },
  primaryBtn: {
    backgroundColor: C.primary,
    paddingVertical: 12,
    borderRadius: 9999,
    alignItems: "center",
  },
  primaryBtnText: {
    color: C.onPrimary,
    fontSize: 13,
    fontFamily: FontFamily.headingBold,
  },
  dangerOutlineBtn: {
    backgroundColor: C.errorBg,
    borderWidth: 1,
    borderColor: C.errorBorder,
    paddingVertical: 11,
    borderRadius: 9999,
    alignItems: "center",
  },
  dangerOutlineBtnText: {
    color: C.error,
    fontSize: 13,
    fontFamily: FontFamily.headingBold,
  },
  tokenBox: {
    backgroundColor: C.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: C.outline,
    padding: 12,
  },
  tokenText: {
    fontSize: 12,
    fontFamily: FontFamily.bodyMedium,
    color: C.onSurface,
  },
  logoutBtn: {
    backgroundColor: C.error,
    borderRadius: 9999,
    paddingVertical: 15,
    alignItems: "center",
  },
  logoutText: {
    color: C.onPrimary,
    fontSize: 15,
    fontFamily: FontFamily.headingBold,
  },
});
