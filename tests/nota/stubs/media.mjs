const phone = globalThis.__PHONE__;

export async function uploadPhotoToStorage() {
  const { mode, photoMode } = phone.server;
  if (!phone.alive || mode === "hang") return new Promise(() => {});
  if (mode === "offline") throw new Error("Network request failed");
  if (photoMode === "missing") throw Object.assign(new Error("Berkas foto tidak ditemukan di HP."), { status: 410 });
  if (photoMode === "error-500") throw Object.assign(new Error("Internal Server Error"), { status: 500 });
  phone.server.photos = (phone.server.photos ?? 0) + 1;
}
