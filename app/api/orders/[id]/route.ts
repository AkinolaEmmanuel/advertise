import { NextResponse } from "next/server";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

const statusSchema = z.object({ status: z.enum(["pending", "confirmed", "delivered", "cancelled"]) });

/** Statuses in which the order's items count as sold (stock already taken out). */
const HOLDS_STOCK = new Set(["confirmed", "delivered"]);

type OrderItem = { product_id?: string; quantity?: number };

/**
 * Seller changes an order's status. Moving into confirmed/delivered takes the items out of
 * stock; moving back out (cancelled or pending) puts them back. Products without stock
 * tracking (quantity -1) are untouched.
 */
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const parsed = statusSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid status" }, { status: 400 });

  const { id } = await params;
  const admin = createAdminClient();

  const { data: brand } = await admin.from("brands").select("id, is_flagged").eq("user_id", user.id).maybeSingle();
  if (!brand) return NextResponse.json({ error: "Store not found" }, { status: 404 });
  if (brand.is_flagged) return NextResponse.json({ error: "This account has been suspended" }, { status: 403 });

  const { data: order } = await admin
    .from("orders")
    .select("id, status, items")
    .eq("id", id)
    .eq("brand_id", brand.id)
    .maybeSingle();
  if (!order) return NextResponse.json({ error: "Order not found" }, { status: 404 });

  const next = parsed.data.status;
  const wasHolding = HOLDS_STOCK.has(order.status);
  const willHold = HOLDS_STOCK.has(next);
  const direction = !wasHolding && willHold ? -1 : wasHolding && !willHold ? 1 : 0;

  const { data: updated, error } = await admin
    .from("orders")
    .update({ status: next, updated_at: new Date().toISOString() })
    .eq("id", order.id)
    .eq("status", order.status) // ignore double clicks racing each other
    .select("*")
    .maybeSingle();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!updated) return NextResponse.json({ error: "Order was changed elsewhere. Refresh and try again." }, { status: 409 });

  if (direction !== 0) {
    const counts = new Map<string, number>();
    for (const item of (order.items ?? []) as OrderItem[]) {
      if (item.product_id && item.quantity) counts.set(item.product_id, (counts.get(item.product_id) ?? 0) + item.quantity);
    }
    for (const [productId, quantity] of counts) {
      const { data: product } = await admin
        .from("products")
        .select("quantity, made_to_order")
        .eq("id", productId)
        .eq("brand_id", brand.id)
        .maybeSingle();
      // Untracked (-1) and made-to-order products have no stock to move.
      if (!product || product.made_to_order || product.quantity === null || product.quantity < 0) continue;
      await admin
        .from("products")
        .update({ quantity: Math.max(0, product.quantity + direction * quantity), updated_at: new Date().toISOString() })
        .eq("id", productId)
        .eq("brand_id", brand.id);
    }
  }

  return NextResponse.json(updated);
}
