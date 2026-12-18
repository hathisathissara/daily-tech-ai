import mongoose, { Schema, Document, Model } from "mongoose";

export type GeminiQuotaStateStatus = "ok" | "limited" | "exceeded";
export type GeminiQuotaOperation = "research" | "content" | "regenerate";

export interface IGeminiQuotaState extends Document {
  service: "gemini";
  apiKeyHash?: string;
  status: GeminiQuotaStateStatus;
  dateKey: string;
  dailyQuotaExhausted: boolean;
  lastStatusCode?: number | null;
  lastErrorMessage?: string;
  lastQuotaErrorAt?: Date | null;
  retryAfterAt?: Date | null;
  operation?: GeminiQuotaOperation | null;
  createdAt: Date;
  updatedAt: Date;
}

const GeminiQuotaStateSchema = new Schema<IGeminiQuotaState>(
  {
    service: { type: String, enum: ["gemini"], default: "gemini", unique: true },
    apiKeyHash: { type: String, default: "" },
    status: {
      type: String,
      enum: ["ok", "limited", "exceeded"],
      default: "ok",
      index: true,
    },
    dateKey: { type: String, default: "", index: true },
    dailyQuotaExhausted: { type: Boolean, default: false },
    lastStatusCode: { type: Number, default: null },
    lastErrorMessage: { type: String, default: "" },
    lastQuotaErrorAt: { type: Date, default: null },
    retryAfterAt: { type: Date, default: null },
    operation: {
      type: String,
      enum: ["research", "content", "regenerate"],
      default: null,
    },
  },
  { timestamps: true }
);

export const GeminiQuotaState: Model<IGeminiQuotaState> =
  mongoose.models.GeminiQuotaState ||
  mongoose.model<IGeminiQuotaState>("GeminiQuotaState", GeminiQuotaStateSchema);
