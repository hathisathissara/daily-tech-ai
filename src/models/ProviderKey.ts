import mongoose, { Schema, Document, Model } from "mongoose";

export type ProviderKeyName = "tokenrouter" | "openrouter";

export type ProviderKeyTestStatus = "success" | "failed";

/**
 * Encrypted AI provider API key. The ciphertext is never selected by default;
 * only metadata (masked key, last4, expiry, last test) is exposed to the UI.
 */
export interface IProviderKey extends Document {
  provider: ProviderKeyName;
  /** AES-256-GCM ciphertext encrypted with TOKEN_ENCRYPTION_KEY. */
  encryptedKey: string;
  keyLast4: string;
  maskedKey: string;
  /** When the currently stored encrypted key was saved (not metadata creation). */
  keyCreatedAt?: Date | null;
  expiresAt?: Date | null;
  lastTestedAt?: Date | null;
  lastTestStatus?: ProviderKeyTestStatus | null;
  lastTestMessage?: string;
  lastTestModel?: string;
  lastTestDurationMs?: number | null;
  createdBy?: string;
  createdAt: Date;
  updatedAt: Date;
}

const ProviderKeySchema = new Schema<IProviderKey>(
  {
    provider: {
      type: String,
      enum: ["tokenrouter", "openrouter"],
      required: true,
      unique: true,
      index: true,
    },
    encryptedKey: {
      type: String,
      default: "",
      select: false,
    },
    keyLast4: { type: String, default: "" },
    maskedKey: { type: String, default: "" },
    keyCreatedAt: { type: Date, default: null },
    expiresAt: { type: Date, default: null, index: true },
    lastTestedAt: { type: Date, default: null },
    lastTestStatus: {
      type: String,
      enum: ["success", "failed", null],
      default: null,
    },
    lastTestMessage: { type: String, default: "" },
    lastTestModel: { type: String, default: "" },
    lastTestDurationMs: { type: Number, default: null },
    createdBy: { type: String, default: "" },
  },
  { timestamps: true }
);

export const ProviderKey: Model<IProviderKey> =
  mongoose.models.ProviderKey ||
  mongoose.model<IProviderKey>("ProviderKey", ProviderKeySchema);
