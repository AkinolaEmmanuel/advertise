"use client";

import { useRef, useState } from "react";
import Image from "next/image";
import toast from "react-hot-toast";
import { ImagePlus, LayoutTemplate, Plus, Truck, X } from "lucide-react";
import { Input, Textarea } from "@/components/ui/Input";
import { createClient } from "@/lib/supabase/client";
import { isImageFile, uploadBrandImage } from "@/lib/image-upload";
import type { Brand, DeliveryZone } from "@/lib/types";

export interface StoreExtras {
  banner_url: string;
  announcement: string;
  about: string;
  policies: string;
  accepting_orders: boolean;
  closed_message: string;
  pickup_enabled: boolean;
  pickup_address: string;
  delivery_zones: { name: string; fee: string }[];
  order_notes_enabled: boolean;
  order_notes_label: string;
  needed_by_enabled: boolean;
}

export function extrasFromBrand(brand: Brand): StoreExtras {
  return {
    banner_url: brand.banner_url ?? "",
    announcement: brand.announcement ?? "",
    about: brand.about ?? "",
    policies: brand.policies ?? "",
    accepting_orders: brand.accepting_orders !== false,
    closed_message: brand.closed_message ?? "",
    pickup_enabled: Boolean(brand.pickup_enabled),
    pickup_address: brand.pickup_address ?? "",
    delivery_zones: (Array.isArray(brand.delivery_zones) ? brand.delivery_zones : []).map((z) => ({
      name: z.name,
      fee: z.fee ? String(z.fee) : "",
    })),
    order_notes_enabled: Boolean(brand.order_notes_enabled),
    order_notes_label: brand.order_notes_label ?? "",
    needed_by_enabled: Boolean(brand.needed_by_enabled),
  };
}

/** Columns to save, or an error message to show. */
export function extrasToRow(extras: StoreExtras): Record<string, unknown> | string {
  const zones: DeliveryZone[] = [];
  for (const z of extras.delivery_zones) {
    const name = z.name.trim();
    if (!name && !z.fee.trim()) continue;
    if (!name) return "Give each delivery area a name";
    const fee = z.fee.trim() ? Number(z.fee) : 0;
    if (!Number.isFinite(fee) || fee < 0) return `Enter a valid fee for ${name}`;
    if (name.toLowerCase() === "pickup") return 'Use the "Pick up" switch for pickup instead of a delivery area';
    zones.push({ name: name.slice(0, 60), fee });
  }
  if (new Set(zones.map((z) => z.name.toLowerCase())).size !== zones.length) return "Two delivery areas have the same name";
  return {
    banner_url: extras.banner_url || null,
    announcement: extras.announcement.trim().slice(0, 140) || null,
    about: extras.about.trim().slice(0, 2000) || null,
    policies: extras.policies.trim().slice(0, 2000) || null,
    accepting_orders: extras.accepting_orders,
    closed_message: extras.closed_message.trim().slice(0, 200) || null,
    pickup_enabled: extras.pickup_enabled,
    pickup_address: extras.pickup_address.trim().slice(0, 300) || null,
    delivery_zones: zones,
    order_notes_enabled: extras.order_notes_enabled,
    order_notes_label: extras.order_notes_label.trim().slice(0, 60) || null,
    needed_by_enabled: extras.needed_by_enabled,
  };
}

function Toggle({ checked, onChange, label, hint }: { checked: boolean; onChange: (v: boolean) => void; label: string; hint?: string }) {
  return (
    <label className="flex items-start gap-3 cursor-pointer">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="sr-only peer" />
      <div className="mt-0.5 w-9 h-5 shrink-0 bg-surface-hover rounded-full peer peer-checked:bg-white transition-colors duration-200 after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white peer-checked:after:bg-black after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:after:translate-x-full relative" />
      <span>
        <span className="text-sm text-foreground">{label}</span>
        {hint && <span className="block text-xs text-muted">{hint}</span>}
      </span>
    </label>
  );
}

