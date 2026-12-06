const { Schema, model } = require('mongoose');
const { ORDER_STATUS, CROP_KEYS } = require('../config/constants');

const historySchema = new Schema(
  {
    status: String,
    by: { type: String, enum: ['buyer', 'farmer', 'admin', 'system'] },
    price: Number,
    note: String,
    at: { type: Date, default: Date.now },
  },
  { _id: false },
);

const orderSchema = new Schema(
  {
    listing: { type: Schema.Types.ObjectId, ref: 'Listing', required: true },
    buyer: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    farmer: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    crop: { type: String, enum: CROP_KEYS, required: true },
    quantityKg: { type: Number, required: true, min: 1 },
    askPricePerKg: { type: Number, required: true },
    offerPricePerKg: { type: Number, required: true },
    counterPricePerKg: Number,
    agreedPricePerKg: Number,
    total: Number,
    mandiRefAtOrder: Number,
    listingCreatedAt: Date,
    paymentMethod: { type: String, enum: ['cod', 'online'], default: 'cod' },
    paymentStatus: { type: String, enum: ['unpaid', 'paid', 'refunded'], default: 'unpaid' },
    payment: {
      provider: String, // stripe | cash
      sessionId: String,
      paymentIntentId: String,
      amount: Number,
      currency: String,
      paidAt: Date,
    },
    deliveryMode: { type: String, enum: ['pickup', 'delivery'], default: 'pickup' },
    note: { type: String, maxlength: 300, default: '' },
    status: { type: String, enum: ORDER_STATUS, required: true, index: true },
    reason: String,
    acceptedAt: Date,
    completedAt: Date,
    dispute: {
      by: String,
      reason: String,
      status: { type: String, enum: ['open', 'resolved'] },
      resolution: String,
      at: Date,
      resolvedAt: Date,
    },
    history: { type: [historySchema], default: [] },
  },
  { timestamps: true },
);

orderSchema.index({ 'dispute.status': 1 });

module.exports = model('Order', orderSchema);
