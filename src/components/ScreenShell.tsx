import React, { ReactNode } from "react";
import { Platform, StyleSheet, View } from "react-native";
import { AppTheme } from "@/constants/appTheme";

export function ScreenShell({ children }: { children: ReactNode }) {
  return (
    <View style={s.pageWrapper}>
      <View style={s.mobileFrame}>{children}</View>
    </View>
  );
}

const s = StyleSheet.create({
  pageWrapper: {
    flex: 1,
    backgroundColor: "#1F150E",
    alignItems: "center",
  },
  mobileFrame: {
    width: "100%",
    maxWidth: 480,
    flex: 1,
    backgroundColor: AppTheme.colors.bg,
    ...Platform.select({
      web: {
        shadowColor: "#000",
        shadowOffset: { width: 0, height: 8 },
        shadowOpacity: 0.35,
        shadowRadius: 24,
      },
      default: {},
    }),
  },
});
