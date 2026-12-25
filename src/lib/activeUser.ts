let activeUserId: string | null = null;

/** Diisi AuthContext. Dipakai untuk membaca antrean milik akun yang sedang login tanpa memanggil jaringan. */
export function setActiveUserId(userId: string | null): void {
  activeUserId = userId;
}

export function getActiveUserId(): string | null {
  return activeUserId;
}
