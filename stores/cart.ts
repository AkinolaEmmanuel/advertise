import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { CartItem, Product, SelectedOptions } from "@/lib/types";
import { cartKey, priceWithOptions } from "@/lib/catalogue";
import { getStockLimit } from "@/lib/stock";

interface CartState {
  brandId: string | null;
  items: CartItem[];
  setActiveBrand: (brandId: string) => void;
  /** Returns false when stock would be exceeded or the options are invalid. */
  addItem: (product: Product, options?: SelectedOptions) => boolean;
  removeItem: (key: string) => void;
  updateQuantity: (key: string, quantity: number) => boolean;
  clearCart: () => void;
  getTotal: () => number;
  getItemCount: () => number;
}

/** Stock is per product, so all sizes/colours of one product share it. */
function quantityOfProduct(items: CartItem[], productId: string, exceptKey?: string) {
  return items.reduce(
    (sum, item) => (item.product.id === productId && item.key !== exceptKey ? sum + item.quantity : sum),
    0
  );
}

function withinStock(product: Product, total: number) {
  if (product.made_to_order) return true;
  const limit = getStockLimit(product);
  return limit === null || total <= limit;
}

export const useCartStore = create<CartState>()(
  persist(
    (set, get) => ({
      brandId: null,
      items: [],

      setActiveBrand: (brandId) => {
        if (get().brandId !== brandId) set({ brandId, items: [] });
      },

      addItem: (product, options = {}) => {
        const { brandId, items } = get();
        if (!brandId) return false;
        const priced = priceWithOptions(product, options);
        if (!priced.ok) return false;
        if (!withinStock(product, quantityOfProduct(items, product.id) + 1)) return false;

        const key = cartKey(product.id, options);
        const existing = items.find((item) => item.key === key);
        set({
          items: existing
            ? items.map((item) => (item.key === key ? { ...item, quantity: item.quantity + 1 } : item))
            : [...items, { key, product, options, unitPrice: priced.price, quantity: 1 }],
        });
        return true;
      },

      removeItem: (key) => set({ items: get().items.filter((item) => item.key !== key) }),

      updateQuantity: (key, quantity) => {
        if (quantity <= 0) {
          get().removeItem(key);
          return true;
        }
        const items = get().items;
        const item = items.find((i) => i.key === key);
        if (!item) return false;
        if (quantity > item.quantity && !withinStock(item.product, quantityOfProduct(items, item.product.id, key) + quantity)) {
          return false;
        }
        set({ items: items.map((i) => (i.key === key ? { ...i, quantity } : i)) });
        return true;
      },

      clearCart: () => set({ items: [] }),

      getTotal: () => get().items.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0),

      getItemCount: () => get().items.reduce((sum, item) => sum + item.quantity, 0),
    }),
    {
      // v3: lines carry options + unit price. Older saved bags are dropped instead of mis-read.
      name: "polowo-cart-v3",
      partialize: (state) => ({ brandId: state.brandId, items: state.items }),
    }
  )
);
