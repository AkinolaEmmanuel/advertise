"use client";

import { useEffect, useState, useCallback, useMemo } from "react";
import { useDashboard } from "../layout";
import { createClient } from "@/lib/supabase/client";
import { removeBrandImage } from "@/lib/image-upload";
import type { Category, Product } from "@/lib/types";
import { productImages, sortProducts } from "@/lib/catalogue";
import ProductCard from "@/components/dashboard/ProductCard";
import ProductForm from "@/components/dashboard/ProductForm";
import CategoryManager from "@/components/dashboard/CategoryManager";
import Modal from "@/components/ui/Modal";
import Button from "@/components/ui/Button";
import { Plus, Package, Tags, X } from "lucide-react";
import toast from "react-hot-toast";

const ALL = "all";
const NONE = "none";

export default function ProductsPage() {
  const { brand } = useDashboard();
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [isCategoriesOpen, setIsCategoriesOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [filter, setFilter] = useState(ALL);
  const [selected, setSelected] = useState<Set<string>>(new Set());

  const fetchCatalogue = useCallback(async () => {
    const supabase = createClient();
    const [{ data }, { data: cats }] = await Promise.all([
      supabase.from("products").select("*").eq("brand_id", brand.id),
      supabase.from("categories").select("*").eq("brand_id", brand.id).order("sort_order"),
    ]);
    return { products: data ? sortProducts(data as Product[]) : null, categories: (cats as Category[] | null) ?? null };
  }, [brand.id]);

  const applyCatalogue = useCallback((result: Awaited<ReturnType<typeof fetchCatalogue>>) => {
    if (result.products) setProducts(result.products);
    if (result.categories) setCategories(result.categories);
    setLoading(false);
  }, []);

  const loadProducts = useCallback(() => fetchCatalogue().then(applyCatalogue), [fetchCatalogue, applyCatalogue]);

  useEffect(() => {
    let cancelled = false;
    fetchCatalogue().then((result) => {
      if (!cancelled) applyCatalogue(result);
    });
    return () => {
      cancelled = true;
    };
  }, [fetchCatalogue, applyCatalogue]);

  const categoryName = useMemo(() => new Map(categories.map((c) => [c.id, c.name])), [categories]);
  const counts = useMemo(() => {
    const m = new Map<string, number>();
    for (const p of products) if (p.category_id) m.set(p.category_id, (m.get(p.category_id) ?? 0) + 1);
    return m;
  }, [products]);

  const visible = products.filter((p) =>
    filter === ALL ? true : filter === NONE ? !p.category_id || !categoryName.has(p.category_id) : p.category_id === filter
  );
  const topSortOrder = products.reduce((min, p) => Math.min(min, p.sort_order ?? 0), 0);

  async function patchProducts(ids: string[], patch: Partial<Product>, success: string) {
    const supabase = createClient();
    const { error } = await supabase.from("products").update(patch).in("id", ids).eq("brand_id", brand.id);
    if (error) {
      toast.error("Couldn't update products");
      return;
    }
    setProducts((prev) => prev.map((p) => (ids.includes(p.id) ? { ...p, ...patch } : p)));
    toast.success(success);
  }

  async function handleToggle(id: string, isActive: boolean) {
    const supabase = createClient();
    const { error } = await supabase.from("products").update({ is_active: isActive }).eq("id", id).eq("brand_id", brand.id);
    if (error) {
      toast.error("Failed to update");
      return;
    }
    setProducts((prev) => prev.map((p) => (p.id === id ? { ...p, is_active: isActive } : p)));
  }

  async function handleDelete(id: string) {
    if (!confirm("Delete this product? This cannot be undone.")) return;
    const supabase = createClient();
    const product = products.find((p) => p.id === id);
    const { error } = await supabase.from("products").delete().eq("id", id).eq("brand_id", brand.id);
    if (error) {
      toast.error("Failed to delete");
      return;
    }
    if (product) for (const url of productImages(product)) void removeBrandImage(supabase, url);
    setProducts((prev) => prev.filter((p) => p.id !== id));
    setSelected((prev) => {
      const next = new Set(prev);
      next.delete(id);
      return next;
    });
    toast.success("Product deleted");
  }

  /** Swap with the neighbour in the current view, then save the whole order (it's small). */
  async function handleMove(id: string, by: -1 | 1) {
    const index = visible.findIndex((p) => p.id === id);
    const neighbour = visible[index + by];
    if (!neighbour) return;
    const order = [...products];
    const a = order.findIndex((p) => p.id === id);
    const b = order.findIndex((p) => p.id === neighbour.id);
    [order[a], order[b]] = [order[b], order[a]];
    const renumbered = order.map((p, i) => ({ ...p, sort_order: i }));
    const changed = renumbered.filter((p) => products.find((q) => q.id === p.id)?.sort_order !== p.sort_order);
    setProducts(renumbered);
    const supabase = createClient();
    const results = await Promise.all(
      changed.map((p) => supabase.from("products").update({ sort_order: p.sort_order }).eq("id", p.id).eq("brand_id", brand.id))
    );
    if (results.some((r) => r.error)) toast.error("Couldn't save the new order");
  }

  function toggleSelect(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function handleFormSuccess() {
    setIsFormOpen(false);
    setEditingProduct(null);
    loadProducts();
  }

  const selectedIds = [...selected];

  return (
    <div className="space-y-6 animate-fade-in pb-24">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Products</h1>
          <p className="text-muted mt-1 text-sm">
            {products.length} product{products.length !== 1 ? "s" : ""}
            {categories.length ? ` · ${categories.length} categor${categories.length === 1 ? "y" : "ies"}` : ""}
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="secondary" onClick={() => setIsCategoriesOpen(true)}>
            <Tags size={16} />
            Categories
          </Button>
          <Button onClick={() => { setEditingProduct(null); setIsFormOpen(true); }}>
            <Plus size={16} />
            Add Product
          </Button>
        </div>
      </div>

      {categories.length > 0 && products.length > 0 && (
        <div className="flex gap-2 overflow-x-auto no-scrollbar -mx-1 px-1">
          {[{ id: ALL, name: "All" }, ...categories, { id: NONE, name: "No category" }].map((c) => (
            <button
              key={c.id}
              onClick={() => setFilter(c.id)}
              className={`shrink-0 px-3.5 py-1.5 rounded-full text-xs font-semibold border transition-colors cursor-pointer ${
                filter === c.id ? "bg-white text-black border-white" : "border-border text-muted hover:text-white"
              }`}
            >
              {c.name}
              {c.id !== ALL && c.id !== NONE && <span className="ml-1 opacity-60">{counts.get(c.id) ?? 0}</span>}
            </button>
          ))}
        </div>
      )}

      {loading ? (
        <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {[...Array(4)].map((_, i) => (
            <div key={i} className="bg-surface border border-border rounded-2xl overflow-hidden">
              <div className="aspect-square bg-surface-hover animate-pulse" />
              <div className="p-4 space-y-2">
                <div className="h-4 bg-surface-hover rounded animate-pulse w-2/3" />
                <div className="h-5 bg-surface-hover rounded animate-pulse w-1/3" />
              </div>
            </div>
          ))}
        </div>
      ) : products.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-20 text-center">
          <div className="w-20 h-20 rounded-2xl bg-primary/10 flex items-center justify-center mb-4">
            <Package size={32} className="text-primary" />
          </div>
          <h3 className="text-lg font-semibold text-foreground mb-1">No products yet</h3>
          <p className="text-muted text-sm mb-4">Add your first product to get your store live</p>
          <Button onClick={() => setIsFormOpen(true)}>
            <Plus size={16} />
            Add Product
          </Button>
        </div>
      ) : visible.length === 0 ? (
        <p className="text-sm text-muted text-center py-16">No products in this category yet.</p>
      ) : (
        <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {visible.map((product, i) => (
            <ProductCard
              key={product.id}
              product={product}
              categoryName={product.category_id ? categoryName.get(product.category_id) : null}
              selected={selected.has(product.id)}
              selecting={selected.size > 0}
              onSelect={toggleSelect}
              onToggle={handleToggle}
              onEdit={(p) => { setEditingProduct(p); setIsFormOpen(true); }}
              onDelete={handleDelete}
              onMove={handleMove}
              isFirst={i === 0}
              isLast={i === visible.length - 1}
            />
          ))}
        </div>
      )}

      {selected.size > 0 && (
        <div className="fixed bottom-20 lg:bottom-6 inset-x-4 lg:left-auto lg:right-8 lg:w-auto z-40 bg-surface border border-white/10 rounded-2xl shadow-2xl px-4 py-3 flex items-center gap-3 flex-wrap">
          <span className="text-sm font-semibold text-foreground">{selected.size} selected</span>
          <select
            defaultValue=""
            onChange={(e) => {
              const value = e.target.value;
              e.target.value = "";
              if (!value) return;
              void patchProducts(selectedIds, { category_id: value === NONE ? null : value }, "Moved");
            }}
            className="h-9 bg-surface-hover border border-border rounded-lg px-2 text-sm text-foreground cursor-pointer"
          >
            <option value="">Move to category…</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
            <option value={NONE}>No category</option>
          </select>
          <button onClick={() => void patchProducts(selectedIds, { is_active: true }, "Shown in store")} className="text-sm text-muted hover:text-white cursor-pointer">Show</button>
          <button onClick={() => void patchProducts(selectedIds, { is_active: false }, "Hidden from store")} className="text-sm text-muted hover:text-white cursor-pointer">Hide</button>
          <button onClick={() => setSelected(new Set())} aria-label="Clear selection" className="p-1 text-muted hover:text-white cursor-pointer"><X size={16} /></button>
        </div>
      )}

      <Modal
        isOpen={isFormOpen}
        onClose={() => { setIsFormOpen(false); setEditingProduct(null); }}
        title={editingProduct ? "Edit Product" : "Add Product"}
      >
        <ProductForm
          key={editingProduct?.id ?? "new"}
          brandId={brand.id}
          product={editingProduct}
          categories={categories}
          onCategoryCreated={(c) => setCategories((prev) => [...prev, c])}
          topSortOrder={topSortOrder}
          onSuccess={handleFormSuccess}
          onCancel={() => { setIsFormOpen(false); setEditingProduct(null); }}
        />
      </Modal>

      <Modal isOpen={isCategoriesOpen} onClose={() => setIsCategoriesOpen(false)} title="Categories">
        <CategoryManager brandId={brand.id} categories={categories} counts={counts} onChange={setCategories} />
      </Modal>
    </div>
  );
}
