import { randomUUID } from "node:crypto";
import { v2 as cloudinary } from "cloudinary";
import {
  optimizeImageBuffer,
  type OptimizedImageResult,
} from "./image-optimizer";

function configureCloudinary() {
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
  const apiKey = process.env.CLOUDINARY_API_KEY;
  const apiSecret = process.env.CLOUDINARY_API_SECRET;

  if (!cloudName || !apiKey || !apiSecret) {
    throw new Error(
      "Cloudinary credentials (CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET) are not configured."
    );
  }

  cloudinary.config({
    cloud_name: cloudName,
    api_key: apiKey,
    api_secret: apiSecret,
    secure: true,
  });
}

export interface OptimizedUploadResult {
  imageUrl: string;
  cloudinaryPublicId: string;
  mimeType: OptimizedImageResult["mimeType"];
  width: number;
  height: number;
}

/**
 * Optimizes the image to WebP with Sharp, then uploads the WebP buffer
 * directly to the existing "daily-tech-ai" Cloudinary folder.
 */
export async function uploadPostImageToCloudinary(
  image: Buffer,
  options?: { alreadyOptimized?: boolean }
): Promise<OptimizedUploadResult> {
  configureCloudinary();

  const optimized = await optimizeImageBuffer(image, {
    alreadyOptimized: options?.alreadyOptimized,
  });

  const uploaded = await new Promise<{
    secure_url: string;
    public_id: string;
  }>((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      {
        folder: "daily-tech-ai",
        resource_type: "image",
        format: "webp",
        filename: `optimized-${randomUUID()}.webp`,
        use_filename: true,
        unique_filename: true,
        transformation: [{ quality: "auto:good" }],
      },
      (error, result) => {
        if (error) {
          reject(error);
          return;
        }
        if (!result?.secure_url || !result.public_id) {
          reject(new Error("Cloudinary upload returned no image URL."));
          return;
        }
        resolve({
          secure_url: result.secure_url,
          public_id: result.public_id,
        });
      }
    );

    stream.end(optimized.buffer);
  });

  return {
    imageUrl: uploaded.secure_url,
    cloudinaryPublicId: uploaded.public_id,
    mimeType: optimized.mimeType,
    width: optimized.width,
    height: optimized.height,
  };
}

export async function deleteCloudinaryImage(publicId?: string) {
  if (!publicId) return;
  try {
    configureCloudinary();
    await cloudinary.uploader.destroy(publicId);
  } catch (err) {
    console.warn("Cloudinary delete warning:", err);
  }
}

export function isCloudinaryConfigured(): boolean {
  return Boolean(
    process.env.CLOUDINARY_CLOUD_NAME &&
      process.env.CLOUDINARY_API_KEY &&
      process.env.CLOUDINARY_API_SECRET
  );
}
