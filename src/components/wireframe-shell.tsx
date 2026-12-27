import React, { ReactNode, useCallback, useEffect, useMemo, useRef } from "react";
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import {
  BottomSheetBackdrop,
  BottomSheetBackdropProps,
  BottomSheetModal,
  BottomSheetModalProvider,
  BottomSheetScrollView,
} from "@gorhom/bottom-sheet";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Href, router, usePathname } from "expo-router";
import { AppIcon, AppIconName } from "@/components/app-icon";
import { FontFamily, WireframeTheme } from "@/constants/theme";

const C = WireframeTheme.colors;

export function ScreenFrame({ children }: { children: ReactNode }) {
  return (
    <View style={s.backdrop}>
      <View style={s.mobileFrame}>
        <BottomSheetModalProvider>{children}</BottomSheetModalProvider>
      </View>
    </View>
  );
}

export interface HeaderAction {
  icon: AppIconName;
  label: string;
  onPress: () => void;
}

export function BlueHeader({
  title,
  subtitle,
  showBack = false,
  onBack,
  accentColor = C.primary,
  actions = [],
}: {
  title: string;
  subtitle?: string;
  showBack?: boolean;
  onBack?: () => void;
  accentColor?: string;
  actions?: HeaderAction[];
}) {
  const insets = useSafeAreaInsets();
  const handleBack = () => {
    if (onBack) {
      onBack();
    } else if (router.canGoBack()) {
      router.back();
    } else {
      router.replace("/");
    }
  };

  return (
    <View
      style={[
        s.header,
        {
          backgroundColor: accentColor,
          paddingTop: Math.max(insets.top + 12, Platform.OS === "ios" ? 54 : 28),
        },
      ]}
    >
      <View style={s.headerLeft}>
        {showBack && (
          <Pressable
            onPress={handleBack}
            accessibilityLabel="Kembali"
            style={({ pressed }) => [s.iconCircle, pressed && s.pressed]}
          >
            <AppIcon name="back" size={20} color={C.onPrimary} />
          </Pressable>
        )}
        <View style={s.headerTitleWrap}>
          <Text style={s.headerTitle} numberOfLines={1}>
            {title}
          </Text>
          {subtitle ? (
            <Text style={s.headerSubtitle} numberOfLines={1}>
              {subtitle}
            </Text>
          ) : null}
        </View>
      </View>

      {actions.length > 0 && (
        <View style={s.headerActions}>
          {actions.map((act) => (
            <Pressable
              key={act.label}
              onPress={act.onPress}
              accessibilityLabel={act.label}
              style={({ pressed }) => [s.iconCircle, pressed && s.pressed]}
            >
              <AppIcon name={act.icon} size={20} color={C.onPrimary} />
            </Pressable>
          ))}
        </View>
      )}
    </View>
  );
}

export function SheetBody({ children }: { children: ReactNode }) {
  if (Platform.OS === "ios") {
    return (
      <View style={s.sheet}>
        <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
          {children}
        </KeyboardAvoidingView>
      </View>
    );
  }
  return <View style={s.sheet}>{children}</View>;
}

export function FormSheetModal({
  visible,
  onClose,
  children,
}: {
  visible: boolean;
  onClose: () => void;
  children: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  const sheetRef = useRef<BottomSheetModal>(null);
  const wasVisible = useRef(false);
  const snapPoints = useMemo(() => ["75%", "92%"], []);

  useEffect(() => {
    if (visible && !wasVisible.current) {
      wasVisible.current = true;
      sheetRef.current?.present();
    } else if (!visible && wasVisible.current) {
      wasVisible.current = false;
      sheetRef.current?.dismiss();
    }
  }, [visible]);

  const handleDismiss = useCallback(() => {
    wasVisible.current = false;
    onClose();
  }, [onClose]);

  const renderBackdrop = useCallback(
    (props: BottomSheetBackdropProps) => (
      <BottomSheetBackdrop
        {...props}
        appearsOnIndex={0}
        disappearsOnIndex={-1}
        pressBehavior="close"
        opacity={0.45}
      />
    ),
    []
  );

  return (
    <BottomSheetModal
      ref={sheetRef}
      index={0}
      snapPoints={snapPoints}
      enableDynamicSizing={false}
      enablePanDownToClose
      keyboardBehavior="interactive"
      keyboardBlurBehavior="restore"
      android_keyboardInputMode="adjustResize"
      onDismiss={handleDismiss}
      backdropComponent={renderBackdrop}
      backgroundStyle={s.modalSheet}
      handleIndicatorStyle={s.modalHandle}
    >
      <BottomSheetScrollView
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: Math.max(insets.bottom + 12, 20) }}
      >
        {children}
      </BottomSheetScrollView>
    </BottomSheetModal>
  );
}

