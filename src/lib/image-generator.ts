import { uploadPostImageToCloudinary } from "./cloudinary";
import { overlayHeadlineOnImage } from "./image-compositor";
import { DEFAULT_IMAGE_MODEL } from "./image-models";
import { compactImagePrompt, MAX_IMAGE_PROMPT_CHARS, normalizeWhitespace } from "./image-prompt";

export function isCloudflareConfigured(): boolean {
  return Boolean(
    process.env.CLOUDFLARE_ACCOUNT_ID && process.env.CLOUDFLARE_API_TOKEN
  );
}

export interface ImageDimensions {
  width: number;
  height: number;
}

export type CloudflareImageOperation = "generate" | "edit";

export interface CloudflareImageError extends Error {
  status?: number;
  nonRetryable?: boolean;
  quota?: boolean;
  operation?: CloudflareImageOperation;
}

/**
 * Builds a background-only prompt. The published headline is added separately
 * via Sharp+SVG, so the image model must never render text itself.
 */
export function buildCloudflareTechPrompt(
  topicPrompt: string,
  styleDirective?: string,
  // Kept for backward-compatible call sites; intentionally ignored so the
  // image model never renders text.
  _title?: string,
  dimensions?: ImageDimensions
): string {
  const normalized = dimensions
    ? normalizeDimensions(dimensions.width, dimensions.height)
    : null;
  const framing = normalized
    ? `Vertical 4:5 composition (${normalized.width}x${normalized.height}) with clear lower-third negative space for a headline overlay.`
    : "Vertical 4:5 composition with clear lower-third negative space for a headline overlay.";

  const compacted = compactImagePrompt({
    subject: normalizeWhitespace(topicPrompt),
    styleDirective: normalizeWhitespace(styleDirective || "") || "Dark cinematic technology editorial background, realistic 3D elements, premium studio depth.",
    composition: framing,
    atmosphere: "Subtle cyan and neon-blue accent lighting, clean premium tech atmosphere.",
    maxChars: MAX_IMAGE_PROMPT_CHARS,
  });

  const finalPrompt = compacted.length > MAX_IMAGE_PROMPT_CHARS
    ? compactImagePrompt({ subject: normalizeWhitespace(topicPrompt), styleDirective: normalizeWhitespace(styleDirective || ""), composition: framing, atmosphere: "Subtle cyan and neon-blue accent lighting.", maxChars: MAX_IMAGE_PROMPT_CHARS })
    : compacted;
  const safePrompt = finalPrompt.length > MAX_IMAGE_PROMPT_CHARS ? finalPrompt.slice(0, finalPrompt.lastIndexOf(" ", MAX_IMAGE_PROMPT_CHARS)) : finalPrompt;
  console.info("[image-prompt] built cloudflare prompt", { length: safePrompt.length, max: MAX_IMAGE_PROMPT_CHARS });
  return safePrompt;
}

const EDIT_NO_TEXT_DIRECTIVE = "No text, no letters, no words, no numbers, no typography, no captions, no labels, no watermarks, no logos, no brand marks, no UI screenshots with readable text.";

export function buildImageEditPrompt(
  editPrompt: string,
  preserveOriginal = false
): string {
  const base = editPrompt.trim();
  const preserve = preserveOriginal
    ? " Preserve the main subjects, objects, composition, and important details of the original image unless the instruction explicitly asks to change them."
    : "";
  return `${base}. ${preserve} ${EDIT_NO_TEXT_DIRECTIVE}`;
}

export function normalizeDimensions(
  width?: number,
  height?: number,
  fallback: ImageDimensions = { width: 1024, height: 1280 }
): ImageDimensions {
  const clamp = (value: number | undefined, defaultValue: number) => {
    const parsed = Number(value);
    if (!Number.isFinite(parsed)) return defaultValue;
    return Math.max(256, Math.min(1920, Math.round(parsed)));
  };
  return {
    width: clamp(width, fallback.width),
    height: clamp(height, fallback.height),
  };
}

function isQuotaOrAuthError(status: number, message: string): boolean {
  if (status === 401 || status === 403 || status === 429) return true;
  const lower = message.toLowerCase();
  return (
    lower.includes("quota") ||
    lower.includes("limit") ||
    lower.includes("exhausted") ||
    lower.includes("insufficient") ||
    lower.includes("neuron") ||
    lower.includes("ratelimit")
  );
}

function makeCloudflareError(
  message: string,
  status?: number,
  operation?: CloudflareImageOperation
): CloudflareImageError {
  const err = new Error(message) as CloudflareImageError;
  err.status = status;
  err.quota = status
    ? isQuotaOrAuthError(status, message)
    : isQuotaOrAuthError(0, message);
  err.nonRetryable = err.quota;
  err.operation = operation;
  return err;
}

function getCloudflareEndpoint(model: string): string {
  const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;
  const apiToken = process.env.CLOUDFLARE_API_TOKEN;

  if (!accountId || !apiToken) {
    throw makeCloudflareError(
      "CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN are not configured."
    );
  }

  return `https://api.cloudflare.com/client/v4/accounts/${accountId}/ai/run/${model}`;
}

