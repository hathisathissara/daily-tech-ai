import { NextResponse } from "next/server";
import { GoogleGenAI } from "@google/genai";
import { requireAdmin } from "@/lib/auth";
import { connectDB } from "@/lib/mongodb";
import { AISettings } from "@/models/AISettings";
import {
  isGeminiQuotaBlocked,
  isGeminiQuotaError,
  sanitizeGeminiErrorText,
} from "@/lib/gemini-quota";

export async function POST() {
  try {
    await requireAdmin();
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return NextResponse.json(
        { ok: false, error: "GEMINI_API_KEY is not configured." },
        { status: 400 }
      );
    }

    const quota = await isGeminiQuotaBlocked();
    if (quota.blocked) {
      return NextResponse.json(
        {
          ok: false,
          error:
            "Gemini quota is currently marked as exhausted for this API key.",
        },
        { status: 429 }
      );
    }

    await connectDB();
    const settings = await AISettings.findOne().select("textModel").lean();
    const model =
      settings?.textModel ||
      process.env.GEMINI_TEXT_MODEL ||
      "gemini-3.5-flash-lite";

    const ai = new GoogleGenAI({ apiKey });
    const response = await ai.models.generateContent({
      model,
      contents: "Reply with OK.",
    });

    const text = (response.text ?? "").trim();
    return NextResponse.json({
      ok: true,
      model,
      message: text
        ? `Connected to ${model} successfully.`
        : `Connected to ${model}.`,
    });
  } catch (error) {
    if (error instanceof Error && error.message === "UNAUTHORIZED") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const quotaErr = isGeminiQuotaError(error);
    const message = sanitizeGeminiErrorText(
      error instanceof Error ? error.message : "Gemini connection test failed."
    );
    return NextResponse.json(
      { ok: false, error: message },
      { status: quotaErr ? 429 : 500 }
    );
  }
}
