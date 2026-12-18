export const PRODUCT_IMAGES: Record<string, any> = {
  manis: require("../../assets/images/products/kecap-manis.jpg"),
  asin: require("../../assets/images/products/kecap-asin.jpg"),
  inggris: require("../../assets/images/products/kecap-inggris.jpg"),
  pedas: require("../../assets/images/products/kecap-pedas.jpg"),
  default: require("../../assets/images/products/kecap-manis.jpg"),
};

export const VINTAGE_FACTORY_IMAGE = require("../../assets/images/products/vintage-factory.jpg");
export const MRINGIN_LOGO_IMAGE = require("../../assets/images/logo-mringin.jpg");

export function getProductImage(variantOrName?: string) {
  if (!variantOrName) return PRODUCT_IMAGES.default;
  const lower = variantOrName.toLowerCase().trim();
  if (lower.includes("asin")) return PRODUCT_IMAGES.asin;
  if (lower.includes("inggris")) return PRODUCT_IMAGES.inggris;
  if (lower.includes("pedas")) return PRODUCT_IMAGES.pedas;
  if (lower.includes("manis")) return PRODUCT_IMAGES.manis;
  return PRODUCT_IMAGES[lower] || PRODUCT_IMAGES.default;
}
