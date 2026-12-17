import mongoose, { Schema, Document, Model } from "mongoose";

export interface IAutomationJob extends Document {
  jobType: "generate" | "publish" | "recovery";
  scheduledAt: Date;
  status: "pending" | "running" | "completed" | "failed";
  uniqueJobKey: string;
  attempts: number;
  lastAttemptAt?: Date | null;
  completedAt?: Date | null;
  errorMessage?: string;
  createdAt: Date;
  updatedAt: Date;
}

const AutomationJobSchema = new Schema<IAutomationJob>(
  {
    jobType: {
      type: String,
      enum: ["generate", "publish", "recovery"],
      required: true,
      index: true,
    },
    scheduledAt: { type: Date, required: true, index: true },
    status: {
      type: String,
      enum: ["pending", "running", "completed", "failed"],
      default: "pending",
      index: true,
    },
    uniqueJobKey: {
      type: String,
      required: true,
      unique: true,
    },
    attempts: { type: Number, default: 0 },
    lastAttemptAt: { type: Date, default: null },
    completedAt: { type: Date, default: null },
    errorMessage: { type: String, default: "" },
  },
  { timestamps: true }
);

export const AutomationJob: Model<IAutomationJob> =
  mongoose.models.AutomationJob ||
  mongoose.model<IAutomationJob>("AutomationJob", AutomationJobSchema);