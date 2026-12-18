import sharp from "sharp";
import { connectDB } from "./mongodb";
import { ImageUsage } from "@/models/ImageUsage";
import { getColomboDateKey } from "./colombo-time";
import type { CloudflareImageError, CloudflareImageOperation } from "./image-generator";

export const DAILY_IMAGE_TARGET = 100;

function extractErrorInfo(err: unknown): {
  status?: number;
  message: string;
  quota: boolean;
} {
  const cfErr = err as CloudflareImageError;
  return {
    status: cfErr?.status,
    message: err instanceof Error ? err.message : "Unknown image error.",
    quota: Boolean(cfErr?.quota),
  };
}

export async function recordImageUsage(params: {
  operation: CloudflareImageOperation;
  success?: boolean;
  error?: unknown;
}) {
  await connectDB();
  const dateKey = getColomboDateKey();
  const info = params.error ? extractErrorInfo(params.error) : null;
  const success = params.success !== false;

  const update: Record<string, unknown> = success
    ? { $inc: { successCount: 1 } }
    : { $inc: { failedCount: 1 } };

  if (info) {
    update.$set = {
      lastStatusCode: info.status ?? null,
      lastErrorMessage: info.message.slice(0, 500),
    };
  }

  return ImageUsage.findOneAndUpdate(
    { dateKey, operation: params.operation },
    {
      $setOnInsert: { dateKey, operation: params.operation },
      ...update,
    },
    { upsert: true, new: true, returnDocument: "after" }
  ).lean();
}

export async function getImageUsage(dateKey = getColomboDateKey()) {
  await connectDB();
  const [generate, edit] = await Promise.all([
    ImageUsage.findOne({ dateKey, operation: "generate" }).lean(),
    ImageUsage.findOne({ dateKey, operation: "edit" }).lean(),
  ]);

  const generateCount = generate?.successCount ?? 0;
  const editCount = edit?.successCount ?? 0;

  return {
    dateKey,
    target: DAILY_IMAGE_TARGET,
    generate: {
      successCount: generateCount,
      failedCount: generate?.failedCount ?? 0,
      lastStatusCode: generate?.lastStatusCode ?? undefined,
      lastErrorMessage: generate?.lastErrorMessage || undefined,
    },
    edit: {
      successCount: editCount,
      failedCount: edit?.failedCount ?? 0,
      lastStatusCode: edit?.lastStatusCode ?? undefined,
      lastErrorMessage: edit?.lastErrorMessage || undefined,
    },
    total: generateCount + editCount,
  };
}

/**
 * Reference images for flux-2-klein must be smaller than 512x512.
 * We contain them within 512x512 so important elements are preserved without
 * distorting the aspect ratio.
 */
export async function prepareReferenceImage(
  input: Buffer,
  mimeType: string
): Promise<{ buffer: Buffer; mimeType: string }> {
  const meta = await sharp(input).metadata();
  const needsResize = (meta.width ?? 0) > 512 || (meta.height ?? 0) > 512;
  let buffer = input;

  if (needsResize) {
    buffer = await sharp(input)
      .rotate()
      .resize(512, 512, { fit: "inside", withoutEnlargement: true })
      .toBuffer();
  }

  const outputMimeType =
    mimeType === "image/png" || mimeType === "image/webp"
      ? mimeType
      : "image/jpeg";

  return { buffer, mimeType: outputMimeType };
}

export async function fetchImageAsBuffer(url: string): Promise<{
  buffer: Buffer;
  mimeType: string;
}> {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Could not fetch source image (${response.status}).`);
  }
  const contentType = response.headers.get("content-type") || "image/jpeg";
  const buffer = Buffer.from(await response.arrayBuffer());
  if (!buffer.length) throw new Error("Source image was empty.");
  return { buffer, mimeType: contentType.startsWith("image/") ? contentType : "image/jpeg" };
}
