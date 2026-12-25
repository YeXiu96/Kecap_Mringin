import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { AppIcon } from "@/components/app-icon";
import { FontFamily, WireframeTheme } from "@/constants/theme";
import type { SyncState } from "@/types/sync";

const C = WireframeTheme.colors;

/** Penanda data yang baru tersimpan di HP dan belum diterima server. */
export function SyncTag({ state }: { state?: SyncState }) {
  if (!state) return null;
  const failed = state === "failed";
  const color = failed ? C.error : C.onWarning;
  return (
    <View
      style={[
        s.tag,
        failed
          ? { backgroundColor: C.errorBg, borderColor: C.errorBorder }
          : { backgroundColor: C.warningBg, borderColor: C.warningBorder },
      ]}
    >
      <AppIcon name={failed ? "warning" : "sync"} size={12} color={color} />
      <Text style={[s.text, { color }]}>{failed ? "Gagal kirim" : "Menunggu kirim"}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  tag: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    gap: 4,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: WireframeTheme.radius.sm,
    borderWidth: 1,
  },
  text: {
    fontSize: 11,
    fontFamily: FontFamily.headingBold,
  },
});
