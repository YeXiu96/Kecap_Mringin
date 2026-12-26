import React, { useCallback, useState } from "react";
import { Alert, FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from "react-native";
import { BottomSheetTextInput } from "@gorhom/bottom-sheet";
import { useFocusEffect } from "expo-router";
import { AppIcon } from "@/components/app-icon";
import { SwipeActionRow } from "@/components/swipe-action-row";
import { BlueHeader, FormSheetModal, OwnerBottomNav, ScreenFrame, SheetBody } from "@/components/wireframe-shell";
import { FontFamily, formatShortDate, WireframeTheme } from "@/constants/theme";
import {
  createSalesAccountByOwner,
  fetchActiveSalesAccounts,
  getCachedSalesAccounts,
  removeSalesAccount,
  setAccountActiveStatus,
  updateSalesAccountName,
} from "@/services/inventoryService";
import { Profile } from "@/types/domain";

const C = WireframeTheme.colors;

function notify(title: string, msg: string) {
  if (process.env.EXPO_OS === "web" && typeof window !== "undefined") window.alert(`${title}\n\n${msg}`);
  else Alert.alert(title, msg);
}

function confirmAction(title: string, msg: string, onConfirm: () => void) {
  if (process.env.EXPO_OS === "web" && typeof window !== "undefined") {
    if (window.confirm(`${title}\n\n${msg}`)) onConfirm();
  } else {
    Alert.alert(title, msg, [
      { text: "Batal", style: "cancel" },
      { text: "Hapus", style: "destructive", onPress: onConfirm },
    ]);
  }
}

export default function OwnerSalesAccountsScreen() {
  const [accounts, setAccounts] = useState<Profile[]>(() => getCachedSalesAccounts());
  const [refreshing, setRefreshing] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [isAddOpen, setIsAddOpen] = useState(false);
  const [editingAccount, setEditingAccount] = useState<Profile | null>(null);
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [activateImmediately, setActivateImmediately] = useState(true);
  const [saving, setSaving] = useState(false);

  const loadAccounts = useCallback(async (force = false) => {
    try {
      const list = await fetchActiveSalesAccounts({ force });
      setAccounts(list);
    } catch (err: any) {
      console.warn("Gagal memuat akun sales:", err?.message);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void loadAccounts();
    }, [loadAccounts])
  );

  const onRefresh = async () => {
    setRefreshing(true);
    try {
      await loadAccounts(true);
    } finally {
      setRefreshing(false);
    }
  };

  const toggleStatus = async (account: Profile, nextActive: boolean) => {
    setBusyId(account.id);
    try {
      await setAccountActiveStatus(account.id, nextActive);
      setAccounts((prev) =>
        prev.map((a) => (a.id === account.id ? { ...a, isActive: nextActive } : a))
      );
    } catch (err: any) {
      notify("Gagal Memperbarui Akun", err?.message || "Terjadi kesalahan.");
    } finally {
      setBusyId(null);
    }
  };

  const openAddModal = () => {
    setEditingAccount(null);
    setFullName("");
    setEmail("");
    setPassword("");
    setActivateImmediately(true);
    setIsAddOpen(true);
  };

  const openEditModal = (account: Profile) => {
    setEditingAccount(account);
    setFullName(account.fullName);
    setActivateImmediately(account.isActive);
    setIsAddOpen(true);
  };

  const handleSave = async () => {
    if (editingAccount) {
      if (!fullName.trim()) {
        notify("Validasi", "Nama lengkap sales wajib diisi.");
        return;
      }
      setSaving(true);
      try {
        await updateSalesAccountName(editingAccount.id, fullName);
        if (activateImmediately !== editingAccount.isActive) {
          await setAccountActiveStatus(editingAccount.id, activateImmediately);
        }
        setIsAddOpen(false);
        await loadAccounts(true);
      } catch (err: any) {
        notify("Gagal Mengubah Akun", err?.message || "Terjadi kesalahan.");
      } finally {
        setSaving(false);
      }
      return;
    }

    if (!fullName.trim() || !email.trim() || password.length < 6) {
      notify("Validasi", "Nama, email, dan kata sandi (minimal 6 karakter) wajib diisi.");
      return;
    }
    setSaving(true);
    try {
      await createSalesAccountByOwner({
        fullName,
        email,
        password,
        activateImmediately,
      });
      setIsAddOpen(false);
      await loadAccounts(true);
      notify("Berhasil", "Akun sales baru berhasil ditambahkan.");
    } catch (err: any) {
      notify("Gagal Menambah Akun", err?.message || "Terjadi kesalahan.");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = (account: Profile) => {
    confirmAction(
      "Hapus Akun Sales",
      `Hapus akun "${account.fullName}"? Jika sudah memiliki nota, akun akan dinonaktifkan agar riwayat tetap aman.`,
      async () => {
        setBusyId(account.id);
        try {
          const outcome = await removeSalesAccount(account.id);
          await loadAccounts(true);
          notify(
            "Berhasil",
            outcome === "deleted"
              ? "Akun sales berhasil dihapus."
              : "Akun memiliki riwayat nota sehingga dinonaktifkan."
          );
        } catch (err: any) {
          notify("Gagal Menghapus", err?.message || "Terjadi kesalahan.");
        } finally {
          setBusyId(null);
        }
      }
    );
  };

  return (
    <ScreenFrame>
      <BlueHeader
        title="Akun Sales"
        subtitle={`${accounts.filter((a) => a.isActive).length} aktif dari ${accounts.length} sales`}
        showBack
      />
      <SheetBody>
        <FlatList
          data={accounts}
          keyExtractor={(item) => item.id}
          contentContainerStyle={s.listContent}
          contentInsetAdjustmentBehavior="automatic"
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={[C.primary]} />}
          ListHeaderComponent={
            <View style={s.hintBar}>
              <AppIcon name="transfer" size={15} color={C.primary} />
              <Text style={s.hintText}>Geser kartu ke kiri untuk Edit atau Hapus akun</Text>
            </View>
          }
          renderItem={({ item, index }) => (
            <SwipeActionRow
              index={index}
              onEdit={() => openEditModal(item)}
              onDelete={() => handleDelete(item)}
            >
              <View style={s.card}>
                <View
                  style={[
                    s.avatarCircle,
                    { backgroundColor: item.isActive ? C.successBg : C.primaryContainer },
                  ]}
                >
                  <AppIcon
                    name="person"
                    size={21}
                    color={item.isActive ? C.success : C.muted}
                  />
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <View style={s.nameRow}>
                    <Text style={s.name} numberOfLines={1}>
                      {item.fullName}
                    </Text>
                    <View style={[s.statusPill, item.isActive ? s.pillActive : s.pillInactive]}>
                      <Text style={[s.statusPillText, item.isActive ? s.textActive : s.textInactive]}>
                        {item.isActive ? "Aktif" : "Nonaktif"}
                      </Text>
                    </View>
                  </View>
                  <Text style={s.meta}>Terdaftar {formatShortDate(item.createdAt)}</Text>
                </View>
                <Pressable
                  disabled={busyId === item.id}
                  onPress={() => void toggleStatus(item, !item.isActive)}
                  style={[
                    s.actionPill,
                    item.isActive ? s.deactivatePill : s.activatePill,
                    busyId === item.id && { opacity: 0.55 },
                  ]}
                >
                  <Text style={[s.actionPillText, item.isActive ? s.deactivateText : s.activateText]}>
                    {item.isActive ? "Nonaktifkan" : "Aktifkan"}
                  </Text>
                </Pressable>
              </View>
            </SwipeActionRow>
          )}
          ListEmptyComponent={
            <View style={s.emptyBox}>
              <Text style={s.emptyText}>Belum ada akun sales yang mendaftar.</Text>
            </View>
          }
        />

        <View style={s.footerBar}>
          <Pressable onPress={openAddModal} style={s.addAccountBtn}>
            <AppIcon name="plus" size={18} color={C.onPrimary} />
            <Text style={s.addAccountText}>Tambah Akun</Text>
          </Pressable>
        </View>
      </SheetBody>

      <FormSheetModal visible={isAddOpen} onClose={() => setIsAddOpen(false)}>
        <View style={s.modalCard}>
          <Text style={s.modalTitle}>{editingAccount ? "Edit Akun Sales" : "Tambah Akun Sales"}</Text>
          <Text style={s.inputLabel}>Nama Lengkap</Text>
          <BottomSheetTextInput
            style={s.input}
            value={fullName}
            onChangeText={setFullName}
            placeholder="Contoh: Mas Hendra"
          />
          {!editingAccount && (
            <>
              <Text style={s.inputLabel}>Email</Text>
              <BottomSheetTextInput
                style={s.input}
                value={email}
                onChangeText={setEmail}
                placeholder="hendra@mringin.com"
                autoCapitalize="none"
                keyboardType="email-address"
              />
              <Text style={s.inputLabel}>Kata Sandi</Text>
              <BottomSheetTextInput
                style={s.input}
                value={password}
                onChangeText={setPassword}
                placeholder="Minimal 6 karakter"
                secureTextEntry
              />
            </>
          )}
          <Pressable
            onPress={() => setActivateImmediately((v) => !v)}
            style={s.toggleRow}
          >
            <AppIcon
              name={activateImmediately ? "check" : "close"}
              size={18}
              color={activateImmediately ? C.success : C.muted}
            />
            <Text style={s.toggleText}>
              {editingAccount ? "Status akun aktif" : "Langsung aktifkan akun sales ini"}
            </Text>
          </Pressable>

          <View style={s.modalActions}>
            <Pressable onPress={() => setIsAddOpen(false)} style={s.btnSecondary}>
              <Text style={s.btnSecondaryText}>Batal</Text>
            </Pressable>
            <Pressable onPress={() => void handleSave()} disabled={saving} style={s.btnPrimary}>
              <Text style={s.btnPrimaryText}>{saving ? "Menyimpan..." : "Simpan"}</Text>
            </Pressable>
          </View>
        </View>
      </FormSheetModal>
      <OwnerBottomNav active="lainnya" />
    </ScreenFrame>
  );
}

const s = StyleSheet.create({
  listContent: {
    padding: 16,
    gap: 10,
  },
  hintBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: C.primaryContainer,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
    marginBottom: 2,
  },
  hintText: {
    fontSize: 12,
    fontFamily: FontFamily.bodySemiBold,
    color: C.primary,
  },
  card: {
    backgroundColor: C.card,
    borderRadius: 18,
    padding: 14,
    borderWidth: 1,
    borderColor: C.outline,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  avatarCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    justifyContent: "center",
    alignItems: "center",
  },
  nameRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  name: {
    fontSize: 15,
    fontFamily: FontFamily.headingExtraBold,
    color: C.onSurface,
    flexShrink: 1,
  },
  meta: {
    fontSize: 12,
    fontFamily: FontFamily.bodyRegular,
    color: C.muted,
    marginTop: 3,
  },
  statusPill: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 9999,
  },
  pillActive: {
    backgroundColor: C.success,
  },
  pillInactive: {
    backgroundColor: C.surface,
    borderWidth: 1,
    borderColor: C.outline,
  },
  statusPillText: {
    fontSize: 10,
    fontFamily: FontFamily.headingBold,
  },
  textActive: {
    color: C.onPrimary,
  },
  textInactive: {
    color: C.muted,
  },
  actionPill: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 9999,
  },
  deactivatePill: {
    backgroundColor: C.surface,
  },
  activatePill: {
    backgroundColor: C.primaryContainer,
  },
  actionPillText: {
    fontSize: 12,
    fontFamily: FontFamily.headingBold,
  },
  deactivateText: {
    color: C.onSurface,
  },
  activateText: {
    color: C.primary,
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
  footerBar: {
    paddingHorizontal: 16,
    paddingBottom: 14,
    paddingTop: 4,
  },
  addAccountBtn: {
    backgroundColor: C.primary,
    borderRadius: 9999,
    paddingVertical: 14,
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    gap: 8,
  },
  addAccountText: {
    color: C.onPrimary,
    fontSize: 15,
    fontFamily: FontFamily.headingExtraBold,
  },
  modalCard: {
    padding: 20,
    gap: 10,
  },
  modalTitle: {
    fontSize: 18,
    fontFamily: FontFamily.headingExtraBold,
    color: C.onSurface,
    marginBottom: 4,
  },
  inputLabel: {
    fontSize: 12,
    fontFamily: FontFamily.headingBold,
    color: C.muted,
  },
  input: {
    backgroundColor: C.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: C.outline,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 14,
    fontFamily: FontFamily.bodyRegular,
    color: C.onSurface,
  },
  toggleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingVertical: 6,
  },
  toggleText: {
    fontSize: 13,
    fontFamily: FontFamily.bodySemiBold,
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
    borderWidth: 1,
    borderColor: C.outline,
    alignItems: "center",
  },
  btnSecondaryText: {
    color: C.onSurface,
    fontSize: 14,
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
    fontSize: 14,
    fontFamily: FontFamily.headingExtraBold,
  },
});
