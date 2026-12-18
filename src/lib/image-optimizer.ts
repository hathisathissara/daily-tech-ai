import sharp from "sharp";

export const OPTIMIZED_IMAGE_FORMAT = "webp";
export const OPTIMIZED_IMAGE_MIME_TYPE = "image/webp";
export const OPTIMIZED_IMAGE_EXTENSION = ".webp";
export const MAX_IMAGE_DIMENSION = 1920;
export const WEBP_QUALITY = 82;
export const WEBP_EFFORT = 5;

const SUPPORTED_INPUT_FORMATS = new Set(["jpeg", "jpg", "png", "webp"]);
const SUPPORTED_MIME_TYPES = new Set([
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
]);

export class ImageOptimizationError extends Error {}

export interface OptimizedImageResult {
  buffer: Buffer;
  mimeType: typeof OPTIMIZED_IMAGE_MIME_TYPE;
  extension: typeof OPTIMIZED_IMAGE_EXTENSION;
  format: typeof OPTIMIZED_IMAGE_FORMAT;
  width: number;
  height: number;
  originalWidth: number;
  originalHeight: number;
  resized: boolean;
  converted: boolean;
}

export function isSupportedImageMimeType(mimeType?: string | null): boolean {
  return Boolean(mimeType && SUPPORTED_MIME_TYPES.has(mimeType.toLowerCase()));
}

/**
 * Converts JPEG/JPG/PNG/WebP inputs to optimized WebP images.
 * Large images are contained within 1920x1920 without upscaling smaller ones.
 */
export async function optimizeImageBuffer(
  input: Buffer,
  options?: { alreadyOptimized?: boolean }
): Promise<OptimizedImageResult> {
  if (!Buffer.isBuffer(input) || input.length === 0) {
    throw new ImageOptimizationError("Image buffer is empty or invalid.");
  }

  try {
    const metadata = await sharp(input, { failOn: "error" }).metadata();
    const format = (metadata.format || "").toLowerCase();

    if (!format || !SUPPORTED_INPUT_FORMATS.has(format)) {
      throw new ImageOptimizationError(
        "Unsupported image format. Only JPEG, JPG, PNG, and WebP images can be uploaded."
      );
    }

    const orientationSwapsDimensions =
      typeof metadata.orientation === "number" && metadata.orientation >= 5;
    const originalWidth = orientationSwapsDimensions
      ? metadata.height || 0
      : metadata.width || 0;
    const originalHeight = orientationSwapsDimensions
      ? metadata.width || 0
      : metadata.height || 0;

    if (!originalWidth || !originalHeight) {
      throw new ImageOptimizationError("Image dimensions could not be read.");
    }

    const resized =
      originalWidth > MAX_IMAGE_DIMENSION ||
      originalHeight > MAX_IMAGE_DIMENSION;

    // Already-optimized WebP buffers that fit the limits are passed through;
    // this avoids repeated conversions in chained upload/edit workflows.
    if (options?.alreadyOptimized && format === "webp" && !resized) {
      return {
        buffer: input,
        mimeType: OPTIMIZED_IMAGE_MIME_TYPE,
        extension: OPTIMIZED_IMAGE_EXTENSION,
        format: OPTIMIZED_IMAGE_FORMAT,
        width: originalWidth,
        height: originalHeight,
        originalWidth,
        originalHeight,
        resized: false,
        converted: false,
      };
    }

    let pipeline = sharp(input, { failOn: "error" }).rotate();
    if (resized) {
      pipeline = pipeline.resize(MAX_IMAGE_DIMENSION, MAX_IMAGE_DIMENSION, {
        fit: "inside",
        withoutEnlargement: true,
      });
    }

    const buffer = await pipeline
      .webp({ quality: WEBP_QUALITY, effort: WEBP_EFFORT })
      .toBuffer();

    const outputMetadata = await sharp(buffer, { failOn: "error" }).metadata();

    return {
      buffer,
      mimeType: OPTIMIZED_IMAGE_MIME_TYPE,
      extension: OPTIMIZED_IMAGE_EXTENSION,
      format: OPTIMIZED_IMAGE_FORMAT,
      width: outputMetadata.width || originalWidth,
      height: outputMetadata.height || originalHeight,
      originalWidth,
      originalHeight,
      resized,
      converted: true,
    };
  } catch (error) {
    if (error instanceof ImageOptimizationError) throw error;
    throw new ImageOptimizationError(
      "Image could not be converted to WebP. Upload a valid JPEG, JPG, PNG, or WebP image."
    );
  }
}