export type OwnerTabKey = "ringkasan" | "stok" | "setoran" | "tagihan" | "lainnya";

export function OwnerBottomNav({ active }: { active: OwnerTabKey }) {
  const insets = useSafeAreaInsets();
  const pathname = usePathname();
  const tabs: { key: OwnerTabKey; icon: AppIconName; label: string; route: Href }[] = [
    { key: "ringkasan", icon: "dashboard", label: "Ringkasan", route: "/" },
    { key: "stok", icon: "inventory", label: "Stok", route: "/owner/products" },
    { key: "setoran", icon: "wallet", label: "Setoran", route: "/settlements" },
    { key: "tagihan", icon: "receipt", label: "Tagihan", route: "/owner/handover" },
    { key: "lainnya", icon: "settings", label: "Lainnya", route: "/settings" },
  ];

  return (
    <View style={s.bottomNavWrap}>
      <View style={[s.bottomNav, { paddingBottom: Math.max(insets.bottom + 8, Platform.OS === "ios" ? 22 : 12) }]}>
        {tabs.map((tab) => {
          const isActive = active === tab.key;
          const isCurrentRoute = pathname === tab.route;
          return (
            <Pressable
              key={tab.key}
              onPress={() => {
                if (!isCurrentRoute) router.replace(tab.route);
              }}
              style={[s.navItem, isActive && s.navItemActive]}
            >
              <AppIcon name={tab.icon} size={20} color={isActive ? C.primary : C.muted} />
              <Text style={[s.navLabel, isActive && s.navLabelActive]}>{tab.label}</Text>
              <View style={[s.navDot, !isActive && s.navDotHidden]} />
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export type SalesTabKey = "beranda" | "toko" | "distribusi" | "nota" | "setoran";

export function SalesBottomNav({ active }: { active: SalesTabKey }) {
  const insets = useSafeAreaInsets();
  const pathname = usePathname();
  return (
    <View style={s.bottomNavWrap}>
      <View style={[s.bottomNav, { paddingBottom: Math.max(insets.bottom + 8, Platform.OS === "ios" ? 22 : 12) }]}>
        <Pressable
          onPress={() => pathname !== "/" && router.replace("/")}
          style={[s.navItem, active === "beranda" && s.navItemActive]}
        >
          <AppIcon name="home" size={20} color={active === "beranda" ? C.primary : C.muted} />
          <Text style={[s.navLabel, active === "beranda" && s.navLabelActive]}>Beranda</Text>
          <View style={[s.navDot, active !== "beranda" && s.navDotHidden]} />
        </Pressable>

        <Pressable
          onPress={() => pathname !== "/sales/stores" && router.replace("/sales/stores")}
          style={[s.navItem, active === "toko" && s.navItemActive]}
        >
          <AppIcon name="store" size={20} color={active === "toko" ? C.primary : C.muted} />
          <Text style={[s.navLabel, active === "toko" && s.navLabelActive]}>Toko</Text>
          <View style={[s.navDot, active !== "toko" && s.navDotHidden]} />
        </Pressable>

        <Pressable
          onPress={() => router.push("/notes/create")}
          style={s.fabSlot}
          accessibilityLabel="Buat Nota Distribusi"
        >
          <View style={s.fabCircle}>
            <AppIcon name="plus" size={26} color={C.onWarning} />
          </View>
          <Text style={s.fabLabel}>Distribusi</Text>
        </Pressable>

        <Pressable
          onPress={() => pathname !== "/notes" && router.replace("/notes")}
          style={[s.navItem, active === "nota" && s.navItemActive]}
        >
          <AppIcon name="receipt" size={20} color={active === "nota" ? C.primary : C.muted} />
          <Text style={[s.navLabel, active === "nota" && s.navLabelActive]}>Nota</Text>
          <View style={[s.navDot, active !== "nota" && s.navDotHidden]} />
        </Pressable>

        <Pressable
          onPress={() => pathname !== "/settlements" && router.replace("/settlements")}
          style={[s.navItem, active === "setoran" && s.navItemActive]}
        >
          <AppIcon name="wallet" size={20} color={active === "setoran" ? C.primary : C.muted} />
          <Text style={[s.navLabel, active === "setoran" && s.navLabelActive]}>Setoran</Text>
          <View style={[s.navDot, active !== "setoran" && s.navDotHidden]} />
        </Pressable>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: C.pageBackdrop,
    alignItems: "center",
  },
  mobileFrame: {
    width: "100%",
    maxWidth: 480,
    flex: 1,
    backgroundColor: C.primary,
    ...Platform.select({
      web: {
        shadowColor: "#1D275C",
        shadowOffset: { width: 0, height: 10 },
        shadowOpacity: 0.16,
        shadowRadius: 28,
      },
      default: {},
    }),
  },
  header: {
    paddingTop: process.env.EXPO_OS === "ios" ? 54 : 20,
    paddingBottom: 22,
    paddingHorizontal: 16,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },
  headerLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    flex: 1,
    minWidth: 0,
  },
  headerTitleWrap: {
    flex: 1,
    minWidth: 0,
  },
  headerTitle: {
    color: C.onPrimary,
    fontSize: 22,
    lineHeight: 28,
    fontFamily: FontFamily.headingSemiBold,
    letterSpacing: -0.15,
  },
  headerSubtitle: {
    color: "rgba(255,255,255,0.82)",
    fontSize: 13,
    fontFamily: FontFamily.bodyMedium,
    marginTop: 2,
  },
  headerActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  iconCircle: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: "rgba(255,255,255,0.16)",
    justifyContent: "center",
    alignItems: "center",
  },
  pressed: {
    opacity: 0.72,
    transform: [{ scale: 0.96 }],
  },
  sheet: {
    flex: 1,
    backgroundColor: C.surface,
    borderTopLeftRadius: WireframeTheme.radius.sheet,
    borderTopRightRadius: WireframeTheme.radius.sheet,
    overflow: "hidden",
  },
  bottomNavWrap: {
    backgroundColor: C.surface,
  },
  bottomNav: {
    flexDirection: "row",
    alignItems: "flex-end",
    backgroundColor: C.card,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingHorizontal: 6,
    paddingTop: 8,
    paddingBottom: process.env.EXPO_OS === "ios" ? 22 : 10,
    borderTopWidth: 1,
    borderTopColor: C.outline,
  },
  navItem: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 6,
    marginHorizontal: 2,
    borderRadius: 16,
    gap: 3,
  },
  navItemActive: {
    backgroundColor: C.primaryContainer,
  },
  navLabel: {
    fontSize: 11,
    fontFamily: FontFamily.bodyMedium,
    color: C.muted,
  },
  navLabelActive: {
    color: C.primary,
    fontFamily: FontFamily.headingBold,
  },
  navDot: {
    width: 5,
    height: 5,
    borderRadius: 3,
    backgroundColor: C.primary,
    marginTop: 1,
  },
  navDotHidden: {
    opacity: 0,
  },
  fabSlot: {
    flex: 1,
    alignItems: "center",
    justifyContent: "flex-end",
    paddingBottom: 4,
  },
  fabCircle: {
    width: 54,
    height: 54,
    borderRadius: 27,
    marginTop: -26,
    backgroundColor: C.warning,
    borderWidth: 4,
    borderColor: C.card,
    justifyContent: "center",
    alignItems: "center",
    elevation: 4,
  },
  fabLabel: {
    fontSize: 11,
    fontFamily: FontFamily.headingBold,
    color: C.onSurface,
    marginTop: 2,
  },
  modalSheet: {
    backgroundColor: C.card,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
  },
  modalHandle: {
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: C.outline,
  },
});
