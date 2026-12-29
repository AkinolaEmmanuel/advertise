import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createOrderSchema } from "@/lib/api/public-write";
import { rateLimit } from "@/lib/rate-limit";
import { describeOptions, earliestReadyDate, priceWithOptions } from "@/lib/catalogue";
import type { DeliveryZone, ProductOption } from "@/lib/types";

type CatalogueRow = {
  id: string;
  name: string;
  price: number | string;
  quantity: number | null;
  options: ProductOption[] | null;
  made_to_order: boolean | null;
  lead_time_days: number | null;
};

/**
 * Logs a WhatsApp / bank-transfer order. Money moves directly between shopper and seller,
 * but the record must reflect real catalogue prices, option prices, the store's own delivery
 * fees and stock: nothing price-related from the browser is trusted.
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

    const { brand_id, customer_name, customer_phone, items, delivery_method, delivery_address, note, needed_by } = parsed.data;
    const supabase = createAdminClient();

    const { data: brand, error: brandError } = await supabase
      .from("brands")
      .select("id, is_flagged, accepting_orders, delivery_zones, pickup_enabled, pickup_address, order_notes_enabled, needed_by_enabled")
      .eq("id", brand_id)
      .maybeSingle();

    if (brandError || !brand) {
      return NextResponse.json({ error: "Store not found" }, { status: 404 });
    }
    if (brand.is_flagged) {
      return NextResponse.json({ error: "Store unavailable" }, { status: 403 });
    }
    if (brand.accepting_orders === false) {
      return NextResponse.json({ error: "This store isn't taking orders right now" }, { status: 403 });
    }

    const productIds = [...new Set(items.flatMap((item) => (item.product_id ? [item.product_id] : [])))];
    let catalogue: CatalogueRow[] = [];
    if (productIds.length) {
      const { data, error } = await supabase
        .from("products")
        .select("id, name, price, quantity, options, made_to_order, lead_time_days")
        .eq("brand_id", brand_id)
        .eq("is_active", true)
        .in("id", productIds);
      if (error) throw error;
      catalogue = (data ?? []) as CatalogueRow[];
    }
    const byId = new Map(catalogue.map((product) => [product.id, product]));

    // Stock is per product, so add up every size/colour line of the same product.
    const wanted = new Map<string, number>();
    for (const item of items) {
      if (item.product_id) wanted.set(item.product_id, (wanted.get(item.product_id) ?? 0) + item.quantity);
    }

    let leadDays = 0;
    const pricedItems = [];
    for (const item of items) {
      if (!item.product_id) {
        pricedItems.push({ name: item.name, quantity: item.quantity, price: item.price });
        continue;
      }
      const product = byId.get(item.product_id);
      if (!product) {
        return NextResponse.json({ error: `"${item.name}" is no longer available` }, { status: 400 });
      }
      const priced = priceWithOptions({ price: Number(product.price), options: product.options }, item.options ?? {});
      if (!priced.ok) {
        return NextResponse.json({ error: `${product.name}: ${priced.error}` }, { status: 400 });
      }
      const stock = product.quantity ?? -1;
      const total = wanted.get(product.id) ?? item.quantity;
      if (!product.made_to_order && stock >= 0 && total > stock) {
        return NextResponse.json(
          { error: stock === 0 ? `"${product.name}" is sold out` : `Only ${stock} of "${product.name}" left` },
          { status: 409 }
        );
      }
      if (product.made_to_order) leadDays = Math.max(leadDays, product.lead_time_days ?? 0);
      const options = item.options && Object.keys(item.options).length ? item.options : undefined;
      pricedItems.push({
        product_id: product.id,
        name: options ? `${product.name} (${describeOptions(options)})` : product.name,
        options,
        quantity: item.quantity,
        price: priced.price,
      });
    }

    // Delivery fee comes from the store's settings, never from the browser.
    const zones = (Array.isArray(brand.delivery_zones) ? brand.delivery_zones : []) as DeliveryZone[];
    const choices = [
      ...(brand.pickup_enabled ? [{ name: "Pickup", fee: 0 }] : []),
      ...zones.filter((z) => z?.name).map((z) => ({ name: z.name, fee: Math.max(0, Number(z.fee) || 0) })),
    ];
    let deliveryFee = 0;
    let deliveryMethod: string | null = null;
    if (choices.length) {
      const choice = choices.find((c) => c.name === delivery_method);
      if (!choice) return NextResponse.json({ error: "Please choose delivery or pickup" }, { status: 400 });
      deliveryFee = choice.fee;
      deliveryMethod = choice.name === "Pickup" ? "Pickup" : `Delivery: ${choice.name}`;
    }

    const asksDate = Boolean(brand.needed_by_enabled) || leadDays > 0;
    let neededBy: string | null = null;
    if (asksDate && needed_by) {
      // One day of slack for shoppers in a different time zone from the server.
      if (needed_by < earliestReadyDate(leadDays - 1)) {
        return NextResponse.json({ error: "Please pick a later date" }, { status: 400 });
      }
      neededBy = needed_by;
    }

    const noteParts = [
      brand.order_notes_enabled && note?.trim() ? note.trim() : null,
      deliveryMethod && deliveryMethod !== "Pickup" && delivery_address?.trim() ? `Address: ${delivery_address.trim()}` : null,
    ].filter(Boolean);

    const itemsTotal = pricedItems.reduce((sum, item) => sum + item.price * item.quantity, 0);
    const total = Math.round((itemsTotal + deliveryFee) * 100) / 100;

    const { error: insertError } = await supabase.from("orders").insert({
      brand_id,
      customer_name: customer_name.trim(),
      customer_phone: customer_phone?.trim() || null,
      total_amount: total,
      items: pricedItems,
      status: "pending",
      note: noteParts.length ? noteParts.join("\n") : null,
      needed_by: neededBy,
      delivery_method: deliveryMethod,
      delivery_fee: deliveryFee,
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
