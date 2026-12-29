import { Schema, model, Document, Types } from 'mongoose';

/** The logo of an operator or a company, kept apart so that lists of them stay small. */
export interface IBrandLogo extends Document {
  owner: Types.ObjectId;
  type: string;
  data: Buffer;
  updatedAt: Date;
}

const BrandLogoSchema = new Schema<IBrandLogo>(
  {
    owner: { type: Schema.Types.ObjectId, required: true, unique: true },
    type: { type: String, enum: ['image/png', 'image/jpeg', 'image/webp'], required: true },
    data: { type: Buffer, required: true },
  },
  { timestamps: true }
);

export const BrandLogo = model<IBrandLogo>('BrandLogo', BrandLogoSchema);
