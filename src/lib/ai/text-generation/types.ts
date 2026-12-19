export type TextProviderId = "gemini" | "groq" | "openrouter";

export interface GeneratedPostPayloadBase {
  title: string;
  topic: string;
  category: string;
  caption: string;
  hashtags: string[];
  imagePrompt: string;
}

export interface TextGenerationSettings {
  primaryProvider: TextProviderId;
  primaryModel: string;
  fallbackProvider: TextProviderId | "none";
  fallbackModel: string;
  enableFallback: boolean;
  geminiModel: string;
}

export interface TextGenerationUsage {
  provider: TextProviderId;
  model: string;
  operation: "research" | "content" | "regenerate" | "test";
  durationMs: number;
  success: boolean;
  statusCode?: number;
  errorType?: string;
  errorMessage?: string;
  usedFallback?: boolean;
  fallbackFrom?: TextProviderId;
}

export interface TextGenerationRequest {
  system?: string;
  prompt: string;
  model: string;
  temperature?: number;
  jsonMode?: boolean;
}

export interface TextGenerationResult {
  text: string;
  provider: TextProviderId;
  model: string;
  durationMs: number;
  raw?: unknown;
}

export interface TextProvider {
  id: TextProviderId;
  label: string;
  envKey: string;
  isConfigured(): boolean;
  generateText(req: TextGenerationRequest): Promise<TextGenerationResult>;
  testConnection(model: string): Promise<{ ok: boolean; message: string; model: string }>;
}
