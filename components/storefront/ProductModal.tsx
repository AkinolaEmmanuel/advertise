"use client";

import { brandColors } from "@/lib/brand-colors";
import Image from "next/image";
import { formatPrice } from "@/lib/utils";
import type { Brand, Product, SelectedOptions } from "@/lib/types";
import { useCartStore } from "@/stores/cart";
import Button from "@/components/ui/Button";
import { ShoppingBag, X, Minus, Plus, AlertCircle, Share2, ChevronLeft, ChevronRight, Clock } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import toast from "react-hot-toast";
import {
  badgeLabel,
  cartKey,
  isOnSale,
  isOutOfStock,
  priceWithOptions,
  productImages,
  productOptions,
} from "@/lib/catalogue";
import { CARD_IMAGE_SIZES } from "./ProductGrid";

interface ProductModalProps {
  product: Product;
  brand: Brand;
  onClose: () => void;
  primaryColor?: string;
  isDark: boolean;
}

export default function ProductModal({ product, brand, onClose, primaryColor, isDark }: ProductModalProps) {
  const { items, addItem, updateQuantity, removeItem } = useCartStore();
  const colors = brandColors(primaryColor, isDark);
  const images = productImages(product);
  const options = productOptions(product);
  const outOfStock = isOutOfStock(product);
  const closed = brand.accepting_orders === false;
  const badge = outOfStock ? null : badgeLabel(product);

  const [selected, setSelected] = useState<SelectedOptions>(() =>
    // Single-value options are pre-picked so shoppers aren't asked a pointless question.
    Object.fromEntries(options.filter((o) => o.values.length === 1).map((o) => [o.name, o.values[0].label]))
  );
  const [slide, setSlide] = useState(0);
  const [loaded, setLoaded] = useState<Record<number, boolean>>({});
  const track = useRef<HTMLDivElement>(null);

  const priced = priceWithOptions(product, selected);
  const unitPrice = priced.ok ? priced.price : null;
  const key = cartKey(product.id, selected);
  const cartItem = priced.ok ? items.find((item) => item.key === key) : undefined;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
    };
  }, [onClose]);

  function goTo(index: number) {
    const el = track.current;
    if (!el) return;
    const next = Math.max(0, Math.min(images.length - 1, index));
    el.scrollTo({ left: next * el.clientWidth, behavior: "smooth" });
  }

  function handleAdd() {
    if (outOfStock || closed) return;
    if (!priced.ok) {
      toast.error(priced.error);
      return;
    }
    if (!addItem(product, selected)) {
      toast.error("Maximum stock reached");
      return;
    }
    toast.success(`${product.name} added to bag`);
  }

  async function handleShare() {
    const url = `${window.location.origin}/${brand.slug}?p=${product.id}`;
    const shareData = { title: product.name, text: `${product.name} — ${brand.name}`, url };
    try {
      if (navigator.share) {
        await navigator.share(shareData);
        return;
      }
    } catch {
      return; // shopper dismissed the share sheet
    }
    await navigator.clipboard?.writeText(url).catch(() => undefined);
    toast.success("Product link copied!");
  }

  const subtle = isDark ? "bg-white/5 border-white/5" : "bg-black/5 border-black/5";
  const text = isDark ? "text-white" : "text-black";

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center" role="dialog" aria-modal="true" aria-label={product.name}>
      <div className="absolute inset-0 bg-black/70 backdrop-blur-sm animate-fade-in" onClick={onClose} />

      <div
        className={`relative w-full sm:max-w-lg border sm:rounded-2xl rounded-t-2xl shadow-2xl animate-slide-up overflow-hidden max-h-[92vh] flex flex-col ${
          isDark ? "bg-[#0a0a0a] border-white/10" : "bg-white border-black/5"
        }`}
      >
        <div className="absolute top-4 right-4 z-10 flex gap-2">
          <button
            onClick={handleShare}
            aria-label="Share product"
            className={`p-2 rounded-full transition-colors cursor-pointer ${isDark ? "bg-black/60 text-white hover:bg-white/10" : "bg-white/90 text-black hover:bg-black/5"}`}
          >
            <Share2 size={18} />
          </button>
          <button
            onClick={onClose}
            aria-label="Close"
            className={`p-2 rounded-full transition-colors cursor-pointer ${isDark ? "bg-black/60 text-white hover:bg-white/10" : "bg-white/90 text-black hover:bg-black/5"}`}
          >
            <X size={18} />
          </button>
        </div>

        <div className="overflow-y-auto">
          {images.length > 0 && (
            <div className={`relative w-full ${isDark ? "bg-neutral-900" : "bg-neutral-100"}`}>
              <div
                ref={track}
                className="flex overflow-x-auto snap-x snap-mandatory no-scrollbar"
                onScroll={(e) => {
                  const el = e.currentTarget;
                  setSlide(Math.round(el.scrollLeft / Math.max(1, el.clientWidth)));
                }}
              >
                {images.map((src, i) => (
                  <div key={src + i} className="relative w-full shrink-0 snap-center aspect-square sm:aspect-[4/3]">
                    {/* The card's image (already in the browser cache) shows instantly, blurred, while the sharp one loads. */}
                    {!loaded[i] && (
                      <Image src={src} alt="" aria-hidden fill sizes={CARD_IMAGE_SIZES} className="object-cover blur-md scale-105 opacity-60" />
                    )}
                    <Image
                      src={src}
                      alt={i === 0 ? product.name : `${product.name} photo ${i + 1}`}
                      fill
                      className={`object-contain transition-opacity duration-300 ${loaded[i] ? "opacity-100" : "opacity-0"} ${outOfStock ? "grayscale" : ""}`}
                      sizes="(max-width: 640px) 100vw, 512px"
                      onLoad={() => setLoaded((prev) => ({ ...prev, [i]: true }))}
                      priority={i === 0}
                    />
                  </div>
                ))}
              </div>

              {images.length > 1 && (
                <>
                  <button
                    type="button"
                    onClick={() => goTo(slide - 1)}
                    disabled={slide === 0}
                    aria-label="Previous photo"
                    className="hidden sm:flex absolute left-3 top-1/2 -translate-y-1/2 p-2 rounded-full bg-white/90 text-black shadow disabled:opacity-0 transition-opacity cursor-pointer"
                  >
                    <ChevronLeft size={18} />
                  </button>
                  <button
                    type="button"
                    onClick={() => goTo(slide + 1)}
                    disabled={slide === images.length - 1}
                    aria-label="Next photo"
                    className="hidden sm:flex absolute right-3 top-1/2 -translate-y-1/2 p-2 rounded-full bg-white/90 text-black shadow disabled:opacity-0 transition-opacity cursor-pointer"
                  >
                    <ChevronRight size={18} />
                  </button>
                  <div className="absolute bottom-3 inset-x-0 flex justify-center gap-1.5">
                    {images.map((_, i) => (
                      <button
                        key={i}
                        type="button"
                        onClick={() => goTo(i)}
                        aria-label={`Photo ${i + 1}`}
                        className={`h-1.5 rounded-full transition-all cursor-pointer ${i === slide ? "w-5 bg-white" : "w-1.5 bg-white/50"}`}
                      />
                    ))}
                  </div>
                </>
              )}

              {(badge || outOfStock) && (
                <span className="absolute top-4 left-4 text-xs font-bold uppercase tracking-wider bg-white text-black px-3 py-1 rounded-md shadow-xl">
                  {outOfStock ? "Sold out" : badge}
                </span>
              )}
            </div>
          )}

          {images.length > 1 && (
            <div className="flex gap-2 px-6 pt-4 overflow-x-auto no-scrollbar">
              {images.map((src, i) => (
                <button
                  key={src + i}
                  type="button"
                  onClick={() => goTo(i)}
                  className={`relative w-14 h-14 rounded-lg overflow-hidden shrink-0 border-2 cursor-pointer ${i === slide ? "" : "border-transparent opacity-60"}`}
                  style={i === slide ? { borderColor: colors.primary } : undefined}
                  aria-label={`Show photo ${i + 1}`}
                >
                  <Image src={src} alt="" fill sizes="56px" className="object-cover" />
                </button>
              ))}
            </div>
          )}

          <div className="p-6 space-y-5">
            <div>
              <h2 className={`text-xl font-bold pr-20 ${images.length ? "" : "pr-24"} ${text}`}>{product.name}</h2>
              <div className="flex items-baseline gap-3 mt-1">
                <p className={`text-2xl font-bold ${text}`}>{formatPrice(unitPrice ?? product.price)}</p>
                {isOnSale(product) && (
                  <p className="text-sm text-muted line-through">{formatPrice(Number(product.compare_at_price))}</p>
                )}
              </div>
              {product.made_to_order ? (
                <p className="text-xs text-muted mt-1 flex items-center gap-1.5">
                  <Clock size={12} />
                  Made to order{product.lead_time_days ? ` — ready in about ${product.lead_time_days} day${product.lead_time_days === 1 ? "" : "s"}` : ""}
                </p>
              ) : (
                product.quantity > 0 &&
                product.quantity <= 10 && <p className="text-xs text-muted mt-1">Only {product.quantity} left</p>
              )}
            </div>

            {product.description && (
              <p className={`text-sm leading-relaxed whitespace-pre-line ${isDark ? "text-neutral-400" : "text-neutral-500"}`}>
                {product.description}
              </p>
            )}

            {options.map((option) => (
              <div key={option.name} className="space-y-2">
                <p className={`text-xs font-bold uppercase tracking-wider ${isDark ? "text-white/60" : "text-black/60"}`}>
                  {option.name}
                  {selected[option.name] ? <span className="normal-case font-medium text-muted"> · {selected[option.name]}</span> : null}
                </p>
                <div className="flex flex-wrap gap-2">
                  {option.values.map((value) => {
                    const isOn = selected[option.name] === value.label;
                    const delta = Number(value.price_delta) || 0;
                    return (
                      <button
                        key={value.label}
                        type="button"
                        onClick={() => setSelected((prev) => ({ ...prev, [option.name]: value.label }))}
                        aria-pressed={isOn}
                        className={`px-4 py-2 rounded-xl text-sm font-medium border transition-colors cursor-pointer ${
                          isOn ? "" : isDark ? "border-white/10 text-white/80 hover:border-white/30" : "border-black/10 text-black/80 hover:border-black/30"
                        }`}
                        style={isOn ? { backgroundColor: colors.primary, color: colors.onPrimary, borderColor: colors.primary } : undefined}
                      >
                        {value.label}
                        {delta !== 0 && (
                          <span className="opacity-70 text-xs ml-1">
                            {delta > 0 ? "+" : "−"}
                            {formatPrice(Math.abs(delta))}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}

            {closed ? (
              <div className={`flex items-center gap-3 rounded-xl px-4 py-3 border ${subtle}`}>
                <AlertCircle size={18} className="text-muted shrink-0" />
                <span className="text-sm text-muted">{brand.closed_message || "This store isn't taking orders right now."}</span>
              </div>
            ) : outOfStock ? (
              <div className={`flex items-center gap-3 rounded-xl px-4 py-3 border ${subtle}`}>
                <AlertCircle size={18} className="text-muted shrink-0" />
                <span className="text-sm text-muted">This item is sold out</span>
              </div>
            ) : cartItem ? (
              <div className={`flex items-center justify-between rounded-xl px-4 py-3 ${isDark ? "bg-white/5" : "bg-black/5"}`}>
                <span className={`text-sm font-medium ${text}`}>In your bag</span>
                <div className="flex items-center gap-3">
                  <button
                    onClick={() => (cartItem.quantity === 1 ? removeItem(cartItem.key) : updateQuantity(cartItem.key, cartItem.quantity - 1))}
                    aria-label="Remove one"
                    className={`p-1.5 rounded-lg transition-colors cursor-pointer ${isDark ? "bg-white/5 hover:bg-white/10 text-white" : "bg-black/5 hover:bg-black/10 text-black"}`}
                  >
                    <Minus size={14} />
                  </button>
                  <span className={`font-semibold w-6 text-center ${text}`}>{cartItem.quantity}</span>
                  <button
                    onClick={() => {
                      if (!updateQuantity(cartItem.key, cartItem.quantity + 1)) toast.error("Maximum stock reached");
                    }}
                    aria-label="Add one"
                    className={`p-1.5 rounded-lg transition-colors cursor-pointer ${isDark ? "bg-white/5 hover:bg-white/10 text-white" : "bg-black/5 hover:bg-black/10 text-black"}`}
                  >
                    <Plus size={14} />
                  </button>
                </div>
              </div>
            ) : (
              <Button
                onClick={handleAdd}
                className="w-full h-12 font-bold uppercase tracking-widest text-xs shadow-xl"
                style={{ backgroundColor: colors.primary, color: colors.onPrimary, opacity: priced.ok ? 1 : 0.6 }}
                size="lg"
              >
                <ShoppingBag size={18} />
                {priced.ok ? "Add to Bag" : priced.error}
              </Button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
