import mongoose, { Schema, Document, Model } from "mongoose";

export type ExecutionStatus =
  | "Pending"
  | "Running"
  | "Success"
  | "Failed"
  | "Skipped";

export type ExecutionTriggerType = "Scheduled" | "Manual";

export type ExecutionJobType =
  | "generate"
  | "publish"
  | "recovery"
  | "test_run"
  | "publish_test"
  | "special_date_generate"
  | "special_date_publish";

export type ExecutionErrorProvider =
  | "tokenrouter"
  | "openrouter"
  | "cloudflare"
  | "cloudinary"
  | "facebook"
  | "database"
  | "system";

export type ExecutionTextProvider = "tokenrouter" | "openrouter";

export interface IExecutionStep {
  name: string;
  label: string;
  status: ExecutionStatus;
  startedAt?: Date | null;
  completedAt?: Date | null;
  durationMs?: number | null;
  error?: string;
  details?: string;
}

export interface IAutomationExecution extends Document {
  executionId: string;
  jobType: ExecutionJobType;
  triggerType: ExecutionTriggerType;
  isTest: boolean;
  status: ExecutionStatus;
  timezone: string;
  dateKey: string;
  selectedTopic?: string;
  selectedCategory?: string;
  topicSelectionMode?: "weekly" | "random";
  selectionDay?: string;
  primaryProvider?: ExecutionTextProvider;
  primaryModel?: string;
  aiProvider?: ExecutionTextProvider;
  aiModel?: string;
  aiRequestedModel?: string;
  usedFallback?: boolean;
  fallbackFrom?: "tokenrouter" | null;
  primaryFailureKind?: string;
  primaryFailureReason?: string;
  postId?: mongoose.Types.ObjectId | null;
  steps: IExecutionStep[];
  startedAt: Date;
  completedAt?: Date | null;
  durationMs?: number | null;
  errorProvider?: ExecutionErrorProvider | null;
  errorMessage?: string;
  errorDetails?: string;
  publishingStatus: "Pending" | "Success" | "Failed" | "Skipped";
  facebookPostId?: string;
  facebookPermalink?: string;
  createdAt: Date;
  updatedAt: Date;
}

const ExecutionStepSchema = new Schema<IExecutionStep>(
  {
    name: { type: String, required: true },
    label: { type: String, required: true },
    status: {
      type: String,
      enum: ["Pending", "Running", "Success", "Failed", "Skipped"],
      default: "Pending",
    },
    startedAt: { type: Date, default: null },
    completedAt: { type: Date, default: null },
    durationMs: { type: Number, default: null },
    error: { type: String, default: "" },
    details: { type: String, default: "" },
  },
  { _id: false }
);

const AutomationExecutionSchema = new Schema<IAutomationExecution>(
  {
    executionId: { type: String, required: true, unique: true, index: true },
    jobType: {
      type: String,
      enum: [
        "generate",
        "publish",
        "recovery",
        "test_run",
        "publish_test",
        "special_date_generate",
        "special_date_publish",
      ],
      required: true,
      index: true,
    },
    triggerType: {
      type: String,
      enum: ["Scheduled", "Manual"],
      required: true,
      index: true,
    },
    isTest: { type: Boolean, default: false, index: true },
    status: {
      type: String,
      enum: ["Pending", "Running", "Success", "Failed", "Skipped"],
      default: "Pending",
      index: true,
    },
    timezone: { type: String, default: "Asia/Colombo" },
    dateKey: { type: String, required: true, index: true },
    selectedTopic: { type: String, default: "" },
    selectedCategory: { type: String, default: "" },
    topicSelectionMode: {
      type: String,
      enum: ["weekly", "random"],
    },
    selectionDay: { type: String, default: "" },
    primaryProvider: {
      type: String,
      enum: ["tokenrouter", "openrouter"],
    },
    primaryModel: { type: String, default: "" },
    aiProvider: {
      type: String,
      enum: ["tokenrouter", "openrouter"],
    },
    aiModel: { type: String, default: "" },
    aiRequestedModel: { type: String, default: "" },
    usedFallback: { type: Boolean, default: false },
    fallbackFrom: {
      type: String,
      enum: ["tokenrouter", null],
      default: null,
    },
    primaryFailureKind: { type: String, default: "" },
    primaryFailureReason: { type: String, default: "" },
    postId: {
      type: Schema.Types.ObjectId,
      ref: "Post",
      default: null,
      index: true,
    },
    steps: { type: [ExecutionStepSchema], default: [] },
    startedAt: { type: Date, default: Date.now, index: true },
    completedAt: { type: Date, default: null },
    durationMs: { type: Number, default: null },
    errorProvider: {
      type: String,
      enum: [
        "tokenrouter",
        "openrouter",
        "cloudflare",
        "cloudinary",
        "facebook",
        "database",
        "system",
      ],
      default: null,
    },
    errorMessage: { type: String, default: "" },
    errorDetails: { type: String, default: "" },
    publishingStatus: {
      type: String,
      enum: ["Pending", "Success", "Failed", "Skipped"],
      default: "Pending",
    },
    facebookPostId: { type: String, default: "" },
    facebookPermalink: { type: String, default: "" },
  },
  { timestamps: true }
);

AutomationExecutionSchema.index({ createdAt: -1 });

export const AutomationExecution: Model<IAutomationExecution> =
  mongoose.models.AutomationExecution ||
  mongoose.model<IAutomationExecution>(
    "AutomationExecution",
    AutomationExecutionSchema
  );
