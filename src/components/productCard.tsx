import React, { memo, useCallback, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Image } from "expo-image";
import { router } from "expo-router";
import { AppTheme } from "@/constants/appTheme";
import { getProductImage } from "@/constants/productImages";
import { Product } from "@/types/product";

const VARIANT_STYLES: Record<string, { bg: string; text: string }> = {
  manis: { bg: "#FFF1EB", text: "#C2410C" },
  asin: { bg: "#ECFDF5", text: "#059669" },
  inggris: { bg: "#FEF3C7", text: "#B45309" },
  pedas: { bg: "#FFE4E6", text: "#E11D48" },
};
const DEFAULT_VARIANT_STYLE = { bg: "#F3EFE6", text: "#6A625B" };

interface ProductCardProps {
  item: Product;
  onPressOrder?: () => void;
}

export const ProductCard = memo(function ProductCard({ item }: ProductCardProps) {
  const [isFavorite, setIsFavorite] = useState(false);

  const handlePress = useCallback(() => {
    router.push({
      pathname: "/details" as any,
      params: {
        id: item.id,
        name: item.name,
        price: item.price.toString(),
        variant: item.variant,
        inStock: item.inStock ? "true" : "false",
        stock: item.stock.toString(),
        sizeMl: item.sizeMl ? item.sizeMl.toString() : "",
      },
    });
  }, [item.id, item.name, item.price, item.variant, item.inStock, item.stock, item.sizeMl]);

  const vStyle = VARIANT_STYLES[item.variant.toLowerCase()] ?? DEFAULT_VARIANT_STYLE;

  return (
    <View style={s.card}>
      {/* Top Header: Variant Pill & Heart Wishlist */}
      <View style={s.cardTopRow}>
        <View style={[s.variantPill, { backgroundColor: vStyle.bg }]}>
          <Text style={[s.variantText, { color: vStyle.text }]}>
            {item.variant}
          </Text>
        </View>

        <Pressable
          onPress={() => setIsFavorite(!isFavorite)}
          style={({ pressed }) => [s.heartBtn, pressed && s.heartPressed]}
        >
          <Text style={[s.heartIcon, isFavorite && s.heartIconActive]}>
            {isFavorite ? "♥" : "♡"}
          </Text>
        </Pressable>
      </View>

      {/* Bottle Illustration Box with Warm Pedestal */}
      <Pressable onPress={handlePress} style={s.bottlePedestal}>
        <Image
          source={getProductImage(item.variant)}
          style={s.bottleImage}
          contentFit="cover"
          cachePolicy="memory-disk"
          transition={150}
        />
        {item.sizeMl ? (
          <View style={s.sizeTag}>
            <Text style={s.sizeTagText}>{item.sizeMl}ml</Text>
          </View>
        ) : null}
      </Pressable>

      {/* Info Section */}
      <Pressable onPress={handlePress} style={s.infoSection}>
        <Text style={s.productTitle} numberOfLines={1}>
          {item.name}
        </Text>
        <Text style={s.productDesc} numberOfLines={1}>
          {item.description || "Kecap tradisional berkualitas tinggi."}
        </Text>
      </Pressable>

      {/* Price & Order Button */}
      <View style={s.footerRow}>
        <View style={{ flex: 1 }}>
          <Text style={s.priceLabel}>Harga</Text>
          <Text style={s.priceText} numberOfLines={1}>
            Rp {item.price.toLocaleString("id-ID")}
          </Text>
        </View>

        <Pressable
          onPress={handlePress}
          style={({ pressed }) => [
            s.orderBtn,
            pressed && s.orderBtnPressed,
            !item.inStock && s.orderBtnDisabled,
          ]}
          disabled={!item.inStock}
        >
          <Text style={s.orderBtnText}>
            {item.inStock ? "+ Pesan" : "Habis"}
          </Text>
        </Pressable>
      </View>
    </View>
  );
});

const s = StyleSheet.create({
  card: {
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    padding: 10,
    borderWidth: 1,
    borderColor: "#EFE8DE",
    ...AppTheme.shadows.sm,
    flex: 1,
  },
  cardTopRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 8,
  },
  variantPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  variantText: {
    fontSize: 10,
    fontWeight: "800",
  },
  heartBtn: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: "#FAF7F2",
    justifyContent: "center",
    alignItems: "center",
  },
  heartPressed: {
    transform: [{ scale: 0.9 }],
  },
  heartIcon: {
    fontSize: 14,
    color: "#A8A29E",
  },
  heartIconActive: {
    color: "#E11D48",
  },
  bottlePedestal: {
    height: 120,
    borderRadius: 12,
    backgroundColor: "#FAF6EF",
    justifyContent: "center",
    alignItems: "center",
    marginBottom: 8,
    position: "relative",
    overflow: "hidden",
  },
  bottleImage: {
    width: "100%",
    height: "100%",
  },
  sizeTag: {
    position: "absolute",
    bottom: 6,
    right: 6,
    backgroundColor: "rgba(255, 255, 255, 0.9)",
    paddingHorizontal: 5,
    paddingVertical: 2,
    borderRadius: 4,
  },
  sizeTagText: {
    fontSize: 9,
    fontWeight: "700",
    color: "#6A625B",
  },
  infoSection: {
    marginBottom: 6,
  },
  productTitle: {
    fontSize: 13,
    fontWeight: "800",
    color: "#2E1508",
    lineHeight: 17,
    marginBottom: 2,
  },
  productDesc: {
    fontSize: 11,
    color: "#78716C",
    lineHeight: 14,
  },
  footerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: "#F5F0E8",
    gap: 4,
  },
  priceLabel: {
    fontSize: 9,
    color: "#9E978E",
    fontWeight: "600",
  },
  priceText: {
    fontSize: 13,
    fontWeight: "900",
    color: "#2E1508",
  },
  orderBtn: {
    backgroundColor: "#2E1508",
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 16,
  },
  orderBtnPressed: {
    backgroundColor: "#4E2410",
    transform: [{ scale: 0.95 }],
  },
  orderBtnDisabled: {
    backgroundColor: "#D6D3D1",
  },
  orderBtnText: {
    color: "#FFFFFF",
    fontSize: 11,
    fontWeight: "800",
  },
});
