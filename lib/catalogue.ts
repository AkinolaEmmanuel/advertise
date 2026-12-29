import type { Category, Product, ProductBadge, ProductOption, SelectedOptions } from "./types";
import { generateSlug } from "./utils";

/** All photos for a product, cover first. Older products only have image_url. */
export function productImages(product: Pick<Product, "image_url" | "images">): string[] {
  const list = (product.images ?? []).filter(Boolean);
  if (list.length) return list;
  return product.image_url ? [product.image_url] : [];
}

export function productOptions(product: Pick<Product, "options">): ProductOption[] {
  return Array.isArray(product.options)
    ? product.options.filter((o) => o?.name && Array.isArray(o.values) && o.values.length)
    : [];
}

/**
 * Unit price for a product with the given choices, or an error when a required
 * choice is missing / not one of the product's values. Shared by cart and server.
 */
export function priceWithOptions(
  product: Pick<Product, "price" | "options">,
  selected: SelectedOptions = {}
): { ok: true; price: number } | { ok: false; error: string } {
  let price = Number(product.price) || 0;
  for (const option of productOptions(product)) {
    const choice = selected[option.name];
    if (!choice) return { ok: false, error: `Please choose a ${option.name.toLowerCase()}` };
    const value = option.values.find((v) => v.label === choice);
    if (!value) return { ok: false, error: `"${choice}" isn't available for ${option.name}` };
    price += Number(value.price_delta) || 0;
  }
  return { ok: true, price: Math.max(0, Math.round(price * 100) / 100) };
}

export function cartKey(productId: string, selected: SelectedOptions = {}): string {
  const parts = Object.keys(selected)
    .sort()
    .map((k) => `${k}=${selected[k]}`);
  return parts.length ? `${productId}|${parts.join("|")}` : productId;
}

/** "Size: XL, Colour: Navy" */
export function describeOptions(selected: SelectedOptions = {}): string {
  return Object.entries(selected)
    .map(([k, v]) => `${k}: ${v}`)
    .join(", ");
}

export function isOutOfStock(product: Pick<Product, "quantity" | "made_to_order">): boolean {
  return !product.made_to_order && product.quantity >= 0 && product.quantity === 0;
}

export function isOnSale(product: Pick<Product, "price" | "compare_at_price">): boolean {
  return Number(product.compare_at_price) > Number(product.price);
}

export const BADGES: Record<ProductBadge, string> = {
  new: "New",
  bestseller: "Bestseller",
  preorder: "Pre-order",
  limited: "Limited",
  sale: "Sale",
};

export function badgeLabel(product: Pick<Product, "badge" | "price" | "compare_at_price">): string | null {
  if (product.badge && BADGES[product.badge]) return BADGES[product.badge];
  return isOnSale(product) ? "Sale" : null;
}

export function categorySlug(category: Pick<Category, "name">): string {
  return generateSlug(category.name) || "category";
}

/** Storefront order: merchant's manual order first, newest first within the same position. */
export function sortProducts<T extends Pick<Product, "sort_order" | "created_at">>(products: T[]): T[] {
  return [...products].sort(
    (a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0) || (b.created_at ?? "").localeCompare(a.created_at ?? "")
  );
}

/** Earliest date (YYYY-MM-DD, local) a made-to-order cart can be ready. */
export function earliestReadyDate(leadDays: number): string {
  const d = new Date();
  d.setDate(d.getDate() + Math.max(0, leadDays));
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
