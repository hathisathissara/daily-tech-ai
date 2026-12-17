import mongoose, { Schema, Document, Model } from "mongoose";
import { DEFAULT_TECH_CATEGORIES } from "./Automation";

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
        "@cf/black-forest-labs/flux-1-schnell",
    },
    imageStyle: {
      type: String,
      default:
        "Premium modern technology aesthetic, dark cinematic background, black and charcoal tones with subtle blue and purple lighting, realistic 3D elements, professional studio lighting",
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
  },
  { timestamps: true }
);

export const AISettings: Model<IAISettings> =
  mongoose.models.AISettings ||
  mongoose.model<IAISettings>("AISettings", AISettingsSchema);