export default function StoreExtrasSettings({
  brandId,
  value,
  onChange,
}: {
  brandId: string;
  value: StoreExtras;
  onChange: (next: StoreExtras) => void;
}) {
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const set = <K extends keyof StoreExtras>(key: K, v: StoreExtras[K]) => onChange({ ...value, [key]: v });

  async function uploadBanner(file: File) {
    if (!isImageFile(file)) {
      toast.error("Please select an image");
      return;
    }
    setUploading(true);
    try {
      const url = await uploadBrandImage(createClient(), brandId, file, "product");
      set("banner_url", url);
      toast.success("Banner uploaded. Save settings to apply it.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to upload banner");
    } finally {
      setUploading(false);
    }
  }

  const zones = value.delivery_zones;

  return (
    <>
      <section className="space-y-4">
        <div>
          <h2 className="text-lg font-semibold text-foreground flex items-center gap-2">
            <LayoutTemplate size={18} />
            Store page
          </h2>
          <p className="text-sm text-muted mt-1">What shoppers see around your products.</p>
        </div>

        <div className="space-y-2">
          <span className="text-sm font-medium text-foreground">Banner</span>
          <div
            role="button"
            tabIndex={0}
            onClick={() => fileRef.current?.click()}
            onKeyDown={(e) => e.key === "Enter" && fileRef.current?.click()}
            className="relative w-full aspect-[3/1] rounded-2xl border-2 border-dashed border-white/10 hover:border-white/30 bg-surface-hover overflow-hidden cursor-pointer flex items-center justify-center"
          >
            {value.banner_url ? (
              <>
                <Image src={value.banner_url} alt="Banner" fill sizes="672px" className="object-cover" />
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    set("banner_url", "");
                  }}
                  aria-label="Remove banner"
                  className="absolute top-2 right-2 p-1.5 rounded-lg bg-black/70 text-white hover:bg-danger cursor-pointer"
                >
                  <X size={14} />
                </button>
              </>
            ) : uploading ? (
              <div className="animate-spin rounded-full h-6 w-6 border-2 border-white border-t-transparent" />
            ) : (
              <span className="text-muted text-sm flex flex-col items-center gap-1">
                <ImagePlus size={20} />
                Add a wide cover photo
              </span>
            )}
          </div>
          <input
            ref={fileRef}
            type="file"
            accept="image/*,.heic,.heif"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (file) void uploadBanner(file);
            }}
          />
        </div>

        <Input
          id="announcement"
          label="Announcement bar"
          placeholder="e.g. Christmas orders close 20th December"
          maxLength={140}
          value={value.announcement}
          onChange={(e) => set("announcement", e.target.value)}
        />
        <Textarea
          id="about"
          label="About your store"
          placeholder="Your story, what you make, where you're based…"
          value={value.about}
          onChange={(e) => set("about", e.target.value)}
        />
        <Textarea
          id="policies"
          label="Delivery, returns & policies"
          placeholder="e.g. Delivery in 1–3 days within Lagos. Exchanges within 7 days with receipt."
          value={value.policies}
          onChange={(e) => set("policies", e.target.value)}
        />
      </section>

      <section className="space-y-4">
        <div>
          <h2 className="text-lg font-semibold text-foreground flex items-center gap-2">
            <Truck size={18} />
            Orders & delivery
          </h2>
          <p className="text-sm text-muted mt-1">Shoppers choose these at checkout, and they&apos;re included in the order message.</p>
        </div>

        <div className="bg-surface border border-white/5 rounded-2xl p-5 space-y-4">
          <Toggle
            checked={value.accepting_orders}
            onChange={(v) => set("accepting_orders", v)}
            label="Taking orders"
            hint="Turn off when you're away or sold out. Shoppers can still browse."
          />
          {!value.accepting_orders && (
            <Input
              id="closed-message"
              label="Message to shoppers"
              placeholder="e.g. Back on 3rd January!"
              maxLength={200}
              value={value.closed_message}
              onChange={(e) => set("closed_message", e.target.value)}
            />
          )}
        </div>

        <div className="bg-surface border border-white/5 rounded-2xl p-5 space-y-4">
          <Toggle checked={value.pickup_enabled} onChange={(v) => set("pickup_enabled", v)} label="Offer pick up" hint="Free; shoppers collect from you" />
          {value.pickup_enabled && (
            <Input
              id="pickup-address"
              label="Pick-up address or area"
              placeholder="e.g. Yaba, Lagos (exact address sent on WhatsApp)"
              value={value.pickup_address}
              onChange={(e) => set("pickup_address", e.target.value)}
            />
          )}

          <div className="space-y-2 pt-2">
            <p className="text-sm text-foreground">Delivery areas</p>
            <p className="text-xs text-muted">Leave empty if you agree delivery with each customer on WhatsApp.</p>
            {zones.map((zone, i) => (
              <div key={i} className="flex gap-2">
                <input
                  value={zone.name}
                  onChange={(e) => set("delivery_zones", zones.map((z, j) => (j === i ? { ...z, name: e.target.value } : z)))}
                  placeholder="e.g. Lagos Island"
                  maxLength={60}
                  className="flex-1 min-w-0 h-11 bg-white/5 border border-white/10 rounded-xl px-3 text-sm text-white focus:outline-none focus:border-white/20"
                />
                <input
                  value={zone.fee}
                  onChange={(e) => set("delivery_zones", zones.map((z, j) => (j === i ? { ...z, fee: e.target.value } : z)))}
                  type="number"
                  min="0"
                  placeholder="Fee ₦"
                  aria-label="Delivery fee"
                  className="w-28 h-11 bg-white/5 border border-white/10 rounded-xl px-3 text-sm text-white focus:outline-none focus:border-white/20"
                />
                <button
                  type="button"
                  onClick={() => set("delivery_zones", zones.filter((_, j) => j !== i))}
                  aria-label="Remove area"
                  className="p-2 text-muted hover:text-danger cursor-pointer"
                >
                  <X size={16} />
                </button>
              </div>
            ))}
            <button
              type="button"
              onClick={() => set("delivery_zones", [...zones, { name: "", fee: "" }])}
              className="text-sm text-muted hover:text-white flex items-center gap-1 cursor-pointer"
            >
              <Plus size={14} /> Add delivery area
            </button>
          </div>
        </div>

        <div className="bg-surface border border-white/5 rounded-2xl p-5 space-y-4">
          <Toggle
            checked={value.order_notes_enabled}
            onChange={(v) => set("order_notes_enabled", v)}
            label="Ask for a note with each order"
            hint="e.g. the message to write on a cake, or a size question"
          />
          {value.order_notes_enabled && (
            <Input
              id="notes-label"
              label="What should the box say?"
              placeholder="e.g. Message on the cake"
              maxLength={60}
              value={value.order_notes_label}
              onChange={(e) => set("order_notes_label", e.target.value)}
            />
          )}
          <Toggle
            checked={value.needed_by_enabled}
            onChange={(v) => set("needed_by_enabled", v)}
            label="Ask when they need it"
            hint="Always asked for made-to-order products"
          />
        </div>
      </section>
    </>
  );
}
