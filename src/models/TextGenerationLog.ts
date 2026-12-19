import mongoose, { Schema, Document, Model } from "mongoose";

export type TextGenerationProviderName = "tokenrouter" | "openrouter";

export interface ITextGenerationAttempt {
  provider: TextGenerationProviderName;
  requestedModel: string;
  model: string;
  durationMs: number;
  status: "success" | "error";
  statusCode?: number | null;
  errorKind?: string;
  errorMessage?: string;
}

export interface ITextGenerationLog extends Document {
  primaryProvider: TextGenerationProviderName;
  primaryModel: string;
  /** Actual provider used for the final result/attempt. */
  provider: TextGenerationProviderName;
  modelName: string;
  requestedModel: string;
  fallbackModel: string;
  operation: "research" | "content" | "regenerate" | "test";
  status: "success" | "error";
  durationMs: number;
  statusCode?: number | null;
  errorType?: string;
  errorMessage?: string;
  usedFallback: boolean;
  fallbackFrom?: "tokenrouter" | null;
  primaryFailureKind?: string;
  primaryFailureReason?: string;
  primaryFailureStatus?: number | null;
  attempts?: ITextGenerationAttempt[];
  createdAt: Date;
}

const TextGenerationAttemptSchema = new Schema<ITextGenerationAttempt>(
  {
    provider: {
      type: String,
      enum: ["tokenrouter", "openrouter"],
      required: true,
    },
    requestedModel: { type: String, default: "" },
    model: { type: String, default: "" },
    durationMs: { type: Number, default: 0 },
    status: { type: String, enum: ["success", "error"], required: true },
    statusCode: { type: Number, default: null },
    errorKind: { type: String, default: "" },
    errorMessage: { type: String, default: "" },
  },
  { _id: false }
);

const TextGenerationLogSchema = new Schema<ITextGenerationLog>(
  {
    primaryProvider: {
      type: String,
      enum: ["tokenrouter", "openrouter"],
      default: "tokenrouter",
      index: true,
    },
    primaryModel: { type: String, default: "" },
    provider: {
      type: String,
      enum: ["tokenrouter", "openrouter"],
      required: true,
      index: true,
    },
    modelName: { type: String, required: true },
    requestedModel: { type: String, default: "" },
    fallbackModel: { type: String, default: "" },
    operation: {
      type: String,
      enum: ["research", "content", "regenerate", "test"],
      required: true,
      index: true,
    },
    status: {
      type: String,
      enum: ["success", "error"],
      required: true,
      index: true,
    },
    durationMs: { type: Number, required: true },
    statusCode: { type: Number, default: null },
    errorType: { type: String, default: "" },
    errorMessage: { type: String, default: "" },
    usedFallback: { type: Boolean, default: false },
    fallbackFrom: {
      type: String,
      enum: ["tokenrouter", null],
      default: null,
    },
    primaryFailureKind: { type: String, default: "" },
    primaryFailureReason: { type: String, default: "" },
    primaryFailureStatus: { type: Number, default: null },
    attempts: { type: [TextGenerationAttemptSchema], default: [] },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

TextGenerationLogSchema.index({ createdAt: -1 });

export const TextGenerationLog: Model<ITextGenerationLog> =
  mongoose.models.TextGenerationLog ||
  mongoose.model<ITextGenerationLog>(
    "TextGenerationLog",
    TextGenerationLogSchema
  );
