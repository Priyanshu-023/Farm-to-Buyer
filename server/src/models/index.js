const { Schema, model } = require('mongoose');
const { pointSchema } = require('./User');
const { CROP_KEYS } = require('../config/constants');

const User = require('./User');
const Listing = require('./Listing');
const Order = require('./Order');

const responseSchema = new Schema(
  {
    farmer: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    pricePerKg: { type: Number, required: true },
    quantityKg: { type: Number, required: true },
    message: { type: String, maxlength: 300, default: '' },
    at: { type: Date, default: Date.now },
  },
  { _id: false },
);

const Demand = model(
  'Demand',
  new Schema(
    {
      buyer: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
      crop: { type: String, enum: CROP_KEYS, required: true },
      quantityKg: { type: Number, required: true, min: 1 },
      neededBy: { type: Date, required: true },
      maxPricePerKg: Number,
      radiusKm: { type: Number, default: 25, min: 1, max: 100 },
      note: { type: String, maxlength: 300, default: '' },
      location: { type: pointSchema, required: true },
      status: { type: String, enum: ['open', 'closed'], default: 'open' },
      responses: { type: [responseSchema], default: [] },
    },
    { timestamps: true },
  ).index({ location: '2dsphere' }),
);

const Rating = model(
  'Rating',
  new Schema(
    {
      order: { type: Schema.Types.ObjectId, ref: 'Order', required: true },
      rater: { type: Schema.Types.ObjectId, ref: 'User', required: true },
      ratee: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
      stars: { type: Number, min: 1, max: 5, required: true },
      comment: { type: String, maxlength: 300, default: '' },
    },
    { timestamps: true },
  ).index({ order: 1, rater: 1 }, { unique: true }),
);

const Notification = model(
  'Notification',
  new Schema(
    {
      user: { type: Schema.Types.ObjectId, ref: 'User', required: true },
      type: String,
      title: String,
      body: String,
      link: String,
      read: { type: Boolean, default: false },
    },
    { timestamps: true },
  ).index({ user: 1, createdAt: -1 }),
);

// Daily mandi prices pulled from data.gov.in (Agmarknet). Prices stored in Rs/kg.
const MandiPrice = model(
  'MandiPrice',
  new Schema(
    {
      crop: { type: String, enum: CROP_KEYS, required: true },
      commodity: String,
      variety: String,
      state: String,
      district: String,
      market: String,
      date: { type: Date, required: true },
      minPrice: Number,
      maxPrice: Number,
      modalPrice: Number,
      source: { type: String, default: 'Agmarknet via data.gov.in' },
    },
    { timestamps: true },
  )
    .index({ crop: 1, date: -1 })
    .index({ crop: 1, market: 1, variety: 1, date: 1 }, { unique: true }),
);

module.exports = { User, Listing, Order, Demand, Rating, Notification, MandiPrice };
