import mongoose, { Schema, Document, Model, Types } from "mongoose";

export interface IDailyImageGeneration extends Document {
  dateKey: string; // YYYY-MM-DD in Asia/Colombo
  status: "locked" | "completed" | "failed";
  postId?: Types.ObjectId | null;
  imageUrl?: string;
  cloudinaryPublicId?: string;
  modelName: string;
  prompt?: string;
  attempts: number;
  lockedAt?: Date | null;
  generatedAt?: Date | null;
  errorMessage?: string;
  createdAt: Date;
  updatedAt: Date;
}

const DailyImageGenerationSchema = new Schema<IDailyImageGeneration>(
  {
    dateKey: {
      type: String,
      required: true,
      unique: true,
    },
    status: {
      type: String,
      enum: ["locked", "completed", "failed"],
      default: "locked",
      index: true,
    },
    postId: {
      type: Schema.Types.ObjectId,
      ref: "Post",
      default: null,
    },
    imageUrl: { type: String, default: "" },
    cloudinaryPublicId: { type: String, default: "" },
    modelName: { type: String, required: true },
    prompt: { type: String, default: "" },
    attempts: { type: Number, default: 1 },
    lockedAt: { type: Date, default: null },
    generatedAt: { type: Date, default: null },
    errorMessage: { type: String, default: "" },
  },
  { timestamps: true }
);

export const DailyImageGeneration: Model<IDailyImageGeneration> =
  mongoose.models.DailyImageGeneration ||
  mongoose.model<IDailyImageGeneration>(
    "DailyImageGeneration",
    DailyImageGenerationSchema
  );