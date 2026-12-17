import { connectDB } from "./mongodb";
import { ActivityLog } from "@/models/ActivityLog";

const SENSITIVE_KEYS = [
  "password",
  "passwordHash",
  "token",
  "accessToken",
  "secret",
  "apiKey",
  "authorization",
];

function sanitizeMetadata(
  meta?: Record<string, unknown>
): Record<string, unknown> {
  if (!meta) return {};
  const clean: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(meta)) {
    const lower = k.toLowerCase();
    if (SENSITIVE_KEYS.some((s) => lower.includes(s.toLowerCase()))) {
      clean[k] = "[REDACTED]";
    } else {
      clean[k] = v;
    }
  }
  return clean;
}

export async function logActivity(params: {
  action: string;
  description: string;
  status?: "success" | "warning" | "error" | "info";
  metadata?: Record<string, unknown>;
}) {
  try {
    await connectDB();
    await ActivityLog.create({
      action: params.action,
      description: params.description,
      status: params.status ?? "info",
      metadata: sanitizeMetadata(params.metadata),
    });
  } catch (err) {
    console.error("Failed to write activity log:", err);
  }
}