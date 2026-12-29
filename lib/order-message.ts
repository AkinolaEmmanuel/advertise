import { describeOptions } from "./catalogue";
import type { SelectedOptions } from "./types";
import { formatPrice } from "./utils";

export interface OrderSummary {
  brandName: string;
  customerName: string;
  customerPhone?: string;
  items: { name: string; options?: SelectedOptions; quantity: number; unitPrice: number }[];
  delivery?: { method: string; fee: number; address?: string | null } | null;
  note?: string;
  noteLabel?: string;
  neededBy?: string;
}

function niceDate(iso: string) {
  const d = new Date(`${iso}T12:00:00`);
  return Number.isNaN(d.getTime())
    ? iso
    : d.toLocaleDateString("en-NG", { weekday: "short", day: "numeric", month: "short", year: "numeric" });
}

export function orderTotals(summary: Pick<OrderSummary, "items" | "delivery">) {
  const subtotal = summary.items.reduce((sum, i) => sum + i.unitPrice * i.quantity, 0);
  const fee = summary.delivery?.fee ?? 0;
  return { subtotal, fee, total: subtotal + fee };
}

/** The text a shopper sends to the seller on WhatsApp (order or transfer receipt). */
export function orderMessage(summary: OrderSummary, kind: "order" | "receipt"): string {
  const { subtotal, fee, total } = orderTotals(summary);
  const lines: string[] = [];
  lines.push(kind === "order" ? `🛒 *New Order — ${summary.brandName}*` : `📋 *Payment Receipt — ${summary.brandName}*`, "");
  lines.push(`👤 *Customer:* ${summary.customerName.trim()}`);
  if (summary.customerPhone?.trim()) lines.push(`📞 *Phone:* ${summary.customerPhone.trim()}`);
  lines.push("", "*Items:*");
  summary.items.forEach((item, i) => {
    const opts = item.options && Object.keys(item.options).length ? ` (${describeOptions(item.options)})` : "";
    lines.push(`${i + 1}. ${item.name}${opts} × ${item.quantity} — ${formatPrice(item.unitPrice * item.quantity)}`);
  });
  lines.push("");
  if (summary.delivery) {
    lines.push(`*Subtotal:* ${formatPrice(subtotal)}`);
    lines.push(`🚚 *${summary.delivery.method}:* ${fee ? formatPrice(fee) : "Free"}`);
    if (summary.delivery.address) lines.push(`📍 ${summary.delivery.address}`);
  }
  lines.push(`💰 *Total: ${formatPrice(total)}*`);
  if (summary.neededBy) lines.push("", `📅 *Needed by:* ${niceDate(summary.neededBy)}`);
  if (summary.note?.trim()) lines.push("", `📝 *${summary.noteLabel?.trim() || "Note"}:* ${summary.note.trim()}`);
  lines.push("", kind === "order" ? "Sent via pòlówó" : "I have made payment. Please confirm.");
  return lines.join("\n");
}
