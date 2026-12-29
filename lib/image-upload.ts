"use client";

import type { SupabaseClient } from "@supabase/supabase-js";

export const IMAGE_BUCKET = "product-images";

/** Supabase's per-file ceiling on the free plan. Images are resized long before this. */
const MAX_UPLOAD_BYTES = 50 * 1024 * 1024;

const HEIC_TYPES = new Set(["image/heic", "image/heif", "image/heic-sequence", "image/heif-sequence"]);

function isHeic(file: File) {
  return HEIC_TYPES.has(file.type.toLowerCase()) || /\.(heic|heif)$/i.test(file.name);
}

/** Accepts anything that looks like an image, including iPhone HEIC files with an empty MIME type. */
export function isImageFile(file: File) {
  return file.type.startsWith("image/") || isHeic(file) || /\.(jpe?g|png|webp|gif|avif|bmp|tiff?|svg)$/i.test(file.name);
}

async function decode(blob: Blob): Promise<CanvasImageSource & { width: number; height: number }> {
  if (typeof createImageBitmap === "function") {
    try {
      return await createImageBitmap(blob);
    } catch {
      // Fall through to <img>, which some browsers decode more formats with (e.g. SVG).
    }
  }
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image();
    img.decoding = "async";
    img.src = url;
    await img.decode();
    return img;
  } finally {
    URL.revokeObjectURL(url);
  }
}

function toBlob(canvas: HTMLCanvasElement, type: string, quality: number) {
  return new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality));
}

/**
 * Turns whatever the merchant picked into a web-friendly image:
 * HEIC is converted, large photos are scaled down to `maxDimension` and re-encoded
 * (WebP, or JPEG where WebP encoding is unavailable). GIFs are kept as-is to keep animation.
 */
export async function prepareImage(file: File, maxDimension = 1600): Promise<{ blob: Blob; ext: string }> {
  let source: Blob = file;

  if (isHeic(file)) {
    const heic2any = (await import("heic2any")).default;
    const converted = await heic2any({ blob: file, toType: "image/jpeg", quality: 0.9 });
    source = Array.isArray(converted) ? converted[0] : converted;
  }

  if (file.type === "image/gif") {
    if (file.size > MAX_UPLOAD_BYTES) throw new Error("This GIF is too large. Please use one under 50 MB.");
    return { blob: file, ext: "gif" };
  }

  let image: Awaited<ReturnType<typeof decode>>;
  try {
    image = await decode(source);
  } catch {
    throw new Error("We couldn't read this image. Try a JPG, PNG or a screenshot of it.");
  }

  const scale = Math.min(1, maxDimension / Math.max(image.width, image.height));
  const width = Math.max(1, Math.round(image.width * scale));
  const height = Math.max(1, Math.round(image.height * scale));

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Your browser couldn't process this image.");
  ctx.drawImage(image, 0, 0, width, height);
  if ("close" in image && typeof image.close === "function") image.close();

  const webp = await toBlob(canvas, "image/webp", 0.85);
  if (webp && webp.type === "image/webp") return { blob: webp, ext: "webp" };

  const jpeg = await toBlob(canvas, "image/jpeg", 0.85);
  if (jpeg) return { blob: jpeg, ext: "jpg" };

  throw new Error("Your browser couldn't process this image.");
}

/**
 * Uploads into the brand's own folder (`<brandId>/...`), which the storage policies
 * restrict to that brand's owner. Every upload gets a unique name, so a new logo or
 * photo shows immediately instead of a cached old one.
 */
export async function uploadBrandImage(
  supabase: SupabaseClient,
  brandId: string,
  file: File,
  kind: "product" | "logo"
): Promise<string> {
  if (!isImageFile(file)) throw new Error("Please choose an image file.");

  const { blob, ext } = await prepareImage(file, kind === "logo" ? 800 : 1600);
  if (blob.size > MAX_UPLOAD_BYTES) throw new Error("This image is too large even after compressing it.");

  const path = `${brandId}/${kind}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  const { error } = await supabase.storage.from(IMAGE_BUCKET).upload(path, blob, {
    contentType: blob.type || `image/${ext}`,
    cacheControl: "31536000",
    upsert: false,
  });
  if (error) throw new Error(error.message || "Upload failed");

  return supabase.storage.from(IMAGE_BUCKET).getPublicUrl(path).data.publicUrl;
}

/** Best-effort removal of an image we uploaded, e.g. when its product is deleted or replaced. */
export async function removeBrandImage(supabase: SupabaseClient, publicUrl: string | null | undefined) {
  if (!publicUrl) return;
  const marker = `/storage/v1/object/public/${IMAGE_BUCKET}/`;
  const index = publicUrl.indexOf(marker);
  if (index === -1) return;
  const path = decodeURIComponent(publicUrl.slice(index + marker.length).split("?")[0]);
  await supabase.storage.from(IMAGE_BUCKET).remove([path]).catch(() => undefined);
}
