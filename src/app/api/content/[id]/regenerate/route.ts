import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import { connectDB } from "@/lib/mongodb";
import { Post } from "@/models/Post";
import {
  generateTechPostWithGemini,
  regeneratePostCaption,
} from "@/lib/gemini";
import {
  GeminiQuotaError,
  isGeminiQuotaError,
  sanitizeGeminiErrorText,
} from "@/lib/gemini-quota";
import { TextProviderError } from "@/lib/ai/text-generation/errors";

const regenSchema = z.object({
  mode: z.enum(["caption", "full"]).default("caption"),
});

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    await requireAdmin();
    const { id } = await context.params;
    const body = await request.json().catch(() => ({}));
    const parsed = regenSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid mode." }, { status: 400 });
    }

    if (parsed.data.mode === "caption") {
      const post = await regeneratePostCaption(id);
      return NextResponse.json({ post });
    }

    await connectDB();
    const existing = await Post.findById(id);
    if (!existing) {
      return NextResponse.json({ error: "Post not found." }, { status: 404 });
    }

    const generated = await generateTechPostWithGemini({
      category: existing.category,
    });

    existing.title = generated.title;
    existing.topic = generated.topic;
    existing.caption = generated.caption;
    existing.hashtags = generated.hashtags;
    existing.imagePrompt = generated.imagePrompt;
    existing.sourceUrls = generated.sourceUrls;
    existing.generatedAt = new Date();
    await existing.save();

    return NextResponse.json({ post: existing });
  } catch (error) {
    if (error instanceof Error && error.message === "UNAUTHORIZED") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    if (error instanceof TextProviderError) {
      const status =
        error.kind === "rate_limit" || error.kind === "quota" ? 429
        : error.kind === "auth" || error.kind === "invalid_request" ? 400
        : error.kind === "unavailable" || error.kind === "network" || error.kind === "timeout" ? 503
        : 500;
      return NextResponse.json({ error: error.message, provider: error.provider, kind: error.kind }, { status });
    }

    const quotaExceeded =
      error instanceof GeminiQuotaError || isGeminiQuotaError(error);
    const message = quotaExceeded
      ? "Gemini quota exceeded. Please retry after the quota resets."
      : sanitizeGeminiErrorText(
          error instanceof Error ? error.message : "Regeneration failed."
        );
    return NextResponse.json(
      { error: message },
      { status: quotaExceeded ? 429 : 500 }
    );
  }
}
