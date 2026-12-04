import { ProductCatalog } from "@/components/ProductCatalog";
import { UserGreeting } from "@/components/UserGreeting";
import { styles } from "@/constants/styles";
import { router } from "expo-router";
import { Pressable, Text, View } from "react-native";

export default function Index() {
  return (
    <View style={styles.container}>
      {/* TUGAS 3: Komponen autentikasi menampilkan profil user & status real-time */}
      <UserGreeting />

      <Text style={styles.headerTitle}>Katalog Kecap Mringin</Text>

      {/* Tombol Navigasi Fitur: Katalog API & Dokumentasi Kamera Sales */}
      <View style={{ flexDirection: "row", gap: 10, marginBottom: 14 }}>
        <Pressable
          onPress={() => router.push("/market" as any)}
          style={{
            flex: 1,
            backgroundColor: "#78350f",
            paddingVertical: 12,
            paddingHorizontal: 10,
            borderRadius: 10,
            alignItems: "center",
          }}
        >
          <Text style={{ color: "#fff", fontWeight: "700", fontSize: 13 }}>
            🛒 Produk API
          </Text>
        </Pressable>

        {/* MODUL 5: Tombol menuju fitur Kamera Dokumentasi Sales / Catatan Bon */}
        <Pressable
          onPress={() => router.push("/camera" as any)}
          style={{
            flex: 1,
            backgroundColor: "#b45309",
            paddingVertical: 12,
            paddingHorizontal: 10,
            borderRadius: 10,
            alignItems: "center",
          }}
        >
          <Text style={{ color: "#fff", fontWeight: "700", fontSize: 13 }}>
            📸 Catatan Bon Sales
          </Text>
        </Pressable>
      </View>

      <ProductCatalog />
    </View>
  );
}
