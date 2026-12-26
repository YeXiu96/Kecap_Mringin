let activeUserId: string | null = null;
const switchListeners = new Set<() => void>();

/** Diisi AuthContext. Dipakai untuk membaca antrean milik akun yang sedang login tanpa memanggil jaringan. */
export function setActiveUserId(userId: string | null): void {
  if (userId === activeUserId) return;
  activeUserId = userId;
  switchListeners.forEach((clear) => clear());
}

export function getActiveUserId(): string | null {
  return activeUserId;
}

/** Service mengosongkan data di memori saat akun berganti, supaya data akun lama tidak tampil di akun baru. */
export function onAccountSwitch(clear: () => void): void {
  switchListeners.add(clear);
}

/** Dipanggil setelah menunggu jaringan: data yang diminta akun sebelumnya tidak boleh dipakai. */
export function assertSameAccount(userId: string | null): void {
  if (userId !== activeUserId) throw new Error("Akun sudah berganti.");
}
