import { randomUUID } from "node:crypto";
import mongoose from "mongoose";
import { connectDB } from "./mongodb";
import {
  AutomationExecution,
  type ExecutionErrorProvider,
  type ExecutionJobType,
  type ExecutionStatus,
  type ExecutionTriggerType,
  type IAutomationExecution,
  type IExecutionStep,
} from "@/models/AutomationExecution";
import {
  DEFAULT_APP_TIMEZONE,
  getColomboDateKey,
  getZonedDateTime,
} from "./colombo-time";
import { TextProviderError, redactSecrets } from "./ai/text-generation/errors";

export const GENERATION_STEPS: Array<{ name: string; label: string }> = [
  { name: "topic_selection", label: "Topic Selection" },
  { name: "topic_context", label: "Topic Context Preparation" },
  { name: "text_generation", label: "AI Text Generation (TokenRouter)" },
  { name: "image_generation", label: "Cloudflare Image Generation" },
  { name: "image_optimization", label: "Sharp WebP Optimization" },
  { name: "cloudinary_upload", label: "Cloudinary Upload" },
  { name: "mongo_save", label: "MongoDB Record Save" },
  { name: "facebook_publish", label: "Facebook Publishing" },
];

export const PUBLISHING_STEPS: Array<{ name: string; label: string }> = [
  { name: "reconcile_check", label: "Timed-Out Post Reconciliation" },
  { name: "load_scheduled_post", label: "Load Due Scheduled Post" },
  { name: "facebook_publish", label: "Facebook Graph API Publish" },
];

export function classifyExecutionError(
  err: unknown,
  fallbackProvider: ExecutionErrorProvider = "system"
): {
  provider: ExecutionErrorProvider;
  message: string;
  details: string;
} {
  const raw = err instanceof Error ? err.message : String(err);
  const sanitized = redactSecrets(raw).slice(0, 1000);
  const lower = sanitized.toLowerCase();

  let provider = fallbackProvider;
  if (err instanceof TextProviderError) {
    if (err.provider === "tokenrouter") {
      provider = "tokenrouter";
    } else if (err.provider === "openrouter") {
      provider = "openrouter";
    }
  } else if (lower.includes("tokenrouter") || lower.includes("deepseek")) {
    provider = "tokenrouter";
  } else if (lower.includes("openrouter")) {
    provider = "openrouter";
  } else if (
    lower.includes("cloudflare") ||
    lower.includes("workers ai") ||
    lower.includes("neuron")
  ) {
    provider = "cloudflare";
  } else if (lower.includes("cloudinary")) {
    provider = "cloudinary";
  } else if (
    lower.includes("facebook") ||
    lower.includes("graph api") ||
    lower.includes("page access token") ||
    lower.includes("oauth")
  ) {
    provider = "facebook";
  } else if (lower.includes("mongo") || lower.includes("mongoose")) {
    provider = "database";
  }

  return {
    provider,
    message: sanitized || "Unexpected automation error.",
    details:
      err instanceof Error && err.stack
        ? redactSecrets(err.stack).slice(0, 1200)
        : sanitized,
  };
}

export class ExecutionTracker {
  private doc: IAutomationExecution;

  private constructor(doc: IAutomationExecution) {
    this.doc = doc;
  }

  get executionId(): string {
    return this.doc.executionId;
  }

  static async start(params: {
    jobType: ExecutionJobType;
    triggerType: ExecutionTriggerType;
    isTest?: boolean;
    timezone?: string;
    dateKey?: string;
    stepsTemplate?: Array<{ name: string; label: string }>;
    publishingStatus?: "Pending" | "Skipped";
  }): Promise<ExecutionTracker> {
    await connectDB();
    const timezone = params.timezone || DEFAULT_APP_TIMEZONE;
    const dateKey = params.dateKey || getColomboDateKey(new Date(), timezone);
    const template = params.stepsTemplate || GENERATION_STEPS;
    const steps: IExecutionStep[] = template.map((s) => ({
      name: s.name,
      label: s.label,
      status: "Pending",
      startedAt: null,
      completedAt: null,
      durationMs: null,
      error: "",
      details: "",
    }));

    const doc = await AutomationExecution.create({
      executionId: `exec_${randomUUID().slice(0, 12)}`,
      jobType: params.jobType,
      triggerType: params.triggerType,
      isTest: Boolean(params.isTest),
      status: "Running",
      timezone,
      dateKey,
      steps,
      startedAt: new Date(),
      publishingStatus: params.publishingStatus ?? "Pending",
    });

    return new ExecutionTracker(doc);
  }

  async setTopicContext(ctx: {
    selectedTopic?: string;
    selectedCategory?: string;
    topicSelectionMode?: "weekly" | "random";
    selectionDay?: string;
    postId?: string;
  }) {
    if (ctx.selectedTopic !== undefined) {
      this.doc.selectedTopic = ctx.selectedTopic;
    }
    if (ctx.selectedCategory !== undefined) {
      this.doc.selectedCategory = ctx.selectedCategory;
    }
    if (ctx.topicSelectionMode !== undefined) {
      this.doc.topicSelectionMode = ctx.topicSelectionMode;
    }
    if (ctx.selectionDay !== undefined) {
      this.doc.selectionDay = ctx.selectionDay;
    }
    if (ctx.postId) {
      this.doc.postId = new mongoose.Types.ObjectId(ctx.postId);
    }
    await this.doc.save();
  }

