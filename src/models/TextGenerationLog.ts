import mongoose, { Schema, Document, Model } from "mongoose";

export interface ITextGenerationLog extends Document {
  provider: "gemini" | "groq" | "openrouter";
  modelName: string;
  operation: "research" | "content" | "regenerate" | "test";
  status: "success" | "error";
  durationMs: number;
  statusCode?: number | null;
  errorType?: string;
  errorMessage?: string;
  usedFallback: boolean;
  fallbackFrom?: "gemini" | "groq" | "openrouter" | null;
  createdAt: Date;
}

const TextGenerationLogSchema = new Schema<ITextGenerationLog>(
  {
    provider: { type: String, enum: ["gemini", "groq", "openrouter"], required: true, index: true },
    modelName: { type: String, required: true },
    operation: { type: String, enum: ["research", "content", "regenerate", "test"], required: true, index: true },
    status: { type: String, enum: ["success", "error"], required: true, index: true },
    durationMs: { type: Number, required: true },
    statusCode: { type: Number, default: null },
    errorType: { type: String, default: "" },
    errorMessage: { type: String, default: "" },
    usedFallback: { type: Boolean, default: false },
    fallbackFrom: { type: String, enum: ["gemini", "groq", "openrouter", null], default: null },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

TextGenerationLogSchema.index({ createdAt: -1 });

export const TextGenerationLog: Model<ITextGenerationLog> =
  mongoose.models.TextGenerationLog ||
  mongoose.model<ITextGenerationLog>("TextGenerationLog", TextGenerationLogSchema);
