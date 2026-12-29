import { NextResponse } from "next/server";

const buckets = new Map<string, { count: number; resetAt: number }>();

function clientIp(request: Request) {
  return request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || request.headers.get("x-real-ip") || "unknown";
}

/**
 * Best-effort per-IP limit, kept per server instance. Returns a 429 response when the
 * caller is over the limit, otherwise null. Limits are generous because many Nigerian
 * mobile users share carrier IPs.
 */
export function rateLimit(request: Request, name: string, max: number, windowMs: number) {
  const key = `${name}:${clientIp(request)}`;
  const now = Date.now();
  let bucket = buckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    bucket = { count: 0, resetAt: now + windowMs };
    buckets.set(key, bucket);
    if (buckets.size > 10_000) {
      for (const [k, b] of buckets) if (b.resetAt <= now) buckets.delete(k);
    }
  }
  bucket.count += 1;
  if (bucket.count <= max) return null;
  return NextResponse.json(
    { error: "Too many requests. Please try again shortly." },
    { status: 429, headers: { "Retry-After": String(Math.ceil((bucket.resetAt - now) / 1000)) } }
  );
}
