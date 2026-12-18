import mongoose, { Schema, Document, Model } from "mongoose";

export type ImageUsageOperation = "generate" | "edit";

export interface IImageUsage extends Document {
  dateKey: string; // YYYY-MM-DD in Asia/Colombo
  operation: ImageUsageOperation;
  successCount: number;
  failedCount: number;
  lastStatusCode?: number | null;
  lastErrorMessage?: string;
  createdAt: Date;
  updatedAt: Date;
}

const ImageUsageSchema = new Schema<IImageUsage>(
  {
    dateKey: { type: String, required: true, index: true },
    operation: {
      type: String,
      enum: ["generate", "edit"],
      required: true,
      index: true,
    },
    successCount: { type: Number, default: 0 },
    failedCount: { type: Number, default: 0 },
    lastStatusCode: { type: Number, default: null },
    lastErrorMessage: { type: String, default: "" },
  },
  { timestamps: true }
);

ImageUsageSchema.index(
  { dateKey: 1, operation: 1 },
  { unique: true }
);

export const ImageUsage: Model<IImageUsage> =
  mongoose.models.ImageUsage || mongoose.model<IImageUsage>("ImageUsage", ImageUsageSchema);
