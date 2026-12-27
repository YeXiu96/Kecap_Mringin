import { decode } from "base64-arraybuffer";
import * as ImageManipulator from "expo-image-manipulator";
import * as ImagePicker from "expo-image-picker";
import { supabase } from "@/lib/supabase";

export interface CompressedPhoto {
  uri: string;
  base64: string;
}

const MAX_IMAGE_WIDTH = 1280;
const JPEG_QUALITY = 0.7;
const signedUrlCache = new Map<string, { url: string; expiresAt: number }>();

export async function compressPhotoFromUri(uri: string): Promise<CompressedPhoto | null> {
  const manipulated = await ImageManipulator.manipulateAsync(
    uri,
    [{ resize: { width: MAX_IMAGE_WIDTH } }],
    { compress: JPEG_QUALITY, format: ImageManipulator.SaveFormat.JPEG, base64: true }
  );

  if (!manipulated.base64) return null;
  return { uri: manipulated.uri, base64: manipulated.base64 };
}

export async function pickCompressedPhoto(useCamera: boolean): Promise<CompressedPhoto | null> {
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

  return compressPhotoFromUri(result.assets[0].uri);
}

export async function uploadPhotoToStorage(
  base64: string,
  folder: "notes" | "payments" | "returns" | "stores",
  recordId: string
): Promise<string> {
  const path = `${folder}/${recordId}.jpg`;
  const arrayBuffer = decode(base64);

  const { error } = await supabase.storage
    .from("mringin-media")
    .upload(path, arrayBuffer, { contentType: "image/jpeg", upsert: true });

  if (error) {
    const { status } = error as { status?: number };
    throw Object.assign(new Error(error.message), { status });
  }
  signedUrlCache.delete(path);
  return path;
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      if (typeof reader.result === "string") resolve(reader.result);
      else reject(new Error("Gagal mengonversi foto."));
    };
    reader.onerror = () => reject(new Error("Gagal membaca data foto."));
    reader.readAsDataURL(blob);
  });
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

  if (!error && data?.signedUrl) {
    signedUrlCache.set(photoPath, {
      url: data.signedUrl,
      expiresAt: Date.now() + expiresInSeconds * 1000,
    });
    return data.signedUrl;
  }

  // Fallback: download langsung dengan sesi aktif lalu ubah ke data URL
  const { data: fileBlob, error: dlError } = await supabase.storage
    .from("mringin-media")
    .download(photoPath);

  if (!dlError && fileBlob) {
    try {
      const dataUrl = await blobToDataUrl(fileBlob);
      signedUrlCache.set(photoPath, {
        url: dataUrl,
        expiresAt: Date.now() + 300_000,
      });
      return dataUrl;
    } catch {
      return null;
    }
  }

  console.warn("Gagal memuat foto dari storage:", error?.message || dlError?.message);
  return null;
}
