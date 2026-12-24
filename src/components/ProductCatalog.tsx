import React, { useCallback, useDeferredValue, useEffect, useMemo, useState } from "react";
import {
  FlatList,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useFocusEffect } from "expo-router";
import { AppTheme } from "@/constants/appTheme";
import { getProducts, subscribeProducts } from "@/services/orderService";
import { ProductCard } from "@/components/productCard";
import { Product } from "@/types/product";

const CATEGORIES = ["Semua Varian", "Manis", "Asin", "Inggris", "Pedas"] as const;

interface ProductCatalogProps {
  searchQuery?: string;
  selectedCategory?: string;
  onSelectCategory?: (category: string) => void;
  listHeaderComponent?: React.ReactNode;
}

export function ProductCatalog({
  searchQuery = "",
  selectedCategory: controlledCategory,
  onSelectCategory: setControlledCategory,
  listHeaderComponent,
}: ProductCatalogProps) {
  const [products, setProducts] = useState<Product[]>(() => getProducts());
  const [localCategory, setLocalCategory] = useState("Semua Varian");
  const [sortOption, setSortOption] = useState<"DEFAULT" | "CHEAPEST" | "EXPENSIVE">("DEFAULT");

  const activeCategory = controlledCategory || localCategory;
  const setActiveCategory = setControlledCategory || setLocalCategory;
  const deferredSearchQuery = useDeferredValue(searchQuery);

  useEffect(() => {
    return subscribeProducts((updated) => {
      setProducts([...updated]);
    });
  }, []);

  useFocusEffect(
    useCallback(() => {
      setProducts(getProducts());
    }, [])
  );

  const filtered = useMemo(() => {
    const query = deferredSearchQuery.trim().toLowerCase();
    const categoryLower = activeCategory.toLowerCase();

    const matched = products.filter((p) => {
      const matchesSearch =
        !query ||
        p.name.toLowerCase().includes(query) ||
        p.variant.toLowerCase().includes(query) ||
        Boolean(p.description && p.description.toLowerCase().includes(query));

      const matchesCategory =
        activeCategory === "Semua Varian" ||
        p.variant.toLowerCase() === categoryLower;

      return matchesSearch && matchesCategory;
    });

    if (sortOption === "CHEAPEST") {
      return [...matched].sort((a, b) => a.price - b.price);
    }
    if (sortOption === "EXPENSIVE") {
      return [...matched].sort((a, b) => b.price - a.price);
    }
    return matched;
  }, [products, deferredSearchQuery, activeCategory, sortOption]);

  const toggleSort = useCallback(() => {
    setSortOption((prev) =>
      prev === "DEFAULT" ? "CHEAPEST" : prev === "CHEAPEST" ? "EXPENSIVE" : "DEFAULT"
    );
  }, []);

  const sortLabel =
    sortOption === "CHEAPEST"
      ? "Termurah"
      : sortOption === "EXPENSIVE"
        ? "Termahal"
        : "Urutkan";

  const keyExtractor = useCallback((item: Product) => item.id, []);

  const renderItem = useCallback(
    ({ item }: { item: Product }) => (
      <View style={s.gridItem}>
        <ProductCard item={item} />
      </View>
    ),
    []
  );

  const headerElement = useMemo(
    () => (
      <View>
        {listHeaderComponent}
        {/* Category Pills & Sort Bar */}
        <View style={s.filterSortRow}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={s.pillsScroll}
          >
            {CATEGORIES.map((cat) => {
              const isActive = activeCategory === cat;
              return (
                <Pressable
                  key={cat}
                  onPress={() => setActiveCategory(cat)}
                  style={[s.catPill, isActive && s.catPillActive]}
                >
                  <Text style={[s.catText, isActive && s.catTextActive]}>
                    {cat}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>

          <Pressable onPress={toggleSort} style={s.sortBtn}>
            <Text style={s.sortIcon}>≡</Text>
            <Text style={s.sortText}>{sortLabel} ▾</Text>
          </Pressable>
        </View>
      </View>
    ),
    [listHeaderComponent, activeCategory, setActiveCategory, toggleSort, sortLabel]
  );

  return (
    <FlatList
      style={s.container}
      key="mobile-grid-2"
      data={filtered}
      numColumns={2}
      columnWrapperStyle={s.columnWrapper}
      keyExtractor={keyExtractor}
      renderItem={renderItem}
      ListHeaderComponent={headerElement}
      contentContainerStyle={s.listContent}
      showsVerticalScrollIndicator={false}
      initialNumToRender={6}
      maxToRenderPerBatch={6}
      windowSize={5}
      removeClippedSubviews={Platform.OS === "android"}
      ListEmptyComponent={
        <View style={s.emptyBox}>
          <Text style={s.emptyIcon}>🥫</Text>
          <Text style={s.emptyTitle}>Produk Tidak Ditemukan</Text>
          <Text style={s.emptyDesc}>
            Tidak ada produk pada kategori &quot;{activeCategory}&quot;
            {searchQuery ? ` dengan kata kunci "${searchQuery}"` : ""}.
          </Text>
        </View>
      }
    />
  );
}

const s = StyleSheet.create({
  container: {
    flex: 1,
  },
  filterSortRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 16,
    gap: 8,
  },
  pillsScroll: {
    gap: 8,
    paddingRight: 8,
  },
  catPill: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: AppTheme.radius.pill,
    backgroundColor: "#FAF6EF",
    borderWidth: 1,
    borderColor: "#EAE2D5",
  },
  catPillActive: {
    backgroundColor: "#2E1508", // Pill gelap pekat aktif sesuai mockup
    borderColor: "#2E1508",
  },
  catText: {
    fontSize: 13,
    fontWeight: "700",
    color: "#78716C",
  },
  catTextActive: {
    color: "#FFFFFF",
    fontWeight: "800",
  },
  sortBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "#FAF6EF",
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: AppTheme.radius.pill,
    borderWidth: 1,
    borderColor: "#EAE2D5",
  },
  sortIcon: {
    fontSize: 14,
    color: "#2E1508",
  },
  sortText: {
    fontSize: 12,
    fontWeight: "800",
    color: "#2E1508",
  },
  listContent: {
    paddingHorizontal: 14,
    paddingTop: 12,
    paddingBottom: 24,
  },
  columnWrapper: {
    gap: 12,
    justifyContent: "flex-start",
    marginBottom: 12,
  },
  gridItem: {
    flex: 1,
    maxWidth: "48.5%",
  },
  centerBox: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    paddingVertical: 40,
  },
  loadingText: {
    marginTop: 12,
    color: "#78716C",
    fontWeight: "700",
    fontSize: 13,
  },
  emptyBox: {
    alignItems: "center",
    marginTop: 40,
    paddingHorizontal: 20,
  },
  emptyIcon: {
    fontSize: 40,
    marginBottom: 8,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: "900",
    color: "#2E1508",
    marginBottom: 4,
  },
  emptyDesc: {
    fontSize: 13,
    color: "#78716C",
    textAlign: "center",
    lineHeight: 18,
  },
});
