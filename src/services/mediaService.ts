import * as ImageManipulator from "expo-image-manipulator";
import * as ImagePicker from "expo-image-picker";
import { supabase } from "@/lib/supabase";

const MAX_IMAGE_WIDTH = 1280;
const JPEG_QUALITY = 0.7;
const signedUrlCache = new Map<string, { url: string; expiresAt: number }>();

export async function pickCompressedPhoto(useCamera: boolean): Promise<string | null> {
  if (useCamera) {
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) {
      throw new Error("Izin kamera diperlukan untuk memfoto nota.");
    }
  } else {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      throw new Error("Izin galeri diperlukan untuk memilih foto nota.");
    }
  }

  const result = useCamera
    ? await ImagePicker.launchCameraAsync({ mediaTypes: ["images"], quality: 0.8 })
    : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 0.8 });

  if (result.canceled || result.assets.length === 0) {
    return null;
  }

  const original = result.assets[0];
  const manipulated = await ImageManipulator.manipulateAsync(
    original.uri,
    [{ resize: { width: MAX_IMAGE_WIDTH } }],
    { compress: JPEG_QUALITY, format: ImageManipulator.SaveFormat.JPEG }
  );

  return manipulated.uri;
}

/** Berkas yang hilang juga dilaporkan fetch sebagai error jaringan, jadi dibedakan agar tidak dicoba terus. */
async function readLocalPhoto(localUri: string): Promise<ArrayBuffer | Blob> {
  try {
    const response = await fetch(localUri);
    return typeof response.arrayBuffer === "function" ? await response.arrayBuffer() : await response.blob();
  } catch {
    throw Object.assign(new Error("Berkas foto tidak ditemukan di HP."), { status: 410 });
  }
}

export async function uploadPhotoToStorage(
  localUri: string,
  folder: "notes" | "payments" | "returns",
  recordId: string
): Promise<string> {
  const body = await readLocalPhoto(localUri);
  const path = `${folder}/${recordId}.jpg`;

  const { error } = await supabase.storage
    .from("mringin-media")
    .upload(path, body, { contentType: "image/jpeg", upsert: true });

  if (error) {
    const { status } = error as { status?: number };
    throw Object.assign(new Error(error.message), { status });
  }
  signedUrlCache.delete(path);
  return path;
}

export async function getSignedPhotoUrl(
  photoPath: string,
  expiresInSeconds = 3600
): Promise<string | null> {
  if (!photoPath) return null;
  const cached = signedUrlCache.get(photoPath);
  if (cached && cached.expiresAt > Date.now() + 60_000) {
    return cached.url;
  }
  const { data, error } = await supabase.storage
    .from("mringin-media")
    .createSignedUrl(photoPath, expiresInSeconds);

  if (error || !data?.signedUrl) {
    console.warn("Gagal membuat signed URL foto:", error?.message);
    return null;
  }
  signedUrlCache.set(photoPath, {
    url: data.signedUrl,
    expiresAt: Date.now() + expiresInSeconds * 1000,
  });
  return data.signedUrl;
}
