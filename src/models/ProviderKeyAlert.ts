import mongoose, { Schema, Document, Model } from "mongoose";
import type { ProviderKeyName } from "./ProviderKey";

export type ProviderKeyAlertThreshold =
  | "upcoming"
  | "prominent"
  | "critical"
  | "expired";

/**
 * Duplicate-safe record of an emitted key-expiration warning. The unique index
 * ensures the same threshold is only notified once per expiry cycle.
 */
export interface IProviderKeyAlert extends Document {
  provider: ProviderKeyName;
  /** Colombo date key (YYYY-MM-DD) of the expiry this alert belongs to. */
  expiresAtKey: string;
  threshold: ProviderKeyAlertThreshold;
  expiresAt: Date;
  remainingDays: number;
  title: string;
  message: string;
  createdAt: Date;
}

const ProviderKeyAlertSchema = new Schema<IProviderKeyAlert>(
  {
    provider: {
      type: String,
      enum: ["tokenrouter", "openrouter"],
      required: true,
    },
    expiresAtKey: { type: String, required: true },
    threshold: {
      type: String,
      enum: ["upcoming", "prominent", "critical", "expired"],
      required: true,
    },
    expiresAt: { type: Date, required: true },
    remainingDays: { type: Number, required: true },
    title: { type: String, default: "" },
    message: { type: String, default: "" },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

ProviderKeyAlertSchema.index(
  { provider: 1, expiresAtKey: 1, threshold: 1 },
  { unique: true }
);

export const ProviderKeyAlert: Model<IProviderKeyAlert> =
  mongoose.models.ProviderKeyAlert ||
  mongoose.model<IProviderKeyAlert>(
    "ProviderKeyAlert",
    ProviderKeyAlertSchema
  );
