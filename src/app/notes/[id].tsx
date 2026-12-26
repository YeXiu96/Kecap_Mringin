import React, { useCallback, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { Image } from "expo-image";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { AppIcon } from "@/components/app-icon";
import { BlueHeader, FormSheetModal, ScreenFrame, SheetBody } from "@/components/wireframe-shell";
import { SyncTag } from "@/components/sync-tag";
import { FontFamily, formatRupiah, formatShortDate, formatShortTime, WireframeTheme } from "@/constants/theme";
import { useAuth } from "@/context/AuthContext";
import {
  calculateRemainingConsignment,
  canAddNotePayment,
  canCancelNote,
} from "@/services/domainRules";
import { getSignedPhotoUrl, pickCompressedPhoto } from "@/services/mediaService";
import {
  fetchNoteDetail,
  getCachedNoteDetail,
  NoteDetail,
  recordConsignmentPayment,
  recordReturn,
  subscribeNotes,
  updateNoteStatusAndType,
  withdrawConsignmentStock,
} from "@/services/noteService";
import { isLocalItem } from "@/services/pendingOperations";
import { cancelNote } from "@/services/settlementService";
import { discardFailedOperations } from "@/services/syncService";
import { NoteItem } from "@/types/domain";

const C = WireframeTheme.colors;

function showMsg(title: string, msg: string) {
  if (process.env.EXPO_OS === "web" && typeof window !== "undefined") window.alert(`${title}\n\n${msg}`);
  else Alert.alert(title, msg);
}

type ModalKind = "payment" | "withdraw" | "return" | "cancel" | "editStatus" | null;

export default function NoteDetailScreen() {
  const { profile } = useAuth();
  const { id } = useLocalSearchParams<{ id: string }>();

  const [detail, setDetail] = useState<NoteDetail | null>(() => (id ? getCachedNoteDetail(id) : null));
  const [loading, setLoading] = useState(() => !(id ? getCachedNoteDetail(id) : null));
  const [modalKind, setModalKind] = useState<ModalKind>(null);
  const [targetItem, setTargetItem] = useState<NoteItem | null>(null);

  const [qtyInput, setQtyInput] = useState("1");
  const [reasonInput, setReasonInput] = useState("");
  const [photoUri, setPhotoUri] = useState<string | null>(null);
  const [signedUrls, setSignedUrls] = useState<Record<string, string>>({});
  const [previewPhotoUrl, setPreviewPhotoUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const loadDetail = useCallback(async (force = false) => {
    if (!id) return;
    try {
      const data = await fetchNoteDetail(id, { force });
      setDetail(data);
      const paths = new Set<string>();
      if (data.note.photoPath) paths.add(data.note.photoPath);
      data.payments.forEach((p) => {
        if (p.photoPath) paths.add(p.photoPath);
      });
      data.returns.forEach((r) => {
        if (r.photoPath) paths.add(r.photoPath);
      });
      if (paths.size > 0) {
        const entries = await Promise.all(
          [...paths].map(async (p) => [p, await getSignedPhotoUrl(p)] as const)
        );
        const resolved: Record<string, string> = {};
        for (const [p, url] of entries) {
          if (url) resolved[p] = url;
        }
        setSignedUrls(resolved);
      }
    } catch (err: any) {
      console.warn("Gagal memuat detail nota:", err?.message);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useFocusEffect(
    useCallback(() => {
      void loadDetail();
      return subscribeNotes(() => void loadDetail());
    }, [loadDetail])
  );

  const openModal = (kind: ModalKind, item?: NoteItem) => {
    setModalKind(kind);
    setTargetItem(item ?? detail?.items[0] ?? null);
    setQtyInput("1");
    setReasonInput("");
    setPhotoUri(null);
  };

  const handlePickPhoto = async (useCamera: boolean) => {
    try {
      const uri = await pickCompressedPhoto(useCamera);
      if (uri) setPhotoUri(uri);
    } catch (err: any) {
      showMsg("Foto", err?.message || "Gagal mengambil foto.");
    }
  };

  const handleConfirmModal = async () => {
    if (!detail || !profile) return;
    setBusy(true);
    try {
      if (modalKind === "cancel") {
        if (!reasonInput.trim()) {
          showMsg("Validasi", "Alasan pembatalan wajib diisi.");
          return;
        }
        await cancelNote(detail.note.id, reasonInput.trim());
        setModalKind(null);
        await loadDetail(true);
        showMsg("Nota Dibatalkan", "Status nota diperbarui menjadi Batal.");
        return;
      }

      if (modalKind === "editStatus") {
        setModalKind(null);
        return;
      }

      if (!targetItem) return;
      const qty = Number(qtyInput);
      if (!qty || qty <= 0) {
        showMsg("Validasi", "Jumlah botol harus lebih dari 0.");
        return;
      }

      if (modalKind === "payment") {
        const res = await recordConsignmentPayment({
          noteId: detail.note.id,
          noteItemId: targetItem.id,
          qtyPaid: qty,
          localPhotoUri: photoUri ?? undefined,
          salesId: profile.id,
        });
        setModalKind(null);
        await loadDetail();
        showMsg(
          res.queued ? "Tersimpan di HP" : "Penjualan Tercatat",
          res.queued
            ? "Pembayaran sudah dihitung di nota dan akan dikirim otomatis saat ada sinyal. Tidak perlu input ulang."
            : "Pembayaran berhasil dicatat. Nota berubah Putih dengan pembaruan sisa."
        );
      } else if (modalKind === "withdraw") {
        const res = await withdrawConsignmentStock({
          noteId: detail.note.id,
          noteItemId: targetItem.id,
          qty,
          salesId: profile.id,
        });
        setModalKind(null);
        await loadDetail();
        showMsg(res.queued ? "Tersimpan di HP" : "Berhasil", `${qty} botol ditarik ke stok layak sales.`);
      } else if (modalKind === "return") {
        if (!reasonInput.trim()) {
          showMsg("Validasi", "Alasan retur wajib diisi.");
          return;
        }
        const res = await recordReturn({
          noteId: detail.note.id,
          noteItemId: targetItem.id,
          qty,
          reason: reasonInput.trim(),
          localPhotoUri: photoUri ?? undefined,
          salesId: profile.id,
        });
        setModalKind(null);
        await loadDetail();
        showMsg(res.queued ? "Tersimpan di HP" : "Retur Tercatat", "Retur barang cacat berhasil disimpan.");
      }
    } catch (err: any) {
      showMsg("Gagal", err?.message || "Terjadi kesalahan.");
    } finally {
      setBusy(false);
    }
  };

  if (loading || !detail) {
    return (
      <ScreenFrame>
        <BlueHeader title="Detail Nota" showBack />
        <SheetBody>
          <View style={s.center}>
            {loading ? <ActivityIndicator size="large" color={C.primary} /> : null}
            <Text style={s.meta}>
              {loading ? "Memuat detail nota..." : "Detail nota ini belum tersimpan di HP. Buka lagi saat ada sinyal."}
            </Text>
          </View>
        </SheetBody>
      </ScreenFrame>
    );
  }

  const { note, items, payments, returns } = detail;
  const isCancelled = note.lifecycleStatus === "CANCELLED";
  const isRed = note.colorStatus === "RED" && !isCancelled;
  const totalInitial = items.reduce((sum, it) => sum + it.qtyInitial, 0);
  const totalPaid = items.reduce((sum, it) => sum + it.qtyPaid, 0);
  const totalRemaining = items.reduce((sum, it) => sum + calculateRemainingConsignment(it), 0);
  const totalInitialValue = items.reduce((sum, it) => sum + it.qtyInitial * it.storePriceSnapshot, 0);
  const totalPaidValue = items.reduce((sum, it) => sum + it.qtyPaid * it.storePriceSnapshot, 0);
  const totalRemValue = items.reduce(
    (sum, it) => sum + calculateRemainingConsignment(it) * it.storePriceSnapshot,
    0
  );

  const canPay = canAddNotePayment(profile, note) && totalRemaining > 0;
  const hasPaymentsOrSettlement = payments.length > 0;
  const canCancel = !note.syncState && canCancelNote(profile, note, hasPaymentsOrSettlement);
  const canEditNote =
    Boolean(profile?.isActive) &&
    (profile?.role === "owner" || profile?.id === note.creatorSalesId);

  const handleChangeStatus = async (
    nextType: "CONSIGNMENT" | "UPFRONT",
    nextColor: "RED" | "WHITE",
    nextLifecycle: "ACTIVE" | "COMPLETED"
  ) => {
    setBusy(true);
    try {
      await updateNoteStatusAndType({
        noteId: note.id,
        noteType: nextType,
        colorStatus: nextColor,
        lifecycleStatus: nextLifecycle,
      });
      setModalKind(null);
      await loadDetail(true);
      showMsg("Berhasil", `Status nota diubah menjadi ${nextColor === "RED" ? "Nota Merah" : "Nota Putih"}.`);
    } catch (err: any) {
      showMsg("Gagal Mengubah Nota", err?.message || "Terjadi kesalahan.");
    } finally {
      setBusy(false);
    }
  };
  const isUnsentNote = items.some(isLocalItem);

  const handleDiscardFailed = async () => {
    if (!profile) return;
    await discardFailedOperations(profile.id, note.id);
    if (isUnsentNote) router.replace("/notes");
    else await loadDetail();
  };

  return (
    <ScreenFrame>
      <BlueHeader
        title={isCancelled ? "Nota Dibatalkan" : isRed ? "Detail Nota" : "Detail Nota Putih"}
        subtitle={`${note.noteType === "UPFRONT" ? "Bayar di Awal" : "Titip Jual"} • ${formatShortDate(note.createdAt)}`}
        showBack
      />
      <SheetBody>
        <ScrollView
          contentContainerStyle={s.content}
          contentInsetAdjustmentBehavior="automatic"
          showsVerticalScrollIndicator={false}
        >
          {/* Hero Biru sesuai wireframes/Sales/detail_nota_merah & detail_nota_putih */}
          <View style={s.heroBlueCard}>
            <View style={s.rowBetween}>
              <View style={{ flex: 1 }}>
                <View style={s.heroTagRow}>
                  <Text style={s.heroLabel}>
                    {isCancelled ? "Dibatalkan" : isRed ? "Nilai titipan" : "Sudah Dibayar"}
                  </Text>
                  <View
                    style={[
                      s.heroBadge,
                      isCancelled
                        ? { backgroundColor: C.muted }
                        : isRed
                          ? { backgroundColor: C.error }
                          : { backgroundColor: C.card },
                    ]}
                  >
                    <Text
                      style={[
                        s.heroBadgeText,
                        isCancelled || isRed ? { color: C.onPrimary } : { color: C.onSurface },
                      ]}
                    >
                      {isCancelled ? "Batal" : isRed ? "Nota Merah" : "Nota Putih"}
                    </Text>
                  </View>
                </View>
                <Text style={s.heroValue}>
                  {formatRupiah(isRed ? totalRemValue : totalPaidValue)}
                </Text>
                <Text style={s.heroSub}>
                  {totalInitial} botol • {totalPaid} laku • {totalRemaining} sisa
                </Text>
              </View>
              <View style={s.heroBottleTile}>
                <AppIcon name="bottle" size={26} color={C.primary} />
              </View>
            </View>
          </View>

          {note.syncState ? (
            <View style={s.card}>
              <SyncTag state={note.syncState} />
              {note.syncState === "failed" ? (
                <>
                  <Text style={{ color: C.error, fontSize: 12, fontFamily: FontFamily.bodySemiBold }}>
                    Ditolak server: {note.syncError ?? "alasan tidak diketahui"}
                  </Text>
                  <Pressable onPress={() => void handleDiscardFailed()} style={s.actDanger}>
                    <Text style={s.actDangerText}>
                      {isUnsentNote ? "Hapus nota ini dari HP" : "Hapus catatan yang ditolak"}
                    </Text>
                  </Pressable>
                </>
              ) : isUnsentNote ? (
                <Text style={s.meta}>
                  Pembayaran, penarikan, dan retur bisa dicatat setelah nota ini terkirim.
                </Text>
              ) : null}
            </View>
          ) : null}

          {note.cancelReason ? (
            <View style={s.cancelNotice}>
              <Text style={s.cancelNoticeText}>Alasan batal: {note.cancelReason}</Text>
            </View>
          ) : null}

          {/* 2-Kolom Lunas & Sisa sesuai wireframe */}
          <View style={s.twoColRow}>
            <View style={s.statTile}>
              <View style={s.rowBetween}>
                <View style={[s.smallIcon, { backgroundColor: C.successBg }]}>
                  <AppIcon name="check" size={16} color={C.success} />
                </View>
                <Text style={[s.tileBadge, { color: C.success }]}>Lunas</Text>
              </View>
              <Text style={s.tileBigNum}>{totalPaid} botol</Text>
              <Text style={s.meta}>Botol Putih</Text>
            </View>

            <View style={s.statTile}>
              <View style={s.rowBetween}>
                <View style={[s.smallIcon, { backgroundColor: C.errorBg }]}>
                  <AppIcon name="history" size={16} color={C.error} />
                </View>
                <Text style={[s.tileBadge, { color: C.error }]}>Sisa</Text>
              </View>
              <Text style={[s.tileBigNum, totalRemaining > 0 && { color: C.error }]}>
                {totalRemaining} botol
              </Text>
              <Text style={s.meta}>Sisa di Toko</Text>
            </View>
          </View>

          {/* Kartu Foto Nota Fisik */}
          {note.photoPath && signedUrls[note.photoPath] ? (
            <Pressable
              onPress={() => setPreviewPhotoUrl(signedUrls[note.photoPath!])}
              style={s.photoCard}
            >
              <Image source={{ uri: signedUrls[note.photoPath] }} style={s.photoThumb} contentFit="cover" />
              <View style={{ flex: 1 }}>
                <Text style={s.itemName}>Foto nota fisik tersimpan</Text>
                <Text style={s.meta}>Ketuk untuk memperbesar</Text>
              </View>
              <View style={[s.smallIcon, { backgroundColor: C.primaryContainer }]}>
                <AppIcon name="eye" size={16} color={C.primary} />
              </View>
            </Pressable>
          ) : null}

          {/* Rincian Produk & Harga */}
          <View style={s.card}>
            <View style={s.cardHeaderRow}>
              <View style={[s.smallIcon, { backgroundColor: C.primaryContainer }]}>
                <AppIcon name="wallet" size={16} color={C.primary} />
              </View>
              <Text style={s.sectionTitle}>Rincian Produk &amp; Harga</Text>
            </View>

            {items.map((item) => {
              const rem = calculateRemainingConsignment(item);
              const canEditNote =
    Boolean(profile?.isActive) &&
    (profile?.role === "owner" || profile?.id === note.creatorSalesId);

  const handleChangeStatus = async (
    nextType: "CONSIGNMENT" | "UPFRONT",
    nextColor: "RED" | "WHITE",
    nextLifecycle: "ACTIVE" | "COMPLETED"
  ) => {
    setBusy(true);
    try {
      await updateNoteStatusAndType({
        noteId: note.id,
        noteType: nextType,
        colorStatus: nextColor,
        lifecycleStatus: nextLifecycle,
      });
      setModalKind(null);
      await loadDetail(true);
      showMsg("Berhasil", `Status nota diubah menjadi ${nextColor === "RED" ? "Nota Merah" : "Nota Putih"}.`);
    } catch (err: any) {
      showMsg("Gagal Mengubah Nota", err?.message || "Terjadi kesalahan.");
    } finally {
      setBusy(false);
    }
  };

  return (
                <View key={item.id} style={s.itemBox}>
                  <View style={s.rowBetween}>
                    <Text style={s.itemName}>{item.productNameSnapshot}</Text>
                    <Text style={s.itemPrice}>{formatRupiah(item.storePriceSnapshot)}/btl</Text>
                  </View>
                  <Text style={s.meta}>
                    Awal: {item.qtyInitial} • Dibayar: {item.qtyPaid} • Ditarik: {item.qtyWithdrawn} • Rusak: {item.qtyDamaged}
                    {note.noteType === "CONSIGNMENT" && rem > 0 ? (
                      <Text style={{ color: C.error, fontFamily: FontFamily.bodyBold }}> • Sisa: {rem}</Text>
                    ) : null}
                  </Text>

                  {!isCancelled && !isUnsentNote && (
                    <View style={s.itemActions}>
                      {canPay && rem > 0 && (
                        <Pressable onPress={() => openModal("payment", item)} style={s.actPrimary}>
                          <Text style={s.actPrimaryText}>Catat Penjualan</Text>
                        </Pressable>
                      )}
                      {canPay && rem > 0 && (
                        <Pressable onPress={() => openModal("withdraw", item)} style={s.actSecondary}>
                          <Text style={s.actSecondaryText}>Tarik Sisa</Text>
                        </Pressable>
                      )}
                      <Pressable onPress={() => openModal("return", item)} style={s.actDanger}>
                        <Text style={s.actDangerText}>Retur Barang</Text>
                      </Pressable>
                    </View>
                  )}
                </View>
              );
            })}

            <View style={s.priceDivider} />
            <View style={s.rowBetween}>
              <Text style={s.meta}>Total awal ({totalInitial} botol)</Text>
              <Text style={s.itemPrice}>{formatRupiah(totalInitialValue)}</Text>
            </View>
            <View style={s.rowBetween}>
              <Text style={s.meta}>Uang dibayar toko</Text>
              <Text style={[s.itemPrice, { color: C.success }]}>{formatRupiah(totalPaidValue)}</Text>
            </View>
            <View style={s.rowBetween}>
              <Text style={s.itemName}>Nilai titipan ({totalRemaining} sisa)</Text>
              <Text style={[s.itemPrice, { color: totalRemaining > 0 ? C.error : C.success }]}>
                {formatRupiah(totalRemValue)}
              </Text>
            </View>
          </View>

          {/* Riwayat Pembayaran */}
          <View style={s.card}>
            <Text style={s.sectionTitle}>Riwayat Pembayaran ({payments.length})</Text>
            {payments.length === 0 ? (
              <Text style={s.meta}>Belum ada pembayaran tercatat.</Text>
            ) : (
              payments.map((p) => (
                <View key={p.id} style={s.historyRow}>
                  <View style={[s.smallIcon, { backgroundColor: C.successBg }]}>
                    <AppIcon name="history" size={16} color={C.success} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={s.itemName}>
                      {formatShortDate(p.paidAt)} • {p.qtyPaid} botol laku
                    </Text>
                    <SyncTag state={p.syncState} />
                    <Text style={s.meta}>
                      {formatShortTime(p.paidAt)} • {p.settlementId ? "Sudah disetor" : "Belum disetor"}
                    </Text>
                    {p.photoPath && signedUrls[p.photoPath] ? (
                      <Pressable onPress={() => setPreviewPhotoUrl(signedUrls[p.photoPath!])}>
                        <Text style={s.photoLink}>Lihat foto nota putih</Text>
                      </Pressable>
                    ) : null}
                  </View>
                  <Text style={[s.itemPrice, { color: C.success }]}>{formatRupiah(p.amountReceived)}</Text>
                </View>
              ))
            )}
          </View>

          {/* Riwayat Retur */}
          {returns.length > 0 && (
            <View style={s.card}>
              <Text style={s.sectionTitle}>Riwayat Retur ({returns.length})</Text>
              {returns.map((r) => (
                <View key={r.id} style={s.historyRow}>
                  <View style={[s.smallIcon, { backgroundColor: C.errorBg }]}>
                    <AppIcon name="warning" size={16} color={C.error} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={s.itemName}>
                      {r.qty} botol • {r.resolution === "REPLACE_GOOD" ? "Ganti Baru" : "Kerugian Produksi"}
                    </Text>
                    <Text style={s.meta}>{r.reason}</Text>
                    <SyncTag state={r.syncState} />
                    {r.photoPath && signedUrls[r.photoPath] ? (
                      <Pressable onPress={() => setPreviewPhotoUrl(signedUrls[r.photoPath!])}>
                        <Text style={s.photoLink}>Lihat foto barang retur</Text>
                      </Pressable>
                    ) : null}
                  </View>
                </View>
              ))}
            </View>
          )}

          {canEditNote && !isUnsentNote && (
            <Pressable onPress={() => openModal("editStatus")} style={s.actSecondary}>
              <Text style={s.actSecondaryText}>Ubah Status / Jadikan Merah</Text>
            </Pressable>
          )}

          {canCancel ? (
            <Pressable onPress={() => openModal("cancel")} style={s.cancelNoteBtn}>
              <Text style={s.cancelNoteText}>Batalkan Nota</Text>
            </Pressable>
          ) : !isCancelled && hasPaymentsOrSettlement ? (
            <Text style={s.lockedNoteHint}>
              Nota tidak dapat dibatalkan oleh sales karena sudah ada pembayaran.
            </Text>
          ) : null}
        </ScrollView>
      </SheetBody>

      <FormSheetModal visible={Boolean(modalKind)} onClose={() => setModalKind(null)}>
        <View style={s.modalCard}>
          <Text style={s.modalTitle}>
            {modalKind === "payment"
              ? "Catat Penjualan Titip Jual"
              : modalKind === "withdraw"
                ? "Tarik Sisa Titipan"
                : modalKind === "return"
                  ? "Catat Retur Barang Cacat"
                  : modalKind === "editStatus"
                    ? "Ubah Status / Warna Nota"
                    : "Batalkan Nota"}
          </Text>

          {modalKind === "editStatus" && (
            <View style={{ gap: 10 }}>
              <Text style={s.meta}>Pilih jenis nota yang diinginkan:</Text>
              <Pressable
                disabled={busy}
                onPress={() => void handleChangeStatus("CONSIGNMENT", "RED", "ACTIVE")}
                style={[s.actDanger, { paddingVertical: 13 }]}
              >
                <Text style={s.actDangerText}>Nota Merah (Titip Jual)</Text>
              </Pressable>
              <Pressable
                disabled={busy}
                onPress={() => void handleChangeStatus(note.noteType, "WHITE", "COMPLETED")}
                style={[s.actPrimary, { paddingVertical: 13 }]}
              >
                <Text style={s.actPrimaryText}>Nota Putih (Lunas / Sudah Dibayar)</Text>
              </Pressable>
            </View>
          )}

          {modalKind !== "cancel" && modalKind !== "editStatus" && targetItem && (
            <>
              <Text style={s.meta}>
                Produk: {targetItem.productNameSnapshot} (sisa {calculateRemainingConsignment(targetItem)} btl)
              </Text>
              <Text style={s.label}>Jumlah Botol</Text>
              <TextInput
                style={s.input}
                value={qtyInput}
                onChangeText={setQtyInput}
                keyboardType="numeric"
              />
            </>
          )}

          {(modalKind === "return" || modalKind === "cancel") && (
            <>
              <Text style={s.label}>Alasan (Wajib)</Text>
              <TextInput
                style={s.input}
                value={reasonInput}
                onChangeText={setReasonInput}
                placeholder={modalKind === "return" ? "Botol pecah / kedaluwarsa" : "Alasan pembatalan nota"}
              />
            </>
          )}

          {(modalKind === "payment" || modalKind === "return") && (
            <View style={{ gap: 8 }}>
              <Text style={s.label}>
                {modalKind === "payment" ? "Foto Nota Putih" : "Foto Barang Retur"}
              </Text>
              <View style={{ flexDirection: "row", gap: 8 }}>
                <Pressable onPress={() => void handlePickPhoto(true)} style={s.photoBtn}>
                  <AppIcon name="camera" size={16} color={C.primary} />
                  <Text style={s.photoBtnText}>Kamera</Text>
                </Pressable>
                <Pressable onPress={() => void handlePickPhoto(false)} style={s.photoBtn}>
                  <AppIcon name="photo" size={16} color={C.primary} />
                  <Text style={s.photoBtnText}>Galeri</Text>
                </Pressable>
              </View>
              {photoUri ? <Image source={{ uri: photoUri }} style={s.preview} contentFit="cover" /> : null}
            </View>
          )}

          <View style={s.modalActions}>
            <Pressable onPress={() => setModalKind(null)} style={s.btnSecondary}>
              <Text style={s.btnSecondaryText}>Tutup</Text>
            </Pressable>
            <Pressable onPress={() => void handleConfirmModal()} disabled={busy} style={s.btnPrimary}>
              <Text style={s.btnPrimaryText}>{busy ? "Menyimpan..." : "Simpan"}</Text>
            </Pressable>
          </View>
        </View>
      </FormSheetModal>

      <FormSheetModal visible={Boolean(previewPhotoUrl)} onClose={() => setPreviewPhotoUrl(null)}>
        <View style={s.modalCard}>
          <Text style={s.modalTitle}>Bukti Foto</Text>
          {previewPhotoUrl ? (
            <Image source={{ uri: previewPhotoUrl }} style={s.fullPreview} contentFit="contain" />
          ) : null}
          <Pressable onPress={() => setPreviewPhotoUrl(null)} style={s.btnSecondary}>
            <Text style={s.btnSecondaryText}>Tutup</Text>
          </Pressable>
        </View>
      </FormSheetModal>
    </ScreenFrame>
  );
}

const s = StyleSheet.create({
  center: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    gap: 10,
  },
  content: {
    padding: 16,
    paddingBottom: 36,
    gap: 12,
  },
  heroBlueCard: {
    backgroundColor: C.primary,
    borderRadius: 20,
    padding: 18,
  },
  heroTagRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  heroLabel: {
    color: "rgba(255,255,255,0.85)",
    fontSize: 13,
    fontFamily: FontFamily.bodyMedium,
  },
  heroBadge: {
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 9999,
  },
  heroBadgeText: {
    fontSize: 11,
    fontFamily: FontFamily.headingBold,
  },
  heroValue: {
    color: C.onPrimary,
    fontSize: 28,
    fontFamily: FontFamily.headingExtraBold,
    fontVariant: ["tabular-nums"],
    marginTop: 4,
  },
  heroSub: {
    color: "rgba(255,255,255,0.8)",
    fontSize: 12,
    fontFamily: FontFamily.bodyRegular,
    marginTop: 2,
  },
  heroBottleTile: {
    width: 56,
    height: 56,
    borderRadius: 16,
    backgroundColor: C.primaryContainer,
    justifyContent: "center",
    alignItems: "center",
  },
  cancelNotice: {
    backgroundColor: C.errorBg,
    borderRadius: 14,
    padding: 12,
  },
  cancelNoticeText: {
    color: C.error,
    fontSize: 12,
    fontFamily: FontFamily.bodySemiBold,
  },
  twoColRow: {
    flexDirection: "row",
    gap: 10,
  },
  statTile: {
    flex: 1,
    backgroundColor: C.card,
    borderRadius: 18,
    padding: 14,
    borderWidth: 1,
    borderColor: C.outline,
    gap: 6,
  },
  smallIcon: {
    width: 34,
    height: 34,
    borderRadius: 17,
    justifyContent: "center",
    alignItems: "center",
  },
  tileBadge: {
    fontSize: 12,
    fontFamily: FontFamily.headingBold,
  },
  tileBigNum: {
    fontSize: 18,
    fontFamily: FontFamily.headingExtraBold,
    color: C.onSurface,
    fontVariant: ["tabular-nums"],
  },
  photoCard: {
    backgroundColor: C.card,
    borderRadius: 18,
    padding: 12,
    borderWidth: 1,
    borderColor: C.outline,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  photoThumb: {
    width: 44,
    height: 44,
    borderRadius: 10,
    backgroundColor: C.outline,
  },
  card: {
    backgroundColor: C.card,
    borderRadius: 18,
    padding: 15,
    borderWidth: 1,
    borderColor: C.outline,
    gap: 10,
  },
  cardHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  rowBetween: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 8,
  },
  sectionTitle: {
    fontSize: 15,
    fontFamily: FontFamily.headingExtraBold,
    color: C.onSurface,
  },
  itemBox: {
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: C.divider,
    gap: 6,
  },
  itemName: {
    fontSize: 14,
    fontFamily: FontFamily.headingBold,
    color: C.onSurface,
  },
  itemPrice: {
    fontSize: 13,
    fontFamily: FontFamily.headingBold,
    color: C.onSurface,
    fontVariant: ["tabular-nums"],
  },
  meta: {
    fontSize: 12,
    fontFamily: FontFamily.bodyRegular,
    color: C.muted,
    fontVariant: ["tabular-nums"],
  },
  itemActions: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginTop: 4,
  },
  actPrimary: {
    backgroundColor: C.primary,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 9999,
  },
  actPrimaryText: {
    color: C.onPrimary,
    fontSize: 12,
    fontFamily: FontFamily.headingBold,
  },
  actSecondary: {
    backgroundColor: C.primaryContainer,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 9999,
  },
  actSecondaryText: {
    color: C.primary,
    fontSize: 12,
    fontFamily: FontFamily.headingBold,
  },
  actDanger: {
    backgroundColor: C.errorBg,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 9999,
  },
  actDangerText: {
    color: C.error,
    fontSize: 12,
    fontFamily: FontFamily.headingBold,
  },
  priceDivider: {
    height: 1,
    backgroundColor: C.divider,
    marginVertical: 2,
  },
  historyRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: C.divider,
  },
  photoLink: {
    fontSize: 12,
    fontFamily: FontFamily.headingBold,
    color: C.primary,
    marginTop: 3,
  },
  cancelNoteBtn: {
    backgroundColor: C.errorBg,
    borderWidth: 1,
    borderColor: C.error,
    borderRadius: 9999,
    paddingVertical: 14,
    alignItems: "center",
  },
  cancelNoteText: {
    color: C.error,
    fontSize: 14,
    fontFamily: FontFamily.headingBold,
  },
  lockedNoteHint: {
    textAlign: "center",
    fontSize: 12,
    fontFamily: FontFamily.bodyRegular,
    color: C.muted,
    paddingHorizontal: 16,
  },
  modalCard: {
    width: "100%",
    maxWidth: 480,
    backgroundColor: C.card,
    padding: 20,
    gap: 10,
  },
  modalTitle: {
    fontSize: 17,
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
  photoBtn: {
    flex: 1,
    flexDirection: "row",
    gap: 6,
    backgroundColor: C.primaryContainer,
    paddingVertical: 10,
    borderRadius: 9999,
    alignItems: "center",
    justifyContent: "center",
  },
  photoBtnText: {
    color: C.primary,
    fontFamily: FontFamily.headingBold,
    fontSize: 13,
  },
  preview: {
    width: "100%",
    height: 140,
    borderRadius: 12,
  },
  fullPreview: {
    width: "100%",
    height: 360,
    borderRadius: 14,
    backgroundColor: C.surface,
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
