"use client";

import { useCallback, useEffect, useState } from "react";
import { useDashboard } from "../layout";
import { createClient } from "@/lib/supabase/client";
import { ShoppingBag, ChevronRight, Clock, CheckCircle2, XCircle, Truck } from "lucide-react";
import { formatPrice } from "@/lib/utils";
import toast from "react-hot-toast";

interface Order {
  id: string;
  customer_name: string;
  customer_phone: string;
  total_amount: number;
  status: "pending" | "confirmed" | "delivered" | "cancelled";
  items: { name: string; quantity: number; price: number; product_id?: string }[];
  note?: string | null;
  needed_by?: string | null;
  delivery_method?: string | null;
  delivery_fee?: number | null;
  created_at: string;
}

function niceDate(iso: string) {
  const d = new Date(iso.length === 10 ? `${iso}T12:00:00` : iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString("en-NG", { weekday: "short", day: "numeric", month: "short" });
}

const PAGE_SIZE = 50;

export default function OrdersPage() {
  const { brand } = useDashboard();
  const [orders, setOrders] = useState<Order[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [hasMore, setHasMore] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  const fetchPage = useCallback(
    async (offset: number) => {
      const supabase = createClient();
      const { data, error } = await supabase
        .from("orders")
        .select("*")
        .eq("brand_id", brand.id)
        .order("created_at", { ascending: false })
        .range(offset, offset + PAGE_SIZE - 1);
      if (error) {
        toast.error("Couldn't load orders. Please refresh.");
        return [];
      }
      const rows = (data ?? []) as Order[];
      setHasMore(rows.length === PAGE_SIZE);
      return rows;
    },
    [brand.id]
  );

  useEffect(() => {
    let cancelled = false;
    fetchPage(0).then((rows) => {
      if (cancelled) return;
      setOrders(rows);
      setIsLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [fetchPage]);

  async function loadMore() {
    setIsLoadingMore(true);
    const rows = await fetchPage(orders.length);
    setOrders((prev) => [...prev, ...rows.filter((row) => !prev.some((o) => o.id === row.id))]);
    setIsLoadingMore(false);
  }

  /** Goes through the API so confirming takes items out of stock and cancelling puts them back. */
  async function updateStatus(orderId: string, status: Order["status"]) {
    if (updatingId) return;
    setUpdatingId(orderId);
    try {
      const res = await fetch(`/api/orders/${orderId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        toast.error(typeof data?.error === "string" ? data.error : "Status update failed");
        return;
      }
      toast.success(`Order ${status}`);
      setOrders((prev) => prev.map((o) => (o.id === orderId ? { ...o, status } : o)));
    } catch {
      toast.error("Status update failed. Check your connection.");
    } finally {
      setUpdatingId(null);
    }
  }

  return (
    <div className="space-y-8 animate-fade-in">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold text-white tracking-tight">Order Logs</h1>
          <p className="text-muted mt-1">Track and manage your pòlówó sales.</p>
        </div>
      </div>

      {isLoading ? (
        <div className="space-y-4">
          {[...Array(3)].map((_, i) => (
            <div key={i} className="h-24 w-full bg-white/5 rounded-2xl animate-pulse" />
          ))}
        </div>
      ) : orders.length === 0 ? (
        <div className="bg-surface border border-white/5 rounded-3xl p-20 flex flex-col items-center justify-center text-center">
           <div className="w-16 h-16 rounded-full bg-white/5 flex items-center justify-center mb-4 text-muted/30">
             <ShoppingBag size={32} />
           </div>
           <h3 className="text-xl font-bold text-white">No Sales Yet</h3>
           <p className="text-muted max-w-sm mt-2">
             Once customers start ordering from your pòlówó, their details will appear here.
           </p>
        </div>
      ) : (
        <div className="space-y-4">
          {orders.map((order) => (
            <div key={order.id} className="bg-surface border border-white/5 rounded-2xl p-6 group">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
                <div className="space-y-1">
                  <div className="flex items-center gap-3">
                    <span className="text-xs font-bold text-muted uppercase tracking-widest bg-white/5 px-2 py-1 rounded">
                      #{order.id.slice(0, 8)}
                    </span>
                    <span className={`text-[10px] h-5 px-2 flex items-center rounded-full font-bold uppercase tracking-wider ${
                      order.status === 'delivered' ? 'bg-green-500/10 text-green-400' : 
                      order.status === 'confirmed' ? 'bg-primary/10 text-primary' :
                      order.status === 'cancelled' ? 'bg-danger/10 text-danger' : 'bg-white/10 text-muted'
                    }`}>
                      {order.status}
                    </span>
                  </div>
                  <h3 className="text-lg font-bold text-white">{order.customer_name}</h3>
                  <p className="text-sm text-muted">
                    {order.customer_phone}
                    <span className="text-xs"> · {niceDate(order.created_at)}</span>
                  </p>
                  <ul className="pt-2 space-y-0.5">
                    {(order.items ?? []).map((item, i) => (
                      <li key={i} className="text-sm text-white/80">
                        {item.quantity}× {item.name} <span className="text-muted">— {formatPrice(item.price * item.quantity)}</span>
                      </li>
                    ))}
                    {order.delivery_method && (
                      <li className="text-sm text-white/80">
                        🚚 {order.delivery_method}{" "}
                        <span className="text-muted">— {order.delivery_fee ? formatPrice(Number(order.delivery_fee)) : "Free"}</span>
                      </li>
                    )}
                  </ul>
                  {order.needed_by && <p className="text-sm text-amber-300 pt-1">📅 Needed by {niceDate(order.needed_by)}</p>}
                  {order.note && <p className="text-sm text-muted whitespace-pre-line pt-1">📝 {order.note}</p>}
                </div>

                <div className="flex items-center gap-8">
                  <div className="text-right">
                    <p className="text-xs text-muted uppercase tracking-widest font-bold">Total</p>
                    <p className="text-xl font-bold text-white">{formatPrice(order.total_amount)}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button 
                      onClick={() => updateStatus(order.id, 'confirmed')}
                      disabled={updatingId === order.id || order.status === 'confirmed'}
                      className="p-2.5 rounded-xl bg-white/5 text-muted hover:text-primary transition-colors cursor-pointer"
                      title="Confirm Order"
                    >
                      <CheckCircle2 size={18} />
                    </button>
                    <button 
                      onClick={() => updateStatus(order.id, 'delivered')}
                      disabled={updatingId === order.id || order.status === 'delivered'}
                      className="p-2.5 rounded-xl bg-white/5 text-muted hover:text-green-400 transition-colors cursor-pointer"
                      title="Mark Delivered"
                    >
                      <Truck size={18} />
                    </button>
                    <button 
                      onClick={() => updateStatus(order.id, 'cancelled')}
                      disabled={updatingId === order.id || order.status === 'cancelled'}
                      className="p-2.5 rounded-xl bg-white/5 text-muted hover:text-danger transition-colors cursor-pointer"
                      title="Cancel Order"
                    >
                      <XCircle size={18} />
                    </button>
                  </div>
                </div>
              </div>
            </div>
          ))}
          {hasMore && (
            <button
              type="button"
              onClick={loadMore}
              disabled={isLoadingMore}
              className="w-full py-3 rounded-2xl bg-white/5 text-sm text-muted hover:text-white transition-colors cursor-pointer disabled:opacity-50"
            >
              {isLoadingMore ? "Loading..." : "Load older orders"}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
