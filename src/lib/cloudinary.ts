import { v2 as cloudinary } from "cloudinary";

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

export async function uploadPostImageToCloudinary(
  base64Data: string,
  mimeType = "image/png"
): Promise<{ imageUrl: string; cloudinaryPublicId: string }> {
  configureCloudinary();

  const dataUri = `data:${mimeType};base64,${base64Data}`;

  const result = await cloudinary.uploader.upload(dataUri, {
    folder: "daily-tech-ai",
    resource_type: "image",
    transformation: [
      {
        width: 1080,
        height: 1350,
        crop: "fill",
        gravity: "auto",
        quality: "auto:good",
        fetch_format: "jpg",
      },
    ],
  });

  return {
    imageUrl: result.secure_url,
    cloudinaryPublicId: result.public_id,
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