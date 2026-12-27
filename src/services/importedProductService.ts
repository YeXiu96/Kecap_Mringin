/**
 * Modul 3 - Pemrograman Asynchronous & External API Call.
 * Mengambil referensi katalog produk KECAP asli (hanya kecap) melalui
 * Open Food Facts Product API v2 (CDN-cached, stabil) lalu memetakannya
 * ke dalam Object bertipe Interface TypeScript.
 */

export interface ImportedKecapProduct {
  code: string;
  title: string;
  brand: string;
  quantityLabel: string;
  sizeMl: number;
  thumbnail: string;
}

interface OpenFoodFactsProductDetail {
  code?: string;
  product_name?: string;
  brands?: string;
  quantity?: string;
  image_front_small_url?: string;
}

interface OpenFoodFactsSingleResponse {
  status?: number;
  code?: string;
  product?: OpenFoodFactsProductDetail;
}

const KECAP_BARCODES = [
  "8999999002503", // Kecap Manis Bango 275ml
  "0711844110021", // Kecap Manis ABC 600ml
  "0711844110618", // Kecap Manis ABC Sweet Soy Sauce
  "0089686420678", // Kecap Manis Indofood 520ml
  "8998866608039", // Kecap Manis Sedaap Wingsfood
  "8857118730969", // Kecap Manis Megachef 500ml
] as const;

function extractSizeMl(quantity?: string, title?: string): number {
  const source = `${quantity ?? ""} ${title ?? ""}`.toLowerCase();
  const match = source.match(/(\d+)\s*ml/);
  if (match) {
    const parsed = Number(match[1]);
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }
  return 275;
}

/**
 * Custom Promise helper menggunakan resolve() dan reject() (Modul 3)
 * untuk memvalidasi satu produk kecap dan memetakannya ke ImportedKecapProduct.
 */
function mapSingleKecap(raw: OpenFoodFactsSingleResponse): Promise<ImportedKecapProduct> {
  return new Promise<ImportedKecapProduct>((resolve, reject) => {
    const p = raw?.product;
    if (raw?.status !== 1 || !p || !p.image_front_small_url) {
      reject(new Error("Data produk kecap tidak lengkap."));
      return;
    }

    const code = raw.code || p.code || "";
    const brand = (p.brands ?? "Kecap").split(",")[0].trim() || "Kecap";
    const rawName = (p.product_name ?? "").trim();
    const title = rawName.toLowerCase().includes("kecap")
      ? rawName
      : `Kecap Manis ${rawName || brand}`;
    const sizeMl = extractSizeMl(p.quantity, title);

    resolve({
      code,
      title,
      brand,
      quantityLabel: p.quantity?.trim() || `${sizeMl} ml`,
      sizeMl,
      thumbnail: p.image_front_small_url,
    });
  });
}

const CACHE_TTL_MS = 30_000;
let cachedKecap: ImportedKecapProduct[] | null = null;
let cachedAt = 0;

/**
 * Custom Async Function untuk fetch katalog produk kecap dari Open Food Facts Product API v2.
 * Menggabungkan fetch(), .then(), resolve(), reject(), dan async/await.
 * Dilengkapi in-memory cache (30 detik) & proteksi rate-limit (HTTP 429) agar aman saat tombol
 * "Muat Ulang" ditekan berulang kali.
 */
export async function fetchImportedKecapProducts(force = false): Promise<ImportedKecapProduct[]> {
  if (!force && cachedKecap && Date.now() - cachedAt < CACHE_TTL_MS) {
    return cachedKecap;
  }

  let rateLimited = false;

  const results = await Promise.allSettled(
    KECAP_BARCODES.map((barcode) =>
      fetch(
        `https://world.openfoodfacts.org/api/v2/product/${barcode}.json?fields=code,product_name,brands,quantity,image_front_small_url`,
        {
          headers: {
            Accept: "application/json",
            "User-Agent": "KecapMringinApp/1.0 (mobile)",
          },
        }
      )
        .then((res) => {
          if (res.status === 429) {
            rateLimited = true;
            throw new Error("HTTP 429");
          }
          if (!res.ok) {
            throw new Error(`HTTP ${res.status}`);
          }
          return res.json() as Promise<OpenFoodFactsSingleResponse>;
        })
        .then((data) => mapSingleKecap(data))
    )
  );

  const loaded = results
    .filter((r): r is PromiseFulfilledResult<ImportedKecapProduct> => r.status === "fulfilled")
    .map((r) => r.value);

  if (loaded.length > 0) {
    cachedKecap = loaded;
    cachedAt = Date.now();
    return loaded;
  }

  // Jika terkena rate-limit saat klik "Muat Ulang" berkali-kali tapi data sebelumnya ada,
  // tetap kembalikan data terakhir agar daftar tidak hilang.
  if (cachedKecap && cachedKecap.length > 0) {
    return cachedKecap;
  }

  if (rateLimited) {
    throw new Error("Server Open Food Facts sedang membatasi permintaan terlalu cepat. Tunggu sebentar lalu coba lagi.");
  }

  throw new Error("Gagal memuat katalog produk kecap. Pastikan koneksi internet aktif.");
}