function createImageForm(params: {
  prompt: string;
  dimensions: ImageDimensions;
  inputImages: Array<{ buffer: Buffer; filename: string; mimeType: string }>;
  guidance?: number;
  seed?: number;
}): FormData {
  const form = new FormData();
  form.append("prompt", params.prompt);
  form.append("width", String(params.dimensions.width));
  form.append("height", String(params.dimensions.height));
  if (typeof params.guidance === "number") {
    form.append("guidance", String(params.guidance));
  }
  if (typeof params.seed === "number") {
    form.append("seed", String(params.seed));
  }
  params.inputImages.forEach((image, index) => {
    if (index > 3) return; // model supports up to 4 reference images
    const blob = new Blob([new Uint8Array(image.buffer)], {
      type: image.mimeType || "image/png",
    });
    form.append(`input_image_${index}`, blob, image.filename);
  });
  return form;
}

async function parseCloudflareImageResponse(
  response: Response,
  operation: CloudflareImageOperation
): Promise<Buffer> {
  const contentType = response.headers.get("content-type") || "";

  if (!response.ok) {
    const errText = await response.text();
    throw makeCloudflareError(
      `Cloudflare Workers AI error (${response.status}): ${errText}`,
      response.status,
      operation
    );
  }

  if (contentType.includes("application/json")) {
    const data = await response.json();
    if (data?.success === false || !data?.result) {
      throw makeCloudflareError(
        data?.errors?.[0]?.message ||
          "Cloudflare Workers AI returned an invalid image payload.",
        response.status,
        operation
      );
    }
    const base64: string | undefined =
      typeof data.result === "string"
        ? data.result
        : data.result.image || data.result.images?.[0];
    if (!base64) {
      throw makeCloudflareError(
        "Cloudflare Workers AI returned no image data.",
        response.status,
        operation
      );
    }
    return Buffer.from(base64, "base64");
  }

  const buffer = Buffer.from(await response.arrayBuffer());
  if (buffer.length === 0) {
    throw makeCloudflareError(
      "Cloudflare Workers AI returned an empty image buffer.",
      response.status,
      operation
    );
  }
  return buffer;
}

export async function runCloudflareImageModel(params: {
  prompt: string;
  model?: string;
  dimensions: ImageDimensions;
  inputImages?: Array<{ buffer: Buffer; filename: string; mimeType: string }>;
  operation: CloudflareImageOperation;
  guidance?: number;
  seed?: number;
}): Promise<Buffer> {
  const model = params.model || DEFAULT_IMAGE_MODEL;
  const endpoint = getCloudflareEndpoint(model);
  const form = createImageForm({
    prompt: params.prompt,
    dimensions: params.dimensions,
    inputImages: params.inputImages ?? [],
    guidance: params.guidance,
    seed: params.seed,
  });

  const response = await fetch(endpoint, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.CLOUDFLARE_API_TOKEN}`,
      // Do not set Content-Type manually; fetch sets the multipart boundary.
    },
    body: form,
  });

  return parseCloudflareImageResponse(response, params.operation);
}

async function uploadGeneratedImage(
  buffer: Buffer,
  title?: string
): Promise<{ imageUrl: string; cloudinaryPublicId: string }> {
  if (title) {
    const composed = await overlayHeadlineOnImage({
      backgroundBuffer: buffer,
      title,
    });
    return uploadPostImageToCloudinary(composed.buffer);
  }
  return uploadPostImageToCloudinary(buffer);
}

export async function generateDailyImageWithBackoff(params: {
  prompt: string;
  model: string;
  title: string;
  dimensions?: ImageDimensions;
  maxRetries?: number;
}): Promise<{ imageUrl: string; cloudinaryPublicId: string }> {
  const maxRetries = params.maxRetries ?? 2;
  const dimensions = normalizeDimensions(
    params.dimensions?.width,
    params.dimensions?.height
  );
  let lastError: unknown;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      const buffer = await runCloudflareImageModel({
        prompt: params.prompt,
        model: params.model,
        dimensions,
        operation: "generate",
      });
      return await uploadGeneratedImage(buffer, params.title);
    } catch (err) {
      lastError = err;
      const nonRetryable =
        typeof err === "object" &&
        err !== null &&
        "nonRetryable" in err &&
        Boolean((err as { nonRetryable?: boolean }).nonRetryable);

      if (nonRetryable || attempt === maxRetries) {
        throw err;
      }

      const baseDelay = 1500 * Math.pow(2, attempt);
      const jitter = Math.floor(Math.random() * 500);
      await new Promise((r) => setTimeout(r, baseDelay + jitter));
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error("Cloudflare image generation failed.");
}

export async function generateStandaloneImage(params: {
  prompt: string;
  model?: string;
  dimensions?: ImageDimensions;
}): Promise<{ buffer: Buffer; dimensions: ImageDimensions }> {
  const dimensions = normalizeDimensions(
    params.dimensions?.width,
    params.dimensions?.height
  );
  const buffer = await runCloudflareImageModel({
    prompt: params.prompt,
    model: params.model,
    dimensions,
    operation: "generate",
  });
  return { buffer, dimensions };
}

export async function editStandaloneImage(params: {
  prompt: string;
  inputImages: Array<{ buffer: Buffer; filename: string; mimeType: string }>;
  model?: string;
  dimensions?: ImageDimensions;
  preserveOriginal?: boolean;
}): Promise<{ buffer: Buffer; dimensions: ImageDimensions }> {
  const dimensions = normalizeDimensions(
    params.dimensions?.width,
    params.dimensions?.height
  );
  const buffer = await runCloudflareImageModel({
    prompt: buildImageEditPrompt(params.prompt, params.preserveOriginal),
    model: params.model,
    dimensions,
    inputImages: params.inputImages,
    operation: "edit",
  });
  return { buffer, dimensions };
}

