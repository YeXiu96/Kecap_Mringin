import * as Sharing from "expo-sharing";
import { showAppAlert, triggerNotification } from "@/utils/haptics";
import * as Haptics from "expo-haptics";

/**
 * Membagikan file lokal (foto bon, berkas PO, dll.) melalui native share sheet.
 */
export async function shareLocalFile(
  uri: string,
  options?: { dialogTitle?: string; mimeType?: string },
): Promise<boolean> {
  try {
    const available = await Sharing.isAvailableAsync();
    if (!available) {
      await triggerNotification(Haptics.NotificationFeedbackType.Warning);
      showAppAlert(
        "Fitur Bagikan Tidak Tersedia",
        "Perangkat atau platform ini (misalnya browser web) tidak mendukung native share sheet.",
      );
      return false;
    }

    await Sharing.shareAsync(uri, {
      dialogTitle: options?.dialogTitle ?? "Bagikan Berkas Kecap Mringin",
      mimeType: options?.mimeType,
    });
    await triggerNotification(Haptics.NotificationFeedbackType.Success);
    return true;
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Gagal membagikan berkas.";
    await triggerNotification(Haptics.NotificationFeedbackType.Error);
    showAppAlert("Gagal Membagikan", message);
    return false;
  }
}
