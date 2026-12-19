export interface StreetStyleProduct {
  id: string; name: string; slug: string; image: string | null;
  price: number; originalPrice: number; discountPercent: number | null;
}
export interface StreetStyleImage { src: string; alt: string; product: StreetStyleProduct | null; }
export interface StreetStyleFeed { images: StreetStyleImage[]; }
