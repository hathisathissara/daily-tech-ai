export type PostStatus = "Draft" | "Generated" | "Scheduled" | "Publishing" | "Published" | "Failed";
export type ServiceHealth = "Operational" | "Not Configured" | "Disconnected" | "Error" | "Disabled";
export type TextProviderType = "tokenrouter" | "openrouter";
export type KeyWarningLevel = "upcoming" | "prominent" | "critical" | "expired";

export interface KeyExpirationWarningPreview {
  provider: TextProviderType;
  level: KeyWarningLevel;
  title: string;
  message: string;
  notice: string;
  remainingDays?: number | null;
  expiresAtLabel?: string | null;
}

export interface AIEngineStatusPreview {
  /** Actual provider used by the most recent generation (or primary when idle). */
  provider: TextProviderType;
  providerLabel: string;
  selectedModel: string;
  returnedModel?: string;
  requestedModel?: string;
  configured: boolean;
  status: "Active" | "Active (Fallback)" | "Failed" | "Not Configured";
  errorMessage?: string;
  lastUpdatedAt?: string;
  primaryProvider: "tokenrouter";
  primaryLabel: string;
  primaryModel: string;
  primaryConfigured: boolean;
  fallbackProvider: "openrouter";
  fallbackLabel: string;
  fallbackModel: string;
  fallbackConfigured: boolean;
  activeProvider: TextProviderType | null;
  activeProviderLabel: string | null;
  usedFallback: boolean;
  fallbackFrom?: TextProviderType | null;
  primaryFailureKind?: string;
  primaryFailureReason?: string;
  keyWarnings: KeyExpirationWarningPreview[];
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

export interface ImageUsageSummary {
  dateKey: string;
  target: number;
  generate: { successCount: number; failedCount: number; lastStatusCode?: number; lastErrorMessage?: string; };
  edit: { successCount: number; failedCount: number; lastStatusCode?: number; lastErrorMessage?: string; };
  total: number;
}
