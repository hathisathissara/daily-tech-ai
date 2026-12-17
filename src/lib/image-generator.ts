import { uploadPostImageToCloudinary } from "./cloudinary";

export function isCloudflareConfigured(): boolean {
  return Boolean(
    process.env.CLOUDFLARE_ACCOUNT_ID && process.env.CLOUDFLARE_API_TOKEN
  );
}

export function buildCloudflareTechPrompt(
  topicPrompt: string,
  styleDirective?: string,
  title?: string
): string {
  const style =
    styleDirective ||
    "dark cinematic background, black and charcoal tones with subtle blue and purple lighting, realistic 3D elements, professional studio lighting";

  const titleDirective = title?.trim()
    ? `Feature the article headline "${title.trim()}" as a prominent, large, bold, highly readable typographic headline with strong contrast, premium editorial placement, and proper spacing/alignment. The headline text must be spelled exactly as provided and must remain concise enough to fit the frame.`
    : "If a short headline is included in the concept, render it as a prominent, large, bold, highly readable typographic headline with strong contrast and proper spacing.";

  return `${topicPrompt}. ${style}. ${titleDirective} High-quality editorial composition suitable for a professional technology page, vertical 4:5 portrait framing. Do NOT include the full caption, paragraphs, hashtags, logos, watermarks, or copyrighted brand assets. No extra text besides the headline.`;
}

function isQuotaOrAuthError(status: number, message: string): boolean {
  if (status === 401 || status === 403 || status === 429) return true;
  const lower = message.toLowerCase();
  return (
    lower.includes("quota") ||
    lower.includes("limit") ||
    lower.includes("exhausted") ||
    lower.includes("insufficient")
  );
}

async function callCloudflareWorkersAI(
  prompt: string,
  model: string
): Promise<{ base64: string; mimeType: string }> {
  const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;
  const apiToken = process.env.CLOUDFLARE_API_TOKEN;

  if (!accountId || !apiToken) {
    throw new Error(
      "CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN are not configured."
    );
  }

  const endpoint = `https://api.cloudflare.com/client/v4/accounts/${accountId}/ai/run/${model}`;

  const response = await fetch(endpoint, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      prompt,
      steps: 4,
    }),
  });

  const contentType = response.headers.get("content-type") || "";

  if (!response.ok) {
    const errText = await response.text();
    const err = new Error(
      `Cloudflare Workers AI error (${response.status}): ${errText}`
    ) as Error & { status?: number; nonRetryable?: boolean };
    err.status = response.status;
    err.nonRetryable = isQuotaOrAuthError(response.status, errText);
    throw err;
  }

  // Some Cloudflare models (like FLUX.1 Schnell) return JSON { result: { image: "<base64>" } }
  if (contentType.includes("application/json")) {
    const data = await response.json();
    if (!data?.success || !data?.result?.image) {
      throw new Error(
        data?.errors?.[0]?.message ||
        "Cloudflare Workers AI returned invalid JSON image payload."
      );
    }
    return {
      base64: data.result.image,
      mimeType: "image/jpeg",
    };
  }

  // Other models (like SDXL) return raw PNG/JPEG binary bytes
  const buffer = Buffer.from(await response.arrayBuffer());
  if (buffer.length === 0) {
    throw new Error("Cloudflare Workers AI returned an empty image buffer.");
  }

  return {
    base64: buffer.toString("base64"),
    mimeType: contentType.startsWith("image/") ? contentType : "image/png",
  };
}

export async function generateDailyImageWithBackoff(params: {
  prompt: string;
  model: string;
  maxRetries?: number;
}): Promise<{ imageUrl: string; cloudinaryPublicId: string }> {
  const maxRetries = params.maxRetries ?? 2;
  let lastError: unknown;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      const { base64, mimeType } = await callCloudflareWorkersAI(
        params.prompt,
        params.model
      );
      return await uploadPostImageToCloudinary(base64, mimeType);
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