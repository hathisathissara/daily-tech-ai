export type TextProviderId = "tokenrouter" | "openrouter";

export const TOKENROUTER_DEFAULT_MODEL =
  process.env.TOKENROUTER_MODEL || "deepseek/deepseek-v4.1-flash-1214-free";

export const OPENROUTER_DEFAULT_MODEL =
  process.env.OPENROUTER_MODEL || "openrouter/free";

export interface TextGenerationRequest {
  system?: string;
  prompt: string;
  model: string;
  temperature?: number;
  jsonMode?: boolean;
  maxTokens?: number;
  timeoutMs?: number;
}

export interface TextGenerationResult {
  text: string;
  provider: TextProviderId;
  /** Actual model ID returned by the provider. */
  model: string;
  requestedModel: string;
  durationMs: number;
  raw?: unknown;
}

export interface TextProvider {
  id: TextProviderId;
  label: string;
  envKey: string;
  isConfigured(): Promise<boolean>;
  generateText(req: TextGenerationRequest): Promise<TextGenerationResult>;
  testConnection(
    model: string,
    apiKeyOverride?: string
  ): Promise<{
    ok: boolean;
    message: string;
    model: string;
    returnedModel: string;
    requestedModel: string;
    durationMs: number;
  }>;
}
