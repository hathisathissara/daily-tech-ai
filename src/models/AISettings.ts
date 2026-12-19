import mongoose, { Schema, Document, Model } from "mongoose";
import { DEFAULT_TECH_CATEGORIES } from "./Automation";
import {
    DEFAULT_WEEKLY_SCHEDULE,
    type TopicSelectionMode,
    type WeeklyTopicSchedule,
} from "@/lib/topic-constants";

export type TextProviderName = "gemini" | "groq" | "openrouter";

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
  // Multi-provider text generation
  primaryTextProvider: TextProviderName;
  primaryTextModel: string;
  fallbackTextProvider: TextProviderName | "none";
  fallbackTextModel: string;
  enableFallback: boolean;
  updatedAt: Date;
}

const AISettingsSchema = new Schema<IAISettings>(
  {
    textModel: {
      type: String,
      default: process.env.GEMINI_TEXT_MODEL || "gemini-3.5-flash-lite",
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
      enum: ["gemini", "groq", "openrouter"],
      default: "openrouter",
    },
    primaryTextModel: {
      type: String,
      default: "openrouter/free",
    },
    fallbackTextProvider: {
      type: String,
      enum: ["gemini", "groq", "openrouter", "none"],
      default: "none",
    },
    fallbackTextModel: {
      type: String,
      default: "",
    },
    enableFallback: {
      type: Boolean,
      default: false,
    },
  },
  { timestamps: true }
);

export const AISettings: Model<IAISettings> =
  mongoose.models.AISettings ||
  mongoose.model<IAISettings>("AISettings", AISettingsSchema);
