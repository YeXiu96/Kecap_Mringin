import React, { useCallback, useDeferredValue, useMemo, useState } from "react";
import {
  Alert,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { router, useFocusEffect } from "expo-router";
import { BottomSheetTextInput } from "@gorhom/bottom-sheet";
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
} from "@/services/inventoryService";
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
  const [saving, setSaving] = useState(false);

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
    setIsModalOpen(true);
  };

  const openEditModal = (store: Store) => {
    setEditingStore(store);
    setName(store.name);
    setAddress(store.address);
    setPhone(store.phone);
    setIsModalOpen(true);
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
        });
      } else {
        await createStore({
          name: name.trim(),
          address: address.trim(),
          phone: phone.trim(),
          createdBy: profile.id,
        });
      }
      setName("");
      setAddress("");
      setPhone("");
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
        actions={[{ icon: "plus", label: "Tambah Toko", onPress: openAddModal }]}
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
                onPress={() => router.push({ pathname: "/notes/create", params: { storeId: item.id } })}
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

      <FormSheetModal visible={isModalOpen} onClose={() => setIsModalOpen(false)}>
        <View style={s.modalCard}>
          <Text style={s.modalTitle}>{editingStore ? "Edit Data Toko" : "Tambah Toko Baru"}</Text>
          <Text style={s.label}>Nama Toko</Text>
          <BottomSheetTextInput style={s.input} value={name} onChangeText={setName} placeholder="Contoh: Toko Bu Sari" />
          <Text style={s.label}>Alamat</Text>
          <BottomSheetTextInput style={s.input} value={address} onChangeText={setAddress} placeholder="Jl. Merdeka No. 12" />
          <Text style={s.label}>No. HP / WhatsApp</Text>
          <BottomSheetTextInput style={s.input} value={phone} onChangeText={setPhone} placeholder="0812-xxxx-xxxx" keyboardType="phone-pad" />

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
  addStoreBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: C.primary,
    borderRadius: 9999,
    paddingVertical: 14,
    marginTop: 4,
  },
  addStoreBtnText: {
    color: C.onPrimary,
    fontSize: 14,
    fontFamily: FontFamily.headingBold,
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
    textAlign: "center",
  },
  modalCard: {
    width: "100%",
    maxWidth: 480,
    backgroundColor: C.card,
    padding: 20,
    gap: 10,
  },
  modalTitle: {
    fontSize: 18,
    fontFamily: FontFamily.headingExtraBold,
    color: C.onSurface,
  },
  label: {
    fontSize: 12,
    fontFamily: FontFamily.headingBold,
    color: C.onSurface,
  },
  input: {
    backgroundColor: C.surface,
    borderWidth: 1,
    borderColor: C.outline,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 11,
    fontSize: 14,
    fontFamily: FontFamily.bodyRegular,
    color: C.onSurface,
  },
  modalActions: {
    flexDirection: "row",
    gap: 10,
    marginTop: 10,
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
  },
});
