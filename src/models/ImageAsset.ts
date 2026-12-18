import mongoose, { Schema, Document, Model } from "mongoose";

export type ImageAssetKind = "generated" | "edited" | "uploaded";
export type ImageAssetStatus = "completed" | "failed";

export interface IImageAsset extends Document {
  kind: ImageAssetKind;
  status: ImageAssetStatus;
  sourceType: "prompt" | "post" | "asset" | "upload";
  postId?: mongoose.Types.ObjectId | null;
  parentAssetId?: mongoose.Types.ObjectId | null;
  prompt: string;
  negativePrompt?: string;
  modelName: string;
  imageUrl?: string;
  cloudinaryPublicId?: string;
  mimeType?: string;
  width?: number;
  height?: number;
  createdBy?: "system" | "admin";
  errorMessage?: string;
  createdAt: Date;
  updatedAt: Date;
}

const ImageAssetSchema = new Schema<IImageAsset>(
  {
    kind: { type: String, enum: ["generated", "edited", "uploaded"], required: true, index: true },
    status: { type: String, enum: ["completed", "failed"], default: "completed", index: true },
    sourceType: { type: String, enum: ["prompt", "post", "asset", "upload"], required: true },
    postId: { type: Schema.Types.ObjectId, ref: "Post", default: null, index: true },
    parentAssetId: { type: Schema.Types.ObjectId, ref: "ImageAsset", default: null, index: true },
    prompt: { type: String, default: "" },
    negativePrompt: { type: String, default: "" },
    modelName: { type: String, required: true },
    imageUrl: { type: String, default: "" },
    cloudinaryPublicId: { type: String, default: "" },
    mimeType: { type: String, default: "" },
    width: { type: Number },
    height: { type: Number },
    createdBy: { type: String, enum: ["system", "admin"], default: "admin" },
    errorMessage: { type: String, default: "" },
  },
  { timestamps: true }
);

ImageAssetSchema.index({ kind: 1, createdAt: -1 });
ImageAssetSchema.index({ postId: 1, createdAt: -1 });

export const ImageAsset: Model<IImageAsset> =
  mongoose.models.ImageAsset || mongoose.model<IImageAsset>("ImageAsset", ImageAssetSchema);
