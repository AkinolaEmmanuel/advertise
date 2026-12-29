import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createOrderSchema } from "@/lib/api/public-write";
import { rateLimit } from "@/lib/rate-limit";

type CatalogueRow = { id: string; name: string; price: number | string; quantity: number | null };

/**
 * Logs a WhatsApp / bank-transfer order. Money moves directly between shopper and seller,
 * but the record must reflect real catalogue prices and stock: items with a product_id are
 * re-priced from the database, and quantities beyond what's in stock are refused.
 * Stock itself is reduced when the seller confirms the order (PATCH /api/orders/[id]).
 */
export async function POST(request: Request) {
  const limited = rateLimit(request, "orders", 10, 60_000);
  if (limited) return limited;

  try {
    const parsed = createOrderSchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid order payload" }, { status: 400 });
    }

    const { brand_id, customer_name, customer_phone, items } = parsed.data;
    const supabase = createAdminClient();

    const { data: brand, error: brandError } = await supabase
      .from("brands")
      .select("id, is_flagged")
      .eq("id", brand_id)
      .maybeSingle();

    if (brandError || !brand) {
      return NextResponse.json({ error: "Store not found" }, { status: 404 });
    }
    if (brand.is_flagged) {
      return NextResponse.json({ error: "Store unavailable" }, { status: 403 });
    }

    const productIds = [...new Set(items.flatMap((item) => (item.product_id ? [item.product_id] : [])))];
    let catalogue: CatalogueRow[] = [];
    if (productIds.length) {
      const { data, error } = await supabase
        .from("products")
        .select("id, name, price, quantity")
        .eq("brand_id", brand_id)
        .eq("is_active", true)
        .in("id", productIds);
      if (error) throw error;
      catalogue = (data ?? []) as CatalogueRow[];
    }
    const byId = new Map(catalogue.map((product) => [product.id, product]));

    const pricedItems = [];
    for (const item of items) {
      if (!item.product_id) {
        pricedItems.push(item);
        continue;
      }
      const product = byId.get(item.product_id);
      if (!product) {
        return NextResponse.json({ error: `"${item.name}" is no longer available` }, { status: 400 });
      }
      const stock = product.quantity ?? -1;
      if (stock >= 0 && item.quantity > stock) {
        return NextResponse.json(
          { error: stock === 0 ? `"${product.name}" is sold out` : `Only ${stock} of "${product.name}" left` },
          { status: 409 }
        );
      }
      pricedItems.push({ product_id: product.id, name: product.name, quantity: item.quantity, price: Number(product.price) });
    }

    const total = Math.round(pricedItems.reduce((sum, item) => sum + item.price * item.quantity, 0) * 100) / 100;

    const { error: insertError } = await supabase.from("orders").insert({
      brand_id,
      customer_name: customer_name.trim(),
      customer_phone: customer_phone?.trim() || null,
      total_amount: total,
      items: pricedItems,
      status: "pending",
    });

    if (insertError) {
      console.error("Order insert error:", insertError);
      return NextResponse.json({ error: "Failed to save order" }, { status: 500 });
    }

    return NextResponse.json({ success: true, total_amount: total });
  } catch (error) {
    console.error("Orders API error:", error);
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }
}
