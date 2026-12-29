export interface ThemeSettings {
  theme: "light" | "dark";
  primaryColor: string;
  fontFamily: string;
}

export interface DeliveryZone {
  name: string;
  fee: number;
}

export interface Brand {
  id: string;
  user_id: string;
  name: string;
  slug: string;
  bio: string | null;
  logo_url: string | null;
  whatsapp: string | null;
  instagram: string | null;
  telegram: string | null;
  subscription_status: "trial" | "active" | "expired" | "cancelled";
  plan_type: "free" | "standard" | "pro";
  trial_ends_at: string;
  subscription_ends_at: string | null;
  is_verified: boolean;
  is_flagged?: boolean;
  theme_settings: ThemeSettings;
  bank_name: string | null;
  account_number: string | null;
  account_name: string | null;
  banner_url?: string | null;
  announcement?: string | null;
  accepting_orders?: boolean;
  closed_message?: string | null;
  about?: string | null;
  policies?: string | null;
  delivery_zones?: DeliveryZone[] | null;
  pickup_enabled?: boolean;
  pickup_address?: string | null;
  order_notes_enabled?: boolean;
  order_notes_label?: string | null;
  needed_by_enabled?: boolean;
  created_at: string;
  updated_at: string;
}

export interface Category {
  id: string;
  brand_id: string;
  name: string;
  sort_order: number;
  is_visible: boolean;
  created_at?: string;
}

export interface ProductOptionValue {
  label: string;
  /** Added to the base price when chosen (can be 0). */
  price_delta: number;
}

export interface ProductOption {
  name: string;
  values: ProductOptionValue[];
}

export type ProductBadge = "new" | "bestseller" | "preorder" | "limited" | "sale";

export interface Product {
  id: string;
  brand_id: string;
  name: string;
  description: string | null;
  price: number;
  /** Cover photo; always equals images[0] when images are set. */
  image_url: string | null;
  images?: string[] | null;
  quantity: number;
  is_active: boolean;
  sort_order: number;
  category_id?: string | null;
  compare_at_price?: number | null;
  badge?: ProductBadge | null;
  is_featured?: boolean;
  made_to_order?: boolean;
  lead_time_days?: number | null;
  options?: ProductOption[] | null;
  created_at: string;
  updated_at: string;
}

/** Option name -> chosen value label, e.g. { Size: "XL" }. */
export type SelectedOptions = Record<string, string>;

export interface CartItem {
  /** product id + chosen options, so the same product in two sizes is two lines. */
  key: string;
  product: Product;
  options: SelectedOptions;
  unitPrice: number;
  quantity: number;
}
