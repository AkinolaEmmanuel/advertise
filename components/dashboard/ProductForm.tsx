"use client";

import { useState, type FormEvent, useRef } from "react";
import Button from "@/components/ui/Button";
import { Input, Textarea } from "@/components/ui/Input";
import { createClient } from "@/lib/supabase/client";
import { isImageFile, removeBrandImage, uploadBrandImage } from "@/lib/image-upload";
import type { Category, Product, ProductBadge, ProductOption } from "@/lib/types";
import { BADGES, productImages, productOptions } from "@/lib/catalogue";
import toast from "react-hot-toast";
import { ChevronLeft, ChevronRight, ImagePlus, Plus, Star, Trash2, X } from "lucide-react";
import Image from "next/image";

export const MAX_PHOTOS = 8;

interface ProductFormProps {
  brandId: string;
  product?: Product | null;
  categories: Category[];
  onCategoryCreated: (category: Category) => void;
  /** Lowest sort_order in the list, so new products appear first. */
  topSortOrder: number;
  onSuccess: () => void;
  onCancel: () => void;
}

type OptionDraft = { name: string; values: { label: string; price_delta: string }[] };

function toDrafts(options: ProductOption[]): OptionDraft[] {
  return options.map((o) => ({
    name: o.name,
    values: o.values.map((v) => ({ label: v.label, price_delta: v.price_delta ? String(v.price_delta) : "" })),
  }));
}

const selectClass =
  "w-full h-11 bg-surface border border-border rounded-xl px-3 text-sm text-foreground focus:outline-none focus:border-white/30 cursor-pointer";

