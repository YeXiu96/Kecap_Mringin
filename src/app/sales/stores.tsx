import React, { useCallback, useDeferredValue, useMemo, useState } from "react";
import {
  Alert,
  FlatList,
  Linking,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { BottomSheetTextInput } from "@gorhom/bottom-sheet";
import { Image } from "expo-image";
import { useFocusEffect } from "expo-router";
import { AppIcon } from "@/components/app-icon";
import { SwipeActionRow } from "@/components/swipe-action-row";
import { BlueHeader, FormSheetModal, SalesBottomNav, ScreenFrame, SheetBody } from "@/components/wireframe-shell";
import { FontFamily, WireframeTheme } from "@/constants/theme";
import { useAuth } from "@/context/AuthContext";
import {
  createStore,
  deleteStore,
  fetchStores,
  getCachedStores,
  subscribeStores,
  updateStore,
  updateStorePhoto,
} from "@/services/inventoryService";
import {
  type CompressedPhoto,
  getSignedPhotoUrl,
  pickCompressedPhoto,
  uploadPhotoToStorage,
} from "@/services/mediaService";
import { Store } from "@/types/domain";

const C = WireframeTheme.colors;

function showMsg(title: string, msg: string) {
  if (process.env.EXPO_OS === "web" && typeof window !== "undefined") window.alert(`${title}\n\n${msg}`);
  else Alert.alert(title, msg);
}

export default function SalesStoresScreen() {
  const { profile } = useAuth();
  const [stores, setStores] = useState<Store[]>(() => getCachedStores());
  const [search, setSearch] = useState("");
  const deferredSearch = useDeferredValue(search);
  const [refreshing, setRefreshing] = useState(false);

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingStore, setEditingStore] = useState<Store | null>(null);
  const [name, setName] = useState("");
  const [address, setAddress] = useState("");
  const [phone, setPhone] = useState("");
  const [mapsUrl, setMapsUrl] = useState("");
  const [saving, setSaving] = useState(false);

  const [detailStore, setDetailStore] = useState<Store | null>(null);
  const [detailPhotoUrl, setDetailPhotoUrl] = useState<string | null>(null);
  const [pendingPhoto, setPendingPhoto] = useState<CompressedPhoto | null>(null);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);

  const loadStores = useCallback(async (force = false) => {
    try {
      const list = await fetchStores({ force });
      setStores(list);
    } catch (err: any) {
      console.warn("Gagal memuat toko:", err?.message);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void loadStores();
      return subscribeStores((sList) => setStores([...sList]));
    }, [loadStores])
  );

  const onRefresh = async () => {
    setRefreshing(true);
    try {
      await loadStores(true);
    } finally {
      setRefreshing(false);
    }
  };

  const filtered = useMemo(() => {
    const q = deferredSearch.trim().toLowerCase();
    if (!q) return stores;
    return stores.filter(
      (st) =>
        st.name.toLowerCase().includes(q) ||
        st.address.toLowerCase().includes(q) ||
        st.phone.toLowerCase().includes(q)
    );
  }, [deferredSearch, stores]);

  const openAddModal = () => {
    setEditingStore(null);
    setName("");
    setAddress("");
    setPhone("");
    setMapsUrl("");
    setIsModalOpen(true);
  };

  const openEditModal = (store: Store) => {
    setEditingStore(store);
    setName(store.name);
    setAddress(store.address);
    setPhone(store.phone);
    setMapsUrl(store.mapsUrl ?? "");
    setIsModalOpen(true);
  };

  const openDetailModal = async (store: Store) => {
    setDetailStore(store);
    setDetailPhotoUrl(null);
    setPendingPhoto(null);
    if (store.photoPath) {
      const signed = await getSignedPhotoUrl(store.photoPath);
      setDetailPhotoUrl(signed);
    }
  };

  const handleOpenMaps = async (store: Store) => {
    const url =
      store.mapsUrl?.trim() ||
      `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
        [store.name, store.address].filter(Boolean).join(", ")
      )}`;
    try {
      await Linking.openURL(url);
    } catch {
      showMsg("Google Maps", "Tidak dapat membuka Google Maps di perangkat ini.");
    }
  };

  const handlePickStorePhoto = async () => {
    try {
      const photo = await pickCompressedPhoto(false);
      if (!photo) return;
      setPendingPhoto(photo);
      setDetailPhotoUrl(photo.uri);
    } catch (err: any) {
      showMsg("Foto Toko", err?.message || "Gagal memilih foto toko.");
    }
  };

  const handleSaveStorePhoto = async () => {
    if (!detailStore || !pendingPhoto) return;
    setUploadingPhoto(true);
    try {
      const path = await uploadPhotoToStorage(pendingPhoto.base64, "stores", detailStore.id);
      await updateStorePhoto(detailStore.id, path);
      setDetailStore((prev) => (prev ? { ...prev, photoPath: path } : prev));
      setPendingPhoto(null);
      const signed = await getSignedPhotoUrl(path);
      if (signed) setDetailPhotoUrl(signed);
      showMsg("Berhasil", "Foto toko berhasil disimpan.");
    } catch (err: any) {
      showMsg("Foto Toko", err?.message || "Gagal menyimpan foto toko.");
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleSaveStore = async () => {
    if (!profile) return;
    if (!name.trim()) {
      showMsg("Validasi", "Nama toko wajib diisi.");
      return;
    }
    setSaving(true);
    try {
      if (editingStore) {
        await updateStore({
          id: editingStore.id,
          name: name.trim(),
          address: address.trim(),
          phone: phone.trim(),
          mapsUrl: mapsUrl.trim() || undefined,
        });
      } else {
        await createStore({
          name: name.trim(),
          address: address.trim(),
          phone: phone.trim(),
          mapsUrl: mapsUrl.trim() || undefined,
          createdBy: profile.id,
        });
      }
      setName("");
      setAddress("");
      setPhone("");
      setMapsUrl("");
      setEditingStore(null);
      setIsModalOpen(false);
    } catch (err: any) {
      showMsg("Gagal Menyimpan Toko", err?.message || "Terjadi kesalahan.");
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteStore = (store: Store) => {
    const runDelete = async () => {
      try {
        await deleteStore(store.id);
      } catch (err: any) {
        showMsg("Gagal Menghapus Toko", err?.message || "Terjadi kesalahan.");
      }
    };
    if (process.env.EXPO_OS === "web" && typeof window !== "undefined") {
      if (window.confirm(`Hapus toko "${store.name}"?`)) void runDelete();
    } else {
      Alert.alert("Hapus Toko", `Hapus toko "${store.name}"?`, [
        { text: "Batal", style: "cancel" },
        { text: "Hapus", style: "destructive", onPress: () => void runDelete() },
      ]);
    }
  };

  return (
    <ScreenFrame>
      <BlueHeader
        title="Daftar Toko"
        subtitle={`${stores.length} toko terdaftar`}
      />
      <SheetBody>
        <View style={s.searchWrap}>
          <TextInput
            style={s.searchInput}
            placeholder="Cari nama toko atau alamat..."
            placeholderTextColor={C.muted}
            value={search}
            onChangeText={setSearch}
          />
        </View>

        <FlatList
          data={filtered}
          keyExtractor={(item) => item.id}
          contentContainerStyle={s.listContent}
          contentInsetAdjustmentBehavior="automatic"
          keyboardShouldPersistTaps="handled"
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={[C.primary]} />}
          renderItem={({ item, index }) => (
            <SwipeActionRow
              index={index}
              onEdit={() => openEditModal(item)}
              onDelete={() => handleDeleteStore(item)}
            >
              <Pressable
                onPress={() => void openDetailModal(item)}
                style={s.card}
              >
                <View
                  style={[
                    s.iconCircle,
                    { backgroundColor: index % 2 === 0 ? C.primaryContainer : C.warningBg },
                  ]}
                >
                  <AppIcon
                    name="store"
                    size={20}
                    color={index % 2 === 0 ? C.primary : C.onWarning}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={s.name}>{item.name}</Text>
                  {item.phone ? <Text style={s.meta}>{item.phone}</Text> : null}
                  <Text style={s.meta} numberOfLines={1}>
                    {item.address || "Alamat belum diisi"}
                  </Text>
                </View>
                <AppIcon name="chevron-right" size={20} color={C.muted} />
              </Pressable>
            </SwipeActionRow>
          )}
          ListEmptyComponent={
            <View style={s.emptyBox}>
              <Text style={s.emptyText}>Belum ada toko. Tekan + Tambah Toko di bawah.</Text>
            </View>
          }
          ListFooterComponent={
            <Pressable onPress={openAddModal} style={s.addStoreBtn}>
              <AppIcon name="plus" size={18} color={C.onPrimary} />
              <Text style={s.addStoreBtnText}>Tambah Toko</Text>
            </Pressable>
          }
        />
      </SheetBody>

      {/* Detail Toko (Google Maps & Foto Toko) */}
      <FormSheetModal visible={Boolean(detailStore)} onClose={() => setDetailStore(null)}>
        {detailStore && (
          <View style={s.modalCard}>
            <View style={s.detailHeader}>
              <View style={{ flex: 1 }}>
                <Text style={s.modalTitle}>{detailStore.name}</Text>
                <Text style={s.meta}>{detailStore.phone || "No. HP belum diisi"}</Text>
                <Text style={s.meta}>{detailStore.address || "Alamat belum diisi"}</Text>
              </View>
              <Pressable onPress={() => setDetailStore(null)} style={s.closeCircle}>
                <AppIcon name="close" size={18} color={C.onSurface} />
              </Pressable>
            </View>

            <Text style={s.sectionTitle}>Titik Lokasi (Google Maps)</Text>
            <View style={s.mapPreview}>
              <View style={s.mapGrid} />
              <View style={s.mapPinPill}>
                <AppIcon name="store" size={14} color={C.onPrimary} />
                <Text style={s.mapPinText}>{detailStore.name}</Text>
              </View>
            </View>

            <Pressable onPress={() => void handleOpenMaps(detailStore)} style={s.mapsBtn}>
              <AppIcon name="transfer" size={17} color={C.primary} />
              <Text style={s.mapsBtnText}>Buka di Google Maps</Text>
            </Pressable>

            <View style={s.photoHeaderRow}>
              <Text style={s.sectionTitle}>Foto Toko</Text>
              <Pressable onPress={() => void handlePickStorePhoto()} disabled={uploadingPhoto}>
                <Text style={s.changePhotoLink}>📷 Ubah Foto</Text>
              </Pressable>
            </View>

            {detailPhotoUrl ? (
              <Image source={{ uri: detailPhotoUrl }} style={s.storePhoto} contentFit="cover" />
            ) : detailStore.photoPath ? (
              <View style={s.photoPlaceholder}>
                <AppIcon name="photo" size={26} color={C.muted} />
                <Text style={s.meta}>Memuat foto toko...</Text>
              </View>
            ) : (
              <View style={s.photoPlaceholder}>
                <AppIcon name="photo" size={26} color={C.muted} />
                <Text style={s.meta}>Belum ada foto toko</Text>
              </View>
            )}

            {pendingPhoto && (
              <Pressable
                onPress={() => void handleSaveStorePhoto()}
                disabled={uploadingPhoto}
                style={s.btnPrimary}
              >
                <Text style={s.btnPrimaryText}>
                  {uploadingPhoto ? "Menyimpan Foto..." : "Simpan Foto"}
                </Text>
              </Pressable>
            )}
          </View>
        )}
      </FormSheetModal>

      {/* Form Tambah / Edit Toko */}
      <FormSheetModal visible={isModalOpen} onClose={() => setIsModalOpen(false)}>
        <View style={s.modalCard}>
          <Text style={s.modalTitle}>{editingStore ? "Edit Data Toko" : "Tambah Toko Baru"}</Text>
          <Text style={s.label}>Nama Toko</Text>
          <BottomSheetTextInput style={s.input} value={name} onChangeText={setName} placeholder="Contoh: Toko Bu Sari" />
          <Text style={s.label}>Alamat</Text>
          <BottomSheetTextInput style={s.input} value={address} onChangeText={setAddress} placeholder="Jl. Merdeka No. 12" />
          <Text style={s.label}>No. HP / WhatsApp</Text>
          <BottomSheetTextInput
            style={s.input}
            value={phone}
            onChangeText={setPhone}
            placeholder="0812-xxxx-xxxx"
            keyboardType="phone-pad"
            maxLength={15}
          />
          <Text style={s.label}>Link Google Maps (Opsional)</Text>
          <BottomSheetTextInput
            style={s.input}
            value={mapsUrl}
            onChangeText={setMapsUrl}
            placeholder="https://maps.google.com/..."
            autoCapitalize="none"
          />

          <View style={s.modalActions}>
            <Pressable onPress={() => setIsModalOpen(false)} style={s.btnSecondary}>
              <Text style={s.btnSecondaryText}>Batal</Text>
            </Pressable>
            <Pressable onPress={() => void handleSaveStore()} disabled={saving} style={s.btnPrimary}>
              <Text style={s.btnPrimaryText}>{saving ? "Menyimpan..." : "Simpan Toko"}</Text>
            </Pressable>
          </View>
        </View>
      </FormSheetModal>

      <SalesBottomNav active="toko" />
    </ScreenFrame>
  );
}

const s = StyleSheet.create({
  searchWrap: {
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 6,
  },
  searchInput: {
    backgroundColor: C.card,
    borderRadius: 9999,
    borderWidth: 1,
    borderColor: C.outline,
    paddingHorizontal: 16,
    paddingVertical: 11,
    fontSize: 14,
    fontFamily: FontFamily.bodyRegular,
    color: C.onSurface,
  },
  listContent: {
    padding: 16,
    paddingTop: 8,
    paddingBottom: 28,
    gap: 12,
  },
  card: {
    backgroundColor: C.card,
    borderRadius: 18,
    padding: 15,
    borderWidth: 1,
    borderColor: C.outline,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  iconCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    justifyContent: "center",
    alignItems: "center",
  },
  name: {
    fontSize: 15,
    fontFamily: FontFamily.headingExtraBold,
    color: C.onSurface,
  },
  meta: {
    fontSize: 12,
    fontFamily: FontFamily.bodyRegular,
    color: C.muted,
    marginTop: 2,
  },
  emptyBox: {
    backgroundColor: C.card,
    borderRadius: 18,
    padding: 24,
    alignItems: "center",
    borderWidth: 1,
    borderColor: C.outline,
  },
  emptyText: {
    color: C.muted,
    fontSize: 13,
    fontFamily: FontFamily.bodyRegular,
  },
  addStoreBtn: {
    marginTop: 6,
    backgroundColor: C.primary,
    borderRadius: 9999,
    paddingVertical: 14,
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    gap: 8,
  },
  addStoreBtnText: {
    color: C.onPrimary,
    fontFamily: FontFamily.headingBold,
    fontSize: 14,
  },
  modalCard: {
    width: "100%",
    maxWidth: 480,
    backgroundColor: C.card,
    paddingHorizontal: 20,
    paddingVertical: 14,
    gap: 10,
  },
  detailHeader: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
  },
  closeCircle: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: C.surface,
    justifyContent: "center",
    alignItems: "center",
  },
  modalTitle: {
    fontSize: 18,
    fontFamily: FontFamily.headingExtraBold,
    color: C.onSurface,
  },
  sectionTitle: {
    fontSize: 13,
    fontFamily: FontFamily.headingBold,
    color: C.onSurface,
    marginTop: 4,
  },
  mapPreview: {
    height: 140,
    borderRadius: 16,
    backgroundColor: "#E8F0E5",
    borderWidth: 1,
    borderColor: C.outline,
    justifyContent: "center",
    alignItems: "center",
    overflow: "hidden",
  },
  mapGrid: {
    ...StyleSheet.absoluteFill,
    opacity: 0.25,
    backgroundColor: "#D6E4D0",
  },
  mapPinPill: {
    backgroundColor: C.error,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 9999,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    elevation: 3,
  },
  mapPinText: {
    color: C.onPrimary,
    fontSize: 12,
    fontFamily: FontFamily.headingBold,
  },
  mapsBtn: {
    backgroundColor: C.primaryContainer,
    borderRadius: 9999,
    paddingVertical: 12,
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    gap: 8,
  },
  mapsBtnText: {
    color: C.primary,
    fontSize: 13,
    fontFamily: FontFamily.headingBold,
  },
  photoHeaderRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginTop: 4,
  },
  changePhotoLink: {
    color: C.primary,
    fontSize: 12,
    fontFamily: FontFamily.headingBold,
  },
  storePhoto: {
    width: "100%",
    height: 170,
    borderRadius: 16,
    backgroundColor: C.surface,
  },
  photoPlaceholder: {
    height: 130,
    borderRadius: 16,
    backgroundColor: C.surface,
    borderWidth: 1,
    borderColor: C.outline,
    justifyContent: "center",
    alignItems: "center",
    gap: 6,
  },
  label: {
    fontSize: 12,
    fontFamily: FontFamily.headingBold,
    color: C.onSurface,
    marginBottom: 2,
  },
  input: {
    backgroundColor: C.surface,
    borderWidth: 1,
    borderColor: C.outline,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 14,
    fontFamily: FontFamily.bodyRegular,
    color: C.onSurface,
  },
  modalActions: {
    flexDirection: "row",
    gap: 10,
    marginTop: 8,
  },
  btnSecondary: {
    flex: 1,
    paddingVertical: 13,
    borderRadius: 9999,
    backgroundColor: C.surface,
    borderWidth: 1,
    borderColor: C.outline,
    alignItems: "center",
  },
  btnSecondaryText: {
    color: C.muted,
    fontFamily: FontFamily.headingBold,
    fontSize: 14,
  },
  btnPrimary: {
    flex: 1,
    paddingVertical: 13,
    borderRadius: 9999,
    backgroundColor: C.primary,
    alignItems: "center",
  },
  btnPrimaryText: {
    color: C.onPrimary,
    fontFamily: FontFamily.headingBold,
    fontSize: 14,
  },
});