  async setProviderContext(ctx: {
    primaryProvider?: "tokenrouter" | "openrouter";
    primaryModel?: string;
    aiProvider?: "tokenrouter" | "openrouter";
    aiModel?: string;
    aiRequestedModel?: string;
    usedFallback?: boolean;
    fallbackFrom?: "tokenrouter" | null;
    primaryFailureKind?: string;
    primaryFailureReason?: string;
  }) {
    if (ctx.primaryProvider !== undefined) {
      this.doc.primaryProvider = ctx.primaryProvider;
    }
    if (ctx.primaryModel !== undefined) {
      this.doc.primaryModel = ctx.primaryModel;
    }
    if (ctx.aiProvider !== undefined) {
      this.doc.aiProvider = ctx.aiProvider;
    }
    if (ctx.aiModel !== undefined) {
      this.doc.aiModel = ctx.aiModel;
    }
    if (ctx.aiRequestedModel !== undefined) {
      this.doc.aiRequestedModel = ctx.aiRequestedModel;
    }
    if (ctx.usedFallback !== undefined) {
      this.doc.usedFallback = ctx.usedFallback;
    }
    if (ctx.fallbackFrom !== undefined) {
      this.doc.fallbackFrom = ctx.fallbackFrom;
    }
    if (ctx.primaryFailureKind !== undefined) {
      this.doc.primaryFailureKind = ctx.primaryFailureKind;
    }
    if (ctx.primaryFailureReason !== undefined) {
      this.doc.primaryFailureReason = ctx.primaryFailureReason;
    }
    await this.doc.save();
  }

  async startStep(stepName: string, details?: string) {
    const step = this.doc.steps.find((s) => s.name === stepName);
    if (!step) return;
    step.status = "Running";
    step.startedAt = new Date();
    if (details) step.details = details;
    await this.doc.save();
  }

  async completeStep(
    stepName: string,
    status: Exclude<ExecutionStatus, "Pending" | "Running">,
    options?: { details?: string; error?: string }
  ) {
    const step = this.doc.steps.find((s) => s.name === stepName);
    if (!step) return;
    const now = new Date();
    if (!step.startedAt) step.startedAt = now;
    step.status = status;
    step.completedAt = now;
    step.durationMs = Math.max(0, now.getTime() - step.startedAt.getTime());
    if (options?.details !== undefined) step.details = options.details;
    if (options?.error !== undefined) step.error = options.error;
    await this.doc.save();
  }

  async skipRemainingSteps(reason = "Skipped due to earlier outcome.") {
    const now = new Date();
    for (const step of this.doc.steps) {
      if (step.status === "Pending" || step.status === "Running") {
        step.status = "Skipped";
        step.completedAt = now;
        step.details = reason;
      }
    }
    await this.doc.save();
  }

  async finish(params: {
    status: Exclude<ExecutionStatus, "Pending" | "Running">;
    publishingStatus?: "Pending" | "Success" | "Failed" | "Skipped";
    facebookPostId?: string;
    facebookPermalink?: string;
    errorProvider?: ExecutionErrorProvider | null;
    errorMessage?: string;
    errorDetails?: string;
  }) {
    const now = new Date();
    this.doc.status = params.status;
    this.doc.completedAt = now;
    this.doc.durationMs = Math.max(
      0,
      now.getTime() - this.doc.startedAt.getTime()
    );
    if (params.publishingStatus) {
      this.doc.publishingStatus = params.publishingStatus;
    }
    if (params.facebookPostId) {
      this.doc.facebookPostId = params.facebookPostId;
    }
    if (params.facebookPermalink) {
      this.doc.facebookPermalink = params.facebookPermalink;
    }
    if (params.errorProvider !== undefined) {
      this.doc.errorProvider = params.errorProvider;
    }
    if (params.errorMessage !== undefined) {
      this.doc.errorMessage = params.errorMessage;
    }
    if (params.errorDetails !== undefined) {
      this.doc.errorDetails = params.errorDetails;
    }
    await this.doc.save();
    return this.doc.toObject();
  }
}

export function getNextScheduledExecution(params: {
  enabled: boolean;
  generationTime?: string;
  publishingTime?: string;
  timezone?: string;
}): {
  nextGenerationAt: string | null;
  nextPublishingAt: string | null;
} {
  if (!params.enabled) {
    return { nextGenerationAt: null, nextPublishingAt: null };
  }

  const timeZone = params.timezone || DEFAULT_APP_TIMEZONE;
  const now = new Date();
  const todayKey = getColomboDateKey(now, timeZone);
  const tomorrowKey = getColomboDateKey(
    new Date(now.getTime() + 24 * 60 * 60 * 1000),
    timeZone
  );

  const genToday = getZonedDateTime(
    todayKey,
    params.generationTime || "07:00",
    timeZone
  );
  const pubToday = getZonedDateTime(
    todayKey,
    params.publishingTime || "08:00",
    timeZone
  );

  const nextGen =
    genToday > now
      ? genToday
      : getZonedDateTime(
          tomorrowKey,
          params.generationTime || "07:00",
          timeZone
        );
  const nextPub =
    pubToday > now
      ? pubToday
      : getZonedDateTime(
          tomorrowKey,
          params.publishingTime || "08:00",
          timeZone
        );

  return {
    nextGenerationAt: nextGen.toISOString(),
    nextPublishingAt: nextPub.toISOString(),
  };
}
