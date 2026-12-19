import mongoose, { Schema, Document, Model } from "mongoose";

export type PostStatusType =
  | "Draft"
  | "Generated"
  | "Scheduled"
  | "Publishing"
  | "Published"
  | "Failed";

export type PostAIProvider = "tokenrouter" | "openrouter";

export interface IPost extends Document {
  title: string;
  topic: string;
  caption: string;
  hashtags: string[];
  category: string;
  imageUrl?: string;
  cloudinaryPublicId?: string;
  imagePrompt?: string;
  sourceUrls: string[];
  status: PostStatusType;
  scheduledAt?: Date | null;
  generatedAt: Date;
  publishedAt?: Date | null;
  facebookPostId?: string;
  facebookPermalink?: string;
  idempotencyKey?: string;
  retryCount: number;
  errorMessage?: string;
  isTest?: boolean;
  /** Actual provider that produced the current content. */
  aiProvider?: PostAIProvider;
  /** Actual model ID returned by the provider. */
  aiModel?: string;
  aiRequestedModel?: string;
  primaryProvider?: PostAIProvider;
  primaryModel?: string;
  primaryFailureKind?: string;
  primaryFailureReason?: string;
  usedFallback?: boolean;
  fallbackFrom?: "tokenrouter" | null;
  createdAt: Date;
  updatedAt: Date;
}

const PostSchema = new Schema<IPost>(
  {
    title: { type: String, required: true, trim: true },
    topic: { type: String, required: true, trim: true, index: true },
    caption: { type: String, required: true },
    hashtags: { type: [String], default: [] },
    category: { type: String, required: true, index: true },
    imageUrl: { type: String, default: "" },
    cloudinaryPublicId: { type: String, default: "" },
    imagePrompt: { type: String, default: "" },
    sourceUrls: { type: [String], default: [] },
    status: {
      type: String,
      enum: [
        "Draft",
        "Generated",
        "Scheduled",
        "Publishing",
        "Published",
        "Failed",
      ],
      default: "Draft",
      index: true,
    },
    scheduledAt: { type: Date, default: null, index: true },
    generatedAt: { type: Date, default: Date.now },
    publishedAt: { type: Date, default: null, index: true },
    facebookPostId: { type: String, default: "" },
    facebookPermalink: { type: String, default: "" },
    idempotencyKey: {
      type: String,
      unique: true,
      sparse: true,
    },
    retryCount: { type: Number, default: 0 },
    errorMessage: { type: String, default: "" },
    isTest: { type: Boolean, default: false, index: true },
    aiProvider: {
      type: String,
      enum: ["tokenrouter", "openrouter"],
    },
    aiModel: { type: String, default: "" },
    aiRequestedModel: { type: String, default: "" },
    primaryProvider: {
      type: String,
      enum: ["tokenrouter", "openrouter"],
      default: "tokenrouter",
    },
    primaryModel: { type: String, default: "" },
    primaryFailureKind: { type: String, default: "" },
    primaryFailureReason: { type: String, default: "" },
    usedFallback: { type: Boolean, default: false },
    fallbackFrom: {
      type: String,
      enum: ["tokenrouter", null],
      default: null,
    },
  },
  { timestamps: true }
);

PostSchema.index({ status: 1, scheduledAt: 1 });

export const Post: Model<IPost> =
  mongoose.models.Post || mongoose.model<IPost>("Post", PostSchema);
