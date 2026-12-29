import { createClient } from "@/lib/supabase/server";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import Link from "next/link";
import type { Category, Product } from "@/lib/types";
import { productImages, sortProducts } from "@/lib/catalogue";
import { formatPrice } from "@/lib/utils";
import { getAppUrl } from "@/lib/env";
import StorefrontContent from "./StorefrontContent";

interface Props {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ c?: string; p?: string }>;
}

/** Link previews (WhatsApp, Instagram, X): the shared product if ?p= is set, else the store. */
export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { slug } = await params;
  const { p } = await searchParams;
  const supabase = await createClient();
  const { data: brand } = await supabase
    .from("brands")
    .select("id, name, bio, logo_url, banner_url")
    .eq("slug", slug)
    .maybeSingle();
  if (!brand) return { title: "Not Found" };

  const storeUrl = `${getAppUrl()}/${slug}`;
  if (p) {
    const { data: product } = await supabase
      .from("products")
      .select("id, name, description, price, image_url, images")
      .eq("id", p)
      .eq("brand_id", brand.id)
      .eq("is_active", true)
      .maybeSingle();
    if (product) {
      const image = productImages(product)[0];
      const title = `${product.name} · ${formatPrice(product.price)} — ${brand.name}`;
      const description = product.description?.slice(0, 160) || `Order ${product.name} from ${brand.name} on pòlówó`;
      return {
        title,
        description,
        openGraph: { title, description, url: `${storeUrl}?p=${product.id}`, images: image ? [image] : undefined },
        twitter: { card: image ? "summary_large_image" : "summary", title, description, images: image ? [image] : undefined },
      };
    }
  }

  const title = `${brand.name} — pòlówó`;
  const description = brand.bio || `Browse ${brand.name}'s products on pòlówó`;
  const image = brand.banner_url || brand.logo_url || undefined;
  return {
    title,
    description,
    openGraph: { title, description, url: storeUrl, images: image ? [image] : undefined },
    twitter: { card: brand.banner_url ? "summary_large_image" : "summary", title, description, images: image ? [image] : undefined },
  };
}

export default async function StorefrontPage({ params, searchParams }: Props) {
  const { slug } = await params;
  const { c, p } = await searchParams;
  const supabase = await createClient();

  const { data: brand } = await supabase
    .from("brands")
    .select("*, products(*), categories(*)")
    .eq("slug", slug)
    .single();

  if (!brand) notFound();

  if (brand.is_flagged) {
    return (
      <div className="min-h-screen bg-black flex flex-col items-center justify-center p-6 text-center">
        <h1 className="text-4xl font-bold text-white mb-4">pòlówó Unavailable</h1>
        <p className="text-muted max-w-md">
          This account has been suspended by the platform administrators.
        </p>
        <Link href="/" className="mt-8 text-primary font-medium hover:underline">← Back to pòlówó</Link>
      </div>
    );
  }

  const products = sortProducts(((brand.products || []) as Product[]).filter((product) => product.is_active));
  const categories = ((brand.categories || []) as Category[])
    .filter((category) => category.is_visible)
    .sort((a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name));

  return (
    <StorefrontContent
      brand={brand}
      products={products}
      categories={categories}
      initialCategory={c ?? null}
      initialProductId={p ?? null}
    />
  );
}
