import mongoose, { Schema, Document, Model } from "mongoose";
import { DEFAULT_TECH_CATEGORIES } from "./Automation";
import {
  DEFAULT_WEEKLY_SCHEDULE,
  type TopicSelectionMode,
  type WeeklyTopicSchedule,
} from "@/lib/topic-constants";

import {
  OPENROUTER_DEFAULT_MODEL,
  TOKENROUTER_DEFAULT_MODEL,
} from "@/lib/ai/text-generation/types";

export type TextProviderName = "tokenrouter" | "openrouter";

export interface IAISettings extends Document {
  textModel: string;
  imageModel: string;
  language: string;
  writingTone: string;
  captionLength: "short" | "medium" | "long";
  hashtagCount: number;
  imageStyle: string;
  imageQuality: "standard" | "high";
  useWebResearch: boolean;
  enabledCategories: string[];
  imageWidth: number;
  imageHeight: number;
  topicMode: TopicSelectionMode;
  weeklySchedule: WeeklyTopicSchedule;
  /** TokenRouter is always the primary text provider. */
  primaryTextProvider: "tokenrouter";
  primaryTextModel: string;
  /** OpenRouter is always fallback-only. */
  fallbackTextProvider: "openrouter";
  fallbackTextModel: string;
  enableFallback: boolean;
  allowPaidModels: boolean;
  updatedAt: Date;
}

const AISettingsSchema = new Schema<IAISettings>(
  {
    textModel: {
      type: String,
      default: TOKENROUTER_DEFAULT_MODEL,
    },
    imageModel: {
      type: String,
      default:
        process.env.CLOUDFLARE_IMAGE_MODEL ||
        "@cf/black-forest-labs/flux-2-klein-4b",
    },
    imageStyle: {
      type: String,
      default:
        "Premium modern technology aesthetic, dark cinematic background, black and charcoal tones with subtle cyan and neon-blue accent lighting, realistic 3D elements, professional studio lighting",
    },
    language: { type: String, default: "English" },
    writingTone: {
      type: String,
      default: "Informative, engaging, and clear technology journalism",
    },
    captionLength: {
      type: String,
      enum: ["short", "medium", "long"],
      default: "medium",
    },
    hashtagCount: { type: Number, default: 5 },
    imageQuality: {
      type: String,
      enum: ["standard", "high"],
      default: "high",
    },
    useWebResearch: { type: Boolean, default: true },
    enabledCategories: {
      type: [String],
      default: DEFAULT_TECH_CATEGORIES,
    },
    imageWidth: { type: Number, default: 1080 },
    imageHeight: { type: Number, default: 1350 },
    topicMode: {
      type: String,
      enum: ["weekly", "random"],
      default: "weekly",
    },
    weeklySchedule: {
      type: Schema.Types.Mixed,
      default: () => ({ ...DEFAULT_WEEKLY_SCHEDULE }),
    },
    primaryTextProvider: {
      type: String,
      enum: ["tokenrouter"],
      default: "tokenrouter",
    },
    primaryTextModel: {
      type: String,
      default: TOKENROUTER_DEFAULT_MODEL,
    },
    fallbackTextProvider: {
      type: String,
      enum: ["openrouter"],
      default: "openrouter",
    },
    fallbackTextModel: {
      type: String,
      default: OPENROUTER_DEFAULT_MODEL,
    },
    enableFallback: { type: Boolean, default: true },
    allowPaidModels: { type: Boolean, default: false },
  },
  { timestamps: true }
);

export const AISettings: Model<IAISettings> =
  mongoose.models.AISettings ||
  mongoose.model<IAISettings>("AISettings", AISettingsSchema);
