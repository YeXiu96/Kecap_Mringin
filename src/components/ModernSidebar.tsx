import React from "react";
import {
  Image,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { router } from "expo-router";
import { AppTheme } from "@/constants/appTheme";
import { MRINGIN_LOGO_IMAGE, VINTAGE_FACTORY_IMAGE } from "@/constants/productImages";
import { useAuth } from "@/context/AuthContext";

interface ModernSidebarProps {
  activeTab?: string;
  onSelectTab?: (tab: string) => void;
  isOpenMobile?: boolean;
  onCloseMobile?: () => void;
  isFloating?: boolean;
}

export function ModernSidebarContent({
  activeTab = "katalog",
  onSelectTab,
  onCloseMobile,
}: {
  activeTab?: string;
  onSelectTab?: (tab: string) => void;
  onCloseMobile?: () => void;
}) {
  const { user, signOut } = useAuth();

  const handleNav = (target: string) => {
    if (onSelectTab) onSelectTab(target);
    if (onCloseMobile) onCloseMobile();

    if (target === "orders") {
      router.push("/orders" as any);
    } else if (target === "market") {
      router.push("/market" as any);
    } else if (target === "katalog" || target === "beranda") {
      router.replace("/");
    }
  };

  const navItems = [
    { key: "beranda", label: "Beranda", icon: "🏠" },
    { key: "katalog", label: "Katalog", icon: "📦" },
    { key: "orders", label: "Riwayat Pesanan", icon: "📜" },
    { key: "market", label: "Pasar Apify", icon: "🌐" },
    { key: "tentang", label: "Tentang Kami", icon: "ℹ️" },
    { key: "kontak", label: "Kontak", icon: "📞" },
  ];

  const fullName =
    (user?.user_metadata?.full_name as string | undefined) ||
    (user?.user_metadata?.callsign as string | undefined) ||
    user?.email?.split("@")[0] ||
    "Pelanggan";

  return (
    <View style={s.sidebarContainer}>
      {/* Brand Header */}
      <View style={s.brandHeader}>
        <View style={s.brandIconBox}>
          <Image
            source={MRINGIN_LOGO_IMAGE}
            style={s.brandLogoImage}
            resizeMode="cover"
          />
        </View>
        <View>
          <Text style={s.brandName}>Kecap</Text>
          <Text style={s.brandSubName}>Mringin</Text>
        </View>
      </View>

      <ScrollView style={{ flex: 1 }} showsVerticalScrollIndicator={false}>
        {/* Navigation Items */}
        <View style={s.navGroup}>
          {navItems.map((item) => {
            const isActive = activeTab === item.key;
            return (
              <Pressable
                key={item.key}
                onPress={() => handleNav(item.key)}
                style={({ pressed }) => [
                  s.navItem,
                  isActive && s.navItemActive,
                  pressed && s.navItemPressed,
                ]}
              >
                <Text style={[s.navIcon, isActive && s.navIconActive]}>
                  {item.icon}
                </Text>
                <Text style={[s.navLabel, isActive && s.navLabelActive]}>
                  {item.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {/* Vintage Promo Card in Sidebar (Sesuai Gambar 2) */}
        <View style={s.promoCard}>
          <Image
            source={VINTAGE_FACTORY_IMAGE}
            style={s.promoImage}
            resizeMode="cover"
          />
          <View style={s.promoOverlay}>
            <Text style={s.promoBadge}>SEJAK 1958</Text>
            <Text style={s.promoTitle}>Kualitas Terbaik</Text>
            <Text style={s.promoDesc}>Kedelai Hitam Pilihan Fermentasi Alami</Text>
          </View>
        </View>
      </ScrollView>

      {/* Footer User & Logout */}
      <View style={s.userFooter}>
        <View style={s.userInfoRow}>
          <View style={s.userAvatar}>
            <Text style={s.avatarInitial}>
              {fullName.charAt(0).toUpperCase()}
            </Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={s.userName} numberOfLines={1}>
              {fullName}
            </Text>
            <Text style={s.userEmail} numberOfLines={1}>
              {user?.email || "Sesi Tamu"}
            </Text>
          </View>
        </View>

        <Pressable
          onPress={() => signOut()}
          style={({ pressed }) => [s.logoutBtn, pressed && s.logoutBtnPressed]}
        >
          <Text style={s.logoutText}>🚪 Keluar</Text>
        </Pressable>
      </View>
    </View>
  );
}

export function ModernSidebar({
  isOpenMobile,
  onCloseMobile,
  activeTab,
  onSelectTab,
}: ModernSidebarProps) {
  if (Platform.OS === "web" || !isOpenMobile) {
    // Digunakan sebagai persistent sidebar pada desktop / tablet
    return null;
  }

  // Mobile Drawer Modal
  return (
    <Modal
      visible={isOpenMobile}
      transparent
      animationType="fade"
      onRequestClose={onCloseMobile}
    >
      <View style={s.drawerOverlay}>
        <Pressable style={s.backdrop} onPress={onCloseMobile} />
        <View style={s.drawerContent}>
          <View style={s.closeBar}>
            <Pressable onPress={onCloseMobile} style={s.closeBtn}>
              <Text style={s.closeBtnText}>✕ Tutup Menu</Text>
            </Pressable>
          </View>
          <ModernSidebarContent
            activeTab={activeTab}
            onSelectTab={onSelectTab}
            onCloseMobile={onCloseMobile}
          />
        </View>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  sidebarContainer: {
    width: 220,
    minWidth: 220,
    maxWidth: 220,
    flexGrow: 0,
    flexShrink: 0,
    height: "100%",
    backgroundColor: "#3A1A0A", // Cokelat kayu pekat sesuai mockup
    paddingVertical: 18,
    paddingHorizontal: 12,
    borderRightWidth: 1,
    borderRightColor: "#4E2410",
  },
  brandHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginBottom: 22,
    paddingHorizontal: 4,
  },
  brandIconBox: {
    width: 42,
    height: 42,
    borderRadius: AppTheme.radius.pill,
    overflow: "hidden",
    borderWidth: 1.5,
    borderColor: "#D97706",
    justifyContent: "center",
    alignItems: "center",
  },
  brandLogoImage: {
    width: "100%",
    height: "100%",
  },
  brandName: {
    fontSize: 16,
    fontWeight: "900",
    color: "#FFFFFF",
    lineHeight: 18,
    letterSpacing: 0.5,
  },
  brandSubName: {
    fontSize: 15,
    fontWeight: "700",
    color: "#FEF3C7",
    letterSpacing: 0.5,
  },
  navGroup: {
    gap: 4,
    marginBottom: 16,
  },
  navItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 9,
    paddingHorizontal: 12,
    borderRadius: AppTheme.radius.md,
  },
  navItemActive: {
    backgroundColor: "rgba(255, 255, 255, 0.15)",
  },
  navItemPressed: {
    backgroundColor: "rgba(255, 255, 255, 0.08)",
  },
  navIcon: {
    fontSize: 16,
    opacity: 0.85,
  },
  navIconActive: {
    opacity: 1,
  },
  navLabel: {
    fontSize: 13,
    fontWeight: "600",
    color: "#E2D3C4",
  },
  navLabelActive: {
    color: "#FFFFFF",
    fontWeight: "800",
  },
  promoCard: {
    backgroundColor: "#2B1206",
    borderRadius: AppTheme.radius.md,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: "#4A220D",
    marginTop: 8,
  },
  promoImage: {
    width: "100%",
    height: 72,
  },
  promoOverlay: {
    padding: 10,
    alignItems: "center",
    backgroundColor: "#2B1206",
  },
  promoBadge: {
    fontSize: 9,
    fontWeight: "900",
    color: "#D97706",
    letterSpacing: 1,
    marginBottom: 3,
  },
  promoTitle: {
    fontSize: 13,
    fontWeight: "800",
    color: "#FFFFFF",
  },
  promoDesc: {
    fontSize: 10,
    color: "#BAA694",
    textAlign: "center",
    marginTop: 2,
    lineHeight: 14,
  },
  userFooter: {
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: "#4E2410",
    gap: 10,
  },
  userInfoRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  userAvatar: {
    width: 34,
    height: 34,
    borderRadius: AppTheme.radius.pill,
    backgroundColor: "#D97706",
    justifyContent: "center",
    alignItems: "center",
  },
  avatarInitial: {
    color: "#FFFFFF",
    fontWeight: "800",
    fontSize: 14,
  },
  userName: {
    fontSize: 12,
    fontWeight: "800",
    color: "#FFFFFF",
  },
  userEmail: {
    fontSize: 10,
    color: "#BAA694",
  },
  logoutBtn: {
    backgroundColor: "rgba(225, 29, 72, 0.15)",
    paddingVertical: 7,
    borderRadius: AppTheme.radius.sm,
    alignItems: "center",
    borderWidth: 1,
    borderColor: "rgba(225, 29, 72, 0.3)",
  },
  logoutBtnPressed: {
    opacity: 0.7,
  },
  logoutText: {
    color: "#FECDD3",
    fontSize: 11,
    fontWeight: "700",
  },
  drawerOverlay: {
    flex: 1,
    flexDirection: "row",
    backgroundColor: "rgba(0, 0, 0, 0.6)",
  },
  backdrop: {
    flex: 1,
  },
  drawerContent: {
    width: 240,
    backgroundColor: "#3A1A0A",
    height: "100%",
  },
  closeBar: {
    paddingHorizontal: 16,
    paddingTop: Platform.OS === "ios" ? 50 : 20,
    paddingBottom: 8,
    backgroundColor: "#3A1A0A",
  },
  closeBtn: {
    alignSelf: "flex-end",
    paddingVertical: 4,
    paddingHorizontal: 8,
    backgroundColor: "rgba(255, 255, 255, 0.1)",
    borderRadius: 6,
  },
  closeBtnText: {
    color: "#FFFFFF",
    fontSize: 12,
    fontWeight: "700",
  },
});
