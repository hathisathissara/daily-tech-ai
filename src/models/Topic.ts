import mongoose, { Schema, Document, Model } from "mongoose";

export interface ITopic extends Document {
  title: string;
  category: string;
  status: "available" | "used" | "excluded";
  usedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const TopicSchema = new Schema<ITopic>(
  {
    title: { type: String, required: true, trim: true, unique: true },
    category: { type: String, required: true, index: true },
    status: {
      type: String,
      enum: ["available", "used", "excluded"],
      default: "available",
      index: true,
    },
    usedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

export const Topic: Model<ITopic> =
  mongoose.models.Topic || mongoose.model<ITopic>("Topic", TopicSchema);