export default function ProductForm({
  brandId,
  product,
  categories,
  onCategoryCreated,
  topSortOrder,
  onSuccess,
  onCancel,
}: ProductFormProps) {
  const [name, setName] = useState(product?.name ?? "");
  const [description, setDescription] = useState(product?.description ?? "");
  const [price, setPrice] = useState(product?.price?.toString() ?? "");
  const [compareAt, setCompareAt] = useState(product?.compare_at_price ? String(product.compare_at_price) : "");
  const [trackStock, setTrackStock] = useState(product ? product.quantity >= 0 : false);
  const [quantity, setQuantity] = useState(product && product.quantity >= 0 ? String(product.quantity) : "");
  const [photos, setPhotos] = useState<string[]>(product ? productImages(product) : []);
  const [categoryId, setCategoryId] = useState(product?.category_id ?? "");
  const [newCategory, setNewCategory] = useState<string | null>(null);
  const [badge, setBadge] = useState<ProductBadge | "">(product?.badge ?? "");
  const [featured, setFeatured] = useState(Boolean(product?.is_featured));
  const [madeToOrder, setMadeToOrder] = useState(Boolean(product?.made_to_order));
  const [leadDays, setLeadDays] = useState(product?.lead_time_days ? String(product.lead_time_days) : "");
  const [options, setOptions] = useState<OptionDraft[]>(() => toDrafts(product ? productOptions(product) : []));
  const [showMore, setShowMore] = useState(
    Boolean(product && (product.compare_at_price || product.badge || product.made_to_order || productOptions(product).length))
  );
  const [isLoading, setIsLoading] = useState(false);
  const [uploading, setUploading] = useState(0);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const original = useRef(product ? productImages(product) : []);

  async function handleFiles(files: FileList | null) {
    const list = Array.from(files ?? []).filter((f) => {
      if (isImageFile(f)) return true;
      toast.error(`${f.name} isn't an image`);
      return false;
    });
    const room = MAX_PHOTOS - photos.length;
    if (list.length > room) toast.error(`Up to ${MAX_PHOTOS} photos per product`);
    const batch = list.slice(0, Math.max(0, room));
    if (!batch.length) return;
    setUploading((n) => n + batch.length);
    const supabase = createClient();
    await Promise.all(
      batch.map(async (file) => {
        try {
          const url = await uploadBrandImage(supabase, brandId, file, "product");
          setPhotos((prev) => (prev.length < MAX_PHOTOS ? [...prev, url] : prev));
        } catch (err) {
          toast.error(err instanceof Error ? err.message : `Couldn't upload ${file.name}`);
        } finally {
          setUploading((n) => n - 1);
        }
      })
    );
  }

  function removePhoto(index: number) {
    const url = photos[index];
    setPhotos((prev) => prev.filter((_, i) => i !== index));
    // Photos added during this edit can go straight away; saved ones are removed on save.
    if (!original.current.includes(url)) void removeBrandImage(createClient(), url);
  }

  function movePhoto(index: number, by: number) {
    setPhotos((prev) => {
      const next = [...prev];
      const target = index + by;
      if (target < 0 || target >= next.length) return prev;
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  }

  async function createCategory() {
    const label = (newCategory ?? "").trim();
    if (!label) return;
    const existing = categories.find((c) => c.name.toLowerCase() === label.toLowerCase());
    if (existing) {
      setCategoryId(existing.id);
      setNewCategory(null);
      return;
    }
    const { data, error } = await createClient()
      .from("categories")
      .insert({ brand_id: brandId, name: label.slice(0, 40), sort_order: categories.length })
      .select()
      .single();
    if (error || !data) {
      toast.error("Couldn't create category");
      return;
    }
    onCategoryCreated(data as Category);
    setCategoryId(data.id);
    setNewCategory(null);
  }

  function cleanOptions(): ProductOption[] | string {
    const result: ProductOption[] = [];
    for (const draft of options) {
      const optionName = draft.name.trim();
      const values = draft.values
        .map((v) => ({ label: v.label.trim(), price_delta: Number(v.price_delta) || 0 }))
        .filter((v) => v.label);
      if (!optionName && !values.length) continue;
      if (!optionName) return "Give each option a name, e.g. Size";
      if (!values.length) return `Add at least one choice for ${optionName}`;
      if (new Set(values.map((v) => v.label.toLowerCase())).size !== values.length) return `${optionName} has the same choice twice`;
      result.push({ name: optionName.slice(0, 40), values: values.map((v) => ({ ...v, label: v.label.slice(0, 40) })) });
    }
    if (new Set(result.map((o) => o.name.toLowerCase())).size !== result.length) return "Two options have the same name";
    return result;
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (uploading) {
      toast.error("Wait for the photos to finish uploading");
      return;
    }
    if (!name.trim() || !price.trim()) {
      toast.error("Name and price are required");
      return;
    }
    const priceNum = parseFloat(price);
    if (isNaN(priceNum) || priceNum < 0) {
      toast.error("Please enter a valid price");
      return;
    }
    const compareNum = compareAt.trim() ? parseFloat(compareAt) : null;
    if (compareNum !== null && (isNaN(compareNum) || compareNum <= priceNum)) {
      toast.error("The original price should be higher than the selling price");
      return;
    }
    let quantityNum = -1;
    if (trackStock && !madeToOrder) {
      quantityNum = parseInt(quantity, 10);
      if (isNaN(quantityNum) || quantityNum < 0) {
        toast.error("Please enter a valid quantity");
        return;
      }
    }
    const cleaned = cleanOptions();
    if (typeof cleaned === "string") {
      toast.error(cleaned);
      return;
    }
    const lead = madeToOrder && leadDays.trim() ? parseInt(leadDays, 10) : null;
    if (lead !== null && (isNaN(lead) || lead < 0 || lead > 90)) {
      toast.error("Ready-in days should be between 0 and 90");
      return;
    }

    setIsLoading(true);
    const supabase = createClient();
    const payload = {
      brand_id: brandId,
      name: name.trim(),
      description: description.trim() || null,
      price: priceNum,
      compare_at_price: compareNum,
      image_url: photos[0] ?? null,
      images: photos,
      quantity: quantityNum,
      category_id: categoryId || null,
      badge: badge || null,
      is_featured: featured,
      made_to_order: madeToOrder,
      lead_time_days: lead,
      options: cleaned,
    };

    const { error } = product
      ? await supabase.from("products").update(payload).eq("id", product.id).eq("brand_id", brandId)
      : await supabase.from("products").insert({ ...payload, sort_order: topSortOrder - 1 });

    if (error) {
      console.error("Product save failed:", error);
      toast.error(product ? "Failed to update product" : "Failed to add product");
      setIsLoading(false);
      return;
    }
    for (const url of original.current) {
      if (!photos.includes(url)) void removeBrandImage(supabase, url);
    }
    toast.success(product ? "Product updated!" : "Product added!");
    setIsLoading(false);
    onSuccess();
  }

  const toggle = (checked: boolean, onChange: (v: boolean) => void, label: string, hint?: string) => (
    <label className="flex items-start gap-3 cursor-pointer">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="sr-only peer" />
      <div className="mt-0.5 w-9 h-5 shrink-0 bg-surface-hover rounded-full peer peer-checked:bg-white transition-colors duration-200 after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white peer-checked:after:bg-black after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:after:translate-x-full relative" />
      <span>
        <span className="text-sm text-foreground">{label}</span>
        {hint && <span className="block text-xs text-muted">{hint}</span>}
      </span>
    </label>
  );

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      {/* Photos */}
      <div className="space-y-2">
        <div className="flex items-baseline justify-between">
          <span className="text-sm font-medium text-foreground">Photos</span>
          <span className="text-xs text-muted">
            {photos.length}/{MAX_PHOTOS} · first photo is the cover
          </span>
        </div>
        <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
          {photos.map((url, i) => (
            <div key={url} className="relative aspect-square rounded-xl overflow-hidden bg-surface-hover border border-border group">
              <Image src={url} alt={`Photo ${i + 1}`} fill sizes="120px" className="object-cover" />
              {i === 0 && (
                <span className="absolute bottom-1 left-1 text-[9px] font-bold uppercase bg-black/70 text-white px-1.5 py-0.5 rounded">Cover</span>
              )}
              <button
                type="button"
                onClick={() => removePhoto(i)}
                aria-label="Remove photo"
                className="absolute top-1 right-1 p-1 rounded-md bg-black/70 text-white hover:bg-danger cursor-pointer"
              >
                <X size={12} />
              </button>
              {photos.length > 1 && (
                <div className="absolute bottom-1 right-1 flex gap-0.5">
                  <button type="button" onClick={() => movePhoto(i, -1)} disabled={i === 0} aria-label="Move left" className="p-1 rounded-md bg-black/70 text-white disabled:opacity-30 cursor-pointer">
                    <ChevronLeft size={12} />
                  </button>
                  <button type="button" onClick={() => movePhoto(i, 1)} disabled={i === photos.length - 1} aria-label="Move right" className="p-1 rounded-md bg-black/70 text-white disabled:opacity-30 cursor-pointer">
                    <ChevronRight size={12} />
                  </button>
                </div>
              )}
            </div>
          ))}
          {Array.from({ length: uploading }).map((_, i) => (
            <div key={`up-${i}`} className="aspect-square rounded-xl bg-surface-hover border border-border flex items-center justify-center">
              <div className="animate-spin rounded-full h-6 w-6 border-2 border-white border-t-transparent" />
            </div>
          ))}
          {photos.length + uploading < MAX_PHOTOS && (
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="aspect-square rounded-xl border-2 border-dashed border-border hover:border-white/30 text-muted flex flex-col items-center justify-center gap-1 cursor-pointer transition-colors"
            >
              <ImagePlus size={20} />
              <span className="text-[10px]">{photos.length ? "Add more" : "Add photos"}</span>
            </button>
          )}
        </div>
        <p className="text-[11px] text-muted">Any photo works, including iPhone photos. We resize them for you.</p>
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*,.heic,.heif"
          multiple
          className="hidden"
          onChange={(e) => {
            const files = e.target.files;
            void handleFiles(files);
            e.target.value = "";
          }}
        />
      </div>

      <Input id="product-name" label="Product Name" placeholder="e.g. Vintage over shirt" value={name} onChange={(e) => setName(e.target.value)} required />

      <Textarea id="product-description" label="Description" placeholder="Material, fit, what's included…" value={description} onChange={(e) => setDescription(e.target.value)} />

      <div className="grid grid-cols-2 gap-3">
        <Input id="product-price" label="Price (₦)" type="number" placeholder="0" min="0" step="0.01" value={price} onChange={(e) => setPrice(e.target.value)} required />
        <div className="space-y-2">
          <label htmlFor="product-category" className="text-sm font-medium text-foreground">Category</label>
          {newCategory === null ? (
            <select
              id="product-category"
              value={categoryId}
              onChange={(e) => (e.target.value === "__new" ? setNewCategory("") : setCategoryId(e.target.value))}
              className={selectClass}
            >
              <option value="">No category</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>{c.name}{c.is_visible ? "" : " (hidden)"}</option>
              ))}
              <option value="__new">+ New category…</option>
            </select>
          ) : (
            <div className="flex gap-1">
              <input
                autoFocus
                value={newCategory}
                maxLength={40}
                onChange={(e) => setNewCategory(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    void createCategory();
                  }
                  if (e.key === "Escape") setNewCategory(null);
                }}
                placeholder="e.g. Shirts"
                className="flex-1 min-w-0 h-11 bg-surface border border-border rounded-xl px-3 text-sm text-foreground focus:outline-none focus:border-white/30"
              />
              <button type="button" onClick={() => void createCategory()} className="px-3 rounded-xl bg-white text-black text-xs font-bold cursor-pointer">Add</button>
              <button type="button" onClick={() => setNewCategory(null)} aria-label="Cancel" className="px-2 rounded-xl text-muted hover:text-white cursor-pointer"><X size={16} /></button>
            </div>
          )}
        </div>
      </div>

      <div className="space-y-3">
        {toggle(featured, setFeatured, "Feature this product", "Shown at the top of your store")}
        {!madeToOrder && toggle(trackStock, (v) => { setTrackStock(v); if (!v) setQuantity(""); }, "Track stock quantity")}
        {trackStock && !madeToOrder && (
          <Input id="product-quantity" label="Quantity in stock" type="number" placeholder="0" min="0" value={quantity} onChange={(e) => setQuantity(e.target.value)} required />
        )}
      </div>

      <button
        type="button"
        onClick={() => setShowMore((v) => !v)}
        className="w-full text-left text-sm font-semibold text-foreground flex items-center justify-between py-2 border-t border-border cursor-pointer"
      >
        Sale price, badge, made to order & options
        <span className="text-muted">{showMore ? "−" : "+"}</span>
      </button>

      {showMore && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-3">
            <Input id="product-compare" label="Original price (₦)" type="number" placeholder="Optional" min="0" step="0.01" value={compareAt} onChange={(e) => setCompareAt(e.target.value)} />
            <div className="space-y-2">
              <label htmlFor="product-badge" className="text-sm font-medium text-foreground">Badge</label>
              <select id="product-badge" value={badge} onChange={(e) => setBadge(e.target.value as ProductBadge | "")} className={selectClass}>
                <option value="">None</option>
                {(Object.keys(BADGES) as ProductBadge[]).map((b) => (
                  <option key={b} value={b}>{BADGES[b]}</option>
                ))}
              </select>
            </div>
          </div>
          <p className="text-[11px] text-muted -mt-3">Set an original price higher than the price to show it crossed out.</p>

          <div className="space-y-3">
            {toggle(madeToOrder, (v) => { setMadeToOrder(v); if (v) setTrackStock(false); }, "Made to order", "Never sells out; shoppers pick the date they need it")}
            {madeToOrder && (
              <Input id="product-lead" label="Ready in (days)" type="number" min="0" max="90" placeholder="e.g. 3" value={leadDays} onChange={(e) => setLeadDays(e.target.value)} />
            )}
          </div>

          <div className="space-y-3">
            <div>
              <p className="text-sm font-medium text-foreground">Options</p>
              <p className="text-xs text-muted">Sizes, colours, flavours… Add an extra price for choices that cost more.</p>
            </div>
            {options.map((option, oi) => (
              <div key={oi} className="rounded-xl border border-border p-3 space-y-2">
                <div className="flex gap-2">
                  <input
                    value={option.name}
                    onChange={(e) => setOptions((prev) => prev.map((o, i) => (i === oi ? { ...o, name: e.target.value } : o)))}
                    placeholder="Option name, e.g. Size"
                    maxLength={40}
                    className="flex-1 min-w-0 h-10 bg-surface border border-border rounded-lg px-3 text-sm text-foreground focus:outline-none focus:border-white/30"
                  />
                  <button type="button" onClick={() => setOptions((prev) => prev.filter((_, i) => i !== oi))} aria-label="Remove option" className="p-2 text-muted hover:text-danger cursor-pointer">
                    <Trash2 size={16} />
                  </button>
                </div>
                {option.values.map((value, vi) => (
                  <div key={vi} className="flex gap-2">
                    <input
                      value={value.label}
                      onChange={(e) =>
                        setOptions((prev) =>
                          prev.map((o, i) => (i === oi ? { ...o, values: o.values.map((v, j) => (j === vi ? { ...v, label: e.target.value } : v)) } : o))
                        )
                      }
                      placeholder={vi === 0 ? "e.g. Small" : "Another choice"}
                      maxLength={40}
                      className="flex-1 min-w-0 h-9 bg-surface border border-border rounded-lg px-3 text-sm text-foreground focus:outline-none focus:border-white/30"
                    />
                    <input
                      value={value.price_delta}
                      onChange={(e) =>
                        setOptions((prev) =>
                          prev.map((o, i) => (i === oi ? { ...o, values: o.values.map((v, j) => (j === vi ? { ...v, price_delta: e.target.value } : v)) } : o))
                        )
                      }
                      type="number"
                      step="0.01"
                      placeholder="+₦0"
                      aria-label="Extra price"
                      className="w-24 h-9 bg-surface border border-border rounded-lg px-3 text-sm text-foreground focus:outline-none focus:border-white/30"
                    />
                    <button
                      type="button"
                      onClick={() => setOptions((prev) => prev.map((o, i) => (i === oi ? { ...o, values: o.values.filter((_, j) => j !== vi) } : o)))}
                      aria-label="Remove choice"
                      className="p-1.5 text-muted hover:text-danger cursor-pointer"
                    >
                      <X size={14} />
                    </button>
                  </div>
                ))}
                <button
                  type="button"
                  onClick={() => setOptions((prev) => prev.map((o, i) => (i === oi ? { ...o, values: [...o.values, { label: "", price_delta: "" }] } : o)))}
                  className="text-xs text-muted hover:text-white flex items-center gap-1 cursor-pointer"
                >
                  <Plus size={12} /> Add choice
                </button>
              </div>
            ))}
            {options.length < 3 && (
              <button
                type="button"
                onClick={() => setOptions((prev) => [...prev, { name: "", values: [{ label: "", price_delta: "" }] }])}
                className="w-full h-10 rounded-xl border border-dashed border-border text-sm text-muted hover:text-white hover:border-white/30 flex items-center justify-center gap-1 cursor-pointer"
              >
                <Plus size={14} /> Add an option
              </button>
            )}
          </div>
        </div>
      )}

      {/* Sticks to the bottom of the dialog so Save is always reachable on phones. */}
      <div className="sticky bottom-0 z-10 -mx-5 sm:-mx-6 px-5 sm:px-6 py-3 bg-surface border-t border-border flex gap-3">
        <Button type="button" variant="secondary" onClick={onCancel} className="flex-1">Cancel</Button>
        <Button type="submit" isLoading={isLoading} disabled={uploading > 0} className="flex-1">
          {featured && <Star size={14} />}
          {product ? "Save changes" : "Add Product"}
        </Button>
      </div>
    </form>
  );
}
