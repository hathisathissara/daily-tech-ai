import mongoose, { Schema, Document, Model } from "mongoose";

export interface IFacebookAccount extends Document {
  pageName: string;
  pageId: string;
  encryptedPageAccessToken: string;
  grantedPermissions: string[];
  connectionStatus: "Connected" | "Disconnected" | "Error";
  tokenExpiresAt?: Date | null;
  connectedAt: Date;
  updatedAt: Date;
}

const FacebookAccountSchema = new Schema<IFacebookAccount>(
  {
    pageName: { type: String, required: true, trim: true },
    pageId: { type: String, required: true, unique: true, trim: true },
    encryptedPageAccessToken: { type: String, required: true },
    grantedPermissions: { type: [String], default: [] },
    connectionStatus: {
      type: String,
      enum: ["Connected", "Disconnected", "Error"],
      default: "Connected",
      index: true,
    },
    tokenExpiresAt: { type: Date, default: null },
    connectedAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

export const FacebookAccount: Model<IFacebookAccount> =
  mongoose.models.FacebookAccount ||
  mongoose.model<IFacebookAccount>("FacebookAccount", FacebookAccountSchema);