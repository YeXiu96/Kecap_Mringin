import { ProductCatalog } from "@/components/ProductCatalog";
import { UserGreeting } from "@/components/UserGreeting";
import { styles } from "@/constants/styles";
import { router } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";

export default function Index() {
  return (
    <View style={styles.container}>
      {/* TUGAS 3: Komponen autentikasi menampilkan profil user & status real-time */}
      <UserGreeting />

      <Text style={styles.headerTitle}>Katalog Kecap Mringin</Text>

      {/* Baris 1: Katalog API & Kamera Dokumentasi Sales */}
      <View style={homeStyles.buttonRow}>
        <Pressable
          onPress={() => router.push("/market" as any)}
          style={[homeStyles.navBtn, { backgroundColor: "#78350f" }]}
        >
          <Text style={homeStyles.navBtnText}>🛒 Produk API</Text>
        </Pressable>

        {/* MODUL 5: Kamera (expo-camera + expo-sharing + expo-device) */}
        <Pressable
          onPress={() => router.push("/camera" as any)}
          style={[homeStyles.navBtn, { backgroundColor: "#b45309" }]}
        >
          <Text style={homeStyles.navBtnText}>📸 Bon Sales</Text>
        </Pressable>
      </View>

      {/* Baris 2 (MODUL 5): Lokasi GPS, Berkas PO, & Info Perangkat/Haptics */}
      <View style={[homeStyles.buttonRow, { marginBottom: 14 }]}>
        <Pressable
          onPress={() => router.push("/location" as any)}
          style={[homeStyles.navBtn, { backgroundColor: "#92400e" }]}
        >
          <Text style={homeStyles.navBtnText}>📍 Lokasi GPS</Text>
        </Pressable>

        <Pressable
          onPress={() => router.push("/document" as any)}
          style={[homeStyles.navBtn, { backgroundColor: "#a16207" }]}
        >
          <Text style={homeStyles.navBtnText}>📄 Berkas PO</Text>
        </Pressable>

        <Pressable
          onPress={() => router.push("/device" as any)}
          style={[homeStyles.navBtn, { backgroundColor: "#451a03" }]}
        >
          <Text style={homeStyles.navBtnText}>📱 Perangkat</Text>
        </Pressable>
      </View>

      <ProductCatalog />
    </View>
  );
}

const homeStyles = StyleSheet.create({
  buttonRow: {
    flexDirection: "row",
    gap: 8,
    marginBottom: 8,
  },
  navBtn: {
    flex: 1,
    paddingVertical: 11,
    paddingHorizontal: 8,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  navBtnText: {
    color: "#ffffff",
    fontWeight: "700",
    fontSize: 12,
  },
});
