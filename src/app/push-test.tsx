import * as Clipboard from "expo-clipboard";
import { useLocalSearchParams } from "expo-router";
import React, { useMemo, useState } from "react";
import {
  ActivityIndicator,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { ScreenShell } from "@/components/ScreenShell";
import { productData } from "@/constants/productData";
import {
  CHANNELS,
  checkExpoPushReceiptAsync,
  registerForPushNotificationsAsync,
  sendExpoPushNotificationAsync,
} from "@/lib/notificationService";
import { showAppAlert } from "@/utils/haptics";

const TARGET_SCREENS = [
  { label: "Detail Produk", value: "/details" },
  { label: "Bon Sales", value: "/camera" },
  { label: "Produk API", value: "/market" },
  { label: "Token Push", value: "/push" },
  { label: "Beranda", value: "/" },
] as const;

export default function PushTestScreen() {
  const params = useLocalSearchParams<{ token?: string }>();

  const [token, setToken] = useState(params.token ?? "");
  const [title, setTitle] = useState("Promo Kecap Mringin 20%! 🍯");
  const [body, setBody] = useState("Ketuk notifikasi ini untuk langsung membuka halaman tujuan.");
  const [targetScreen, setTargetScreen] = useState<string>("/details");
  const [productId, setProductId] = useState<string>("1");
  const [orderId, setOrderId] = useState<string>("ORD-771");
  const [sending, setSending] = useState(false);
  const [fetchingToken, setFetchingToken] = useState(false);
  const [ticketId, setTicketId] = useState<string | null>(null);
  const [checkingReceipt, setCheckingReceipt] = useState(false);
  const [receiptLog, setReceiptLog] = useState<string | null>(null);
  const [responseLog, setResponseLog] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const payloadPreview = useMemo(() => {
    const data: Record<string, string> = {
      screen: targetScreen,
      orderId: orderId.trim() || "ORD-771",
    };
    if (targetScreen === "/details") {
      data.productId = productId;
    }
    return {
      to: token.trim() || "ExponentPushToken[xxxxxxxxxxxxxxxxxxxxxx]",
      title: title.trim() || "Notifikasi Kecap Mringin",
      body: body.trim() || "Pesan uji coba push jarak jauh.",
      sound: "default" as const,
      channelId: CHANNELS.promo,
      data,
    };
  }, [token, title, body, targetScreen, productId, orderId]);

  const handlePasteClipboard = async () => {
    const clip = await Clipboard.getStringAsync();
    if (!clip) {
      showAppAlert("Clipboard Kosong", "Salin token dari layar Token Push terlebih dahulu.");
      return;
    }
    setToken(clip.trim());
  };

  const handleAutoFetchToken = async () => {
    setFetchingToken(true);
    setErrorMsg(null);
    try {
      const deviceToken = await registerForPushNotificationsAsync();
      setToken(deviceToken);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Gagal mengambil token perangkat.");
    } finally {
      setFetchingToken(false);
    }
  };

  const handleSendPush = async () => {
    setErrorMsg(null);
    setResponseLog(null);
    setReceiptLog(null);
    setTicketId(null);

    if (!token.trim()) {
      setErrorMsg("Masukkan ExponentPushToken terlebih dahulu.");
      return;
    }

    setSending(true);
    try {
      const result = await sendExpoPushNotificationAsync({
        to: token.trim(),
        title: payloadPreview.title,
        body: payloadPreview.body,
        sound: "default" as const,
        channelId: CHANNELS.promo,
        data: payloadPreview.data,
      });
      setResponseLog(JSON.stringify(result, null, 2));
      if (result.data?.id) {
        setTicketId(result.data.id);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Gagal mengirim notifikasi push.");
    } finally {
      setSending(false);
    }
  };

  const handleCheckReceipt = async () => {
    if (!ticketId) return;
    setCheckingReceipt(true);
    setErrorMsg(null);
    try {
      const receipt = await checkExpoPushReceiptAsync(ticketId);
      setReceiptLog(JSON.stringify(receipt, null, 2));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Gagal memeriksa status pengiriman.");
    } finally {
      setCheckingReceipt(false);
    }
  };

  return (
    <ScreenShell>
      <ScrollView style={s.screen} contentContainerStyle={s.content}>
        <Text style={s.subtitle}>
          Mengirim HTTP POST langsung ke Expo Push API (https://exp.host/--/api/v2/push/send) dengan
          muatan deep-link JSON.
        </Text>

      <View style={s.card}>
        <Text style={s.label}>TOKEN TARGET (EXPONENT PUSH TOKEN)</Text>
        <TextInput
          style={s.input}
          placeholder="ExponentPushToken[xxxxxxxxxxxxxx]"
          placeholderTextColor="#9ca3af"
          value={token}
          onChangeText={setToken}
          autoCapitalize="none"
          autoCorrect={false}
        />
        <View style={s.rowBtns}>
          <Pressable style={s.secondaryBtn} onPress={handlePasteClipboard}>
            <Text style={s.secondaryText}>Tempel Clipboard</Text>
          </Pressable>
          <Pressable
            style={[s.secondaryBtn, fetchingToken && { opacity: 0.6 }]}
            onPress={handleAutoFetchToken}
            disabled={fetchingToken}
          >
            {fetchingToken ? (
              <ActivityIndicator size="small" color="#78350f" />
            ) : (
              <Text style={s.secondaryText}>Ambil Token HP Ini</Text>
            )}
          </Pressable>
        </View>
      </View>

      <View style={s.card}>
        <Text style={s.label}>KONTEN NOTIFIKASI</Text>
        <Text style={s.fieldLabel}>Judul</Text>
        <TextInput
          style={s.input}
          value={title}
          onChangeText={setTitle}
          placeholder="Judul notifikasi"
          placeholderTextColor="#9ca3af"
        />
        <Text style={s.fieldLabel}>Isi Pesan</Text>
        <TextInput
          style={[s.input, { minHeight: 68, textAlignVertical: "top" }]}
          value={body}
          onChangeText={setBody}
          placeholder="Isi pesan notifikasi"
          placeholderTextColor="#9ca3af"
          multiline
        />
        <Text style={s.fieldLabel}>ID Pesanan (data.orderId)</Text>
        <TextInput
          style={s.input}
          value={orderId}
          onChangeText={setOrderId}
          placeholder="ORD-771"
          placeholderTextColor="#9ca3af"
        />
      </View>

      <View style={s.card}>
        <Text style={s.label}>PERUTEAN DALAM APLIKASI (data.screen)</Text>
        <View style={s.chipWrap}>
          {TARGET_SCREENS.map((item) => {
            const active = targetScreen === item.value;
            return (
              <Pressable
                key={item.value}
                style={[s.chip, active && s.chipActive]}
                onPress={() => setTargetScreen(item.value)}
              >
                <Text style={[s.chipText, active && s.chipTextActive]}>
                  {item.label} ({item.value})
                </Text>
              </Pressable>
            );
          })}
        </View>

        {targetScreen === "/details" && (
          <>
            <Text style={s.fieldLabel}>Pilih Produk (data.productId)</Text>
            <View style={s.chipWrap}>
              {productData.map((p) => {
                const active = productId === p.id;
                return (
                  <Pressable
                    key={p.id}
                    style={[s.chip, active && s.chipActive]}
                    onPress={() => setProductId(p.id)}
                  >
                    <Text style={[s.chipText, active && s.chipTextActive]}>
                      #{p.id} {p.name}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </>
        )}
      </View>

      <View style={s.card}>
        <Text style={s.label}>PRATINJAU PAYLOAD HTTP POST</Text>
        <Text style={s.codeBox} selectable>
          {JSON.stringify(payloadPreview, null, 2)}
        </Text>
      </View>

      {errorMsg && (
        <View style={s.errorBox}>
          <Text style={s.errorText}>{errorMsg}</Text>
        </View>
      )}

      {responseLog && (
        <View style={s.successBox}>
          <Text style={s.successTitle}>Tiket Expo Push Server (termasuk antrean):</Text>
          <Text style={s.codeBox} selectable>
            {responseLog}
          </Text>
          {ticketId && (
            <Pressable
              style={[s.secondaryBtn, checkingReceipt && { opacity: 0.6 }]}
              onPress={handleCheckReceipt}
              disabled={checkingReceipt}
            >
              {checkingReceipt ? (
                <ActivityIndicator size="small" color="#78350f" />
              ) : (
                <Text style={s.secondaryText}>Cek Status Pengiriman APNs/FCM (Receipt)</Text>
              )}
            </Pressable>
          )}
          {receiptLog && (
            <>
              <Text style={s.successTitle}>Status Pengiriman Sebenarnya (Receipt):</Text>
              <Text style={s.codeBox} selectable>
                {receiptLog}
              </Text>
            </>
          )}
        </View>
      )}

      <Pressable
        style={[s.primaryBtn, sending && { opacity: 0.6 }]}
        onPress={handleSendPush}
        disabled={sending}
      >
        {sending ? (
          <ActivityIndicator color="#fff" />
        ) : (
          <Text style={s.primaryText}>Kirim Notifikasi Push 🚀</Text>
        )}
      </Pressable>
      </ScrollView>
    </ScreenShell>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#F8F6F1" },
  content: { padding: 16, paddingBottom: 40, gap: 14 },
  subtitle: { fontSize: 13, color: "#6A625B", lineHeight: 19 },
  card: {
    backgroundColor: "#FFFFFF",
    borderRadius: 18,
    padding: 16,
    gap: 8,
    borderWidth: 1,
    borderColor: "#E8E2D5",
    shadowColor: "#2A1805",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 6,
    elevation: 2,
  },
  label: { fontSize: 10, fontWeight: "800", letterSpacing: 0.8, color: "#6A625B" },
  fieldLabel: { fontSize: 12, fontWeight: "700", color: "#2E1508", marginTop: 4 },
  input: {
    borderWidth: 1.5,
    borderColor: "#E8E2D5",
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 13,
    color: "#1C1917",
    backgroundColor: "#FCFAF6",
  },
  rowBtns: { flexDirection: "row", gap: 8, marginTop: 4 },
  secondaryBtn: {
    flex: 1,
    backgroundColor: "#F2ECE1",
    borderWidth: 1,
    borderColor: "#E8E2D5",
    paddingVertical: 10,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  secondaryText: { color: "#2E1508", fontWeight: "800", fontSize: 12 },
  chipWrap: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 9999,
    backgroundColor: "#FAF6EF",
    borderWidth: 1,
    borderColor: "#EAE2D5",
  },
  chipActive: { backgroundColor: "#2E1508", borderColor: "#2E1508" },
  chipText: { fontSize: 11, fontWeight: "700", color: "#6A625B" },
  chipTextActive: { color: "#FFFFFF", fontWeight: "800" },
  codeBox: {
    fontFamily: Platform.OS === "ios" ? "Courier" : "monospace",
    fontSize: 11,
    color: "#1C1917",
    backgroundColor: "#FCFAF6",
    borderWidth: 1,
    borderColor: "#F0EBE1",
    padding: 10,
    borderRadius: 10,
  },
  errorBox: {
    backgroundColor: "#FFF1F2",
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: "#FFE4E6",
  },
  errorText: { color: "#E11D48", fontSize: 13, fontWeight: "700" },
  successBox: {
    backgroundColor: "#F0FDFA",
    borderRadius: 14,
    padding: 12,
    gap: 8,
    borderWidth: 1,
    borderColor: "#CCFBF1",
  },
  successTitle: { color: "#0D9488", fontSize: 13, fontWeight: "800" },
  primaryBtn: {
    backgroundColor: "#C2410C",
    paddingVertical: 15,
    borderRadius: 16,
    alignItems: "center",
  },
  primaryText: { color: "#FFFFFF", fontWeight: "900", fontSize: 15 },
});
