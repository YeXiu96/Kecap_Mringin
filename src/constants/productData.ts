import { Product } from "@/types/product";

export const productData: Product[] = [
  {
    id: "1",
    name: "Kecap Mringin Manis",
    description: "Kelezatan manis yang pas untuk semua masakan.",
    price: 15000,
    variant: "Manis",
    inStock: true,
    stock: 5,
    sizeMl: 250,
  },
  {
    id: "2",
    name: "Kecap Mringin Asin",
    description: "Gurih umami seimbang untuk masakan lezat.",
    price: 14000,
    variant: "Asin",
    inStock: true,
    stock: 3,
    sizeMl: 250,
  },
  {
    id: "3",
    name: "Kecap Inggris Mringin",
    description: "Aroma khas Inggris dengan rasa yang kuat.",
    price: 20000,
    variant: "Inggris",
    inStock: false,
    stock: 0,
    sizeMl: 300,
  },
  {
    id: "4",
    name: "Kecap Mringin Pedas",
    description: "Kombinasi manis gurih dengan sensasi pedas mantap.",
    price: 16000,
    variant: "Pedas",
    inStock: true,
    stock: 4,
    sizeMl: 250,
  },
];
