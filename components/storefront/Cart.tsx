"use client";

import { brandColors } from "@/lib/brand-colors";
import { useMemo, useState } from "react";
import { useCartStore } from "@/stores/cart";
import { formatPrice, whatsAppLink } from "@/lib/utils";
import Button from "@/components/ui/Button";
import Image from "next/image";
import { X, Minus, Plus, Trash2, MessageCircle, Copy, ShoppingBag, ArrowLeft, Check, AlertCircle } from "lucide-react";
import toast from "react-hot-toast";
import { logEvent } from "@/lib/analytics";
import type { Brand } from "@/lib/types";
import { describeOptions, earliestReadyDate, productImages } from "@/lib/catalogue";
import { orderMessage, orderTotals, type OrderSummary } from "@/lib/order-message";

interface CartProps {
  brand: Brand;
  isOpen: boolean;
  onClose: () => void;
  primaryColor?: string;
  isDark: boolean;
  checkoutReady?: boolean;
}

const PICKUP = "Pickup";

export default function Cart({ brand, isOpen, onClose, primaryColor, isDark, checkoutReady = true }: CartProps) {
  const { items, removeItem, updateQuantity, clearCart, getTotal } = useCartStore();
  const colors = brandColors(primaryColor, isDark);
  const [showPayment, setShowPayment] = useState(false);
  const [copied, setCopied] = useState(false);
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [deliveryMethod, setDeliveryMethod] = useState("");
  const [address, setAddress] = useState("");
  const [note, setNote] = useState("");
  const [neededBy, setNeededBy] = useState("");
  const [isLogging, setIsLogging] = useState(false);

  const whatsapp = brand.whatsapp || undefined;
  const zones = (Array.isArray(brand.delivery_zones) ? brand.delivery_zones : []).filter((z) => z?.name);
  const deliveryChoices = [
    ...(brand.pickup_enabled ? [{ name: PICKUP, fee: 0 }] : []),
    ...zones.map((z) => ({ name: z.name, fee: Number(z.fee) || 0 })),
  ];
  const asksDelivery = deliveryChoices.length > 0;
  const chosen = deliveryChoices.find((c) => c.name === deliveryMethod) ?? null;
  const isPickup = chosen?.name === PICKUP;
  const closed = brand.accepting_orders === false;

  // Made-to-order items push the earliest date out by their lead time.
  const leadDays = useMemo(
    () => items.reduce((max, i) => (i.product.made_to_order ? Math.max(max, i.product.lead_time_days ?? 0) : max), 0),
    [items]
  );
  const asksDate = Boolean(brand.needed_by_enabled) || leadDays > 0;
  const minDate = earliestReadyDate(leadDays);

  const summary: OrderSummary = {
    brandName: brand.name,
    customerName,
    customerPhone,
    items: items.map((i) => ({ name: i.product.name, options: i.options, quantity: i.quantity, unitPrice: i.unitPrice })),
    delivery: chosen
      ? { method: chosen.name, fee: chosen.fee, address: isPickup ? brand.pickup_address : address.trim() || null }
      : null,
    note: brand.order_notes_enabled ? note : undefined,
    noteLabel: brand.order_notes_label || undefined,
    neededBy: asksDate && neededBy ? neededBy : undefined,
  };
  const { fee, total } = orderTotals(summary);

  function handleClose() {
    setShowPayment(false);
    onClose();
  }

  function validateCustomer(): boolean {
    if (closed) {
      toast.error("This store isn't taking orders right now");
      return false;
    }
    if (items.length === 0) {
      toast.error("Your bag is empty");
      return false;
    }
    if (!customerName.trim()) {
      toast.error("Please enter your name");
      return false;
    }
    if (asksDelivery && !chosen) {
      toast.error("Please choose delivery or pickup");
      return false;
    }
    if (chosen && !isPickup && !address.trim()) {
      toast.error("Please enter your delivery address");
      return false;
    }
    if (asksDate && neededBy && neededBy < minDate) {
      toast.error("Please pick a later date");
      return false;
    }
    if (leadDays > 0 && !neededBy) {
      toast.error("Please choose when you need your order");
      return false;
    }
    return true;
  }

  /**
   * Records the order for the seller's dashboard without making the shopper wait.
   * keepalive lets the request finish even if the page is left for WhatsApp.
   */
  function recordOrder() {
    fetch("/api/orders", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      keepalive: true,
      body: JSON.stringify({
        brand_id: brand.id,
        customer_name: customerName.trim(),
        customer_phone: customerPhone.trim() || null,
        total_amount: total,
        delivery_method: chosen?.name ?? null,
        delivery_address: chosen && !isPickup ? address.trim() || null : null,
        note: summary.note?.trim() || null,
        needed_by: summary.neededBy ?? null,
        items: items.map((item) => ({
          product_id: item.product.id,
          name: item.product.name,
          options: item.options,
          quantity: item.quantity,
          price: item.unitPrice,
        })),
      }),
    })
      .then(async (res) => {
        if (!res.ok) console.error("Order logging error:", await res.text());
      })
      .catch((err) => console.error("Order logging failed:", err));
  }

  /**
   * Must run synchronously inside the tap handler: iOS Safari and in-app browsers
   * (Instagram, TikTok, Facebook) block windows opened after an await.
   */
  function openWhatsApp(url: string) {
    // wa.me is a trusted target, and "noopener" can't be used: it makes window.open
    // return null, which would hide a blocked popup and skip the fallback below.
    if (!window.open(url, "_blank")) window.location.assign(url);
  }

  function finishCheckout(message: string) {
    clearCart();
    setCustomerName("");
    setCustomerPhone("");
    setNote("");
    setNeededBy("");
    setAddress("");
    setShowPayment(false);
    onClose();
    toast.success(message);
  }

  function handleWhatsAppCheckout() {
    if (!whatsapp || isLogging || !validateCustomer()) return;
    setIsLogging(true);
    openWhatsApp(whatsAppLink(whatsapp, orderMessage(summary, "order")));
    recordOrder();
    logEvent(brand.id, "whatsapp_click", undefined, { total });
    finishCheckout("Order sent to the seller on WhatsApp");
    setIsLogging(false);
  }

  function handleCopyAccount() {
    if (!brand.account_number) return;
    navigator.clipboard?.writeText(brand.account_number).catch(() => undefined);
    setCopied(true);
    toast.success("Account number copied!");
    setTimeout(() => setCopied(false), 2000);
  }

  function handleSendReceipt() {
    if (isLogging || !validateCustomer()) return;
    setIsLogging(true);
    logEvent(brand.id, "transfer_click", undefined, { type: "receipt_send", total });
    if (whatsapp) openWhatsApp(whatsAppLink(whatsapp, orderMessage(summary, "receipt")));
    recordOrder();
    finishCheckout(
      whatsapp ? "Receipt sent. The seller will confirm your payment." : "Order recorded. The seller will confirm your payment."
    );
    setIsLogging(false);
  }

  function handleIncrease(key: string, currentQty: number) {
    if (!updateQuantity(key, currentQty + 1)) toast.error("Maximum stock reached");
  }

  const canTransfer = Boolean(brand.account_number?.trim());
  const canCheckout = checkoutReady && !closed && (Boolean(whatsapp) || canTransfer);
  const text = isDark ? "text-white" : "text-black";
  const field = `w-full border rounded-2xl px-5 py-4 text-sm focus:outline-none focus:ring-1 transition-all ${
    isDark ? "bg-white/5 border-white/5 text-white focus:ring-white/20" : "bg-white border-black/5 text-black focus:ring-black/10 shadow-sm"
  }`;

  return (
    <>
      {isOpen && <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-40 animate-fade-in" onClick={handleClose} />}

      <div
        className={`fixed top-0 right-0 h-full w-full sm:w-96 border-l z-50 flex flex-col transition-transform duration-500 shadow-2xl ${
          isOpen ? "translate-x-0" : "translate-x-full"
        } ${isDark ? "bg-[#0a0a0a] border-white/5" : "bg-white border-black/5"}`}
      >
        <div className={`flex items-center justify-between px-6 py-5 border-b shrink-0 ${isDark ? "border-white/5" : "border-black/5"}`}>
          <h2 className={`text-lg font-bold flex items-center gap-2 uppercase tracking-tight ${text}`}>
            {showPayment ? (
              <button
                onClick={() => setShowPayment(false)}
                aria-label="Back to bag"
                className={`p-1.5 rounded-lg transition-colors cursor-pointer ${isDark ? "hover:bg-white/5" : "hover:bg-black/5"}`}
              >
                <ArrowLeft size={18} />
              </button>
            ) : (
              <ShoppingBag size={18} />
            )}
            {showPayment ? "Transfer" : "My Bag"}
            {!showPayment && items.length > 0 && (
              <span className={`text-[10px] px-2 py-0.5 rounded-full ${isDark ? "bg-white/10 text-white" : "bg-black/10 text-black"}`}>
                {items.reduce((n, i) => n + i.quantity, 0)}
              </span>
            )}
          </h2>
          <button
            onClick={handleClose}
            aria-label="Close bag"
            className={`p-2 rounded-lg transition-colors cursor-pointer ${isDark ? "text-muted hover:text-white hover:bg-white/5" : "text-muted hover:text-black hover:bg-black/5"}`}
          >
            <X size={20} />
          </button>
        </div>

        {showPayment ? (
          <div className="flex-1 flex flex-col px-6 py-6 overflow-y-auto">
            <div className="space-y-6 flex-1">
              <div className="text-center">
                <p className={`text-3xl font-bold ${text}`}>{formatPrice(total)}</p>
                <p className="text-xs text-muted mt-1 uppercase tracking-widest font-bold">Transfer Exact Amount</p>
              </div>

              <div className={`border rounded-2xl p-5 space-y-4 shadow-sm ${isDark ? "bg-white/5 border-white/5" : "bg-black/[0.02] border-black/5"}`}>
                <Row label="Bank" value={brand.bank_name || "—"} text={text} />
                <Row label="Account Name" value={brand.account_name || "—"} text={text} />
                <div className="flex items-center justify-between">
                  <span className="text-[10px] text-muted uppercase tracking-wider font-bold">Account Number</span>
                  <div className="flex items-center gap-2">
                    <span className={`text-sm font-bold font-mono ${text}`}>{brand.account_number}</span>
                    <button
                      onClick={handleCopyAccount}
                      aria-label="Copy account number"
                      className={`p-2 rounded-lg transition-colors cursor-pointer ${isDark ? "bg-white/5 hover:bg-white/10" : "bg-black/5 hover:bg-black/10"}`}
                    >
                      {copied ? <Check size={14} className="text-green-400" /> : <Copy size={14} className={text} />}
                    </button>
                  </div>
                </div>
              </div>

              <div className={`border rounded-2xl p-5 ${isDark ? "bg-white/5 border-white/5" : "bg-black/[0.02] border-black/5"}`}>
                <p className="text-[10px] text-muted mb-3 uppercase tracking-widest font-bold">Order Details</p>
                {items.map((item) => (
                  <div key={item.key} className="flex items-center justify-between py-1.5 gap-2">
                    <span className={`text-sm truncate flex-1 ${text}`}>
                      {item.product.name}
                      {Object.keys(item.options).length > 0 && <span className="text-muted text-xs"> ({describeOptions(item.options)})</span>}{" "}
                      <span className="text-muted text-xs">×{item.quantity}</span>
                    </span>
                    <span className={`text-sm font-bold ${text}`}>{formatPrice(item.unitPrice * item.quantity)}</span>
                  </div>
                ))}
                {chosen && (
                  <div className="flex items-center justify-between py-1.5">
                    <span className={`text-sm ${text}`}>{chosen.name}</span>
                    <span className={`text-sm font-bold ${text}`}>{fee ? formatPrice(fee) : "Free"}</span>
                  </div>
                )}
                <div className={`border-t mt-3 pt-3 flex items-center justify-between ${isDark ? "border-white/5" : "border-black/5"}`}>
                  <span className={`text-sm font-bold uppercase ${isDark ? "text-white/60" : "text-black/60"}`}>Total</span>
                  <span className={`text-lg font-bold ${text}`}>{formatPrice(total)}</span>
                </div>
              </div>
            </div>

            <div className="space-y-2 pt-4">
              <Button onClick={handleSendReceipt} className="w-full" size="lg" isLoading={isLogging}>
                {whatsapp ? <MessageCircle size={18} /> : <Check size={18} />}
                {whatsapp ? "Send Receipt & Confirm" : "I've made the transfer"}
              </Button>
              <p className="text-[10px] text-muted text-center">After transferring, send your receipt to confirm the order</p>
            </div>
          </div>
        ) : items.length === 0 ? (
          <div className="flex-1 flex flex-col items-center justify-center text-center px-6">
            <div className={`w-20 h-20 rounded-full flex items-center justify-center mb-6 ${isDark ? "bg-white/5" : "bg-black/5"}`}>
              <ShoppingBag size={32} className="text-muted" />
            </div>
            <h3 className={`font-bold text-xl mb-2 ${text}`}>Your bag is empty</h3>
            <p className="text-sm text-muted max-w-[200px] leading-relaxed">Browse the store and add items you love</p>
          </div>
        ) : (
          <div className="flex-1 overflow-y-auto">
            <div className="px-6 py-6 space-y-6">
              {items.map((item) => {
                const cover = productImages(item.product)[0];
                return (
                  <div key={item.key} className="flex gap-4 animate-fade-in group">
                    <div className={`relative w-20 h-20 rounded-2xl overflow-hidden shrink-0 border ${isDark ? "bg-white/5 border-white/5" : "bg-black/5 border-black/5"}`}>
                      {cover ? (
                        <Image src={cover} alt={item.product.name} fill className="object-cover" sizes="80px" />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-muted">
                          <ShoppingBag size={20} />
                        </div>
                      )}
                    </div>

                    <div className="flex-1 min-w-0 py-1">
                      <h4 className={`text-sm font-bold truncate ${isDark ? "text-white/80" : "text-black/80"}`}>{item.product.name}</h4>
                      {Object.keys(item.options).length > 0 && (
                        <p className="text-xs text-muted truncate">{describeOptions(item.options)}</p>
                      )}
                      <p className={`text-base font-bold mt-0.5 ${text}`}>{formatPrice(item.unitPrice)}</p>
                      <div className="flex items-center gap-2 mt-2">
                        <button
                          onClick={() => (item.quantity === 1 ? removeItem(item.key) : updateQuantity(item.key, item.quantity - 1))}
                          aria-label="Remove one"
                          className={`p-1 rounded-lg transition-colors cursor-pointer ${isDark ? "bg-white/5 hover:bg-white/10" : "bg-black/5 hover:bg-black/10"}`}
                        >
                          <Minus size={14} className={text} />
                        </button>
                        <span className={`text-sm font-bold w-6 text-center ${text}`}>{item.quantity}</span>
                        <button
                          onClick={() => handleIncrease(item.key, item.quantity)}
                          aria-label="Add one"
                          className={`p-1 rounded-lg transition-colors cursor-pointer ${isDark ? "bg-white/5 hover:bg-white/10" : "bg-black/5 hover:bg-black/10"}`}
                        >
                          <Plus size={14} className={text} />
                        </button>
                      </div>
                    </div>

                    <button
                      onClick={() => removeItem(item.key)}
                      aria-label="Remove item"
                      className="p-2 rounded-xl text-muted hover:text-danger hover:bg-danger/10 transition-all self-start cursor-pointer"
                    >
                      <Trash2 size={18} />
                    </button>
                  </div>
                );
              })}
            </div>

            <div className={`border-t px-6 py-8 space-y-6 ${isDark ? "bg-black/20 border-white/5" : "bg-neutral-50 border-black/5"}`}>
              {closed ? (
                <div className={`flex items-start gap-3 rounded-xl px-4 py-3 border ${isDark ? "bg-white/5 border-white/5" : "bg-white border-black/5"}`}>
                  <AlertCircle size={18} className="text-muted shrink-0 mt-0.5" />
                  <span className="text-sm text-muted">{brand.closed_message || "This store isn't taking orders right now."}</span>
                </div>
              ) : (
                <>
                  <div className="space-y-3">
                    <p className="text-[10px] font-bold text-muted uppercase tracking-widest">Your details</p>
                    <input type="text" placeholder="Your full name" autoComplete="name" value={customerName} onChange={(e) => setCustomerName(e.target.value)} className={field} />
                    <input type="tel" placeholder="WhatsApp number" autoComplete="tel" value={customerPhone} onChange={(e) => setCustomerPhone(e.target.value)} className={field} />
                  </div>

                  {asksDelivery && (
                    <div className="space-y-3">
                      <p className="text-[10px] font-bold text-muted uppercase tracking-widest">Delivery</p>
                      <div className="space-y-2">
                        {deliveryChoices.map((choice) => {
                          const on = deliveryMethod === choice.name;
                          return (
                            <button
                              key={choice.name}
                              type="button"
                              onClick={() => setDeliveryMethod(choice.name)}
                              aria-pressed={on}
                              className={`w-full flex items-center justify-between rounded-2xl border px-5 py-3.5 text-sm transition-colors cursor-pointer ${
                                on ? "" : isDark ? "border-white/10 text-white/80" : "border-black/10 text-black/80 bg-white"
                              }`}
                              style={on ? { borderColor: colors.primary, boxShadow: `inset 0 0 0 1px ${colors.primary}` } : undefined}
                            >
                              <span className={`font-medium ${text}`}>{choice.name === PICKUP ? "Pick up" : choice.name}</span>
                              <span className={`font-bold ${text}`}>{choice.fee ? formatPrice(choice.fee) : "Free"}</span>
                            </button>
                          );
                        })}
                      </div>
                      {isPickup && brand.pickup_address && <p className="text-xs text-muted px-1">📍 {brand.pickup_address}</p>}
                      {chosen && !isPickup && (
                        <textarea
                          placeholder="Delivery address"
                          value={address}
                          onChange={(e) => setAddress(e.target.value)}
                          rows={2}
                          autoComplete="street-address"
                          className={`${field} resize-none`}
                        />
                      )}
                    </div>
                  )}

                  {asksDate && (
                    <div className="space-y-2">
                      <label htmlFor="needed-by" className="text-[10px] font-bold text-muted uppercase tracking-widest">
                        When do you need it?{leadDays > 0 ? ` (earliest in ${leadDays} day${leadDays === 1 ? "" : "s"})` : ""}
                      </label>
                      <input id="needed-by" type="date" min={minDate} value={neededBy} onChange={(e) => setNeededBy(e.target.value)} className={field} />
                    </div>
                  )}

                  {brand.order_notes_enabled && (
                    <div className="space-y-2">
                      <label htmlFor="order-note" className="text-[10px] font-bold text-muted uppercase tracking-widest">
                        {brand.order_notes_label?.trim() || "Order note"}
                      </label>
                      <textarea id="order-note" value={note} maxLength={500} rows={3} onChange={(e) => setNote(e.target.value)} className={`${field} resize-none`} />
                    </div>
                  )}
                </>
              )}

              <div className="space-y-1">
                {chosen && (
                  <div className="flex items-center justify-between text-sm">
                    <span className="text-muted">Items</span>
                    <span className={text}>{formatPrice(getTotal())}</span>
                  </div>
                )}
                {chosen && (
                  <div className="flex items-center justify-between text-sm">
                    <span className="text-muted">{chosen.name === PICKUP ? "Pick up" : "Delivery"}</span>
                    <span className={text}>{fee ? formatPrice(fee) : "Free"}</span>
                  </div>
                )}
                <div className="flex items-center justify-between pt-1">
                  <span className="text-muted font-bold text-xs uppercase tracking-wider">Total</span>
                  <span className={`text-2xl font-bold tracking-tight ${text}`}>{formatPrice(total)}</span>
                </div>
              </div>

              <div className="space-y-3">
                {!canCheckout && !closed && (
                  <p className="text-xs text-center text-muted px-2 py-3 rounded-xl border border-white/10 bg-white/5">
                    This store has not finished checkout setup yet. Please contact the seller directly.
                  </p>
                )}
                {canCheckout && whatsapp && (
                  <Button
                    onClick={handleWhatsAppCheckout}
                    className="w-full h-14 font-black uppercase tracking-widest text-xs rounded-2xl shadow-2xl transition-transform active:scale-95"
                    style={{ backgroundColor: colors.primary, color: colors.onPrimary }}
                    isLoading={isLogging}
                  >
                    <MessageCircle size={20} />
                    Message to Buy
                  </Button>
                )}
                {canCheckout && canTransfer && (
                  <Button
                    variant="secondary"
                    className={`w-full h-14 border font-black uppercase tracking-widest text-[10px] rounded-2xl transition-all shadow-sm ${
                      isDark ? "bg-white/5 border-white/5 text-white hover:bg-white/10" : "bg-white border-black/5 text-black hover:bg-neutral-50 shadow-sm"
                    }`}
                    onClick={() => {
                      if (!validateCustomer()) return;
                      setShowPayment(true);
                      logEvent(brand.id, "transfer_click", undefined, { type: "view_details", total });
                    }}
                  >
                    Pay via Transfer
                  </Button>
                )}
              </div>

              <button
                onClick={clearCart}
                className="text-[10px] text-muted font-bold uppercase tracking-widest hover:text-danger hover:underline transition-colors w-full text-center cursor-pointer"
              >
                Empty my bag
              </button>
            </div>
          </div>
        )}
      </div>
    </>
  );
}

function Row({ label, value, text }: { label: string; value: string; text: string }) {
  return (
    <div className="flex items-center justify-between gap-4">
      <span className="text-[10px] text-muted uppercase tracking-wider font-bold">{label}</span>
      <span className={`text-sm font-bold text-right ${text}`}>{value}</span>
    </div>
  );
}
