const { Schema, model } = require('mongoose');
const { pointSchema } = require('./User');
const { CROP_KEYS } = require('../config/constants');

const photoSchema = new Schema({ url: { type: String, required: true }, publicId: String }, { _id: false });

const listingSchema = new Schema(
  {
    farmer: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    crop: { type: String, enum: CROP_KEYS, required: true },
    variety: { type: String, trim: true, maxlength: 40, default: '' },
    grade: { type: String, enum: ['A', 'B', 'C'], default: 'A' },
    quantityKg: { type: Number, required: true, min: 1 },
    quantityAvailable: { type: Number, required: true, min: 0 },
    minOrderKg: { type: Number, default: 10, min: 1 },
    pricePerKg: { type: Number, required: true, min: 0.5 },
    harvestDate: { type: Date, required: true },
    availableUntil: { type: Date, required: true },
    description: { type: String, trim: true, maxlength: 500, default: '' },
    photos: { type: [photoSchema], default: [] },
    location: { type: pointSchema, required: true },
    village: String,
    district: String,
    status: { type: String, enum: ['active', 'paused', 'sold_out', 'closed'], default: 'active' },
  },
  { timestamps: true },
);

listingSchema.index({ location: '2dsphere' });
listingSchema.index({ crop: 1, status: 1, availableUntil: 1 });

module.exports = model('Listing', listingSchema);
