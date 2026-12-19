import mongoose, { Schema, Document, Model } from "mongoose";

export interface ISpecialDate extends Document {
  name: string;
  month: number; // 1-12
  day: number; // 1-31
  enabled: boolean;
  repeatsYearly: boolean;
  customInstructions: string;
  createdAt: Date;
  updatedAt: Date;
}

const SpecialDateSchema = new Schema<ISpecialDate>(
  {
    name: { type: String, required: true, trim: true, maxlength: 120 },
    month: { type: Number, required: true, min: 1, max: 12, index: true },
    day: { type: Number, required: true, min: 1, max: 31 },
    enabled: { type: Boolean, default: true, index: true },
    repeatsYearly: { type: Boolean, default: true },
    customInstructions: { type: String, default: "", maxlength: 2000 },
  },
  { timestamps: true }
);

SpecialDateSchema.index({ month: 1, day: 1, name: 1 });

export const SpecialDate: Model<ISpecialDate> =
  mongoose.models.SpecialDate ||
  mongoose.model<ISpecialDate>("SpecialDate", SpecialDateSchema);
