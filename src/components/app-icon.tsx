import React from "react";
import MaterialIcons from "@expo/vector-icons/MaterialIcons";
import { WireframeTheme } from "@/constants/theme";

type MaterialIconName = React.ComponentProps<typeof MaterialIcons>["name"];

/**
 * Ikon seragam Google Fonts Material Design (MaterialIcons) lintas Android, iOS, & Web
 * mengikuti mockup di folder wireframes/.
 */
const ICON_MAP = {
  dashboard: "dashboard",
  "bar-chart": "bar-chart",
  inventory: "inventory-2",
  wallet: "account-balance-wallet",
  receipt: "receipt-long",
  settings: "settings",
  history: "history",
  home: "home",
  store: "storefront",
  plus: "add",
  back: "arrow-back",
  "chevron-right": "chevron-right",
  "chevron-down": "keyboard-arrow-down",
  truck: "local-shipping",
  camera: "photo-camera",
  photo: "photo-library",
  sync: "sync",
  person: "person",
  group: "group",
  mail: "mail",
  lock: "lock",
  eye: "visibility",
  "eye-off": "visibility-off",
  phone: "phone",
  warning: "warning",
  check: "check-circle",
  close: "close",
  bottle: "liquor",
  transfer: "swap-horiz",
  notifications: "notifications-active",
  "flip-camera": "flip-camera-android",
  filter: "tune",
} as const satisfies Record<string, MaterialIconName>;

export type AppIconName = keyof typeof ICON_MAP;

interface AppIconProps {
  name: AppIconName;
  size?: number;
  color?: string;
}

export function AppIcon({
  name,
  size = 20,
  color = WireframeTheme.colors.onSurface,
}: AppIconProps) {
  return <MaterialIcons name={ICON_MAP[name]} size={size} color={color} />;
}
