"use client";

import { brandColors } from "@/lib/brand-colors";
import Image from "next/image";
import { formatPrice } from "@/lib/utils";
import type { Product } from "@/lib/types";
import { badgeLabel, isOnSale, isOutOfStock, productImages, productOptions } from "@/lib/catalogue";

/** Same `sizes` everywhere a card image appears, so the modal can reuse the already-loaded file. */
export const CARD_IMAGE_SIZES = "(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 25vw";

interface ProductGridProps {
  products: Product[];
  onProductClick: (product: Product) => void;
  primaryColor?: string;
  isDark: boolean;
}

/** Lowest possible price when options change the price ("From ₦15,000"). */
function fromPrice(product: Product): number | null {
  const options = productOptions(product);
  if (!options.some((o) => o.values.some((v) => Number(v.price_delta)))) return null;
  const min = options.reduce((sum, o) => sum + Math.min(...o.values.map((v) => Number(v.price_delta) || 0)), 0);
  return Math.max(0, Number(product.price) + min);
}

export function EmptyState({ isDark }: { isDark: boolean }) {
  return (
    <div className="flex flex-col items-center justify-center py-20 text-center">
      <div className={`w-20 h-20 rounded-full flex items-center justify-center mb-4 ${isDark ? "bg-white/5" : "bg-black/5"}`}>
        <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className="text-muted">
          <path d="m7.5 4.27 9 5.15" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z" strokeLinecap="round" strokeLinejoin="round" />
          <path d="m3.3 7 8.7 5 8.7-5" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M12 22V12" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </div>
      <h3 className={`text-lg font-semibold mb-1 ${isDark ? "text-white" : "text-black"}`}>No products yet</h3>
      <p className="text-muted text-sm max-w-xs mx-auto">This store is still being set up. Please check back later.</p>
    </div>
  );
}

export default function ProductGrid({ products, onProductClick, primaryColor, isDark }: ProductGridProps) {
  const colors = brandColors(primaryColor, isDark);

  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4 sm:gap-6">
      {products.map((product, index) => {
        const outOfStock = isOutOfStock(product);
        const cover = productImages(product)[0];
        const badge = outOfStock ? null : badgeLabel(product);
        const from = fromPrice(product);
        const onSale = isOnSale(product);
        return (
          <button
            key={product.id}
            onClick={() => onProductClick(product)}
            className={`group relative text-left border rounded-3xl overflow-hidden transition-all duration-300 hover:shadow-2xl hover:-translate-y-1 cursor-pointer animate-fade-in ${
              isDark ? "bg-white/[0.02] border-white/5 shadow-2xl shadow-black" : "bg-white border-black/[0.03] shadow-lg"
            } ${outOfStock ? "opacity-75" : ""}`}
            style={{ animationDelay: `${Math.min(index, 12) * 40}ms` }}
          >
            <div className={`relative aspect-square overflow-hidden ${isDark ? "bg-neutral-900" : "bg-neutral-100"}`}>
              {cover ? (
                <Image
                  src={cover}
                  alt={product.name}
                  fill
                  className={`object-cover group-hover:scale-105 transition-transform duration-500 ${outOfStock ? "grayscale" : ""}`}
                  sizes={CARD_IMAGE_SIZES}
                  priority={index < 4}
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center text-muted">
                  <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                    <rect width="18" height="18" x="3" y="3" rx="2" ry="2" />
                    <circle cx="9" cy="9" r="2" />
                    <path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21" />
                  </svg>
                </div>
              )}
              {badge && (
                <span
                  className="absolute top-3 left-3 text-[10px] font-black uppercase tracking-wider px-2.5 py-1 rounded-full shadow"
                  style={{ backgroundColor: colors.primary, color: colors.onPrimary }}
                >
                  {badge}
                </span>
              )}
              {outOfStock && (
                <div className="absolute inset-0 bg-black/40 flex items-center justify-center">
                  <span className="text-[10px] sm:text-xs font-bold uppercase tracking-wider bg-white text-black px-2.5 py-1 rounded-md">
                    Sold out
                  </span>
                </div>
              )}
            </div>

            <div className="p-4 sm:p-5">
              <h3 className={`font-medium text-sm truncate ${isDark ? "text-white/80" : "text-black/80"}`}>{product.name}</h3>
              <div className="flex items-baseline gap-2 mt-1.5 flex-wrap">
                <p className={`font-bold text-lg ${isDark ? "text-white" : "text-black"}`}>
                  {from !== null ? <span className="text-xs font-medium text-muted mr-1">From</span> : null}
                  {formatPrice(from ?? product.price)}
                </p>
                {onSale && from === null && (
                  <p className="text-xs text-muted line-through">{formatPrice(Number(product.compare_at_price))}</p>
                )}
              </div>
              {product.made_to_order && (
                <p className="text-[10px] text-muted uppercase tracking-wider mt-1">
                  Made to order{product.lead_time_days ? ` · ${product.lead_time_days} day${product.lead_time_days === 1 ? "" : "s"}` : ""}
                </p>
              )}
            </div>
          </button>
        );
      })}
    </div>
  );
}
