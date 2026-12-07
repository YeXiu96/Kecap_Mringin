import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useFocusEffect } from "expo-router";
import { AppTheme } from "@/constants/appTheme";
import { productData } from "@/constants/productData";
import { ProductCard } from "@/components/productCard";
import { Product } from "@/types/product";

interface ProductCatalogProps {
  searchQuery?: string;
  selectedCategory?: string;
  onSelectCategory?: (category: string) => void;
}

export function ProductCatalog({
  searchQuery = "",
  selectedCategory: controlledCategory,
  onSelectCategory: setControlledCategory,
}: ProductCatalogProps) {
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [localCategory, setLocalCategory] = useState("Semua Varian");
  const [sortOption, setSortOption] = useState<"DEFAULT" | "CHEAPEST" | "EXPENSIVE">("DEFAULT");

  const activeCategory = controlledCategory || localCategory;
  const setActiveCategory = setControlledCategory || setLocalCategory;

  useEffect(() => {
    const timer = setTimeout(() => {
      setProducts([...productData]);
      setLoading(false);
    }, 300);
    return () => clearTimeout(timer);
  }, []);

  useFocusEffect(
    useCallback(() => {
      setProducts([...productData]);
    }, [])
  );

  const categories = ["Semua Varian", "Manis", "Asin", "Inggris", "Pedas"];

  // Filter & Search
  let filtered = products.filter((p) => {
    const matchesSearch =
      p.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      p.variant.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (p.description && p.description.toLowerCase().includes(searchQuery.toLowerCase()));

    const matchesCategory =
      activeCategory === "Semua Varian" ||
      p.variant.toLowerCase() === activeCategory.toLowerCase();

    return matchesSearch && matchesCategory;
  });

  // Sorting
  if (sortOption === "CHEAPEST") {
    filtered = [...filtered].sort((a, b) => a.price - b.price);
  } else if (sortOption === "EXPENSIVE") {
    filtered = [...filtered].sort((a, b) => b.price - a.price);
  }

  const toggleSort = () => {
    if (sortOption === "DEFAULT") setSortOption("CHEAPEST");
    else if (sortOption === "CHEAPEST") setSortOption("EXPENSIVE");
    else setSortOption("DEFAULT");
  };

  const sortLabel =
    sortOption === "CHEAPEST"
      ? "Termurah"
      : sortOption === "EXPENSIVE"
        ? "Termahal"
        : "Urutkan";

  if (loading) {
    return (
      <View style={s.centerBox}>
        <ActivityIndicator size="large" color="#2E1508" />
        <Text style={s.loadingText}>Menyiapkan katalog pilihan...</Text>
      </View>
    );
  }

  return (
    <View style={s.container}>
      {/* Category Pills & Sort Bar (Sesuai Gambar 2) */}
      <View style={s.filterSortRow}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={s.pillsScroll}
        >
          {categories.map((cat) => {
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

      {/* Grid of Product Cards */}
      <FlatList
        key="mobile-grid-2"
        data={filtered}
        numColumns={2}
        columnWrapperStyle={s.columnWrapper}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => (
          <View style={s.gridItem}>
            <ProductCard item={item} />
          </View>
        )}
        contentContainerStyle={s.listContent}
        showsVerticalScrollIndicator={false}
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
    </View>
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
    paddingBottom: 40,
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
