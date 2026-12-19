import mongoose, { Schema, Document, Model } from "mongoose";

export type SpecialDateRunStatus =
  | "pending"
  | "generating"
  | "generated"
  | "generation_failed"
  | "publishing"
  | "published"
  | "publish_failed"
  | "skipped";

export interface ISpecialDateRun extends Document {
  specialDateId: mongoose.Types.ObjectId;
  year: number;
  occurrenceDateKey: string; // YYYY-MM-DD in Asia/Colombo
  scheduledPublishAt: Date; // UTC instant (midnight Asia/Colombo)
  generationStatus: "pending" | "generating" | "generated" | "failed" | "skipped";
  publishStatus: "pending" | "publishing" | "published" | "failed" | "skipped";
  postId?: mongoose.Types.ObjectId | null;
  facebookPostId?: string;
  facebookPermalink?: string;
  generationError?: string;
  publishError?: string;
  generationAttempts: number;
  publishAttempts: number;
  lastGenerationAttemptAt?: Date | null;
  lastPublishAttemptAt?: Date | null;
  generatedAt?: Date | null;
  publishedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const SpecialDateRunSchema = new Schema<ISpecialDateRun>(
  {
    specialDateId: { type: Schema.Types.ObjectId, ref: "SpecialDate", required: true, index: true },
    year: { type: Number, required: true, index: true },
    occurrenceDateKey: { type: String, required: true, index: true },
    scheduledPublishAt: { type: Date, required: true, index: true },
    generationStatus: {
      type: String,
      enum: ["pending", "generating", "generated", "failed", "skipped"],
      default: "pending",
      index: true,
    },
    publishStatus: {
      type: String,
      enum: ["pending", "publishing", "published", "failed", "skipped"],
      default: "pending",
      index: true,
    },
    postId: { type: Schema.Types.ObjectId, ref: "Post", default: null, index: true },
    facebookPostId: { type: String, default: "" },
    facebookPermalink: { type: String, default: "" },
    generationError: { type: String, default: "" },
    publishError: { type: String, default: "" },
    generationAttempts: { type: Number, default: 0 },
    publishAttempts: { type: Number, default: 0 },
    lastGenerationAttemptAt: { type: Date, default: null },
    lastPublishAttemptAt: { type: Date, default: null },
    generatedAt: { type: Date, default: null },
    publishedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

SpecialDateRunSchema.index({ specialDateId: 1, year: 1 }, { unique: true });

export const SpecialDateRun: Model<ISpecialDateRun> =
  mongoose.models.SpecialDateRun ||
  mongoose.model<ISpecialDateRun>("SpecialDateRun", SpecialDateRunSchema);
