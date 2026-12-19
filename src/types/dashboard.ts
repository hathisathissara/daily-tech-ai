export type PostStatus =
  | "Draft"
  | "Generated"
  | "Scheduled"
  | "Publishing"
  | "Published"
  | "Failed";

export type ServiceHealth =
  | "Operational"
  | "Not Configured"
  | "Disconnected"
  | "Error"
  | "Disabled";

export type TextProviderType = "gemini" | "groq" | "openrouter";

export interface AIEngineStatusPreview {
  primaryProvider: TextProviderType;
  primaryModel: string;
  activeProvider: TextProviderType;
  activeModel: string;
  usedFallback: boolean;
  fallbackFrom?: TextProviderType | null;
  status: "Active" | "Active (Fallback)" | "Failed" | "Not Configured";
  errorMessage?: string;
  lastUpdatedAt?: string;
}

export interface DashboardStats {
  totalPosts: number;
  publishedThisMonth: number;
  todaysPosts: number;
  scheduledPosts: number;
  failedPosts: number;
  aiStatus: ServiceHealth;
  facebookStatus: ServiceHealth;
  automationEnabled: boolean;
}

export interface ScheduledPostPreview {
  id: string;
  title: string;
  category: string;
  scheduledAt: string;
  status: PostStatus;
  imageUrl?: string;
}

export interface PublishedPostPreview {
  id: string;
  title: string;
  category: string;
  publishedAt: string;
  facebookPostId?: string;
  facebookPermalink?: string;
  imageUrl?: string;
}

export interface ActivityItem {
  id: string;
  action: string;
  description: string;
  status: "success" | "warning" | "error" | "info";
  createdAt: string;
}

export interface DailyMetric {
  date: string;
  published: number;
  failed: number;
}

export interface DailyImageStatusPreview {
  dateKey: string;
  status: "completed" | "failed" | "locked" | "not_run";
  imageUrl?: string;
  modelName: string;
  generatedAt?: string;
  errorMessage?: string;
}

export interface GeminiQuotaStatusPreview {
  status: "ok" | "limited" | "exceeded";
  dateKey: string;
  dailyQuotaExhausted: boolean;
  lastStatusCode?: number;
  lastQuotaErrorAt?: string;
  retryAfterAt?: string;
  operation?: string | null;
  message?: string;
}

export interface ImageUsageSummary {
  dateKey: string;
  target: number;
  generate: {
    successCount: number;
    failedCount: number;
    lastStatusCode?: number;
    lastErrorMessage?: string;
  };
  edit: {
    successCount: number;
    failedCount: number;
    lastStatusCode?: number;
    lastErrorMessage?: string;
  };
  total: number;
}
