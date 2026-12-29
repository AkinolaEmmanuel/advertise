"use client";

import { brandColors, withThemeDefaults } from "@/lib/brand-colors";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { Brand, Category, Product } from "@/lib/types";
import ProductGrid, { EmptyState } from "@/components/storefront/ProductGrid";
import ProductModal from "@/components/storefront/ProductModal";
import { logEvent } from "@/lib/analytics";
import { categorySlug } from "@/lib/catalogue";
import { useStorefront } from "./StorefrontContext";
import { Search } from "lucide-react";

interface StorefrontContentProps {
  brand: Brand;
  products: Product[];
  categories: Category[];
  initialCategory: string | null;
  initialProductId: string | null;
}

const ALL = "all";
const OTHER = "other";

/** Keep ?c= and ?p= in the address bar so the current view can be shared. */
function setQuery(key: "c" | "p", value: string | null) {
  const url = new URL(window.location.href);
  if (value) url.searchParams.set(key, value);
  else url.searchParams.delete(key);
  window.history.replaceState(window.history.state, "", url.toString());
}

export default function StorefrontContent({
  brand,
  products,
  categories,
  initialCategory,
  initialProductId,
}: StorefrontContentProps) {
  const theme = withThemeDefaults(brand.theme_settings);
  const isDark = theme.theme === "dark";
  const colors = brandColors(theme.primaryColor, isDark);
  const { searchQuery } = useStorefront();

  // Only categories that actually have products get a tab.
  const { tabs, byCategory, uncategorised } = useMemo(() => {
    const known = new Set(categories.map((c) => c.id));
    const map = new Map<string, Product[]>();
    const rest: Product[] = [];
    for (const product of products) {
      if (product.category_id && known.has(product.category_id)) {
        map.set(product.category_id, [...(map.get(product.category_id) ?? []), product]);
      } else {
        rest.push(product);
      }
    }
    return { tabs: categories.filter((c) => map.has(c.id)), byCategory: map, uncategorised: rest };
  }, [products, categories]);

  const slugToTab = useMemo(() => {
    const m = new Map<string, string>();
    for (const c of tabs) m.set(categorySlug(c), c.id);
    m.set(OTHER, OTHER);
    return m;
  }, [tabs]);

  const [active, setActive] = useState<string>(() => (initialCategory && slugToTab.get(initialCategory)) || ALL);
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(
    () => products.find((p) => p.id === initialProductId) ?? null
  );

  useEffect(() => {
    if (initialProductId && !products.some((p) => p.id === initialProductId)) setQuery("p", null);
  }, [initialProductId, products]);

  const openProduct = useCallback(
    (product: Product) => {
      setSelectedProduct(product);
      setQuery("p", product.id);
      logEvent(brand.id, "product_click", product.id);
    },
    [brand.id]
  );

  function closeProduct() {
    setSelectedProduct(null);
    setQuery("p", null);
  }

  function chooseTab(id: string) {
    setActive(id);
    const category = tabs.find((c) => c.id === id);
    setQuery("c", id === ALL ? null : id === OTHER ? OTHER : category ? categorySlug(category) : null);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  const query = searchQuery.trim().toLowerCase();
  const searchResults = query
    ? products.filter(
        (p) => p.name.toLowerCase().includes(query) || (p.description ?? "").toLowerCase().includes(query)
      )
    : null;

  const featured = products.filter((p) => p.is_featured);
  const hasTabs = tabs.length > 0;
  const gridProps = { onProductClick: openProduct, primaryColor: theme.primaryColor, isDark };

  let body: React.ReactNode;
  if (products.length === 0) {
    body = <EmptyState isDark={isDark} />;
  } else if (searchResults) {
    body = searchResults.length ? (
      <ProductGrid products={searchResults} {...gridProps} />
    ) : (
      <div className="flex flex-col items-center justify-center py-20 text-center animate-fade-in">
        <div className={`w-16 h-16 rounded-full flex items-center justify-center mb-4 ${isDark ? "bg-white/5" : "bg-black/5"}`}>
          <Search size={28} className="text-muted" />
        </div>
        <h3 className={`text-lg font-bold mb-1 ${isDark ? "text-white" : "text-black"}`}>No results found</h3>
        <p className="text-muted text-sm">No matches for &ldquo;{searchQuery}&rdquo;</p>
      </div>
    );
  } else if (active !== ALL) {
    const list = active === OTHER ? uncategorised : byCategory.get(active) ?? [];
    body = <ProductGrid products={list} {...gridProps} />;
  } else {
    body = (
      <div className="space-y-12">
        {featured.length > 0 && products.length > featured.length && (
          <Section title="Featured" isDark={isDark}>
            <ProductGrid products={featured} {...gridProps} />
          </Section>
        )}
        {hasTabs ? (
          <>
            {tabs.map((category) => (
              <Section
                key={category.id}
                title={category.name}
                isDark={isDark}
                onMore={() => chooseTab(category.id)}
                count={byCategory.get(category.id)!.length}
              >
                <ProductGrid products={byCategory.get(category.id)!} {...gridProps} />
              </Section>
            ))}
            {uncategorised.length > 0 && (
              <Section title="More" isDark={isDark}>
                <ProductGrid products={uncategorised} {...gridProps} />
              </Section>
            )}
          </>
        ) : (
          <ProductGrid products={products} {...gridProps} />
        )}
      </div>
    );
  }

  return (
    <>
      {hasTabs && !searchResults && (
        <nav
          aria-label="Categories"
          className={`sticky top-[73px] z-20 -mx-6 px-6 py-3 mb-8 backdrop-blur-md ${isDark ? "bg-black/80" : "bg-neutral-50/90"}`}
        >
          <div className="flex gap-2 overflow-x-auto no-scrollbar">
            {[{ id: ALL, name: "All" }, ...tabs, ...(uncategorised.length ? [{ id: OTHER, name: "More" }] : [])].map((tab) => {
              const selected = active === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => chooseTab(tab.id)}
                  className={`shrink-0 px-4 py-2 rounded-full text-xs font-bold uppercase tracking-wider border transition-colors cursor-pointer ${
                    selected ? "" : isDark ? "border-white/10 text-white/70 hover:text-white" : "border-black/10 text-black/60 hover:text-black"
                  }`}
                  style={selected ? { backgroundColor: colors.primary, color: colors.onPrimary, borderColor: colors.primary } : undefined}
                  aria-pressed={selected}
                >
                  {tab.name}
                </button>
              );
            })}
          </div>
        </nav>
      )}

      {body}

      {selectedProduct && (
        <ProductModal
          product={selectedProduct}
          brand={brand}
          onClose={closeProduct}
          primaryColor={theme.primaryColor}
          isDark={isDark}
        />
      )}
    </>
  );
}

function Section({
  title,
  isDark,
  children,
  onMore,
  count,
}: {
  title: string;
  isDark: boolean;
  children: React.ReactNode;
  onMore?: () => void;
  count?: number;
}) {
  return (
    <section className="space-y-4">
      <div className="flex items-end justify-between gap-4">
        <h2 className={`text-sm font-black uppercase tracking-widest ${isDark ? "text-white" : "text-black"}`}>{title}</h2>
        {onMore && count !== undefined && count > 4 && (
          <button type="button" onClick={onMore} className="text-xs text-muted hover:underline cursor-pointer">
            See all {count}
          </button>
        )}
      </div>
      {children}
    </section>
  );
}
