import React, { useCallback, useState } from "react";
import {
  Alert,
  Image,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { router, useFocusEffect } from "expo-router";
import { AppTheme } from "@/constants/appTheme";
import { MRINGIN_LOGO_IMAGE, VINTAGE_FACTORY_IMAGE } from "@/constants/productImages";
import { useAuth } from "@/context/AuthContext";
import { getOrderHistory } from "@/services/orderHistoryService";
import { ProductCatalog } from "@/components/ProductCatalog";

const QUICK_FEATURES = [
  { icon: "📸", label: "Bon Sales", route: "/camera" },
  { icon: "📍", label: "Lokasi GPS", route: "/location" },
  { icon: "📄", label: "Berkas PO", route: "/document" },
  { icon: "📱", label: "Perangkat", route: "/device" },
  { icon: "🔑", label: "Token Push", route: "/push" },
  { icon: "🚀", label: "Uji Push", route: "/push-test" },
] as const;

export default function IndexScreen() {
  const { user, signOut } = useAuth();
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("Semua Varian");
  const [orderCount, setOrderCount] = useState(0);
  const [isProfileModalOpen, setIsProfileModalOpen] = useState(false);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      getOrderHistory(user?.id)
        .then((orders) => {
          if (active) setOrderCount(orders.length);
        })
        .catch(() => {
          if (active) setOrderCount(0);
        });
      return () => {
        active = false;
      };
    }, [user?.id]),
  );

  const fullName =
    (user?.user_metadata?.full_name as string | undefined) ||
    (user?.user_metadata?.callsign as string | undefined) ||
    user?.email?.split("@")[0] ||
    "Pelanggan";

  const userInitial = fullName.charAt(0).toUpperCase();

  const handleSignOut = () => {
    setIsProfileModalOpen(false);
    if (Platform.OS === "web") {
      if (typeof window !== "undefined" && window.confirm("Apakah Anda yakin ingin keluar dari akun?")) {
        signOut();
      }
    } else {
      Alert.alert("Keluar Akun", "Apakah Anda yakin ingin keluar dari akun?", [
        { text: "Batal", style: "cancel" },
        { text: "Keluar", style: "destructive", onPress: () => signOut() },
      ]);
    }
  };

  return (
    <View style={s.pageWrapper}>
      <View style={s.mobileFrame}>
        {/* 1. TOP MOBILE APP BAR */}
        <View style={s.topAppBar}>
          <View style={s.brandRow}>
            <View style={s.logoCircle}>
              <Image source={MRINGIN_LOGO_IMAGE} style={s.logoImg} resizeMode="cover" />
            </View>
            <View>
              <Text style={s.brandTitle}>Kecap Mringin</Text>
              <Text style={s.brandSubtitle}>Warisan Tradisi Khas Blitar</Text>
            </View>
          </View>

          <View style={s.headerRightIcons}>
            <Pressable
              onPress={() => setIsProfileModalOpen(true)}
              style={({ pressed }) => [s.avatarBtn, pressed && s.btnPressed]}
            >
              <Text style={s.avatarInitial}>{userInitial}</Text>
            </Pressable>
          </View>
        </View>

        {/* 2. SEARCH BAR */}
        <View style={s.searchContainer}>
          <View style={s.searchBar}>
            <Text style={s.searchIcon}>🔍</Text>
            <TextInput
              placeholder="Cari varian kecap favorit Anda..."
              placeholderTextColor="#9E978E"
              value={searchQuery}
              onChangeText={setSearchQuery}
              style={s.searchInput}
            />
            {searchQuery.length > 0 && (
              <Pressable onPress={() => setSearchQuery("")} style={s.clearBtn}>
                <Text style={s.clearBtnText}>✕</Text>
              </Pressable>
            )}
          </View>
        </View>

        {/* 3. SCROLLABLE CONTENT */}
        <ScrollView
          style={s.scrollArea}
          contentContainerStyle={s.scrollContent}
          showsVerticalScrollIndicator={false}
        >
          {/* Promo Banner Card */}
          <View style={s.promoBanner}>
            <Image source={VINTAGE_FACTORY_IMAGE} style={s.promoBgImage} resizeMode="cover" />
            <View style={s.promoOverlay}>
              <View style={s.promoBadge}>
                <Text style={s.promoBadgeText}>★ KUALITAS TERBAIK KHAS BLITAR</Text>
              </View>
              <Text style={s.promoHeadline}>Kedelai Hitam Alami</Text>
              <Text style={s.promoSubtext}>
                Fermentasi tradisional tanpa bahan pengawet buatan.
              </Text>
            </View>
          </View>

          {/* Menu Fitur Sales & Notifikasi (Modul 5 & 6) */}
          <View style={s.sectionHeader}>
            <Text style={s.sectionTitle}>Layanan Sales & Notifikasi</Text>
            <Text style={s.sectionSubtitle}>Akses cepat fitur perangkat, kamera, & push</Text>
          </View>

          <View style={s.featureGrid}>
            {QUICK_FEATURES.map((item) => (
              <Pressable
                key={item.route}
                onPress={() => router.push(item.route as any)}
                style={({ pressed }) => [s.featureTile, pressed && s.btnPressed]}
              >
                <View style={s.featureIconWrap}>
                  <Text style={s.featureIcon}>{item.icon}</Text>
                </View>
                <Text style={s.featureLabel} numberOfLines={1}>
                  {item.label}
                </Text>
              </Pressable>
            ))}
          </View>

          {/* Section Title: Katalog */}
          <View style={s.sectionHeader}>
            <Text style={s.sectionTitle}>Pilihan Varian</Text>
            <Text style={s.sectionSubtitle}>Pilih rasa khas untuk masakan Anda</Text>
          </View>

          {/* 2-Column Product Catalog */}
          <ProductCatalog
            searchQuery={searchQuery}
            selectedCategory={selectedCategory}
            onSelectCategory={setSelectedCategory}
          />
        </ScrollView>

        {/* 4. FIXED BOTTOM MOBILE NAVIGATION BAR */}
        <View style={s.bottomNavBar}>
          <Pressable style={s.navTab} onPress={() => {}}>
            <Text style={[s.navTabIcon, s.navTabActive]}>🏠</Text>
            <Text style={[s.navTabLabel, s.navTabActive]}>Katalog</Text>
          </Pressable>

          <Pressable style={s.navTab} onPress={() => router.push("/orders" as any)}>
            <View style={s.tabBadgeWrap}>
              <Text style={s.navTabIcon}>📜</Text>
              {orderCount > 0 && (
                <View style={s.tabBadge}>
                  <Text style={s.tabBadgeText}>{orderCount}</Text>
                </View>
              )}
            </View>
            <Text style={s.navTabLabel}>Pesanan</Text>
          </Pressable>

          <Pressable style={s.navTab} onPress={() => router.push("/local" as any)}>
            <Text style={s.navTabIcon}>🔔</Text>
            <Text style={s.navTabLabel}>Pengingat</Text>
          </Pressable>

          <Pressable style={s.navTab} onPress={() => router.push("/market" as any)}>
            <Text style={s.navTabIcon}>🌐</Text>
            <Text style={s.navTabLabel}>Pasar API</Text>
          </Pressable>
        </View>

        {/* 5. USER PROFILE MODAL (Khusus info akun & logout) */}
        <Modal
          visible={isProfileModalOpen}
          transparent
          animationType="fade"
          onRequestClose={() => setIsProfileModalOpen(false)}
        >
          <Pressable style={s.modalBackdrop} onPress={() => setIsProfileModalOpen(false)}>
            <Pressable style={s.profileSheet} onPress={(e) => e.stopPropagation()}>
              <View style={s.sheetHandle} />

              <View style={s.profileHeader}>
                <View style={s.profileAvatarLarge}>
                  <Text style={s.profileAvatarText}>{userInitial}</Text>
                </View>
                <Text style={s.profileName}>{fullName}</Text>
                <Text style={s.profileEmail}>{user?.email || "Pengguna Aktif"}</Text>
              </View>

              <View style={s.sheetDivider} />

              <Pressable
                onPress={handleSignOut}
                style={({ pressed }) => [s.sheetLogoutBtn, pressed && s.btnPressed]}
              >
                <Text style={s.sheetLogoutText}>🚪 Keluar dari Akun</Text>
              </Pressable>
            </Pressable>
          </Pressable>
        </Modal>
      </View>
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
    backgroundColor: "#FAF7F2",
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
  topAppBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: "#FFFFFF",
    paddingTop: Platform.OS === "ios" ? 50 : 16,
    paddingBottom: 12,
    paddingHorizontal: 16,
    borderBottomWidth: 1,
    borderBottomColor: "#EFE8DE",
    ...AppTheme.shadows.sm,
  },
  brandRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  logoCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    overflow: "hidden",
    borderWidth: 1.5,
    borderColor: "#D97706",
  },
  logoImg: {
    width: "100%",
    height: "100%",
  },
  brandTitle: {
    fontSize: 16,
    fontWeight: "900",
    color: "#2E1508",
    lineHeight: 19,
  },
  brandSubtitle: {
    fontSize: 10,
    fontWeight: "600",
    color: "#9E978E",
  },
  headerRightIcons: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  btnPressed: {
    opacity: 0.75,
    transform: [{ scale: 0.96 }],
  },
  avatarBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: "#2E1508",
    justifyContent: "center",
    alignItems: "center",
    borderWidth: 1.5,
    borderColor: "#D97706",
  },
  avatarInitial: {
    color: "#FFFFFF",
    fontWeight: "800",
    fontSize: 14,
  },
  searchContainer: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    backgroundColor: "#FFFFFF",
    borderBottomWidth: 1,
    borderBottomColor: "#EFE8DE",
  },
  searchBar: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#FAF6EF",
    borderRadius: 24,
    paddingHorizontal: 14,
    height: 40,
    borderWidth: 1,
    borderColor: "#EAE2D5",
  },
  searchIcon: {
    fontSize: 13,
    marginRight: 8,
  },
  searchInput: {
    flex: 1,
    fontSize: 13,
    color: "#2E1508",
    paddingVertical: 0,
  },
  clearBtn: {
    padding: 4,
  },
  clearBtnText: {
    fontSize: 12,
    color: "#9E978E",
  },
  scrollArea: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 14,
    paddingTop: 12,
    paddingBottom: 24,
  },
  promoBanner: {
    height: 110,
    borderRadius: 16,
    overflow: "hidden",
    position: "relative",
    marginBottom: 16,
    borderWidth: 1,
    borderColor: "#EAE2D5",
    backgroundColor: "#2E1508",
    ...AppTheme.shadows.sm,
  },
  promoBgImage: {
    width: "100%",
    height: "100%",
    opacity: 0.35,
    position: "absolute",
  },
  promoOverlay: {
    flex: 1,
    padding: 14,
    justifyContent: "center",
  },
  promoBadge: {
    alignSelf: "flex-start",
    backgroundColor: "#D97706",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    marginBottom: 6,
  },
  promoBadgeText: {
    color: "#FFFFFF",
    fontSize: 9,
    fontWeight: "900",
    letterSpacing: 0.5,
  },
  promoHeadline: {
    fontSize: 16,
    fontWeight: "900",
    color: "#FFFFFF",
    lineHeight: 20,
  },
  promoSubtext: {
    fontSize: 11,
    color: "#E2D3C4",
    marginTop: 2,
    lineHeight: 14,
  },
  sectionHeader: {
    marginBottom: 10,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: "900",
    color: "#2E1508",
  },
  sectionSubtitle: {
    fontSize: 11,
    color: "#78716C",
    marginTop: 1,
  },
  featureGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginBottom: 18,
  },
  featureTile: {
    width: "31%",
    flexGrow: 1,
    backgroundColor: "#FFFFFF",
    borderRadius: 14,
    paddingVertical: 11,
    paddingHorizontal: 6,
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#EFE8DE",
    ...AppTheme.shadows.sm,
  },
  featureIconWrap: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: "#FAF6EF",
    justifyContent: "center",
    alignItems: "center",
    marginBottom: 6,
    borderWidth: 1,
    borderColor: "#EFE8DE",
  },
  featureIcon: {
    fontSize: 17,
  },
  featureLabel: {
    fontSize: 11,
    fontWeight: "800",
    color: "#2E1508",
    textAlign: "center",
  },
  bottomNavBar: {
    flexDirection: "row",
    backgroundColor: "#FFFFFF",
    borderTopWidth: 1,
    borderTopColor: "#EFE8DE",
    paddingVertical: 8,
    paddingBottom: Platform.OS === "ios" ? 22 : 8,
    ...AppTheme.shadows.md,
  },
  navTab: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 3,
  },
  tabBadgeWrap: {
    position: "relative",
  },
  tabBadge: {
    position: "absolute",
    top: -4,
    right: -8,
    backgroundColor: "#C2410C",
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    paddingHorizontal: 3,
    justifyContent: "center",
    alignItems: "center",
  },
  tabBadgeText: {
    color: "#FFFFFF",
    fontSize: 9,
    fontWeight: "900",
  },
  navTabIcon: {
    fontSize: 18,
    opacity: 0.5,
  },
  navTabLabel: {
    fontSize: 11,
    fontWeight: "700",
    color: "#8C827A",
  },
  navTabActive: {
    opacity: 1,
    color: "#2E1508",
    fontWeight: "900",
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.55)",
    justifyContent: "flex-end",
  },
  profileSheet: {
    backgroundColor: "#FFFFFF",
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: Platform.OS === "ios" ? 40 : 24,
    maxWidth: 480,
    width: "100%",
    alignSelf: "center",
  },
  sheetHandle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: "#E2D3C4",
    alignSelf: "center",
    marginBottom: 16,
  },
  profileHeader: {
    alignItems: "center",
    marginBottom: 16,
  },
  profileAvatarLarge: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: "#2E1508",
    justifyContent: "center",
    alignItems: "center",
    borderWidth: 2,
    borderColor: "#D97706",
    marginBottom: 8,
  },
  profileAvatarText: {
    color: "#FFFFFF",
    fontSize: 24,
    fontWeight: "900",
  },
  profileName: {
    fontSize: 16,
    fontWeight: "900",
    color: "#2E1508",
  },
  profileEmail: {
    fontSize: 12,
    color: "#78716C",
    marginTop: 2,
  },
  sheetDivider: {
    height: 1,
    backgroundColor: "#F0E8DC",
    marginVertical: 12,
  },
  sheetLogoutBtn: {
    backgroundColor: "#FFF1F2",
    borderWidth: 1,
    borderColor: "#FECDD3",
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: "center",
    marginTop: 6,
  },
  sheetLogoutText: {
    color: "#E11D48",
    fontSize: 13,
    fontWeight: "800",
  },
});
