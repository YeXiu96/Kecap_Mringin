import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Linking,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { Image } from "expo-image";
import { router } from "expo-router";
import { AppTheme } from "@/constants/appTheme";
import { fetchMarketProducts } from "@/services/marketService";
import { MarketProduct } from "@/types/marketProduct";

export default function MarketScreen() {
  const [products, setProducts] = useState<MarketProduct[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let isMounted = true;
    const loadProducts = async () => {
      try {
        const result = await fetchMarketProducts();
        if (isMounted) {
          setProducts(result);
          setError(null);
        }
      } catch (err) {
        if (isMounted) {
          setError(err instanceof Error ? err.message : "Terjadi kesalahan saat memuat data");
        }
      } finally {
        if (isMounted) setLoading(false);
      }
    };
    loadProducts();
    return () => {
      isMounted = false;
    };
  }, [reloadKey]);

  const handleRetry = () => {
    setLoading(true);
    setReloadKey((k) => k + 1);
  };

  const keyExtractor = useCallback((item: MarketProduct) => item.id, []);

  const renderMarketItem = useCallback(
    ({ item }: { item: MarketProduct }) => (
      <Pressable
        onPress={() => Linking.openURL(item.link)}
        style={({ pressed }) => [s.card, pressed && s.cardPressed]}
      >
        <Image
          source={{ uri: item.imageUrl }}
          style={s.image}
          contentFit="cover"
          cachePolicy="memory-disk"
          transition={150}
        />
        <View style={{ flex: 1 }}>
          <Text style={s.title} numberOfLines={2}>
            {item.name}
          </Text>
          <Text style={s.meta}>
            {item.packaging} • {item.sizeMl} ml
          </Text>
          <View style={s.priceRow}>
            <Text style={s.price}>€{item.priceEur.toFixed(2)}</Text>
            <Text style={s.perLiter}>€{item.pricePerLiterEur.toFixed(2)} / L</Text>
          </View>
        </View>
        <Text style={s.linkArrow}>↗</Text>
      </Pressable>
    ),
    []
  );

  if (loading) {
    return (
      <View style={s.pageWrapper}>
        <View style={s.mobileFrame}>
          <View style={s.headerBar}>
            <Pressable
              onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))}
              style={s.backBtn}
            >
              <Text style={s.backBtnText}>← Kembali</Text>
            </Pressable>
            <Text style={s.headerTitle}>Pasar Global</Text>
            <View style={{ width: 60 }} />
          </View>
          <View style={s.center}>
            <ActivityIndicator size="large" color={AppTheme.colors.primary} />
            <Text style={s.loadingText}>Mengambil data pasar dari Apify...</Text>
          </View>
        </View>
      </View>
    );
  }

  if (error) {
    return (
      <View style={s.pageWrapper}>
        <View style={s.mobileFrame}>
          <View style={s.headerBar}>
            <Pressable
              onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))}
              style={s.backBtn}
            >
              <Text style={s.backBtnText}>← Kembali</Text>
            </Pressable>
            <Text style={s.headerTitle}>Pasar Global</Text>
            <View style={{ width: 60 }} />
          </View>
          <View style={s.center}>
            <Text style={{ fontSize: 32, marginBottom: 8 }}>⚠️</Text>
            <Text style={s.errorText}>{error}</Text>
            <Pressable onPress={handleRetry} style={s.retryButton}>
              <Text style={s.retryText}>Coba Lagi</Text>
            </Pressable>
          </View>
        </View>
      </View>
    );
  }

  return (
    <View style={s.pageWrapper}>
      <View style={s.mobileFrame}>
        {/* Mobile Header Bar */}
        <View style={s.headerBar}>
          <Pressable
            onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))}
            style={s.backBtn}
          >
            <Text style={s.backBtnText}>← Kembali</Text>
          </Pressable>
          <Text style={s.headerTitle}>Pasar Global</Text>
          <View style={{ width: 60 }} />
        </View>

        <FlatList
          style={s.container}
          contentContainerStyle={{ padding: 16, paddingBottom: 40 }}
          data={products}
          keyExtractor={keyExtractor}
          showsVerticalScrollIndicator={false}
          initialNumToRender={8}
          maxToRenderPerBatch={8}
          windowSize={5}
          removeClippedSubviews={Platform.OS === "android"}
          ListHeaderComponent={
            <View style={s.headerBox}>
              <Text style={s.headerTitleMain}>Pasar Global Kecap Mringin</Text>
              <Text style={s.subtitle}>
                {products.length} varian produk terdaftar dari live dataset Apify API.
              </Text>
            </View>
          }
          ListEmptyComponent={
            <View style={s.emptyBox}>
              <Text style={s.emptyIcon}>📦</Text>
              <Text style={s.emptyText}>Belum ada data pasar tersedia.</Text>
            </View>
          }
          renderItem={renderMarketItem}
        />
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
  headerBar: {
    paddingTop: Platform.OS === "ios" ? 52 : 16,
    paddingHorizontal: 16,
    paddingBottom: 14,
    backgroundColor: "#2E1508",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  backBtn: {
    backgroundColor: "rgba(255, 255, 255, 0.15)",
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: AppTheme.radius.sm,
  },
  backBtnText: {
    color: "#FFFFFF",
    fontWeight: "800",
    fontSize: 12,
  },
  headerTitle: {
    color: "#FFFFFF",
    fontSize: 16,
    fontWeight: "900",
  },
  container: {
    flex: 1,
    backgroundColor: AppTheme.colors.bg,
  },
  headerTitleMain: {
    fontSize: 18,
    fontWeight: "900",
    color: AppTheme.colors.primary,
  },
  center: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: AppTheme.colors.bg,
    padding: 20,
  },
  loadingText: {
    marginTop: 12,
    color: AppTheme.colors.textSecondary,
    fontWeight: "700",
    fontSize: 14,
  },
  errorText: {
    color: AppTheme.colors.danger,
    fontWeight: "700",
    textAlign: "center",
    marginBottom: 16,
    lineHeight: 20,
  },
  retryButton: {
    backgroundColor: AppTheme.colors.primary,
    paddingHorizontal: 20,
    paddingVertical: 11,
    borderRadius: AppTheme.radius.md,
    ...AppTheme.shadows.sm,
  },
  retryText: {
    color: "#FFFFFF",
    fontWeight: "800",
    fontSize: 13,
  },
  headerBox: {
    marginBottom: 14,
  },
  subtitle: {
    fontSize: 12,
    color: AppTheme.colors.textSecondary,
    marginTop: 2,
  },
  card: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    backgroundColor: AppTheme.colors.surface,
    padding: 14,
    borderRadius: AppTheme.radius.lg,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: AppTheme.colors.border,
    ...AppTheme.shadows.sm,
  },
  cardPressed: {
    transform: [{ scale: 0.98 }],
    backgroundColor: AppTheme.colors.surfaceAlt,
  },
  image: {
    width: 72,
    height: 72,
    borderRadius: AppTheme.radius.md,
    backgroundColor: AppTheme.colors.bgSubtle,
  },
  title: {
    fontSize: 15,
    fontWeight: "800",
    color: AppTheme.colors.textPrimary,
  },
  meta: {
    fontSize: 12,
    color: AppTheme.colors.textSecondary,
    marginTop: 2,
  },
  priceRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginTop: 6,
  },
  price: {
    fontSize: 16,
    fontWeight: "900",
    color: AppTheme.colors.success,
  },
  perLiter: {
    fontSize: 11,
    color: AppTheme.colors.textMuted,
  },
  linkArrow: {
    fontSize: 18,
    color: AppTheme.colors.accent,
    fontWeight: "800",
    paddingLeft: 4,
  },
  emptyBox: {
    alignItems: "center",
    marginTop: 40,
  },
  emptyIcon: {
    fontSize: 36,
    marginBottom: 8,
  },
  emptyText: {
    fontSize: 13,
    color: AppTheme.colors.textSecondary,
    fontWeight: "600",
  },
});
