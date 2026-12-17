import mongoose, { Schema, Document, Model } from "mongoose";

export const DEFAULT_TECH_CATEGORIES = [
  "AI & Artificial Intelligence",
  "Technology News",
  "Cybersecurity",
  "Programming & Web Development",
  "Software & Developer Tools",
  "Gadgets & Smartphones",
  "Technology Tips",
  "Tech Facts",
  "Future Technology",
  "Weekly Technology Highlights",
];

export interface IAutomation extends Document {
  enabled: boolean;
  frequency: "daily";
  generationTime: string;
  publishingTime: string;
  timezone: string;
  retryLimit: number;
  enabledCategories: string[];
  automaticPublishing: boolean;
  updatedAt: Date;
}

const AutomationSchema = new Schema<IAutomation>(
  {
    enabled: { type: Boolean, default: false },
    frequency: { type: String, enum: ["daily"], default: "daily" },
    generationTime: { type: String, default: "07:00" },
    publishingTime: { type: String, default: "08:00" },
    timezone: { type: String, default: "Asia/Colombo" },
    retryLimit: { type: Number, default: 3, min: 1, max: 10 },
    enabledCategories: {
      type: [String],
      default: DEFAULT_TECH_CATEGORIES,
    },
    automaticPublishing: { type: Boolean, default: false },
  },
  { timestamps: true }
);

export const Automation: Model<IAutomation> =
  mongoose.models.Automation ||
  mongoose.model<IAutomation>("Automation", AutomationSchema);