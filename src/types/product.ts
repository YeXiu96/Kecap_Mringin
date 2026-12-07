export type VariantType = "Manis" | "Asin" | "Inggris" | "Pedas";
export interface Product {
  readonly id: string;
  name: string;
  description?: string;
  price: number;
  variant: VariantType;
  inStock: boolean;
  stock: number;
  sizeMl?: number;
}
